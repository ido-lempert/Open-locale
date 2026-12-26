// SDK: real PostgreSQL + real HTTP API, exercising libs/sdk end to end.
// Run: node scripts/sdk-test.mjs   (requires: nx build api)
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { createClient, formatPluralMessage, OpenLocaleError, Xliff20ExportKeyNameError } from '../libs/sdk/src/index.mjs';

const PG_PORT = Number(process.env.SDK_TEST_PG_PORT ?? 55471), API_PORT = 3021;
const API = `http://127.0.0.1:${API_PORT}/api`;
const root = new URL('..', import.meta.url).pathname;
let pass = 0, fail = 0, completed = false;
// Startup/cleanup awaits may end without reaching the final exit. Fail closed.
process.exitCode = 1;
process.on('exit', () => { if (!completed || fail) process.exitCode = 1; });
const check = (name, cond, detail = '') => {
  if (cond) { pass++; console.log(`PASS ${name}`); }
  else { fail++; console.log(`FAIL ${name} ${detail}`); }
};
const call = async (path, { method = 'GET', body, token } = {}) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
};

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-sdk-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
let api;
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_sdk');
  const url = `postgresql://postgres:postgres@localhost:${PG_PORT}/openlocale_sdk`;
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'sdk-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`${API}/projects`).then((r) => r.status === 401).catch(() => false);
  }
  if (!up) throw new Error('API did not start');

  const a = (await call('/auth/signup', { method: 'POST', body: { email: 'a@sdk.io', password: 'password-a', displayName: 'Alice A' } })).json;
  const proj = (await call('/projects', { token: a.accessToken, method: 'POST', body: { name: 'SDK Shop', slug: 'sdk-shop', locales: ['en', 'he'] } })).json;
  const tok = (await call('/auth/tokens', { token: a.accessToken, method: 'POST', body: { name: 'sdk', scopes: ['read', 'write'] } })).json;

  const ol = createClient({ url: `http://127.0.0.1:${API_PORT}`, token: tok.token });

  check('client requires url and token', (() => { try { createClient({ url: '', token: 'x' }); return false; } catch (e) { return e instanceof OpenLocaleError; } })()
    && (() => { try { createClient({ url: 'http://x', token: '' }); return false; } catch (e) { return e instanceof OpenLocaleError; } })());

  const projects = await ol.projects.list();
  check('projects.list returns the project', projects.some((p) => p.slug === 'sdk-shop'), JSON.stringify(projects).slice(0, 120));

  const validProject = await ol.projects.get(proj.id);
  check('projects.get valid UUID unchanged', validProject.id === proj.id);
  for (const id of ['not-a-uuid', 'project/with?punctuation#', '2147483648']) {
    const error = await ol.projects.get(id).catch(e => e);
    check('projects.get malformed UUID returns400 ' + id,
      error instanceof OpenLocaleError && error.status === 400 && error.path === `/projects/${encodeURIComponent(id)}`,
      error instanceof Error ? `${error.name}:${error.status}` : 'unexpected response');
  }
  const missingProject = await ol.projects.get('00000000-0000-4000-8000-000000000000').catch(e => e);
  check('projects.get valid absent UUID retains404', missingProject instanceof OpenLocaleError && missingProject.status === 404);
  const unauthenticatedMalformed = await fetch(`${API}/projects/not-a-uuid`);
  check('projects.get malformed UUID still requires authentication', unauthenticatedMalformed.status === 401);

  for (const [label, run, method] of [
    ['list', id => ol.keys.list(id), 'GET'],
    ['create', id => ol.keys.create(id, 'invalid-project-probe'), 'POST'],
  ]) {
    for (const id of ['not-a-uuid', 'project/with?punctuation#', '2147483648']) {
      const error = await run(id).catch(e => e);
      check(`keys.${label} malformed project returns400 ${id}`, error instanceof OpenLocaleError && error.status === 400,
        error instanceof Error ? `${error.name}:${error.status}` : 'unexpected response');
    }
    const absent = await run('00000000-0000-4000-8000-000000000000').catch(e => e);
    check(`keys.${label} absent valid project retains404`, absent instanceof OpenLocaleError && absent.status === 404);
    const denied = await fetch(`${API}/projects/not-a-uuid/keys`, { method, headers: { 'Content-Type': 'application/json' }, ...(method === 'POST' ? { body: JSON.stringify({ name: 'probe' }) } : {}) });
    check(`keys.${label} malformed project still requires authentication`, denied.status === 401);
  }

  const key = await ol.keys.create(proj.id, 'sdk.greeting', { description: 'from the sdk' });
  check('keys.create lands', key.name === 'sdk.greeting' && !!key.id, JSON.stringify(key).slice(0, 120));
  const keys = await ol.keys.list(proj.id, { search: 'greeting' });
  check('keys.list with search finds it', keys.length === 1 && keys[0].name === 'sdk.greeting', JSON.stringify(keys).slice(0, 120));

  await ol.translations.put(proj.id, key.id, 'en', 'Hello from the SDK');
  await ol.translations.put(proj.id, key.id, 'he', 'שלום מה-SDK');
  const en = await ol.translations.get(proj.id, 'en');
  check('translations.get returns the flat map', en['sdk.greeting'] === 'Hello from the SDK', JSON.stringify(en).slice(0, 120));

  for (const [label, projectId, keyId] of [
    ['project plain', 'not-a-uuid', key.id], ['project punctuation', 'project/with?punctuation#', key.id],
    ['key plain', proj.id, 'not-a-uuid'], ['key punctuation', proj.id, 'key/with?punctuation#'],
  ]) {
    const error = await ol.translations.put(projectId, keyId, 'en', 'must-not-save').catch(e => e);
    check(`translation PUT malformed ${label} returns400`, error instanceof OpenLocaleError && error.status === 400,
      error instanceof Error ? `${error.name}:${error.status}` : 'unexpected response');
  }
  for (const [label, projectId, keyId] of [
    ['project', '00000000-0000-4000-8000-000000000000', key.id],
    ['key', proj.id, '00000000-0000-4000-8000-000000000000'],
  ]) {
    const error = await ol.translations.put(projectId, keyId, 'en', 'must-not-save').catch(e => e);
    check(`translation PUT absent valid ${label} retains404`, error instanceof OpenLocaleError && error.status === 404);
  }
  const deniedPut = await fetch(`${API}/projects/not-a-uuid/keys/not-a-uuid/translations`, { method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ locale: 'en', value: 'must-not-save' }) });
  check('translation PUT malformed still requires authentication', deniedPut.status === 401);
  check('translation PUT invalid identifiers preserve saved translation', (await ol.translations.get(proj.id, 'en'))['sdk.greeting'] === 'Hello from the SDK');

  for (const [label, run, suffix, method] of [
    ['JSON export', id => ol.translations.get(id, 'en'), '/export/en?flat=true', 'GET'],
    ['JSON import', id => ol.io.importEntries(id, 'en', { 'sdk.greeting': 'must-not-save' }), '/import/en', 'POST'],
    ['JSON import preview', id => ol.io.importEntries(id, 'en', { 'sdk.greeting': 'must-not-save' }, { dryRun: true }), '/import/en?dryRun=true', 'POST'],
  ]) {
    for (const id of ['not-a-uuid', 'project/with?punctuation#']) {
      const error = await run(id).catch(e => e);
      check(`${label} malformed project returns400 ${id}`, error instanceof OpenLocaleError && error.status === 400,
        error instanceof Error ? `${error.name}:${error.status}` : 'unexpected response');
    }
    const absent = await run('00000000-0000-4000-8000-000000000000').catch(e => e);
    check(`${label} absent valid project retains404`, absent instanceof OpenLocaleError && absent.status === 404);
    const denied = await fetch(`${API}/projects/not-a-uuid${suffix}`, { method, headers: { 'Content-Type': 'application/json' }, ...(method === 'POST' ? { body: JSON.stringify({ entries: { probe: 'value' } }) } : {}) });
    check(`${label} malformed project still requires authentication`, denied.status === 401);
  }
  check('invalid JSON import projects preserve saved translation', (await ol.translations.get(proj.id, 'en'))['sdk.greeting'] === 'Hello from the SDK');

  for (const format of ['csv', 'android', 'stringsdict', 'ios', 'po', 'pot', 'xliff', 'resx', 'properties', 'arb', 'yaml']) {
    for (const id of ['not-a-uuid', 'project/with?punctuation#']) {
      const error = await ol.io.exportText(id, 'en', format).catch(e => e);
      check(`${format} export malformed project returns400 ${id}`, error instanceof OpenLocaleError && error.status === 400,
        error instanceof Error ? `${error.name}:${error.status}` : 'unexpected response');
    }
    const absent = await ol.io.exportText('00000000-0000-4000-8000-000000000000', 'en', format).catch(e => e);
    check(`${format} export absent valid project retains404`, absent instanceof OpenLocaleError && absent.status === 404);
    const denied = await fetch(`${API}/projects/not-a-uuid/export/en/${format}`);
    check(`${format} export malformed project still requires authentication`, denied.status === 401);
  }

  for (const [label, method, tail, body] of [
    ['history', 'GET', 'history', undefined],
    ['status', 'PATCH', 'status', { status: 'UNVERIFIED' }],
  ]) {
    for (const [field, projectId, keyId] of [
      ['project plain', 'not-a-uuid', key.id], ['project punctuation', 'project/with?punctuation#', key.id],
      ['key plain', proj.id, 'not-a-uuid'], ['key punctuation', proj.id, 'key/with?punctuation#'],
    ]) {
      const error = await ol.request(`/projects/${encodeURIComponent(projectId)}/keys/${encodeURIComponent(keyId)}/translations/en/${tail}`, { method, body }).catch(e => e);
      check(`translation ${label} malformed ${field} returns400`, error instanceof OpenLocaleError && error.status === 400,
        error instanceof Error ? `${error.name}:${error.status}` : 'unexpected response');
    }
    for (const [field, projectId, keyId] of [['project', '00000000-0000-4000-8000-000000000000', key.id], ['key', proj.id, '00000000-0000-4000-8000-000000000000']]) {
      const error = await ol.request(`/projects/${projectId}/keys/${keyId}/translations/en/${tail}`, { method, body }).catch(e => e);
      check(`translation ${label} absent valid ${field} retains404`, error instanceof OpenLocaleError && error.status === 404);
    }
    const denied = await fetch(`${API}/projects/not-a-uuid/keys/not-a-uuid/translations/en/${tail}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    check(`translation ${label} malformed still requires authentication`, denied.status === 401);
  }

  for (const suffix of ['/export-bundle/json', '/tm/en/tmx', '/tm/suggest?locale=en&source=Hello', '/imports']) {
    for (const id of ['not-a-uuid', 'project/with?punctuation#']) {
      const error = await ol.request(`/projects/${encodeURIComponent(id)}${suffix}`).catch(e => e);
      check(`translation read ${suffix} malformed project400 ${id}`, error instanceof OpenLocaleError && error.status === 400,
        error instanceof Error ? `${error.name}:${error.status}` : 'unexpected response');
    }
    const absent = await ol.request(`/projects/00000000-0000-4000-8000-000000000000${suffix}`).catch(e => e);
    check(`translation read ${suffix} absent valid project404`, absent instanceof OpenLocaleError && absent.status === 404);
    const denied = await fetch(`${API}/projects/not-a-uuid${suffix}`);
    check(`translation read ${suffix} malformed auth401`, denied.status === 401);
  }

  const zipFixture = new Uint8Array(await (await ol.request(`/projects/${proj.id}/export-bundle/json`, { raw: true })).arrayBuffer());
  for (const [label, suffix, payload, contentType] of [
    ['bulk status', '/review/bulk-status', JSON.stringify({ locale: 'en', status: 'UNVERIFIED' }), 'application/json'],
    ['ZIP import', '/import-bundle/json', zipFixture, 'application/zip'],
  ]) {
    const send = (id, authenticated = true) => fetch(`${API}/projects/${encodeURIComponent(id)}${suffix}`, { method: 'POST', headers: { 'Content-Type': contentType, ...(authenticated ? { 'X-Api-Key': tok.token } : {}) }, body: payload });
    for (const id of ['not-a-uuid', 'project/with?punctuation#']) {
      const res = await send(id);
      check(`${label} malformed project400 ${id}`, res.status === 400, String(res.status));
    }
    const absent = await send('00000000-0000-4000-8000-000000000000');
    check(`${label} absent valid project404`, absent.status === 404, String(absent.status));
    const denied = await send('not-a-uuid', false);
    check(`${label} malformed auth401`, denied.status === 401);
  }
  check('invalid bulk and ZIP project IDs preserve saved translation', (await ol.translations.get(proj.id, 'en'))['sdk.greeting'] === 'Hello from the SDK');

  for (const [label, method, tail, body] of [
    ['update', 'PATCH', '', { description: 'must-not-save' }],
    ['tags', 'PATCH', '/tags', { tags: ['must-not-save'] }],
    ['delete', 'DELETE', '', undefined],
  ]) {
    for (const [field, projectId, keyId] of [
      ['project plain', 'not-a-uuid', key.id], ['project punctuation', 'project/with?punctuation#', key.id],
      ['key plain', proj.id, 'not-a-uuid'], ['key punctuation', proj.id, 'key/with?punctuation#'],
    ]) {
      const error = await ol.request(`/projects/${encodeURIComponent(projectId)}/keys/${encodeURIComponent(keyId)}${tail}`, { method, body }).catch(e => e);
      check(`key ${label} malformed ${field}400`, error instanceof OpenLocaleError && error.status === 400,
        error instanceof Error ? `${error.name}:${error.status}` : 'unexpected response');
    }
    for (const [field, projectId, keyId] of [['project', '00000000-0000-4000-8000-000000000000', key.id], ['key', proj.id, '00000000-0000-4000-8000-000000000000']]) {
      const error = await ol.request(`/projects/${projectId}/keys/${keyId}${tail}`, { method, body }).catch(e => e);
      check(`key ${label} absent valid ${field}404`, error instanceof OpenLocaleError && error.status === 404);
    }
    const denied = await fetch(`${API}/projects/not-a-uuid/keys/not-a-uuid${tail}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    check(`key ${label} malformed auth401`, denied.status === 401);
  }
  const preservedKey = (await ol.keys.list(proj.id)).find(row => row.id === key.id);
  check('invalid key writes preserve original key', preservedKey?.description === 'from the sdk' && !preservedKey.tags.includes('must-not-save'));

  const commentPath = `/projects/${proj.id}/keys/${key.id}/comments`;
  const commentProbe = await ol.request(commentPath, { method: 'POST', body: { body: 'preserve-comment' } });
  for (const [label, method, body] of [['list', 'GET', undefined], ['add', 'POST', { body: 'must-not-add' }], ['delete', 'DELETE', undefined]]) {
    const suffix = method === 'DELETE' ? `/${commentProbe.id}` : '';
    for (const [field, projectId, keyId] of [['project', 'not-a-uuid', key.id], ['key', proj.id, 'key/with?punctuation#']]) {
      const error = await ol.request(`/projects/${encodeURIComponent(projectId)}/keys/${encodeURIComponent(keyId)}/comments${suffix}`, { method, body }).catch(e => e);
      check(`comment ${label} malformed ${field}400`, error instanceof OpenLocaleError && error.status === 400, `${error.status}`);
    }
    for (const [field, projectId, keyId] of [['project', '00000000-0000-4000-8000-000000000000', key.id], ['key', proj.id, '00000000-0000-4000-8000-000000000000']]) {
      const error = await ol.request(`/projects/${projectId}/keys/${keyId}/comments${suffix}`, { method, body }).catch(e => e);
      check(`comment ${label} absent valid ${field}404`, error instanceof OpenLocaleError && error.status === 404);
    }
    const denied = await fetch(`${API}/projects/not-a-uuid/keys/not-a-uuid/comments${suffix}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    check(`comment ${label} malformed auth401`, denied.status === 401);
  }
  for (const id of ['not-a-uuid', 'comment/with?punctuation#']) {
    const error = await ol.request(`${commentPath}/${encodeURIComponent(id)}`, { method: 'DELETE' }).catch(e => e);
    check('comment delete malformed commentId400 ' + id, error instanceof OpenLocaleError && error.status === 400, `${error.status}`);
  }
  const absentComment = await ol.request(`${commentPath}/00000000-0000-4000-8000-000000000000`, { method: 'DELETE' }).catch(e => e);
  check('comment delete absent valid commentId404', absentComment instanceof OpenLocaleError && absentComment.status === 404);
  const commentsAfterInvalid = await ol.request(commentPath);
  check('invalid comment writes preserve original only', commentsAfterInvalid.length === 1 && commentsAfterInvalid[0].id === commentProbe.id && commentsAfterInvalid[0].body === 'preserve-comment');
  const sdkHeComment = await ol.keys.addComment(proj.id, key.id, 'Hebrew review note', {locale:'he'});
  const sdkEnComment = await ol.keys.addComment(proj.id, key.id, 'English review note', {locale:'en'});
  const sdkHeReply = await ol.keys.addComment(proj.id, key.id, '  Hebrew review reply  ', {locale:'he',parentId:sdkHeComment.id});
  const sdkCommentReaderToken = (await call('/auth/tokens', {token:a.accessToken, method:'POST', body:{name:'sdk-comment-reader',scopes:['read']}})).json.token;
  const sdkCommentReader = createClient({url:`http://127.0.0.1:${API_PORT}`,token:sdkCommentReaderToken});
  const sdkAllComments = await sdkCommentReader.keys.listComments(proj.id, key.id);
  const sdkHeComments = await sdkCommentReader.keys.listComments(proj.id, key.id, {locale:'he'});
  const invalidSdkReply = await ol.keys.addComment(proj.id, key.id, 'No nested replies', {locale:'he',parentId:sdkHeReply.id}).catch(e => e);
  const noWriteSdkComment = await sdkCommentReader.keys.addComment(proj.id, key.id, 'Read scope cannot post').catch(e => e);
  check('SDK adds a locale reply with exact text and keeps server scope and threading rules',
    sdkHeReply.body === '  Hebrew review reply  ' && sdkHeReply.localeCode === 'he' && sdkHeReply.parentId === sdkHeComment.id &&
    invalidSdkReply instanceof OpenLocaleError && invalidSdkReply.status === 400 &&
    noWriteSdkComment instanceof OpenLocaleError && noWriteSdkComment.status === 403 &&
    (await sdkCommentReader.keys.listComments(proj.id, key.id)).length === sdkAllComments.length);
  check('read-scoped SDK comment list keeps key-wide notes and locale replies without other locales',
    sdkAllComments.length === 4 && sdkAllComments.some(row => row.id === sdkEnComment.id) &&
    sdkHeComments.length === 3 && sdkHeComments.some(row => row.id === commentProbe.id && row.localeCode === null) &&
    sdkHeComments.some(row => row.id === sdkHeReply.id && row.parentId === sdkHeComment.id && row.author?.displayName === 'Alice A') &&
    !sdkHeComments.some(row => row.localeCode === 'en'));
  const sdkMissingCommentKey = await sdkCommentReader.keys.listComments(proj.id, '00000000-0000-4000-8000-000000000000').catch(e => e);
  check('SDK comment list preserves an unknown key error instead of showing an empty thread',
    sdkMissingCommentKey instanceof OpenLocaleError && sdkMissingCommentKey.status === 404);
  const sdkShotBytes = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==','base64');
  const sdkShotOptions = {filename:'sdk-context.png', mimeType:'image/png'};
  const deniedScreenshot = await sdkCommentReader.keys.uploadScreenshot(proj.id, key.id, sdkShotBytes, sdkShotOptions).catch(error => error);
  check('SDK screenshot upload does not bypass write scope', deniedScreenshot instanceof OpenLocaleError && deniedScreenshot.status === 403 &&
    (await sdkCommentReader.keys.listScreenshots(proj.id, key.id)).length === 0);
  const sdkShot = await ol.keys.uploadScreenshot(proj.id, key.id, sdkShotBytes, sdkShotOptions);
  const sdkShots = await sdkCommentReader.keys.listScreenshots(proj.id, key.id);
  const sdkImage = await sdkCommentReader.keys.downloadScreenshot(proj.id, key.id, sdkShot.id);
  check('read-scoped SDK lists screenshot metadata and downloads the exact stored image bytes', sdkShot.filename === sdkShotOptions.filename && sdkShot.byteSize === sdkShotBytes.length &&
    sdkShots.some(row => row.id === sdkShot.id && row.filename === 'sdk-context.png' && row.byteSize === sdkShotBytes.length && !('data' in row)) &&
    sdkImage.mimeType === 'image/png' && Buffer.from(sdkImage.bytes).equals(sdkShotBytes));
  const sdkWrongShot = await sdkCommentReader.keys.downloadScreenshot(proj.id, '00000000-0000-4000-8000-000000000000', sdkShot.id).catch(e => e);
  check('SDK screenshot download cannot return an image for the wrong key', sdkWrongShot instanceof OpenLocaleError && sdkWrongShot.status === 404);

  for (const [label, method, suffix, body] of [
    ['update', 'PATCH', '', { name: 'must-not-save' }], ['delete', 'DELETE', '', undefined],
    ['locale add', 'POST', '/locales', { code: 'fr' }], ['locale remove', 'DELETE', '/locales/en', undefined],
  ]) {
    for (const id of ['not-a-uuid', 'project/with?punctuation#']) {
      const error = await ol.request(`/projects/${encodeURIComponent(id)}${suffix}`, { method, body }).catch(e => e);
      check(`project ${label} malformed ID400 ${id}`, error instanceof OpenLocaleError && error.status === 400, `${error.status}`);
    }
    const absent = await ol.request(`/projects/00000000-0000-4000-8000-000000000000${suffix}`, { method, body }).catch(e => e);
    check(`project ${label} absent valid ID404`, absent instanceof OpenLocaleError && absent.status === 404);
    const denied = await fetch(`${API}/projects/not-a-uuid${suffix}`, { method, headers: { 'Content-Type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) });
    check(`project ${label} malformed auth401`, denied.status === 401);
  }
  const preservedProject = await ol.projects.get(proj.id);
  check('invalid project writes preserve name and locales', preservedProject.name === 'SDK Shop' && preservedProject.locales.map(row => row.code).sort().join(',') === 'en,he');

  const membersBeforeInvalid = await call(`/projects/${proj.id}/members`, { token: a.accessToken });
  for (const [label, method, memberSuffix, body] of [
    ['list', 'GET', '', undefined], ['add', 'POST', '', { email: 'a@sdk.io' }],
    ['update', 'PATCH', '/00000000-0000-4000-8000-000000000000', { role: 'MEMBER' }],
    ['remove', 'DELETE', '/00000000-0000-4000-8000-000000000000', undefined],
  ]) {
    const send = (projectId, suffix = memberSuffix, authenticated = true) => call(`/projects/${encodeURIComponent(projectId)}/members${suffix}`, { method, body, token: authenticated ? a.accessToken : undefined });
    for (const id of ['not-a-uuid', 'project/with?punctuation#']) {
      const res = await send(id);
      check(`member ${label} malformed project400 ${id}`, res.status === 400, String(res.status));
    }
    const absent = await send('00000000-0000-4000-8000-000000000000');
    check(`member ${label} absent valid project404`, absent.status === 404);
    check(`member ${label} malformed auth401`, (await send('not-a-uuid', memberSuffix, false)).status === 401);
    if (memberSuffix) {
      for (const id of ['not-a-uuid', 'user/with?punctuation#']) {
        const res = await send(proj.id, '/' + encodeURIComponent(id));
        check(`member ${label} malformed user400 ${id}`, res.status === 400, String(res.status));
      }
      check(`member ${label} absent valid user404`, (await send(proj.id)).status === 404);
    }
  }
  const membersAfterInvalid = await call(`/projects/${proj.id}/members`, { token: a.accessToken });
  check('invalid member paths preserve member roles', JSON.stringify(membersAfterInvalid.json) === JSON.stringify(membersBeforeInvalid.json));

  const groupProbe = (await call(`/projects/${proj.id}/groups`, { token: a.accessToken, method: 'POST', body: { name: 'preserve-group', role: 'MEMBER' } })).json;
  const groupsBeforeInvalid = (await call(`/projects/${proj.id}/groups`, { token: a.accessToken })).json;
  const absentUuid = '00000000-0000-4000-8000-000000000000';
  for (const [label, method, groupScoped, userScoped, body] of [
    ['list', 'GET', false, false, undefined], ['create', 'POST', false, false, { name: 'must-not-create', role: 'MEMBER' }],
    ['update', 'PATCH', true, false, { name: 'must-not-save' }], ['delete', 'DELETE', true, false, undefined],
    ['member add', 'PUT', true, true, undefined], ['member remove', 'DELETE', true, true, undefined],
  ]) {
    const send = (projectId, groupId = groupProbe.id, userId = absentUuid, authenticated = true) => call(`/projects/${encodeURIComponent(projectId)}/groups${groupScoped ? '/' + encodeURIComponent(groupId) : ''}${userScoped ? '/members/' + encodeURIComponent(userId) : ''}`, { method, body, token: authenticated ? a.accessToken : undefined });
    const parameters = ['project', ...(groupScoped ? ['group'] : []), ...(userScoped ? ['user'] : [])];
    for (const field of parameters) {
      const args = [proj.id, groupProbe.id, absentUuid];
      args[parameters.indexOf(field)] = field + '/with?punctuation#';
      const res = await send(...args);
      check(`group ${label} malformed ${field}400`, res.status === 400, String(res.status));
      args[parameters.indexOf(field)] = absentUuid;
      const missing = await send(...args);
      const expected = field === 'user' && label === 'member add' ? 400 : 404;
      check(`group ${label} absent valid ${field} retains${expected}`, missing.status === expected, String(missing.status));
    }
    check(`group ${label} malformed auth401`, (await send('not-a-uuid', groupProbe.id, absentUuid, false)).status === 401);
  }
  check('invalid group paths preserve groups and memberships', JSON.stringify((await call(`/projects/${proj.id}/groups`, { token: a.accessToken })).json) === JSON.stringify(groupsBeforeInvalid));

  const branchesBeforeInvalid = (await call(`/projects/${proj.id}/branches`, { token: a.accessToken })).json;
  for (const [label, method, branchScoped, tail, body] of [
    ['list', 'GET', false, '', undefined], ['create', 'POST', false, '', { name: 'must-not-create' }],
    ['delete', 'DELETE', true, '', undefined], ['preview', 'POST', true, '/merge/preview', { into: 'main' }],
    ['merge', 'POST', true, '/merge', { into: 'main' }],
  ]) {
    const path = (projectId, branchId) => `/projects/${encodeURIComponent(projectId)}/branches${branchScoped ? '/' + encodeURIComponent(branchId) + tail : ''}`;
    for (const field of ['project', ...(branchScoped ? ['branch'] : [])]) {
      const args = [proj.id, absentUuid]; args[field === 'project' ? 0 : 1] = 'not-a-uuid';
      const res = await call(path(...args), { token: a.accessToken, method, body });
      check(`branch ${label} malformed ${field}400`, res.status === 400, String(res.status));
      args[field === 'project' ? 0 : 1] = absentUuid;
      const missing = await call(path(...args), { token: a.accessToken, method, body });
      check(`branch ${label} absent valid ${field}404`, missing.status === 404, String(missing.status));
    }
    check(`branch ${label} malformed auth401`, (await call(path('not-a-uuid', 'not-a-uuid'), { method, body })).status === 401);
    const deniedToken = await ol.request(path('not-a-uuid', 'not-a-uuid'), { method, body }).catch(e => e);
    check(`branch ${label} malformed API token retains403`, deniedToken instanceof OpenLocaleError && deniedToken.status === 403);
  }
  check('invalid branch paths preserve branches', JSON.stringify((await call(`/projects/${proj.id}/branches`, { token: a.accessToken })).json) === JSON.stringify(branchesBeforeInvalid));

  const snapshotsBeforeInvalid = (await call(`/projects/${proj.id}/snapshots`, { token: a.accessToken })).json;
  for (const [label, method, snapshotScoped, body] of [
    ['list', 'GET', false, undefined], ['create', 'POST', false, { label: 'must-not-create' }],
    ['restore', 'POST', true, undefined],
  ]) {
    const path = (projectId, snapshotId = absentUuid) => `/projects/${encodeURIComponent(projectId)}/snapshots${snapshotScoped ? '/' + encodeURIComponent(snapshotId) + '/restore' : ''}`;
    for (const field of ['project', ...(snapshotScoped ? ['snapshot'] : [])]) {
      const args = [proj.id, absentUuid]; args[field === 'project' ? 0 : 1] = 'not-a-uuid';
      const res = await call(path(...args), { token: a.accessToken, method, body });
      check(`snapshot ${label} malformed ${field}400`, res.status === 400, String(res.status));
      args[field === 'project' ? 0 : 1] = absentUuid;
      const missing = await call(path(...args), { token: a.accessToken, method, body });
      check(`snapshot ${label} absent valid ${field}404`, missing.status === 404, String(missing.status));
    }
    check(`snapshot ${label} malformed auth401`, (await call(path('not-a-uuid', 'not-a-uuid'), { method, body })).status === 401);
  }
  check('invalid snapshot paths preserve snapshots and translation', JSON.stringify((await call(`/projects/${proj.id}/snapshots`, { token: a.accessToken })).json) === JSON.stringify(snapshotsBeforeInvalid) && (await ol.translations.get(proj.id, 'en'))['sdk.greeting'] === 'Hello from the SDK');

  const tasksBeforeInvalid = (await call(`/projects/${proj.id}/tasks`, { token: a.accessToken })).json;
  for (const [label, method, taskScoped, body] of [
    ['list', 'GET', false, undefined], ['create', 'POST', false, { title: 'must-not-create' }],
    ['update', 'PATCH', true, { title: 'must-not-save' }], ['delete', 'DELETE', true, undefined],
  ]) {
    const path = (projectId, taskId = absentUuid) => `/projects/${encodeURIComponent(projectId)}/tasks${taskScoped ? '/' + encodeURIComponent(taskId) : ''}`;
    for (const field of ['project', ...(taskScoped ? ['task'] : [])]) {
      const args = [proj.id, absentUuid]; args[field === 'project' ? 0 : 1] = 'not-a-uuid';
      const res = await call(path(...args), { token: a.accessToken, method, body });
      check(`task ${label} malformed ${field}400`, res.status === 400, String(res.status));
      args[field === 'project' ? 0 : 1] = absentUuid;
      const missing = await call(path(...args), { token: a.accessToken, method, body });
      check(`task ${label} absent valid ${field}404`, missing.status === 404, String(missing.status));
    }
    check(`task ${label} malformed auth401`, (await call(path('not-a-uuid', 'not-a-uuid'), { method, body })).status === 401);
  }
  check('invalid task paths preserve task list', JSON.stringify((await call(`/projects/${proj.id}/tasks`, { token: a.accessToken })).json) === JSON.stringify(tasksBeforeInvalid));

  const glossaryBeforeInvalid = (await call(`/projects/${proj.id}/glossary`, { token: a.accessToken })).json;
  for (const [label, method, termScoped, body] of [
    ['list', 'GET', false, undefined], ['create', 'POST', false, { term: 'must-not-create' }],
    ['update', 'PATCH', true, { notes: 'must-not-save' }], ['delete', 'DELETE', true, undefined],
  ]) {
    const path = (projectId, termId = absentUuid) => `/projects/${encodeURIComponent(projectId)}/glossary${termScoped ? '/' + encodeURIComponent(termId) : ''}`;
    for (const field of ['project', ...(termScoped ? ['term'] : [])]) {
      const args = [proj.id, absentUuid]; args[field === 'project' ? 0 : 1] = 'not-a-uuid';
      const res = await call(path(...args), { token: a.accessToken, method, body });
      check(`glossary ${label} malformed ${field}400`, res.status === 400, String(res.status));
      args[field === 'project' ? 0 : 1] = absentUuid;
      const missing = await call(path(...args), { token: a.accessToken, method, body });
      check(`glossary ${label} absent valid ${field}404`, missing.status === 404, String(missing.status));
    }
    check(`glossary ${label} malformed auth401`, (await call(path('not-a-uuid', 'not-a-uuid'), { method, body })).status === 401);
  }
  check('invalid glossary paths preserve glossary', JSON.stringify((await call(`/projects/${proj.id}/glossary`, { token: a.accessToken })).json) === JSON.stringify(glossaryBeforeInvalid));

  for (const suffix of ['/qa', '/activity']) {
    for (const id of ['not-a-uuid', 'project/with?punctuation#']) {
      const res = await call(`/projects/${encodeURIComponent(id)}${suffix}`, { token: a.accessToken });
      check(`${suffix} malformed project400 ${id}`, res.status === 400, String(res.status));
    }
    const missing = await call(`/projects/${absentUuid}${suffix}`, { token: a.accessToken });
    check(`${suffix} absent valid project404`, missing.status === 404);
    check(`${suffix} malformed auth401`, (await call(`/projects/not-a-uuid${suffix}`)).status === 401);
  }

  const hooksBeforeInvalid = (await call(`/projects/${proj.id}/webhooks`, { token: a.accessToken })).json;
  for (const [label, method, hookScoped, tail, body] of [
    ['list', 'GET', false, '', undefined], ['create', 'POST', false, '', { url: 'https://example.invalid/hook', events: ['translation.updated'] }],
    ['update', 'PATCH', true, '', { active: false }], ['delete', 'DELETE', true, '', undefined],
    ['deliveries', 'GET', true, '/deliveries', undefined],
  ]) {
    const path = (projectId, hookId = absentUuid) => `/projects/${encodeURIComponent(projectId)}/webhooks${hookScoped ? '/' + encodeURIComponent(hookId) + tail : ''}`;
    for (const field of ['project', ...(hookScoped ? ['hook'] : [])]) {
      const args = [proj.id, absentUuid]; args[field === 'project' ? 0 : 1] = 'not-a-uuid';
      const res = await call(path(...args), { token: a.accessToken, method, body });
      check(`webhook ${label} malformed ${field}400`, res.status === 400, String(res.status));
      args[field === 'project' ? 0 : 1] = absentUuid;
      const missing = await call(path(...args), { token: a.accessToken, method, body });
      check(`webhook ${label} absent valid ${field}404`, missing.status === 404, String(missing.status));
    }
    check(`webhook ${label} malformed auth401`, (await call(path('not-a-uuid', 'not-a-uuid'), { method, body })).status === 401);
  }
  check('invalid webhook paths preserve configuration', JSON.stringify((await call(`/projects/${proj.id}/webhooks`, { token: a.accessToken })).json) === JSON.stringify(hooksBeforeInvalid));

  const rulesBeforeInvalid = (await call(`/projects/${proj.id}/automations`, { token: a.accessToken })).json;
  for (const [label, method, ruleScoped, body] of [
    ['list', 'GET', false, undefined], ['create', 'POST', false, { name: 'must-not-create', trigger: 'key.created', action: 'notify', config: { message: 'test' }, enabled: false }],
    ['update', 'PATCH', true, { enabled: false }], ['delete', 'DELETE', true, undefined],
  ]) {
    const path = (projectId, ruleId = absentUuid) => `/projects/${encodeURIComponent(projectId)}/automations${ruleScoped ? '/' + encodeURIComponent(ruleId) : ''}`;
    for (const field of ['project', ...(ruleScoped ? ['rule'] : [])]) {
      const args = [proj.id, absentUuid]; args[field === 'project' ? 0 : 1] = 'not-a-uuid';
      const res = await call(path(...args), { token: a.accessToken, method, body });
      check(`automation ${label} malformed ${field}400`, res.status === 400, String(res.status));
      args[field === 'project' ? 0 : 1] = absentUuid;
      const missing = await call(path(...args), { token: a.accessToken, method, body });
      check(`automation ${label} absent valid ${field}404`, missing.status === 404, String(missing.status));
    }
    check(`automation ${label} malformed auth401`, (await call(path('not-a-uuid', 'not-a-uuid'), { method, body })).status === 401);
  }
  check('invalid automation paths preserve rules', JSON.stringify((await call(`/projects/${proj.id}/automations`, { token: a.accessToken })).json) === JSON.stringify(rulesBeforeInvalid));

  const mtBeforeInvalid = (await call(`/projects/${proj.id}/mt/providers`, { token: a.accessToken })).json;
  for (const [label, method, providerScoped, endpoint, body] of [
    ['list', 'GET', false, '/providers', undefined], ['create', 'POST', false, '/providers', { name: 'must-not-create', type: 'pseudo', enabled: false }],
    ['update', 'PATCH', true, '/providers', { enabled: false }], ['delete', 'DELETE', true, '/providers', undefined],
    ['pretranslate', 'POST', false, '/pretranslate', { providerId: absentUuid, locale: 'he' }],
  ]) {
    const path = (projectId, providerId = absentUuid) => `/projects/${encodeURIComponent(projectId)}/mt${endpoint}${providerScoped ? '/' + encodeURIComponent(providerId) : ''}`;
    for (const field of ['project', ...(providerScoped ? ['provider'] : [])]) {
      const args = [proj.id, absentUuid]; args[field === 'project' ? 0 : 1] = 'not-a-uuid';
      const res = await call(path(...args), { token: a.accessToken, method, body });
      check(`MT ${label} malformed ${field}400`, res.status === 400, String(res.status));
      args[field === 'project' ? 0 : 1] = absentUuid;
      const missing = await call(path(...args), { token: a.accessToken, method, body });
      check(`MT ${label} absent valid ${field}404`, missing.status === 404, String(missing.status));
    }
    check(`MT ${label} malformed auth401`, (await call(path('not-a-uuid', 'not-a-uuid'), { method, body })).status === 401);
  }
  check('invalid MT paths preserve providers and translations', JSON.stringify((await call(`/projects/${proj.id}/mt/providers`, { token: a.accessToken })).json) === JSON.stringify(mtBeforeInvalid) && (await ol.translations.get(proj.id, 'en'))['sdk.greeting'] === 'Hello from the SDK');

  const exportBeforeInvalid = (await call(`/projects/${proj.id}/export/en`, { token: a.accessToken })).json;
  const exportOutsider = (await call('/auth/signup', { method: 'POST', body: { email: 'export-outsider@sdk.io', password: 'password-x', displayName: 'Other' } })).json;
  for (const query of ['branch=main&branch=main', 'branch=main&branch=other', 'branch=&branch=']) {
    const path = `/projects/${proj.id}/export/en?${query}`;
    check(`JSON export duplicate branch400 ${query}`, (await call(path, { token: a.accessToken })).status === 400);
    check(`JSON export duplicate branch auth401 ${query}`, (await call(path)).status === 401);
    check(`JSON export duplicate branch nonmember404 ${query}`, (await call(path, { token: exportOutsider.accessToken })).status === 404);
  }
  for (const query of ['branch=', 'branch=main']) {
    const res = await call(`/projects/${proj.id}/export/en?${query}`, { token: a.accessToken });
    check(`JSON export default branch compatibility ${query}`, res.status === 200 && JSON.stringify(res.json) === JSON.stringify(exportBeforeInvalid));
  }
  check('JSON export unknown branch404', (await call(`/projects/${proj.id}/export/en?branch=missing-export-branch`, { token: a.accessToken })).status === 404);
  check('JSON export invalid branch preserves data', JSON.stringify((await call(`/projects/${proj.id}/export/en`, { token: a.accessToken })).json) === JSON.stringify(exportBeforeInvalid));

  for (const query of ['flat=true&flat=true', 'flat=true&flat=false', 'flat=&flat=', 'format=flat&format=flat', 'format=flat&format=nested', 'format=&format=']) {
    const path = `/projects/${proj.id}/export/en?${query}`;
    check(`JSON export repeated shape400 ${query}`, (await call(path, { token: a.accessToken })).status === 400);
    check(`JSON export repeated shape auth401 ${query}`, (await call(path)).status === 401);
    check(`JSON export repeated shape nonmember404 ${query}`, (await call(path, { token: exportOutsider.accessToken })).status === 404);
  }
  for (const query of ['flat=true', 'format=flat', 'flat=false&format=flat']) {
    const res = await call(`/projects/${proj.id}/export/en?${query}`, { token: a.accessToken });
    check(`JSON export flat compatibility ${query}`, res.status === 200 && res.json?.['sdk.greeting'] === 'Hello from the SDK');
  }
  for (const query of ['flat=', 'flat=false', 'format=', 'format=unknown']) {
    const res = await call(`/projects/${proj.id}/export/en?${query}`, { token: a.accessToken });
    check(`JSON export nested compatibility ${query}`, res.status === 200 && JSON.stringify(res.json) === JSON.stringify(exportBeforeInvalid));
  }

  const importProbe = (await call('/projects', { token: a.accessToken, method: 'POST', body: { name: 'Import query fixture', slug: 'import-query-fixture', locales: ['en', 'he'] } })).json;
  const probeBase = `/projects/${importProbe.id}`;
  const probeBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const query of ['dryRun=true&dryRun=true', 'dryRun=true&dryRun=false', 'dryRun=&dryRun=', 'branch=main&branch=main', 'branch=main&branch=other']) {
    const path = `${probeBase}/import/he?${query}`;
    check(`import repeated query400 ${query}`, (await call(path, { token: a.accessToken, method: 'POST', body: { entries: { 'must.not.write': 'probe' } } })).status === 400);
    check(`import repeated query auth401 ${query}`, (await call(path, { method: 'POST', body: { entries: {} } })).status === 401);
    check(`import repeated query nonmember404 ${query}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { entries: {} } })).status === 404);
  }
  for (const value of ['TRUE', 'True', 'tru', '1', 'yes', 'null', ' true ']) {
    const path = `${probeBase}/import/he?dryRun=${encodeURIComponent(value)}`;
    check(`invalid dryRun scalar400 ${value}`, (await call(path, { token: a.accessToken, method: 'POST', body: { entries: { 'must.not.write': 'scalar probe' } } })).status === 400);
    check(`invalid dryRun scalar auth401 ${value}`, (await call(path, { method: 'POST', body: { entries: {} } })).status === 401);
    check(`invalid dryRun scalar nonmember404 ${value}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { entries: {} } })).status === 404);
  }
  const probeAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('invalid import queries create no keys runs or snapshots', probeAfter === probeBefore);
  const previewProbe = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { entries: { 'preview.only': 'value' } } });
  check('single dryRun remains preview', previewProbe.status === 201 && previewProbe.json?.dryRun === true && !(await call(`${probeBase}/keys`, { token: a.accessToken })).json.some(k => k.name === 'preview.only'));

  for (const suffix of ['', '?dryRun=', '?dryRun=false']) {
    const res = await call(`${probeBase}/import/he${suffix}`, { token: a.accessToken, method: 'POST', body: { entries: { 'allowed.write': 'compatible' } } });
    check(`explicit import compatibility ${suffix || 'absent'}`, res.status === 201 && res.json?.status === 'COMPLETED' && (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json?.['allowed.write'] === 'compatible');
  }

  const ambiguousBodies = [
    { entries: { 'ambiguous.json': 'json' }, csv: 'key,value\nambiguous.csv,csv' },
    { yaml: 'ambiguous_yaml: yaml', po: 'msgid "ambiguous.po"\nmsgstr "po"\n' },
    { entries: {}, csv: '', yaml: '' },
  ];
  const ambiguityBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [index, body] of ambiguousBodies.entries()) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body });
      check(`ambiguous format body400 ${index} ${suffix}`, res.status === 400 && /one import format/i.test(res.json?.message ?? ''));
      check(`ambiguous format auth401 ${index} ${suffix}`, (await call(path, { method: 'POST', body })).status === 401);
      check(`ambiguous format nonmember404 ${index} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body })).status === 404);
    }
  }
  for (const format of ['csv', 'xml', 'strings', 'stringsdict', 'po', 'pot', 'xliff', 'resx', 'properties', 'arb', 'yaml']) {
    for (const suffix of ['', '?dryRun=true']) {
      const res = await call(`${probeBase}/import/he${suffix}`, { token: a.accessToken, method: 'POST', body: { entries: {}, [format]: '' } });
      check(`all format selectors reject ambiguity ${format} ${suffix}`, res.status === 400 && /one import format/i.test(res.json?.message ?? ''));
    }
  }
  const ambiguityAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('ambiguous formats leave keys runs snapshots unchanged', ambiguityBefore === ambiguityAfter);
  for (const suffix of ['', '?dryRun=true']) {
    const res = await call(`${probeBase}/import/he${suffix}`, { token: a.accessToken, method: 'POST', body: { entries: {}, csv: null, yaml: null } });
    check(`null format fields do not create ambiguity ${suffix}`, res.status === 201);
  }

  const nulBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [label, body] of [
    ['JSON key', { entries: { ['nul'+String.fromCharCode(0)+'key']: 'value' } }],
    ['JSON value', { entries: { 'nul.value': 'a'+String.fromCharCode(0)+'b' } }],
    ['CSV key', { csv: 'key,value\nnul'+String.fromCharCode(0)+'key,value' }],
    ['CSV value', { csv: 'key,value\nnul.csv,a'+String.fromCharCode(0)+'b' }],
    ['ARB plural one', { arb: JSON.stringify({ 'nul.plural': '{count, plural, one {a'+String.fromCharCode(0)+'b} other {many}}' }) }],
  ]) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body });
      check(`NUL ${label} rejects400 ${suffix}`, res.status === 400 && /NUL/.test(res.json?.message ?? '') && !/Prisma/.test(JSON.stringify(res.json)));
      check(`NUL ${label} auth401 ${suffix}`, (await call(path, { method: 'POST', body })).status === 401);
      check(`NUL ${label} nonmember404 ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body })).status === 404);
    }
  }
  const nulAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('NUL imports leave keys runs snapshots unchanged', nulBefore === nulAfter);

  const collisionBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [index, entries] of [
    { 'collision.key': 'literal', collision: { key: 'nested' } },
    { collision: { key: 'nested' }, 'collision.key': 'literal' },
    { 'collision.key': 'same', collision: { key: 'same' } },
    { 'collision.key': 4, collision: { key: 'nested' } },
    { collision: { key: 'nested' }, 'collision.key': null },
  ].entries()) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body: { entries } });
      check(`flatten collision rejects400 ${index} ${suffix}`, res.status === 400 && /collision/i.test(res.json?.message ?? ''));
      check(`flatten collision auth401 ${index} ${suffix}`, (await call(path, { method: 'POST', body: { entries } })).status === 401);
      check(`flatten collision nonmember404 ${index} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { entries } })).status === 404);
    }
  }
  const collisionAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('flatten collisions leave keys runs snapshots unchanged', collisionBefore === collisionAfter);
  const distinctDotted = { 'distinct.a': 'a', distinct: { b: 'b' } };
  const distinctPreview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { entries: distinctDotted } });
  const distinctActual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { entries: distinctDotted } });
  const distinctExport = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
  check('distinct nested and dotted siblings preview and import unchanged', distinctPreview.json?.keysCreated === 2 && distinctActual.json?.keysCreated === 2 && distinctExport['distinct.a'] === 'a' && distinctExport['distinct.b'] === 'b');

  const prefixBody = { entries: { parent: 'parent text', 'parent.child': 'child text', 'other.nested': 'other text' } };
  const prefixImport = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: prefixBody });
  check('prefix collision fixture imports distinct keys', prefixImport.status === 201 && prefixImport.json?.keysCreated === 3);
  const prefixFlat = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
  const prefixDefault = await call(`${probeBase}/export/he`, { token: a.accessToken });
  check('default JSON falls back to complete flat map for prefix collision', prefixDefault.status === 200 && JSON.stringify(prefixDefault.json) === JSON.stringify(prefixFlat) && prefixDefault.json.parent === 'parent text' && prefixDefault.json['parent.child'] === 'child text' && prefixDefault.json['other.nested'] === 'other text');
  const prefixRound = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { entries: prefixDefault.json } });
  check('prefix fallback JSON reimport preserves every value unchanged', prefixRound.status === 201 && prefixRound.json?.translationsUpserted === 0 && prefixRound.json?.unchangedSkipped === Object.keys(prefixFlat).length && JSON.stringify((await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json) === JSON.stringify(prefixFlat));

  const yamlGuardState = async () => JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  const yamlGuardBefore = await yamlGuardState();
  for (const [label, yaml] of [
    ['double-quotes', 'valid: safe\nbad: "one" "two"\n'],
    ['single-quotes', "valid: safe\nbad: 'one' 'two'\n"],
    ['separator-flow', 'valid: safe\nbad:   {a: b}\n'],
    ['tab-indent', 'valid: safe\n \tbad: value\n'],
    ['scalar-child', 'valid: safe\n  bad: value\n'],
    ['duplicate-map', 'a:\n  x: first\na:\n  y: second\n'],
    ['partial-dedent', 'root:\n    a: first\n  b: second\n'],
    ['plain-key-alias', 'valid: safe\n*bad: value\n'],
    ['multiple-documents', '--- # first\nvalid: safe\n...\n--- # second\nsecond: unsafe to apply\n'],
  ]) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body: { yaml } });
      check(`YAML guard400 ${label} ${suffix}`, res.status === 400);
      check(`YAML guard auth401 ${label} ${suffix}`, (await call(path, { method: 'POST', body: { yaml } })).status === 401);
      check(`YAML guard nonmember404 ${label} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { yaml } })).status === 404);
    }
  }
  check('YAML rejection leaves keys runs snapshots unchanged', yamlGuardBefore === await yamlGuardState());

  const propsGuardState = async () => JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  const propsGuardBefore = await propsGuardState();
  for (const [label, properties] of [
    ['unicode-key', 'duplicate=first\n\\u0064uplicate=second\n'],
    ['escaped-separator', 'a\\=b=first\na\\u003db=second\n'],
    ['escaped-space', 'a\\ b=first\na\\u0020b=second\n'],
    ['CR-lines', 'duplicate=first\rduplicate=second\r'],
  ]) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      check(`properties duplicate400 ${label} ${suffix}`, (await call(path, { token: a.accessToken, method: 'POST', body: { properties } })).status === 400);
      check(`properties duplicate auth401 ${label} ${suffix}`, (await call(path, { method: 'POST', body: { properties } })).status === 401);
      check(`properties duplicate nonmember404 ${label} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { properties } })).status === 404);
    }
  }
  check('properties duplicate rejection leaves keys runs snapshots unchanged', propsGuardBefore === await propsGuardState());

  const duplicateCsvBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [index, csv] of [
    'key,value\nduplicate.csv,first\nduplicate.csv,second',
    'key,value\nduplicate.csv,same\nduplicate.csv,same',
    'key,value\n"duplicate.csv",first\nduplicate.csv,second',
    'key,value\n__proto__,first\n__proto__,second',
  ].entries()) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body: { csv } });
      check(`duplicate CSV key rejects400 ${index} ${suffix}`, res.status === 400 && /duplicate CSV key/i.test(res.json?.message ?? ''));
      check(`duplicate CSV key auth401 ${index} ${suffix}`, (await call(path, { method: 'POST', body: { csv } })).status === 401);
      check(`duplicate CSV key nonmember404 ${index} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { csv } })).status === 404);
    }
  }
  const duplicateCsvAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('duplicate CSV keys leave keys runs snapshots unchanged', duplicateCsvBefore === duplicateCsvAfter);

  const quoteBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [index, csv] of [
    'key,value\nquote.bad,"unterminated',
    'key,value\nquote.bad,un"quoted"',
    'key,value\nquote.bad,"closed"tail',
    'key,value\n"',
  ].entries()) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body: { csv } });
      check(`malformed CSV quoting400 ${index} ${suffix}`, res.status === 400 && /CSV/.test(res.json?.message ?? ''));
      check(`malformed CSV quoting auth401 ${index} ${suffix}`, (await call(path, { method: 'POST', body: { csv } })).status === 401);
      check(`malformed CSV quoting nonmember404 ${index} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { csv } })).status === 404);
    }
  }
  const quoteAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('malformed CSV quoting leaves keys runs snapshots unchanged', quoteBefore === quoteAfter);

  for (const [label, csv, expected] of [
    ['CR', 'key,value\rcr.first,one\rcr.second,two\r', { 'cr.first': 'one', 'cr.second': 'two' }],
    ['mixed', 'key,value\r\nmixed.first,"a\rb"\rmixed.second,two\nmixed.third,three\r\n', { 'mixed.first': 'a\rb', 'mixed.second': 'two', 'mixed.third': 'three' }],
  ]) {
    const before = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
    const preview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { csv } });
    check(`CSV ${label} preview counts all rows`, preview.status === 201 && preview.json?.keysCreated === Object.keys(expected).length && preview.json?.failed === 0);
    const after = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
    check(`CSV ${label} preview remains read only`, before === after);
    const actual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { csv } });
    const exported = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
    check(`CSV ${label} actual matches preview and exact text`, actual.status === 201 && actual.json?.keysCreated === Object.keys(expected).length && actual.json?.translationsUpserted === preview.json?.translationsUpserted && Object.entries(expected).every(([name, value]) => exported[name] === value));
  }

  await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { entries: { 'missing.column': 'keep me' } } });
  const columnBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [index, csv] of ['key,value\nmissing.column', 'key,value\n"missing.column"\n', 'key,value\n""'].entries()) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body: { csv } });
      check(`missing CSV value column400 ${index} ${suffix}`, res.status === 400 && /CSV/.test(res.json?.message ?? ''));
      check(`missing CSV column auth401 ${index} ${suffix}`, (await call(path, { method: 'POST', body: { csv } })).status === 401);
      check(`missing CSV column nonmember404 ${index} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { csv } })).status === 404);
    }
  }
  const columnAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('missing CSV column leaves wording keys runs snapshots unchanged', columnBefore === columnAfter);
  const emptyColumnCsv = 'key,value\n\nmissing.column,\r\n\r';
  const emptyColumnPreview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { csv: emptyColumnCsv } });
  const emptyColumnActual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { csv: emptyColumnCsv } });
  check('explicit blank CSV value remains intentional write and blank lines ignored', emptyColumnPreview.status === 201 && emptyColumnPreview.json?.translationsUpserted === 1 && emptyColumnActual.status === 201 && emptyColumnActual.json?.translationsUpserted === 1 && emptyColumnActual.json?.keysCreated === 0 && (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json?.['missing.column'] === '');

  for (const [index, header] of ['key,value', '"key","value"'].entries()) {
    const name = `bom.${index}`;
    const csv = String.fromCharCode(0xfeff) + header + '\r\n' + name + ',"a' + String.fromCharCode(0xfeff) + 'b"\r\n';
    const before = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
    const preview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { csv } });
    check(`CSV BOM preview recognizes header ${index}`, preview.status === 201 && preview.json?.keysCreated === 1 && preview.json?.failed === 0);
    const after = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
    check(`CSV BOM preview remains read only ${index}`, before === after);
    const actual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { csv } });
    const exported = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
    check(`CSV BOM actual imports one key and preserves interior BOM ${index}`, actual.status === 201 && actual.json?.keysCreated === 1 && actual.json?.translationsUpserted === 1 && exported[name] === 'a'+String.fromCharCode(0xfeff)+'b' && !Object.hasOwn(exported, String.fromCharCode(0xfeff)+'key'));
  }

  let deepEntries = { leaf: 'deep' };
  for (let depth = 0; depth < 101; depth++) deepEntries = { n: deepEntries };
  const depthBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const suffix of ['', '?dryRun=true']) {
    const path = `${probeBase}/import/he${suffix}`;
    const res = await call(path, { token: a.accessToken, method: 'POST', body: { entries: deepEntries } });
    check(`deep JSON import rejects400 ${suffix}`, res.status === 400 && /depth/.test(res.json?.message ?? ''));
    check(`deep JSON auth401 ${suffix}`, (await call(path, { method: 'POST', body: { entries: deepEntries } })).status === 401);
    check(`deep JSON nonmember404 ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { entries: deepEntries } })).status === 404);
  }
  const depthAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('deep JSON rejection leaves keys runs snapshots unchanged', depthBefore === depthAfter);

  const emptySegmentBody = { entries: { '': { child: 'empty segment' }, child: 'root segment' } };
  const emptySegmentPreview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: emptySegmentBody });
  check('empty JSON segment preview distinguishes root child', emptySegmentPreview.status === 201 && emptySegmentPreview.json?.keysCreated === 2);
  const emptySegmentActual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: emptySegmentBody });
  const emptySegmentFlat = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
  const emptySegmentNested = (await call(`${probeBase}/export/he`, { token: a.accessToken })).json;
  check('empty JSON segment actual preserves exact dotted and root names', emptySegmentActual.status === 201 && emptySegmentActual.json?.keysCreated === 2 && emptySegmentFlat['.child'] === 'empty segment' && emptySegmentFlat.child === 'root segment');
  const emptySegmentRound = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { entries: emptySegmentNested } });
  check('empty JSON segment export reimport is unchanged', emptySegmentRound.status === 201 && emptySegmentRound.json?.translationsUpserted === 0 && emptySegmentRound.json?.unchangedSkipped === Object.keys(emptySegmentFlat).length);

  const depthExportProject = (await call('/projects', { token: a.accessToken, method: 'POST', body: { name: 'Depth export fixture', slug: 'depth-export-fixture', locales: ['en', 'he'] } })).json;
  const depthExportBase = `/projects/${depthExportProject.id}`;
  const longName = 'n.'.repeat(101)+'leaf';
  const depthFixture = await call(`${depthExportBase}/import/he`, { token: a.accessToken, method: 'POST', body: { entries: { [longName]: 'deep literal', 'ordinary.child': 'ordinary' } } });
  check('literal deeply dotted key remains importable', depthFixture.status === 201 && depthFixture.json?.keysCreated === 2);
  const depthExportFlat = (await call(`${depthExportBase}/export/he?flat=true`, { token: a.accessToken })).json;
  const depthExportNested = (await call(`${depthExportBase}/export/he`, { token: a.accessToken })).json;
  check('JSON nesting beyond import depth falls back to complete flat map', JSON.stringify(depthExportNested) === JSON.stringify(depthExportFlat) && depthExportNested[longName] === 'deep literal' && depthExportNested['ordinary.child'] === 'ordinary');
  const depthExportRound = await call(`${depthExportBase}/import/he`, { token: a.accessToken, method: 'POST', body: { entries: depthExportNested } });
  check('deep dotted JSON export reimports unchanged', depthExportRound.status === 201 && depthExportRound.json?.translationsUpserted === 0 && depthExportRound.json?.unchangedSkipped === 2);

  const iosDuplicateBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [index, strings] of [
    '"ios.duplicate" = "first";\n"ios.duplicate" = "second";',
    '"ios.duplicate" = "same";\n"ios.duplicate" = "same";',
    '"__proto__" = "first";\n"__proto__" = "second";',
    '"ios.tab\\t" = "first";\n"ios.tab\t" = "second";',
  ].entries()) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body: { strings } });
      check(`duplicate iOS key rejects400 ${index} ${suffix}`, res.status === 400 && /duplicate/i.test(res.json?.message ?? ''));
      check(`duplicate iOS key auth401 ${index} ${suffix}`, (await call(path, { method: 'POST', body: { strings } })).status === 401);
      check(`duplicate iOS key nonmember404 ${index} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { strings } })).status === 404);
    }
  }
  const iosDuplicateAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('duplicate iOS keys leave keys runs snapshots unchanged', iosDuplicateBefore === iosDuplicateAfter);

  const commentedIos = '/* disabled translations\n"comment.phantom" = "must not import";\n*/\n"comment.live" = "literal /* text */ and // text"; // trailing note';
  const commentPreview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { strings: commentedIos } });
  check('iOS comment preview predicts only active entry', commentPreview.status === 201 && commentPreview.json?.keysCreated === 1 && commentPreview.json?.failed === 0);
  const commentActual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { strings: commentedIos } });
  const commentFlat = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
  check('iOS comments never import disabled rows or strip quoted text', commentActual.status === 201 && commentActual.json?.keysCreated === 1 && !Object.hasOwn(commentFlat, 'comment.phantom') && commentFlat['comment.live'] === 'literal /* text */ and // text');
  const commentBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const suffix of ['', '?dryRun=true']) {
    const res = await call(`${probeBase}/import/he${suffix}`, { token: a.accessToken, method: 'POST', body: { strings: '/* unfinished\n"comment.bad" = "bad";' } });
    check(`iOS unfinished block comment400 ${suffix}`, res.status === 400);
  }
  const commentAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('iOS unfinished comments leave keys runs snapshots unchanged', commentBefore === commentAfter);

  const indentedIos = '  "indent.first" = "first";\n/* context */ "indent.second" = "second";\n\t"indent.third" = "third";';
  const indentPreview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { strings: indentedIos } });
  check('iOS indented and prefix-comment entries preview', indentPreview.status === 201 && indentPreview.json?.keysCreated === 3 && indentPreview.json?.failed === 0);
  const indentActual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { strings: indentedIos } });
  const indentFlat = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
  check('iOS indented and prefix-comment entries import exact text', indentActual.status === 201 && indentActual.json?.keysCreated === 3 && indentFlat['indent.first'] === 'first' && indentFlat['indent.second'] === 'second' && indentFlat['indent.third'] === 'third');

  const androidDuplicateBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [index, xml] of [
    '<resources><string name="android.duplicate">first</string><string name="android.duplicate">second</string></resources>',
    '<resources><string name="android.duplicate">same</string><string name="android.duplicate">same</string></resources>',
    '<resources><string name="android&amp;duplicate">first</string><string name="android&amp;duplicate">second</string></resources>',
    '<resources><string name="android.duplicate">first</string><plurals name="android.duplicate"><item quantity="other">many</item></plurals></resources>',
    '<resources><plurals name="android.duplicate"><item quantity="other">first</item></plurals><plurals name="android.duplicate"><item quantity="other">second</item></plurals></resources>',
  ].entries()) {
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body: { xml } });
      check(`duplicate Android key rejects400 ${index} ${suffix}`, res.status === 400 && /duplicate/i.test(res.json?.message ?? ''));
      check(`duplicate Android key auth401 ${index} ${suffix}`, (await call(path, { method: 'POST', body: { xml } })).status === 401);
      check(`duplicate Android key nonmember404 ${index} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { xml } })).status === 404);
    }
  }
  const androidDuplicateAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('duplicate Android keys leave keys runs snapshots unchanged', androidDuplicateBefore === androidDuplicateAfter);

  const commentedAndroid = '<resources><!-- <string name="android.ghost">disabled</string><plurals name="android.ghostplural"><item quantity="other">disabled</item></plurals> --><string name="android.live">active &lt;!-- literal --&gt;</string></resources>';
  const androidCommentPreview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { xml: commentedAndroid } });
  check('Android comment preview counts only active resource', androidCommentPreview.status === 201 && androidCommentPreview.json?.keysCreated === 1);
  const androidCommentActual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { xml: commentedAndroid } });
  const androidCommentFlat = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
  check('Android comments never import disabled strings plurals', androidCommentActual.status === 201 && androidCommentActual.json?.keysCreated === 1 && !Object.hasOwn(androidCommentFlat, 'android.ghost') && !Object.hasOwn(androidCommentFlat, 'android.ghostplural') && androidCommentFlat['android.live'] === 'active <!-- literal -->');
  const androidCommentBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const xml of ['<resources><!-- unfinished <string name="android.bad">bad</string></resources>', '<resources><!-- invalid -- inner --><string name="android.bad">bad</string></resources>']) {
    for (const suffix of ['', '?dryRun=true']) check(`Android malformed comment400 ${suffix}`, (await call(`${probeBase}/import/he${suffix}`, { token: a.accessToken, method: 'POST', body: { xml } })).status === 400);
  }
  const androidCommentAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('Android invalid comments leave keys runs snapshots unchanged', androidCommentBefore === androidCommentAfter);

  const dictEntry = (name, value) => `<key>${name}</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>other</key><string>${value}</string></dict>`;
  const dictBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const [index, [name, first, second]] of [['dict.duplicate','first','second'], ['dict.duplicate','same','same'], ['__proto__','first','second'], ['dict&amp;duplicate','first','second']].entries()) {
    const stringsdict = `<plist><dict>${dictEntry(name, first)}${dictEntry(name, second)}</dict></plist>`;
    for (const suffix of ['', '?dryRun=true']) {
      const path = `${probeBase}/import/he${suffix}`;
      const res = await call(path, { token: a.accessToken, method: 'POST', body: { stringsdict } });
      check(`duplicate stringsdict key rejects400 ${index} ${suffix}`, res.status === 400 && /duplicate/i.test(res.json?.message ?? ''));
      check(`duplicate stringsdict key auth401 ${index} ${suffix}`, (await call(path, { method: 'POST', body: { stringsdict } })).status === 401);
      check(`duplicate stringsdict key nonmember404 ${index} ${suffix}`, (await call(path, { token: exportOutsider.accessToken, method: 'POST', body: { stringsdict } })).status === 404);
    }
  }
  const dictAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('duplicate stringsdict keys leave keys runs snapshots unchanged', dictBefore === dictAfter);

  const commentedDict = `<plist><dict><!-- ${dictEntry('dict.ghost', 'disabled')} -->${dictEntry('dict.live', '&lt;!-- literal --&gt;')}</dict></plist>`;
  const dictCommentPreview = await call(`${probeBase}/import/he?dryRun=true`, { token: a.accessToken, method: 'POST', body: { stringsdict: commentedDict } });
  check('stringsdict comment preview counts only active entry', dictCommentPreview.status === 201 && dictCommentPreview.json?.keysCreated === 1);
  const dictCommentActual = await call(`${probeBase}/import/he`, { token: a.accessToken, method: 'POST', body: { stringsdict: commentedDict } });
  const dictCommentFlat = (await call(`${probeBase}/export/he?flat=true`, { token: a.accessToken })).json;
  check('stringsdict comments never import disabled entry', dictCommentActual.status === 201 && dictCommentActual.json?.keysCreated === 1 && !Object.hasOwn(dictCommentFlat, 'dict.ghost') && dictCommentFlat['dict.live'] === '<!-- literal -->');
  const dictCommentBefore = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  for (const stringsdict of [`<plist><dict><!-- unfinished ${dictEntry('dict.bad', 'bad')}</dict></plist>`, `<plist><dict><!-- bad -- inner -->${dictEntry('dict.bad', 'bad')}</dict></plist>`]) {
    for (const suffix of ['', '?dryRun=true']) check(`stringsdict malformed comment400 ${suffix}`, (await call(`${probeBase}/import/he${suffix}`, { token: a.accessToken, method: 'POST', body: { stringsdict } })).status === 400);
  }
  const dictCommentAfter = JSON.stringify({ keys: (await call(`${probeBase}/keys`, { token: a.accessToken })).json, runs: (await call(`${probeBase}/imports`, { token: a.accessToken })).json, snapshots: (await call(`${probeBase}/snapshots`, { token: a.accessToken })).json });
  check('stringsdict invalid comments leave keys runs snapshots unchanged', dictCommentBefore === dictCommentAfter);

  const imp = await ol.io.importEntries(proj.id, 'he', { 'sdk.second': 'שני' });
  check('io.importEntries imports', imp.status === 'COMPLETED' && imp.translationsUpserted === 1, JSON.stringify(imp));
  const dry = await ol.io.importEntries(proj.id, 'he', { 'sdk.third': 'שלישי' }, { dryRun: true });
  check('SDK single-file JSON receipts confirm the default branch',imp.branch==='main'&&dry.branch==='main');
  const heAfterDry = await ol.translations.get(proj.id, 'he');
  check('io.importEntries dryRun previews without writing', dry.dryRun === true && heAfterDry['sdk.third'] === undefined, JSON.stringify(dry));
  let jsonReceiptPosts = 0;
  const brokenJsonReceipt = createClient({url:`http://127.0.0.1:${API_PORT}`,token:tok.token,fetchImpl:async (url, init) => {
    jsonReceiptPosts++;
    const response = await fetch(url, init);
    if (!response.ok) return response;
    await response.arrayBuffer();
    return new Response('{}', {status:response.status});
  }});
  const beforeJsonReceiptRuns = await ol.io.listImportRuns(proj.id);
  const unconfirmedJson = await brokenJsonReceipt.io.importEntries(proj.id, 'he', {'sdk.uncertain-json':'Saved once'}).catch(error => error);
  const afterJsonReceiptRuns = await ol.io.listImportRuns(proj.id);
  check('SDK JSON import reports uncertainty once while the committed run and value remain readable',
    unconfirmedJson instanceof OpenLocaleError && unconfirmedJson.status === 201 && /history before retrying/.test(unconfirmedJson.message) &&
    jsonReceiptPosts === 1 && afterJsonReceiptRuns.length === beforeJsonReceiptRuns.length + 1 &&
    (await ol.translations.get(proj.id, 'he'))['sdk.uncertain-json'] === 'Saved once');

  const po = await ol.io.exportText(proj.id, 'he', 'po');
  check('io.exportText returns the format body', po.includes('msgid "sdk.greeting"') && po.includes('msgstr "שלום מה-SDK"'), po.split('\n').find((l) => l.includes('sdk.greeting')) ?? '');

  for (const [label, run] of [
    ['project get', () => ol.projects.get(`${proj.id}/keys#`)],
    ['key list', () => ol.keys.list(`${proj.id}/keys#`)],
    ['key create', () => ol.keys.create(`${proj.id}/keys#`, 'sdk.unexpected-scope')],
    ['translation read project', () => ol.translations.get(`${proj.id}/export/he?flat=true#`, 'he')],
    ['translation write project', () => ol.translations.put(`${proj.id}/keys/${key.id}/translations#`, key.id, 'he', 'WRONG_SCOPE')],
    ['translation write key', () => ol.translations.put(proj.id, `${key.id}/translations#`, 'he', 'WRONG_SCOPE')],
    ['import project', () => ol.io.importEntries(`${proj.id}/import/he#`, 'he', { 'sdk.unexpected-import': 'unexpected' })],
    ['export project', () => ol.io.exportText(`${proj.id}/export/he/po#`, 'he', 'po')],
  ]) {
    const error = await Promise.resolve().then(run).then(() => null).catch(e => e);
    check(`SDK literal identifier ${label} cannot select another endpoint`, error instanceof OpenLocaleError && error.status >= 400);
  }
  const afterIdentifiers = await ol.translations.get(proj.id, 'he');
  const keysAfterIdentifiers = await ol.keys.list(proj.id);
  check('SDK rejected identifier writes leave translations and key list unchanged', afterIdentifiers['sdk.greeting'] === 'שלום מה-SDK' && afterIdentifiers['sdk.unexpected-import'] === undefined && !keysAfterIdentifiers.some(k => k.name === 'sdk.unexpected-scope'));

  let dotRequests = 0;
  const dotClient = createClient({ url: `http://127.0.0.1:${API_PORT}`, token: tok.token, fetchImpl: (u, o) => { dotRequests++; return fetch(u, o); } });
  for (const [label, run] of [
    ['project parent', () => dotClient.projects.get('..')],
    ['key project self', () => dotClient.keys.list('.')],
    ['translation locale parent', () => dotClient.translations.get(proj.id, '..')],
    ['translation key parent', () => dotClient.translations.put(proj.id, '..', 'he', 'unexpected')],
    ['OTA locale parent', () => dotClient.ota.version(proj.id, 1, '..')],
    ['export format parent', () => dotClient.io.exportText(proj.id, 'he', '..')],
  ]) {
    const before = dotRequests;
    const error = await Promise.resolve().then(run).then(() => null).catch(e => e);
    check(`SDK dot segment ${label} rejects locally before fetch`, error instanceof OpenLocaleError && error.status === 0 && dotRequests === before);
  }

  const emptyBefore = dotRequests;
  const emptyProject = await Promise.resolve().then(() => dotClient.projects.get('')).then(() => null).catch(e => e);
  check('SDK empty project rejects locally instead of reading collection', emptyProject instanceof OpenLocaleError && emptyProject.status === 0 && dotRequests === emptyBefore);

  // Branch scoping through the same client.
  await call(`/projects/${proj.id}/branches`, { token: a.accessToken, method: 'POST', body: { name: 'sdk-branch' } });
  await ol.io.importEntries(proj.id, 'he', { 'sdk.branchonly': 'ענף' }, { branch: 'sdk-branch' });
  const mainHe = await ol.translations.get(proj.id, 'he');
  const brHe = await ol.translations.get(proj.id, 'he', { branch: 'sdk-branch' });
  check('branch option scopes import and export', mainHe['sdk.branchonly'] === undefined && brHe['sdk.branchonly'] === 'ענף', '');
  const textKey = 'sdk.text.xliff';
  const textXliff = `<xliff version="1.2"><file target-language="he"><body><trans-unit id="${textKey}">` +
    '<source>A greeting</source><target>שלום &amp; ברוכים הבאים</target></trans-unit></body></file></xliff>';
  const observerToken = (await call('/auth/tokens', {token:a.accessToken, method:'POST', body:{name:'sdk-import-observer', scopes:['read']}})).json.token;
  const observer = createClient({url:`http://127.0.0.1:${API_PORT}`, token:observerToken});
  const memoryKey = await ol.keys.create(proj.id, 'sdk.memory.fixture');
  const memorySource = 'Welcome to the SDK memory & studio';
  const memoryTarget = 'ברוכים הבאים לזיכרון SDK';
  await ol.translations.put(proj.id, memoryKey.id, 'en', memorySource);
  const memorySaved = await ol.translations.put(proj.id, memoryKey.id, 'he', memoryTarget);
  const memoryMatches = await observer.tm.suggest(proj.id, 'he', memorySource);
  const memoryTmx = await observer.tm.exportTmx(proj.id, 'he');
  check('read-scoped SDK memory suggestions return the exact saved source and target', memoryMatches.suggestions.some(row =>
    row.sourceText === memorySource && row.targetText === memoryTarget && row.score === 1));
  check('read-scoped SDK TMX export returns the escaped XML body without changing the saved row',
    memoryTmx.includes('<tmx version="1.4">') && memoryTmx.includes('Welcome to the SDK memory &amp; studio') &&
    memoryTmx.includes(memoryTarget) && (await ol.keys.list(proj.id, {search:'sdk.memory.fixture'}))[0]?.translations
      .some(row => row.rowId === memorySaved.rowId && row.version === memorySaved.version));
  const memoryInvalidTarget = await observer.tm.exportTmx(proj.id, 'en').catch(e => e);
  check('SDK TMX export preserves a server error for the base locale', memoryInvalidTarget instanceof OpenLocaleError && memoryInvalidTarget.status === 400);
  const handoffBranch = 'sdk-xliff-handoff';
  const handoffBranchReady = await call(`/projects/${proj.id}/branches`,{token:a.accessToken,method:'POST',body:{name:handoffBranch}});
  const handoffSeed = await ol.io.importEntries(proj.id,'en',{'sdk.source.only':'Draft source & context'},{branch:handoffBranch});
  const sdkHandoff = await observer.io.exportText(proj.id,'he','xliff',{branch:handoffBranch,includeUntranslated:true});
  const sdkDefault = await observer.io.exportText(proj.id,'he','xliff',{branch:handoffBranch});
  const handoffUnit = sdkHandoff.split('<trans-unit id="sdk.source.only">')[1]?.split('</trans-unit>')[0];
  check('SDK real XLIFF handoff returns confirmed source-only text from the requested branch',
    handoffBranchReady.status===201 && handoffSeed.translationsUpserted===1 && !sdkDefault.includes('sdk.source.only') &&
    handoffUnit?.includes('<source>Draft source &amp; context</source>') && !handoffUnit?.includes('<target'));
  {
    const handoff20 = await observer.io.exportText(proj.id,'he','xliff',{branch:handoffBranch,xliffVersion:'2.0',includeUntranslated:true});
    const handoffUnit20 = handoff20.split('<unit id="sdk.source.only">')[1]?.split('</unit>')[0];
    check('SDK selects confirmed XLIFF 2.0 and can combine it with a source-only handoff',
      sdkDefault.includes('version="1.2"') && handoff20.includes('version="2.0" srcLang="en" trgLang="he"') &&
      handoffUnit20?.includes('<source>Draft source &amp; context</source>') && !handoffUnit20?.includes('<target'));
    const handoffPath = `${API}/projects/${proj.id}/export/he/xliff`;
    const origin = 'https://sdk-xliff-fixture.example.invalid';
    const headers = {'X-Api-Key': observerToken, Origin: origin};
    const handoffResponse = await fetch(`${handoffPath}?branch=${handoffBranch}&version=2.0&includeUntranslated=true`, {headers});
    const exposed = (handoffResponse.headers.get('Access-Control-Expose-Headers') ?? '').toLowerCase().split(/\s*,\s*/);
    check('API exposes both XLIFF receipts when both options are requested', handoffResponse.ok &&
      handoffResponse.headers.get('Access-Control-Allow-Origin') === origin &&
      handoffResponse.headers.get('X-OpenLocale-XLIFF-Version') === '2.0' && handoffResponse.headers.get('X-OpenLocale-XLIFF-Include-Untranslated') === 'true' &&
      exposed.includes('x-openlocale-xliff-version') && exposed.includes('x-openlocale-xliff-include-untranslated'),
      JSON.stringify({status: handoffResponse.status, exposed}));
    await handoffResponse.arrayBuffer();
    const defaultResponse = await fetch(handoffPath, {headers});
    const invalidVersion = await fetch(`${handoffPath}?version=1.2`, {headers});
    check('API still defaults to XLIFF 1.2 and does not confirm an omitted or invalid 2.0 selection',
      defaultResponse.ok && !(defaultResponse.headers.has('X-OpenLocale-XLIFF-Version')) &&
      invalidVersion.status === 400 && !(invalidVersion.headers.has('X-OpenLocale-XLIFF-Version')),
      JSON.stringify({defaultStatus: defaultResponse.status, badVersionStatus: invalidVersion.status}));
    await Promise.all([defaultResponse.arrayBuffer(), invalidVersion.arrayBuffer()]);
    const incompatible = await ol.io.importEntries(proj.id,'en',{'key with spaces':'Saved source only'},{branch:handoffBranch});
    const blocked = await observer.io.exportText(proj.id,'he','xliff',{branch:handoffBranch,xliffVersion:'2.0',includeUntranslated:true}).catch(e=>e);
    check('read-only SDK receives a typed XLIFF 2.0 key-name failure without saved key names', incompatible.translationsUpserted===1 &&
      blocked instanceof Xliff20ExportKeyNameError && blocked instanceof OpenLocaleError && blocked.status===422 &&
      blocked.code==='XLIFF_20_EXPORT_KEY_NAME' && blocked.message.includes('Omit xliffVersion') && !blocked.message.includes('key with spaces'));
    const retry = await observer.io.exportText(proj.id,'he','xliff',{branch:handoffBranch,includeUntranslated:true});
    check('explicit SDK XLIFF 1.2 handoff preserves the incompatible key on the same branch',
      retry.includes('version="1.2"') && retry.includes('id="key with spaces"') && retry.includes('Saved source only'));

  }
  const beforeTextRuns = await observer.io.listImportRuns(proj.id);
  const textPreview = await ol.io.importText(proj.id, 'he', 'xliff', textXliff, {branch:'sdk-branch', dryRun:true});
  check('SDK importText previews the text file on the selected branch without writing', textPreview.dryRun === true &&
    textPreview.translationsUpserted === 1 && !(textKey in await ol.translations.get(proj.id, 'he', {branch:'sdk-branch'})));
  check('SDK import history with a read-scoped token confirms a preview creates no run', textPreview.importId === undefined &&
    JSON.stringify(await observer.io.listImportRuns(proj.id)) === JSON.stringify(beforeTextRuns));
  const textWrite = await ol.io.importText(proj.id, 'he', 'xliff', textXliff, {branch:'sdk-branch'});
  check('SDK text preview and write receipts confirm the named branch',textPreview.branch==='sdk-branch'&&textWrite.branch==='sdk-branch');
  check('SDK importText saves decoded text only on the target branch and locale', textWrite.status === 'COMPLETED' &&
    (await ol.translations.get(proj.id, 'he', {branch:'sdk-branch'}))[textKey] === 'שלום & ברוכים הבאים' &&
    !(textKey in await ol.translations.get(proj.id, 'he')) && !(textKey in await ol.translations.get(proj.id, 'en', {branch:'sdk-branch'})));
  const branchArchive = Buffer.from(await observer.io.exportBundle(proj.id, 'json', {branch:'sdk-branch'}));
  const archiveEntries = new Map();
  const archiveEnd = branchArchive.length - 22;
  let localOffset = 0;
  const archiveDirectory = branchArchive.readUInt32LE(archiveEnd + 16);
  while (localOffset < archiveDirectory && branchArchive.readUInt32LE(localOffset) === 0x04034b50) {
    const size = branchArchive.readUInt32LE(localOffset + 18);
    const nameLength = branchArchive.readUInt16LE(localOffset + 26);
    const nameStart = localOffset + 30;
    const dataStart = nameStart + nameLength + branchArchive.readUInt16LE(localOffset + 28);
    const name = branchArchive.toString('utf8', nameStart, nameStart + nameLength);
    archiveEntries.set(name, JSON.parse(branchArchive.toString('utf8', dataStart, dataStart + size)));
    localOffset = dataStart + size;
  }
  check('read-scoped SDK bundle export returns every locale and the requested branch data',
    JSON.stringify([...archiveEntries.keys()].sort()) === '["en.json","he.json"]' &&
    archiveEntries.get('he.json')?.[textKey] === 'שלום & ברוכים הבאים' && !(textKey in archiveEntries.get('en.json')));
  const missingBundleBranch = await observer.io.exportBundle(proj.id, 'json', {branch:'unknown-sdk-bundle-branch'}).catch(e => e);
  check('SDK bundle export preserves a missing branch response as an error',
    missingBundleBranch instanceof OpenLocaleError && missingBundleBranch.status === 404);
  const bundleTarget = (await call('/projects', {token:a.accessToken, method:'POST', body:{name:'SDK ZIP Target', slug:'sdk-zip-target', locales:['en','he']}})).json;
  const bundleBranch = await call(`/projects/${bundleTarget.id}/branches`, {token:a.accessToken, method:'POST', body:{name:'zip-import-target'}});
  const readOnlyBundle = await observer.io.importBundle(bundleTarget.id, 'json', branchArchive, {branch:'zip-import-target'}).catch(e => e);
  check('read-scoped SDK token cannot import ZIP and does not create runs', readOnlyBundle instanceof OpenLocaleError &&
    readOnlyBundle.status === 403 && (await observer.io.listImportRuns(bundleTarget.id)).length === 0);
  const importedBundle = await ol.io.importBundle(bundleTarget.id, 'json', branchArchive, {branch:'zip-import-target'});
  check('SDK ZIP import reports both locales and writes only the requested branch', bundleBranch.status === 201 &&
    importedBundle.branch === 'zip-import-target' && importedBundle.skipped.length === 0 && importedBundle.failedLocales.length === 0 &&
    JSON.stringify(importedBundle.imported.map(run => run.locale).sort()) === '["en","he"]' &&
    (await ol.translations.get(bundleTarget.id, 'he', {branch:'zip-import-target'}))[textKey] === 'שלום & ברוכים הבאים' &&
    !(textKey in await ol.translations.get(bundleTarget.id, 'he')));
  const beforeUnreadableReceipt = await observer.io.listImportRuns(bundleTarget.id);
  let unreadablePosts = 0;
  const unreadableReceiptClient = createClient({url:`http://127.0.0.1:${API_PORT}`,token:tok.token,fetchImpl:async (url, init) => {
    unreadablePosts++;
    const response = await fetch(url, init);
    if (!response.ok) return response;
    await response.arrayBuffer();
    return new Response('{}', {status:response.status});
  }});
  const unreadableReceipt = await unreadableReceiptClient.io.importBundle(bundleTarget.id, 'json', branchArchive, {branch:'zip-import-target'}).catch(error => error);
  const afterUnreadableReceipt = await observer.io.listImportRuns(bundleTarget.id);
  check('SDK rejects a bad ZIP receipt after a real write, without retrying automatically',
    unreadableReceipt instanceof OpenLocaleError && unreadableReceipt.status === 201 && /history before retrying/.test(unreadableReceipt.message) &&
    unreadablePosts === 1 && afterUnreadableReceipt.length === beforeUnreadableReceipt.length + 2);
  const afterTextRuns = await observer.io.listImportRuns(proj.id);
  const matchingRun = afterTextRuns.find(run => run.id === textWrite.importId);
  check('SDK import history links a real import receipt to its persisted status and counters', afterTextRuns.length === beforeTextRuns.length + 1 &&
    matchingRun?.projectId === proj.id && matchingRun?.localeCode === 'he' && matchingRun?.status === textWrite.status &&
    matchingRun?.translationsUpserted === textWrite.translationsUpserted && matchingRun?.actor?.displayName === 'Alice A');
  let textReceiptPosts = 0;
  const truncatedTextReceipt = createClient({url:`http://127.0.0.1:${API_PORT}`,token:tok.token,fetchImpl:async (url, init) => {
    textReceiptPosts++;
    const response = await fetch(url, init);
    if (!response.ok) return response;
    await response.arrayBuffer();
    return new Response('{}', {status:response.status});
  }});
  const unconfirmedText = await truncatedTextReceipt.io.importText(proj.id, 'he', 'xliff', textXliff, {branch:'sdk-branch'}).catch(error => error);
  const recoveredTextRuns = await observer.io.listImportRuns(proj.id);
  check('SDK reports an unreadable text import receipt once while the real run remains in history', unconfirmedText instanceof OpenLocaleError &&
    unconfirmedText.status === 201 && /history before retrying/.test(unconfirmedText.message) && textReceiptPosts === 1 &&
    recoveredTextRuns.length === afterTextRuns.length + 1);
  const unknownRunProject = await observer.io.listImportRuns('00000000-0000-4000-8000-000000000000').catch(e => e);
  check('SDK import history preserves a server rejection instead of returning an empty list',
    unknownRunProject instanceof OpenLocaleError && unknownRunProject.status === 404);
  const sdkSearchRow = (await ol.keys.list(proj.id, {branch:'sdk-branch', search:textKey}))[0];
  const sdkSearchStatus = sdkSearchRow.translations.find(row => row.localeCode === 'he').status;
  const tagResult = await call(`/projects/${proj.id}/keys/${sdkSearchRow.id}/tags`, {token:a.accessToken, method:'PATCH', body:{tags:['sdk-checkpoint']}});
  const sdkMatchFilters = {branch:'sdk-branch', tag:'sdk-checkpoint', locale:'he', status:sdkSearchStatus, valueSearch:'שלום'};
  const sdkMatchRows = await ol.keys.list(proj.id, sdkMatchFilters);
  check('SDK saved-value filters combine branch, locale, tag and status on the real API', tagResult.status === 200 &&
    sdkMatchRows.length === 1 && sdkMatchRows[0].id === sdkSearchRow.id &&
    (await ol.keys.list(proj.id, {...sdkMatchFilters, locale:'en'})).length === 0 &&
    (await ol.keys.list(proj.id, {...sdkMatchFilters, branch:'main'})).length === 0 &&
    (await ol.keys.list(proj.id, {...sdkMatchFilters, tag:'unrelated'})).length === 0 &&
    (await ol.keys.list(proj.id, {...sdkMatchFilters, status:sdkSearchStatus === 'REVIEWED' ? 'UNVERIFIED' : 'REVIEWED'})).length === 0);
  check('SDK exact saved value matches full text but not a substring',
    (await ol.keys.list(proj.id, {...sdkMatchFilters, valueMatch:'exact'})).length === 0 &&
    (await ol.keys.list(proj.id, {...sdkMatchFilters, valueMatch:'exact', valueSearch:'שלום & ברוכים הבאים'}))
      .some(row => row.id === sdkSearchRow.id));
  const csvModeKey = 'sdk.csv.mode';
  await ol.io.importEntries(proj.id, 'he', {[csvModeKey]:'+Sample label'}, {branch:'sdk-branch'});
  const csvSafe = await observer.io.exportText(proj.id, 'he', 'csv', {branch:'sdk-branch'});
  const csvExplicitSafe = await observer.io.exportText(proj.id, 'he', 'csv', {branch:'sdk-branch', mode:'safe'});
  const csvRaw = await observer.io.exportText(proj.id, 'he', 'csv', {branch:'sdk-branch', mode:'raw'});
  const csvMain = await observer.io.exportText(proj.id, 'he', 'csv', {mode:'raw'});
  check('SDK single-locale CSV default stays spreadsheet-safe; raw keeps the literal only on the chosen branch',
    csvSafe === csvExplicitSafe && csvSafe.includes(`${csvModeKey},'+Sample label\r\n`) &&
    csvRaw.includes(`${csvModeKey},+Sample label\r\n`) && !csvMain.includes(csvModeKey));

  const sdkRawCsvBundle = Buffer.from(await observer.io.exportBundle(proj.id,'csv',{branch:'sdk-branch',mode:'raw'}));
  const sdkSafeCsvBundle = Buffer.from(await observer.io.exportBundle(proj.id,'csv',{branch:'sdk-branch'}));
  check('SDK confirmed raw CSV ZIP preserves the original branch text and default ZIP keeps the prefix',
    sdkRawCsvBundle.includes(Buffer.from(`${csvModeKey},+Sample label\r\n`)) &&
    sdkSafeCsvBundle.includes(Buffer.from(`${csvModeKey},'+Sample label\r\n`)));
  await ol.io.importEntries(proj.id,'he',{'sdk.ascii':'café 🌍'},{branch:'sdk-branch'});
  const asciiSdkText = await observer.io.exportText(proj.id,'he','properties',{branch:'sdk-branch',encoding:'ascii'});
  const utfSdkText = await observer.io.exportText(proj.id,'he','properties',{branch:'sdk-branch'});
  check('SDK returns ASCII properties escapes on the selected branch while default is UTF-8',
    /^[\x00-\x7f]+$/.test(asciiSdkText)&&asciiSdkText.includes('sdk.ascii=caf\\u00e9 \\ud83c\\udf0d')&&utfSdkText.includes('sdk.ascii=café 🌍'));
  const sdkZip = Buffer.from(await observer.io.exportBundle(proj.id,'properties',{branch:'sdk-branch',encoding:'ascii'}));
  check('SDK returns the ASCII bundle as ZIP bytes',sdkZip.readUInt32LE(0)===0x04034b50&&sdkZip.includes(Buffer.from('sdk.ascii=caf\\u00e9 \\ud83c\\udf0d')));
  const origin = 'https://sdk-fixture.example.invalid';
  const exposed = await Promise.all([`/export/he/properties`, `/export-bundle/properties`].map(async suffix => {
    const response = await fetch(`${API}/projects/${proj.id}${suffix}?branch=sdk-branch&encoding=ascii`,
      {headers:{'X-Api-Key':observerToken,Origin:origin}});
    await response.arrayBuffer();
    return response.status === 200 && response.headers.get('Access-Control-Allow-Origin') === origin &&
      response.headers.get('Access-Control-Expose-Headers')?.toLowerCase().split(/,\s*/).includes('x-openlocale-properties-encoding');
  }));
  check('SDK properties text and ZIP ASCII receipts are exposed for cross-origin reads',exposed.every(Boolean));
  const csvExposed = await Promise.all(['/export/he/csv','/export-bundle/csv'].map(async suffix => {
    const response = await fetch(`${API}/projects/${proj.id}${suffix}?branch=sdk-branch&mode=raw`,
      {headers:{'X-Api-Key':observerToken,Origin:origin}});
    await response.arrayBuffer();
    return response.status===200 && response.headers.get('Access-Control-Allow-Origin')===origin &&
      response.headers.get('Access-Control-Expose-Headers')?.toLowerCase().split(/,\s*/).includes('x-openlocale-csv-mode');
  }));
  check('SDK raw CSV mode receipts are exposed on both cross-origin response shapes',csvExposed.every(Boolean));
  const injectedLocale = 'he?branch=sdk-branch#';
  for (const [label, run] of [
    ['import write', () => ol.io.importEntries(proj.id, injectedLocale, { 'sdk.scope-probe': 'unexpected' })],
    ['export format', () => ol.io.exportText(proj.id, 'he', 'po?branch=sdk-branch#')],
  ]) {
    const error = await Promise.resolve().then(run).then(() => null).catch(e => e);
    check(`SDK literal ${label} cannot redirect branch scope`, error instanceof OpenLocaleError && [400, 404].includes(error.status));
  }
  const literalTranslation = await ol.translations.get(proj.id, injectedLocale).catch(error => error);
  check('SDK literal unconfigured JSON locale returns 404 rather than reading branch values',
    literalTranslation instanceof OpenLocaleError && literalTranslation.status === 404);
  const literalExport = await ol.io.exportText(proj.id, injectedLocale, 'po').catch(error => error);
  check('SDK literal unconfigured export locale returns 404 rather than reading branch values',
    literalExport instanceof OpenLocaleError && literalExport.status === 404);
  const branchAfterProbe = await ol.translations.get(proj.id, 'he', { branch: 'sdk-branch' });
  check('SDK rejected locale imports leave branch unchanged', branchAfterProbe['sdk.scope-probe'] === undefined && branchAfterProbe['sdk.branchonly'] === 'ענף');

  // OTA pulls with integrity verification: the slice-18 digest exists FOR
  // this consumer - the SDK must verify it and never hand over bad bytes.
  const firstPublication = (await call(`/projects/${proj.id}/ota/publish`, { token: a.accessToken, method: 'POST', body: {} })).json;
  const pull1 = await ol.ota.latest(proj.id, 'he');
  check('ota.latest returns the verified bundle', pull1.notModified === false && pull1.bundle.translations['sdk.greeting'] === 'שלום מה-SDK' && pull1.bundle.version === 1 && /^[0-9a-f]{64}$/.test(pull1.sha256) && !!pull1.etag, String(pull1.sha256).slice(0, 20));
  for (const [label, pull] of [
    ['latest', opts => ol.ota.latest(proj.id, 'he', opts)],
    ['version', opts => ol.ota.version(proj.id, 1, 'he', opts)],
  ]) {
    const pinned = await pull({ publicationId: firstPublication.id });
    check(`SDK ${label} matching publication pin reads exact bundle`, pinned.etag === pull1.etag && pinned.sha256 === pull1.sha256 && pinned.bundle.version === 1);
    const cached = await pull({ publicationId: firstPublication.id, etag: `"other", ${pull1.etag}` });
    check(`SDK ${label} matching publication pin supports conditional304`, cached.notModified === true && cached.etag === pull1.etag && cached.bundle === undefined);
    for (const [pinLabel, publicationId] of [['wrong', 'wrong-pin'], ['empty', '']]) {
      const error = await pull({ publicationId, etag: '*' }).then(() => null).catch(e => e);
      check(`SDK ${label} ${pinLabel} pin rejects before wildcard304`, error instanceof OpenLocaleError && error.status === 404 && error.path.includes('publicationId='));
    }
  }
  for (const [label, pull] of [
    ['latest project path', () => ol.ota.latest(`${proj.id}/ota/latest?locale=he#`, 'he')],
    ['version project path', () => ol.ota.version(`${proj.id}/ota/latest?locale=he#`, 1, 'he')],
  ]) {
    const error = await pull().then(() => null).catch(e => e);
    check(`SDK OTA literal ${label} cannot select existing endpoint`, error instanceof OpenLocaleError && [400, 404].includes(error.status), `status ${error?.status}`);
  }
  let malformedVersionRequests = 0;
  const guardedVersionClient = createClient({url:`http://127.0.0.1:${API_PORT}`,token:tok.token,fetchImpl:async (url, options)=>{
    malformedVersionRequests++;
    return fetch(url, options);
  }});
  for (const [label, version] of [['fragment','1/he#'],['query','1/he?branch=main#']]) {
    const error = await guardedVersionClient.ota.version(proj.id,version,'he').catch(e=>e);
    check(`SDK rejects literal OTA version ${label} without making a request`, error instanceof OpenLocaleError &&
      error.status===0 && /positive 32-bit integer/.test(error.message) && malformedVersionRequests===0);
  }
  const pull304 = await ol.ota.latest(proj.id, 'he', { etag: pull1.etag });
  check('etag revalidation yields notModified and still carries the digest', pull304.notModified === true && pull304.sha256 === pull1.sha256 && pull304.bundle === undefined);
  for (const [label, etag] of [
    ['list', `"unrelated", ${pull1.etag}`],
    ['strong equivalent', pull1.etag.replace(/^W\//, '')],
    ['wildcard', '*'],
  ]) {
    const cached = await ol.ota.latest(proj.id, 'he', { etag });
    check(`SDK304 ${label} returns selected response ETag not request expression`, cached.notModified === true && cached.etag === pull1.etag && cached.sha256 === pull1.sha256 && cached.bundle === undefined);
  }

  const noValidator = createClient({ url: `http://127.0.0.1:${API_PORT}`, token: tok.token,
    fetchImpl: async (u, o) => {
      const response = await fetch(u, o);
      if (response.status !== 304) return response;
      const headers = new Headers(response.headers); headers.delete('etag');
      return new Response(null, { status: 304, headers });
    },
  });
  const missingValidator = await noValidator.ota.latest(proj.id, 'he', { etag: '*' });
  check('SDK304 missing response ETag stays null not wildcard', missingValidator.notModified === true && missingValidator.etag === null && missingValidator.sha256 === pull1.sha256 && missingValidator.bundle === undefined);
  const tampered = createClient({ url: `http://127.0.0.1:${API_PORT}`, token: tok.token, fetchImpl: async (u, opts) => {
    const res = await fetch(u, opts);
    if (!String(u).includes('/ota/')) return res;
    const text = await res.text();
    return new Response(text.replace('שלום', 'XXXX'), { status: res.status, headers: res.headers });
  } });
  const tamperErr = await tampered.ota.latest(proj.id, 'he').then(() => null).catch((e) => e);
  check('tampered bundle bytes are rejected, never returned', tamperErr instanceof OpenLocaleError && /integrity check failed/.test(tamperErr.message), String(tamperErr));
  const stripped = createClient({ url: `http://127.0.0.1:${API_PORT}`, token: tok.token, fetchImpl: async (u, opts) => {
    const res = await fetch(u, opts);
    if (!String(u).includes('/ota/')) return res;
    const h = new Headers(res.headers); h.delete('x-openlocale-bundle-sha256');
    return new Response(await res.text(), { status: res.status, headers: h });
  } });
  const stripErr = await stripped.ota.latest(proj.id, 'he').then(() => null).catch((e) => e);
  check('missing digest header fails closed', stripErr instanceof OpenLocaleError && /missing its integrity digest/.test(stripErr.message), String(stripErr));
  await ol.translations.put(proj.id, key.id, 'he', 'שלום חדש');
  await call(`/projects/${proj.id}/ota/publish`, { token: a.accessToken, method: 'POST', body: {} });
  const pullV2 = await ol.ota.latest(proj.id, 'he');
  const pullV1 = await ol.ota.version(proj.id, 1, 'he');
  check('ota.version(1) immutable after v2, digests differ', pullV1.bundle.version === 1 && pullV1.bundle.translations['sdk.greeting'] === 'שלום מה-SDK' && pullV2.bundle.version === 2 && pullV1.sha256 !== pullV2.sha256, '');

  const staleLatest = await ol.ota.latest(proj.id, 'he', { publicationId: firstPublication.id, etag: '*' }).then(() => null).catch(e => e);
  check('SDK latest old pin rejects after newer publication', staleLatest instanceof OpenLocaleError && staleLatest.status === 404);
  const retained = await ol.ota.version(proj.id, 1, 'he', { publicationId: firstPublication.id });
  check('SDK version old pin retains exact bytes and cache identity after newer publication', retained.bundle.version === 1 && retained.bundle.translations['sdk.greeting'] === 'שלום מה-SDK' && retained.sha256 === pull1.sha256 && retained.etag === pull1.etag);
  const retained304 = await ol.ota.version(proj.id, 1, 'he', { publicationId: firstPublication.id, etag: `"other", ${pull1.etag}` });
  check('SDK retained old pin still revalidates after newer publication', retained304.notModified === true && retained304.etag === pull1.etag && retained304.sha256 === pull1.sha256 && retained304.bundle === undefined);
  let capturedUrl;
  const captured = createClient({ url: `http://127.0.0.1:${API_PORT}`, token: tok.token, fetchImpl: (url, opts) => { capturedUrl = new URL(url); return fetch(url, opts); } });
  const queryLikePin = `${firstPublication.id}&branch=sdk-branch&locale=en#fragment`;
  const encodedError = await captured.ota.latest(proj.id, 'he', { publicationId: queryLikePin, etag: '*' }).then(() => null).catch(e => e);
  check('SDK query-like pin stays one value without changing locale branch or fragment', encodedError instanceof OpenLocaleError && encodedError.status === 404 && capturedUrl.searchParams.get('publicationId') === queryLikePin && capturedUrl.searchParams.getAll('publicationId').length === 1 && capturedUrl.searchParams.get('locale') === 'he' && !capturedUrl.searchParams.has('branch') && capturedUrl.hash === '');
  const unchangedLatest = await ol.ota.latest(proj.id, 'he');
  check('SDK failed pinned reads leave latest unchanged', unchangedLatest.etag === pullV2.etag && unchangedLatest.sha256 === pullV2.sha256 && unchangedLatest.bundle.translations['sdk.greeting'] === 'שלום חדש');

  // Recreated branch can reuse version1 but must not reuse publication pin.
  const branch = (await call(`/projects/${proj.id}/branches`, { token: a.accessToken })).json.find(b => b.name === 'sdk-branch');
  const branchPublication = (await call(`/projects/${proj.id}/ota/publish`, { token: a.accessToken, method: 'POST', body: { branch: 'sdk-branch' } })).json;
  const branchPinned = await ol.ota.version(proj.id, 1, 'he', { branch: 'sdk-branch', publicationId: branchPublication.id });
  check('SDK pin combines with branch and reads isolated values', branchPinned.bundle.translations['sdk.branchonly'] === 'ענף' && branchPinned.bundle.translations['sdk.greeting'] === undefined);
  for (const [label, locale] of [['branch query', 'he?branch=sdk-branch'], ['fragment', 'he#ignored'], ['path slash', 'he/extra'], ['encoded query', 'he%3Fbranch%3Dsdk-branch']]) {
    const response = await ol.ota.version(proj.id, 1, locale).then(value => value).catch(error => error);
    check(`SDK version literal locale ${label} cannot select another scope`, response instanceof OpenLocaleError && response.status === 404);
  }

  await call(`/projects/${proj.id}/branches/${branch.id}`, { token: a.accessToken, method: 'DELETE' });
  await call(`/projects/${proj.id}/branches`, { token: a.accessToken, method: 'POST', body: { name: 'sdk-branch' } });
  await ol.io.importEntries(proj.id, 'he', { 'replacement': 'new branch' }, { branch: 'sdk-branch' });
  const replacementPublication = (await call(`/projects/${proj.id}/ota/publish`, { token: a.accessToken, method: 'POST', body: { branch: 'sdk-branch' } })).json;
  for (const [label, pull] of [
    ['latest', opts => ol.ota.latest(proj.id, 'he', opts)],
    ['version', opts => ol.ota.version(proj.id, 1, 'he', opts)],
  ]) {
    const stale = await pull({ branch: 'sdk-branch', publicationId: branchPublication.id, etag: '*' }).then(() => null).catch(e => e);
    check(`SDK ${label} old pin rejects recreated branch version1`, stale instanceof OpenLocaleError && stale.status === 404);
    const replacement = await pull({ branch: 'sdk-branch', publicationId: replacementPublication.id });
    check(`SDK ${label} replacement pin reads new branch only`, replacement.bundle.version === 1 && replacement.bundle.translations.replacement === 'new branch' && replacement.bundle.translations['sdk.branchonly'] === undefined);
  }

  // SDK plural create and save through real HTTP, with branch isolation.
  const plural = await ol.keys.create(proj.id, 'sdk.plural-items', { branch: 'sdk-branch', isPlural: true });
  const pluralBranchRows = await ol.keys.list(proj.id, { branch: 'sdk-branch', search: 'sdk.plural-items' });
  check('SDK creates a plural key in the requested branch only', plural.isPlural === true &&
    pluralBranchRows.some(k => k.id === plural.id) && (await ol.keys.list(proj.id, { search: 'sdk.plural-items' })).length === 0);
  const missingCreate = await ol.keys.create(proj.id, 'sdk.wrong-branch', { branch: 'missing-branch', isPlural: true }).catch(e => e);
  check('SDK missing branch rejects key creation instead of writing main', missingCreate instanceof OpenLocaleError && missingCreate.status === 404 &&
    (await ol.keys.list(proj.id, { search: 'sdk.wrong-branch' })).length === 0);
  const savedPlural = await ol.translations.put(proj.id, plural.id, 'en', 'many items', {
    pluralForms: { one: 'one item', other: 'many items' },
  });
  check('SDK saves both locale forms with the base value', savedPlural.pluralForms?.one === 'one item' && savedPlural.pluralForms?.other === 'many items');
  check('SDK formats the stored plural map returned by the API',
    formatPluralMessage(savedPlural.pluralForms, savedPlural.localeCode, 1) === 'one item' &&
    formatPluralMessage(savedPlural.pluralForms, savedPlural.localeCode, 3) === 'many items');
  const missingOther = await ol.translations.put(proj.id, plural.id, 'en', 'must not save', {
    pluralForms: { one: 'must not save' },
  }).catch(e => e);
  check('SDK surfaces required-other validation without changing stored forms', missingOther instanceof OpenLocaleError && missingOther.status === 400 &&
    (await ol.io.exportText(proj.id, 'en', 'arb', { branch: 'sdk-branch' })).includes('one {one item} other {many items}'));
  const omittedForms = await ol.translations.put(proj.id, plural.id, 'en', 'updated base text');
  const storedPlural = (await ol.keys.list(proj.id, { branch: 'sdk-branch', search: 'sdk.plural-items' }))[0]?.translations?.find(t => t.localeCode === 'en');
  check('SDK omission retains stored plural forms after base value change', omittedForms.value === 'updated base text' &&
    storedPlural?.value === 'updated base text' && storedPlural.pluralForms?.one === 'one item' && storedPlural.pluralForms?.other === 'many items');

  const createOnly = await ol.translations.put(proj.id, plural.id, 'he', 'first', { expectedVersion: 0 });
  check('SDK version zero creates a previously absent translation', createOnly.value === 'first' && createOnly.version === 1 && !!createOnly.rowId);
  const createDuplicate = await ol.translations.put(proj.id, plural.id, 'he', 'wrong', { expectedVersion: 0 }).catch(e => e);
  check('SDK version zero rejects an existing row', createDuplicate instanceof OpenLocaleError && createDuplicate.status === 409);
  const currentGuard = { expectedVersion: createOnly.version, expectedRowId: createOnly.rowId };
  const updatedGuarded = await ol.translations.put(proj.id, plural.id, 'he', 'second', currentGuard);
  check('SDK matching version and row identity update once', updatedGuarded.version === 2 && updatedGuarded.rowId === createOnly.rowId && updatedGuarded.value === 'second');
  const staleGuard = await ol.translations.put(proj.id, plural.id, 'he', 'wrong stale', currentGuard).catch(e => e);
  check('SDK stale version surfaces HTTP 409', staleGuard instanceof OpenLocaleError && staleGuard.status === 409);
  const wrongIdentity = await ol.translations.put(proj.id, plural.id, 'he', 'wrong identity', {
    expectedVersion: updatedGuarded.version, expectedRowId: savedPlural.rowId,
  }).catch(e => e);
  const finalGuarded = (await ol.keys.list(proj.id, { branch: 'sdk-branch', search: 'sdk.plural-items' }))[0]?.translations?.find(t => t.localeCode === 'he');
  check('SDK mismatched identity at the same version rejects and preserves the row', wrongIdentity instanceof OpenLocaleError && wrongIdentity.status === 409 &&
    finalGuarded?.rowId === createOnly.rowId && finalGuarded.version === 2 && finalGuarded.value === 'second');

  // Ground the SDK declarations in the actual JSON from list/create/put.
  const typedKey = (await ol.keys.list(proj.id, { branch: 'sdk-branch', search: 'sdk.plural-items' }))[0];
  const typedRows = [updatedGuarded, ...typedKey.translations];
  check('SDK declared translation fields match read and save JSON', typedRows.length === 3 && typedRows.every(row =>
    row.keyId === plural.id && row.projectId === proj.id && typeof row.rowId === 'string' && Number.isInteger(row.version) &&
    typeof row.localeCode === 'string' && typeof row.value === 'string' && typeof row.status === 'string' &&
    typeof row.updatedAt === 'string' && row.mtScore === null && row.mtProvider === null) &&
    typedRows.find(row => row.localeCode === 'en')?.pluralForms?.other === 'many items' && updatedGuarded.pluralForms === null);
  check('SDK declared list-only counts and key metadata match create and list JSON', !Object.hasOwn(plural, '_count') &&
    Array.isArray(plural.translations) && typedKey._count.comments === 0 && typedKey._count.screenshots === 0 &&
    [plural, typedKey].every(row => row.id === plural.id && row.projectId === proj.id && typeof row.branchId === 'string' &&
      typeof row.description === 'string' && typeof row.createdAt === 'string' && typeof row.updatedAt === 'string' &&
      Number.isInteger(row.revision) && row.maxLength === null && Array.isArray(row.tags)));

  const reviewGuard = { expectedVersion: finalGuarded.version, expectedRowId: finalGuarded.rowId };
  const reviewed = await ol.translations.setStatus(proj.id, plural.id, 'he', 'REVIEWED', reviewGuard);
  check('SDK review changes status and version but keeps text and identity', reviewed.status === 'REVIEWED' &&
    reviewed.value === finalGuarded.value && reviewed.version === finalGuarded.version + 1 && reviewed.rowId === finalGuarded.rowId);
  const staleReview = await ol.translations.setStatus(proj.id, plural.id, 'he', 'UNVERIFIED', reviewGuard).catch(e => e);
  const wrongRowReview = await ol.translations.setStatus(proj.id, plural.id, 'he', 'UNVERIFIED', {
    expectedVersion: reviewed.version, expectedRowId: savedPlural.rowId,
  }).catch(e => e);
  const reviewRow = (await ol.keys.list(proj.id, { branch: 'sdk-branch', search: 'sdk.plural-items' }))[0]?.translations.find(t => t.localeCode === 'he');
  check('SDK stale version and wrong row reviews return 409 without changing the stored review',
    staleReview instanceof OpenLocaleError && staleReview.status === 409 && wrongRowReview instanceof OpenLocaleError && wrongRowReview.status === 409 &&
    reviewRow?.status === 'REVIEWED' && reviewRow.version === reviewed.version && reviewRow.value === reviewed.value);
  const staleAfterReview = await ol.translations.put(proj.id, plural.id, 'he', 'wrong after review', reviewGuard).catch(e => e);
  check('SDK status change also invalidates a previously loaded text save', staleAfterReview instanceof OpenLocaleError && staleAfterReview.status === 409);

  const reviewHistory = await ol.translations.history(proj.id, plural.id, 'he');
  const englishHistory = await ol.translations.history(proj.id, plural.id, 'en');
  check('SDK history shows the persisted review and previous text for the selected locale',
    reviewHistory.length === 3 && reviewHistory.every(entry => entry.keyId === plural.id && entry.localeCode === 'he' &&
      typeof entry.createdAt === 'string' && entry.changedBy?.displayName === 'Alice A') &&
    reviewHistory[0].value === 'second' && reviewHistory[0].previousValue === 'second' && reviewHistory[0].status === 'REVIEWED' &&
    reviewHistory.some(entry => entry.value === 'second' && entry.previousValue === 'first') &&
    englishHistory.length > 0 && englishHistory.every(entry => entry.localeCode === 'en' && entry.keyId === plural.id));
  const missingHistory = await ol.translations.history(proj.id, '00000000-0000-4000-8000-000000000000', 'he').catch(e => e);
  check('SDK history for an absent key returns 404', missingHistory instanceof OpenLocaleError && missingHistory.status === 404);

  // Errors carry status and path, not just a message.
  const err = await ol.projects.get('00000000-0000-0000-0000-000000000000').then(() => null).catch((e) => e);
  check('errors are OpenLocaleError with status and path', err instanceof OpenLocaleError && err.status === 404 && err.path.includes('/projects/'), String(err));

  const badAuth = createClient({ url: `http://127.0.0.1:${API_PORT}`, token: 'wrong-token' });
  const authErr = await badAuth.projects.list().then(() => null).catch((e) => e);
  check('bad token surfaces 401', authErr instanceof OpenLocaleError && authErr.status === 401, String(authErr));
  await call(`/auth/tokens/${tok.id}`, { token: a.accessToken, method: 'DELETE' });
  for (const [endpoint, pull] of [
    ['latest', opts => ol.ota.latest(proj.id, 'he', opts)],
    ['version', opts => ol.ota.version(proj.id, 1, 'he', opts)],
  ]) {
    for (const [label, etag] of [['exact', pull1.etag], ['list', `"other", ${pull1.etag}`], ['wildcard', '*']]) {
      const denied = await pull({ etag }).then(() => null).catch(e => e);
      check(`SDK revoked token ${endpoint} ${label} rejects instead of cached success`, denied instanceof OpenLocaleError && denied.status === 401 && denied.path.includes('/ota/'));
    }
  }
  completed = true;
} catch (err) {
  console.log('FAIL suite aborted', err);
  fail++;
} finally {
  try { api?.kill('SIGKILL'); } catch { }
  try { await pg.stop(); } catch { }
  rmSync(dataDir, { recursive: true, force: true });
}
console.log(`DONE pass=${pass} fail=${fail}`);
process.exit(!completed || fail ? 1 : 0);
