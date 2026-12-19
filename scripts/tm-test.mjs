// Translation memory: real PostgreSQL + real HTTP API. Run: node scripts/tm-test.mjs
import { execFileSync, spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PG_PORT = 55442, API_PORT = 3009;
const databasePort = process.env.TM_TEST_PG_PORT ? Number(process.env.TM_TEST_PG_PORT) : PG_PORT;
if (!Number.isInteger(databasePort) || databasePort < 1024 || databasePort > 65535) throw new Error('Invalid TM test database port');
const API = `http://127.0.0.1:${API_PORT}/api`;
const root = process.cwd();
let failures = 0;
// Fail-closed exit: a silent exit before the success path (for example a
// startup await that never settles with an empty event loop) leaves this at 1.
process.exitCode = 1;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : (failures++, 'FAIL')} ${n} ${x}`); };
async function call(path, { token, apiKey, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (apiKey) headers['X-Api-Key'] = apiKey;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-tm-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: databasePort, persistent: false });
let api;
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_tm');
  const url = `postgresql://postgres:postgres@localhost:${databasePort}/openlocale_tm`;
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'tm-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`${API}/projects`).then((r) => r.status === 401).catch(() => false);
  }
  if (!up) throw new Error('API did not start');

  const a = (await call('/auth/signup', { method: 'POST', body: { email: 'a@tm.io', password: 'password-a', displayName: 'Alice A' } })).json;
  const b = (await call('/auth/signup', { method: 'POST', body: { email: 'b@tm.io', password: 'password-b', displayName: 'Bob B' } })).json;
  const at = a.accessToken, bt = b.accessToken;
  const proj = (await call('/projects', { token: at, method: 'POST', body: { name: 'TM', slug: 'tm', locales: ['en', 'he', 'de'] } })).json;
  const k1 = (await call(`/projects/${proj.id}/keys`, { token: at, method: 'POST', body: { name: 'home.welcome' } })).json;
  const k2 = (await call(`/projects/${proj.id}/keys`, { token: at, method: 'POST', body: { name: 'home.farewell' } })).json;
  const put = (keyId, locale, value) => call(`/projects/${proj.id}/keys/${keyId}/translations`, { token: at, method: 'PUT', body: { locale, value } });
  const suggest = (locale, source, token = at) => call(`/projects/${proj.id}/tm/suggest?locale=${locale}&source=${encodeURIComponent(source)}`, { token });

  await put(k1.id, 'en', 'Welcome to the shop');
  const baseOnly = await suggest('he', 'Welcome to the shop');
  check('saving base locale alone remembers nothing', baseOnly.json.suggestions.length === 0);

  const tmSpec = await call('/openapi.json');
  const suggestionDoc = tmSpec.json?.paths?.['/api/projects/{projectId}/tm/suggest']?.get;
  const suggestionSchema = suggestionDoc?.responses?.['200']?.content?.['application/json']?.schema?.properties?.suggestions;
  check('live OpenAPI distinguishes exact and fuzzy TM lookup, scoped query and bounded response', tmSpec.status===200 &&
    suggestionDoc?.parameters?.some(p=>p.name==='locale'&&p.in==='query'&&p.required) &&
    suggestionDoc?.parameters?.some(p=>p.name==='source'&&p.in==='query'&&!p.required) &&
    suggestionSchema?.maxItems===5 && suggestionSchema?.items?.properties?.score?.maximum===1 &&
    suggestionSchema?.items?.properties?.sourceText?.type==='string' && /exact/i.test(suggestionDoc?.description));

  const suggestPath = `/projects/${proj.id}/tm/suggest`;
  for (const query of ['locale=he&locale=he&source=Welcome', 'locale=he&locale=de&source=Welcome', 'locale=he&source=Welcome&source=Welcome', 'locale=he&source=Welcome&source=Other']) {
    const res = await call(`${suggestPath}?${query}`, { token: at });
    check(`repeated TM filter400 ${query}`, res.status === 400, `got ${res.status}`);
    check(`repeated TM filter auth401 ${query}`, (await call(`${suggestPath}?${query}`)).status === 401);
    check(`repeated TM filter nonmember404 ${query}`, (await call(`${suggestPath}?${query}`, { token: bt })).status === 404);
  }
  for (const suffix of ['?locale=he', '?locale=he&source=', '?locale=he&source=%20%20']) {
    const res = await call(`${suggestPath}${suffix}`, { token: at });
    check(`empty TM source compatible ${suffix}`, res.status === 200 && res.json?.suggestions.length === 0);
  }
  check('missing TM locale remains400', (await call(`${suggestPath}?source=Welcome`, { token: at })).status === 400);

  await put(k1.id, 'he', 'ברוכים הבאים לחנות');
  const exact = await suggest('he', 'Welcome to the shop');
  check('exact match returns target at score 1', exact.json.suggestions[0]?.score === 1 && exact.json.suggestions[0]?.targetText === 'ברוכים הבאים לחנות', JSON.stringify(exact.json.suggestions[0]));

  await put(k1.id, 'he', 'ברוכים הבאים לחנות!');
  const updated = await suggest('he', 'Welcome to the shop');
  check('target update refreshes memory', updated.json.suggestions[0]?.targetText === 'ברוכים הבאים לחנות!');

  await put(k2.id, 'en', 'Welcome back');
  await put(k2.id, 'he', 'ברוכים השבים');
  const fuzzy = await suggest('he', 'Welcome back!');
  check('fuzzy match finds similar source', fuzzy.json.suggestions.some((s) => s.targetText === 'ברוכים השבים' && s.score >= 0.5 && s.score < 1), JSON.stringify(fuzzy.json.suggestions));

  const otherLocale = await suggest('de', 'Welcome to the shop');
  check('locales stay separate', otherLocale.json.suggestions.length === 0);

  await put(k1.id, 'he', '');
  const afterEmpty = await suggest('he', 'Welcome to the shop');
  check('empty target never overwrites memory', afterEmpty.json.suggestions[0]?.targetText === 'ברוכים הבאים לחנות!');

  const baseSuggest = await call(`/projects/${proj.id}/tm/suggest?locale=en&source=x`, { token: at });
  check('suggesting into the base locale rejected (400)', baseSuggest.status === 400, `got ${baseSuggest.status}`);

  const imp = await call(`/projects/${proj.id}/import/de`, { token: at, method: 'POST', body: { locale: 'de', entries: { 'home.welcome': 'Willkommen im Shop' } } });
  check('import accepted', imp.status === 201, `got ${imp.status}`);
  const fromImport = await suggest('de', 'Welcome to the shop');
  check('imported translations feed memory', fromImport.json.suggestions[0]?.targetText === 'Willkommen im Shop', JSON.stringify(fromImport.json.suggestions));

  const proj2 = (await call('/projects', { token: at, method: 'POST', body: { name: 'TM2', slug: 'tm2', locales: ['en', 'he'] } })).json;
  const isolated = await call(`/projects/${proj2.id}/tm/suggest?locale=he&source=${encodeURIComponent('Welcome to the shop')}`, { token: at });
  check('memory is project-scoped (tenant isolation)', isolated.json.suggestions.length === 0);

  const cross = await call(`/projects/${proj.id}/tm/suggest?locale=he&source=x`, { token: bt });
  check('cross-team suggest denied (404)', cross.status === 404, `got ${cross.status}`);

  const ro = (await call('/auth/tokens', { token: at, method: 'POST', body: { name: 'ro', scopes: ['read'] } })).json;
  const roSug = await call(`/projects/${proj.id}/tm/suggest?locale=he&source=Welcome`, { apiKey: ro.token });
  check('read-only token may suggest (200)', roSug.status === 200, `got ${roSug.status}`);

  // --- TMX export ---
  const k3 = (await call(`/projects/${proj.id}/keys`, { token: at, method: 'POST', body: { name: 'special.chars' } })).json;
  await put(k3.id, 'en', 'A & B <C>');
  await put(k3.id, 'he', 'say "hi" & <b>');
  const mixedLines = (await call(`/projects/${proj.id}/keys`, {token:at,method:'POST',body:{name:'tmx.line.endings'}})).json;
  const sourceMixed = 'First\r\nSecond\rThird &#13;';
  const targetMixed = 'Target\rNext\nLast\r\n';
  await put(mixedLines.id,'en',sourceMixed);
  await put(mixedLines.id,'he',targetMixed);
  const tmxRes = await fetch(`${API}/projects/${proj.id}/tm/he/tmx`, { headers: { Authorization: `Bearer ${at}` } });
  const tmx = await tmxRes.text();
  check('TMX export: 1.4 header, srclang and a known he pair', tmxRes.status === 200 && tmx.includes('<tmx version="1.4">') && tmx.includes('srclang="en"') && tmx.includes('<tuv xml:lang="en"><seg>Welcome to the shop</seg></tuv>') && tmx.includes('<tuv xml:lang="he"><seg>ברוכים הבאים לחנות!</seg></tuv>'), tmx.split('\n').find((l) => l.includes('ברוכים')) ?? '');
  check('TMX export escapes markup and quotes in segments', tmx.includes('<seg>A &amp; B &lt;C&gt;</seg>') && tmx.includes('<seg>say "hi" &amp; &lt;b&gt;</seg>'), tmx.split('\n').find((l) => l.includes('amp')) ?? '');
  const storedMixed = await suggest('he', sourceMixed);
  check('TMX escapes carriage returns in the stored pair without changing actual memory text',
    tmxRes.status === 200 && !tmx.includes('\r') && tmx.includes('<seg>First&#13;\nSecond&#13;Third &amp;#13;</seg>') &&
    tmx.includes('<seg>Target&#13;Next\nLast&#13;\n</seg>') &&
    storedMixed.json.suggestions[0]?.sourceText === sourceMixed && storedMixed.json.suggestions[0]?.targetText === targetMixed);
  const tmxDe = await (await fetch(`${API}/projects/${proj.id}/tm/de/tmx`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('TMX export is per-locale (de pair only)', tmxDe.includes('Willkommen im Shop') && !tmxDe.includes('ברוכים הבאים'), '');
  const tmxBase = await call(`/projects/${proj.id}/tm/en/tmx`, { token: at });
  check('TMX export into the base locale rejected (400)', tmxBase.status === 400, `got ${tmxBase.status}`);
  const tmxCross = await call(`/projects/${proj.id}/tm/he/tmx`, { token: bt });
  check('cross-team TMX export denied (404)', tmxCross.status === 404, `got ${tmxCross.status}`);
  const k4 = (await call(`/projects/${proj.id}/keys`, { token: at, method: 'POST', body: { name: 'untranslated.key' } })).json;
  await put(k4.id, 'en', 'No target yet');
  const tmxAfterK4 = await (await fetch(`${API}/projects/${proj.id}/tm/he/tmx`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('TMX export excludes keys with no target-locale memory', !tmxAfterK4.includes('No target yet'), '');
  for (const [name, source, value] of [['unicode.canonical','Café','canonical memory'],
    ['unicode.single','É','one-character memory'], ['unicode.compatibility','ﬁ','ligature only'],
    ['unicode.supplementary','😀a😀b','supplementary memory']]) {
    const k = (await call(`/projects/${proj.id}/keys`,{token:at,method:'POST',body:{name}})).json;
    await put(k.id,'en',source);
    await put(k.id,'he',value);
  }
  const sameSpelling = await suggest('he','CAFE\u0301');
  check('TM fuzzy search recognizes canonical Unicode without rewriting the saved source', sameSpelling.status===200 &&
    sameSpelling.json.suggestions.some(row=>row.sourceText==='Café'&&row.targetText==='canonical memory'&&row.score===1));
  const oneChar = await suggest('he','é');
  check('TM fuzzy search recognizes one-letter case variants', oneChar.status===200 &&
    oneChar.json.suggestions.some(row=>row.sourceText==='É'&&row.targetText==='one-character memory'&&row.score===1));
  const compatibility = await suggest('he','fi');
  check('TM fuzzy search does not fold compatibility ligatures', compatibility.status===200 &&
    !compatibility.json.suggestions.some(row=>row.targetText==='ligature only'));
  const supplementary = await suggest('he','😀a😀c');
  check('TM fuzzy bigrams count a supplementary character as one scalar', supplementary.status===200 &&
    supplementary.json.suggestions.some(row=>row.targetText==='supplementary memory'&&Math.abs(row.score-2/3)<1e-9));
  const olderSource = 'Older exact storefront heading';
  const older = (await call(`/projects/${proj.id}/keys`, {token:at,method:'POST',body:{name:'older.exact'}})).json;
  await put(older.id,'en',olderSource);
  await put(older.id,'he','Older saved target');
  const db = new PrismaClient({datasources:{db:{url}}});
  try {
    // Seed rows directly to make the recency boundary deterministic without
    // issuing 500 unrelated writes through the product API.
    const recentAt = new Date('2099-01-01T00:00:00.000Z');
    await db.tmEntry.createMany({data:Array.from({length:500},(_,i)=>({
      projectId:proj.id, sourceLocaleCode:'en', localeCode:'he', updatedAt:recentAt,
      sourceText:i===0?olderSource.toUpperCase():`Recent unrelated text ${i}`, targetText:`Recent ${i}`,
    }))});
    await db.tmEntry.create({data:{projectId:proj.id,sourceLocaleCode:'de',localeCode:'he',
      updatedAt:recentAt,sourceText:olderSource,targetText:'Different source locale'}});
  } finally { await db.$disconnect(); }
  const beyondWindow = await suggest('he',olderSource);
  check('TM finds an exact source beyond the fuzzy window and excludes a wrong source locale', beyondWindow.status===200 &&
    beyondWindow.json.suggestions[0]?.sourceText===olderSource && beyondWindow.json.suggestions[0]?.targetText==='Older saved target' &&
    beyondWindow.json.suggestions[0]?.score===1 && beyondWindow.json.suggestions.filter(row=>row.sourceText===olderSource).length===1 &&
    beyondWindow.json.suggestions.some(row=>row.sourceText===olderSource.toUpperCase()) && beyondWindow.json.suggestions.length<=5);
} catch (err) {
  // embedded-postgres can reject with `undefined` when the postmaster dies at
  // startup; through an async finally that exception exits 0 SILENTLY. Catch
  // and exit deterministically instead.
  console.error('SUITE INCOMPLETE:', err);
  process.exit(1);
} finally {
  api?.kill('SIGTERM');
  await pg.stop().catch(() => {});
  rmSync(dataDir, { recursive: true, force: true });
}
if (failures > 0) { console.log(`${failures} FAILURES`); process.exit(1); }
console.log('All TM checks passed');
process.exitCode = 0;
