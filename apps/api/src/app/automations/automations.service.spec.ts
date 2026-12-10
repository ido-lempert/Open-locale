import { BadRequestException, ForbiddenException } from '@nestjs/common';
import { AutomationsService } from './automations.service';

const userId = 'user';
const projectId = 'project';
const validConfig = { providerId: 'provider', locales: ['de'] };
const pretranslate = { name: 'Fill German', trigger: 'translation.value', action: 'pretranslate', config: validConfig };

function setup() {
  const prisma = {
    mtProvider: { findFirst: jest.fn().mockResolvedValue({ id: 'provider' }) },
    automationRule: {
      create: jest.fn(),
      findFirst: jest.fn().mockResolvedValue({ id: 'rule', trigger: pretranslate.trigger, action: pretranslate.action }),
      update: jest.fn(),
    },
  };
  const projects = {
    requireAdmin: jest.fn().mockResolvedValue(undefined),
    getFor: jest.fn().mockResolvedValue({ baseLocale: 'en', locales: [{ code: 'en' }, { code: 'de' }] }),
  };
  const service = new AutomationsService(
    prisma as unknown as ConstructorParameters<typeof AutomationsService>[0],
    projects as unknown as ConstructorParameters<typeof AutomationsService>[1],
    {} as ConstructorParameters<typeof AutomationsService>[2],
    {} as ConstructorParameters<typeof AutomationsService>[3],
    {} as ConstructorParameters<typeof AutomationsService>[4],
    {} as ConstructorParameters<typeof AutomationsService>[5],
  );
  return { service, prisma, projects };
}

async function expectBadRequest(result: Promise<unknown>, message: string) {
  await expect(result).rejects.toBeInstanceOf(BadRequestException);
  await expect(result).rejects.toThrow(message);
}

describe('AutomationsService config validation', () => {
  it('authorizes the admin before looking up project config or a provider', async () => {
    const { service, prisma, projects } = setup();
    projects.requireAdmin.mockRejectedValueOnce(new ForbiddenException());
    await expect(service.create(userId, projectId, pretranslate)).rejects.toBeInstanceOf(ForbiddenException);
    expect(projects.getFor).not.toHaveBeenCalled();
    expect(prisma.mtProvider.findFirst).not.toHaveBeenCalled();
    expect(prisma.automationRule.create).not.toHaveBeenCalled();
  });

  it('rejects repeated target locales on create and config update', async () => {
    const { service, prisma } = setup();
    const config = { ...validConfig, locales: ['de', 'de'] };
    await expectBadRequest(service.create(userId, projectId, { ...pretranslate, config }), 'config.locales must not repeat');
    await expectBadRequest(service.update(userId, projectId, 'rule', { config }), 'config.locales must not repeat');
    expect(prisma.mtProvider.findFirst).not.toHaveBeenCalled();
    expect(prisma.automationRule.create).not.toHaveBeenCalled();
    expect(prisma.automationRule.update).not.toHaveBeenCalled();
  });

  it('validates the target locales against the project locale codes', async () => {
    const { service, prisma, projects } = setup();
    const config = { ...validConfig, locales: ['en', 'es'] };
    await expectBadRequest(service.create(userId, projectId, { ...pretranslate, config }), 'config.locales must be non-base project locales: en, es');
    expect(projects.getFor).toHaveBeenCalledWith(userId, projectId);
    expect(prisma.mtProvider.findFirst).not.toHaveBeenCalled();
  });

  it('still requires the provider to belong to this project on create and config update', async () => {
    const { service, prisma } = setup();
    prisma.mtProvider.findFirst.mockResolvedValue(null);
    await expectBadRequest(service.create(userId, projectId, pretranslate), 'config.providerId is not a provider in this project');
    await expectBadRequest(service.update(userId, projectId, 'rule', { config: validConfig }), 'config.providerId is not a provider in this project');
    expect(prisma.mtProvider.findFirst).toHaveBeenCalledTimes(2);
    expect(prisma.mtProvider.findFirst).toHaveBeenCalledWith({ where: { id: validConfig.providerId, projectId } });
    expect(prisma.automationRule.create).not.toHaveBeenCalled();
    expect(prisma.automationRule.update).not.toHaveBeenCalled();
  });

  it('persists valid config edits and increments the rule revision', async () => {
    const { service, prisma } = setup();
    await service.update(userId, projectId, 'rule', { config: validConfig });
    expect(prisma.automationRule.update).toHaveBeenCalledWith({
      where: { id: 'rule' },
      data: { revision: { increment: 1 }, config: validConfig },
    });
  });

  it('does not revalidate stored config for a metadata-only edit', async () => {
    const { service, prisma, projects } = setup();
    await service.update(userId, projectId, 'rule', { enabled: false });
    expect(projects.getFor).not.toHaveBeenCalled();
    expect(prisma.mtProvider.findFirst).not.toHaveBeenCalled();
    expect(prisma.automationRule.update).toHaveBeenCalledWith({
      where: { id: 'rule' },
      data: { revision: { increment: 1 }, enabled: false },
    });
  });

  it('validates notify without loading project locales or a provider', async () => {
    const { service, prisma, projects } = setup();
    const dto = { name: 'New key', trigger: 'key.created', action: 'notify', config: { message: ' ' } };
    await expectBadRequest(service.create(userId, projectId, dto), 'config.message is required');
    expect(prisma.automationRule.create).not.toHaveBeenCalled();
    const config = { message: 'New key: {key}' };
    await service.create(userId, projectId, { ...dto, config });
    expect(prisma.automationRule.create).toHaveBeenCalledWith({
      data: { ...dto, config, projectId, creatorId: userId, enabled: true },
    });
    expect(projects.getFor).not.toHaveBeenCalled();
    expect(prisma.mtProvider.findFirst).not.toHaveBeenCalled();
  });
});
