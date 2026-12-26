import { rememberValueTx } from './remember-value';
import { randomUUID } from 'node:crypto';
import { BadRequestException, ConflictException, HttpException, Injectable, NotFoundException, PayloadTooLargeException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectsService } from '../projects/projects.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { ActivityService, truncate } from '../activity/activity.service';
import { SnapshotsService } from '../snapshots/snapshots.service';
import { LocksService } from '../locks/locks.service';
import { BranchesService } from '../branches/branches.service';
import { AutomationsService } from '../automations/automations.service';
import { TasksService } from '../tasks/tasks.service';
import { flattenJson, parseBundleJson, unflattenJson } from './json-flatten';
import { JSON_PLURAL_CATEGORY_ORDER, pluralJsonValue, readPluralJsonValue, splitJsonPluralObjects } from './json-plurals';
import type { ImportJsonDto } from './dto';
import { csvPluralRows, parseCsv, splitCsvPlurals, toCsv } from './csv';
import { hasAndroidNonPositionalSubstitutions, isAndroidResourceName, parseAndroidXml, toAndroidXml } from './android-xml';
import { parseStringsdict, toStringsdict } from './stringsdict';
import { importSlotCategories, parsePluralFormsHeader, parsePo, toPo, toPot } from './po';
import { toTmx } from './tmx';
import { isXliff20UnitId, parseXliff, toXliff, toXliff20, type XliffExportRow } from './xliff';
import { parseResx, toResx } from './resx';
import { parseProperties, toProperties } from './properties';
import { parseQtTs, pluralCategories, toQtTs } from './qt-ts';
import { parseXlsx, toXlsx, xlsxSheetXml } from './xlsx';
import { parsePhpArray, toPhpArray } from './php-array';
import { parsePlist, toPlist } from './plist';
import { parseArb, toArb } from './arb';
import { parseYaml, toYaml } from './yaml';
import { parseXcstrings, toXcstrings, type XcstringsExportRow } from './xcstrings';
import { parseIni, toIni } from './php-ini';
import { parseJsModule, toJsModule } from './js-module';
import { isSrtTimecode, parseSrt, toSrt } from './srt';
import { isStfWritableKey, parseStf, toStf } from './stf';
import { parseReactNative, toReactNative } from './react-native';
import { parseIosStrings, toIosStrings } from './ios-strings';
import { buildZip, readZip, zipSafeName } from './zip';

// Unicode mode treats paired surrogate code units as one valid scalar.
const hasForbiddenXmlChars = (text: string) => /[\u0000-\u0008\u000b\u000c\u000e-\u001f\ud800-\udfff\ufffe\uffff]/u.test(text);

// Statuses every project supports; a project may extend this list with
// customStatuses (validated in ProjectsService.updateFor).
export const BASE_STATUSES = ['UNVERIFIED', 'TRANSLATED', 'REVIEWED'] as const;

// Canonical comparison for pluralForms read back from jsonb (key order is
// normalized by PostgreSQL) vs the caller's object (arbitrary order).
const canonPlural = (v: unknown): string =>
  v == null ? 'null' : JSON.stringify(Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : 1))));

