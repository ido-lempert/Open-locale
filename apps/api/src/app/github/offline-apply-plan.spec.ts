// Exercise the real controller and guard without importing unrelated auth
// providers (the JWT package is ESM-only in the CommonJS Jest runner).
jest.mock('../auth/auth.service', () => ({ AuthService: class {} }));
jest.mock('../auth/auth.module', () => ({ AuthModule: class {} }));
jest.mock('../branches/branches.module', () => ({ BranchesModule: class {} }));
jest.mock('../projects/projects.module', () => ({ ProjectsModule: class {} }));
jest.mock('./deletion-recovery-transaction', () => ({ deletionRecoveryTransaction: jest.fn() }));

import { ForbiddenException, INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AuthService } from '../auth/auth.service';
import { BranchesService } from '../branches/branches.service';
import { PrismaService } from '../prisma/prisma.service';
import { ProjectsService } from '../projects/projects.service';
import { LocalSyncPreviewController, LocalSyncPreviewService } from './sync-preview.controller';
import { blobSha, InMemoryRemote } from './sync-remote';

const projectId = 'c8dd5493-0f25-4eba-880f-6c24fe9752ad';
const branchId = '719e8de7-8d63-42ca-a8b8-53a060a7b8c4';
const otherProject = 'e56732d1-6487-4b05-9f26-ec668c138cab';
const prefix = `/api/projects/${projectId}/sync`;
const actor = { userId: 'test-user', email: 'admin@example.test' };
const key = (name: string, value: string | null, version = 1) => ({
  id: `key-${name}`, name, isPlural: false, maxLength: null,
  updatedAt: new Date('2026-01-01T00:00:00.000Z'),
  translations: value === null ? [] : [{ rowId: `translation-${name}`, value, version, pluralForms: null }],
});
const fixture = () => ['a', 'b', 'c', 'gone'].map((name, i) => key(name, ['1', 'local-b', 'local-c', 'old'][i]));
const input = (base: Record<string, string>, remote: Record<string, string>) => {
  const remoteJson = JSON.stringify(remote);
  return { branch: 'main', locale: 'he', baselineJson: JSON.stringify(base), remoteJson, remoteSha: blobSha(remoteJson) };
};
const files = input({ a: '1', b: '2', c: '3', gone: 'old' }, { a: 'remote-a', b: '2', c: 'remote-c' });
const resolutions = { c: 'local', gone: 'remote' };

