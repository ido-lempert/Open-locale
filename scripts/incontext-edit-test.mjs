// In-context EDIT slice: server-authoritative writes with optimistic
// concurrency, user-initiated saves only (no host-message writes), live
// origin revalidation on the open frame, and real UI pixels for
// editor/save/conflict states. Real PG + HTTP + Chrome.
// Run: SHOT_DIR=/tmp/pptr node scripts/incontext-edit-test.mjs (requires: nx build api)
import { execFileSync, spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync, rmSync, mkdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';

const PG_PORT = 55468, API_PORT = 3000, HOST_PORT = 4901;
const API = `http://127.0.0.1:${API_PORT}/api`;
const EMBED = `http://127.0.0.1:${API_PORT}`;
const HOST1 = `http://127.0.0.1:${HOST_PORT}`;
const SHOTS = process.env.SHOT_DIR ?? '/tmp/pptr';
mkdirSync(SHOTS, { recursive: true });
const root = process.cwd();
let failures = 0;
// Fail-closed exit: a silent exit before the success path (for example a
// startup await that never settles with an empty event loop) leaves this at 1.
process.exitCode = 1;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : (failures++, 'FAIL')} ${n} ${x}`); };
async function call(path, { jwt, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (jwt) headers.Authorization = `Bearer ${jwt}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const waitFor = async (url, tries = 90) => {
  for (let i = 0; i < tries; i++) { await new Promise((r) => setTimeout(r, 500)); if (await fetch(url).then((r) => r.status > 0).catch(() => false)) return true; }
  return false;
};

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-ie-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
let api, browser, host1, host2;
const hostPage = (pid, frameQuery = '') => `<!doctype html><html><head><meta name="referrer" content="no-referrer"></head><body><h1>host</h1>
<iframe id="ol" src="${EMBED}/embed/projects/${pid}${frameQuery}" width="560" height="640"></iframe>
<script>
window.__received = [];
window.addEventListener('message', (e) => { window.__received.push({ origin: e.origin, data: e.data }); });
window.__send = (msg) => document.getElementById('ol').contentWindow.postMessage(msg, '${EMBED}');
</script></body></html>`;

