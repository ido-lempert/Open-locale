import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectsService } from '../projects/projects.service';
import { ActivityService } from '../activity/activity.service';
import { BranchesService } from '../branches/branches.service';
import { LocksService } from '../locks/locks.service';
import { DEFAULT_BRANCH } from '../branches/branches.service';

// Retained publications per (project, branch): bundles duplicate project
// content, so keep the useful recent window (same rule as auto snapshots).
const OTA_KEEP = 25;

type OtaPublicationMetadata = {
  id: string; version: number; createdAt: Date; branch: string; locales: string[]; translations: number;
};

type OtaLocaleProjection = {
  id: string; version: number; createdAt: Date; branch: string;
  translations: Record<string, string> | null;
  pluralForms?: Record<string, Record<string, string>> | null;
};

// OTA publications: immutable per-branch translation bundles for OTA pull.
// Publish is a release action (admin, session only). Pull is authenticated -
// project members and read-scope API tokens - NEVER public: there is no
// unauthenticated route to any bundle.
@Injectable()
export class OtaService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly activity: ActivityService,
    private readonly branches: BranchesService,
    private readonly locks: LocksService,
  ) {}

  private meta(r: { id: string; version: number; createdAt: Date; payload: unknown; branch: { name: string } }) {
    const payload = r.payload as Record<string, Record<string, string>>;
    return {
      id: r.id, version: r.version, branch: r.branch.name, createdAt: r.createdAt,
      locales: Object.keys(payload).sort(),
      translations: Object.values(payload).reduce((n, m) => n + Object.keys(m).length, 0),
    };
  }

  async publish(userId: string, projectId: string, branchName?: string) {
    await this.projects.requireAdmin(userId, projectId);
    const branch = await this.branches.branchFor(projectId, branchName ?? DEFAULT_BRANCH);
    // Serialized per project: two concurrent publishes can never compute the
    // same next version, and each payload is one consistent post-lock read.
    return this.locks.withProjectLock(projectId, () => this.prisma.$transaction(async (tx) => {
      const latest = await tx.otaPublication.findFirst({
        where: { projectId, branchId: branch.id }, orderBy: { version: 'desc' }, select: { version: true },
      });
      const version = (latest?.version ?? 0) + 1;
      const keys = await tx.key.findMany({ where: { branchId: branch.id }, include: { translations: true } });
      // Flat key names are data, including __proto__ and constructor.
      const payload: Record<string, Record<string, string>> = Object.create(null);
      const pluralPayload: Record<string, Record<string, Record<string, string>>> = Object.create(null);
      for (const k of keys) {
        for (const t of k.translations) {
          (payload[t.localeCode] ??= Object.create(null))[k.name] = t.value;
          if (k.isPlural && t.pluralForms && typeof t.pluralForms === 'object' && !Array.isArray(t.pluralForms)) {
            (pluralPayload[t.localeCode] ??= Object.create(null))[k.name] = t.pluralForms as Record<string, string>;
          }
        }
      }
      const row = await tx.otaPublication.create({
        data: {
          projectId, branchId: branch.id, version,
          payload: {}, createdById: userId,
        },
        include: { branch: { select: { name: true } } },
      });
      // Prisma's JSON argument serializer drops __proto__ even on null-prototype
      // objects. Serialize once and bind as text to jsonb, within this same
      // transaction, so every valid flat key survives storage unchanged.
      await tx.$executeRaw`UPDATE ota_publications SET payload = ${JSON.stringify(payload)}::jsonb, plural_payload = ${JSON.stringify(pluralPayload)}::jsonb WHERE id = ${row.id}::uuid`;
      row.payload = payload;
      await this.activity.record(tx, {
        projectId, actorId: userId, action: 'ota.published',
        detail: { branch: branch.name, version, locales: Object.keys(payload).length },
      });
      const stale = await tx.otaPublication.findMany({
        where: { projectId, branchId: branch.id }, orderBy: { version: 'desc' }, skip: OTA_KEEP, select: { id: true },
      });
      if (stale.length) await tx.otaPublication.deleteMany({ where: { id: { in: stale.map((s) => s.id) } } });
      return this.meta(row);
    }));
  }

  async list(userId: string, projectId: string): Promise<OtaPublicationMetadata[]> {
    await this.projects.requireReadableProject(userId, projectId);
    // Settings and CLI lists need only locales and counts, not every retained
    // value. Aggregate immutable payloads in PostgreSQL without returning
    // their translation keys, values or plural data to the API process.
    const rows = await this.prisma.$queryRaw<OtaPublicationMetadata[]>`
      SELECT p.id, p.version, p."createdAt", b.name AS branch, summary.locales, summary.translations
      FROM ota_publications p
      INNER JOIN branches b ON b.id = p."branchId" AND b."projectId" = p."projectId"
      CROSS JOIN LATERAL (
        SELECT COALESCE(array_agg(locale.code), ARRAY[]::text[]) AS locales,
               COALESCE(sum((SELECT count(*) FROM jsonb_object_keys(locale.entries))), 0)::integer AS translations
        FROM jsonb_each(p.payload) AS locale(code, entries)
      ) summary
      WHERE p."projectId" = ${projectId}::uuid
      ORDER BY p."branchId" ASC, p.version DESC
    `;
    return rows.map(({id, version, createdAt, branch, locales, translations}) =>
      ({id, version, branch, createdAt, locales: locales.sort(), translations}));
  }

  // Returns the bundle plus its caching validators. Callers translate a null
  // row into 404 and handle If-None-Match against etag.
  async bundle(userId: string, projectId: string, opts: { branch?: unknown; locale: unknown; version?: number; publicationId?: unknown; includePluralForms?: unknown }) {
    const project = await this.projects.getOtaReadContext(userId, projectId);
    if (opts.branch !== undefined && typeof opts.branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    if (typeof opts.locale !== 'string') {
      throw new BadRequestException('locale must be a single string');
    }
    if (opts.publicationId !== undefined && typeof opts.publicationId !== 'string') {
      throw new BadRequestException('publicationId must be a single string');
    }
    if (opts.includePluralForms !== undefined && opts.includePluralForms !== 'true' && opts.includePluralForms !== 'false') {
      throw new BadRequestException('includePluralForms must be a single true or false');
    }
    const includePluralForms = opts.includePluralForms === 'true';
    const locale = opts.locale;
    if (!project.locales.some((l) => l.code === opts.locale)) {
      throw new NotFoundException(`Locale ${opts.locale} is not part of this project`);
    }
    const branch = await this.branches.branchFor(projectId, typeof opts.branch === 'string' ? opts.branch : DEFAULT_BRANCH);
    // Use JSON field projection so PostgreSQL delivers just the requested
    // locale. A flat read does not select the plural column at all. For a
    // plural read, preserve the distinction between uncaptured and empty maps.
    const pluralSelect = includePluralForms ? Prisma.sql`
      , CASE WHEN p.plural_payload IS NULL OR p.plural_payload = 'null'::jsonb THEN NULL
             ELSE COALESCE(NULLIF(p.plural_payload -> ${locale}::text, 'null'::jsonb), '{}'::jsonb)
        END AS "pluralForms"
    ` : Prisma.empty;
    const versionCondition = opts.version === undefined ? Prisma.empty : Prisma.sql`AND p.version = ${opts.version}::integer`;
    const [row] = await this.prisma.$queryRaw<OtaLocaleProjection[]>(Prisma.sql`
      SELECT p.id, p.version, p."createdAt", b.name AS branch, p.payload -> ${locale}::text AS translations
             ${pluralSelect}
      FROM ota_publications p
      INNER JOIN branches b ON b.id = p."branchId" AND b."projectId" = p."projectId"
      WHERE p."projectId" = ${projectId}::uuid AND p."branchId" = ${branch.id}::uuid ${versionCondition}
      ORDER BY p.version DESC
      LIMIT 1
    `);
    if (!row || (opts.publicationId !== undefined && row.id !== opts.publicationId)) throw new NotFoundException('OTA publication unavailable');
    const translations = row.translations ?? {};
    // The validator must name the exact immutable thing: same v1/he on another
    // project or branch, or identical content re-published after a branch
    // delete/recreate, must never share an ETag. projectId + branchId +
    // version + a content hash of this locale's payload achieves that.
    const hash = createHash('sha256').update(JSON.stringify(translations)).digest('hex').slice(0, 12);
    const body = {
      project: project.slug, branch: row.branch, locale: opts.locale,
      version: row.version, publishedAt: row.createdAt,
      translations,
      ...(includePluralForms ? { pluralForms: row.pluralForms ?? null } : {}),
    };
    // Full-content integrity digest over the EXACT bytes served: the
    // controller serializes with JSON.stringify (Nest default), which is the
    // same string hashed here - a mobile SDK can verify the downloaded bundle
    // byte-for-byte. Full 256 bits, unlike the truncated ETag discriminator
    // (which only needs to distinguish versions, not prove integrity).
    const sha256 = createHash('sha256').update(JSON.stringify(body)).digest('hex');
    return {
      publicationId: row.id,
      etag: `W/"ota-${projectId}-${branch.id}-v${row.version}-${opts.locale}-${hash}${includePluralForms ? `-plurals-${sha256.slice(0, 12)}` : ''}"`,
      sha256,
      body,
    };
  }
}