@Injectable()
export class TranslationsService {
  private assertKnownStatus(project: { customStatuses: string[] }, status: string) {
    if (!(BASE_STATUSES as readonly string[]).includes(status) && !project.customStatuses.includes(status)) {
      throw new BadRequestException(`Unknown status '${status}'. Base statuses or one of the project's custom statuses are allowed`);
    }
  }

  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly activity: ActivityService,
    private readonly snapshots: SnapshotsService,
    private readonly locks: LocksService,
    private readonly webhooks: WebhooksService,
    private readonly branches: BranchesService,
    private readonly automations: AutomationsService,
    private readonly tasks: TasksService,
  ) {}

  async upsert(userId: string, projectId: string, keyId: string, locale: string, value: string, expectedVersion?: number, expectedRowId?: string, pluralForms?: Record<string, string> | null) {
    await this.projects.assertLocaleWrite(userId, projectId, [locale]);
    const project = await this.projects.getFor(userId, projectId);
    if (!project.locales.some((l) => l.code === locale)) {
      throw new BadRequestException(`Locale ${locale} is not part of this project`);
    }
    const key = await this.prisma.key.findFirst({ where: { id: keyId, projectId }, include: { branch: true } });
    if (!key) throw new NotFoundException('Key not found');
    // null is treated as omitted: plural forms are cleared by marking the key
    // non-plural (keys.service), never by sending null here.
    if (pluralForms == null) pluralForms = undefined;
    if (pluralForms !== undefined) {
      if (!key.isPlural || Array.isArray(pluralForms)) {
        throw new BadRequestException('pluralForms is an object of CLDR category to text, only for keys marked plural (isPlural)');
      }
      let allowed: string[];
      try {
        allowed = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
      } catch {
        throw new BadRequestException(`No CLDR plural rules for locale ${locale}`);
      }
      const cats = Object.keys(pluralForms);
      const invalid = cats.filter((c) => !allowed.includes(c));
      if (invalid.length) {
        throw new BadRequestException(`Locale ${locale} has no plural categories: ${invalid.join(', ')} (allowed: ${allowed.join(', ')})`);
      }
      if (!cats.includes('other')) throw new BadRequestException('pluralForms must include the "other" category');
      for (const [c, v] of Object.entries(pluralForms)) {
        if (typeof v !== 'string') throw new BadRequestException(`pluralForms.${c} must be a string`);
      }
    }
    return this.prisma.$transaction(async (tx) => {
      // Task key lock: rejects when an open lockKeys task covers this key
      // and the caller is neither its assignee (direct/group) nor an admin.
      await this.tasks.assertKeysEditable(tx, userId, projectId, [keyId]);
      let existing: { value: string; status: string; version: number; rowId?: string; pluralForms?: unknown } | null;
      if (expectedVersion !== undefined) {
        // Optimistic concurrency: lock the row first, then compare the locked
        // version, so the value checked is exactly the value overwritten.
        // A missing row is version 0 - an expectedVersion of 0 asserts
        // "no translation yet" and races with a concurrent create.
        const locked = await tx.$queryRaw<{ value: string; status: string; version: number; rowId: string; pluralForms: unknown }[]>`
          SELECT "value", "status", "version", "rowId", "pluralForms" FROM "translations"
          WHERE "keyId" = ${keyId}::uuid AND "localeCode" = ${locale} FOR UPDATE`;
        existing = locked[0] ?? null;
        const currentVersion = existing ? existing.version : 0;
        // Version AND immutable row identity: a recreated row that climbs back
        // to the same version number still fails on rowId.
        const identityMismatch = expectedRowId !== undefined && existing && existing.rowId !== expectedRowId;
        if (currentVersion !== expectedVersion || identityMismatch) {
          throw new ConflictException({
            message: 'This translation changed since it was loaded.',
            currentValue: existing ? existing.value : null,
            currentVersion,
            currentRowId: existing ? existing.rowId : null,
          });
        }
      } else {
        existing = await tx.translation.findUnique({
          where: { keyId_localeCode: { keyId, localeCode: locale } },
        });
      }
      // Editing the text resets review: new wording has not been reviewed.
      const status = existing && existing.value === value ? existing.status : 'UNVERIFIED';
      // MT provenance tracks the TEXT: only an actual text/forms change
      // clears it. Status-only or metadata edits (and identical resaves)
      // keep the provenance of the wording they did not change.
      const pluralChanged = pluralForms !== undefined && canonPlural(existing?.pluralForms) !== canonPlural(pluralForms);
      const contentChanged = !existing || existing.value !== value || pluralChanged;
      let translation;
      if (!existing && expectedVersion !== undefined) {
        // Create-only write: ON CONFLICT DO NOTHING turns a concurrent create
        // into a conflict instead of a silent overwrite.
        const created = await tx.$queryRaw<{ keyId: string }[]>`
          INSERT INTO "translations" ("keyId", "projectId", "localeCode", "value", "status", "version", "pluralForms", "updatedAt")
          VALUES (${keyId}::uuid, ${projectId}::uuid, ${locale}, ${value}, ${status}, 1, ${pluralForms ? JSON.stringify(pluralForms) : null}::jsonb, now())
          ON CONFLICT ("keyId", "localeCode") DO NOTHING RETURNING "keyId"`;
        if (!created[0]) {
          throw new ConflictException({ message: 'This translation was created concurrently.', currentValue: null, currentVersion: null });
        }
        translation = await tx.translation.findUniqueOrThrow({ where: { keyId_localeCode: { keyId, localeCode: locale } } });
      } else {
        translation = await tx.translation.upsert({
          where: { keyId_localeCode: { keyId, localeCode: locale } },
          create: { keyId, projectId, localeCode: locale, value, version: 1, ...(pluralForms ? { pluralForms } : {}) },
          update: { value, status, version: { increment: 1 }, ...(contentChanged ? { mtScore: null, mtProvider: null } : {}), ...(pluralForms ? { pluralForms } : {}) },
        });
      }
      if (value) await this.rememberTx(tx, projectId, project.baseLocale, keyId, locale, value);
      if (!existing || existing.value !== value || existing.status !== status || pluralChanged) {
        await tx.translationHistory.create({
          data: { keyId, localeCode: locale, value,
            previousValue: existing?.value ?? null, status, changedById: userId },
        });
        await this.activity.record(tx, {
          projectId, actorId: userId, action: 'translation.value',
          keyName: key.name, localeCode: locale,
          detail: { previousValue: truncate(existing?.value ?? ''), value: truncate(value) },
        });
      }
      return translation;
    }).then((translation) => {
      // Webhooks are fire-and-forget: delivery must never fail the write.
      this.webhooks.deliver(projectId, 'translation.updated', {
        key: key.name, locale, value,
      }).catch(() => {});
      // Automations fire-and-forget too; the service enforces the trigger
      // bounds (main branch, base locale) and never throws.
      this.automations.fire(projectId, 'translation.value', {
        keyId, keyName: key.name, branchName: key.branch.name, localeCode: locale, actorId: userId,
      }).catch(() => {});
      return translation;
    });
  }

  // Review queue bulk transition: set one status for many translations in a
  // single locale at once. The update is ONE atomic UPDATE ... RETURNING whose
  // WHERE re-checks every condition at write time, so a concurrent edit that
  // changes a row's status or value after a preview excludes that row from the
  // commit. Scope: the given locale only; only rows whose CURRENT status
  // matches `from` (when given); optionally narrowed to keys matching search/
  // tag; empty values are never marked reviewed-or-anything (an empty string
  // is not a translation). dryRun returns the count without writing.
  async bulkSetStatus(userId: string, projectId: string, input: {
    locale: string; status: string; from?: string; search?: string; tag?: string; keyIds?: string[]; branch?: string; dryRun?: boolean; notChangedSince?: string;
  }) {
    const { locale, status, from, search, tag, keyIds, branch, dryRun, notChangedSince } = input;
    await this.projects.assertLocaleWrite(userId, projectId, [locale]);
    const project = await this.projects.getFor(userId, projectId);
    this.assertKnownStatus(project, status);
    if (!project.locales.some((l) => l.code === locale)) {
      throw new BadRequestException(`Locale ${locale} is not part of this project`);
    }
    const branchRow = await this.branches.branchFor(projectId, branch);
    const keyConditions = [
      Prisma.sql`k."projectId" = ${projectId}::uuid`,
      Prisma.sql`k."branchId" = ${branchRow.id}::uuid`,
    ];
    if (search) keyConditions.push(Prisma.sql`k."name" ILIKE ${'%' + search + '%'}`);
    if (tag) keyConditions.push(Prisma.sql`k."tags" @> ARRAY[${tag}]::text[]`);
    if (keyIds?.length) keyConditions.push(Prisma.sql`k."id" = ANY(${keyIds}::uuid[])`);
    const conditions = [
      Prisma.sql`t."projectId" = ${projectId}::uuid`,
      Prisma.sql`t."localeCode" = ${locale}`,
      Prisma.sql`t."status" <> ${status}`,
      Prisma.sql`t."value" <> ''`,
      ...(from ? [Prisma.sql`t."status" = ${from}`] : []),
      Prisma.sql`t."keyId" IN (SELECT k."id" FROM "keys" k WHERE ${Prisma.join(keyConditions, ' AND ')})`,
    ];
    // Optimistic preview: the client passes the preview's DB-server time back
    // as notChangedSince, so any row written after the preview (value edit,
    // status round-trip, newly matching row) is excluded from the commit.
    // updatedAt bumps on every write; the timestamp comes from the DB server,
    // not the client, so there is no clock-skew window.
    // updatedAt columns are timestamp-without-tz holding UTC wall time, so
    // the preview timestamp is produced and compared as a naive UTC literal:
    // no session-timezone conversion can shift the window.
    if (notChangedSince !== undefined) {
      if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{6}$/.test(notChangedSince)) {
        throw new BadRequestException('notChangedSince must be the previewAt value from a dry-run preview');
      }
      conditions.push(Prisma.sql`t."updatedAt" <= ${notChangedSince}::timestamp`);
    }
    const where = Prisma.join(conditions, ' AND ');
    if (dryRun) {
      // statement_timestamp() matches the READ COMMITTED statement snapshot
      // that count(*) actually sees (now() is transaction start and could be
      // earlier); microseconds match updatedAt's stored precision.
      const rows = await this.prisma.$queryRaw<{ count: bigint; now: string }[]>(
        Prisma.sql`SELECT count(*) AS count, to_char(statement_timestamp() AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US') AS now FROM "translations" t WHERE ${where}`);
      return { matched: Number(rows[0].count), updated: 0, previewAt: rows[0].now };
    }
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.$queryRaw<{ keyId: string; value: string }[]>(
        Prisma.sql`UPDATE "translations" t SET "status" = ${status}, "version" = t."version" + 1 WHERE ${where} RETURNING t."keyId" AS "keyId", t."value" AS "value"`);
      // Task key locks apply to bulk status moves too; a violation throws
      // and rolls the whole UPDATE back (no partial bulk commit).
      if (updated.length) await this.tasks.assertKeysEditable(tx, userId, projectId, updated.map((t) => t.keyId));
      if (updated.length) {
        await tx.translationHistory.createMany({
          data: updated.map((t) => ({ keyId: t.keyId, localeCode: locale, value: t.value, previousValue: t.value, status, changedById: userId })),
        });
        await this.activity.record(tx, {
          projectId, actorId: userId, action: 'translation.status',
          detail: { bulk: true, locale, to: status, from: from ?? null, count: updated.length },
        });
      }
      return { matched: updated.length, updated: updated.length, previewAt: null };
    });
  }

  async setStatus(userId: string, projectId: string, keyId: string, locale: string, status: string, expectedVersion?: number, expectedRowId?: string) {
    await this.projects.assertLocaleWrite(userId, projectId, [locale]);
    const project = await this.projects.getFor(userId, projectId);
    this.assertKnownStatus(project, status);
    const key = await this.prisma.key.findFirst({ where: { id: keyId, projectId }, select: { name: true } });
    if (!key) throw new NotFoundException('Translation not found');
    return this.prisma.$transaction(async (tx) => {
      await this.tasks.assertKeysEditable(tx, userId, projectId, [keyId]);
      const rows = await tx.$queryRaw<{ value: string; status: string; version: number; rowId: string }[]>`
        SELECT "value", "status", "version", "rowId" FROM "translations"
        WHERE "keyId" = ${keyId}::uuid AND "localeCode" = ${locale} FOR UPDATE`;
      const existing = rows[0];
      if (!existing) throw new NotFoundException('Translation not found');
      if ((expectedVersion !== undefined && existing.version !== expectedVersion)
        || (expectedRowId !== undefined && existing.rowId !== expectedRowId)) {
        throw new ConflictException('This translation changed since it was loaded. Reload before reviewing.');
      }
      const translation = await tx.translation.update({
        where: { keyId_localeCode: { keyId, localeCode: locale } },
        // Status changes bump the value-conflict token too: an in-context
        // frame holding the old version must conflict instead of silently
        // resetting a newer review decision by saving text over it.
        data: { status, version: { increment: 1 } },
      });
      if (existing.status !== status) {
        await tx.translationHistory.create({
          data: { keyId, localeCode: locale, value: existing.value,
            previousValue: existing.value, status, changedById: userId },
        });
        await this.activity.record(tx, {
          projectId, actorId: userId, action: 'translation.status',
          keyName: key.name, localeCode: locale,
          detail: { from: existing.status, to: status },
        });
      }
      return translation;
    });
  }

  // Auto-populate translation memory from a saved target value. Empty sources
  // or targets are never remembered; base-locale saves are their own source.
  private async rememberTx(tx: Parameters<Parameters<PrismaService['$transaction']>[0]>[0],
    projectId: string, baseLocale: string, keyId: string, locale: string, value: string) {
    return rememberValueTx(tx, projectId, baseLocale, keyId, locale, value);
  }

  // Dice bigram similarity over Unicode scalars. Canonically equivalent
  // or case-only spellings can score 1 without being an exact stored pair.
  private static similarity(a: string, b: string): number {
    if (!a || !b) return 0;
    const normalize = (value: string) => value.normalize('NFC').toLowerCase().normalize('NFC');
    const normalizedA = normalize(a), normalizedB = normalize(b);
    if (normalizedA === normalizedB) return 1;
    const pointsA = Array.from(normalizedA), pointsB = Array.from(normalizedB);
    if (pointsA.length < 2 || pointsB.length < 2) return 0;
    const grams = (points: string[]) => {
      const g = new Map<string, number>();
      for (let i = 0; i < points.length - 1; i++) {
        const pair = points[i] + points[i + 1];
        g.set(pair, (g.get(pair) ?? 0) + 1);
      }
      return g;
    };
    const ga = grams(pointsA), gb = grams(pointsB);
    let overlap = 0;
    for (const [pair, count] of ga) overlap += Math.min(count, gb.get(pair) ?? 0);
    return (2 * overlap) / (pointsA.length + pointsB.length - 2);
  }

  private checkedXmlExport(xml: string, format: string, locale: string) {
    // Inspect only what will be emitted, including paired sources and the
    // actual plural forms. Do not drop or rewrite any saved characters.
    if (hasForbiddenXmlChars(xml)) {
      throw new UnprocessableEntityException(`Cannot export ${format} for ${locale}: the selected data contains characters not allowed in XML 1.0. Correct the affected text or choose a non-XML export.`);
    }
    return xml;
  }

  async exportTmx(userId: string, projectId: string, locale: string) {
    const project = await this.projects.getFor(userId, projectId);
    if (!project.locales.some((l) => l.code === locale) || locale === project.baseLocale) {
      throw new BadRequestException(`Locale ${locale} is not a target locale of this project`);
    }
    const entries = await this.prisma.tmEntry.findMany({
      where: { projectId, localeCode: locale, sourceLocaleCode: project.baseLocale, targetText: { not: '' } },
      orderBy: { sourceText: 'asc' },
    });
    return this.checkedXmlExport(toTmx(entries.map((e): [string, string] => [e.sourceText, e.targetText]), project.baseLocale, locale), 'TMX', locale);
  }

  async suggest(userId: string, projectId: string, locale: unknown, source: unknown) {
    const project = await this.projects.getFor(userId, projectId);
    if (typeof locale !== 'string' || typeof source !== 'string') {
      throw new BadRequestException('locale and source must each be a single string');
    }
    if (!project.locales.some((l) => l.code === locale) || locale === project.baseLocale) {
      throw new BadRequestException(`Locale ${locale} is not a target locale of this project`);
    }
    if (!source.trim()) return { suggestions: [] };
    const localeScope = { projectId, localeCode: locale, sourceLocaleCode: project.baseLocale };
    const pairFields = { sourceText: true, targetText: true } as const;
    // Use the unique key for exact lookup. Only fuzzy scoring is limited to
    // recent entries, and it cannot displace or duplicate an exact match.
    const [exact, recent] = await Promise.all([
      this.prisma.tmEntry.findUnique({
        where: { projectId_localeCode_sourceLocaleCode_sourceText: { ...localeScope, sourceText: source } },
        select: pairFields,
      }),
      this.prisma.tmEntry.findMany({
        where: { ...localeScope, sourceText: { not: source }, targetText: { not: '' } },
        select: pairFields,
        orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
        take: 500,
      }),
    ]);
    const suggestions = recent
      .map((e) => ({ ...e, score: TranslationsService.similarity(source, e.sourceText) }))
      .filter((e) => e.score >= 0.5)
      .sort((x, y) => y.score - x.score)
      .slice(0, exact?.targetText ? 4 : 5);
    if (exact?.targetText) suggestions.unshift({ ...exact, score: 1 });
    return { suggestions };
  }

  async history(userId: string, projectId: string, keyId: string, locale: string) {
    await this.projects.getFor(userId, projectId);
    const key = await this.prisma.key.findFirst({ where: { id: keyId, projectId } });
    if (!key) throw new NotFoundException('Key not found');
    return this.prisma.translationHistory.findMany({
      where: { keyId, localeCode: locale },
      include: { changedBy: { select: { displayName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }

  async exportJsonQuery(userId: string, projectId: string, locale: string, flat: unknown, format: unknown, branch: unknown) {
    await this.projects.getFor(userId, projectId);
    if (flat !== undefined && typeof flat !== 'string') {
      throw new BadRequestException('flat must be a single string');
    }
    if (format !== undefined && typeof format !== 'string') {
      throw new BadRequestException('format must be a single string');
    }
    return this.exportJson(userId, projectId, locale, flat === 'true' || format === 'flat', branch);
  }

  private async projectForLocaleExport(userId: string, projectId: string, locale: string) {
    const project = await this.projects.getFor(userId, projectId);
    // Keep missing configurations distinct from configured locales with no
    // translations. A successful empty export can overwrite a real file.
    if (!project.locales.some(({ code }) => code === locale)) {
      throw new NotFoundException('Locale is not configured for this project');
    }
    return project;
  }

  async exportJson(userId: string, projectId: string, locale: string, flat: boolean, branch?: unknown) {
    await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const translations = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id } },
      include: { key: true },
      orderBy: { key: { name: 'asc' } },
    });
    const map: Record<string, string> = Object.create(null);
    const forms = new Map<string, Record<string, string>>();
    for (const t of translations) {
      map[t.key.name] = t.value;
      const stored = t.pluralForms as Record<string, string> | null;
      if (t.key.isPlural && stored && Object.keys(stored).length > 0) forms.set(t.key.name, stored);
    }
    // Flat output stays one value per key so CSV, XLSX, YAML and the bundle
    // keep a string map. Nested output writes a plural key as its category
    // object, the shape the reference product uses for JSON plurals.
    if (flat || forms.size === 0) return flat ? map : unflattenJson(map);
    const values: Record<string, unknown> = Object.create(null);
    for (const [name, value] of Object.entries(map)) {
      const stored = forms.get(name);
      if (!stored) { values[name] = value; continue; }
      const ordered: Record<string, string> = Object.create(null);
      for (const category of JSON_PLURAL_CATEGORY_ORDER) {
        if (typeof stored[category] === 'string') ordered[category] = stored[category];
      }
      values[name] = ordered;
    }
    return unflattenJson(values);
  }

  // The key/value shape CSV and XLSX share: plain keys from the flat map plus
  // one row per plural category the locale can reach.
  private async keyValueRows(userId: string, projectId: string, locale: string, branch: unknown): Promise<[string, string][]> {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const pluralTranslations = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id, isPlural: true } },
      include: { key: true },
    });
    const forms = new Map<string, Record<string, string>>();
    for (const t of pluralTranslations) {
      const stored = t.pluralForms as Record<string, string> | null;
      if (stored && Object.keys(stored).length > 0) forms.set(t.key.name, stored);
    }
    const { rows: pluralRows, names } = csvPluralRows(forms, pluralCategories(locale) || []);
    return [
      ...Object.entries(flat).filter(([name]) => !names.has(name)),
      ...pluralRows,
    ].sort(([a], [b2]) => a.localeCompare(b2));
  }

  async exportCsv(userId: string, projectId: string, locale: string, mode?: unknown, branch?: unknown) {
    const rows = await this.keyValueRows(userId, projectId, locale, branch);
    if (mode !== undefined && typeof mode !== 'string') {
      throw new BadRequestException('mode must be a single string');
    }
    return toCsv(rows, { spreadsheetSafe: mode !== 'raw' });
  }

  async exportXlsx(userId: string, projectId: string, locale: string, branch?: unknown): Promise<Buffer> {
    const rows = await this.keyValueRows(userId, projectId, locale, branch);
    return toXlsx(this.checkedXmlExport(xlsxSheetXml(rows), 'Excel .xlsx', locale));
  }

  async exportAndroid(userId: string, projectId: string, locale: string, branch?: unknown) {
    await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const translations = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id } },
      include: { key: true },
      orderBy: { key: { name: 'asc' } },
    });
    const rows: [string, string][] = [];
    const plurals: [string, Record<string, string>][] = [];
    for (const t of translations) {
      // Do not emit a resource AAPT2 would rename or read as nameless. Other
      // formats still expose the exact saved name; the export changes no data.
      if (!hasForbiddenXmlChars(t.key.name) && !isAndroidResourceName(t.key.name)) {
        throw new UnprocessableEntityException({ statusCode: 422, code: 'ANDROID_XML_EXPORT_KEY_NAME',
          message: 'Some saved key names are not valid Android resource names. Choose JSON to preserve the saved names.' });
      }
      const forms = t.pluralForms as Record<string, string> | null;
      // Plural key with stored forms -> <plurals>. A plural key without forms
      // falls back to a plain <string> from value (documented, lossy for the
      // plural intent but valid Android).
      if (t.key.isPlural && forms && Object.keys(forms).length > 0) plurals.push([t.key.name, forms]);
      else {
        if (!hasForbiddenXmlChars(t.value) && hasAndroidNonPositionalSubstitutions(t.value)) {
          throw new UnprocessableEntityException({statusCode:422,code:'ANDROID_XML_EXPORT_POSITIONAL',
            message:'Some saved Android strings use multiple substitutions without explicit positions. Review the arguments or choose JSON to preserve the saved values.'});
        }
        rows.push([t.key.name, t.value]);
      }
    }
    return this.checkedXmlExport(toAndroidXml(rows, plurals), 'Android XML', locale);
  }

  async exportStringsdict(userId: string, projectId: string, locale: string, branch?: unknown) {
    await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const translations = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id, isPlural: true } },
      include: { key: true },
      orderBy: { key: { name: 'asc' } },
    });
    const plurals: [string, Record<string, string>][] = [];
    for (const t of translations) {
      const forms = t.pluralForms as Record<string, string> | null;
      // Only plural keys WITH stored forms appear; a plural key without
      // forms has no stringsdict representation (documented).
      if (forms && Object.keys(forms).length > 0) plurals.push([t.key.name, forms]);
    }
    return this.checkedXmlExport(toStringsdict(plurals), '.stringsdict', locale);
  }

  // Apple .xcstrings: one catalog for the target language, in the shape Xcode
  // writes. Plural keys with stored forms keep them as variations.plural; a
  // plural key without forms falls back to its plain value (documented).
  async exportXcstrings(userId: string, projectId: string, locale: string, branch?: unknown) {
    const project = await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const translations = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id } },
      include: { key: true },
      orderBy: { key: { name: 'asc' } },
    });
    const rows: XcstringsExportRow[] = translations.map((t) => {
      const forms = t.pluralForms as Record<string, string> | null;
      if (t.key.isPlural && forms && Object.keys(forms).length > 0) return { key: t.key.name, forms };
      return { key: t.key.name, value: t.value };
    });
    return toXcstrings(rows, project.baseLocale, locale);
  }

  async exportIos(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    for (const [name, value] of await this.pluralJsonValues(projectId, locale, branch)) flat[name] = value;
    return toIosStrings(Object.entries(flat).sort(([a], [b]) => a.localeCompare(b)));
  }

  async exportPo(userId: string, projectId: string, locale: string, branch?: unknown) {
    await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const translations = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id } },
      include: { key: true },
      orderBy: { key: { name: 'asc' } },
    });
    const rows: [string, string][] = [];
    const plurals: [string, Record<string, string>][] = [];
    for (const t of translations) {
      const forms = t.pluralForms as Record<string, string> | null;
      // Plural key with stored forms -> msgid_plural entry, but only when
      // the locale has a verified Plural-Forms table entry; otherwise a
      // plain msgid/msgstr from value (documented, lossy for the intent).
      if (t.key.isPlural && forms && Object.keys(forms).length > 0) plurals.push([t.key.name, forms]);
      else rows.push([t.key.name, t.value]);
    }
    return toPo(rows, plurals, locale);
  }

  async exportPot(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    return toPot(Object.entries(flat).sort(([a], [b]) => a.localeCompare(b)));
  }

  async exportXliff(userId: string, projectId: string, locale: string, branch?: unknown, includeUntranslated?: unknown, version?: unknown) {
    const project = await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    if (includeUntranslated !== undefined && includeUntranslated !== 'true' && includeUntranslated !== 'false') {
      throw new BadRequestException('includeUntranslated must be a single true or false');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const base = project.baseLocale;
    const includeSourceOnly = includeUntranslated === 'true' && base !== locale;
    // Read both locales from the same branch query. A default target export
    // only reads the sources that correspond to actual target rows.
    const translations = await this.prisma.translation.findMany({
      where: {
        projectId, localeCode: { in: base === locale ? [locale] : [base, locale] },
        key: { branchId: b.id, ...(base === locale || includeSourceOnly ? {} : { translations: { some: { projectId, localeCode: locale } } }) },
      },
      select: { keyId: true, key: { select: { name: true } }, localeCode: true, value: true },
    });
    const sources = new Map(translations.filter(t => t.localeCode === base).map(t => [t.keyId, t]));
    const targets = new Set<string>();
    const rows: XliffExportRow[] = [];
    for (const t of translations) {
      if (t.localeCode !== locale) continue;
      targets.add(t.keyId);
      rows.push([t.key.name, sources.get(t.keyId)?.value ?? '', t.value]);
    }
    if (includeSourceOnly) {
      for (const [id, source] of sources) {
        if (!targets.has(id)) rows.push([source.key.name, source.value, undefined]);
      }
    }
    rows.sort(([a], [z]) => a.localeCompare(z));
    // XLIFF has no plural structure, so a plural key carries its forms as one
    // JSON object in the target text (the documented json_string shape).
    for (const [name, value] of await this.pluralJsonValues(projectId, locale, branch)) {
      for (const row of rows) if (row[0] === name && row[2] !== undefined) row[2] = value;
    }
    if (version === '2.0') {
      if (rows.some(([key]) => !isXliff20UnitId(key))) {
        throw new UnprocessableEntityException({ statusCode: 422, code: 'XLIFF_20_EXPORT_KEY_NAME',
          message: 'Cannot export XLIFF 2.0: each selected key must be an XML name token without spaces. Choose XLIFF 1.2 or another format to keep the original keys.' });
      }
      return this.checkedXmlExport(toXliff20(rows, base, locale), 'XLIFF 2.0', locale);
    }
    return this.checkedXmlExport(toXliff(rows, base, locale), 'XLIFF', locale);
  }

  // Formats with no plural structure carry a plural key as one JSON object
  // value in the documented json_string shape. One query, reused by every
  // exporter that has no plural syntax of its own.
  private async pluralJsonValues(projectId: string, locale: string, branch: unknown): Promise<Map<string, string>> {
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const rows = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id, isPlural: true } },
      include: { key: true },
    });
    const values = new Map<string, string>();
    for (const t of rows) {
      const stored = t.pluralForms as Record<string, string> | null;
      if (stored && Object.keys(stored).length > 0) values.set(t.key.name, pluralJsonValue(stored));
    }
    return values;
  }

  // A value that is a JSON category object is a plural key, not plain text.
  private splitPluralValues(rows: [string, string][]): {
    entries: Record<string, unknown>;
    plurals: Record<string, Record<string, string>>;
  } {
    const entries: Record<string, unknown> = Object.create(null);
    const plurals: Record<string, Record<string, string>> = Object.create(null);
    for (const [name, value] of rows) {
      const forms = readPluralJsonValue(value);
      if (forms) {
        plurals[name] = forms;
        entries[name] = forms.other;
      } else {
        entries[name] = value;
      }
    }
    return { entries, plurals };
  }

  async exportResx(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    for (const [name, value] of await this.pluralJsonValues(projectId, locale, branch)) flat[name] = value;
    return this.checkedXmlExport(toResx(Object.entries(flat).sort(([a], [b]) => a.localeCompare(b))), 'RESX', locale);
  }

  // React Native (i18n): the nested JSON export is already the module body, so
  // the writer is one serialization and nested keys keep their structure.
  async exportReactNative(userId: string, projectId: string, locale: string, branch?: unknown) {
    const nested = (await this.exportJson(userId, projectId, locale, false, branch)) as Record<string, unknown>;
    return toReactNative(nested);
  }

  // Salesforce Translation (bilingual .stf): the saved value per key with the
  // base-locale text as the LABEL column. The OUT OF DATE column is not tracked
  // here, so export always writes the current marker.
  async exportStf(userId: string, projectId: string, locale: string, branch?: unknown) {
    const project = await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const translations = await this.prisma.translation.findMany({
      where: {
        projectId,
        localeCode: { in: project.baseLocale === locale ? [locale] : [project.baseLocale, locale] },
        key: { branchId: b.id },
      },
      select: { key: { select: { name: true } }, localeCode: true, value: true },
    });
    const base = new Map<string, string>();
    const target = new Map<string, string>();
    for (const t of translations) {
      if (t.localeCode === project.baseLocale) base.set(t.key.name, t.value);
      if (t.localeCode === locale) target.set(t.key.name, t.value);
    }
    const invalid = [...target.keys()].find((name) => !isStfWritableKey(name));
    if (invalid !== undefined) {
      throw new UnprocessableEntityException({ statusCode: 422, code: 'STF_EXPORT_KEY_NAME',
        message: 'Cannot export Salesforce Translation: a key may not contain a tab or a line break. Choose JSON or another format to keep the original keys.' });
    }
    const rows = [...target].map(([key, value]) => ({ key, label: base.get(key) ?? value, value }));
    return toStf(rows, locale);
  }

  // SubRip cues are keyed by their timecode line, so every selected key must
  // already be one; the export renumbers the cues in timecode order.
  async exportSrt(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    const invalid = Object.keys(flat).find((name) => !isSrtTimecode(name));
    if (invalid !== undefined) {
      throw new UnprocessableEntityException({ statusCode: 422, code: 'SRT_EXPORT_KEY_NAME',
        message: 'Cannot export SubRip: every selected key must be a SubRip timecode line such as 00:02:17,440 --> 00:02:20,375. Choose JSON or another format to keep the original keys.' });
    }
    return toSrt(Object.entries(flat));
  }

  async exportJs(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    for (const [name, value] of await this.pluralJsonValues(projectId, locale, branch)) flat[name] = value;
    return toJsModule(Object.entries(flat));
  }

  async exportIni(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    for (const [name, value] of await this.pluralJsonValues(projectId, locale, branch)) flat[name] = value;
    return toIni(Object.entries(flat));
  }

  async exportProperties(userId: string, projectId: string, locale: string, branch?: unknown, encoding?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    if (encoding !== undefined && encoding !== 'utf8' && encoding !== 'ascii') {
      throw new BadRequestException('encoding must be utf8 or ascii');
    }
    for (const [name, value] of await this.pluralJsonValues(projectId, locale, branch)) flat[name] = value;
    return toProperties(Object.entries(flat).sort(([a], [b2]) => a.localeCompare(b2)), encoding === 'ascii' ? 'ascii' : 'utf8');
  }

  async exportArb(userId: string, projectId: string, locale: string, branch?: unknown) {
    await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const translations = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id } },
      include: { key: true },
      orderBy: { key: { name: 'asc' } },
    });
    const rows: [string, string][] = [];
    const plurals: [string, Record<string, string>][] = [];
    for (const t of translations) {
      // ARB reserves leading @ for metadata, including our @@locale field.
      // Never produce a file that would reinterpret a translation as metadata.
      if (t.key.name.startsWith('@')) {
        throw new UnprocessableEntityException({ statusCode: 422, code: 'ARB_RESERVED_KEY',
          message: `Cannot export ARB for ${locale}: translation keys starting with @ are interpreted as metadata. Rename the affected keys or export as JSON instead.` });
      }
      const forms = t.pluralForms as Record<string, string> | null;
      // Plural key with stored forms -> one ICU plural message (variable
      // name normalized to "count", documented). A plural key without forms
      // falls back to a plain entry from value (documented, lossy for the
      // plural intent but valid ARB).
      if (t.key.isPlural && forms && Object.keys(forms).length > 0) plurals.push([t.key.name, forms]);
      else rows.push([t.key.name, t.value]);
    }
    return toArb(rows, plurals, locale);
  }

  async exportPlist(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    for (const [name, value] of await this.pluralJsonValues(projectId, locale, branch)) flat[name] = value;
    return toPlist(Object.entries(flat));
  }

  async exportPhp(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    return toPhpArray(Object.entries(flat));
  }

  async exportQtTs(userId: string, projectId: string, locale: string, branch?: unknown) {
    await this.projectForLocaleExport(userId, projectId, locale);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    const b = await this.branches.branchFor(projectId, typeof branch === 'string' ? branch : undefined);
    const translations = await this.prisma.translation.findMany({
      where: { projectId, localeCode: locale, key: { branchId: b.id } },
      include: { key: true },
      orderBy: { key: { name: 'asc' } },
    });
    const categories = pluralCategories(locale) || [];
    const rows: [string, string][] = [];
    const plurals: [string, Record<string, string>][] = [];
    for (const t of translations) {
      const forms = t.pluralForms as Record<string, string> | null;
      const complete = categories.length > 0 && !!forms &&
        categories.every((c) => typeof forms[c] === 'string' && forms[c] !== '');
      if (t.key.isPlural && complete) plurals.push([t.key.name, forms as Record<string, string>]);
      else rows.push([t.key.name, t.value]);
    }
    return toQtTs(rows, locale, plurals);
  }

  async exportYaml(userId: string, projectId: string, locale: string, branch?: unknown) {
    const flat = (await this.exportJson(userId, projectId, locale, true, branch)) as Record<string, string>;
    for (const [name, value] of await this.pluralJsonValues(projectId, locale, branch)) flat[name] = value;
    return toYaml(Object.entries(flat).sort(([a], [b]) => a.localeCompare(b)), locale);
  }

  // Export every project locale (base included) as one store-only zip with
  // one entry per locale in the requested format. Same read boundary as the
  // single-locale exports (team membership via projects.getFor); the branch
  // query scopes entries the same way. Entry bytes reuse the per-locale
  // exporters, so text formats are byte-equal to their single-locale
  // endpoints; the json entry is the flat map pretty-printed (the flat
  // endpoint body is the same map, serialized without whitespace).
  async exportBundle(userId: string, projectId: string, format: string, branch?: unknown, mode?: unknown, encoding?: unknown): Promise<{ zip: Buffer; filename: string }> {
    const exporters: Record<string, { ext: string; run: (locale: string) => Promise<string | Buffer> }> = {
      json: { ext: '.json', run: async (l) => JSON.stringify(await this.exportJson(userId, projectId, l, true, branch), null, 2) + '\n' },
      // Same default as the single-locale CSV export: spreadsheet-safe.
      // mode=raw opts into the lossless variant explicitly.
      csv: { ext: '.csv', run: (l) => this.exportCsv(userId, projectId, l, mode, branch) },
      android: { ext: '.xml', run: (l) => this.exportAndroid(userId, projectId, l, branch) },
      ios: { ext: '.strings', run: (l) => this.exportIos(userId, projectId, l, branch) },
      stringsdict: { ext: '.stringsdict', run: (l) => this.exportStringsdict(userId, projectId, l, branch) },
      po: { ext: '.po', run: (l) => this.exportPo(userId, projectId, l, branch) },
      pot: { ext: '.pot', run: (l) => this.exportPot(userId, projectId, l, branch) },
      xliff: { ext: '.xlf', run: (l) => this.exportXliff(userId, projectId, l, branch) },
      resx: { ext: '.resx', run: (l) => this.exportResx(userId, projectId, l, branch) },
      properties: { ext: '.properties', run: (l) => this.exportProperties(userId, projectId, l, branch, encoding) },
      ini: { ext: '.ini', run: (l) => this.exportIni(userId, projectId, l, branch) },
      js: { ext: '.js', run: (l) => this.exportJs(userId, projectId, l, branch) },
      srt: { ext: '.srt', run: (l) => this.exportSrt(userId, projectId, l, branch) },
      stf: { ext: '.stf', run: (l) => this.exportStf(userId, projectId, l, branch) },
      reactnative: { ext: '.js', run: (l) => this.exportReactNative(userId, projectId, l, branch) },
      qt: { ext: '.ts', run: (l) => this.exportQtTs(userId, projectId, l, branch) },
      php: { ext: '.php', run: (l) => this.exportPhp(userId, projectId, l, branch) },
      plist: { ext: '.plist', run: (l) => this.exportPlist(userId, projectId, l, branch) },
      arb: { ext: '.arb', run: (l) => this.exportArb(userId, projectId, l, branch) },
      yaml: { ext: '.yaml', run: (l) => this.exportYaml(userId, projectId, l, branch) },
      xcstrings: { ext: '.xcstrings', run: (l) => this.exportXcstrings(userId, projectId, l, branch) },
      xlsx: { ext: '.xlsx', run: (l) => this.exportXlsx(userId, projectId, l, branch) },
    };
    const exporter = Object.prototype.hasOwnProperty.call(exporters, format) ? exporters[format] : undefined;
    if (!exporter) throw new BadRequestException(`Unknown bundle format ${format}; expected one of ${Object.keys(exporters).join(', ')}`);
    const project = await this.projects.getFor(userId, projectId);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    if (mode !== undefined && typeof mode !== 'string') {
      throw new BadRequestException('mode must be a single string');
    }
    if (encoding !== undefined && (format !== 'properties' || (encoding !== 'utf8' && encoding !== 'ascii'))) {
      throw new BadRequestException('encoding must be utf8 or ascii and is only supported for properties bundles');
    }
    const locales = project.locales.map((l) => l.code).sort((a, b) => a.localeCompare(b));
    const entries = [] as { name: string; data: Buffer }[];
    for (const locale of locales) {
      const content = await exporter.run(locale);
      // Text formats go in as UTF-8; the .xlsx entry is the workbook's own bytes.
      entries.push({ name: zipSafeName(locale) + exporter.ext, data: typeof content === 'string' ? Buffer.from(content, 'utf8') : content });
    }
    let zip: Buffer;
    try {
      zip = buildZip(entries);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (message.startsWith('zip size limit')) throw new PayloadTooLargeException(message);
      throw new BadRequestException(`Cannot build bundle: ${message}`);
    }
    return { zip, filename: `${zipSafeName(project.slug)}-${format}.zip` };
  }

  // Import a bundle zip (the export-bundle shape): one entry per locale,
  // every entry in the declared format. Per-locale partial semantics mirror
  // the per-key partial single-file import: each locale imports through the
  // existing per-locale path (same grants, locks, atomicity), entries that
  // name no locale or the wrong extension are skipped with a reason, and a
  // locale whose import is rejected (grant, parse, lock) is reported without
  // aborting the others. Read path: readZip's store-only subset with CRC
  // verification and the shared archive budgets.
  async importBundle(userId: string, projectId: string, format: string, zip: Buffer, rawBranch?: unknown) {
    const branch = typeof rawBranch === 'string' ? rawBranch : undefined;
    const importers: Record<string, { ext: string; run: (locale: string, text: string) => Promise<unknown> }> = {
      json: { ext: '.json', run: (l, t) => this.importJson(userId, projectId, l, parseBundleJson(t), branch) },
      csv: { ext: '.csv', run: (l, t) => this.importCsv(userId, projectId, l, t, branch) },
      android: { ext: '.xml', run: (l, t) => this.importAndroid(userId, projectId, l, t, branch) },
      ios: { ext: '.strings', run: (l, t) => this.importIos(userId, projectId, l, t, branch) },
      stringsdict: { ext: '.stringsdict', run: (l, t) => this.importStringsdict(userId, projectId, l, t, branch) },
      po: { ext: '.po', run: (l, t) => this.importPo(userId, projectId, l, t, branch) },
      pot: { ext: '.pot', run: (l, t) => this.importPot(userId, projectId, l, t, branch) },
      xliff: { ext: '.xlf', run: (l, t) => this.importXliff(userId, projectId, l, t, branch) },
      resx: { ext: '.resx', run: (l, t) => this.importResx(userId, projectId, l, t, branch) },
      properties: { ext: '.properties', run: (l, t) => this.importProperties(userId, projectId, l, t, branch) },
      ini: { ext: '.ini', run: (l, t) => this.importIni(userId, projectId, l, t, branch) },
      js: { ext: '.js', run: (l, t) => this.importJs(userId, projectId, l, t, branch) },
      srt: { ext: '.srt', run: (l, t) => this.importSrt(userId, projectId, l, t, branch) },
      stf: { ext: '.stf', run: (l, t) => this.importStf(userId, projectId, l, t, branch) },
      reactnative: { ext: '.js', run: (l, t) => this.importReactNative(userId, projectId, l, t, branch) },
      qt: { ext: '.ts', run: (l, t) => this.importQtTs(userId, projectId, l, t, branch) },
      php: { ext: '.php', run: (l, t) => this.importPhp(userId, projectId, l, t, branch) },
      plist: { ext: '.plist', run: (l, t) => this.importPlist(userId, projectId, l, t, branch) },
      arb: { ext: '.arb', run: (l, t) => this.importArb(userId, projectId, l, t, branch) },
      yaml: { ext: '.yaml', run: (l, t) => this.importYaml(userId, projectId, l, t, branch) },
      xcstrings: { ext: '.xcstrings', run: (l, t) => this.importXcstrings(userId, projectId, l, t, branch) },
      xlsx: { ext: '.xlsx', run: (l, t) => this.importXlsx(userId, projectId, l, t, branch) },
    };
    const importer = Object.prototype.hasOwnProperty.call(importers, format) ? importers[format] : undefined;
    if (!importer) throw new BadRequestException(`Unknown bundle format ${format}; expected one of ${Object.keys(importers).join(', ')}`);
    const project = await this.projects.getFor(userId, projectId);
    if (rawBranch !== undefined && typeof rawBranch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    let entries;
    try {
      entries = readZip(zip);
    } catch (err) {
      throw new BadRequestException(err instanceof Error ? err.message : String(err));
    }
    const byStem = new Map<string, string>();
    for (const l of project.locales) {
      byStem.set(l.code, l.code); // exact match wins
    }
    const sanitized = new Map<string, string[]>();
    for (const l of project.locales) {
      const safe = zipSafeName(l.code);
      if (!byStem.has(safe)) sanitized.set(safe, [...(sanitized.get(safe) ?? []), l.code]);
    }
    const imported: Array<{ locale: string } & Record<string, unknown>> = [];
    const skipped: { name: string; reason: string }[] = [];
    const failedLocales: { locale: string; status: number; error: string }[] = [];
    for (const entry of entries) {
      if (entry.name.includes('/')) { skipped.push({ name: entry.name, reason: 'entry is inside a directory; bundle entries are flat' }); continue; }
      if (!entry.name.endsWith(importer.ext)) { skipped.push({ name: entry.name, reason: `expected a ${importer.ext} entry for format ${format}` }); continue; }
      const stem = entry.name.slice(0, -importer.ext.length);
      let locale = byStem.get(stem) ?? null;
      if (!locale) {
        const candidates = sanitized.get(stem) ?? [];
        if (candidates.length === 1) locale = candidates[0];
        else if (candidates.length > 1) { skipped.push({ name: entry.name, reason: `stem matches multiple locales (${candidates.join(', ')})` }); continue; }
      }
      if (!locale) { skipped.push({ name: entry.name, reason: 'no project locale matches the entry name' }); continue; }
      const little = entry.data[0] === 0xff && entry.data[1] === 0xfe;
      const big = entry.data[0] === 0xfe && entry.data[1] === 0xff;
      const bomUtf16FormatLabel = format === 'ios' ? 'iOS strings' : format === 'xliff' ? 'XLIFF' : format === 'resx' ? 'RESX' : format === 'android' ? 'Android XML' : format === 'stringsdict' ? 'iOS .stringsdict' : null;
      const encoding = bomUtf16FormatLabel && (little || big) ? (little ? 'utf-16le' : 'utf-16be') : 'utf-8';
      let text: string;
      if (format === 'xlsx') {
        // A workbook entry is binary; the importer takes it base64-encoded the
        // same way the single-file route does.
        if (entry.data.length > 1_500_000) { failedLocales.push({ locale, status: 413, error: 'entry exceeds the 1,500,000 byte per-workbook limit' }); continue; }
        text = entry.data.toString('base64');
      } else try {
        // Preserve each UTF-8 parser's BOM policy; for UTF-16 imports, use
        // the BOM to choose byte order and let the decoder consume it.
        text = new TextDecoder(encoding, { fatal: true, ignoreBOM: encoding === 'utf-8' }).decode(entry.data);
        if (bomUtf16FormatLabel && text.includes('\0')) throw new Error('NUL in translation text');
      } catch {
        const error = bomUtf16FormatLabel
          ? `${bomUtf16FormatLabel} bundle entry must contain valid UTF-8 or UTF-16 with a BOM`
          : 'Bundle entry must contain valid UTF-8 text';
        failedLocales.push({ locale, status: 400, error });
        continue;
      }
      if (text.length > 2_000_000) { failedLocales.push({ locale, status: 413, error: 'entry exceeds the 2,000,000 character per-file limit' }); continue; }
      try {
        const { branch: _entryBranch, ...res } = (await importer.run(locale, text)) as Record<string, unknown>;
        imported.push({ locale, ...res });
      } catch (err) {
        if (err instanceof HttpException) failedLocales.push({ locale, status: err.getStatus(), error: err.message });
        else throw err;
      }
    }
    return { format, branch: branch ?? 'main', imported, skipped, failedLocales };
  }

  private assertXmlImportCharacters(text: string) {
    // Validate literal XML 1.0 scalars even in discarded fields. Unicode
    // regex mode sees a valid surrogate pair as one supplementary scalar.
    if (hasForbiddenXmlChars(text)) {
      throw new BadRequestException({ statusCode: 400, code: 'XML_IMPORT_CHARACTERS_REJECTED',
        message: 'Invalid XML 1.0 text. Remove forbidden characters, such as control characters other than tabs or line breaks, or unpaired UTF-16 surrogate code units.' });
    }
  }

  // Single parse dispatch for every import format. The write path and the
  // dry-run preview share it, so both see identical parsing and identical
  // 400 rejections, in the same order (parse errors before grant checks).
  // CSV and XLSX share one row shape (key, value) and one plural convention
  // (name[category]), so they share the grouping and its two rejections.
  private entriesFromKeyValueRows(rows: [string, string][], locale: string | undefined, label: 'CSV' | 'XLSX') {
    const split = splitCsvPlurals(rows, locale ? pluralCategories(locale) || [] : []);
    if (split.ambiguous.length > 0) {
      throw new BadRequestException({ statusCode: 400, code: `${label}_PLURAL_AMBIGUOUS`,
        message: `${split.ambiguous[0]} appears both as a plain row and as plural rows` });
    }
    if (split.incomplete.length > 0) {
      throw new BadRequestException({ statusCode: 400, code: `${label}_PLURAL_INCOMPLETE`,
        message: `${split.incomplete[0]} has plural rows but no "other" row, which holds the stored value` });
    }
    if (Object.keys(split.plurals).length === 0) {
      return { entries: Object.fromEntries(split.entries), untranslatedSkipped: 0 };
    }
    return {
      entries: { ...Object.fromEntries(split.entries), ...Object.fromEntries(Object.entries(split.plurals).map(([name, f]) => [name, f.other])) },
      untranslatedSkipped: 0,
      plurals: split.plurals,
    };
  }

  private parseImport(dto: ImportJsonDto, locale?: string): { entries: Record<string, unknown>; untranslatedSkipped: number; nonTranslatableSkipped?: number; plurals?: Record<string, Record<string, string>> } {
    if (dto.pot != null) {
      const { rows, pluralEntries, rejected, duplicateIds, invalidCharset } = parsePo(dto.pot);
      if (invalidCharset) throw new BadRequestException({ statusCode: 400, code: 'GETTEXT_CHARSET_REJECTED',
        message: 'POT charset does not match a supported import encoding. Save the file as UTF-8 and update the charset in its header.' });
      if (duplicateIds) throw new BadRequestException({ statusCode: 400, code: 'GETTEXT_CATALOG_REJECTED',
        message: 'POT contains duplicate message IDs. Keep one live entry per ID.' });
      const total = rejected + pluralEntries.length;
      if (total > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'GETTEXT_CATALOG_REJECTED',
          message: `${total} POT ${total === 1 ? 'entry' : 'entries'} rejected: plurals (msgid_plural/msgstr[n]), contexts (msgctxt), missing msgstr and malformed strings are not supported` });
      }
      // POT is a template, not a translation delivery. The metadata header
      // is already omitted from rows; evaluate the fully decoded msgstr.
      if (rows.some(([, value]) => value !== '')) {
        throw new BadRequestException({ statusCode: 400, code: 'POT_TRANSLATIONS_NOT_ALLOWED',
          message: 'POT template contains a non-empty msgstr. Leave translation values empty for POT, or import the translated catalog as PO.' });
      }
      return { entries: Object.fromEntries(rows), untranslatedSkipped: 0 };
    }
    if (dto.xliff != null) {
      this.assertXmlImportCharacters(dto.xliff);
      const { rows, rejected, skipped, nonTranslatableSkipped, targetLanguageMismatch, invalidWhitespaceMode, invalidEquivalenceMode } = parseXliff(dto.xliff, locale);
      if (invalidWhitespaceMode) {
        throw new BadRequestException({ statusCode: 400, code: 'XLIFF_WHITESPACE_MODE_REJECTED',
          message: 'XLIFF xml:space must be default or preserve, or omitted.' });
      }
      if (invalidEquivalenceMode) {
        throw new BadRequestException({ statusCode: 400, code: 'XLIFF_EQUIVALENCE_MODE_REJECTED',
          message: 'XLIFF target equiv-trans must be yes or no, or omitted.' });
      }
      if (targetLanguageMismatch) {
        throw new BadRequestException({ statusCode: 400, code: 'XLIFF_TARGET_LOCALE_MISMATCH',
          message: targetLanguageMismatch === 'file'
            ? 'XLIFF file target-language does not match the import locale'
            : 'XLIFF target xml:lang does not match the import locale' });
      }
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'XLIFF_CATALOG_REJECTED',
          message: `${rejected} XLIFF element(s) rejected: use a plain-text XLIFF document, either 1.2 or the 2.0 subset, with an <xliff> root, all file sections in the same target locale, unique unit ids across the document and yes/no values for translate and target equiv-trans. XLIFF 1.2 accepts its supported placeholders, wrappers and code elements; XLIFF 2.0 accepts one <segment> per <unit> and supports <pc>, <sc>/<ec>, <ph>, <cp> for characters XML cannot carry, and the <sm>/<em>/<mrk> annotation markers. Each XLIFF 2.0 data reference must match an item in the same unit. Other versions, namespaces or markup are not supported` });
      }
      const { entries, plurals } = this.splitPluralValues(rows);
      return { entries, untranslatedSkipped: skipped, nonTranslatableSkipped,
        ...(Object.keys(plurals).length > 0 ? { plurals } : {}) };
    }
    if (dto.resx != null) {
      this.assertXmlImportCharacters(dto.resx);
      const { rows, rejected, nonTranslatableSkipped, invalidWhitespaceMode } = parseResx(dto.resx);
      if (invalidWhitespaceMode) {
        throw new BadRequestException({ statusCode: 400, code: 'RESX_WHITESPACE_MODE_REJECTED',
          message: 'RESX xml:space must be default or preserve, or omitted.' });
      }
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'RESX_CATALOG_REJECTED',
          message: `${rejected} RESX data row(s) rejected. Put each <data> directly inside <root> with a unique name. String resources need one <value> and at most one plain <comment>, with only whitespace between them. Put <metadata> and <assembly> directly inside <root>. Non-string types and MIME resources are skipped.` });
      }
      const { entries, plurals } = this.splitPluralValues(rows);
      return { entries, untranslatedSkipped: 0,
        ...(Object.keys(plurals).length > 0 ? { plurals } : {}),
        ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
    }
    if (dto.reactnative != null) {
      const { entries, rejected } = parseReactNative(dto.reactnative);
      if (rejected > 0 || entries === null) {
        throw new BadRequestException({ statusCode: 400, code: 'REACT_NATIVE_CATALOG_REJECTED',
          message: 'React Native catalog rejected. Send one exported object (export default { ... } or module.exports = { ... }) whose values are strings or nested objects of strings; arrays, numbers, booleans, null, template literals, concatenation, spread, an unquoted dotted key, a duplicate name, an unknown escape and more than 100 nesting levels are not supported.' });
      }
      return { entries, untranslatedSkipped: 0 };
    }
    if (dto.stf != null) {
      const { rows, rejected, untranslatedSkipped, localeError } = parseStf(dto.stf, locale);
      if (localeError) {
        throw new BadRequestException({ statusCode: 400, code: 'STF_LOCALE_REJECTED',
          message: 'The Salesforce Translation file declares a different language code. Select the matching locale or use the correct file.' });
      }
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'STF_CATALOG_REJECTED',
          message: 'Salesforce Translation catalog rejected. Rows are KEY<TAB>LABEL<TAB>TRANSLATION<TAB>OUT OF DATE inside the TRANSLATED section and KEY<TAB>LABEL inside the UNTRANSLATED section; a data row before a section marker, a row with too few columns, an empty key and a duplicate key are not supported.' });
      }
      return { entries: Object.fromEntries(rows), untranslatedSkipped };
    }
    if (dto.srt != null) {
      const { rows, rejected } = parseSrt(dto.srt);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'SRT_CATALOG_REJECTED',
          message: 'SubRip catalog rejected. Each cue needs an index line, a timecode line such as 00:02:17,440 --> 00:02:20,375 (positional settings allowed after it), at least one text line, and a blank line between cues; a zero or non-numeric index, a malformed timecode and a duplicate timecode are not supported.' });
      }
      return { entries: Object.fromEntries(rows), untranslatedSkipped: 0 };
    }
    if (dto.js != null) {
      const { rows, rejected } = parseJsModule(dto.js);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'JS_CATALOG_REJECTED',
          message: 'JavaScript catalog rejected. Export a flat object with module.exports = { ... } or export default { ... }; keys are bare identifiers or quoted strings, values are single- or double-quoted strings, comments outside strings are ignored, and nested objects, template literals, concatenation, spread, unknown escapes and duplicate keys are not supported.' });
      }
      const { entries, plurals } = this.splitPluralValues(rows);
      return { entries, untranslatedSkipped: 0, ...(Object.keys(plurals).length > 0 ? { plurals } : {}) };
    }
    if (dto.ini != null) {
      const { rows, rejected } = parseIni(dto.ini);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'INI_CATALOG_REJECTED',
          message: 'PHP .ini catalog rejected. Use flat key = value lines; a value is a double-quoted string with the backslash, quote, newline, tab and carriage-return escapes, or bare text with no quote or semicolon. Sections, array keys, unknown escapes, trailing comments and duplicate keys are not supported.' });
      }
      const { entries, plurals } = this.splitPluralValues(rows);
      return { entries, untranslatedSkipped: 0, ...(Object.keys(plurals).length > 0 ? { plurals } : {}) };
    }
    if (dto.properties != null) {
      const { rows, rejected } = parseProperties(dto.properties);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'PROPERTIES_CATALOG_REJECTED',
          message: `${rejected} .properties line(s) rejected: empty keys, duplicate keys and malformed escapes are not supported` });
      }
      const { entries, plurals } = this.splitPluralValues(rows);
      return {
        entries,
        untranslatedSkipped: 0,
        ...(Object.keys(plurals).length > 0 ? { plurals } : {}),
      };
    }
    if (dto.plist != null) {
      const { rows, rejected } = parsePlist(dto.plist);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'PLIST_CATALOG_REJECTED',
          message: `${rejected} plist entry or file rejected: only key/string pairs in one top-level dict are supported` });
      }
      const { entries, plurals } = this.splitPluralValues(rows);
      return { entries, untranslatedSkipped: 0, ...(Object.keys(plurals).length > 0 ? { plurals } : {}) };
    }
    if (dto.php != null) {
      const { rows, rejected } = parsePhpArray(dto.php);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'PHP_CATALOG_REJECTED',
          message: `${rejected} PHP array entry or file rejected: only single-quoted key => value pairs at the top level are supported` });
      }
      return { entries: Object.fromEntries(rows), untranslatedSkipped: 0 };
    }
    if (dto.qt != null) {
      const { rows, plurals, rejected } = parseQtTs(dto.qt);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'QT_CATALOG_REJECTED',
          message: `${rejected} Qt .ts message(s) rejected: obsolete or vanished messages, duplicate sources, a numerus form count that does not match the locale, and unknown elements are not supported` });
      }
      const pluralRows = plurals.map(([n, f]) => [n, f.other ?? ''] as [string, string]);
      return {
        entries: { ...Object.fromEntries(rows), ...Object.fromEntries(pluralRows) },
        untranslatedSkipped: 0,
        plurals: Object.fromEntries(plurals),
      };
    }
    if (dto.arb != null) {
      const { rows, plurals, rejected, duplicateTopLevelNames, localeError } = parseArb(dto.arb, locale);
      if (localeError) {
        throw new BadRequestException({ statusCode: 400, code: 'ARB_LOCALE_REJECTED',
          message: localeError === 'invalid'
            ? 'ARB @@locale must be a locale code such as en or pt_BR.'
            : 'ARB @@locale does not match the import locale. Select the matching locale or use the correct file.' });
      }
      if (duplicateTopLevelNames) throw new BadRequestException({ statusCode: 400, code: 'ARB_CATALOG_REJECTED',
        message: 'ARB contains duplicate top-level names. Keep one field per name.' });
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'ARB_CATALOG_REJECTED',
          message: `${rejected} ARB ${rejected === 1 ? 'entry' : 'entries'} rejected: non-string or nested values, ICU select/selectordinal, out-of-subset ICU plural messages (mixed text, offset, exact-value selectors, nested braces, unsupported quoting) and malformed JSON are not supported` });
      }
      return {
        entries: Object.fromEntries(rows),
        untranslatedSkipped: 0,
        plurals: Object.fromEntries(plurals),
      };
    }
    if (dto.yaml != null) {
      const yaml = this.parseYamlEntries(dto, locale);
      return { entries: yaml.entries, untranslatedSkipped: 0,
        ...(Object.keys(yaml.plurals).length > 0 ? { plurals: yaml.plurals } : {}) };
    }
    if (dto.csv != null) {
      const { rows, rejected } = parseCsv(dto.csv);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'CSV_CATALOG_REJECTED',
          message: `${rejected} CSV row(s) have malformed quoting or do not have exactly 2 columns` });
      }
      // Detect parsed names before fromEntries can discard an earlier row.
      const names = new Set<string>();
      for (const [name] of rows) {
        if (names.has(name)) throw new BadRequestException({ statusCode: 400, code: 'CSV_CATALOG_REJECTED',
          message: 'Duplicate CSV key' });
        names.add(name);
      }
      return this.entriesFromKeyValueRows(rows, locale, 'CSV');
    }
    if (dto.xlsx != null) {
      const parsed = parseXlsx(Buffer.from(dto.xlsx, 'base64'));
      if (parsed.error === 'zip') {
        throw new BadRequestException({ statusCode: 400, code: 'XLSX_CATALOG_REJECTED',
          message: 'The .xlsx body is not a readable spreadsheet: send the file base64-encoded in the xlsx field, uncompressed' });
      }
      if (parsed.error === 'workbook') {
        throw new BadRequestException({ statusCode: 400, code: 'XLSX_CATALOG_REJECTED',
          message: 'The .xlsx workbook has no worksheet to read' });
      }
      if (parsed.error === 'header') {
        throw new BadRequestException({ statusCode: 400, code: 'XLSX_CATALOG_REJECTED',
          message: 'The first row of the sheet must be the header Key,Value' });
      }
      if (parsed.rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'XLSX_CATALOG_REJECTED',
          message: `${parsed.rejected} spreadsheet row(s) rejected: a row needs a key in column A, and a cell may not point at a missing shared string` });
      }
      if (parsed.duplicate) {
        throw new BadRequestException({ statusCode: 400, code: 'XLSX_CATALOG_REJECTED',
          message: 'Duplicate key in the sheet' });
      }
      return this.entriesFromKeyValueRows(parsed.rows, locale, 'XLSX');
    }
    if (dto.xml != null) {
      this.assertXmlImportCharacters(dto.xml);
      const { rows, plurals, rejected, rejectedReferences, rejectedApostrophes, rejectedNamespace, nonTranslatableKeys = [] } = parseAndroidXml(dto.xml);
      if (rejectedNamespace) {
        throw new BadRequestException({ statusCode: 400, code: 'ANDROID_XML_NAMESPACE_REJECTED',
          message: 'The Android <resources> root must not have a nonempty default namespace. Use an unqualified <resources> root and keep relevant prefixed declarations.' });
      }
      if (rejectedReferences) {
        throw new BadRequestException({ statusCode: 400, code: 'ANDROID_XML_REFERENCE_REJECTED',
          message: 'Android XML contains a resource or theme reference in translatable text. Replace references with saved text or escape a literal marker.' });
      }
      if (rejectedApostrophes) {
        throw new BadRequestException({ statusCode: 400, code: 'ANDROID_XML_APOSTROPHE_REJECTED',
          message: 'Android XML contains an unescaped apostrophe. Put a backslash before the apostrophe or enclose the text in double quotes.' });
      }
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'ANDROID_XML_CATALOG_REJECTED',
          message: `${rejected} unsupported or unparsable element(s) in Android XML: a missing <resources> root, invalid Android resource names, string-array, <item type="plurals">, DOCTYPE/entity declarations, nested markup, and plurals items with a non-CLDR quantity, duplicate quantities or inner markup are not supported` });
      }
      const names = new Set<string>();
      const resourceNames = [...rows.map(([name]) => name), ...plurals.map(([name]) => name), ...nonTranslatableKeys];
      for (const name of resourceNames) {
        if (names.has(name)) throw new BadRequestException({ statusCode: 400, code: 'ANDROID_XML_CATALOG_REJECTED',
          message: 'Duplicate Android resource key' });
        names.add(name);
      }
      // Plural entries join the entries map with their "other" form as the
      // plain value; the full category map rides separately.
      const pluralRows = plurals.map(([n, f]) => [n, f.other ?? ''] as [string, string]);
      return {
        entries: { ...Object.fromEntries(rows), ...Object.fromEntries(pluralRows) },
        untranslatedSkipped: 0,
        plurals: Object.fromEntries(plurals),
        nonTranslatableSkipped: nonTranslatableKeys.length,
      };
    }
    if (dto.strings != null) {
      const { rows, rejected } = parseIosStrings(dto.strings);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'IOS_STRINGS_CATALOG_REJECTED',
          message: 'Invalid iOS .strings file. End each key = value entry or key shorthand with a semicolon. Quote text with spaces or punctuation outside the bare token set. Escape line breaks inside quotes.' });
      }
      const names = new Set<string>();
      for (const [name] of rows) {
        if (names.has(name)) throw new BadRequestException({ statusCode: 400, code: 'IOS_STRINGS_CATALOG_REJECTED',
          message: 'Duplicate iOS .strings key' });
        names.add(name);
      }
      const { entries, plurals } = this.splitPluralValues(rows);
      return { entries, untranslatedSkipped: 0, ...(Object.keys(plurals).length > 0 ? { plurals } : {}) };
    }
    if (dto.stringsdict != null) {
      this.assertXmlImportCharacters(dto.stringsdict);
      const { plurals, rejected } = parseStringsdict(dto.stringsdict);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'IOS_STRINGSDICT_CATALOG_REJECTED',
          message: `${rejected} .stringsdict ${rejected === 1 ? 'entry' : 'entries'} rejected: a missing or malformed <plist> dictionary, non-plural or unknown dict keys, duplicate dict keys, non-string values, inner markup, unsupported plural wrappers, unresolved character references, and declarations other than the standard Apple plist header are not supported` });
      }
      const names = new Set<string>();
      for (const [name] of plurals) {
        if (names.has(name)) throw new BadRequestException({ statusCode: 400, code: 'IOS_STRINGSDICT_CATALOG_REJECTED',
          message: 'Duplicate iOS .stringsdict key' });
        names.add(name);
      }
      const pluralRows = plurals.map(([n, f]) => [n, f.other ?? ''] as [string, string]);
      return {
        entries: Object.fromEntries(pluralRows),
        untranslatedSkipped: 0,
        plurals: Object.fromEntries(plurals),
      };
    }
    if (dto.xcstrings != null) {
      const { rows, plurals, rejected, nonTranslatableSkipped, skipped } = parseXcstrings(dto.xcstrings, locale);
      if (rejected > 0) {
        throw new BadRequestException({ statusCode: 400, code: 'XCSTRINGS_CATALOG_REJECTED',
          message: 'Apple .xcstrings catalog rejected. Send one version 1.0 catalog with a sourceLanguage and a strings map; an entry may hold only comment, extractionState, shouldTranslate and localizations, and a localization must hold either one stringUnit or variations.plural with CLDR categories. Duplicate object names are not supported.' });
      }
      const names = new Set<string>();
      for (const [name] of rows) {
        if (names.has(name)) throw new BadRequestException({ statusCode: 400, code: 'XCSTRINGS_CATALOG_REJECTED',
          message: 'Duplicate Apple .xcstrings key' });
        names.add(name);
      }
      return {
        entries: Object.fromEntries(rows),
        untranslatedSkipped: skipped,
        ...(plurals.length > 0 ? { plurals: Object.fromEntries(plurals) } : {}),
        ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}),
      };
    }
    if (dto.entries != null) {
      return { entries: dto.entries, untranslatedSkipped: 0 };
    }
    throw new BadRequestException('Provide entries (JSON), csv, xlsx, xml, strings, stringsdict, po, xliff, properties, ini, js, srt, stf, reactnative, qt, php, plist, arb, yaml, xcstrings or resx');
  }

  // YAML parsing needs the target locale for its locale-root rule, so it is
  // split out of parseImport (which is locale-agnostic for every other format).
  private parseYamlEntries(dto: ImportJsonDto, locale?: string) {
    const { rows, rejected, invalidDirective } = parseYaml(dto.yaml!, locale);
    if (invalidDirective) {
      throw new BadRequestException({ statusCode: 400, code: 'YAML_DIRECTIVE_REJECTED',
        message: 'Use at most one %YAML 1.2 declaration before a standalone --- line. Other directives or versions are not supported.' });
    }
    if (rejected > 0) {
      throw new BadRequestException({ statusCode: 400, code: 'YAML_CATALOG_REJECTED',
        message: `${rejected} YAML ${rejected === 1 ? 'line' : 'lines'} rejected: use one YAML map with optional standalone document markers. Multiple documents, misplaced markers, lists, flow collections, anchors/aliases/tags, malformed blocks, bare null keys, duplicates, bad escapes and a root key naming a different locale are not supported` });
    }
    const { entries, plurals } = this.splitPluralValues(rows);
    return { entries, plurals };
  }

  async importAndroid(userId: string, projectId: string, locale: string, xml: string, branch?: string) {
    const parsed = this.parseImport({ xml });
    const result = await this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
    return { ...result, ...(parsed.nonTranslatableSkipped ? { nonTranslatableSkipped: parsed.nonTranslatableSkipped } : {}) };
  }

  async importIos(userId: string, projectId: string, locale: string, strings: string, branch?: string) {
    const parsed = this.parseImport({ strings });
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importStringsdict(userId: string, projectId: string, locale: string, stringsdict: string, branch?: string) {
    const parsed = this.parseImport({ stringsdict });
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importXcstrings(userId: string, projectId: string, locale: string, xcstrings: string, branch?: string) {
    // The catalog names every language itself; the import locale selects which
    // localizations become rows.
    const { entries, untranslatedSkipped, nonTranslatableSkipped, plurals } = this.parseImport({ xcstrings }, locale);
    const res = await this.importJson(userId, projectId, locale, entries, branch, undefined, plurals);
    return { ...res, untranslatedSkipped, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
  }

  async importPo(userId: string, projectId: string, locale: string, po: string, branch?: string) {
    const parsed = this.parsePoEntries(po, locale);
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  // PO parsing needs the target locale to map msgstr[n] slots to CLDR
  // categories through the reviewed Plural-Forms header allowlist, so it is
  // split out of parseImport (which is locale-agnostic for every other
  // format).
  private parsePoEntries(po: string, locale: string): { entries: Record<string, unknown>; untranslatedSkipped: number; plurals?: Record<string, Record<string, string>> } {
    const { rows, pluralEntries, headerPluralForms, rejected, duplicateIds, invalidCharset } = parsePo(po);
    if (invalidCharset) throw new BadRequestException({ statusCode: 400, code: 'GETTEXT_CHARSET_REJECTED',
      message: 'PO charset does not match a supported import encoding. Save the file as UTF-8 and update the charset in its header.' });
    if (duplicateIds) throw new BadRequestException({ statusCode: 400, code: 'GETTEXT_CATALOG_REJECTED',
      message: 'PO contains duplicate message IDs. Keep one live entry per ID.' });
    if (rejected > 0) {
      throw new BadRequestException({ statusCode: 400, code: 'GETTEXT_CATALOG_REJECTED',
        message: `${rejected} PO ${rejected === 1 ? 'entry' : 'entries'} rejected: contexts (msgctxt), msgstr[n] without msgid_plural, duplicate or non-consecutive slots, missing msgstr and malformed strings are not supported` });
    }
    const entries: Record<string, unknown> = Object.assign(Object.create(null), Object.fromEntries(rows));
    if (pluralEntries.length === 0) return { entries, untranslatedSkipped: 0 };
    if (!headerPluralForms) {
      throw new BadRequestException({ statusCode: 400, code: 'PO_PLURAL_REJECTED',
        message: 'PO plural entries require a Plural-Forms metadata header to map msgstr[n] slots to plural categories' });
    }
    const hf = parsePluralFormsHeader(headerPluralForms);
    const mapped = hf
      ? importSlotCategories(hf.nplurals, hf.expr, locale)
      : { error: 'the Plural-Forms header is malformed (expected "nplurals=<n>; plural=<expression>;")' };
    if ('error' in mapped) {
      throw new BadRequestException({ statusCode: 400, code: 'PO_PLURAL_REJECTED',
        message: `PO plural import rejected: ${mapped.error}` });
    }
    const cats = mapped.categories;
    if (!cats.includes('other')) {
      throw new BadRequestException({ statusCode: 400, code: 'PO_PLURAL_REJECTED',
        message: `PO plural slots for locale ${locale} have no 'other' category (used for fractional quantities); such files are not supported` });
    }
    const plurals: Record<string, Record<string, string>> = Object.create(null);
    for (const [msgid, slots] of pluralEntries) {
      if (Object.keys(slots).length !== cats.length) {
        throw new BadRequestException({ statusCode: 400, code: 'PO_PLURAL_REJECTED',
          message: `PO plural entry "${msgid}" has ${Object.keys(slots).length} msgstr slots but the header declares nplurals=${cats.length}` });
      }
      const forms: Record<string, string> = {};
      for (const [i, v] of Object.entries(slots)) forms[cats[Number(i)]] = v;
      plurals[msgid] = forms;
      entries[msgid] = forms['other']; // plain value carries the other form
    }
    return { entries, untranslatedSkipped: 0, plurals };
  }

  async importPot(userId: string, projectId: string, locale: string, pot: string, branch?: string) {
    // POT is a template: blank msgstr entries create keys and fill empty
    // translations, but never overwrite an existing translation.
    return this.importJson(userId, projectId, locale, this.parseImport({ pot }).entries, branch, { preserveOnBlank: true });
  }

  async importXliff(userId: string, projectId: string, locale: string, xliff: string, branch?: string) {
    const { entries, untranslatedSkipped, nonTranslatableSkipped, plurals } = this.parseImport({ xliff }, locale);
    const res = await this.importJson(userId, projectId, locale, entries, branch, undefined, plurals);
    return { ...res, untranslatedSkipped, ...(nonTranslatableSkipped ? { nonTranslatableSkipped } : {}) };
  }

  async importResx(userId: string, projectId: string, locale: string, resx: string, branch?: string) {
    const parsed = this.parseImport({ resx });
    const result = await this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
    return { ...result, ...(parsed.nonTranslatableSkipped ? { nonTranslatableSkipped: parsed.nonTranslatableSkipped } : {}) };
  }

  async importProperties(userId: string, projectId: string, locale: string, properties: string, branch?: string) {
    const parsed = this.parseImport({ properties });
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importReactNative(userId: string, projectId: string, locale: string, reactnative: string, branch?: string) {
    const parsed = this.parseImport({ reactnative });
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importStf(userId: string, projectId: string, locale: string, stf: string, branch?: string) {
    const { entries, untranslatedSkipped } = this.parseImport({ stf }, locale);
    const res = await this.importJson(userId, projectId, locale, entries, branch);
    return { ...res, untranslatedSkipped };
  }

  async importSrt(userId: string, projectId: string, locale: string, srt: string, branch?: string) {
    const parsed = this.parseImport({ srt });
    return this.importJson(userId, projectId, locale, parsed.entries, branch);
  }

  async importJs(userId: string, projectId: string, locale: string, js: string, branch?: string) {
    const parsed = this.parseImport({ js });
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importIni(userId: string, projectId: string, locale: string, ini: string, branch?: string) {
    const parsed = this.parseImport({ ini });
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importArb(userId: string, projectId: string, locale: string, arb: string, branch?: string) {
    const parsed = this.parseImport({ arb }, locale);
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importPlist(userId: string, projectId: string, locale: string, text: string, branch?: string) {
    const { rows, rejected } = parsePlist(text);
    if (rejected > 0) {
      throw new BadRequestException({
        message: `${rejected} plist entry or file rejected: only key/string pairs in one top-level dict are supported`,
        code: 'PLIST_CATALOG_REJECTED',
        rows: rows.length,
        rejected,
      });
    }
    const split = this.splitPluralValues(rows);
    return this.importJson(userId, projectId, locale, split.entries, branch, undefined,
      Object.keys(split.plurals).length > 0 ? split.plurals : undefined);
  }

  async importPhp(userId: string, projectId: string, locale: string, text: string, branch?: string) {
    const { rows, rejected } = parsePhpArray(text);
    if (rejected > 0) {
      throw new BadRequestException({
        message: `${rejected} PHP array entry or file rejected: only single-quoted key => value pairs at the top level are supported`,
        code: 'PHP_CATALOG_REJECTED',
        rows: rows.length,
        rejected,
      });
    }
    return this.importJson(userId, projectId, locale, Object.fromEntries(rows), branch);
  }

  async importQtTs(userId: string, projectId: string, locale: string, text: string, branch?: string) {
    const parsed = this.parseImport({ qt: text }, locale);
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importYaml(userId: string, projectId: string, locale: string, yaml: string, branch?: string) {
    const parsed = this.parseYamlEntries({ yaml }, locale);
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined,
      Object.keys(parsed.plurals).length > 0 ? parsed.plurals : undefined);
  }

  async importXlsx(userId: string, projectId: string, locale: string, xlsx: string, branch?: string) {
    const parsed = this.parseImport({ xlsx }, locale);
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  async importCsv(userId: string, projectId: string, locale: string, csv: string, branch?: string) {
    const parsed = this.parseImport({ csv }, locale);
    return this.importJson(userId, projectId, locale, parsed.entries, branch, undefined, parsed.plurals);
  }

  // Dry-run preview: the same parsing, grant, locale and lock rules as a real
  // import, but strictly read-only - no snapshot, no ImportRun row, no key or
  // translation writes. Counts are a point-in-time snapshot: a concurrent
  // change between preview and import shifts them.
  private importPluralError(locale: string, name: string, forms: Record<string, string>): string | null {
    let allowed: string[];
    try {
      allowed = new Intl.PluralRules(locale).resolvedOptions().pluralCategories;
    } catch {
      return `No CLDR plural rules for locale ${locale}`;
    }
    const invalid = Object.keys(forms).filter((c) => !allowed.includes(c));
    if (invalid.length) return `Locale ${locale} has no plural categories: ${invalid.join(', ')} (allowed: ${allowed.join(', ')})`;
    if (!('other' in forms)) return `plurals import for ${name} requires an "other" item`;
    return null;
  }

  private assertImportText(flat: Record<string, string>, plurals?: Record<string, Record<string, string>>) {
    // PostgreSQL UTF-8 storage cannot preserve NUL or isolated UTF-16
    // surrogates. Check keys and values, including non-other plural forms.
    const entries = Object.entries(flat);
    const pluralValues = Object.values(plurals ?? {});
    const hasText = (predicate: (value: string) => boolean) =>
      entries.some(([name, value]) => predicate(name) || predicate(value)) ||
      pluralValues.some(forms => Object.values(forms).some(predicate));
    if (hasText(value => value.includes('\u0000'))) {
      throw new BadRequestException({ statusCode: 400, code: 'IMPORT_TEXT_REJECTED',
        message: 'Import names and values must not contain NUL characters' });
    }
    // The Unicode flag recognizes paired surrogates as a single scalar.
    if (hasText(value => /[\uD800-\uDFFF]/u.test(value))) {
      throw new BadRequestException({ statusCode: 400, code: 'IMPORT_TEXT_REJECTED',
        message: 'Import names and values must not contain unpaired UTF-16 surrogate code units' });
    }
  }

  async importPreview(userId: string, projectId: string, locale: string, dto: ImportJsonDto, branch?: string) {
    const yamlPreview = dto.yaml != null ? this.parseYamlEntries(dto, locale) : undefined;
    const parsed = yamlPreview
      ? { entries: yamlPreview.entries, untranslatedSkipped: 0, plurals: yamlPreview.plurals }
      : dto.po != null
        ? this.parsePoEntries(dto.po, locale)
        : this.parseImport(dto, locale);
    await this.projects.assertLocaleWrite(userId, projectId, [locale]);
    const b = await this.branches.branchFor(projectId, branch);
    const project = await this.projects.getFor(userId, projectId);
    if (!project.locales.some((l) => l.code === locale)) {
      throw new BadRequestException(`Locale ${locale} is not part of this project`);
    }
    const { flat, rejected } = flattenJson(parsed.entries);
    this.assertImportText(flat, 'plurals' in parsed ? parsed.plurals : undefined);
    let keysCreated = 0;
    let translationsUpserted = 0;
    let unchangedSkipped = 0;
    let failed = rejected.length;
    const failures: string[] = rejected.length
      ? [`Non-string values rejected for: ${rejected.slice(0, 5).join(', ')}`]
      : [];
    for (const [name, value] of Object.entries(flat)) {
      const key = await this.prisma.key.findUnique({
        where: { branchId_name: { branchId: b.id, name } },
      });
      const lockTitle = key ? await this.tasks.keyLockFor(this.prisma, userId, projectId, key.id) : null;
      if (lockTitle) {
        failed++;
        if (failures.length < 5) failures.push(`Key "${name}" is locked by task "${lockTitle}"`);
        continue;
      }
      const forms = 'plurals' in parsed && parsed.plurals && Object.prototype.hasOwnProperty.call(parsed.plurals, name)
        ? parsed.plurals[name] : undefined;
      const pluralError = forms ? this.importPluralError(locale, name, forms) : null;
      if (pluralError) {
        failed++;
        if (failures.length < 5) failures.push(`${name}: ${pluralError}`);
        continue;
      }
      if (!key) {
        keysCreated++;
        translationsUpserted++;
        continue;
      }
      const existing = await this.prisma.translation.findUnique({
        where: { keyId_localeCode: { keyId: key.id, localeCode: locale } },
      });
      const preservedTemplateValue = dto.pot != null && value === '' && existing && existing.value !== '';
      if (preservedTemplateValue || (existing && existing.value === value && (!forms || canonPlural(existing.pluralForms) === canonPlural(forms)))) unchangedSkipped++;
      else translationsUpserted++;
    }
    const status = failed > 0
      ? (translationsUpserted + unchangedSkipped > 0 ? 'PARTIAL' : 'FAILED')
      : 'COMPLETED';
    return {
      locale, branch: b.name, keysCreated, translationsUpserted, unchangedSkipped, failed, status,
      ...(failures.length ? { error: truncate(failures[0]), failures: failures.map((f) => truncate(f)) } : {}),
      ...(parsed.untranslatedSkipped ? { untranslatedSkipped: parsed.untranslatedSkipped } : {}),
      ...('nonTranslatableSkipped' in parsed && parsed.nonTranslatableSkipped ? { nonTranslatableSkipped: parsed.nonTranslatableSkipped } : {}),
      dryRun: true as const,
    };
  }

  async validateImportQuery(userId: string, projectId: string, locale: string, branch: unknown, dryRun: unknown, dto: ImportJsonDto): Promise<{ branch?: string; dryRun?: string }> {
    await this.projects.assertLocaleWrite(userId, projectId, [locale]);
    if (branch !== undefined && typeof branch !== 'string') {
      throw new BadRequestException('branch must be a single string');
    }
    if (dryRun !== undefined && typeof dryRun !== 'string') {
      throw new BadRequestException('dryRun must be a single string');
    }
    if (dryRun !== undefined && dryRun !== '' && dryRun !== 'true' && dryRun !== 'false') {
      throw new BadRequestException('dryRun must be true or false');
    }
    // Preview and commit must select the same parser. Reject ambiguity before
    // either dispatch path can parse a body, take a snapshot or create a run.
    const formats: (keyof ImportJsonDto)[] = ['entries', 'csv', 'xml', 'strings', 'stringsdict', 'po', 'pot', 'xliff', 'resx', 'properties', 'qt', 'php', 'plist', 'arb', 'yaml'];
    if (formats.filter(format => dto[format] != null).length > 1) {
      throw new BadRequestException('Provide only one import format');
    }
    return { branch: typeof branch === 'string' ? branch : undefined, dryRun: typeof dryRun === 'string' ? dryRun : undefined };
  }

  async importJson(userId: string, projectId: string, locale: string, entries: Record<string, unknown>, branch?: string, opts?: { preserveOnBlank?: boolean }, plurals?: Record<string, Record<string, string>>) {
    await this.projects.assertLocaleWrite(userId, projectId, [locale]);
    const b = await this.branches.branchFor(projectId, branch);
    const project = await this.projects.getFor(userId, projectId);
    if (!project.locales.some((l) => l.code === locale)) {
      throw new BadRequestException(`Locale ${locale} is not part of this project`);
    }
    // A category object is a plural key, not a nested namespace. Split it out
    // before flattening so the key keeps its forms.
    const split = splitJsonPluralObjects(entries);
    const allPlurals = { ...(plurals ?? {}), ...split.plurals };
    const { flat, rejected } = flattenJson(split.entries);
    this.assertImportText(flat, allPlurals);
    // Serialize bulk mutations per project (imports and restores share the
    // same lock) so automatic snapshots capture an authoritative pre-mutation
    // state. Single-instance in-process mutex; see LocksService for why not a
    // Postgres advisory lock and what multi-instance needs.
    const result = await this.locks.withProjectLock(projectId, () =>
      this.importJsonLocked(userId, projectId, locale, project.baseLocale, split.entries, flat, rejected, b.id, opts, allPlurals));
    return { ...result, branch: b.name };
  }

  private async importJsonLocked(
    userId: string, projectId: string, locale: string, baseLocale: string,
    entries: Record<string, unknown>, flat: Record<string, string>, rejected: string[],
    branchId: string, opts?: { preserveOnBlank?: boolean },
    plurals?: Record<string, Record<string, string>>,
  ) {
    // Restorable auto snapshot BEFORE anything mutates: every import leaves the
    // pre-import state recoverable from the snapshots list.
    await this.snapshots.captureAutomatic(projectId, `before import ${locale}`, userId);
    // The run row is committed BEFORE any key is touched: a crash mid-import
    // always leaves a durable, audited record of what was attempted.
    const run = await this.prisma.importRun.create({
      data: { projectId, localeCode: locale, actorId: userId, failed: rejected.length },
    });
    let firstError: string | null = rejected.length
      ? `Non-string values rejected for: ${rejected.slice(0, 5).join(', ')}`
      : null;
    let failed = rejected.length;
    for (const [name, value] of Object.entries(flat)) {
      try {
        // Each key's change, its history row and the run's counters commit in
        // one transaction - progress on the run row always matches the data.
        await this.prisma.$transaction(async (tx) => {
          // Atomic create-if-absent: ON CONFLICT DO NOTHING + RETURNING tells
          // us reliably whether THIS statement inserted the key. The previous
          // createdAt === updatedAt heuristic misclassified never-updated
          // existing keys as created (the two timestamps can differ by a
          // millisecond per row), overcounting keysCreated on reimports.
          const inserted = await tx.$queryRaw<{ id: string }[]>`
            INSERT INTO "keys" ("id", "projectId", "branchId", "name", "createdAt", "updatedAt")
            VALUES (${randomUUID()}::uuid, ${projectId}::uuid, ${branchId}::uuid, ${name}, now(), now())
            ON CONFLICT ("branchId", "name") DO NOTHING
            RETURNING "id"`;
          const keyCreated = inserted.length === 1;
          const key = keyCreated
            ? inserted[0]
            : await tx.key.findUniqueOrThrow({ where: { branchId_name: { branchId, name } } });
          // Locked keys fail their own per-key transaction (the run row
          // records the failure); the rest of the import continues.
          await this.tasks.assertKeysEditable(tx, userId, projectId, [key.id]);
          const forms = plurals && Object.prototype.hasOwnProperty.call(plurals, name) ? plurals[name] : undefined;
          if (forms) {
            const pluralError = this.importPluralError(locale, name, forms);
            if (pluralError) throw new BadRequestException(pluralError);
            // Importing a <plurals> upgrades the key to plural metadata
            // (explicit, documented); it never downgrades: a <string> import
            // for a plural key leaves isPlural and stored forms untouched.
            await tx.key.update({ where: { id: key.id }, data: { isPlural: true } });
          }
          const existing = await tx.translation.findUnique({
            where: { keyId_localeCode: { keyId: key.id, localeCode: locale } },
          });
          if (existing && existing.value === value && (!forms || canonPlural(existing.pluralForms) === canonPlural(forms))) {
            await tx.importRun.update({
              where: { id: run.id }, data: { unchangedSkipped: { increment: 1 } },
            });
            return;
          }
          if (opts?.preserveOnBlank && value === '' && existing && existing.value !== '') {
            // Template semantics (POT): a blank template entry must never
            // erase an existing translation. Checked against the row inside
            // the same transaction that would otherwise write, so a
            // concurrent edit cannot be blanked either. Counted as unchanged:
            // nothing changed.
            await tx.importRun.update({
              where: { id: run.id }, data: { unchangedSkipped: { increment: 1 } },
            });
            return;
          }
          // Imported wording replaces the old one and has not been reviewed.
          await tx.translation.upsert({
            where: { keyId_localeCode: { keyId: key.id, localeCode: locale } },
            create: { keyId: key.id, projectId, localeCode: locale, value, version: 1, ...(forms ? { pluralForms: forms } : {}) },
            // A <plurals> import replaces stored forms, same as value (imported
            // wording wins); a <string> import omits the field and preserves them.
            update: { value, status: 'UNVERIFIED', version: { increment: 1 }, ...((!existing || existing.value !== value || (forms !== undefined && canonPlural(existing?.pluralForms) !== canonPlural(forms))) ? { mtScore: null, mtProvider: null } : {}), ...(forms ? { pluralForms: forms } : {}) },
          });
          await tx.translationHistory.create({
            data: {
              keyId: key.id, localeCode: locale, value,
              previousValue: existing?.value ?? null,
              status: 'UNVERIFIED', changedById: userId, importId: run.id,
            },
          });
          if (value) await this.rememberTx(tx, projectId, baseLocale, key.id, locale, value);
          await tx.importRun.update({
            where: { id: run.id },
            data: {
              translationsUpserted: { increment: 1 },
              ...(keyCreated ? { keysCreated: { increment: 1 } } : {}),
            },
          });
        });
      } catch (e) {
        failed += 1;
        const message = e instanceof Error ? e.message : String(e);
        firstError ??= `${name}: ${truncate(message, 120)}`;
        await this.prisma.importRun.update({
          where: { id: run.id },
          data: { failed: { increment: 1 }, error: truncate(firstError) },
        });
      }
    }
    const counters = await this.prisma.importRun.findUniqueOrThrow({ where: { id: run.id } });
    const status = failed > 0
      ? (counters.translationsUpserted + counters.unchangedSkipped > 0 ? 'PARTIAL' : 'FAILED')
      : 'COMPLETED';
    // Terminal status and the feed's summary event commit together.
    const finished = await this.prisma.$transaction(async (tx) => {
      const row = await tx.importRun.update({
        where: { id: run.id },
        data: { status, ...(firstError ? { error: truncate(firstError) } : {}) },
      });
      await this.activity.record(tx, {
        projectId, actorId: userId, action: 'project.import', localeCode: locale,
        detail: {
          keysCreated: row.keysCreated, translationsUpserted: row.translationsUpserted,
          unchangedSkipped: row.unchangedSkipped, failed: row.failed,
          status, importId: run.id,
        },
      });
      return row;
    });
    return {
      locale, keysCreated: finished.keysCreated, translationsUpserted: finished.translationsUpserted,
      unchangedSkipped: finished.unchangedSkipped, failed: finished.failed,
      status, ...(finished.error ? { error: finished.error } : {}), importId: run.id,
    };
  }

  async listImportRuns(userId: string, projectId: string) {
    await this.projects.getFor(userId, projectId);
    return this.prisma.importRun.findMany({
      where: { projectId },
      include: { actor: { select: { displayName: true, email: true } } },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
  }
}