try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_ie');
  const url = `postgresql://postgres:postgres@localhost:${PG_PORT}/openlocale_ie`;
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'ie-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  if (!(await waitFor(`${API}/projects`))) throw new Error('API did not start');

  const email = `ie${Date.now()}@t.dev`, password = 'pass1234';
  const owner = (await call('/auth/signup', { method: 'POST', body: { email, password, displayName: 'ie' } })).json;
  const jwt = owner.accessToken;
  const pid = (await call('/projects', { jwt, method: 'POST', body: { name: 'Ie', slug: `ie-${Date.now()}`, baseLocale: 'en', locales: ['en', 'he'] } })).json.id;
  const k1 = (await call(`/projects/${pid}/keys`, { jwt, method: 'POST', body: { name: 'hero.title' } })).json;
  const k2 = (await call(`/projects/${pid}/keys`, { jwt, method: 'POST', body: { name: 'hero.subtitle' } })).json;
  await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });

  // ---- Part A: optimistic concurrency at the write boundary ----
  const w1 = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'Hello', expectedVersion: 0 } });
  check('create with expectedVersion 0 commits at version 1', w1.status === 200 && w1.json.version === 1, JSON.stringify({ s: w1.status, v: w1.json && w1.json.version }));
  const w2 = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'Hello v2', expectedVersion: 1 } });
  check('matching expectedVersion commits and increments', w2.status === 200 && w2.json.version === 2);
  const w3 = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'stale write', expectedVersion: 1 } });
  check('stale expectedVersion is 409 with current value', w3.status === 409 && w3.json.currentValue === 'Hello v2' && w3.json.currentVersion === 2, JSON.stringify(w3.json));
  const after = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((k) => k.id === k1.id);
  check('409 leaves the stored value untouched', after.translations.find((t) => t.localeCode === 'en').value === 'Hello v2');
  const w4 = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'no-version write', expectedVersion: undefined } });
  check('write without expectedVersion still works (compat path)', [200, 201].includes(w4.status) && w4.json.version === 3);
  const dup = await call(`/projects/${pid}/keys/${k2.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'first' } });
  const dupRace = await call(`/projects/${pid}/keys/${k2.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'second', expectedVersion: 0 } });
  check('expectedVersion 0 against an existing row is 409 (create-race safe)', dupRace.status === 409, `got ${dupRace.status} (setup ${dup.status})`);

  // Server-authoritative membership/locale per write.
  const restricted = (await call('/auth/signup', { method: 'POST', body: { email: `ier${Date.now()}@t.dev`, password: 'pass1234', displayName: 'r' } })).json;
  await call(`/projects/${pid}/members`, { jwt, method: 'POST', body: { email: restricted.user.email, role: 'MEMBER', allowedLocales: ['he'] } });
  const deny = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt: restricted.accessToken, method: 'PUT', body: { locale: 'en', value: 'x', expectedVersion: 3 } });
  check('locale-restricted member cannot write en (403)', deny.status === 403, `got ${deny.status}`);
  const allow = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt: restricted.accessToken, method: 'PUT', body: { locale: 'he', value: 'שלום', expectedVersion: 0 } });
  check('locale-restricted member can write he', allow.status === 200 && allow.json.version === 1);
  const hist = (await call(`/projects/${pid}/keys/${k1.id}/translations/en/history`, { jwt })).json;
  check('every committed write has a history row with actor attribution', hist.length === 3 && hist.every((h) => h.changedBy), JSON.stringify(hist.length));

  // ---- Part A2: version advances on EVERY mutating path ----
  const vOf = async (keyId, locale) => {
    const k = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((x) => x.id === keyId);
    const t = k && k.translations.find((t) => t.localeCode === locale);
    return t ? { version: t.version, value: t.value, status: t.status } : null;
  };
  let v = (await vOf(k1.id, 'en')).version;
  await call(`/projects/${pid}/import/en`, { jwt, method: 'POST', body: { entries: { 'hero.title': 'Imported value' } } });
  let nv = await vOf(k1.id, 'en');
  check('import write bumps the version token', nv.version === v + 1 && nv.value === 'Imported value', `${v} -> ${nv.version}`);
  v = nv.version;
  await call(`/projects/${pid}/keys/${k1.id}/translations/en/status`, { jwt, method: 'PATCH', body: { status: 'TRANSLATED' } });
  nv = await vOf(k1.id, 'en');
  check('setStatus bumps the version token', nv.version === v + 1 && nv.status === 'TRANSLATED', `${v} -> ${nv.version}`);
  v = nv.version;
  await call(`/projects/${pid}/review/bulk-status`, { jwt, method: 'POST', body: { locale: 'en', status: 'REVIEWED', from: 'TRANSLATED' } });
  nv = await vOf(k1.id, 'en');
  check('bulk status bump: version advances AND status is REVIEWED', nv.version === v + 1 && nv.status === 'REVIEWED', `${v} -> ${nv.version}`);
  v = nv.version;
  // A stale value save must now conflict instead of silently resetting the
  // newer REVIEWED decision - and the conflict leaves the status alone.
  const clob = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'stale text', expectedVersion: v - 1 } });
  nv = await vOf(k1.id, 'en');
  check('stale save after status change 409s and does NOT clobber the status', clob.status === 409 && nv.status === 'REVIEWED' && nv.value === 'Imported value' && nv.version === v);
  // Snapshot restore path.
  const snap = (await call(`/projects/${pid}/snapshots`, { jwt, method: 'POST', body: { label: 'pre-test' } })).json;
  await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'post-snapshot', expectedVersion: v } });
  v = (await vOf(k1.id, 'en')).version;
  await call(`/projects/${pid}/snapshots/${snap.id}/restore`, { jwt, method: 'POST', body: {} });
  nv = await vOf(k1.id, 'en');
  check('snapshot restore bumps the version token while restoring content', nv.version === v + 1 && nv.value === 'Imported value' && nv.status === 'REVIEWED', `${v} -> ${nv.version} ${nv.value}`);
  v = nv.version;
  // Merge path: feat branch overwrites main's hero.title.
  const br = (await call(`/projects/${pid}/branches`, { jwt, method: 'POST', body: { name: 'feat-v' } })).json;
  const fb = (await call(`/projects/${pid}/branches`, { jwt })).json.find((b) => b.name === 'feat-v');
  const fk = (await call(`/projects/${pid}/keys`, { jwt, method: 'POST', body: { name: 'hero.title', branch: 'feat-v' } })).json;
  await call(`/projects/${pid}/keys/${fk.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'Merged value' } });
  await call(`/projects/${pid}/branches/${fb.id}/merge`, { jwt, method: 'POST', body: { into: 'main' } });
  nv = await vOf(k1.id, 'en');
  check('merge overwrite bumps the version token', nv.version === v + 1 && nv.value === 'Merged value', `${v} -> ${nv.version} ${nv.value}`);
  v = nv.version;
  // Delete/recreate ABA: the recreated key has a NEW id, so a frame holding
  // the old keyId gets 404; a recreated locale row restarts at version 0/1,
  // so an old expectedVersion conflicts.
  await call(`/projects/${pid}/keys/${k2.id}`, { jwt, method: 'DELETE' });
  const k2b = (await call(`/projects/${pid}/keys`, { jwt, method: 'POST', body: { name: 'hero.subtitle' } })).json;
  const abaOld = await call(`/projects/${pid}/keys/${k2.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'aba', expectedVersion: 1 } });
  check('delete/recreate: writes to the OLD key id are 404 (new identity)', abaOld.status === 404 && k2b.id !== k2.id, `got ${abaOld.status}`);
  const heBefore = await vOf(k1.id, 'he');
  await call(`/projects/${pid}/locales/he`, { jwt, method: 'DELETE' });
  await call(`/projects/${pid}/locales`, { jwt, method: 'POST', body: { code: 'he' } });
  const abaLocale = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'he', value: 'aba', expectedVersion: heBefore ? heBefore.version : 1 } });
  check('locale remove/re-add: old expectedVersion conflicts (row restarted)', abaLocale.status === 409, `got ${abaLocale.status}`);

  // ---- Part A3: immutable row identity vs recreated version collisions ----
  await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'he', value: 'aba one' } });
  const heRow1 = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((k) => k.id === k1.id).translations.find((t) => t.localeCode === 'he');
  const rowId1 = heRow1.rowId;
  check('rows expose an immutable rowId', typeof rowId1 === 'string' && rowId1.length === 36, String(rowId1));
  await call(`/projects/${pid}/locales/he`, { jwt, method: 'DELETE' });
  await call(`/projects/${pid}/locales`, { jwt, method: 'POST', body: { code: 'he' } });
  await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'he', value: 'aba recreated' } });
  const heRow2 = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((k) => k.id === k1.id).translations.find((t) => t.localeCode === 'he');
  check('recreated row climbs back to the SAME version with a NEW rowId', heRow2.version === heRow1.version && heRow2.rowId !== rowId1, JSON.stringify({ v: heRow2.version, sameRowId: heRow2.rowId === rowId1 }));
  const abaStale = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'he', value: 'stale identity write', expectedVersion: heRow2.version, expectedRowId: rowId1 } });
  check('stale rowId 409s even when the version matches (ABA collision closed)', abaStale.status === 409 && abaStale.json.currentRowId === heRow2.rowId, `got ${abaStale.status} ${JSON.stringify(abaStale.json)}`);
  const heStill = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((k) => k.id === k1.id).translations.find((t) => t.localeCode === 'he');
  check('identity conflict left the recreated row untouched', heStill.value === 'aba recreated');
  const abaCompat = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'he', value: 'version-only writer', expectedVersion: heRow2.version } });
  check('save without expectedRowId still commits on version alone (compat)', abaCompat.status === 200 && abaCompat.json.rowId === heRow2.rowId, `got ${abaCompat.status}`);
  const abaMatch = await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'he', value: 'identity-matched write', expectedVersion: abaCompat.json.version, expectedRowId: heRow2.rowId } });
  check('save with matching rowId commits', abaMatch.status === 200, `got ${abaMatch.status}`);

  // ---- Part B: the frame UI in real Chrome ----
  const quotedTranslation = 'Say "hello" & keep <the label>\r\nSecond line';
  const quoteSeed = await call(`/projects/${pid}/import/en`, { jwt, method: 'POST', body: { entries: { 'hero.title': quotedTranslation } } });
  if (quoteSeed.status !== 201) throw new Error('Unable to seed the quoted translation');
  host1 = createServer((req, res) => {
    const u = new URL(req.url, HOST1);
    res.setHeader('Content-Type', 'text/html');
    res.end(hostPage(u.searchParams.get('pid') || pid, u.searchParams.get('fq') || ''));
  });
  await new Promise((r) => host1.listen(HOST_PORT, r));
  const { default: puppeteer } = await import('puppeteer-core');
  browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1100, height: 800 },
  });
  const page = await browser.newPage();
  page.on('console', (m) => console.log('[chrome]', m.text().slice(0, 200)));
  page.on('pageerror', (e) => console.log('[pageerror]', String(e).slice(0, 300)));
  // Seed the frame session on the API origin, then load the host page.
  await page.goto(`${EMBED}/embed/projects/${pid}`, { waitUntil: 'networkidle0' });
  const emailControl = await page.$('::-p-aria([name="Email"][role="textbox"])');
  const passwordLabel = await page.$('label[for="p"]');
  check('frame sign-in has persistent accessible email and password labels', !!emailControl && !!passwordLabel &&
    await page.$eval('#e', input => input.labels[0]?.textContent === 'Email') &&
    await page.$eval('#p', input => input.labels[0]?.textContent === 'Password'));
  await page.setViewport({ width: 390, height: 740 });
  check('frame sign-in labels fit the mobile viewport', await page.evaluate(() =>
    document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('form label, form input')].every(el =>
      el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right <= innerWidth)));
  await page.screenshot({ path: join(SHOTS, 'frame-login-labels-mobile.png') });
  await page.setViewport({ width: 1100, height: 800 });
  await page.evaluate((t) => localStorage.setItem('ol_embed_token', t), jwt);
  const badLocale = 'unknown-locale';
  const badLocaleRequests = [];
  const collectBadLocale = req => { if (req.url().startsWith(`${API}/projects/${pid}/keys`)) badLocaleRequests.push(req.method()); };
  page.on('request', collectBadLocale);
  const beforeBadLocale = await vOf(k1.id, 'en');
  // The preceding Node API check does not count as a browser request.
  await page.goto(`${HOST1}/?fq=${encodeURIComponent(`?locale=${badLocale}`)}`, { waitUntil: 'networkidle0' });
  const badFrame = page.frames().find(f => f.url().includes(`/embed/projects/${pid}`));
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await page.waitForNetworkIdle({ idleTime: 600 });
  const badState = await badFrame.evaluate(() => ({
    warning: document.querySelector('[role="alert"]')?.textContent,
    controls: document.querySelectorAll('textarea, .save').length,
  }));
  check('unknown configured locale blocks the editor before key reads or host handshake',
    badState.warning?.includes(badLocale) && badState.warning.includes('iframe URL') && badState.controls === 0 &&
    badLocaleRequests.length === 0 && await page.evaluate(() => !window.__received.some(p => p.data?.type === 'ol:pong')) &&
    (await vOf(k1.id, 'en')).version === beforeBadLocale.version);
  await page.screenshot({ path: join(SHOTS, 'frame-invalid-locale.png') });
  page.off('request', collectBadLocale);
  const badBranch = 'unavailable-branch';
  const branchReads = [];
  const recordBranch = res => { if (res.url() === `${API}/projects/${pid}/keys?branch=${badBranch}`) branchReads.push(res.status()); };
  page.on('response', recordBranch);
  await page.goto(`${HOST1}/?fq=${encodeURIComponent(`?branch=${badBranch}`)}`, { waitUntil: 'networkidle0' });
  const badBranchFrame = page.frames().find(f => f.url().includes(`/embed/projects/${pid}`));
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await page.waitForNetworkIdle({ idleTime: 600 });
  const branchState = await badBranchFrame.evaluate(() => ({
    warning: document.querySelector('[role="alert"]')?.textContent,
    controls: document.querySelectorAll('textarea, .save').length,
    signIn: !!document.querySelector('#f'),
    sessionKept: !!localStorage.getItem('ol_embed_token'),
  }));
  check('branch lookup failure explains the iframe setting without clearing the session or enabling editing',
    branchReads.join() === '404' && branchState.warning?.includes(badBranch) && branchState.warning.includes('iframe URL') &&
    branchState.controls === 0 && !branchState.signIn && branchState.sessionKept &&
    await page.evaluate(() => !window.__received.some(p => p.data?.type === 'ol:pong')));
  await page.screenshot({ path: join(SHOTS, 'frame-invalid-branch.png') });
  page.off('response', recordBranch);
  // Preserve the rest of the suite when the negative control clears the session.
  if (!branchState.sessionKept) await badBranchFrame.evaluate(t => localStorage.setItem('ol_embed_token', t), jwt);
  for (const [query, repeated] of [
    ['?locale=en&locale=he', ['locale']],
    ['?branch=main&branch=main', ['branch']],
    ['?branch=&branch=main&locale=he&locale=he', ['branch', 'locale']],
  ]) {
    const ambiguousReads = [];
    const recordAmbiguous = req => { if (req.url().startsWith(`${API}/projects/${pid}/keys`)) ambiguousReads.push(req.method()); };
    page.on('request', recordAmbiguous);
    await page.goto(`${HOST1}/?fq=${encodeURIComponent(query)}`, { waitUntil: 'networkidle0' });
    const ambiguousFrame = page.frames().find(f => f.url().includes(`/embed/projects/${pid}`));
    await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
    await page.waitForNetworkIdle({ idleTime: 600 });
    const ambiguousState = await ambiguousFrame.evaluate(() => ({
      warning: document.querySelector('[role="alert"]')?.textContent,
      controls: document.querySelectorAll('textarea, .save').length,
      sessionKept: !!localStorage.getItem('ol_embed_token'),
    }));
    check(`repeated iframe ${repeated.join(' and ')} rejected before key reads and handshake`, ambiguousReads.length === 0 &&
      ambiguousState.warning?.includes('iframe URL') && repeated.every(part => ambiguousState.warning.includes(`"${part}"`)) &&
      ambiguousState.controls === 0 && ambiguousState.sessionKept &&
      await page.evaluate(() => !window.__received.some(p => p.data?.type === 'ol:pong')));
    if (repeated.length === 2) await page.screenshot({ path: join(SHOTS, 'frame-repeated-scope.png') });
    page.off('request', recordAmbiguous);
  }
  await page.goto(`${HOST1}/`, { waitUntil: 'networkidle0' });
  let frame;
  for (let i = 0; i < 40 && !frame; i++) { frame = page.frames().find((f) => f.url().includes('/embed/projects/')); if (!frame) await new Promise((r) => setTimeout(r, 250)); }
  check('embed frame loaded', !!frame);
  await frame.waitForFunction(() => document.querySelector('li[data-key-id] textarea'), { timeout: 10000 });
  check('frame renders editable rows for the base locale', await frame.evaluate(() => document.querySelectorAll('li[data-key-id] textarea').length === 2));
  // Fail closed: embedded with no verified handshake yet (and no Referer
  // header on this host - the frame never consults it), editing is locked.
  const k1sel = `li[data-key-id="${k1.id}"]`;
  const lockedState = await frame.evaluate(() => ({
    notice: !!document.getElementById('locked'),
    disabled: [...document.querySelectorAll('li textarea, li .save')].every((el) => el.disabled),
  }));
  check('before the handshake the frame is visibly locked (fail closed)', lockedState.notice && lockedState.disabled, JSON.stringify(lockedState));
  await page.screenshot({ path: join(SHOTS, 'frame-00-locked.png') });
  const vBeforeLocked = (await vOf(k1.id, 'en')).version;
  await frame.evaluate((sel) => document.querySelector(sel + ' .save').click(), k1sel);
  await new Promise((r) => setTimeout(r, 800));
  check('save while locked writes nothing', (await vOf(k1.id, 'en')).version === vBeforeLocked);
  // Verified source+origin handshake unlocks editing.
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await frame.waitForFunction(() => !document.getElementById('locked') && ![...document.querySelectorAll('li textarea')].some((el) => el.disabled), { timeout: 8000 });
  check('verified handshake unlocks editing', true);
  check('accessible translation and save names identify the key and locale',
    !!await frame.$('::-p-aria([name="Translation for hero.title (en)"][role="textbox"])') &&
    !!await frame.$('::-p-aria([name="Save hero.title (en)"][role="button"])') &&
    !!await frame.$('::-p-aria([name="Translation for hero.subtitle (en)"][role="textbox"])') &&
    !!await frame.$('::-p-aria([name="Save hero.subtitle (en)"][role="button"])'));
  const hasKeyFilter = !!await frame.$('#key-filter');
  check('key filter is available after the verified handshake', hasKeyFilter);
  if (hasKeyFilter) {
    const search = async value => frame.$eval('#key-filter', (field, query) => {
      field.value = query;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    const listVisible = () => frame.$$eval('li[data-key-id]:not([hidden]) code', labels => labels.map(label => label.textContent));
    const titleField = k1sel + ' textarea';
    const version = (await vOf(k1.id, 'en')).version;
    await frame.$eval(titleField, field => {
      field.value = 'Kept while filtering';
      field.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await search(' SUBTITLE ');
    check('key filter is case-insensitive and matches key names', (await listVisible()).join() === 'hero.subtitle' &&
      await frame.$eval('#key-filter-status', el => el.textContent.includes('1 of 2 keys')));
    await page.screenshot({ path: join(SHOTS, 'frame-key-filter-match.png') });
    await search('no such key');
    check('key filter explains zero matches', (await listVisible()).length === 0 &&
      await frame.$eval('#key-filter-status', el => el.textContent.includes('No matching keys')));
    await page.screenshot({ path: join(SHOTS, 'frame-key-filter-empty.png') });
    await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:highlight', key: 'hero.title' }));
    await frame.waitForFunction(sel => document.querySelector(sel).classList.contains('hl'), { timeout: 8000 }, k1sel);
    check('selecting a hidden key from the host reveals it and keeps its draft',
      (await listVisible()).includes('hero.title') && await frame.$eval(titleField, field => field.value === 'Kept while filtering') &&
      await frame.$eval('#key-filter', field => field.value === '') &&
      await frame.$eval('#key-filter-status', el => el.textContent.includes('Filter cleared')) &&
      (await vOf(k1.id, 'en')).version === version);
    await page.screenshot({ path: join(SHOTS, 'frame-key-filter-revealed.png') });
    await frame.$eval(titleField, (field, value) => {
      field.value = value;
      field.dispatchEvent(new Event('input', { bubbles: true }));
    }, quotedTranslation);
  }
  check('the frame displays the full saved translation with an embedded line break',
    await frame.$eval(k1sel + ' textarea', (input, expected) => input.value === expected, quotedTranslation.replace('\r\n', '\n')));
  await page.screenshot({ path: join(SHOTS, 'frame-01-editor.png') });
  const beforeDiscard = await vOf(k1.id, 'en');
  const draftFieldWidth = await frame.$eval(k1sel + ' textarea', el => el.getBoundingClientRect().width);
  await frame.$eval(k1sel + ' textarea', field => { field.value = 'Temporary draft'; field.dispatchEvent(new Event('input', { bubbles: true })); });
  const savedPreview = `${k1sel} .saved-preview`;
  const hasSavedPreview = !!await frame.$(savedPreview);
  check('a dirty row offers an optional preview of the loaded saved translation',hasSavedPreview &&
    await frame.$eval(savedPreview,el=>!el.hidden && !el.open));
  if (hasSavedPreview) {
    let previewRequests=0;
    const watchPreview = req=>{if(req.url().startsWith(API)) previewRequests++;};
    page.on('request',watchPreview);
    await frame.focus(`${savedPreview} summary`);
    await page.keyboard.press('Enter');
    const previewHost=await page.$('#ol');
    await previewHost.screenshot({path:join(SHOTS,'frame-loaded-translation-desktop.png')});
    await page.setViewport({width:390,height:800});
    await previewHost.evaluate(el=>{el.width='360';el.height='720';});
    await previewHost.screenshot({path:join(SHOTS,'frame-loaded-translation-mobile.png')});
    await page.setViewport({width:1100,height:800});
    await previewHost.evaluate(el=>{el.width='560';el.height='640';});
    check('loaded translation preview shows literal text without replacing a draft or making a request',previewRequests===0 &&
      await frame.$eval(savedPreview,(el,text)=>el.open && el.querySelector('.saved-value').textContent===text &&
        el.querySelector('.saved-value').children.length===0,quotedTranslation) &&
      await frame.$eval(`${k1sel} textarea`,el=>el.value==='Temporary draft'));
    page.off('request',watchPreview);
  }
  const discardControl = await frame.$(k1sel + ' .discard');
  check('the selected dirty row offers an explicit discard action', !!discardControl &&
    await frame.$eval(k1sel + ' textarea', (el, width) => el.getBoundingClientRect().width === width, draftFieldWidth) &&
    await frame.$eval(k1sel + ' .discard', button => !button.hidden && button.getAttribute('aria-label')?.includes('hero.title (en)')));
  if (discardControl) {
    await page.screenshot({ path: join(SHOTS, 'frame-discard-draft.png') });
    await frame.click(k1sel + ' .discard');
    check('discard restores the exact saved baseline without writing a translation',
      await frame.$eval(k1sel + ' textarea', (el, text) => el.value === text.replace('\r\n', '\n') && el.defaultValue === text, quotedTranslation) &&
      await frame.$eval(k1sel + ' .st', el => el.textContent === 'Draft discarded') &&
      await frame.$eval('#draft-filter', el => el.textContent === 'Only unsaved (0)') &&
      JSON.stringify(await vOf(k1.id, 'en')) === JSON.stringify(beforeDiscard));
    await frame.click('#draft-filter');
    const undo = await frame.$('#undo-discard');
    check('undo discard is available even when Only unsaved hides the clean row', !!undo &&
      await frame.$eval('#undo-discard', el => el.getBoundingClientRect().width > 0) &&
      await frame.$eval(k1sel, row => row.hidden));
    if (undo && await frame.$eval('#undo-discard', el => el.getBoundingClientRect().width > 0)) {
      await page.screenshot({ path: join(SHOTS, 'frame-undo-discard.png') });
      await frame.click('#undo-discard');
      check('undo restores the draft locally and reveals its row without changing the database',
        await frame.$eval(k1sel, row => !row.hidden && row.querySelector('textarea').value === 'Temporary draft') &&
        await frame.$eval('#draft-filter', el => el.textContent === 'Only unsaved (1)') &&
        JSON.stringify(await vOf(k1.id, 'en')) === JSON.stringify(beforeDiscard));
      await frame.$eval(k1sel + ' textarea', el => { el.value = 'A newer draft'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      await frame.click(k1sel + ' .discard');
      await frame.click('#draft-filter');
      await frame.$eval(k1sel + ' textarea', el => { el.value = 'Replacement draft'; el.dispatchEvent(new Event('input', { bubbles: true })); });
      check('a fresh edit to the same row clears the stale undo action',
        await frame.$eval('#undo-discard', el => el.getBoundingClientRect().width === 0) &&
        await frame.$eval(k1sel + ' textarea', el => el.value === 'Replacement draft'));
      await frame.click(k1sel + ' .discard');
    } else {
      await frame.click('#draft-filter');
    }
  } else {
    await frame.$eval(k1sel + ' textarea', (el, text) => { el.value = text; el.dispatchEvent(new Event('input', { bubbles: true })); }, quotedTranslation);
  }
  await frame.$eval(k1sel + ' .save', button => button.click());
  await frame.waitForFunction(sel => document.querySelector(sel + ' .st')?.textContent === 'Saved', { timeout: 8000 }, k1sel);
  check('a clean row does not expose the draft comparison',!hasSavedPreview || await frame.$eval(savedPreview,el=>el.hidden && !el.open));
  const uneditedSave = await vOf(k1.id, 'en');
  check('saving the visible value unchanged preserves its stored CRLF', uneditedSave.value === quotedTranslation);

  // User-initiated save inside the frame.
  const rowSel = (id) => `li[data-key-id="${id}"]`;
  const editedTranslation = 'Say "hi" & keep <label>\nAdd a second line';
  await frame.evaluate((sel, value) => {
    const input = document.querySelector(sel + ' textarea');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, rowSel(k1.id), editedTranslation);
  const editedSave = page.waitForResponse(res => res.request().method() === 'PUT' && res.url().endsWith(`/keys/${k1.id}/translations`), { timeout: 8000 });
  await frame.evaluate((sel) => document.querySelector(sel + ' .save').click(), rowSel(k1.id));
  const editedResponse = await editedSave;
  await frame.waitForFunction((sel) => document.querySelector(sel + ' .st')?.textContent === 'Saved', { timeout: 8000 }, rowSel(k1.id));
  const savedApi = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((k) => k.id === k1.id);
  const savedT = savedApi.translations.find((t) => t.localeCode === 'en');
  check('frame save lands via API with version bump', editedResponse.status() === 200 &&
    savedT.value === editedTranslation && savedT.version === uneditedSave.version + 1);
  await page.screenshot({ path: join(SHOTS, 'frame-02-saved.png') });

  // Hold one ordinary save so a newer draft can be typed while it is in flight.
  const pendingRow = rowSel(k2b.id);
  const setPendingText = value => frame.$eval(pendingRow + ' textarea', (field, text) => {
    field.value = text;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  }, value);
  let captureSave;
  const capturedSave = new Promise(resolve => { captureSave = resolve; });
  const holdSave = req => {
    if (req.method() === 'PUT' && req.url().endsWith(`/keys/${k2b.id}/translations`)) captureSave(req);
    else req.continue();
  };
  await page.setRequestInterception(true);
  page.on('request', holdSave);
  await setPendingText('Earlier text');
  await frame.$eval(pendingRow + ' .save', button => button.click());
  const saveRequest = await capturedSave;
  check('only Save is disabled for this key while its write is pending',
    await frame.$eval(pendingRow, row => row.querySelector('.save').disabled && !row.querySelector('textarea').disabled));
  await setPendingText('Newer unsaved text');
  const finishPending = page.waitForResponse(res => res.request() === saveRequest, { timeout: 8000 });
  await saveRequest.continue();
  await finishPending;
  await frame.waitForFunction(sel => !document.querySelector(sel + ' .st').textContent.startsWith('Saving'), { timeout: 8000 }, pendingRow);
  page.off('request', holdSave);
  await page.setRequestInterception(false);
  check('earlier save keeps the newer draft and reports it as unsaved',
    (await vOf(k2b.id, 'en')).value === 'Earlier text' &&
    await frame.$eval(pendingRow, row => row.querySelector('textarea').value === 'Newer unsaved text' &&
      !row.querySelector('.save').disabled && row.querySelector('.st').textContent.includes('Newer edits are not saved')));
  await page.screenshot({ path: join(SHOTS, 'frame-02-newer-draft.png') });
  const latestPendingSave = page.waitForResponse(res => res.request().method() === 'PUT' && res.url().endsWith(`/keys/${k2b.id}/translations`), { timeout: 8000 });
  await frame.$eval(pendingRow + ' .save', button => button.click());
  await latestPendingSave;
  await frame.waitForFunction(sel => document.querySelector(sel + ' .st').textContent === 'Saved', { timeout: 8000 }, pendingRow);
  check('a later explicit save commits the newer value', (await vOf(k2b.id, 'en')).value === 'Newer unsaved text');
  const beforePostSaveEdits = await vOf(k2b.id, 'en');
  await setPendingText('Post-save edit');
  check('editing after a save replaces Saved with Unsaved changes',
    await frame.$eval(pendingRow + ' .st', status => status.textContent === 'Unsaved changes'));
  await page.screenshot({ path: join(SHOTS, 'frame-02-post-save-draft.png') });
  const hasDraftFilter = !!await frame.$('#draft-filter');
  check('the frame can filter to unsaved keys', hasDraftFilter);
  if (hasDraftFilter) {
    const savedRow = rowSel(k1.id);
    await frame.$eval('#draft-filter', button => button.click());
    check('the unsaved filter shows the edited key and hides the saved key',
      await frame.$eval('#draft-filter', button => button.getAttribute('aria-pressed') === 'true' && button.textContent.includes('(1)')) &&
      await frame.$eval(pendingRow, row => !row.hidden) && await frame.$eval(savedRow, row => row.hidden));
    await page.screenshot({ path: join(SHOTS, 'frame-unsaved-filter.png') });
    await setPendingText(beforePostSaveEdits.value);
    check('reverting the last draft updates the unsaved-only list',
      await frame.$eval('#key-filter-status', status => status.textContent.includes('No unsaved changes')) &&
      await frame.$eval('#draft-filter', button => button.textContent.includes('(0)')) &&
      await frame.$eval(pendingRow, row => row.hidden));
    await frame.$eval('#draft-filter', button => button.click());
  }

  await setPendingText(beforePostSaveEdits.value);
  check('restoring the saved text clears the unsaved label without another write',
    await frame.$eval(pendingRow + ' .st', status => !status.textContent) &&
    (await vOf(k2b.id, 'en')).version === beforePostSaveEdits.version);


  // Conflict: server moves on after the frame loaded (frame holds version 4;
  // write v5 directly via API), then the frame saves -> conflict UI.
  const serverConflictText = 'שלום וברוכים הבאים\n  Server moved to <line two> & friends';
  await call(`/projects/${pid}/keys/${k1.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: serverConflictText, expectedVersion: savedT.version } });
  await frame.evaluate((sel) => {
    const input = document.querySelector(sel + ' textarea');
    input.value = 'My conflicting text';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, rowSel(k1.id));
  await frame.focus(rowSel(k1.id) + ' .save');
  await page.keyboard.press('Enter');
  await frame.waitForFunction((sel) => !!document.querySelector(sel + ' .conflict'), { timeout: 8000 }, rowSel(k1.id));
  const conflictText = await frame.evaluate((sel) => document.querySelector(sel + ' .conflict').textContent, rowSel(k1.id));
  check('conflict UI shows the true current server value', conflictText.includes('Server moved'), conflictText.slice(0, 120));
  check('conflict preview preserves the server line breaks and writing direction without changing the draft',
    await frame.$eval(rowSel(k1.id), (row, expected) => {
      const preview = row.querySelector('.conflict .cur');
      const style = getComputedStyle(preview);
      return preview.textContent === expected && preview.children.length === 0 && style.whiteSpace === 'pre-wrap' &&
        style.direction === 'rtl' && getComputedStyle(row.querySelector('.overwrite')).direction === 'ltr' &&
        row.querySelector('textarea').value === 'My conflicting text';
    }, serverConflictText));
  const stillServer = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((k) => k.id === k1.id);
  check('conflicted save did NOT overwrite the server value', stillServer.translations.find((t) => t.localeCode === 'en').value === serverConflictText);
  const focusedConflict = await frame.$eval(rowSel(k1.id), row => document.activeElement === row.querySelector('.conflict-title'));
  await page.screenshot({ path: join(SHOTS, 'frame-03-conflict.png') });
  await page.keyboard.press('Tab');
  check('keyboard save focuses the conflict summary, then Tab reaches the first choice', focusedConflict &&
    await frame.$eval(rowSel(k1.id), row => document.activeElement === row.querySelector('.use-latest')));
  const keepEditing = await frame.$(rowSel(k1.id) + ' .keep-draft');
  check('a save conflict offers a way to keep editing without choosing a winning value', !!keepEditing);
  if (keepEditing) {
    let writesWhileKeeping = 0;
    const watchKeepDraft = req => { if (req.method()==='PUT' && req.url()===`${API}/projects/${pid}/keys/${k1.id}/translations`) writesWhileKeeping++; };
    page.on('request',watchKeepDraft);
    const conflictBaseline = await frame.$eval(rowSel(k1.id) + ' textarea',el=>el.defaultValue);
    await frame.focus(rowSel(k1.id) + ' .keep-draft');
    await page.keyboard.press('Enter');
    check('keeping a draft closes the conflict, restores focus, and writes nothing', writesWhileKeeping===0 &&
      await frame.$eval(rowSel(k1.id),(row,baseline)=>{
        const input=row.querySelector('textarea');
        return !row.querySelector('.conflict') && input===document.activeElement && input.value==='My conflicting text' &&
          input.defaultValue===baseline && row.querySelector('.st').textContent.includes('Draft kept');
      },conflictBaseline));
    await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-conflict-keep-editing.png')});
    await frame.click(rowSel(k1.id) + ' .save');
    await frame.waitForSelector(rowSel(k1.id) + ' .conflict',{timeout:8000});
    page.off('request',watchKeepDraft);
    const afterRetry = (await call(`/projects/${pid}/keys?branch=main`,{jwt})).json.find(k=>k.id===k1.id).translations.find(t=>t.localeCode==='en');
    check('saving after keeping the draft still checks the original baseline and cannot overwrite silently', writesWhileKeeping===1 &&
      afterRetry.value===serverConflictText && await frame.$eval(rowSel(k1.id) + ' .cur',(el,text)=>el.textContent===text,serverConflictText));
  }
  await frame.evaluate((sel) => document.querySelector(sel + ' .overwrite').click(), rowSel(k1.id));
  await frame.waitForFunction((sel) => document.querySelector(sel + ' .st')?.textContent === 'Saved', { timeout: 8000 }, rowSel(k1.id));
  const resolved = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((k) => k.id === k1.id);
  check('explicit overwrite resolves the conflict', resolved.translations.find((t) => t.localeCode === 'en').value === 'My conflicting text');

  // Host-message write attempts: protocol has no write type; value must not move.
  const before = resolved.translations.find((t) => t.localeCode === 'en').value;
  for (const bad of [
    { source: 'open-locale-host', type: 'ol:save', key: 'hero.title', value: 'host write' },
    { source: 'open-locale-host', type: 'ol:write', keyId: k1.id, value: 'host write' },
  ]) {
    await page.evaluate((m) => window.__send(m), bad);
  }
  await new Promise((r) => setTimeout(r, 1200));
  const unmoved = (await call(`/projects/${pid}/keys?branch=main`, { jwt })).json.find((k) => k.id === k1.id);
  check('host messages cannot write (no write type in protocol)', unmoved.translations.find((t) => t.localeCode === 'en').value === before);
  check('host write attempts got no reply', await page.evaluate(() => window.__received.filter((r) => r.data && String(r.data.type).includes('save')).length === 0));

  // Live origin revalidation: remove the origin while the frame is open.
  const pong1 = await page.evaluate(() => { const b = window.__received.length; window.__send({ source: 'open-locale-host', type: 'ol:ping' }); return b; });
  const got1 = await page.waitForFunction((b) => window.__received.slice(b).some((r) => r.data && r.data.type === 'ol:pong'), { timeout: 4000 }, pong1).then(() => true).catch(() => false);
  check('open frame answers while allowlisted', got1);
  // Type an unsaved draft first: trust withdrawal must pause editing but keep the text.
  const quotedDraft = 'unsaved "draft" & <label>\nSecond line of the draft';
  await frame.evaluate((sel, value) => {
    const input = document.querySelector(sel + ' textarea');
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
  }, rowSel(k1.id), quotedDraft);
  await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [] } });
  const b2 = await page.evaluate(() => { const b = window.__received.length; window.__send({ source: 'open-locale-host', type: 'ol:ping' }); return b; });
  const got2 = await page.waitForFunction((b) => window.__received.slice(b).some((r) => r.data && r.data.type === 'ol:pong'), { timeout: 3000 }, b2).then(() => true).catch(() => false);
  check('after origin removal the OPEN frame stops answering (live revalidation)', !got2);
  await frame.waitForFunction(() => !!document.getElementById('withdrawn'), { timeout: 5000 });
  const withdrawn = await frame.evaluate((sel) => ({
    banner: document.getElementById('withdrawn').textContent,
    disabled: [...document.querySelectorAll('li textarea, li .save')].every((el) => el.disabled),
    draftKept: document.querySelector(sel + ' textarea').value,
  }), rowSel(k1.id));
  check('withdrawal visibly disables editing and keeps the unsaved draft', withdrawn.disabled && withdrawn.draftKept === quotedDraft && withdrawn.banner.length > 10, JSON.stringify(withdrawn).slice(0, 140));
  await page.screenshot({ path: join(SHOTS, 'frame-04-withdrawn.png') });
  // A save attempt while withdrawn must not write anything.
  const beforeWithdrawnSave = (await vOf(k1.id, 'en')).value;
  await frame.evaluate((sel) => document.querySelector(sel + ' .save').click(), rowSel(k1.id));
  await new Promise((r) => setTimeout(r, 1000));
  check('save while withdrawn writes nothing', (await vOf(k1.id, 'en')).value === beforeWithdrawnSave);
  await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  const b3 = await page.evaluate(() => { const b = window.__received.length; window.__send({ source: 'open-locale-host', type: 'ol:ping' }); return b; });
  const got3 = await page.waitForFunction((b) => window.__received.slice(b).some((r) => r.data && r.data.type === 'ol:pong'), { timeout: 4000 }, b3).then(() => true).catch(() => false);
  check('re-allowlisting restores answers without reload', got3);
  const reenabled = await frame.evaluate((sel) => ({
    bannerGone: !document.getElementById('withdrawn'),
    enabled: [...document.querySelectorAll('li textarea, li .save')].every((el) => !el.disabled),
    draftKept: document.querySelector(sel + ' textarea').value,
    status: document.querySelector(sel + ' .st').textContent,
  }), rowSel(k1.id));
  check('re-allowlisting re-enables editing with the draft still intact', reenabled.bannerGone && reenabled.enabled && reenabled.draftKept === quotedDraft, JSON.stringify(reenabled).slice(0, 140));
  check('retained draft is still labeled unsaved when the frame renders again', reenabled.status === 'Unsaved changes');

  // ---- Part C: frame-level ABA - recreated row at the SAME version, new rowId ----
  const pidB = (await call('/projects', { jwt, method: 'POST', body: { name: 'IeB', slug: `ieb-${Date.now()}`, baseLocale: 'en', locales: ['en', 'de'] } })).json.id;
  const kB = (await call(`/projects/${pidB}/keys`, { jwt, method: 'POST', body: { name: 'aba.key' } })).json;
  await call(`/projects/${pidB}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  const trB = async () => (await call(`/projects/${pidB}/keys?branch=main`, { jwt })).json.find((k) => k.id === kB.id).translations.find((t) => t.localeCode === 'de');
  await page.goto(`${HOST1}/?pid=${pidB}&fq=${encodeURIComponent('?locale=de')}`, { waitUntil: 'networkidle0' });
  let frameB;
  for (let i = 0; i < 40 && !frameB; i++) { frameB = page.frames().find((f) => f.url().includes(`/embed/projects/${pidB}`)); if (!frameB) await new Promise((r) => setTimeout(r, 250)); }
  check('project B frame loaded', !!frameB);
  try {
    await frameB.waitForFunction(() => document.querySelector('li[data-key-id] textarea'), { timeout: 10000 });
  } catch (e) {
    console.log('frameB url:', frameB.url());
    console.log('frameB body:', await frameB.evaluate(() => document.body.innerText.slice(0, 400)).catch((x) => String(x)));
    throw e;
  }
  check('project B frame locked before handshake', await frameB.evaluate(() => !!document.getElementById('locked')));
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await frameB.waitForFunction(() => !document.getElementById('locked'), { timeout: 8000 });
  await frameB.evaluate(() => {
    const input = document.querySelector('li[data-key-id] textarea');
    input.value = 'draft one';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await frameB.evaluate(() => document.querySelector('li[data-key-id] .save').click());
  await frameB.waitForFunction(() => document.querySelector('li[data-key-id] .st')?.textContent === 'Saved', { timeout: 8000 });
  const rowB1 = await trB();
  check('frame B save lands at v1 with rowId', rowB1.version === 1 && !!rowB1.rowId);
  // Recreate the de row back at v1 with a NEW rowId (locale remove/re-add).
  await call(`/projects/${pidB}/locales/de`, { jwt, method: 'DELETE' });
  await call(`/projects/${pidB}/locales`, { jwt, method: 'POST', body: { code: 'de' } });
  await call(`/projects/${pidB}/keys/${kB.id}/translations`, { jwt, method: 'PUT', body: { locale: 'de', value: '' } });
  const rowB2 = await trB();
  check('frame B target row recreated at the same version, new rowId', rowB2.version === 1 && rowB2.rowId !== rowB1.rowId);
  // The frame still holds {v1, old rowId}: its save must conflict.
  await frameB.evaluate(() => {
    const input = document.querySelector('li[data-key-id] textarea');
    input.value = 'stale frame write';
    input.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await frameB.evaluate(() => {
    const save = document.querySelector('li[data-key-id] .save');
    save.focus();
    save.click();
    document.querySelector('#key-filter').focus();
  });
  await frameB.waitForFunction(() => !!document.querySelector('li[data-key-id] .conflict'), { timeout: 8000 });
  const abaConflict = await frameB.evaluate(() => document.querySelector('li[data-key-id] .conflict').textContent);
  check('a delayed conflict does not move focus back after the translator moves on',
    await frameB.$eval('#key-filter', el => document.activeElement === el));
  check('frame ABA conflict identifies the recreated value as saved empty', abaConflict.includes('Current value:') &&
    await frameB.$eval('.conflict .cur', el => el.textContent === '(saved empty)'), abaConflict.slice(0, 120));
  check('frame ABA conflict did NOT overwrite the recreated row', (await trB()).value === '');
  await page.screenshot({ path: join(SHOTS, 'frame-05-aba.png') });
  const adoptLatest = 'li[data-key-id] .use-latest';
  await frameB.focus(adoptLatest);
  await page.keyboard.press('Enter');
  await frameB.waitForFunction(() => document.querySelector('li[data-key-id] textarea').value === '', { timeout: 5000 });
  const adopted = await trB();
  check('using latest by keyboard returns focus to the target and confirms nothing was saved',
    await frameB.$eval('li[data-key-id]', row => document.activeElement === row.querySelector('textarea') &&
      !row.querySelector('.conflict') && row.querySelector('.st').textContent === 'Loaded latest. No changes saved.') &&
    adopted.value === '' && adopted.rowId === rowB2.rowId && adopted.version === rowB2.version);
  await page.screenshot({ path: join(SHOTS, 'frame-use-latest-keyboard.png') });
  await call(`/projects/${pidB}`, { jwt, method: 'PATCH', body: { embedOrigins: [] } });
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await frameB.waitForSelector('#withdrawn');
  check('Use latest keeps the empty server value when the frame pauses',
    await frameB.$eval('li[data-key-id] textarea', field => field.disabled && field.value === ''));
  await page.screenshot({ path: join(SHOTS, 'frame-05-blank-paused.png') });
  await call(`/projects/${pidB}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await frameB.waitForSelector('#withdrawn', { hidden: true });
  const stillBlank = await trB();
  check('Use latest keeps the empty server value and writes nothing through re-enable',
    await frameB.$eval('li[data-key-id] textarea', field => !field.disabled && field.value === '') &&
    stillBlank.value === '' && stillBlank.rowId === rowB2.rowId && stillBlank.version === rowB2.version);
  await page.screenshot({ path: join(SHOTS, 'frame-05-blank-restored.png') });
  await frameB.evaluate(() => document.querySelector('li[data-key-id] .save').click());
  await frameB.waitForFunction(() => document.querySelector('li[data-key-id] .st')?.textContent === 'Saved', { timeout: 8000 });
  const afterLatestSave = await trB();
  check('use-latest adopts the new identity and saves', afterLatestSave.version === 2 && afterLatestSave.value === '' && afterLatestSave.rowId === rowB2.rowId);

  // Origin removal between handshake and save: the save-time revalidation
  // must stop the write and withdraw editing.
  await call(`/projects/${pidB}`, { jwt, method: 'PATCH', body: { embedOrigins: [] } });
  await frameB.evaluate(() => {
    const input = document.querySelector('li[data-key-id] textarea');
    input.value = 'should be refused';
  });
  await frameB.evaluate(() => document.querySelector('li[data-key-id] .save').click());
  await frameB.waitForFunction(() => !!document.getElementById('withdrawn'), { timeout: 8000 });
  const trAfterRemoval = await trB();
  check('origin removal between handshake and save blocks the write', trAfterRemoval.version === 2 && trAfterRemoval.value === '', JSON.stringify({ v: trAfterRemoval.version, val: trAfterRemoval.value }));
  await page.screenshot({ path: join(SHOTS, 'frame-06-withdrawn-save.png') });

  // ---- Removed locale: pause before write and keep the draft for recovery. ----
  const localeProject = (await call('/projects', { jwt, method: 'POST', body: { name: 'Locale fixture', slug: `locale-${Date.now()}`, locales: ['en', 'fr'] } })).json.id;
  const localeKey = (await call(`/projects/${localeProject}/keys`, { jwt, method: 'POST', body: { name: 'page.title' } })).json.id;
  await call(`/projects/${localeProject}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  await page.goto(`${HOST1}/?pid=${localeProject}&fq=${encodeURIComponent('?locale=fr')}`, { waitUntil: 'networkidle0' });
  const localeFrame = page.frames().find(f => f.url().includes(`/embed/projects/${localeProject}`));
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await localeFrame.waitForFunction(() => document.querySelector('.save') && !document.querySelector('.save').disabled, { timeout: 8000 });
  await page.addScriptTag({url:`${EMBED}/embed/host.js`});
  await page.evaluate(() => {
    const iframe = document.querySelector('#ol');
    const status = document.createElement('p');
    status.id = 'locale-embedding-state';
    status.setAttribute('role','status');
    status.textContent = 'Waiting for translation editor';
    iframe.before(status);
    window.__localeAvailability = [];
    iframe.addEventListener('ol:embed-frame',event=>{
      const detail=event.detail;
      if(detail.type==='ol:pong') status.textContent='Translation editor ready';
      if(detail.type==='ol:paused'||detail.type==='ol:resumed') {
        window.__localeAvailability.push(detail);
        status.textContent=detail.type==='ol:paused' ? 'Translation editor paused: locale unavailable' : 'Translation editor available again';
      }
    });
    window.__localeAvailabilityHandle = OpenLocaleEmbed.init({iframe,clickRoot:false});
  });
  await page.waitForFunction(()=>window.__localeAvailabilityHandle.isReady(),{timeout:8000});
  await localeFrame.type('textarea', 'Unsaved locale draft');
  const removedLocale = await call(`/projects/${localeProject}/locales/fr`, { jwt, method: 'DELETE' });
  const localePuts = [];
  const watchLocaleWrite = req => { if (req.method() === 'PUT' && req.url().startsWith(`${API}/projects/${localeProject}/keys/`)) localePuts.push(req.url()); };
  page.on('request', watchLocaleWrite);
  await localeFrame.click('.save');
  await page.waitForNetworkIdle({ idleTime: 600 });
  const localePaused = !!await localeFrame.$('#withdrawn');
  check('removed edit locale pauses before a write and keeps the draft', removedLocale.status === 200 && localePaused && localePuts.length === 0 &&
    !await localeFrame.$('#conn') &&
    await localeFrame.$eval('#withdrawn', el => el.textContent.includes('Locale fr') && el.textContent.includes('select and copy unsaved text')) &&
    await localeFrame.$eval('textarea', el => el.value === 'Unsaved locale draft') &&
    await localeFrame.$eval('.save', el => el.disabled));
  const localePauseDelivered = await page.waitForFunction(()=>window.__localeAvailability.length>0,{timeout:1200})
    .then(()=>true).catch(error=>{if(error.name!=='TimeoutError') throw error;return false;});
  check('a missing locale clears host readiness without disclosing its name or drafts', localePauseDelivered &&
    await page.evaluate(()=>!window.__localeAvailabilityHandle.isReady() && window.__localeAvailability.length===1 &&
      window.__localeAvailability[0].type==='ol:paused' && window.__localeAvailability[0].reason==='locale-unavailable' &&
      Object.keys(window.__localeAvailability[0]).sort().join()==='reason,source,type' &&
      document.querySelector('#locale-embedding-state').textContent==='Translation editor paused: locale unavailable'));
  await page.screenshot({path:join(SHOTS,'host-editor-locale-paused.png')});
  const repliesBefore = await page.evaluate(() => window.__received.filter(r => r.data?.type === 'ol:pong').length);
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await page.waitForNetworkIdle({ idleTime: 600 });
  check('removed locale no longer reports an editable frame to the host',
    await page.evaluate(() => window.__received.filter(r => r.data?.type === 'ol:pong').length) === repliesBefore);
  if (localePaused) {
    await localeFrame.type('#key-filter', 'does-not-match');
    const canRevealPaused = await localeFrame.$('#show-all-drafts:not([hidden])');
    if (canRevealPaused) {
      await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-paused-draft-hidden.png')});
      await canRevealPaused.click();
    }
    check('show all drafts reveals a read-only draft while its locale stays paused', !!canRevealPaused && localePuts.length===0 &&
      await localeFrame.$eval('li[data-key-id]',row=>!row.hidden && row.querySelector('textarea').readOnly &&
        row.querySelector('textarea').value==='Unsaved locale draft' && row.querySelector('.save').disabled) &&
      await localeFrame.$eval('#draft-filter',button=>document.activeElement===button && button.getAttribute('aria-pressed')==='true') &&
      await localeFrame.$eval('#draft-nav-status',el=>el.textContent==='Visible drafts are read-only.') &&
      !await localeFrame.$('#next-draft') && await page.evaluate(()=>!window.__localeAvailabilityHandle.isReady()));
    if (canRevealPaused) await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-paused-draft-revealed.png')});
    await localeFrame.click('#clear-filters');
    await localeFrame.focus('textarea');
    await page.keyboard.down('Control');
    await page.keyboard.press('A');
    await page.keyboard.up('Control');
    const draftSelected = await localeFrame.$eval('textarea', el => document.activeElement === el && el.selectionStart === 0 && el.selectionEnd === el.value.length);
    await page.keyboard.press('X');
    check('paused draft can be selected by keyboard but cannot be edited or saved', draftSelected &&
      await localeFrame.$eval('textarea', el => el.readOnly && !el.disabled && el.value === 'Unsaved locale draft') &&
      await localeFrame.$eval('.save', el => el.disabled) && localePuts.length === 0);
    await page.screenshot({ path: join(SHOTS, 'frame-removed-locale-draft.png') });
    const pausedCopy = await localeFrame.$('#prepare-draft-copy');
    if (pausedCopy) await localeFrame.click('#prepare-draft-copy');
    check('an unavailable locale still permits a local copy of its retained drafts without saving', !!pausedCopy &&
      await localeFrame.$eval('#draft-copy-text',field=>{
        const snapshot=JSON.parse(field.value);
        return field.readOnly && snapshot.locale==='fr' && snapshot.drafts.length===1 && snapshot.drafts[0].text==='Unsaved locale draft';
      }) && localePuts.length===0);
    if (pausedCopy) await localeFrame.click('#close-draft-copy');
    let heldRetry;
    const holdRetry = req => {
      if (req.method() === 'GET' && req.url() === `${API}/projects/${localeProject}` && !heldRetry) { heldRetry = req; return; }
      req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request', holdRetry);
    await localeFrame.click('#check-locale');
    for (let n = 0; n < 60 && !heldRetry; n++) await new Promise(r => setTimeout(r, 25));
    check('locale retry announces its pending read while edits stay paused', !!heldRetry &&
      await localeFrame.$eval('#check-locale', el => el.disabled) &&
      !!await localeFrame.$('#locale-check-status') &&
      await localeFrame.$eval('#locale-check-status', el => el.getAttribute('role') === 'status' && el.textContent.includes('Checking locale')) &&
      await localeFrame.$eval('.save', el => el.disabled));
    if (heldRetry) await heldRetry.continue();
    await page.waitForNetworkIdle({ idleTime: 600 });
    page.off('request', holdRetry);
    await page.setRequestInterception(false);
    check('retry while the locale is absent confirms no change and keeps the draft without writing', localePuts.length === 0 &&
      !!await localeFrame.$('#locale-check-status') &&
      await localeFrame.$eval('#locale-check-status', el => el.textContent.includes('still unavailable')) &&
      await localeFrame.$eval('#check-locale', el => !el.disabled) &&
      await localeFrame.$eval('textarea', el => el.readOnly && el.value === 'Unsaved locale draft'));
    await page.screenshot({ path: join(SHOTS, 'frame-locale-still-removed.png') });
    await call(`/projects/${localeProject}/locales`, { jwt, method: 'POST', body: { code: 'fr' } });
    let temporaryChecks = 0;
    const failLocaleCheck = req => {
      if (req.method() === 'GET' && req.url() === `${API}/projects/${localeProject}`) {
        temporaryChecks++;
        return req.respond({ status: 503, contentType: 'application/json', body: '{}' });
      }
      return req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request', failLocaleCheck);
    await localeFrame.click('#check-locale');
    await page.waitForNetworkIdle({ idleTime: 600 });
    page.off('request', failLocaleCheck);
    await page.setRequestInterception(false);
    const canRetryLocale = !!await localeFrame.$('#check-locale');
    check('a temporary locale check failure preserves the draft and the option to recheck, without reopening editing',
      canRetryLocale && temporaryChecks === 1 && localePuts.length === 0 && !await localeFrame.$('#conn') &&
      await localeFrame.$eval('#locale-check-status', el => el.textContent.includes('Could not check the locale right now')) &&
      await localeFrame.$eval('#check-locale', el => !el.disabled) &&
      await localeFrame.$eval('textarea', el => el.readOnly && el.value === 'Unsaved locale draft') &&
      await localeFrame.$eval('.save', el => el.disabled));
    if (!canRetryLocale) throw new Error('Temporary locale check removed the recovery control');
    await page.screenshot({ path: join(SHOTS, 'frame-locale-temporary-check-failed.png') });
    await localeFrame.click('#check-locale');
    await localeFrame.waitForFunction(() => !document.querySelector('#withdrawn') && !document.querySelector('.save').disabled, { timeout: 8000 });
    check('checking a restored locale keeps the unsaved draft and does not save it', localePuts.length === 0 &&
      !!await localeFrame.$('#locale-recovery-status') &&
      await localeFrame.$eval('#locale-recovery-status', el => el.textContent.includes('Editing is available again')) &&
      await localeFrame.$eval('#conn', el => el.textContent.startsWith('Connected to host')) &&
      await localeFrame.$eval('textarea', el => el.value === 'Unsaved locale draft' && !el.disabled));
    const localeResumeDelivered = await page.waitForFunction(()=>window.__localeAvailability.some(e=>e.type==='ol:resumed'),{timeout:1200})
      .then(()=>true).catch(error=>{if(error.name!=='TimeoutError') throw error;return false;});
    check('checking a restored locale returns host readiness once, without sending translation text', localeResumeDelivered &&
      await page.evaluate(()=>window.__localeAvailabilityHandle.isReady() && window.__localeAvailability.length===2 &&
        window.__localeAvailability[1].type==='ol:resumed' && window.__localeAvailability[1].reason==='locale-unavailable' &&
        Object.keys(window.__localeAvailability[1]).sort().join()==='reason,source,type' &&
        document.querySelector('#locale-embedding-state').textContent==='Translation editor available again'));
    await page.screenshot({ path: join(SHOTS, 'frame-locale-restored.png') });
    await localeFrame.click('.save');
    await localeFrame.waitForFunction(() => document.querySelector('.st').textContent === 'Saved', { timeout: 8000 });
    const localeSaved = (await call(`/projects/${localeProject}/keys`, { jwt })).json.find(k => k.id === localeKey)?.translations;
    check('restored locale writes only its draft after an explicit save', localePuts.length === 1 &&
      localeSaved?.find(t => t.localeCode === 'fr')?.value === 'Unsaved locale draft' && !localeSaved?.some(t => t.localeCode === 'en'));
  }
  page.off('request', watchLocaleWrite);

  // ---- Missing translations: no locale row is distinct from saved empty text. ----
  const missingProject = (await call('/projects', { jwt, method: 'POST', body: { name: 'Missing strings', slug: `missing-${Date.now()}`, locales: ['en', 'he'] } })).json.id;
  const missingKey = (await call(`/projects/${missingProject}/keys`, { jwt, method: 'POST', body: { name: 'page.missing' } })).json.id;
  const emptyKey = (await call(`/projects/${missingProject}/keys`, { jwt, method: 'POST', body: { name: 'page.saved_empty' } })).json.id;
  await call(`/projects/${missingProject}/keys/${emptyKey}/translations`, { jwt, method: 'PUT', body: { locale: 'he', value: '' } });
  await call(`/projects/${missingProject}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  const sourceText = 'Welcome to <the studio> & friends\nSecond line';
  await call(`/projects/${missingProject}/keys/${missingKey}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: sourceText } });
  await call(`/projects/${missingProject}/keys/${emptyKey}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: '' } });
  await page.goto(`${HOST1}/?pid=${missingProject}&fq=${encodeURIComponent('?locale=he')}`, { waitUntil: 'networkidle0' });
  const missingFrame = page.frames().find(f => f.url().includes(`/embed/projects/${missingProject}`));
  const lockedSourceHidden = !await missingFrame.$('.source-preview');
  const lockedSourceToggleHidden = !await missingFrame.$('#toggle-visible-sources');
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await missingFrame.waitForFunction(() => document.querySelector('.save') && !document.querySelector('.save').disabled, { timeout: 8000 });
  const sourceRow = `li[data-key-id="${missingKey}"]`;
  const emptySourceRow = `li[data-key-id="${emptyKey}"]`;
  check('non-base editor shows literal multiline base text only in the unlocked frame', lockedSourceHidden &&
    !!await missingFrame.$(`${sourceRow} .source-preview`) &&
    await missingFrame.$eval(`${sourceRow} .source-preview`, (el, expected) => el.textContent.includes('Source (en)') &&
      el.querySelector('.source-value').textContent === expected && el.querySelector('.source-value').children.length === 0, sourceText) &&
    await missingFrame.$eval(`${sourceRow} textarea`, el => el.value === '') &&
    await page.evaluate(text => !JSON.stringify(window.__received).includes(text.split('\n')[0]), sourceText));
  check('explicit empty base text is shown as empty without filling the edit field', !!await missingFrame.$(`${emptySourceRow} .source-preview`) &&
    await missingFrame.$eval(`${emptySourceRow} .source-value`, el => el.textContent === 'Saved source is empty.') &&
    await missingFrame.$eval(`${emptySourceRow} textarea`, el => el.value === ''));
  await page.screenshot({ path: join(SHOTS, 'frame-source-context.png') });
  if (hasSavedPreview) {
    for (const sel of [sourceRow,emptySourceRow]) await missingFrame.type(`${sel} textarea`,'Local draft');
    check('draft comparison distinguishes a missing translation from a saved empty string',
      await missingFrame.$eval(`${sourceRow} .saved-value`,el=>el.textContent==='No translation was loaded for this locale.') &&
      await missingFrame.$eval(`${emptySourceRow} .saved-value`,el=>el.textContent==='Loaded translation is empty.'));
    check('English missing and empty preview messages inherit the editor language, not the translation language',
      await missingFrame.$eval(`${sourceRow} .saved-value`,el=>el.closest('[lang]')?.lang==='en') &&
      await missingFrame.$eval(`${emptySourceRow} .saved-value`,el=>el.closest('[lang]')?.lang==='en'));
    for (const sel of [sourceRow,emptySourceRow]) await missingFrame.$eval(`${sel} textarea`,el=>{
      el.value=el.defaultValue; el.dispatchEvent(new Event('input',{bubbles:true}));
    });
  }

  const sourceToggle = '#toggle-visible-sources';
  const hasSourceToggle = !!await missingFrame.$(sourceToggle);
  check('visible source previews have a bulk collapse control only after unlock',hasSourceToggle && lockedSourceToggleHidden);
  if (hasSourceToggle) {
    const queryForToggle = query=>missingFrame.$eval('#key-filter',(el,value)=>{
      el.value=value; el.dispatchEvent(new Event('input',{bubbles:true}));
    },query);
    let sourceToggleRequests=0;
    const watchSourceToggle = req=>{if(req.url().startsWith(API)) sourceToggleRequests++;};
    page.on('request',watchSourceToggle);
    await queryForToggle('page.missing');
    await missingFrame.focus(sourceToggle);
    await page.keyboard.press('Enter');
    const frameHost=await page.$('#ol');
    await frameHost.screenshot({path:join(SHOTS,'frame-collapse-visible-sources.png')});
    check('collapsing visible sources leaves filtered previews, target values and keyboard focus alone',
      await missingFrame.$eval(`${sourceRow} .source-preview`,el=>!el.open) &&
      await missingFrame.$eval(`${emptySourceRow} .source-preview`,el=>el.open && el.closest('li').hidden) &&
      await missingFrame.$eval(`${sourceRow} textarea`,el=>el.value==='') &&
      await missingFrame.$eval(sourceToggle,el=>document.activeElement===el && el.textContent==='Expand visible sources') &&
      sourceToggleRequests===0);
    await page.setViewport({width:390,height:760});
    await frameHost.evaluate(el=>{el.width='360';});
    await page.keyboard.press('Space');
    await frameHost.screenshot({path:join(SHOTS,'frame-expand-visible-sources-mobile.png')});
    check('expanding visible sources preserves the search and returns the original source text without a request',
      await missingFrame.$eval(`${sourceRow} .source-preview`,(el,text)=>el.open && el.querySelector('.source-value').textContent===text,sourceText) &&
      await missingFrame.$eval('#key-filter',el=>el.value==='page.missing') && sourceToggleRequests===0);
    await page.setViewport({width:1100,height:800});
    await frameHost.evaluate(el=>{el.width='560';});
    await queryForToggle('no matching key');
    check('bulk source disclosure is disabled when no rows are visible',await missingFrame.$eval(sourceToggle,el=>el.disabled));
    await queryForToggle('');
    page.off('request',watchSourceToggle);
  }
  const useSource = `${sourceRow} .use-source`;
  const canUseSource = !!await missingFrame.$(useSource);
  check('use source is offered for a missing target, not for a saved empty target', canUseSource &&
    await missingFrame.$eval(useSource, el => !el.hidden) &&
    await missingFrame.$eval(emptySourceRow, row => row.querySelector('.use-source')?.hidden === true));
  if (canUseSource) {
    const beforeSourceDraft = (await call(`/projects/${missingProject}/keys`, { jwt })).json;
    let sourceDraftRequests = 0;
    const recordSourceDraft = req => { if (req.url().startsWith(`${API}/projects/${missingProject}`)) sourceDraftRequests++; };
    page.on('request', recordSourceDraft);
    await missingFrame.click(useSource);
    check('using source fills only the local draft with literal text and leaves the target baseline blank',
      await missingFrame.$eval(`${sourceRow} textarea`, (el, expected) => el.value === expected && el.defaultValue === '', sourceText) &&
      await missingFrame.$eval(`${sourceRow} .st`, el => el.textContent.includes('Source copied') && el.textContent.includes('Not saved')) &&
      await missingFrame.$eval(useSource, el => el.hidden) &&
      await missingFrame.$eval('#draft-filter', el => el.textContent === 'Only unsaved (1)') && sourceDraftRequests === 0 &&
      JSON.stringify((await call(`/projects/${missingProject}/keys`, { jwt })).json) === JSON.stringify(beforeSourceDraft));
    await page.screenshot({ path: join(SHOTS, 'frame-use-source-as-draft.png') });
    await missingFrame.click(`${sourceRow} .discard`);
    await missingFrame.type(`${sourceRow} textarea`, 'Keep this target');
    await missingFrame.$eval(useSource, el => el.click());
    check('use source cannot overwrite a draft after the translator starts typing',
      await missingFrame.$eval(`${sourceRow} textarea`, el => el.value === 'Keep this target') && sourceDraftRequests === 0);
    await missingFrame.click(`${sourceRow} .discard`);
    page.off('request', recordSourceDraft);
  }
  const sourceSummary = `${sourceRow} .source-preview summary`;
  const hasSourceDisclosure = !!await missingFrame.$(sourceSummary);
  check('source context can be collapsed per row with the keyboard', hasSourceDisclosure &&
    await missingFrame.$eval(`${sourceRow} .source-preview`, el => el.open));
  if (hasSourceDisclosure) {
    await missingFrame.focus(sourceSummary);
    await page.keyboard.press('Enter');
    check('collapsing a source leaves the adjacent source and target field available',
      await missingFrame.$eval(`${sourceRow} .source-preview`, el => !el.open && el.querySelector('.source-value').getBoundingClientRect().height === 0) &&
      await missingFrame.$eval(`${emptySourceRow} .source-preview`, el => el.open) &&
      await missingFrame.$eval(`${sourceRow} textarea`, el => !el.disabled && el.value === ''));
  }
  const hasRefreshSource = !!await missingFrame.$('#refresh-source');
  check('non-base frame offers a read-only source refresh', hasRefreshSource);
  if (hasRefreshSource) {
    const refreshedSourceText = 'Updated source wording\nStill read-only';
    await call(`/projects/${missingProject}/keys/${missingKey}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: refreshedSourceText } });
    await missingFrame.type(`${sourceRow} textarea`, 'Unsaved target');
    let sourceWrites = 0, sourceKeyReads = 0;
    const recordSourceRefresh = req => {
      if (!req.url().startsWith(`${API}/projects/${missingProject}/`)) return;
      if (req.method() === 'PUT') sourceWrites++;
      if (req.method() === 'GET' && req.url().includes('/keys?')) sourceKeyReads++;
    };
    page.on('request', recordSourceRefresh);
    const sourceQuery = async query => missingFrame.$eval('#key-filter', (el, value) => {
      el.value = value;
      el.dispatchEvent(new Event('input', { bubbles: true }));
    }, query);
    const visibleSourceRows = async () => missingFrame.$$eval('li[data-key-id]:not([hidden]) code', rows => rows.map(row => row.textContent).join(','));
    await sourceQuery('SAVED SOURCE IS EMPTY');
    check('source search does not match the empty preview placeholder', await visibleSourceRows() === '');
    await sourceQuery('UNSAVED TARGET');
    check('source search does not match unsaved target text', await visibleSourceRows() === '');
    await sourceQuery('  SECOND LINE  ');
    const sourceSearchAvailable = await missingFrame.$eval('label[for="key-filter"]', el => el.textContent.includes('source text'));
    check('case-insensitive source search matches loaded wording even when the preview is closed',
      sourceSearchAvailable && await visibleSourceRows() === 'page.missing' &&
      await missingFrame.$eval(`${sourceRow} .source-preview`, el => !el.open) && sourceKeyReads === 0 && sourceWrites === 0);
    await missingFrame.click('#refresh-source');
    await page.waitForNetworkIdle({ idleTime: 600 });
    check('refresh source replaces only base text and keeps the target draft and baseline', sourceKeyReads === 1 && sourceWrites === 0 &&
      await missingFrame.$eval(`${sourceRow} .source-value`, (el, expected) => el.textContent === expected, refreshedSourceText) &&
      await missingFrame.$eval(`${sourceRow} textarea`, el => el.value === 'Unsaved target' && el.defaultValue === '') &&
      await missingFrame.$eval(`${sourceRow} .st`, el => el.textContent === 'Unsaved changes') &&
      await missingFrame.$eval('#source-refresh-status', el => el.textContent.includes('Source text refreshed')));
    if (sourceSearchAvailable) {
      check('refreshing source immediately removes the obsolete search match', await visibleSourceRows() === '' &&
        await missingFrame.$eval('#key-filter', el => el.value === '  SECOND LINE  '));
      await sourceQuery('UPDATED SOURCE WORDING');
      check('refreshed source wording is searchable without another read or target write',
        await visibleSourceRows() === 'page.missing' && sourceKeyReads === 1 && sourceWrites === 0 &&
        await missingFrame.$eval(`${sourceRow} textarea`, el => el.value === 'Unsaved target' && el.defaultValue === ''));
    }
    await sourceQuery('');
    if (hasSourceDisclosure) {
      check('refreshing source keeps a closed preview closed and preserves the target draft',
        await missingFrame.$eval(`${sourceRow} .source-preview`, el => !el.open) &&
        await missingFrame.$eval(`${sourceRow} textarea`, el => el.value === 'Unsaved target'));
      await page.screenshot({ path: join(SHOTS, 'frame-source-collapsed.png') });
      await missingFrame.focus(sourceSummary);
      await page.keyboard.press('Space');
      check('reopening the disclosure shows the refreshed source',
        await missingFrame.$eval(`${sourceRow} .source-preview`, (el, expected) => el.open && el.querySelector('.source-value').textContent === expected, refreshedSourceText));
    }
    await page.screenshot({ path: join(SHOTS, 'frame-source-refreshed.png') });
    if (sourceSearchAvailable) {
      await sourceQuery('source wording');
      await missingFrame.focus('#key-filter');
      await page.screenshot({ path: join(SHOTS, 'frame-source-search.png') });
      await sourceQuery('');
    }
    const rtlDraft = 'שלום וברוכים הבאים (Open-locale)';
    const targetInput = `${sourceRow} textarea`;
    const wasLtr = await missingFrame.$eval(targetInput, el => getComputedStyle(el).direction === 'ltr');
    await missingFrame.$eval(targetInput, (el, value) => { el.value = value; el.dispatchEvent(new Event('input', { bubbles: true })); }, rtlDraft);
    check('in-context direction follows target text without flipping source or editor controls', wasLtr &&
      await missingFrame.$eval(targetInput, (el, expected) => el.value === expected && getComputedStyle(el).direction === 'rtl', rtlDraft) &&
      await missingFrame.$eval(`${sourceRow} .source-value`, el => el.lang === 'en' && getComputedStyle(el).direction === 'ltr') &&
      await missingFrame.$eval(`${sourceRow} .save`, el => getComputedStyle(el).direction === 'ltr') && sourceWrites === 0);
    await page.screenshot({ path: join(SHOTS, 'frame-rtl-target.png') });
    page.off('request', recordSourceRefresh);
    await missingFrame.$eval(`${sourceRow} textarea`, el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
  }
  const hasMissingFilter = !!await missingFrame.$('#missing-filter');
  check('in-context editor offers a missing-translation filter', hasMissingFilter);
  if (hasMissingFilter) {
    const visible = () => missingFrame.$$eval('li:not([hidden]) code', rows => rows.map(r => r.textContent).join(','));
    await missingFrame.click('#missing-filter');
    check('missing filter distinguishes an absent locale row from a saved empty translation', await visible() === 'page.missing' &&
      await missingFrame.$eval('#missing-filter', b => b.getAttribute('aria-pressed') === 'true'));
    await page.screenshot({ path: join(SHOTS, 'frame-only-missing.png') });
    await missingFrame.click('#draft-filter');
    check('missing and unsaved filters combine and explain an empty intersection', await visible() === '' &&
      await missingFrame.$eval('#key-filter-status', el => el.textContent.includes('missing') && el.textContent.includes('unsaved')));
    await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:highlight', key: 'page.saved_empty' }));
    await missingFrame.waitForFunction(() => document.querySelector('li.hl code')?.textContent === 'page.saved_empty', { timeout: 8000 });
    check('host selection clears missing and unsaved filters without changing saved text',
      await missingFrame.$eval('#missing-filter', b => b.getAttribute('aria-pressed') === 'false') &&
      await missingFrame.$eval('#draft-filter', b => b.getAttribute('aria-pressed') === 'false') &&
      await missingFrame.$eval('li.hl textarea', el => el.value === ''));
    const reset = await missingFrame.$('#clear-filters');
    check('clear filters is offered on demand', Boolean(reset) && await reset.evaluate(el => el.hidden));
    if (reset) {
      const savedEmptyInput = 'li.hl textarea';
      const trackFilterRequest = request => filterRequests.push(request.url());
      const filterRequests = [];
      page.on('request', trackFilterRequest);
      await missingFrame.type(savedEmptyInput, 'Keep this local draft');
      await missingFrame.click('#missing-filter');
      await missingFrame.click('#draft-filter');
      await missingFrame.type('#key-filter', 'no such key');
      check('clear filters appears alongside a combined search with no matching keys',
        await visible() === '' && await reset.evaluate(el => !el.hidden && !el.disabled));
      await page.screenshot({ path: join(SHOTS, 'frame-clear-filters-before.png') });
      await reset.focus();
      await page.keyboard.press('Enter');
      check('one keyboard action clears all filters, restores focus and preserves the draft without a request',
        await visible() === 'page.missing,page.saved_empty' &&
        await missingFrame.$eval('#key-filter', el => el.value === '' && document.activeElement === el) &&
        await missingFrame.$eval('#missing-filter', el => el.getAttribute('aria-pressed') === 'false') &&
        await missingFrame.$eval('#draft-filter', el => el.getAttribute('aria-pressed') === 'false' && el.textContent.includes('(1)')) &&
        await missingFrame.$eval('#key-filter-status', el => el.textContent === 'Filters cleared. 2 of 2 keys') &&
        await reset.evaluate(el => el.hidden) &&
        await missingFrame.$eval(savedEmptyInput, el => el.value === 'Keep this local draft' && el.defaultValue === '') &&
        filterRequests.length === 0);
      await page.screenshot({ path: join(SHOTS, 'frame-clear-filters-after.png') });
      page.off('request', trackFilterRequest);
      await missingFrame.$eval(savedEmptyInput, el => { el.value = ''; el.dispatchEvent(new Event('input', { bubbles: true })); });
    }
    await missingFrame.click('#missing-filter');
    await missingFrame.type(`li[data-key-id="${missingKey}"] textarea`, 'Saved in Hebrew');
    await missingFrame.focus(`li[data-key-id="${missingKey}"] .save`);
    await page.keyboard.press('Enter');
    await missingFrame.waitForFunction(() => document.querySelector('#key-filter-status')?.textContent === 'No missing translations', { timeout: 8000 });
    const localeValues = (await call(`/projects/${missingProject}/keys`, { jwt })).json.flatMap(k => k.translations).filter(t => t.localeCode === 'he');
    check('saving creates the missing locale row, removing it from the filter without touching the saved empty value',
      await visible() === '' && localeValues.length === 2 && localeValues.some(t => t.localeCode === 'he' && t.value === 'Saved in Hebrew') &&
      localeValues.some(t => t.localeCode === 'he' && t.value === ''));
    check('keyboard focus returns to the missing filter after the last visible row is saved',
      await missingFrame.$eval('#missing-filter', el => document.activeElement === el));
    await page.screenshot({ path: join(SHOTS, 'frame-missing-save-focus.png') });
    const newerKey = (await call(`/projects/${missingProject}/keys`, { jwt, method: 'POST', body: { name: 'page.newer' } })).json.id;
    await page.goto(`${HOST1}/?pid=${missingProject}&fq=${encodeURIComponent('?locale=he')}`, { waitUntil: 'networkidle0' });
    const newerFrame = page.frames().find(f => f.url().includes(`/embed/projects/${missingProject}`));
    const newerRow = `li[data-key-id="${newerKey}"]`;
    await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
    await newerFrame.waitForFunction(sel => !!document.querySelector(sel + ' .save') && !document.querySelector(sel + ' .save').disabled, { timeout: 8000 }, newerRow);
    await newerFrame.click('#missing-filter');
    await newerFrame.type(`${newerRow} textarea`, 'First draft');
    await newerFrame.click('#draft-filter');
    await newerFrame.type('#key-filter', 'newer');
    let heldMissingWrite;
    const holdMissingWrite = req => {
      if (req.method() === 'PUT' && req.url() === `${API}/projects/${missingProject}/keys/${newerKey}/translations`) { heldMissingWrite = req; return; }
      req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request', holdMissingWrite);
    await newerFrame.click(`${newerRow} .save`);
    for (let n = 0; n < 60 && !heldMissingWrite; n++) await new Promise(r => setTimeout(r, 25));
    if (!heldMissingWrite) throw new Error('Missing-translation save did not start');
    await newerFrame.type(`${newerRow} textarea`, ' plus newer edits');
    await heldMissingWrite.continue();
    await page.waitForNetworkIdle({ idleTime: 600 });
    page.off('request', holdMissingWrite);
    await page.setRequestInterception(false);
    const savedEarlier = (await call(`/projects/${missingProject}/keys`, { jwt })).json.find(k => k.id === newerKey)?.translations[0];
    check('missing filter keeps newer draft visible when its earlier save succeeds', savedEarlier?.value === 'First draft' &&
      await newerFrame.$eval(newerRow, row => !row.hidden && row.querySelector('textarea').value === 'First draft plus newer edits' && row.querySelector('.st').textContent.includes('Newer edits are not saved') && document.activeElement === row.querySelector('textarea')) &&
      await newerFrame.$eval('#missing-filter', b => b.getAttribute('aria-pressed') === 'false') &&
      await newerFrame.$eval('#draft-filter', b => b.getAttribute('aria-pressed') === 'true') &&
      await newerFrame.$eval('#key-filter', el => el.value === 'newer') &&
      await newerFrame.$eval('#key-filter-status', el => el.textContent.includes('keep your newer draft visible')));
    await page.screenshot({ path: join(SHOTS, 'frame-missing-newer-draft.png') });
    const refreshStatus = '#source-refresh-status';
    let branchRefreshReads = 0, branchRefreshWrites = 0;
    const recordBranchRefresh = req => {
      if (!req.url().startsWith(`${API}/projects/${missingProject}/keys`)) return;
      if (req.method() === 'GET') branchRefreshReads++;
      else branchRefreshWrites++;
    };
    page.on('request', recordBranchRefresh);
    const added = await call(`/projects/${missingProject}/keys`, { jwt, method: 'POST', body: { name: 'page.added_elsewhere' } });
    const addedSource = await call(`/projects/${missingProject}/keys/${newerKey}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'New source for the loaded key' } });
    await newerFrame.click('#refresh-source');
    await page.waitForNetworkIdle({ idleTime: 600 });
    check('source refresh reports new keys without hiding, replacing or saving the current draft',
      added.status === 201 && addedSource.status === 200 && branchRefreshReads === 1 && branchRefreshWrites === 0 &&
      await newerFrame.$eval(refreshStatus, el => el.textContent.includes('New keys are available') && el.textContent.includes('Copy any unsaved drafts before reloading')) &&
      await newerFrame.$eval(newerRow, row => !row.hidden && row.querySelector('.source-value').textContent === 'New source for the loaded key' &&
        row.querySelector('textarea').value === 'First draft plus newer edits' && row.querySelector('textarea').defaultValue === 'First draft') &&
      !await newerFrame.$(`li[data-key-id="${added.json.id}"]`) && await newerFrame.$eval('#key-filter', el => el.value === 'newer'));
    await page.screenshot({ path: join(SHOTS, 'frame-refresh-branch-addition.png') });
    const removed = await call(`/projects/${missingProject}/keys/${emptyKey}`, { jwt, method: 'DELETE' });
    const changedSource = await call(`/projects/${missingProject}/keys/${newerKey}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'Source after the removal' } });
    await newerFrame.click('#refresh-source');
    await page.waitForNetworkIdle({ idleTime: 600 });
    check('source refresh retains the previous snapshot and draft when a loaded key was removed',
      removed.status === 200 && changedSource.status === 200 && branchRefreshReads === 2 && branchRefreshWrites === 0 &&
      await newerFrame.$eval(refreshStatus, el => el.textContent.includes('Showing the previous source text')) &&
      await newerFrame.$eval(newerRow, row => row.querySelector('.source-value').textContent === 'New source for the loaded key' &&
        row.querySelector('textarea').value === 'First draft plus newer edits' && row.querySelector('textarea').defaultValue === 'First draft') &&
      await newerFrame.$eval(`li[data-key-id="${emptyKey}"] code`, el => el.textContent === 'page.saved_empty'));
    const inactive = await call(`/projects/${missingProject}/keys/${newerKey}`, {jwt,method:'DELETE'});
    const replacement = await call(`/projects/${missingProject}/keys`, {jwt,method:'POST',body:{name:'page.newer'}});
    await newerFrame.click('#refresh-saved');
    await newerFrame.waitForFunction(()=>document.querySelector('#saved-refresh-status')?.textContent.includes('Showing the previous translations'),{timeout:8000});
    const affectedDraftPaused = await newerFrame.$eval(newerRow,row=>row.querySelector('textarea').readOnly && row.querySelector('.save').disabled &&
      row.querySelector('.key-change-status')?.textContent.includes('Key changed or was removed'));
    check('a refresh pauses the old row after a key is replaced, leaving its draft and the replacement separate',
      inactive.status===200 && replacement.status===201 && affectedDraftPaused &&
      await newerFrame.$eval(`${newerRow} textarea`,el=>!el.disabled && el.value==='First draft plus newer edits' && el.defaultValue==='First draft') &&
      !await newerFrame.$(`li[data-key-id="${replacement.json.id}"]`) &&
      await newerFrame.$eval('#draft-nav-status',el=>el.textContent==='Visible drafts are read-only.') &&
      await newerFrame.$eval(`li[data-key-id="${missingKey}"] .save`,el=>!el.disabled));
    if (affectedDraftPaused) {
      await newerFrame.focus(`${newerRow} textarea`);
      await page.keyboard.down('Control');
      await page.keyboard.press('Enter');
      await page.keyboard.up('Control');
      await newerFrame.click('#prepare-draft-copy');
      check('the paused row cannot be keyboard-saved and still appears in a local draft copy',
        branchRefreshWrites===0 && await newerFrame.$eval('#draft-copy-text',el=>JSON.parse(el.value).drafts.some(d=>
          d.key==='page.newer' && d.text==='First draft plus newer edits')));
      await newerFrame.click('#close-draft-copy');
      await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-replaced-key-draft-paused.png')});
      await call(`/projects/${missingProject}`,{jwt,method:'PATCH',body:{embedOrigins:[]}});
      await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
      await newerFrame.waitForSelector('#withdrawn');
      await call(`/projects/${missingProject}`,{jwt,method:'PATCH',body:{embedOrigins:[HOST1]}});
      await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
      await newerFrame.waitForSelector('#withdrawn',{hidden:true});
      check('a host reconnection does not unpause a known changed key or lose its draft',
        await newerFrame.$eval(newerRow,row=>row.querySelector('textarea').readOnly && row.querySelector('.save').disabled &&
          row.querySelector('textarea').value==='First draft plus newer edits') &&
        await newerFrame.$eval(`li[data-key-id="${missingKey}"] .save`,el=>!el.disabled) && branchRefreshWrites===0);
      const otherRow = `li[data-key-id="${missingKey}"]`;
      await newerFrame.click('#clear-filters');
      await newerFrame.$eval(`${otherRow} textarea`, el=>{el.focus();el.select();});
      await page.keyboard.type('A draft that can still be edited');
      await newerFrame.click('#draft-filter');
      await newerFrame.click('#next-draft');
      check('draft navigation separates one editable draft from one visible read-only draft', branchRefreshWrites===0 &&
        await newerFrame.$eval('#draft-nav-status', el=>el.textContent.includes('Draft 1 of 1:') &&
          el.textContent.includes('1 visible read-only draft is skipped.')) &&
        await newerFrame.$eval(`${otherRow} textarea`, el=>document.activeElement===el && !el.readOnly) &&
        await newerFrame.$eval(`${newerRow} textarea`, el=>el.readOnly && el.value==='First draft plus newer edits'));
      await newerFrame.click('#toggle-visible-sources');
      await newerFrame.focus(`${otherRow} textarea`);
      const mixedHost = await page.$('#ol');
      const originalHeight = await mixedHost.evaluate(el=>{const height=el.height;el.height='770';return height;});
      await mixedHost.screenshot({path:join(SHOTS,'frame-mixed-draft-navigation.png')});
      await mixedHost.evaluate((el,height)=>{el.height=height;},originalHeight);
    }
    page.off('request', recordBranchRefresh);
  }

  // Find by already loaded saved translations, without sending search text to the host or API.
  const targetSearchProject = (await call('/projects',{jwt,method:'POST',body:{name:'Translation search demo',slug:`target-search-${Date.now()}`,baseLocale:'en',locales:['en','he']}})).json.id;
  const targetSearchKey = (await call(`/projects/${targetSearchProject}/keys`,{jwt,method:'POST',body:{name:'menu.title'}})).json.id;
  await call(`/projects/${targetSearchProject}`,{jwt,method:'PATCH',body:{embedOrigins:[HOST1]}});
  for (const [locale,value] of [['en','Original source'],['he','Saved target phrase 😀 שלום לכולם']]) {
    await call(`/projects/${targetSearchProject}/keys/${targetSearchKey}/translations`,{jwt,method:'PUT',body:{locale,value}});
  }
  await page.goto(`${HOST1}/?pid=${targetSearchProject}&fq=${encodeURIComponent('?locale=he')}`,{waitUntil:'networkidle0'});
  const targetSearchFrame = page.frames().find(f=>f.url().includes(`/embed/projects/${targetSearchProject}`));
  const targetSearchRow = `li[data-key-id="${targetSearchKey}"]`;
  const freshTargetTranslation = 'נוסח מהשרת · Fresh server text';
  await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
  await targetSearchFrame.waitForFunction(()=>document.querySelector('#key-filter')?.disabled===false,{timeout:8000});
  const targetQuery = query=>targetSearchFrame.$eval('#key-filter',(el,value)=>{
    el.value=value; el.dispatchEvent(new Event('input',{bubbles:true}));
  },query);
  let targetSearchRequests = 0;
  const recordTargetSearch = req=>{if(req.url().startsWith(API)) targetSearchRequests++;};
  page.on('request',recordTargetSearch);
  await targetQuery('DRAFT ONLY');
  await targetSearchFrame.$eval(`${targetSearchRow} textarea`,el=>{
    el.value='Draft only phrase'; el.dispatchEvent(new Event('input',{bubbles:true}));
  });
  await targetQuery('DRAFT ONLY');
  check('saved-translation search does not index local unsaved draft text', await targetSearchFrame.$eval(targetSearchRow,row=>row.hidden));
  await targetQuery('  TARGET PHRASE  ');
  const foundSavedTarget = await targetSearchFrame.$eval(targetSearchRow,row=>!row.hidden && row.querySelector('textarea').value==='Draft only phrase');
  check('search matches the loaded saved target without a network request or exposing target text to the host',foundSavedTarget && targetSearchRequests===0 &&
    await page.evaluate(()=>!JSON.stringify(window.__received).includes('Saved target phrase')));
  const rtlTargetQuery = 'שלום לכולם';
  await targetQuery(rtlTargetQuery);
  await targetSearchFrame.focus('#key-filter');
  check('right-to-left search stays readable without flipping the editor toolbar',
    await targetSearchFrame.$eval('#key-filter', (el, query) => el.value === query && document.activeElement === el &&
      getComputedStyle(el).direction === 'rtl' && getComputedStyle(el.closest('.key-filter')).direction === 'ltr', rtlTargetQuery) &&
    await targetSearchFrame.$eval(targetSearchRow, row => !row.hidden && row.querySelector('textarea').value === 'Draft only phrase') &&
    targetSearchRequests === 0);
  await targetSearchFrame.$eval(`${targetSearchRow} .saved-preview`, preview=>{preview.open=true;});
  check('the loaded Hebrew translation is language-tagged without changing the language of its controls',
    await targetSearchFrame.$eval(targetSearchRow,row=>row.querySelector('.saved-value').lang==='he' &&
      row.querySelector('.saved-preview summary').closest('[lang]')?.lang==='en' && row.querySelector('.save').closest('[lang]')?.lang==='en'));
  const rtlFrameHost = await page.$('#ol');
  const rtlViewport = page.viewport();
  const rtlFrameSize = await rtlFrameHost.evaluate(el=>({width:el.width,height:el.height}));
  await rtlFrameHost.evaluate(el=>{el.width='360';el.height='760';});
  await page.setViewport({width:390,height:820});
  await rtlFrameHost.screenshot({path:join(SHOTS,'frame-rtl-key-search.png')});
  await page.setViewport(rtlViewport);
  await rtlFrameHost.evaluate((el,size)=>{el.width=size.width;el.height=size.height;},rtlFrameSize);
  await targetQuery('menu.title');
  check('replacing a right-to-left query with a key name restores left-to-right search',
    await targetSearchFrame.$eval('#key-filter', el=>el.value==='menu.title' && document.activeElement===el && getComputedStyle(el).direction==='ltr') &&
    await targetSearchFrame.$eval(targetSearchRow, row=>!row.hidden) && targetSearchRequests === 0);
  await targetQuery('  TARGET PHRASE  ');
  page.off('request',recordTargetSearch);
  if (foundSavedTarget) {
    await targetSearchFrame.$eval(`${targetSearchRow} .discard`,el=>el.click());
    await targetSearchFrame.focus('#key-filter');
    await page.screenshot({path:join(SHOTS,'frame-saved-translation-search.png')});
    await targetSearchFrame.$eval(`${targetSearchRow} textarea`, el=>{
      el.value='Updated target wording'; el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    await targetSearchFrame.focus(`${targetSearchRow} .save`);
    await page.keyboard.press('Enter');
    await targetSearchFrame.waitForFunction(sel=>document.querySelector(sel+' .st')?.textContent==='Saved',{timeout:8000},targetSearchRow);
    check('saving an edit refreshes the search, explains the removed match and restores keyboard focus',
      await targetSearchFrame.$eval(targetSearchRow,row=>row.hidden) &&
      await targetSearchFrame.$eval('#key-filter-status',el=>el.textContent.includes('Saved. Search no longer matches')) &&
      await targetSearchFrame.$eval('#key-filter',el=>document.activeElement===el));
    await targetQuery('updated target');
    check('the updated saved text is searchable without reloading the frame',await targetSearchFrame.$eval(targetSearchRow,row=>!row.hidden));
    await targetSearchFrame.$eval(`${targetSearchRow} textarea`,el=>{
      el.value='Another saved phrase'; el.dispatchEvent(new Event('input',{bubbles:true}));
    });
    let heldSearchWrite;
    const holdSearchWrite = req=>{
      if(req.method()==='PUT' && req.url()===`${API}/projects/${targetSearchProject}/keys/${targetSearchKey}/translations`) {heldSearchWrite=req;return;}
      req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request',holdSearchWrite);
    await targetSearchFrame.click('#draft-filter');
    await targetSearchFrame.click(`${targetSearchRow} .save`);
    for(let n=0;n<60&&!heldSearchWrite;n++) await new Promise(r=>setTimeout(r,25));
    if(!heldSearchWrite) throw new Error('Target search save did not start');
    await targetSearchFrame.type(`${targetSearchRow} textarea`,' plus newer edits');
    await heldSearchWrite.continue();
    await page.waitForNetworkIdle({idleTime:500});
    page.off('request',holdSearchWrite);
    await page.setRequestInterception(false);
    check('saved-target search clears only its own query when a newer draft would otherwise disappear',
      await targetSearchFrame.$eval(targetSearchRow,row=>!row.hidden && row.querySelector('textarea').value==='Another saved phrase plus newer edits' &&
        row.querySelector('textarea').defaultValue==='Another saved phrase' && row.querySelector('textarea')===document.activeElement) &&
      await targetSearchFrame.$eval('#draft-filter',el=>el.getAttribute('aria-pressed')==='true') &&
      await targetSearchFrame.$eval('#key-filter',el=>el.value==='') &&
      await targetSearchFrame.$eval('#key-filter-status',el=>el.textContent.includes('keep your newer draft visible')));
    const frameHost = await page.$('#ol');
    await frameHost.evaluate(el=>{el.width='360';});
    await page.setViewport({width:390,height:760});
    await frameHost.screenshot({path:join(SHOTS,'frame-target-search-newer-draft.png')});
    await page.setViewport({width:1100,height:800});
    await frameHost.evaluate(el=>{el.width='560';});
    await targetQuery('another saved');
    await call(`/projects/${targetSearchProject}/keys/${targetSearchKey}/translations`,{jwt,method:'PUT',body:{locale:'he',value:freshTargetTranslation}});
    await targetSearchFrame.click(`${targetSearchRow} .save`);
    await targetSearchFrame.waitForSelector(`${targetSearchRow} .use-latest`,{visible:true});
    check('conflict server text uses the target language while the conflict controls remain English',
      await targetSearchFrame.$eval(targetSearchRow,row=>row.querySelector('.cur').lang==='he' &&
        row.querySelector('.use-latest').closest('[lang]')?.lang==='en'));
    await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-translation-language-conflict.png')});
    await targetSearchFrame.focus(`${targetSearchRow} .use-latest`);
    await page.keyboard.press('Enter');
    check('using latest refreshes saved text search and moves focus if the row no longer matches',
      await targetSearchFrame.$eval(targetSearchRow,(row, expected)=>row.hidden && row.querySelector('textarea').defaultValue===expected,freshTargetTranslation) &&
      await targetSearchFrame.$eval('#key-filter-status',el=>el.textContent.includes('Loaded latest. Search no longer matches')) &&
      await targetSearchFrame.$eval('#draft-filter',el=>document.activeElement===el));
    await targetSearchFrame.click('#draft-filter');
    await targetQuery('fresh server');
    check('a confirmed conflict baseline participates in search without saving the discarded draft',
      await targetSearchFrame.$eval(targetSearchRow,(row, expected)=>!row.hidden && row.querySelector('textarea').value===expected,freshTargetTranslation) &&
      (await call(`/projects/${targetSearchProject}/keys`,{jwt})).json[0].translations.some(t=>t.localeCode==='he' && t.value===freshTargetTranslation));
  }

  // The same character can come from saved text and the keyboard in different Unicode forms.
  const unicodeProject = (await call('/projects', { jwt, method: 'POST', body: {
    name: 'Unicode search demo', slug: `unicode-search-${Date.now()}`, baseLocale: 'en', locales: ['en', 'fr'],
  } })).json.id;
  const unicodeRows = [
    { name: 'menu.special', locale: 'en', value: 'Cafe\u0301 special' },
    { name: 'greeting.tomorrow', locale: 'fr', value: '\u00c0 demain' },
  ];
  await call(`/projects/${unicodeProject}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  for (const row of unicodeRows) {
    row.id = (await call(`/projects/${unicodeProject}/keys`, { jwt, method: 'POST', body: { name: row.name } })).json.id;
    await call(`/projects/${unicodeProject}/keys/${row.id}/translations`, { jwt, method: 'PUT', body: { locale: row.locale, value: row.value } });
  }
  await page.goto(`${HOST1}/?pid=${unicodeProject}&fq=${encodeURIComponent('?locale=fr')}`, { waitUntil: 'networkidle0' });
  const unicodeFrame = page.frames().find(f => f.url().includes(`/embed/projects/${unicodeProject}`));
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await unicodeFrame.waitForFunction(() => document.querySelector('#key-filter')?.disabled === false, { timeout: 8000 });
  let unicodeRequests = 0;
  const countUnicodeRequests = req => { if (req.url().startsWith(API)) unicodeRequests++; };
  page.on('request', countUnicodeRequests);
  const unicodeSearch = async value => {
    await unicodeFrame.$eval('#key-filter', (input, query) => {
      input.value = query;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, value);
    return unicodeFrame.$$eval('li[data-key-id]:not([hidden]) > code', keys => keys.map(key => key.textContent).join(','));
  };
  check('composed search matches decomposed loaded source text', await unicodeSearch('CAF\u00c9') === unicodeRows[0].name);
  check('decomposed search matches composed saved translation text', await unicodeSearch('A\u0300 DEMAIN') === unicodeRows[1].name);
  check('canonical search preserves saved text and stays inside the frame', unicodeRequests === 0 &&
    await unicodeFrame.$eval(`li[data-key-id="${unicodeRows[0].id}"] .source-value`, el => el.textContent) === unicodeRows[0].value &&
    await unicodeFrame.$eval(`li[data-key-id="${unicodeRows[1].id}"] textarea`, el => el.defaultValue) === unicodeRows[1].value &&
    await page.evaluate(() => !JSON.stringify(window.__received).includes('demain')));
  check('canonical search does not strip the accents from these matches', await unicodeSearch('CAFE') === '' && await unicodeSearch('A DEMAIN') === '');
  await unicodeSearch('CAF\u00c9');
  await (await page.$('#ol')).screenshot({ path: join(SHOTS, 'frame-unicode-search-equivalence.png') });
  page.off('request', countUnicodeRequests);

  // A recovery copy includes drafts hidden by a search, not the loaded server baselines.
  const copyKey = (await call(`/projects/${targetSearchProject}/keys`,{jwt,method:'POST',body:{name:'menu.subtitle'}})).json.id;
  await call(`/projects/${targetSearchProject}/keys/${copyKey}/translations`,{jwt,method:'PUT',body:{locale:'he',value:'Saved subtitle to clear'}});
  await page.goto(`${HOST1}/?pid=${targetSearchProject}&fq=${encodeURIComponent('?locale=he')}`,{waitUntil:'networkidle0'});
  const copyFrame=page.frames().find(f=>f.url().includes(`/embed/projects/${targetSearchProject}`));
  await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
  await copyFrame.waitForFunction(()=>document.querySelector('#key-filter')?.disabled===false,{timeout:8000});
  const copySubtitle = `li[data-key-id="${copyKey}"]`;
  const draftText = '  טיוטה 😀 <b>\nSecond line  ';
  const changeDraft = (row,value)=>copyFrame.$eval(`${row} textarea`,(el,text)=>{
    el.value=text;el.dispatchEvent(new Event('input',{bubbles:true}));
  },value);
  const prepareButton = await copyFrame.$('#prepare-draft-copy');
  check('the in-context frame offers a local recovery copy only when drafts exist', !!prepareButton &&
    await prepareButton.evaluate(el=>el.hidden || el.disabled));
  if (prepareButton) {
    let copyRequests=0;
    const watchCopies = req=>{if(req.url().startsWith(API)) copyRequests++;};
    page.on('request',watchCopies);
    await changeDraft(targetSearchRow,draftText);
    await changeDraft(copySubtitle,'');
    const filterDrafts = query=>copyFrame.$eval('#key-filter',(el,value)=>{
      el.value=value; el.dispatchEvent(new Event('input',{bubbles:true}));
    },query);
    const navNext = await copyFrame.$('#next-draft');
    check('the frame offers next and previous controls when there are unsaved drafts',!!navNext && !!await copyFrame.$('#previous-draft'));
    if(navNext) {
      await filterDrafts('menu.title');
      await copyFrame.focus('#next-draft');
      await page.keyboard.press('Enter');
      check('draft navigation honors the active filter and focuses its only visible draft without changing the search',
        await copyFrame.$eval(`${targetSearchRow} textarea`,el=>el===document.activeElement) &&
        await copyFrame.$eval(copySubtitle,row=>row.hidden) &&
        await copyFrame.$eval('#key-filter',el=>el.value==='menu.title') &&
        await copyFrame.$eval('#draft-nav-status',el=>el.textContent.includes('Draft 1 of 1') && el.textContent.includes('menu.title')));
      await filterDrafts('');
      await copyFrame.click('#next-draft');
      check('next draft wraps in editor order and makes the selected draft ready to edit',
        await copyFrame.$eval(`${copySubtitle} textarea`,el=>el===document.activeElement && el.value==='') &&
        await copyFrame.$eval('#draft-nav-status',el=>el.textContent.includes('Draft 1 of 2') && el.textContent.includes('menu.subtitle')));
      await copyFrame.click('#previous-draft');
      check('previous draft reverses the navigation without saving or discarding either draft',copyRequests===0 &&
        await copyFrame.$eval(`${targetSearchRow} textarea`,(el,expected)=>el===document.activeElement && el.value===expected,draftText) &&
        await copyFrame.$eval('#draft-nav-status',el=>el.textContent.includes('Draft 2 of 2')));
      const navHost=await page.$('#ol');
      await navHost.screenshot({path:join(SHOTS,'frame-draft-navigation-desktop.png')});
      await filterDrafts('no such key');
      check('when filters hide all drafts navigation is disabled and explains why',copyRequests===0 &&
        await copyFrame.$eval('#next-draft',el=>el.disabled) && await copyFrame.$eval('#previous-draft',el=>el.disabled) &&
        await copyFrame.$eval('#draft-nav-status',el=>el.textContent.includes('No unsaved drafts match the filters')));
      await page.setViewport({width:390,height:760});
      await navHost.evaluate(frame=>{frame.width='360';});
      await navHost.screenshot({path:join(SHOTS,'frame-draft-navigation-mobile.png')});
      await page.setViewport({width:1100,height:800});
      await navHost.evaluate(frame=>{frame.width='560';});
      await copyFrame.click('#missing-filter');
      const revealDrafts = await copyFrame.$('#show-all-drafts');
      check('filters that hide drafts offer a direct way to reveal all local drafts', !!revealDrafts &&
        await revealDrafts.evaluate(el=>!el.hidden && !el.disabled));
      if (revealDrafts) {
        await copyFrame.focus('#show-all-drafts');
        await navHost.screenshot({path:join(SHOTS,'frame-hidden-drafts-action.png')});
        await page.keyboard.press('Enter');
        check('Show all drafts removes only the filters that hide drafts and keeps both drafts unchanged', copyRequests===0 &&
          await copyFrame.$eval('#key-filter',el=>el.value==='') &&
          await copyFrame.$eval('#missing-filter',el=>el.getAttribute('aria-pressed')==='false') &&
          await copyFrame.$eval('#draft-filter',el=>el.getAttribute('aria-pressed')==='true' && el===document.activeElement) &&
          await copyFrame.$eval('#show-all-drafts',el=>el.hidden) &&
          await copyFrame.$eval(targetSearchRow,(row,text)=>!row.hidden && row.querySelector('textarea').value===text,draftText) &&
          await copyFrame.$eval(copySubtitle,row=>!row.hidden && row.querySelector('textarea').value===''));
        const navViewport = page.viewport();
        const navHeight = await navHost.evaluate(el=>{const old=el.height;el.height='820';return old;});
        await page.setViewport({...navViewport,height:880});
        await navHost.screenshot({path:join(SHOTS,'frame-reveal-all-drafts.png')});
        await page.setViewport(navViewport);
        await navHost.evaluate((el,height)=>{el.height=height;},navHeight);
        await copyFrame.click('#draft-filter');
      } else await copyFrame.click('#missing-filter');
    }
    await filterDrafts('menu.title');
    const visibleCopy = await copyFrame.$('#prepare-visible-draft-copy');
    check('a filtered view offers a draft copy limited to the visible match', !!visibleCopy &&
      await visibleCopy.evaluate(el=>!el.hidden && !el.disabled));
    if (visibleCopy) {
      await copyFrame.focus('#prepare-visible-draft-copy');
      await page.keyboard.press('Enter');
      const visibleSnapshot = await copyFrame.$eval('#draft-copy-text',el=>el.value);
      check('visible-only recovery copies the selected row and omits filtered-out draft text without a request',
        copyRequests===0 && JSON.parse(visibleSnapshot).drafts.length===1 &&
        JSON.parse(visibleSnapshot).drafts[0].key==='menu.title' && JSON.parse(visibleSnapshot).drafts[0].text===draftText &&
        await copyFrame.$eval('#draft-copy-hint',el=>el.textContent.includes('visible when prepared')));
      await filterDrafts('menu.subtitle');
      check('changing the filter does not silently swap the drafts already selected for the copy',
        await copyFrame.$eval('#draft-copy-text',(el,original)=>el.value===original,visibleSnapshot));
      await filterDrafts('menu.title');
      await changeDraft(copySubtitle,'Hidden draft change');
      check('editing an excluded draft does not make the visible snapshot stale',
        await copyFrame.$eval('#draft-copy-status',el=>el.textContent==='') &&
        await copyFrame.$eval('#draft-copy-text',(el,original)=>el.value===original,visibleSnapshot));
      await changeDraft(copySubtitle,'');
      await changeDraft(targetSearchRow,'New visible draft');
      check('editing an included draft marks the visible snapshot stale without changing its contents',
        await copyFrame.$eval('#draft-copy-status',el=>el.textContent.includes('out of date')) &&
        await copyFrame.$eval('#draft-copy-text',(el,original)=>el.value===original,visibleSnapshot));
      await changeDraft(targetSearchRow,draftText);
      await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-visible-draft-copy.png')});
      await copyFrame.click('#close-draft-copy');
      check('closing the visible draft copy returns focus to its own action',
        await copyFrame.$eval('#prepare-visible-draft-copy',el=>el===document.activeElement&&!el.hidden));
    }
    await copyFrame.focus('#prepare-draft-copy');
    await page.keyboard.press('Enter');
    const snapshot = await copyFrame.$eval('#draft-copy-text',el=>({value:el.value,selection:el.readOnly && el.selectionStart===0 &&
      el.selectionEnd===el.value.length && document.activeElement===el}));
    const parsed = JSON.parse(snapshot.value);
    check('draft copy contains both visible and filtered-out edits, including a blank draft, without sending anything',
      parsed.kind==='open-locale-in-context-draft-copy' && parsed.branch==='main' && parsed.locale==='he' &&
      parsed.drafts.length===2 && parsed.drafts.some(d=>d.key==='menu.title' && d.text===draftText) &&
      parsed.drafts.some(d=>d.key==='menu.subtitle' && d.text==='') && !snapshot.value.includes('Saved subtitle to clear') &&
      await copyFrame.$eval(copySubtitle,row=>row.hidden) && copyRequests===0 &&
      await page.evaluate(()=>!JSON.stringify(window.__received).includes('open-locale-in-context-draft-copy')));
    check('recovery copy is labelled and selected for manual keyboard copying',snapshot.selection &&
      await copyFrame.$eval('#draft-copy-panel',el=>el.textContent.includes('Not an import file') && el.textContent.includes('Nothing was saved')));
    const copyHost=await page.$('#ol');
    await copyHost.screenshot({path:join(SHOTS,'frame-draft-copy-desktop.png')});
    await changeDraft(targetSearchRow,'Newer draft text');
    check('changing a draft does not silently change the prepared copy',await copyFrame.$eval('#draft-copy-text',(el,original)=>el.value===original,snapshot.value));
    const copyWarning = ()=>copyFrame.evaluate(()=>document.querySelector('#draft-copy-status')?.textContent.trim() ?? '');
    check('an edited draft marks the unchanged recovery copy as out of date',
      (await copyWarning()).includes('This copy is out of date') && copyRequests===0 &&
      await copyFrame.$eval('#draft-copy-text',el=>el.getAttribute('aria-describedby')?.includes('draft-copy-status')));
    await page.setViewport({width:390,height:760});
    await copyHost.evaluate(frame=>{frame.width='360';});
    await copyFrame.focus('#draft-copy-text');
    await copyHost.screenshot({path:join(SHOTS,'frame-draft-copy-outdated-mobile.png')});
    await page.setViewport({width:1100,height:800});
    await copyHost.evaluate(frame=>{frame.width='560';});
    await changeDraft(targetSearchRow,draftText);
    check('restoring the exact captured draft values clears the outdated warning',await copyWarning()==='' &&
      await copyFrame.$eval('#draft-copy-text',(el,original)=>el.value===original,snapshot.value));
    await changeDraft(targetSearchRow,'Newer draft text');
    await copyFrame.click('#prepare-draft-copy');
    check('preparing again captures the latest draft without a request',copyRequests===0 &&
      await copyWarning()==='' && await copyFrame.$eval('#draft-copy-text',el=>JSON.parse(el.value).drafts.some(d=>d.text==='Newer draft text')));
    await page.setViewport({width:390,height:760});
    await copyHost.evaluate(frame=>{frame.width='360';});
    await copyHost.screenshot({path:join(SHOTS,'frame-draft-copy-mobile.png')});
    await page.setViewport({width:1100,height:800});
    await copyHost.evaluate(frame=>{frame.width='560';});
    await changeDraft(copySubtitle,'Saved subtitle to clear');
    await changeDraft(targetSearchRow,freshTargetTranslation);
    check('the open copy stays available but explains when no unsaved drafts remain',
      (await copyWarning()).includes('No unsaved drafts remain') && copyRequests===0 &&
      await copyFrame.$eval('#prepare-draft-copy',el=>el.disabled) &&
      await copyFrame.$eval('#draft-copy-text',el=>JSON.parse(el.value).drafts.length===2));
    await copyHost.screenshot({path:join(SHOTS,'frame-draft-copy-all-resolved-desktop.png')});
    await changeDraft(copySubtitle,'');
    await changeDraft(targetSearchRow,'Newer draft text');
    await copyFrame.click('#close-draft-copy');
    check('closing a recovery copy removes the snapshot but leaves the drafts and restores button focus',copyRequests===0 &&
      !await copyFrame.$('#draft-copy-text') && await copyFrame.$eval('#prepare-draft-copy',el=>document.activeElement===el) &&
      await copyFrame.$eval(`${targetSearchRow} textarea`,el=>el.value==='Newer draft text'));
    page.off('request',watchCopies);
    const refreshSaved = await copyFrame.$('#refresh-saved');
    check('the unlocked in-context frame offers a read-only saved translation refresh',!!refreshSaved);
    if (refreshSaved) {
      await copyFrame.click(`${targetSearchRow} .discard`);
      const newSavedTarget = 'Refreshed saved translation';
      await call(`/projects/${targetSearchProject}/keys/${targetSearchKey}/translations`,{jwt,method:'PUT',body:{locale:'he',value:newSavedTarget}});
      await call(`/projects/${targetSearchProject}/keys/${copyKey}/translations`,{jwt,method:'PUT',body:{locale:'he',value:'Changed subtitle on server'}});
      const queryCopyFrame = query=>copyFrame.$eval('#key-filter',(el,value)=>{
        el.value=value; el.dispatchEvent(new Event('input',{bubbles:true}));
      },query);
      const additionKey = (await call(`/projects/${targetSearchProject}/keys`, {jwt,method:'POST',body:{name:'menu.added'}})).json.id;
      await call(`/projects/${targetSearchProject}/keys/${additionKey}/translations`, {jwt,method:'PUT',body:{locale:'he',value:'Refreshed saved translation for new key'}});
      const additionRow = `li[data-key-id="${additionKey}"]`;
      await copyFrame.$eval(`${copySubtitle} textarea`, el=>{el.dataset.fixtureNode='keep';});
      await queryCopyFrame('refreshed saved translation');
      let savedRefreshReads=0, savedRefreshWrites=0;
      const watchRefreshSaved = req=>{
        if(!req.url().startsWith(`${API}/projects/${targetSearchProject}/`)) return;
        if(req.url().includes('/keys?') && req.method()==='GET') savedRefreshReads++;
        if(req.method()!=='GET') savedRefreshWrites++;
      };
      page.on('request',watchRefreshSaved);
      await copyFrame.focus('#refresh-saved');
      await page.keyboard.press('Enter');
      await copyFrame.waitForFunction(()=>document.querySelector('#saved-refresh-status')?.textContent.includes('No translations were saved.'),{timeout:8000});
      check('saved refresh rechecks the active search and updates only clean rows while preserving a hidden draft and its baseline',
        savedRefreshReads===1 && savedRefreshWrites===0 && await copyFrame.$eval(targetSearchRow,(row,value)=>!row.hidden && row.querySelector('textarea').value===value,newSavedTarget) &&
        await copyFrame.$eval(copySubtitle,row=>row.hidden && row.querySelector('textarea').value==='' && row.querySelector('textarea').defaultValue==='Saved subtitle to clear') &&
        await copyFrame.$eval('#saved-refresh-status',el=>el.textContent.includes('Left 1 row with local work unchanged.')) &&
        await copyFrame.$eval('#refresh-saved',el=>document.activeElement===el));
      const additionAvailable = !!await copyFrame.$(additionRow);
      check('saved refresh inserts new keys in order without replacing edited rows or changing the filter', additionAvailable &&
        await copyFrame.$eval(additionRow,row=>!row.hidden && row.querySelector('textarea').defaultValue==='Refreshed saved translation for new key') &&
        await copyFrame.$eval(`${copySubtitle} textarea`,el=>el.dataset.fixtureNode==='keep' && el.value==='' && el.defaultValue==='Saved subtitle to clear') &&
        await copyFrame.$eval('#key-filter',el=>el.value==='refreshed saved translation') && savedRefreshWrites===0 &&
        await copyFrame.$$eval('li[data-key-id] > code',keys=>keys.map(key=>key.textContent).join() === 'menu.added,menu.subtitle,menu.title') &&
        await copyFrame.$eval('#saved-refresh-status',el=>el.textContent.includes('Loaded 1 new key.')));
      page.off('request',watchRefreshSaved);
      await queryCopyFrame('');
      const refreshViewport = page.viewport();
      const refreshHeight = await copyHost.evaluate(frame=>{const old=frame.height;frame.height='900';return old;});
      await page.setViewport({...refreshViewport,height:940});
      await copyHost.screenshot({path:join(SHOTS,'frame-refresh-saved-new-key.png')});
      await page.setViewport(refreshViewport);
      await copyHost.evaluate((frame,height)=>{frame.height=height;},refreshHeight);
      await copyHost.screenshot({path:join(SHOTS,'frame-refresh-saved-translations.png')});
      const oldTargetRows = (await call(`/projects/${targetSearchProject}/keys`,{jwt})).json;
      let heldRefresh;
      const delayTargetRead = req=>{
        if(!heldRefresh && req.method()==='GET' && req.url().startsWith(`${API}/projects/${targetSearchProject}/keys?`)) {heldRefresh=req;return;}
        req.continue();
      };
      await page.setRequestInterception(true);
      page.on('request',delayTargetRead);
      await copyFrame.click('#refresh-saved');
      for(let n=0;n<60&&!heldRefresh;n++) await new Promise(r=>setTimeout(r,25));
      if(!heldRefresh) throw new Error('Saved-refresh key read did not start');
      await changeDraft(targetSearchRow,'Saved while the refresh was pending');
      await copyFrame.click(`${targetSearchRow} .save`);
      await copyFrame.waitForFunction(sel=>document.querySelector(sel+' .st')?.textContent==='Saved',{timeout:8000},targetSearchRow);
      await heldRefresh.respond({status:200,contentType:'application/json',body:JSON.stringify(oldTargetRows)});
      await copyFrame.waitForFunction(()=>document.querySelector('#saved-refresh-status')?.textContent.includes('No translations were saved.'),{timeout:8000});
      page.off('request',delayTargetRead);
      await page.setRequestInterception(false);
      check('an older refresh response never replaces a translation saved while the read was pending',
        await copyFrame.$eval(`${targetSearchRow} textarea`,el=>el.value==='Saved while the refresh was pending' && el.defaultValue===el.value) &&
        (await call(`/projects/${targetSearchProject}/keys`,{jwt})).json.find(k=>k.id===targetSearchKey)?.translations.some(t=>t.localeCode==='he' && t.value==='Saved while the refresh was pending'));
      await copyHost.evaluate(frame=>{frame.width='360';});
      await page.setViewport({width:390,height:760});
      await copyHost.screenshot({path:join(SHOTS,'frame-refresh-saved-mobile.png')});
      await page.setViewport({width:1100,height:800});
      await copyHost.evaluate(frame=>{frame.width='560';});
      const displayedBeforeRevocation = await copyFrame.$eval(`${targetSearchRow} textarea`,el=>el.value);
      await call(`/projects/${targetSearchProject}/keys/${targetSearchKey}/translations`,{jwt,method:'PUT',body:{locale:'he',value:'Fresh but no longer allowed'}});
      const revokedAddition = (await call(`/projects/${targetSearchProject}/keys`,{jwt,method:'POST',body:{name:'menu.after_revoke'}})).json.id;
      const readBeforeRevocation = (await call(`/projects/${targetSearchProject}/keys`,{jwt})).json;
      heldRefresh = null;
      await page.setRequestInterception(true);
      page.on('request',delayTargetRead);
      await copyFrame.click('#refresh-saved');
      for(let n=0;n<60&&!heldRefresh;n++) await new Promise(r=>setTimeout(r,25));
      if(!heldRefresh) throw new Error('Saved-refresh key read did not start for origin revocation');
      await call(`/projects/${targetSearchProject}`,{jwt,method:'PATCH',body:{embedOrigins:[]}});
      await heldRefresh.respond({status:200,contentType:'application/json',body:JSON.stringify(readBeforeRevocation)});
      await copyFrame.waitForSelector('#withdrawn');
      page.off('request',delayTargetRead);
      await page.setRequestInterception(false);
      check('saved refresh rechecks the allowlist after reading before applying text',
        !await copyFrame.$('#refresh-saved') && !await copyFrame.$(`li[data-key-id="${revokedAddition}"]`) &&
        await copyFrame.$eval('#withdrawn',el=>el.textContent.includes('no longer allowlisted')) &&
        await copyFrame.$eval(`${targetSearchRow} textarea`,(el,previous)=>el.value===previous,displayedBeforeRevocation) &&
        await copyFrame.$eval(`${copySubtitle} textarea`,el=>el.value==='' && el.defaultValue==='Saved subtitle to clear'));
    } else {
      await call(`/projects/${targetSearchProject}`,{jwt,method:'PATCH',body:{embedOrigins:[]}});
      await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
      await copyFrame.waitForSelector('#withdrawn');
    }
    check('a withdrawn host does not get a draft-copy control or snapshot',!await copyFrame.$('#prepare-draft-copy') && !await copyFrame.$('#draft-copy-text'));
  }

  const shortcutProject = (await call('/projects',{jwt,method:'POST',body:{name:'Keyboard save demo',slug:`shortcut-${Date.now()}`,baseLocale:'en',locales:['en','he']}})).json.id;
  const shortcutKey = (await call(`/projects/${shortcutProject}/keys`,{jwt,method:'POST',body:{name:'menu.greeting'}})).json.id;
  await call(`/projects/${shortcutProject}`,{jwt,method:'PATCH',body:{embedOrigins:[HOST1]}});
  await page.goto(`${HOST1}/?pid=${shortcutProject}&fq=${encodeURIComponent('?locale=he')}`,{waitUntil:'networkidle0'});
  const shortcutFrame = page.frames().find(f=>f.url().includes(`/embed/projects/${shortcutProject}`));
  const shortcutRow = `li[data-key-id="${shortcutKey}"]`;
  const shortcutInput = `${shortcutRow} textarea`;
  const pressSave = async (modifier,shift=false)=>{
    await page.keyboard.down(modifier);
    if(shift) await page.keyboard.down('Shift');
    await page.keyboard.press('Enter');
    if(shift) await page.keyboard.up('Shift');
    await page.keyboard.up(modifier);
  };
  await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
  await shortcutFrame.waitForFunction(sel=>!!document.querySelector(sel+' .save') && !document.querySelector(sel+' .save').disabled,{timeout:8000},shortcutRow);
  const keyHint = await shortcutFrame.$('#edit-shortcut');
  check('in-context editing announces the focused translation keyboard shortcut',!!keyHint &&
    await shortcutFrame.$eval(shortcutInput,el=>el.getAttribute('aria-describedby')?.includes('edit-shortcut')) &&
    await shortcutFrame.$eval(`${shortcutRow} .save`,el=>el.getAttribute('aria-keyshortcuts')==='Control+Enter Meta+Enter'));
  if(keyHint) {
    let shortcutWrites=0;
    const shortcutUrl=`${API}/projects/${shortcutProject}/keys/${shortcutKey}/translations`;
    const noteShortcutWrite = req=>{if(req.method()==='PUT' && req.url()===shortcutUrl) shortcutWrites++;};
    page.on('request',noteShortcutWrite);
    await shortcutFrame.focus(shortcutInput);
    await pressSave('Control');
    await shortcutFrame.type(shortcutInput,'First line');
    await page.keyboard.press('Enter');
    await shortcutFrame.type(shortcutInput,'Second line');
    for (const [isComposing,repeat,shiftKey,altKey] of [[true,false,false,false],[false,true,false,false],[false,false,false,true]]) {
      await shortcutFrame.$eval(shortcutInput,(el,fields)=>el.dispatchEvent(new KeyboardEvent('keydown',{
        key:'Enter',ctrlKey:true,cancelable:true,bubbles:true,isComposing:fields[0],repeat:fields[1],shiftKey:fields[2],altKey:fields[3],
      })),[isComposing,repeat,shiftKey,altKey]);
    }
    await page.waitForNetworkIdle({idleTime:400});
    check('plain Enter inserts a newline and clean rows, composition, repeats and other chords do not save',shortcutWrites===0 &&
      await shortcutFrame.$eval(shortcutInput,el=>el.value==='First line\nSecond line'));
    let heldShortcut;
    const holdShortcut = req=>{
      if(!heldShortcut && req.method()==='PUT' && req.url()===shortcutUrl){heldShortcut=req;return;}
      req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request',holdShortcut);
    await pressSave('Control');
    for(let n=0;n<60&&!heldShortcut;n++)await new Promise(r=>setTimeout(r,25));
    if(!heldShortcut)throw new Error('Keyboard save did not start');
    await pressSave('Meta');
    await heldShortcut.continue();
    await shortcutFrame.waitForFunction(sel=>document.querySelector(sel+' .st')?.textContent==='Saved',{timeout:8000},shortcutRow);
    page.off('request',holdShortcut);
    await page.setRequestInterception(false);
    const readShortcut = async ()=>(await call(`/projects/${shortcutProject}/keys`,{jwt})).json.find(k=>k.id===shortcutKey)?.translations.find(t=>t.localeCode==='he');
    check('Ctrl+Enter saves one focused draft, while a second chord during the save does not replay it',shortcutWrites===1 &&
      (await readShortcut())?.value==='First line\nSecond line' && await shortcutFrame.$eval(shortcutInput,el=>document.activeElement===el));
    const shortcutHost=await page.$('#ol');
    await shortcutHost.screenshot({path:join(SHOTS,'frame-keyboard-save-desktop.png')});
    await shortcutFrame.type(shortcutInput,' with more');
    await pressSave('Meta');
    await shortcutFrame.waitForFunction(sel=>document.querySelector(sel+' .st')?.textContent==='Saved',{timeout:8000},shortcutRow);
    check('Command+Enter saves the edited translation using the same route',shortcutWrites===2 && (await readShortcut())?.value==='First line\nSecond line with more');
    await call(`/projects/${shortcutProject}/keys/${shortcutKey}/translations`,{jwt,method:'PUT',body:{locale:'he',value:'A newer server value'}});
    await shortcutFrame.type(shortcutInput,' and a local draft');
    await pressSave('Control');
    await shortcutFrame.waitForSelector(`${shortcutRow} .conflict`,{visible:true});
    check('keyboard save announces a conflict, keeps the draft, and does not overwrite',shortcutWrites===3 &&
      await shortcutFrame.$eval(`${shortcutRow} .conflict-title`,el=>document.activeElement===el) &&
      await shortcutFrame.$eval(shortcutInput,el=>el.value.includes('a local draft')) && (await readShortcut())?.value==='A newer server value');
    await shortcutFrame.focus(shortcutInput);
    await pressSave('Meta');
    await page.waitForNetworkIdle({idleTime:400});
    check('a shortcut on an unresolved conflict does not retry or override the explicit choices',shortcutWrites===3 &&
      !!await shortcutFrame.$(`${shortcutRow} .conflict`) && (await readShortcut())?.value==='A newer server value');
    page.off('request',noteShortcutWrite);
    await shortcutHost.evaluate(frame=>{frame.width='360';frame.height='700';});
    await page.setViewport({width:390,height:760});
    await shortcutHost.screenshot({path:join(SHOTS,'frame-keyboard-save-mobile.png')});
    await page.setViewport({width:1100,height:800});
  }

  // A pending save can remove the navigation control that now has keyboard focus.
  await page.goto(`${HOST1}/?pid=${shortcutProject}&fq=${encodeURIComponent('?locale=he')}`,{waitUntil:'networkidle0'});
  const navFocusFrame = page.frames().find(f=>f.url().includes(`/embed/projects/${shortcutProject}`));
  await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
  await navFocusFrame.waitForFunction(()=>document.querySelector('#key-filter')?.disabled===false,{timeout:8000});
  const navFocusHost = await page.$('#ol');
  const navWriteUrl = `${API}/projects/${shortcutProject}/keys/${shortcutKey}/translations`;
  const saveWhileFocused = async (value, focusTarget) => {
    await navFocusFrame.focus(shortcutInput);
    await navFocusFrame.$eval(shortcutInput,(el,text)=>{
      el.value=text; el.dispatchEvent(new Event('input',{bubbles:true}));
    },value);
    let held;
    const holdWrite = req=>{
      if(!held && req.method()==='PUT' && req.url()===navWriteUrl){held=req;return;}
      req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request',holdWrite);
    await pressSave('Control');
    for(let n=0;n<60&&!held;n++)await new Promise(r=>setTimeout(r,25));
    if(!held)throw new Error('Draft navigation focus fixture did not start its save');
    await navFocusFrame.focus(focusTarget);
    if (!await navFocusFrame.$eval(focusTarget,el=>document.activeElement===el)) throw new Error('Draft navigation fixture could not move focus');
    if(focusTarget==='#next-draft') await navFocusHost.screenshot({path:join(SHOTS,'frame-draft-navigation-focus-pending.png')});
    await held.continue();
    await navFocusFrame.waitForFunction(sel=>document.querySelector(sel+' .st')?.textContent==='Saved',{timeout:8000},shortcutRow);
    page.off('request',holdWrite);
    await page.setRequestInterception(false);
  };
  await saveWhileFocused('Final wording for the welcome menu','#next-draft');
  check('losing the final draft during a save moves focus from navigation to search',
    await navFocusFrame.$eval('#draft-nav',el=>el.hidden) &&
    await navFocusFrame.$eval('#key-filter',el=>document.activeElement===el));
  await navFocusHost.evaluate(frame=>{frame.width='360';});
  await page.setViewport({width:390,height:760});
  await navFocusHost.screenshot({path:join(SHOTS,'frame-draft-navigation-focus-saved.png')});
  await page.setViewport({width:1100,height:800});
  await saveWhileFocused('Updated wording for the welcome menu','#missing-filter');
  check('losing the final draft does not move focus from an unrelated control',
    await navFocusFrame.$eval('#draft-nav',el=>el.hidden) &&
    await navFocusFrame.$eval('#missing-filter',el=>document.activeElement===el));

  const advanceRows = {};
  for (const name of ['advance.a','advance.b','advance.c']) {
    const {json} = await call(`/projects/${shortcutProject}/keys`,{jwt,method:'POST',body:{name}});
    advanceRows[name] = `li[data-key-id="${json.id}"]`;
  }
  await page.goto(`${HOST1}/?pid=${shortcutProject}&fq=${encodeURIComponent('?locale=he')}`,{waitUntil:'networkidle0'});
  const advanceFrame = page.frames().find(f=>f.url().includes(`/embed/projects/${shortcutProject}`));
  await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
  await advanceFrame.waitForFunction(()=>document.querySelector('#key-filter')?.disabled===false,{timeout:8000});
  let advanceWrites = 0;
  const watchAdvance = req=>{if(req.method()==='PUT'&&req.url().startsWith(`${API}/projects/${shortcutProject}/keys/`)) advanceWrites++;};
  page.on('request',watchAdvance);
  for (const [name,row] of Object.entries(advanceRows)) await advanceFrame.type(`${row} textarea`, 'Draft for '+name);
  await advanceFrame.click('#draft-filter');
  const activeDraft = `${advanceRows['advance.b']} textarea`;
  const nextDraft = `${advanceRows['advance.c']} textarea`;
  await advanceFrame.focus(activeDraft);
  await pressSave('Control',true);
  const savedAndMoved = await advanceFrame.waitForFunction((from,to)=>
    document.querySelector(from+' .st')?.textContent==='Saved' && document.activeElement===document.querySelector(to),
    {timeout:4500},advanceRows['advance.b'],nextDraft).then(()=>true).catch(error=>{if(error.name!=='TimeoutError') throw error; return false;});
  check('Shift with the save shortcut saves only the focused draft and moves to the next visible draft', savedAndMoved && advanceWrites===1 &&
    await advanceFrame.$eval(advanceRows['advance.b'],row=>row.hidden) &&
    await advanceFrame.$eval(nextDraft,el=>el.value==='Draft for advance.c' && el.defaultValue===''));
  if (savedAndMoved) {
    const advanceHost = await page.$('#ol');
    const advanceViewport = page.viewport();
    const advanceHeight = await advanceHost.evaluate(el=>{const old=el.height;el.height='820';return old;});
    await page.setViewport({...advanceViewport,height:880});
    await advanceHost.screenshot({path:join(SHOTS,'frame-keyboard-save-and-next.png')});
    await page.setViewport(advanceViewport);
    await advanceHost.evaluate((el,height)=>{el.height=height;},advanceHeight);
    let heldAdvance;
    const holdAdvance = req=>{
      if(!heldAdvance && req.method()==='PUT' && req.url().startsWith(`${API}/projects/${shortcutProject}/keys/`)) {heldAdvance=req;return;}
      req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request',holdAdvance);
    await pressSave('Meta',true);
    for(let n=0;n<60&&!heldAdvance;n++) await new Promise(r=>setTimeout(r,25));
    if(!heldAdvance) throw new Error('Save-and-next keyboard write did not start');
    await advanceFrame.focus('#key-filter');
    await heldAdvance.continue();
    await advanceFrame.waitForFunction(sel=>document.querySelector(sel+' .st')?.textContent==='Saved',{timeout:8000},advanceRows['advance.c']);
    page.off('request',holdAdvance);
    await page.setRequestInterception(false);
    check('a delayed save-and-next does not take focus back after someone moves to search',advanceWrites===2 &&
      await advanceFrame.$eval('#key-filter',el=>el===document.activeElement) &&
      await advanceFrame.$eval(`${advanceRows['advance.a']} textarea`,el=>el.value==='Draft for advance.a' && el.defaultValue===''));
    await advanceFrame.$eval(activeDraft,el=>{el.value='Another draft';el.dispatchEvent(new Event('input',{bubbles:true}));});
    const earlierDraft = `${advanceRows['advance.a']} textarea`;
    await advanceFrame.focus(earlierDraft);
    heldAdvance = null;
    await page.setRequestInterception(true);
    page.on('request',holdAdvance);
    await pressSave('Control',true);
    for(let n=0;n<60&&!heldAdvance;n++) await new Promise(r=>setTimeout(r,25));
    if(!heldAdvance) throw new Error('Second save-and-next fixture did not start');
    await advanceFrame.$eval(earlierDraft,el=>el.setSelectionRange(el.value.length,el.value.length));
    await advanceFrame.type(earlierDraft,' with newer edits');
    await heldAdvance.continue();
    await advanceFrame.waitForFunction(sel=>document.querySelector(sel+' .st')?.textContent.includes('Newer edits are not saved'),{timeout:8000},advanceRows['advance.a']);
    page.off('request',holdAdvance);
    await page.setRequestInterception(false);
    check('save-and-next keeps focus on a draft with newer edits that have not been saved',advanceWrites===3 &&
      await advanceFrame.$eval(earlierDraft,el=>el===document.activeElement && el.value==='Draft for advance.a with newer edits' &&
        el.defaultValue==='Draft for advance.a'));
  }
  page.off('request',watchAdvance);

  // A long ID with no line-break opportunities must not push controls offscreen.
  const longKeyName = 'checkout.selectedDeliveryWindowForOversizedSubscriptionRenewalBeforeTheNextLocalBusinessDayCloses';
  const longKey = await call(`/projects/${shortcutProject}/keys`,{jwt,method:'POST',body:{name:longKeyName}});
  if (longKey.status!==201 || !longKey.json?.id) throw new Error(`Long-key fixture could not create a key (${longKey.status})`);
  const longRow = `li[data-key-id="${longKey.json.id}"]`;
  await page.setViewport({width:360,height:800});
  await page.goto(`${HOST1}/?pid=${shortcutProject}&fq=${encodeURIComponent('?locale=he')}`,{waitUntil:'networkidle0'});
  const longHost=await page.$('#ol');
  await longHost.evaluate(el=>{el.width='320';el.height='720';});
  const longFrame = page.frames().find(f=>f.url().includes(`/embed/projects/${shortcutProject}`));
  await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
  await longFrame.waitForFunction(()=>document.querySelector('#key-filter')?.disabled===false,{timeout:8000});
  await longFrame.$eval('#key-filter',element=>{
    element.value='deliverywindow'; element.dispatchEvent(new Event('input',{bubbles:true}));
  });
  check('a long key wraps in the narrow frame without truncating the name or pushing editing controls offscreen',
    await longFrame.$eval(longRow,(row,name)=>{
      const key=row.querySelector('code');
      return !row.hidden && key.textContent===name && key.getBoundingClientRect().height > 25 &&
        [...row.querySelectorAll('code,textarea,.save')].every(el=>el.getBoundingClientRect().right<=document.documentElement.clientWidth) &&
        document.documentElement.scrollWidth===document.documentElement.clientWidth;
    },longKeyName));
  await longFrame.type(`${longRow} textarea`,'Deliver by the next business day');
  check('draft navigation wraps its full long key label inside the frame',await longFrame.$eval('#draft-nav-status',(status,name)=>
    status.textContent===`Draft 1 of 1: ${name}` && status.scrollWidth===status.clientWidth &&
    status.getBoundingClientRect().right<=document.documentElement.clientWidth,longKeyName));
  await longHost.screenshot({path:join(SHOTS,'frame-long-key-narrow.png')});
  await page.setViewport({width:1100,height:800});
  await longHost.evaluate(el=>{el.width='560';});
  await longHost.screenshot({path:join(SHOTS,'frame-long-key-desktop.png')});

  // ---- Part D: denied host (origin not on the allowlist) ----
  // An already-open empty branch can get its first keys without a page reload.
  const firstProject = (await call('/projects', { jwt, method:'POST', body:{
    name:'First branch keys', slug:`first-keys-${Date.now()}`, baseLocale:'en', locales:['en','fr'],
  } })).json.id;
  const firstBranch = (await call(`/projects/${firstProject}/branches`, { jwt, method:'POST', body:{name:'release'} })).json.id;
  await call(`/projects/${firstProject}/keys`, { jwt, method:'POST', body:{name:'main.only'} });
  await call(`/projects/${firstProject}`, { jwt, method:'PATCH', body:{embedOrigins:[HOST1]} });
  await page.goto(`${HOST1}/?pid=${firstProject}&fq=${encodeURIComponent('?branch=release&locale=fr')}`, {waitUntil:'networkidle0'});
  const firstFrame = page.frames().find(f=>f.url().includes(`/embed/projects/${firstProject}`));
  await firstFrame.waitForSelector('#locked');
  const emptyLocked = !await firstFrame.$('#refresh-saved');
  await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
  await firstFrame.waitForSelector('#locked',{hidden:true});
  const hasFirstCheck = !!await firstFrame.$('#refresh-saved');
  check('the connected empty branch offers a manual key check, never before the host connects', emptyLocked && hasFirstCheck &&
    await firstFrame.$eval('#refresh-saved',el=>el.textContent==='Check for keys') && !await firstFrame.$('li[data-key-id]'));
  if (hasFirstCheck) {
    const reads = [], writes = [];
    const trackEmptyProject = req => {
      if (req.url().startsWith(`${API}/projects/${firstProject}/keys`)) {
        if (req.method()==='GET') reads.push(req.url()); else writes.push(req.url());
      }
    };
    page.on('request',trackEmptyProject);
    await firstFrame.focus('#refresh-saved');
    await page.keyboard.press('Enter');
    await firstFrame.waitForFunction(()=>document.querySelector('#saved-refresh-status')?.textContent.includes('still empty'),{timeout:8000});
    check('checking an empty branch keeps the refresh action and its keyboard focus',
      await firstFrame.$eval('#refresh-saved',el=>el===document.activeElement && !el.disabled) && reads.length===1 && writes.length===0);
    await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-empty-branch-key-check.png')});
    const branchKey = (await call(`/projects/${firstProject}/keys`,{jwt,method:'POST',body:{name:'release.heading',branch:'release'}})).json.id;
    await call(`/projects/${firstProject}/keys/${branchKey}/translations`,{jwt,method:'PUT',body:{locale:'fr',value:'Bonjour'}});
    await page.keyboard.press('Enter');
    await firstFrame.waitForSelector('li[data-key-id]',{timeout:8000});
    const firstRows = await firstFrame.$$eval('li[data-key-id]',rows=>rows.map(row=>[row.dataset.keyId,row.querySelector('code').textContent,row.querySelector('textarea').defaultValue]));
    check('checking again loads only the requested branch and locale, without a reload or write',
      JSON.stringify(firstRows)===JSON.stringify([[branchKey,'release.heading','Bonjour']]) &&
      reads.length===2 && reads.every(url=>url.endsWith('/keys?branch=release')) && writes.length===0 &&
      await firstFrame.$eval('#key-filter',el=>el===document.activeElement) &&
      await firstFrame.$eval('#saved-refresh-status',el=>el.textContent==='Loaded 1 key. No translations were saved.'));
    await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-empty-branch-first-key.png')});
    await firstFrame.$eval('li[data-key-id] textarea',el=>{el.value='Bonjour à tous';el.dispatchEvent(new Event('input',{bubbles:true}));});
    await firstFrame.click('li[data-key-id] .save');
    await firstFrame.waitForFunction(()=>document.querySelector('li[data-key-id] .st')?.textContent==='Saved',{timeout:8000});
    check('a loaded first key has the saved baseline and writes only on explicit Save', writes.length===1 &&
      (await call(`/projects/${firstProject}/keys?branch=release`,{jwt})).json[0].translations.some(t=>t.localeCode==='fr' && t.value==='Bonjour à tous' && t.version===2));
    await page.addScriptTag({url:`${EMBED}/embed/host.js`});
    await page.evaluate(() => {
      const iframe = document.querySelector('#ol');
      const status = document.createElement('p');
      status.setAttribute('role','status');
      status.id = 'branch-embedding-state';
      status.textContent = 'Waiting for translation editor';
      iframe.before(status);
      window.__branchPauses = {frame:[], global:[]};
      iframe.addEventListener('ol:embed-frame',event=>{
        if(event.detail.type==='ol:pong') status.textContent='Translation editor ready';
        if(event.detail.type==='ol:paused') {
          window.__branchPauses.frame.push(event.detail);
          status.textContent='Translation editor paused: branch unavailable';
        }
      });
      window.addEventListener('ol:embed',event=>{if(event.detail.type==='ol:paused') window.__branchPauses.global.push(event.detail);});
      window.__branchHandle = OpenLocaleEmbed.init({iframe,clickRoot:false});
    });
    await page.waitForFunction(()=>window.__branchHandle.isReady(),{timeout:8000});
    await firstFrame.$eval('li[data-key-id] textarea',el=>{el.value='Draft from the deleted branch';el.dispatchEvent(new Event('input',{bubbles:true}));});
    const releaseRemoved = await call(`/projects/${firstProject}/branches/${firstBranch}`,{jwt,method:'DELETE'});
    await firstFrame.click('#refresh-saved');
    await firstFrame.waitForFunction(()=>{
      const branch=document.querySelector('#branch-unavailable');
      return (branch&&!branch.hidden) || document.querySelector('#saved-refresh-status')?.textContent.startsWith('Could not refresh');
    },{timeout:8000});
    const unavailable = await firstFrame.$('#branch-unavailable:not([hidden])');
    check('deleting the open branch pauses its rows without switching to main or losing its draft',
      releaseRemoved.status===200 && !!unavailable &&
      await unavailable.evaluate(el=>el.textContent.includes('release') && el.textContent.includes('no longer available')) &&
      await firstFrame.$eval('li[data-key-id]',row=>row.querySelector('textarea').value==='Draft from the deleted branch' &&
        row.querySelector('textarea').readOnly && row.querySelector('.save').disabled) && writes.length===1 &&
      reads.length===3 && reads.every(url=>url.endsWith('/keys?branch=release')));
    if(unavailable) {
      const pauseDelivered = await page.waitForFunction(()=>window.__branchPauses.frame.length>0,{timeout:1200})
        .then(()=>true).catch(error=>{if(error.name!=='TimeoutError') throw error;return false;});
      check('an unavailable branch clears host SDK readiness and reports a single data-minimal pause',pauseDelivered &&
        await page.evaluate(()=>!window.__branchHandle.isReady() &&
          document.querySelector('#branch-embedding-state').textContent==='Translation editor paused: branch unavailable' &&
          [window.__branchPauses.frame,window.__branchPauses.global].every(events=>events.length===1 &&
            Object.keys(events[0]).sort().join()==='reason,source,type' && events[0].reason==='branch-unavailable')));
      await firstFrame.click('#prepare-draft-copy');
      check('a draft from an unavailable branch can still be copied locally without a new write',writes.length===1 &&
        await firstFrame.$eval('#draft-copy-text',el=>JSON.parse(el.value).drafts.some(d=>d.key==='release.heading' && d.text==='Draft from the deleted branch')));
      await firstFrame.click('#close-draft-copy');
      await (await page.$('#ol')).screenshot({path:join(SHOTS,'frame-deleted-branch-draft-paused.png')});
      await page.screenshot({path:join(SHOTS,'host-editor-branch-paused.png')});
      await call(`/projects/${firstProject}/branches`,{jwt,method:'POST',body:{name:'release'}});
      const recreatedKey = (await call(`/projects/${firstProject}/keys`,{jwt,method:'POST',body:{name:'release.heading',branch:'release'}})).json.id;
      await page.evaluate(()=>window.__branchHandle.destroy());
      const liveProjectRead = page.waitForResponse(res=>res.url()===`${API}/projects/${firstProject}`,{timeout:8000});
      await page.evaluate(()=>{
        window.__received.length=0;
        window.__send({source:'open-locale-host',type:'ol:ping'});
      });
      await liveProjectRead;
      const staleReply = await page.waitForFunction(()=>window.__received.some(r=>r.data?.type==='ol:pong'),{timeout:600})
        .then(()=>true).catch(error=>{if(error.name!=='TimeoutError') throw error;return false;});
      check('recreating the branch name does not reactivate its old frame or report stale keys as ready', !staleReply &&
        !await firstFrame.$(`li[data-key-id="${recreatedKey}"]`) &&
        !await firstFrame.$('#refresh-saved:not([hidden])') && !await firstFrame.$('#edit-shortcut:not([hidden])') &&
        await firstFrame.$eval('li[data-key-id] .save',el=>el.disabled) && writes.length===1 && reads.length===3);
    }
  const textMapResult = await page.evaluate(() => {
    const value = 'Welcome back to the host page';
    const host = document.createElement('div');
    host.id = 'text-map-fixture';
    const make = (tag, text, attrs = {}) => { const el = document.createElement(tag); el.textContent = text; for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v); return el; };
    const exact = make('p', value);
    const padded = make('p', `  ${value}  `);
    const mixed = make('p', '');
    const bold = document.createElement('b');
    bold.textContent = value;
    mixed.append(bold);
    const taken = make('p', value, { 'data-ol-key': 'existing.key' });
    host.append(exact, padded, mixed, taken);
    document.body.appendChild(host);
    const iframe = document.querySelector('#ol');
    let refused = '';
    try { OpenLocaleEmbed.init({ iframe, textMap: { 'dup.one': value, 'dup.two': value } }); } catch (e) { refused = e.message; }
    OpenLocaleEmbed.init({ iframe, clickRoot: false, markKeys: true, textMap: { 'hero.title': value } });
    return {
      exact: exact.getAttribute('data-ol-key'), padded: padded.getAttribute('data-ol-key'),
      mixed: mixed.getAttribute('data-ol-key'), inner: bold.getAttribute('data-ol-key'), taken: taken.getAttribute('data-ol-key'),
      refused, marked: document.querySelectorAll('#text-map-fixture [data-ol-key]').length,
      styled: !!document.getElementById('ol-host-marks'),
    };
  });
  check('host text map marks whole-text elements only and refuses duplicate texts',
    textMapResult.exact === 'hero.title' && textMapResult.padded === 'hero.title' && textMapResult.mixed === null &&
    textMapResult.taken === 'existing.key' && textMapResult.inner === 'hero.title' && textMapResult.refused.includes('textMap') &&
    textMapResult.marked === 4 && textMapResult.styled, JSON.stringify(textMapResult));
  await page.$eval('#text-map-fixture', el => el.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: join(SHOTS, 'host-text-map.png') });
  const discProject = (await call('/projects', { jwt, method: 'POST', body: { name: 'Discovery fixture', slug: `discovery-${Date.now()}`, locales: ['en', 'fr'] } })).json.id;
  const discKey = (await call(`/projects/${discProject}/keys`, { jwt, method: 'POST', body: { name: 'home.welcome' } })).json.id;
  await call(`/projects/${discProject}/keys/${discKey}/translations`, { jwt, method: 'PUT', body: { locale: 'fr', value: 'Welcome back to the host page', expectedVersion: 0 } });
  // A key with only a base-locale value: a page rendered in fr would show this
  // text untranslated, and discovery must still name its key.
  const baseKey = (await call(`/projects/${discProject}/keys`, { jwt, method: 'POST', body: { name: 'home.tagline' } })).json.id;
  await call(`/projects/${discProject}/keys/${baseKey}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'Made for the base locale', expectedVersion: 0 } });
  await call(`/projects/${discProject}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  await page.goto(`${HOST1}/?pid=${discProject}&fq=${encodeURIComponent('?locale=fr')}`, { waitUntil: 'networkidle0' });
  const discFrame = page.frames().find(f => f.url().includes(`/embed/projects/${discProject}`));
  const discFrameReady = await discFrame.waitForFunction(() => !!document.querySelector('li[data-key-id]'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  await page.addScriptTag({ url: `${EMBED}/embed/host.js` });
  const discStarted = await page.evaluate(() => {
    const fixture = document.createElement('p');
    fixture.id = 'discovery-fixture';
    fixture.textContent = 'Welcome back to the host page';
    document.body.appendChild(fixture);
    const handle = OpenLocaleEmbed.init({ iframe: document.querySelector('#ol'), discover: true, markKeys: true });
    window.__discoveryHandle = handle;
    return !!handle && handle.discoverText !== undefined;
  });
  const discMarked = await page.waitForFunction(() => document.querySelector('#discovery-fixture')?.getAttribute('data-ol-key') === 'home.welcome', { timeout: 8000 })
    .then(() => true).catch(() => false);
  const discReplies = await page.evaluate(() => (window.__received || []).filter(r => r.data?.type === 'ol:discovered').length);
  check('discovery marks page text the frame reports as a saved translation', discStarted && discFrameReady && discMarked && discReplies > 0,
    JSON.stringify({ discStarted, discMarked, discReplies }));
  await page.screenshot({ path: join(SHOTS, 'host-discovery.png') });
  await page.evaluate(() => {
    const stale = document.createElement('p');
    stale.id = 'stale-fixture';
    stale.textContent = 'Text for a deleted key';
    stale.setAttribute('data-ol-key', 'gone.key');
    document.body.appendChild(stale);
    window.__missingEvents = [];
    stale.addEventListener('ol-key-missing', (event) => window.__missingEvents.push(event.detail && event.detail.key));
    document.head.insertAdjacentHTML('beforeend', '<style>[data-ol-missing]{outline:2px solid #b91c1c;outline-offset:2px}</style>');
  });
  await page.click('#stale-fixture');
  const missingMarked = await page.waitForFunction(() => document.querySelector('#stale-fixture')?.getAttribute('data-ol-missing') === 'true', { timeout: 8000 })
    .then(() => true).catch(() => false);
  const missingEvents = await page.evaluate(() => window.__missingEvents.slice());
  await page.click('#discovery-fixture');
  await page.waitForFunction(() => document.querySelector('#discovery-fixture')?.hasAttribute('data-ol-missing') === false, { timeout: 8000 }).catch(() => {});
  const foundCleared = await page.evaluate(() => !document.querySelector('#discovery-fixture')?.hasAttribute('data-ol-missing'));
  await page.screenshot({ path: join(SHOTS, 'host-key-missing.png') });
  check('a click on a key that no longer exists marks the element and tells the host',
    missingMarked && missingEvents.length === 1 && missingEvents[0] === 'gone.key' && foundCleared,
    JSON.stringify({ missingMarked, missingEvents, foundCleared }));
  await page.evaluate(() => {
    const clicked = document.createElement('p');
    clicked.id = 'reveal-base-fixture';
    clicked.textContent = 'Made for the base locale';
    document.body.appendChild(clicked);
  });
  await page.click('#reveal-base-fixture');
  const baseRevealed = await page.waitForFunction(() => document.querySelector('#reveal-base-fixture')?.getAttribute('data-ol-key') === 'home.tagline', { timeout: 8000 })
    .then(() => true).catch(() => false);
  check('a click on base-locale page text opens the key it belongs to', baseRevealed, JSON.stringify({ baseRevealed }));
  await page.evaluate(() => {
    const fixture = document.createElement('p');
    fixture.id = 'base-fixture';
    fixture.textContent = 'Made for the base locale';
    document.body.appendChild(fixture);
    window.__discoveryHandle.discoverText();
  });
  const baseMarked = await page.waitForFunction(() => document.querySelector('#base-fixture')?.getAttribute('data-ol-key') === 'home.tagline', { timeout: 8000 })
    .then(() => true).catch(() => false);
  check('discovery also names the key when the page shows base-locale text', baseMarked, JSON.stringify({ baseMarked }));
  await page.screenshot({ path: join(SHOTS, 'host-discovery-base.png') });
  await page.evaluate(() => {
    const fixture = document.createElement('p');
    fixture.id = 'reveal-fixture';
    fixture.textContent = 'Welcome back to the host page';
    document.body.appendChild(fixture);
  });
  await page.click('#reveal-fixture');
  const revealSelected = await discFrame.waitForFunction(() => !!document.querySelector('li.hl'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const revealMarked = await page.waitForFunction(() => document.querySelector('#reveal-fixture')?.getAttribute('data-ol-key') === 'home.welcome', { timeout: 8000 })
    .then(() => true).catch(() => false);
  const revealRow = await discFrame.$eval('li.hl code', el => el.textContent).catch(() => '');
  const revealStatus = await discFrame.$eval('#host-selection-status', el => el.textContent).catch(() => '');
  check('clicking page text with no key selects its matching saved translation', revealSelected && revealMarked &&
    revealRow === 'home.welcome' && revealStatus.includes('Selected from host page: home.welcome'),
    JSON.stringify({ revealSelected, revealMarked, revealRow, revealStatus }));
  await page.screenshot({ path: join(SHOTS, 'host-reveal.png') });
  await page.evaluate((src) => {
    const frame = document.createElement('iframe');
    frame.id = 'overlay';
    frame.src = src;
    frame.style.cssText = 'position:fixed;left:20px;top:20px;width:420px;height:330px;border:1px solid #111;background:#fff;z-index:9';
    document.body.appendChild(frame);
    frame.addEventListener('load', () => frame.contentWindow.postMessage({ source: 'open-locale-host', type: 'ol:overlay-hello' }, new URL(src).origin));
  }, `${EMBED}/embed/overlay/${discProject}?key=home.welcome&locale=fr`);
  let overlayFrame = null;
  for (let i = 0; i < 40 && !overlayFrame; i++) {
    overlayFrame = page.frames().find(f => f.url().includes('/embed/overlay/')) || null;
    if (!overlayFrame) await new Promise(r => setTimeout(r, 250));
  }
  await overlayFrame.waitForSelector('#v', { timeout: 8000 });
  await overlayFrame.$eval('#v', el => { el.value = 'Overlay edit'; });
  await overlayFrame.click('#s');
  const overlaySavedSeen = await page.waitForFunction(() => (window.__received || []).some(r => r.data?.type === 'ol:overlay-saved'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const overlaySaved = await page.evaluate(() => (window.__received || []).filter(r => r.data?.type === 'ol:overlay-saved').map(r => r.data));
  const rowOf = async () => (await call(`/projects/${discProject}/keys`, { jwt })).json.find(k => k.id === discKey)?.translations?.find(t => t.localeCode === 'fr');
  const overlayRow = await rowOf();
  check('the overlay saves from its own frame and reports the saved text', overlaySavedSeen && overlaySaved.length === 1 &&
    overlaySaved[0].key === 'home.welcome' && overlaySaved[0].text === 'Overlay edit' && overlayRow?.value === 'Overlay edit',
    JSON.stringify({ overlaySaved, value: overlayRow?.value }));
  await page.screenshot({ path: join(SHOTS, 'host-overlay.png') });
  await overlayFrame.$eval('#v', el => { el.value = 'Second edit'; });
  await call(`/projects/${discProject}/keys/${discKey}/translations`, { jwt, method: 'PUT', body: { locale: 'fr', value: 'changed elsewhere', expectedVersion: overlayRow.version } });
  await overlayFrame.click('#s');
  const conflictShown = await overlayFrame.waitForFunction(() => document.querySelector('.error')?.textContent.includes('changed elsewhere'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const afterConflict = await rowOf();
  check('a stale overlay save is refused and says the text changed elsewhere', conflictShown && afterConflict?.value === 'changed elsewhere',
    JSON.stringify({ conflictShown, value: afterConflict?.value }));
  const conflictDraft = await overlayFrame.$eval('#v', el => el.value).catch(() => null);
  const conflictButtons = await overlayFrame.evaluate(() => ['#o', '#k'].filter((s) => !!document.querySelector(s)));
  check('a refused save keeps the typed text and offers overwrite or keep-latest',
    conflictDraft === 'Second edit' && conflictButtons.length === 2,
    JSON.stringify({ conflictDraft, conflictButtons }));
  await page.screenshot({ path: join(SHOTS, 'host-overlay-conflict.png') });
  await overlayFrame.evaluate(() => document.querySelector('#o').click());
  const overwritten = await overlayFrame.waitForFunction(() => document.querySelector('#st')?.textContent === 'Saved', { timeout: 8000 })
    .then(() => true).catch(() => false);
  const afterOverwrite = await rowOf();
  check('overwrite with mine writes the kept draft over the newer server text',
    overwritten && afterOverwrite?.value === 'Second edit',
    JSON.stringify({ overwritten, value: afterOverwrite?.value }));
  await page.evaluate(() => {
    const stale = document.querySelector('#overlay');
    if (stale) stale.remove();
    window.__overlayHandle = OpenLocaleEmbed.init({ iframe: document.querySelector('#ol'), discover: true, overlay: true });
  });
  await page.click('#reveal-fixture');
  const overlayOpened = await page.waitForFunction(() => !!document.querySelector('#ol-overlay'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const overlayPlacement = await page.evaluate(() => {
    const frame = document.querySelector('#ol-overlay');
    if (!frame) return null;
    const f = frame.getBoundingClientRect(), t = document.querySelector('#reveal-fixture').getBoundingClientRect();
    return {
      below: Math.round(f.top) >= Math.round(t.bottom),
      above: Math.round(f.bottom) <= Math.round(t.top),
      inView: f.top >= 0 && f.bottom <= window.innerHeight && f.left >= 0 && f.right <= window.innerWidth,
      width: Math.round(f.width),
      title: frame.getAttribute('title'),
    };
  });
  await page.screenshot({ path: join(SHOTS, 'host-overlay-placed.png') });
  let placedFrame = null;
  for (let i = 0; i < 40 && !placedFrame; i++) {
    placedFrame = page.frames().find(f => f.url().includes('/embed/overlay/') && f.url().includes('key=home.welcome')) || null;
    if (!placedFrame) await new Promise(r => setTimeout(r, 250));
  }
  await placedFrame.waitForSelector('#v', { timeout: 8000 });
  await new Promise(r => setTimeout(r, 300));
  // The host sizes the frame from the overlay's own height report, so the frame
  // must never clip its own content.
  const placementClipped = await placedFrame.evaluate(() => document.body.scrollHeight > window.innerHeight + 1).catch(() => true);
  const placedFit = await placedFrame.evaluate(() => ({ client: document.documentElement.clientHeight, scroll: document.body.scrollHeight })).catch(() => null);
  const focusInField = await placedFrame.evaluate(() => document.activeElement?.id === 'v').catch(() => false);
  await page.screenshot({ path: join(SHOTS, 'host-overlay-focus.png') });
  await placedFrame.evaluate(() => {
    document.querySelector('#v').value = 'Inline edit';
    document.querySelector('#s').click();
  });
  const closedAfterSave = await page.waitForFunction(() => !document.querySelector('#ol-overlay'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const hostText = await page.$eval('#reveal-fixture', el => el.textContent);
  const focusBack = await page.evaluate(() => document.activeElement?.id === 'reveal-fixture');
  const inlineRow = await rowOf();
  check('a click opens the overlay over the element and its save updates the page text', overlayOpened && overlayPlacement &&
    (overlayPlacement.below || overlayPlacement.above) && overlayPlacement.inView &&
    overlayPlacement.title === 'Edit home.welcome' && closedAfterSave && !placementClipped && placedFit && Math.abs(placedFit.client - placedFit.scroll) <= 2 &&
    focusInField && focusBack &&
    hostText === 'Inline edit' && inlineRow?.value === 'Inline edit',
    JSON.stringify({ overlayOpened, overlayPlacement, closedAfterSave, placementClipped, placedFit, focusInField, focusBack, hostText, value: inlineRow?.value }));
  await page.screenshot({ path: join(SHOTS, 'host-inline-edit.png') });
  await page.click('#reveal-fixture');
  await page.waitForFunction(() => !!document.querySelector('#ol-overlay'), { timeout: 8000 }).catch(() => {});
  let cancelFrame = null;
  for (let i = 0; i < 40 && !cancelFrame; i++) {
    cancelFrame = page.frames().find(f => f.url().includes('/embed/overlay/') && f.url().includes('key=home.welcome')) || null;
    if (!cancelFrame) await new Promise(r => setTimeout(r, 250));
  }
  await cancelFrame.waitForSelector('#c', { timeout: 8000 });
  // The handshake reloads the frame once, which detaches cached handles; click
  // through the document instead of through an element handle.
  let cancelClicked = false;
  for (let i = 0; i < 40 && !cancelClicked; i++) {
    cancelClicked = await cancelFrame.evaluate(() => {
      const button = document.querySelector('#c');
      if (!button) return false;
      button.click();
      return true;
    }).catch(() => false);
    if (!cancelClicked) await new Promise(r => setTimeout(r, 150));
  }
  const cancelled = await page.waitForFunction(() => !document.querySelector('#ol-overlay'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const afterCancelText = await page.$eval('#reveal-fixture', el => el.textContent);
  check('cancelling the overlay closes it without touching the page text', cancelled && afterCancelText === 'Inline edit',
    JSON.stringify({ cancelled, afterCancelText }));

  // Open in editor hands the same key to the editor frame.
  await page.click('#reveal-fixture');
  await page.waitForFunction(() => !!document.querySelector('#ol-overlay'), { timeout: 8000 }).catch(() => {});
  let editorFrame = null;
  for (let i = 0; i < 40 && !editorFrame; i++) {
    const open = page.frames().filter(f => f.url().includes('/embed/overlay/'));
    editorFrame = open[open.length - 1] || null;
    if (!editorFrame) await new Promise(r => setTimeout(r, 250));
  }
  const editorButton = await editorFrame.waitForSelector('#e', { timeout: 8000 }).then(() => true).catch(() => false);
  await editorFrame.evaluate(() => document.querySelector('#e').click());
  const editorClosed = await page.waitForFunction(() => !document.querySelector('#ol-overlay'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const editorSelected = await discFrame.waitForFunction(() => document.querySelector('li.hl code')?.textContent === 'home.welcome', { timeout: 8000 })
    .then(() => true).catch(() => false);
  check('Open in editor closes the overlay and selects the same key in the editor',
    editorButton && editorClosed && editorSelected, JSON.stringify({ editorButton, editorClosed, editorSelected }));

  // Stepping to the next key on the page edits a different element.
  await page.click('#reveal-fixture');
  await page.waitForFunction(() => !!document.querySelector('#ol-overlay'), { timeout: 8000 }).catch(() => {});
  let nextFrame = null;
  for (let i = 0; i < 40 && !nextFrame; i++) {
    const open = page.frames().filter(f => f.url().includes('/embed/overlay/'));
    nextFrame = open[open.length - 1] || null;
    if (!nextFrame) await new Promise(r => setTimeout(r, 250));
  }
  const nextButtonReady = await nextFrame.waitForSelector('#n', { timeout: 8000 }).then(() => true).catch(() => false);
  const firstKey = nextButtonReady ? await nextFrame.$eval('.key', el => el.textContent) : null;
  for (let step = 0; step < 4; step++) {
    if (await nextFrame.$eval('.key', el => el.textContent) === 'home.tagline') break;
    await nextFrame.evaluate(() => document.querySelector('#n').click());
    await new Promise(r => setTimeout(r, 400));
  }
  const steppedTo = await nextFrame.$eval('.key', el => el.textContent).then(t => t === 'home.tagline').catch(() => false);
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: join(SHOTS, 'host-overlay-next-key.png') });
  await nextFrame.evaluate(() => {
    document.querySelector('#v').value = 'Tagline von der Seite';
    document.querySelector('#s').click();
  });
  const steppedClosed = await page.waitForFunction(() => !document.querySelector('#ol-overlay'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const taglineText = await page.$eval('#reveal-base-fixture', el => el.textContent);
  const taglineRow = (await call(`/projects/${discProject}/keys`, { jwt })).json
    .find(k => k.id === baseKey)?.translations?.find(t => t.localeCode === 'fr')?.value;
  const welcomeKept = await page.$eval('#reveal-fixture', el => el.textContent);
  check('Next key moves the overlay to another key on the page and writes its element',
    nextButtonReady && firstKey === 'home.welcome' && steppedTo && steppedClosed && taglineText === 'Tagline von der Seite' &&
    taglineRow === 'Tagline von der Seite' && welcomeKept === 'Inline edit',
    JSON.stringify({ firstKey, steppedTo, steppedClosed, taglineText, taglineRow, welcomeKept }));

  // Panel mode: every keyed element on the page in one list inside the frame.
  await page.click('#reveal-fixture');
  await page.waitForFunction(() => !!document.querySelector('#ol-overlay'), { timeout: 8000 }).catch(() => {});
  let panelFrame = null;
  for (let i = 0; i < 40 && !panelFrame; i++) {
    const open = page.frames().filter(f => f.url().includes('/embed/overlay/'));
    panelFrame = open[open.length - 1] || null;
    if (!panelFrame) await new Promise(r => setTimeout(r, 250));
  }
  const listReady = await panelFrame.waitForSelector('#list', { timeout: 8000 }).then(() => true).catch(() => false);
  await panelFrame.evaluate(() => document.querySelector('#list').click());
  const panelReady = await panelFrame.waitForSelector('#kl .ol-key', { timeout: 8000 }).then(() => true).catch(() => false);
  const panelRows = panelReady
    ? await panelFrame.$$eval('#kl .ol-key', els => els.map(e => ({ key: e.getAttribute('data-key'), text: e.textContent })))
    : [];
  const taglineShown = panelRows.some(r => r.key === 'home.tagline' && r.text.includes('Tagline von der Seite'));
  await page.screenshot({ path: join(SHOTS, 'host-overlay-panel.png') });
  check('the overlay panel lists the page keys with their saved text',
    listReady && panelReady && panelRows.length >= 2 && taglineShown, JSON.stringify({ listReady, panelRows }));

  await panelFrame.evaluate(() => {
    const row = [...document.querySelectorAll('#kl .ol-key')].find(e => e.getAttribute('data-key') === 'home.welcome');
    row.click();
  });
  await panelFrame.waitForSelector('#v', { timeout: 8000 }).catch(() => {});
  const panelKey = await panelFrame.$eval('.key', el => el.textContent).catch(() => null);
  const panelValue = await panelFrame.$eval('#v', el => el.value).catch(() => null);
  await panelFrame.evaluate(() => { document.querySelector('#v').value = 'Panel edit'; document.querySelector('#s').click(); });
  const panelClosed = await page.waitForFunction(() => !document.querySelector('#ol-overlay'), { timeout: 8000 }).then(() => true).catch(() => false);
  const panelText = await page.$eval('#reveal-fixture', el => el.textContent);
  check('a panel row opens that key and saves it back to the page',
    panelRows.some(r => r.key === 'home.welcome') && panelKey === 'home.welcome' && panelValue === 'Inline edit' &&
    panelClosed && panelText === 'Panel edit',
    JSON.stringify({ panelKey, panelValue, panelClosed, panelText }));

  // The overlay's own picker saves a different locale and never paints the page.
  await call(`/projects/${discProject}/locales`, { jwt, method: 'POST', body: { code: 'de' } });
  const enRow = (await call(`/projects/${discProject}/keys`, { jwt })).json
    .find(k => k.id === discKey)?.translations?.find(t => t.localeCode === 'en');
  await call(`/projects/${discProject}/keys/${discKey}/translations`, { jwt, method: 'PUT',
    body: { locale: 'en', value: 'Welcome back to the host page', expectedVersion: enRow?.version || 0 } });
  const beforeSwitchText = await page.$eval('#reveal-fixture', el => el.textContent);
  await page.click('#reveal-fixture');
  await page.waitForFunction(() => !!document.querySelector('#ol-overlay'), { timeout: 8000 }).catch(() => {});
  let switchFrame = null;
  for (let i = 0; i < 40 && !switchFrame; i++) {
    const open = page.frames().filter(f => f.url().includes('/embed/overlay/'));
    switchFrame = open[open.length - 1] || null;
    if (!switchFrame) await new Promise(r => setTimeout(r, 250));
  }
  await switchFrame.waitForSelector('#l', { timeout: 8000 });
  const pickerCodes = await switchFrame.$$eval('#l option', els => els.map(e => e.value));
  const sourceShown = await switchFrame.$eval('#src', el => el.textContent).catch(() => null);
  check('the overlay shows the key text in the base locale for context',
    sourceShown === 'Welcome back to the host page' && pickerCodes.includes('en'),
    JSON.stringify({ sourceShown, pickerCodes }));
  await switchFrame.evaluate(() => {
    const picker = document.querySelector('#l');
    picker.value = 'de';
    picker.dispatchEvent(new Event('change'));
  });
  const switched = await switchFrame.waitForFunction(() => document.querySelector('#l')?.value === 'de' &&
    document.querySelector('#v') && !document.querySelector('.error'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  await new Promise(r => setTimeout(r, 400));
  await page.screenshot({ path: join(SHOTS, 'host-overlay-locale-open.png') });
  await switchFrame.evaluate(() => {
    document.querySelector('#v').value = 'Hallo von der Seite';
  });
  await switchFrame.click('#v');
  await page.keyboard.down('Control');
  await page.keyboard.press('Enter');
  await page.keyboard.up('Control');
  const closedAfterSwitch = await page.waitForFunction(() => !document.querySelector('#ol-overlay'), { timeout: 8000 })
    .then(() => true).catch(() => false);
  const afterSwitchText = await page.$eval('#reveal-fixture', el => el.textContent);
  const deValue = (await call(`/projects/${discProject}/keys`, { jwt })).json
    .find(k => k.id === discKey)?.translations?.find(t => t.localeCode === 'de')?.value;
  check('the overlay picker saves another locale and leaves the page text alone', switched && closedAfterSwitch &&
    pickerCodes.includes('de') && pickerCodes.includes('fr') && afterSwitchText === beforeSwitchText && deValue === 'Hallo von der Seite',
    JSON.stringify({ switched, closedAfterSwitch, pickerCodes, beforeSwitchText, afterSwitchText, deValue }));
  await page.screenshot({ path: join(SHOTS, 'host-overlay-locale.png') });



    page.off('request',trackEmptyProject);
  }

  const HOST2 = 'http://127.0.0.1:4902';
  await call(`/projects/${pidB}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  host2 = createServer((req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(hostPage(pidB, '?locale=de')); });
  await new Promise((r) => host2.listen(4902, r));
  await page.goto(`${HOST2}/`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 3000));
  const frameC = page.frames().find((f) => f.url().includes(`/embed/projects/${pidB}`));
  check('denied host: CSP frame-ancestors blocks the frame from loading at all', !frameC);
  await page.evaluate(() => window.__send({ source: 'open-locale-host', type: 'ol:ping' }));
  await new Promise((r) => setTimeout(r, 1200));
  check('denied host handshake gets no pong', await page.evaluate(() => window.__received.filter((r) => r.data && r.data.type === 'ol:pong').length === 0));
  check('denied host caused no writes', (await trB()).version === 2);
} catch (err) {
  // embedded-postgres can reject with `undefined` when the postmaster dies at
  // startup; through an async finally that exception exits 0 SILENTLY. Catch
  // and exit deterministically instead.
  console.error('SUITE INCOMPLETE:', err);
  process.exit(1);
} finally {
  if (browser) await browser.close().catch(() => {});
  if (host1) host1.close();
  if (host2) host2.close();
  if (api) api.kill('SIGTERM');
  await pg.stop();
  rmSync(dataDir, { recursive: true, force: true });
}
console.log(failures ? `incontext-edit: ${failures} FAILURES` : 'incontext-edit pass complete');
process.exit(failures ? 1 : 0);
