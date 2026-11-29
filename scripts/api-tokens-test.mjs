// Scoped API tokens: real PostgreSQL + real HTTP API.
// Covers the v1 token surface: create/list/revoke, scope enforcement, expiry,
// hash-at-rest, and the rule that token management is session-only.
// Run: node scripts/api-tokens-test.mjs   (requires dist/apps/api built)
import { execFileSync, spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Client } from 'pg';
import { createHmac } from 'node:crypto';

const PG_PORT = 55449, API_PORT = 3016;
const API = `http://127.0.0.1:${API_PORT}/api`;
const root = process.cwd();
let failures = 0;
// Fail-closed exit: a silent exit before the success path (for example a
// startup await that never settles with an empty event loop) leaves this at 1.
process.exitCode = 1;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : (failures++, 'FAIL')} ${n} ${x}`); };
async function call(path, { jwt, apiKey, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (jwt) headers.Authorization = `Bearer ${jwt}`;
  if (apiKey) headers['X-Api-Key'] = apiKey;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-tok-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
let api;
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_tok');
  const url = `postgresql://postgres:postgres@localhost:${PG_PORT}/openlocale_tok`;
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'tok-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`${API}/projects`).then((r) => r.status === 401).catch(() => false);
  }
  if (!up) throw new Error('API did not start');

  // Signup + JWT.
  const email = `tok${Date.now()}@t.dev`;
  const signup = await call('/auth/signup', { method: 'POST', body: { email, password: 'pass1234', displayName: 'Tok' } });
  const jwt = signup.json.accessToken;
  check('signup issues a session JWT', signup.status === 201 && !!jwt);

  const created = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'ci', scopes: ['read', 'write'] } });
  check('create token returns the raw token once', created.status === 201 && created.json.token?.startsWith('ol_'));
  const rwToken = created.json.token;

  const ro = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'readonly', scopes: ['read'] } });
  check('create read-only token', ro.status === 201 && ro.json.token?.startsWith('ol_'));
  const roToken = ro.json.token;

  const badScopes = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'bad', scopes: ['admin'] } });
  check('unknown scope rejected with 400', badScopes.status === 400);

  const noRead = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'bad', scopes: ['write'] } });
  check('write without read rejected with 400', noRead.status === 400);

  const listed = await call('/auth/tokens', { jwt });
  check('list tokens returns metadata without raw values',
    listed.status === 200 && listed.json.length === 2 && listed.json.every((t) => !t.token && !t.tokenHash));

  // Hash at rest: the raw token must never be stored.
  const db = new Client({ connectionString: url });
  await db.connect();
  const rows = (await db.query('SELECT "tokenHash" FROM api_tokens')).rows;
  check('database stores only SHA-256 hashes',
    rows.length === 2 && rows.every((r) => /^[0-9a-f]{64}$/.test(r.tokenHash)) &&
    !rows.some((r) => r.tokenHash.includes('ol_')));
  await db.end();

  // Token auth on a real endpoint: create a project, then read it with X-Api-Key.
  const proj = await call('/projects', { jwt, method: 'POST', body: { name: 'Tok Proj', slug: `tok-${Date.now()}`, baseLocale: 'en', locales: ['en', 'he'] } });
  check('project created for token tests', proj.status === 201 && !!proj.json?.id, `status=${proj.status}`);
  const pid = proj.json.id;
  const readViaKey = await call(`/projects/${pid}/keys`, { apiKey: rwToken });
  check('read+write token reads via X-Api-Key', readViaKey.status === 200 && Array.isArray(readViaKey.json));
  const writeViaKey = await call(`/projects/${pid}/keys`, { apiKey: rwToken, method: 'POST', body: { name: 'tok.key' } });
  check('read+write token writes', writeViaKey.status === 201);

  const roRead = await call(`/projects/${pid}/keys`, { apiKey: roToken });
  check('read-only token reads', roRead.status === 200);
  const roWrite = await call(`/projects/${pid}/keys`, { apiKey: roToken, method: 'POST', body: { name: 'tok.key2' } });
  check('read-only token write rejected with 403', roWrite.status === 403);

  // Session-only token management: an API token must not mint/list/revoke tokens.
  const mintViaToken = await call('/auth/tokens', { apiKey: rwToken, method: 'POST', body: { name: 'child' } });
  check('API token cannot create tokens', mintViaToken.status === 403);
  const listViaToken = await call('/auth/tokens', { apiKey: rwToken });
  check('API token cannot list tokens', listViaToken.status === 403);
  const revokeViaToken = await call(`/auth/tokens/${ro.json.id}`, { apiKey: rwToken, method: 'DELETE' });
  check('API token cannot revoke tokens', revokeViaToken.status === 403);

  // Malformed revocation paths must not reach PostgreSQL's UUID cast.
  const stableMetadata = rows => rows.map(({ lastUsedAt, ...metadata }) => metadata);
  const beforeInvalid = stableMetadata((await call('/auth/tokens', { jwt })).json);
  for (const id of ['not-a-uuid', '2147483648', 'token/with?punctuation#']) {
    const res = await call(`/auth/tokens/${encodeURIComponent(id)}`, { jwt, method: 'DELETE' });
    check(`malformed revocation id400 ${id}`, res.status === 400, `status=${res.status}`);
  }
  check('malformed revocation still requires auth401', (await call('/auth/tokens/not-a-uuid', { method: 'DELETE' })).status === 401);
  for (const apiKey of [rwToken, roToken]) {
    check('malformed revocation API token remains403', (await call('/auth/tokens/not-a-uuid', { apiKey, method: 'DELETE' })).status === 403);
  }
  const absent = '00000000-0000-4000-8000-000000000000';
  check('absent valid revocation id404', (await call(`/auth/tokens/${absent}`, { jwt, method: 'DELETE' })).status === 404);
  const outsider = (await call('/auth/signup', { method: 'POST', body: { email: `outsider${Date.now()}@t.dev`, password: 'pass1234', displayName: 'Other' } })).json;
  check('foreign valid token id404', (await call(`/auth/tokens/${ro.json.id}`, { jwt: outsider.accessToken, method: 'DELETE' })).status === 404);
  // Toggle only this isolated fixture account's 2FA flag to exercise step-up
  // ordering with its authentic, current-epoch non-MFA session. No real account.
  const stepDb = new Client({ connectionString: url }); await stepDb.connect();
  try {
    await stepDb.query('UPDATE users SET "totpEnabled"=true WHERE email=$1', [email]);
    check('step-up precedes malformed id403', (await call('/auth/tokens/not-a-uuid', { jwt, method: 'DELETE' })).status === 403);
  } finally {
    await stepDb.query('UPDATE users SET "totpEnabled"=false WHERE email=$1', [email]);
    await stepDb.end();
  }
  check('invalid revocations preserve token metadata', JSON.stringify(stableMetadata((await call('/auth/tokens', { jwt })).json)) === JSON.stringify(beforeInvalid));
  check('invalid revocations leave read token usable', (await call(`/projects/${pid}/keys`, { apiKey: roToken })).status === 200);

  // Expiry.
  const exp = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'expired', scopes: ['read'], expiresAt: new Date(Date.now() + 60_000).toISOString() } });
  check('create token with future expiry', exp.status === 201);
  const pastExp = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'bad', scopes: ['read'], expiresAt: new Date(Date.now() - 60_000).toISOString() } });
  check('past expiry rejected with 400', pastExp.status === 400);
  const db2 = new Client({ connectionString: url });
  await db2.connect();
  // Prisma stores JS Dates in this timestamp-without-tz column as UTC wall time;
  // a tz-aware now() would be converted to the DB session zone first, so use a
  // fixed naive UTC literal to match the application's write convention.
  await db2.query(`UPDATE api_tokens SET "expiresAt" = timestamp '2020-01-01 00:00:00' WHERE name = 'expired'`);
  await db2.end();
  const expUse = await call(`/projects/${pid}/keys`, { apiKey: exp.json.token });
  check('expired token rejected with 401', expUse.status === 401, `status=${expUse.status}`);

  // Revocation takes effect immediately.
  const revoked = await call(`/auth/tokens/${created.json.id}`, { jwt, method: 'DELETE' });
  check('revoke token', revoked.status === 200 || revoked.status === 204);
  const afterRevoke = await call(`/projects/${pid}/keys`, { apiKey: rwToken });
  check('revoked token rejected with 401', afterRevoke.status === 401);

  const badKey = await call(`/projects/${pid}/keys`, { apiKey: 'ol_nonexistent' });
  check('unknown token rejected with 401', badKey.status === 401);

  // Session JWT failures must be 401 (not 403) on token management.
  const b64u = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  const mintJwt = (payload) => {
    const h = `${b64u({ alg: 'HS256', typ: 'JWT' })}.${b64u(payload)}`;
    return `${h}.${createHmac('sha256', 'tok-secret').update(h).digest('base64url')}`;
  };
  const expiredJwt = mintJwt({ sub: 'x', email, exp: Math.floor(Date.now() / 1000) - 60 });
  const expiredJwtMgmt = await call('/auth/tokens', { jwt: expiredJwt });
  check('expired session JWT on token management rejected 401', expiredJwtMgmt.status === 401);
  const malformedMgmt = await call('/auth/tokens', { jwt: 'not-a-jwt' });
  check('malformed session JWT on token management rejected 401', malformedMgmt.status === 401);

  // Production expiry behavior: timestamps created through the API write path,
  // no SQL backdating. Cover Z and +02:00 spellings of the same instant.
  const soon = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'soon', scopes: ['read'], expiresAt: new Date(Date.now() + 1500).toISOString() } });
  check('API-created token usable before expiry', soon.status === 201);
  const preExp = await call(`/projects/${pid}/keys`, { apiKey: soon.json.token });
  check('API-created token works before its expiry', preExp.status === 200);
  await new Promise((r) => setTimeout(r, 2000));
  const postExp = await call(`/projects/${pid}/keys`, { apiKey: soon.json.token });
  check('API-created token rejected after its expiry (401)', postExp.status === 401, `status=${postExp.status}`);
  const offsetExp = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'offset', scopes: ['read'], expiresAt: '2020-01-01T02:00:00+02:00' } });
  check('past expiry with +02:00 offset rejected 400 (offset parsed as absolute)', offsetExp.status === 400);

  // Read-only scope covers newer routes too: webhook management is a write.
  const roHook = await call(`/projects/${pid}/webhooks`, { apiKey: roToken, method: 'POST', body: { url: 'https://example.com/hook', events: ['translation.updated'] } });
  check('read-only token cannot manage webhooks (403)', roHook.status === 403);
  const roTask = await call(`/projects/${pid}/tasks`, { apiKey: roToken, method: 'POST', body: { title: 't' } });
  check('read-only token cannot create tasks (403)', roTask.status === 403);
  const roHookRead = await call(`/projects/${pid}/webhooks`, { apiKey: roToken });
  check('read-only token can list webhooks', roHookRead.status === 200);

  // OpenAPI v1 docs.
  const docs = await fetch(`${API}/openapi.json`);
  const spec = await docs.json().catch(() => null);
  check('openapi.json served without auth', docs.status === 200 && spec?.openapi === '3.0.3');
  const importOp = spec?.paths?.['/api/projects/{projectId}/import/{locale}']?.post;
  const importParams = importOp?.parameters ?? [];
  const dryParam = importParams.find(p => p.name === 'dryRun' && p.in === 'query');
  const branchParam = importParams.find(p => p.name === 'branch' && p.in === 'query');
  check('import spec documents scalar dryRun true false empty', dryParam?.schema?.type === 'string' && JSON.stringify(dryParam.schema.enum) === JSON.stringify(['true', 'false', '']) && /repeat/i.test(dryParam.description ?? ''));
  check('import spec documents single branch and invalid query400', branchParam?.schema?.type === 'string' && /repeat/i.test(branchParam.description ?? '') && !!importOp?.responses?.['400']);
  check('import spec describes partial results not atomic file', /partial/i.test(importOp?.summary ?? '') && !/atomic/i.test(importOp?.summary ?? ''));

  const docPaths = Object.keys(spec?.paths ?? {});
  const ops = docPaths.reduce((n, k) => n + Object.keys(spec.paths[k]).length, 0);
  check('spec covers the v1 surface (49+ operations)', ops >= 49, `${docPaths.length} paths, ${ops} operations`);
  check('spec documents token auth schemes',
    !!spec?.components?.securitySchemes?.bearerAuth && !!spec?.components?.securitySchemes?.apiKeyAuth);
  check('spec documents webhooks + exports',
    !!spec?.paths?.['/api/projects/{projectId}/webhooks'] &&
    !!spec?.paths?.['/api/projects/{projectId}/export/{locale}/android']);
} catch (err) {
  // embedded-postgres can reject with `undefined` when the postmaster dies at
  // startup; through an async finally that exception exits 0 SILENTLY. Catch
  // and exit deterministically instead.
  console.error('SUITE INCOMPLETE:', err);
  process.exit(1);
} finally {
  if (api) api.kill('SIGTERM');
  await pg.stop();
  rmSync(dataDir, { recursive: true, force: true });
}
console.log(failures ? `api-tokens: ${failures} FAILURES` : 'api-tokens pass complete');
process.exit(failures ? 1 : 0);