// Real Nest routing, validation and guard, with fake auth and read-only Prisma
// at the service boundary. The only network used is HTTP to the local test app.
describe('offline reviewed sync plan HTTP endpoint', () => {
  let app: INestApplication;
  let origin: string;
  let rows: ReturnType<typeof fixture>;
  let admin: boolean;
  const requireAdmin = jest.fn(async () => {
    if (!admin) throw new ForbiddenException();
  });
  const tx = {
    $queryRaw: jest.fn(async () => [{ count: BigInt(rows.length), bytes: BigInt(128), unsupported: BigInt(0) }]),
    key: { findMany: jest.fn(async () => rows) },
  };
  const transaction = jest.fn(async (fn: (db: typeof tx) => Promise<unknown>) => fn(tx));

  async function post(path: string, body: unknown, credentials: Record<string, string> = { Authorization: 'Bearer admin' }) {
    return fetch(`${origin}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...credentials },
      body: JSON.stringify(body),
    });
  }

  async function reviewed(body = files, path = prefix) {
    const response = await post(`${path}/preview`, body);
    expect(response.status).toBe(201);
    const preview = await response.json();
    return { ...body, expectedFingerprint: preview.fingerprint, resolutions };
  }

  beforeAll(async () => {
    const mod = await Test.createTestingModule({
      controllers: [LocalSyncPreviewController],
      providers: [
        LocalSyncPreviewService,
        { provide: AuthService, useValue: {
          verifyAccessToken: async () => ({ ...actor, via: 'jwt' }),
          verifyApiToken: async () => ({ ...actor, via: 'api-token', scopes: ['write'] }),
          authorizeSession: async () => undefined,
        } },
        { provide: ProjectsService, useValue: {
          requireAdmin, getFor: async () => ({ locales: [{ code: 'he' }, { code: 'en' }] }),
        } },
        { provide: BranchesService, useValue: { branchFor: async () => ({ id: branchId, name: 'main' }) } },
        { provide: PrismaService, useValue: { $transaction: transaction } },
      ],
    }).compile();
    app = mod.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.listen(0, '127.0.0.1');
    origin = await app.getUrl();
  });

  beforeEach(() => {
    rows = fixture();
    admin = true;
    jest.clearAllMocks();
  });
  afterEach(() => jest.restoreAllMocks());
  afterAll(async () => app?.close());

  it('plans both directions and an explicit removal, with no live or persisted result', async () => {
    const body = await reviewed();
    const write = jest.spyOn(InMemoryRemote.prototype, 'write');
    const res = await post(`${prefix}/apply-plan`, body);
    expect(res.status).toBe(200);
    expect(res.headers.get('cache-control')).toBe('no-store');
    const plan = await res.json();
    expect(plan).toEqual({
      projectId, branch: 'main', locale: 'he', previewFingerprint: body.expectedFingerprint,
      mode: 'simulation-only', status: 'planned', source: 'offline-two-way-sync-plan',
      proposedJson: '{\n  "a": "remote-a",\n  "b": "local-b",\n  "c": "local-c"\n}\n',
      wouldPushKeys: ['b', 'c'], wouldPullValues: { a: 'remote-a' }, wouldRemoveLocalValues: ['gone'],
      baselineVerified: false, remoteVerified: false, canApply: false, localTranslationsChanged: false,
      remoteWritten: false, baselineAdvanced: false, repositorySyncAccepted: false,
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(write).toHaveBeenCalledWith(
      'offline-snapshot.json', 'main', plan.proposedJson, files.remoteSha, expect.any(String),
    );
    expect(transaction.mock.calls).toHaveLength(2);
    expect(tx.key.findMany).toHaveBeenCalledTimes(2);
    const repeat = await post(`${prefix}/apply-plan`, body);
    expect(await repeat.json()).toEqual(plan);
    expect(rows).toEqual(fixture());
  });

  it('reports no changes (including converged state) without a commit or implicit removal', async () => {
    const write = jest.spyOn(InMemoryRemote.prototype, 'write');
    rows = [key('a', ''), key('gone', null)];
    const body = await reviewed(input({ a: 'base', gone: 'old' }, { a: '' }));
    const res = await post(`${prefix}/apply-plan`, { ...body, resolutions: {} });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'no-changes', wouldPushKeys: [],
      wouldPullValues: {}, wouldRemoveLocalValues: [], proposedJson: '{\n  "a": ""\n}\n' });
    expect(write).not.toHaveBeenCalled();
  });

  it('requires explicit resolution before a would-be remote deletion', async () => {
    rows = [key('a', null)];
    const body = await reviewed(input({ a: 'old' }, { a: 'old' }));
    expect((await post(`${prefix}/apply-plan`, { ...body, resolutions: {} })).status).toBe(400);
    const res = await post(`${prefix}/apply-plan`, { ...body, resolutions: { a: 'local' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ wouldPushKeys: ['a'], proposedJson: '{}\n', remoteWritten: false });
  });

  it('rejects extras, missing keys, unsupported choices, and choice values of the wrong type', async () => {
    const body = await reviewed();
    const badChoices = [null, [], { gone: 'remote' }, { ...resolutions, b: 'local' },
      { ...resolutions, c: 'base' }, { ...resolutions, c: ['local'] }];
    for (const choices of badChoices)
      expect((await post(`${prefix}/apply-plan`, { ...body, resolutions: choices })).status).toBe(400);
  });

  it('rejects absent or malformed fingerprints, and a SHA inconsistent with the supplied bytes', async () => {
    const body = await reviewed({ ...files, remoteSha: '0'.repeat(40) });
    expect((await post(`${prefix}/apply-plan`, body)).status).toBe(400);
    expect((await post(`${prefix}/apply-plan`, { ...body, expectedFingerprint: undefined })).status).toBe(400);
    expect((await post(`${prefix}/apply-plan`, { ...body, expectedFingerprint: 'x' })).status).toBe(400);
  });

  it('returns 409 if the remote snapshot, baseline snapshot, local generation, locale, or project changed', async () => {
    const body = await reviewed();
    const write = jest.spyOn(InMemoryRemote.prototype, 'write');
    const nextRemote = JSON.stringify({ a: 'updated', b: '2', c: 'remote-c' });
    const cases = [
      { ...body, remoteJson: nextRemote, remoteSha: blobSha(nextRemote) },
      { ...body, remoteJson: `${body.remoteJson}\n`, remoteSha: blobSha(`${body.remoteJson}\n`) },
      { ...body, baselineJson: JSON.stringify({ a: 'older', b: '2', c: '3', gone: 'old' }) },
      { ...body, locale: 'en' },
    ];
    for (const changed of cases)
      expect((await post(`${prefix}/apply-plan`, changed)).status).toBe(409);
    expect((await post(`/api/projects/${otherProject}/sync/apply-plan`, body)).status).toBe(409);
    rows[1].translations[0].version += 1;
    expect((await post(`${prefix}/apply-plan`, body)).status).toBe(409);
    expect(write).not.toHaveBeenCalled();
  });

  it('rejects malformed caller snapshots and an oversized combined proposal', async () => {
    const body = await reviewed();
    const duplicate = '{"a":"first","a":"second"}';
    expect((await post(`${prefix}/apply-plan`, {
      ...body, remoteJson: duplicate, remoteSha: blobSha(duplicate),
    })).status).toBe(400);
    rows = [key('a', 'x'.repeat(512_000))];
    const large = await reviewed(input({}, { b: 'y'.repeat(20_000) }));
    const res = await post(`${prefix}/apply-plan`, { ...large, resolutions: {} });
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ message: 'Combined offline plan exceeds flat JSON bounds' });
  });

  it('cannot use API tokens or member access, and rechecks admin after taking the snapshot', async () => {
    const body = await reviewed();
    transaction.mockClear();
    expect((await post(`${prefix}/apply-plan`, body, {})).status).toBe(401);
    expect((await post(`${prefix}/apply-plan`, body, { 'X-Api-Key': 'write-token' })).status).toBe(403);
    expect((await post('/api/projects/not-a-uuid/sync/apply-plan', body)).status).toBe(400);
    admin = false;
    expect((await post(`${prefix}/apply-plan`, body)).status).toBe(403);
    expect(transaction).not.toHaveBeenCalled();
    admin = true;
    tx.key.findMany.mockImplementationOnce(async () => { admin = false; return rows; });
    expect((await post(`${prefix}/apply-plan`, body)).status).toBe(403);
  });
});
