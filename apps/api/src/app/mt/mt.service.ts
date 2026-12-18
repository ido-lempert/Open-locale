import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TasksService } from '../tasks/tasks.service';
import { ProjectsService } from '../projects/projects.service';
import { ActivityService } from '../activity/activity.service';
import { WebhooksService } from '../webhooks/webhooks.service';
import { driverFor, hasBlankGlossaryTargets, hasConflictingGlossarySources, hasGlossaryMatches } from './mt.providers';
import { CreateMtProviderDto, PretranslateDto, UpdateMtProviderDto, MT_BATCH_CAP } from './dto';

@Injectable()
export class MtService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly projects: ProjectsService,
    private readonly activity: ActivityService,
    private readonly webhooks: WebhooksService,
    private readonly tasks: TasksService,
  ) {}

  private assertGlossaryConfig(type: string, config: Record<string, unknown>, locale?: string) {
    if (type !== 'glossary') return;
    if (config?.skipUnmatched !== undefined && typeof config.skipUnmatched !== 'boolean') {
      throw new BadRequestException('Glossary skipUnmatched must be true or false');
    }
    if (hasBlankGlossaryTargets(config, locale)) {
      throw new BadRequestException('Glossary translations cannot be blank. Enter a translation or remove the glossary entry.');
    }
    if (hasConflictingGlossarySources(config, locale)) {
      throw new BadRequestException('Glossary sources that match after case, outer whitespace and canonical Unicode normalization must have the same translation within a target locale');
    }
  }

  async listProviders(userId: string, projectId: string) {
    await this.projects.getFor(userId, projectId);
    return this.prisma.mtProvider.findMany({ where: { projectId }, orderBy: { createdAt: 'asc' } });
  }

  async createProvider(userId: string, projectId: string, dto: CreateMtProviderDto) {
    await this.projects.requireAdmin(userId, projectId);
    this.assertGlossaryConfig(dto.type, dto.config ?? {});
    try {
      return await this.prisma.mtProvider.create({
        data: { projectId, name: dto.name, type: dto.type, config: (dto.config ?? {}) as Prisma.InputJsonValue, enabled: dto.enabled ?? true },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(`A provider named '${dto.name}' already exists in this project`);
      }
      throw e;
    }
  }

  async updateProvider(userId: string, projectId: string, providerId: string, dto: UpdateMtProviderDto) {
    await this.projects.requireAdmin(userId, projectId);
    const provider = await this.prisma.mtProvider.findFirst({ where: { id: providerId, projectId } });
    if (!provider) throw new NotFoundException('Provider not found');
    if (dto.config !== undefined) this.assertGlossaryConfig(provider.type, dto.config);
    try {
      return await this.prisma.mtProvider.update({
        where: { id: provider.id },
        data: {
          ...(dto.name !== undefined ? { name: dto.name } : {}),
          ...(dto.enabled !== undefined ? { enabled: dto.enabled } : {}),
          ...(dto.config !== undefined ? { config: dto.config as Prisma.InputJsonValue } : {}),
        },
      });
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException(`A provider named '${dto.name}' already exists in this project`);
      }
      throw e;
    }
  }

  async removeProvider(userId: string, projectId: string, providerId: string) {
    await this.projects.requireAdmin(userId, projectId);
    const provider = await this.prisma.mtProvider.findFirst({ where: { id: providerId, projectId } });
    if (!provider) throw new NotFoundException('Provider not found');
    await this.prisma.mtProvider.delete({ where: { id: provider.id } });
    return { deleted: true };
  }

  // Pre-translate EMPTY target rows only. Fills missing or empty translations
  // from the source locale via the provider driver; never touches a
  // non-empty value. The write itself is conditional (INSERT .. ON CONFLICT
  // .. DO UPDATE .. WHERE value=''), so a value written by anyone between
  // our read and our write is kept, not clobbered.
  async pretranslate(userId: string, projectId: string, dto: PretranslateDto, options?: { beforeWrite?: () => Promise<void> }) {
    await this.projects.assertLocaleWrite(userId, projectId, [dto.locale]);
    const project = await this.projects.getFor(userId, projectId);
    const codes = project.locales.map((l) => l.code);
    if (!codes.includes(dto.locale)) throw new BadRequestException(`Locale ${dto.locale} is not part of this project`);
    const sourceLocale = dto.sourceLocale ?? project.baseLocale;
    if (!codes.includes(sourceLocale)) throw new BadRequestException(`Source locale ${sourceLocale} is not part of this project`);
    if (dto.locale === sourceLocale) throw new BadRequestException('Target and source locale must differ');

    const provider = await this.prisma.mtProvider.findFirst({ where: { id: dto.providerId, projectId } });
    if (!provider) throw new NotFoundException('Provider not found');
    if (!provider.enabled) throw new BadRequestException(`Provider '${provider.name}' is disabled`);
    const driver = driverFor(provider.type);
    if (!driver) throw new BadRequestException(`Provider type '${provider.type}' has no installed driver`);
    const providerConfig = (provider.config ?? {}) as Record<string, unknown>;
    this.assertGlossaryConfig(provider.type, providerConfig, dto.locale);

    const branchName = dto.branch ?? 'main';
    const branch = await this.prisma.branch.findFirst({ where: { projectId, name: branchName } });
    if (!branch) throw new BadRequestException(`Branch '${branchName}' does not exist in this project`);
    const keys = await this.prisma.key.findMany({
      where: { projectId, branchId: branch.id, ...(dto.keyIds ? { id: { in: dto.keyIds } } : {}) },
      include: { translations: true },
      orderBy: { name: 'asc' },
    });
    if (keys.length > MT_BATCH_CAP) {
      throw new BadRequestException(`Pre-translate is limited to ${MT_BATCH_CAP} keys per run; got ${keys.length}. Narrow with keyIds.`);
    }

    let work: { keyId: string; keyName: string; source: string }[] = [];
    let skippedExisting = 0, skippedNoSource = 0, skippedPlural = 0;
    for (const key of keys) {
      const target = key.translations.find((t) => t.localeCode === dto.locale);
      if (target && target.value !== '') { skippedExisting++; continue; }
      // Plural keys are skipped: their translatable content lives in
      // per-CLDR-category pluralForms and the built-in pseudo fixture is
      // scalar-only. Filling just the scalar cell would leave empty plural
      // forms sitting next to a confidence score that cannot cover them.
      if (key.isPlural) { skippedPlural++; continue; }
      const source = key.translations.find((t) => t.localeCode === sourceLocale)?.value ?? '';
      if (source === '') { skippedNoSource++; continue; }
      work.push({ keyId: key.id, keyName: key.name, source });
    }

    const glossaryMissPolicy = provider.type === 'glossary' ? (providerConfig.skipUnmatched === true ? 'skip' : 'copy') : null;
    let skippedGlossaryMisses = 0;
    if (glossaryMissPolicy === 'skip' && work.length) {
      const matches = hasGlossaryMatches(work.map(w => w.source), dto.locale, providerConfig);
      const matchingWork = work.filter((_row, i) => matches[i]);
      skippedGlossaryMisses = work.length - matchingWork.length;
      work = matchingWork;
    }
    const glossaryReceipt = glossaryMissPolicy === null ? {} : { glossaryMissPolicy, skippedGlossaryMisses };

    const translated = work.length
      ? await driver.translate(work.map((w) => w.source), sourceLocale, dto.locale, providerConfig)
      : [];
    // Provider confidence per pair; null when the driver does not score.
    const scores: (number | null)[] = work.map((w, i) => (driver.score ? driver.score(w.source, translated[i]) : null));

    // Optional internal source/rule guard after provider work, before opening
    // the write transaction. Never hold eligibility locks across a provider.
    await options?.beforeWrite?.();
    let written = 0;
    const writtenScores: number[] = [];
    await this.prisma.$transaction(async (tx) => {
      // Task key locks apply to MT fills too: one locked key rejects the run.
      await this.tasks.assertKeysEditable(tx, userId, projectId, work.map((w) => w.keyId));
      for (let i = 0; i < work.length; i++) {
        // Conditional check-and-write in the writing statement itself: only
        // rows that are STILL empty (or still absent) accept the MT value.
        const rows = await tx.$queryRaw<{ keyId: string }[]>`
          INSERT INTO "translations" ("keyId", "projectId", "localeCode", "value", "status", "version", "updatedAt", "mtScore", "mtProvider")
          VALUES (${work[i].keyId}::uuid, ${projectId}::uuid, ${dto.locale}, ${translated[i]}, 'UNVERIFIED', 1, now(), ${scores[i]}, ${provider.name})
          ON CONFLICT ("keyId", "localeCode")
          DO UPDATE SET "value" = EXCLUDED."value", "status" = 'UNVERIFIED',
                        "version" = "translations"."version" + 1, "updatedAt" = now(),
                        "mtScore" = EXCLUDED."mtScore", "mtProvider" = EXCLUDED."mtProvider"
          WHERE "translations"."value" = ''
          RETURNING "keyId"`;
        if (!rows[0]) continue; // someone wrote a value meanwhile - keep it
        written++;
        if (scores[i] !== null) writtenScores.push(scores[i]!);
        await tx.translationHistory.create({
          data: { keyId: work[i].keyId, localeCode: dto.locale, value: translated[i], previousValue: '', status: 'UNVERIFIED', changedById: userId },
        });
      }
      await this.activity.record(tx, {
        projectId, actorId: userId, action: 'mt.pretranslate', localeCode: dto.locale,
        detail: {
          provider: provider.name, type: provider.type, sourceLocale, branch: branchName, translated: written, skippedExisting, skippedNoSource, skippedPlural,
          ...glossaryReceipt,
          ...(writtenScores.length ? { scoreAvg: Math.round(writtenScores.reduce((a, b) => a + b, 0) / writtenScores.length), scoreMin: Math.min(...writtenScores), scoreMax: Math.max(...writtenScores) } : {}),
        },
      });
    });

    this.webhooks.deliver(projectId, 'mt.pretranslated', {
      provider: provider.name, locale: dto.locale, sourceLocale, branch: branchName, translated: written,
    }).catch(() => {});

    return {
      translated: written, skippedExisting, skippedNoSource, skippedPlural, totalKeys: keys.length,
      ...glossaryReceipt,
      scored: writtenScores.length,
      scoreAvg: writtenScores.length ? Math.round(writtenScores.reduce((a, b) => a + b, 0) / writtenScores.length) : null,
      scoreMin: writtenScores.length ? Math.min(...writtenScores) : null,
      scoreMax: writtenScores.length ? Math.max(...writtenScores) : null,
    };
  }
}
