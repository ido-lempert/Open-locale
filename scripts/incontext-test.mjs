// In-context embed boundary tests, second slice: the embed shell is served by
// the API with a per-project CSP frame-ancestors policy, and the frame
// enforces source/origin/schema checks on every message. Real PostgreSQL,
// real HTTP, real Chrome across three real origins.
// Run: node scripts/incontext-test.mjs   (requires: nx build api)
import { execFileSync, spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:http';

const PG_PORT = 55467, API_PORT = 3000, HOST_PORT = 4901, HOST2_PORT = 4902;
const API = `http://127.0.0.1:${API_PORT}/api`;
const EMBED_ORIGIN = `http://127.0.0.1:${API_PORT}`;
const HOST1 = `http://127.0.0.1:${HOST_PORT}`;
const root = process.cwd();
const shots = process.env.SHOT_DIR;
if (shots) mkdirSync(shots, { recursive: true });
let failures = 0;
// Fail-closed exit: a silent exit before the success path (for example a
// startup await that never settles with an empty event loop) leaves this at 1.
process.exitCode = 1;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : (failures++, 'FAIL')} ${n} ${x}`); };
async function call(path, { jwt, token, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (jwt) headers.Authorization = `Bearer ${jwt}`;
  if (token) headers['X-Api-Key'] = token;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const waitFor = async (url, tries = 90) => {
  for (let i = 0; i < tries; i++) {
    await new Promise((r) => setTimeout(r, 500));
    if (await fetch(url).then((r) => r.status > 0).catch(() => false)) return true;
  }
  return false;
};

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-ic-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
let api, browser, host1, host2;
const host1Hits = [];
const flatPage = (pid) => `<!doctype html><html><body><h1>host</h1>
<iframe id="ol" src="${EMBED_ORIGIN}/embed/projects/${pid}" width="520" height="600"></iframe>
<script>
window.__received = [];
window.addEventListener('message', (e) => { window.__received.push({ origin: e.origin, data: e.data }); });
window.__send = (msg) => document.getElementById('ol').contentWindow.postMessage(msg, '${EMBED_ORIGIN}');
</script></body></html>`;
const twoFramePage = (pid) => `<!doctype html><html><body>
<iframe id="ol" src="${EMBED_ORIGIN}/embed/projects/${pid}" width="520" height="600"></iframe>
<iframe id="helper" src="/helper" width="100" height="60"></iframe>
<script>
window.__received = [];
window.addEventListener('message', (e) => { window.__received.push({ origin: e.origin, data: e.data }); });
window.__send = (msg) => document.getElementById('ol').contentWindow.postMessage(msg, '${EMBED_ORIGIN}');
window.__triggerHelper = () => document.getElementById('helper').contentWindow.postMessage({ type: 'go' }, '${HOST1}');
</script></body></html>`;
const helperPage = `<!doctype html><html><body><script>
// Same-origin sibling frame trying to message the embed directly: event.origin
// will be the allowlisted host origin, but event.source is NOT the embed's
// parent window.
window.addEventListener('message', (e) => {
  if (e.data && e.data.type === 'go') {
    parent.document.getElementById('ol').contentWindow.postMessage({ source: 'open-locale-host', type: 'ol:ping' }, '${EMBED_ORIGIN}');
  }
});
</script></body></html>`;
// Host page that uses the served /embed/host.js snippet instead of
// hand-rolled postMessage: init runs the handshake, annotated elements
// click-to-locate, replies arrive as CustomEvent('ol:embed').
const sdkPage = (pid) => `<!doctype html><html><body>
<span data-ol-key="hero.title">Hero title on the page</span>
<p><button id="locate-subtitle" type="button">Find the subtitle in the editor</button></p>
<iframe id="ol" src="${EMBED_ORIGIN}/embed/projects/${pid}" width="520" height="600"></iframe>
<script src="${EMBED_ORIGIN}/embed/host.js"></script>
<script>
window.__embedEvents = [];
window.addEventListener('ol:embed', (e) => window.__embedEvents.push(e.detail));
window.addEventListener('load', () => { window.__handle = OpenLocaleEmbed.init({ iframe: document.getElementById('ol') }); });
document.getElementById('locate-subtitle').addEventListener('click', () => {
  window.__locateSent = window.__handle.highlightKey?.('hero.subtitle');
});
</script></body></html>`;
const nestedPage = (pid) => `<!doctype html><html><body>
<iframe id="ol" src="${EMBED_ORIGIN}/embed/projects/${pid}" width="520" height="600"></iframe>
<script>
const f = document.getElementById('ol');
f.addEventListener('load', () => setTimeout(() => f.contentWindow.postMessage({ source: 'open-locale-host', type: 'ol:ping' }, '${EMBED_ORIGIN}'), 800));
window.addEventListener('message', (e) => { if (e.data && e.data.type === 'ol:pong') fetch('/beacon?ok=1'); });
</script></body></html>`;
const outerPage = `<!doctype html><html><body><iframe src="${HOST1}/nested" width="640" height="700"></iframe></body></html>`;

try {
  // ---- Part A: origin management + shell/CSP delivery over HTTP ----
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_ic');
  const url = `postgresql://postgres:postgres@localhost:${PG_PORT}/openlocale_ic`;
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'ic-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  if (!(await waitFor(`${API}/projects`))) throw new Error('API did not start');

  const email = `ic${Date.now()}@t.dev`, password = 'pass1234';
  const owner = (await call('/auth/signup', { method: 'POST', body: { email, password, displayName: 'ic' } })).json;
  const jwt = owner.accessToken;
  const pid = (await call('/projects', { jwt, method: 'POST', body: { name: 'Ic', slug: `ic-${Date.now()}`, baseLocale: 'en', locales: ['en'] } })).json.id;
  await call(`/projects/${pid}/keys`, { jwt, method: 'POST', body: { name: 'hero.title' } });
  const k2 = (await call(`/projects/${pid}/keys`, { jwt, method: 'POST', body: { name: 'hero.subtitle' } })).json;
  await call(`/projects/${pid}/keys/${k2.id}/translations`, { jwt, method: 'PUT', body: { locale: 'en', value: 'Secret subtitle value' } });

  const okPatch = await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });
  check('admin session can set a bare http origin', okPatch.status === 200 && okPatch.json.embedOrigins.includes(HOST1), `got ${okPatch.status}`);
  for (const [bad, why] of [
    ['https://app.example.com/path', 'path'],
    ['https://app.example.com/', 'trailing slash'],
    ['javascript:alert(1)', 'non-http scheme'],
    ['ftp://app.example.com', 'non-http scheme'],
    ['not-a-url', 'unparseable'],
  ]) {
    check(`rejects origin with ${why}`, (await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [bad] } })).status === 400);
  }
  const wtok = (await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'ci', scopes: ['read', 'write'] } })).json.token;
  check('write-scope API token cannot change embed origins (403)', (await call(`/projects/${pid}`, { token: wtok, method: 'PATCH', body: { embedOrigins: ['https://evil.example.com'] } })).status === 403);
  check('same token can still do ordinary updates (origin rule is specific)', (await call(`/projects/${pid}`, { token: wtok, method: 'PATCH', body: { description: 'token ok' } })).status === 200);
  const member = (await call('/auth/signup', { method: 'POST', body: { email: `icm${Date.now()}@t.dev`, password: 'pass1234', displayName: 'm' } })).json;
  await call(`/projects/${pid}/members`, { jwt, method: 'POST', body: { email: member.user.email } });
  check('non-admin member cannot change origins', (await call(`/projects/${pid}`, { jwt: member.accessToken, method: 'PATCH', body: { embedOrigins: ['https://x.example.com'] } })).status === 403);
  check('origin change recorded in activity', JSON.stringify((await call(`/projects/${pid}/activity`, { jwt })).json).includes('project.embedOrigins.updated'));

  // Shell delivery: CSP on the served HTML, per project, no data in the shell.
  const shell = await fetch(`${EMBED_ORIGIN}/embed/projects/${pid}`);
  const csp = shell.headers.get('content-security-policy') || '';
  const html = await shell.text();
  check('shell served at /embed (not under /api)', shell.status === 200);
  check('frame-ancestors names self + allowlisted origin', csp.includes(`frame-ancestors 'self' ${HOST1}`), csp.slice(0, 140));
  check('shell CSP denies inline script', csp.includes("script-src 'self'") && !html.includes('ol_embed_token'));
  check('shell HTML carries no project data', !html.includes('hero.title') && !html.includes('Secret subtitle value'));
  check('unknown project shell is 404', (await fetch(`${EMBED_ORIGIN}/embed/projects/00000000-0000-0000-0000-000000000000`)).status === 404);
  check('shell not double-mounted under /api', (await fetch(`${API}/embed/projects/${pid}`)).status === 404);
  const js = await fetch(`${EMBED_ORIGIN}/embed/frame.js`);
  check('frame.js served as javascript', js.status === 200 && (js.headers.get('content-type') || '').includes('javascript'));
  await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [] } });
  const cspEmpty = (await fetch(`${EMBED_ORIGIN}/embed/projects/${pid}`)).headers.get('content-security-policy') || '';
  check('empty allowlist yields frame-ancestors self only', cspEmpty.includes("frame-ancestors 'self'") && !cspEmpty.includes(HOST1), cspEmpty.slice(0, 140));
  await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1] } });

  // ---- Part B: real Chrome, real cross-origin framing ----
  host1 = createServer((req, res) => {
    host1Hits.push(req.url);
    res.setHeader('Content-Type', 'text/html');
    if (req.url === '/') res.end(flatPage(pid));
    else if (req.url === '/two') res.end(twoFramePage(pid));
    else if (req.url === '/helper') res.end(helperPage);
    else if (req.url === '/nested') res.end(nestedPage(pid));
    else if (req.url === '/sdk') res.end(sdkPage(pid));
    else if (req.url.startsWith('/beacon')) res.end('ok');
    else res.end('x');
  });
  host2 = createServer((req, res) => { res.setHeader('Content-Type', 'text/html'); res.end(outerPage); });
  await Promise.all([new Promise((r) => host1.listen(HOST_PORT, r)), new Promise((r) => host2.listen(HOST2_PORT, r))]);

  const { default: puppeteer } = await import('puppeteer-core');
  browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
    defaultViewport: { width: 1100, height: 800 },
  });
  const page = await browser.newPage();
  page.on('pageerror', (err) => console.log('PAGEERROR:', String(err).slice(0, 200)));

  const embedFrame = async () => {
    for (let i = 0; i < 40; i++) {
      const f = page.frames().find((f) => f.url().includes('/embed/projects/'));
      if (f) return f;
      await new Promise((r) => setTimeout(r, 250));
    }
    return null;
  };
  const sendAndWait = async (msg, wantType, ms = 3000) => {
    const before = await page.evaluate(() => window.__received.length);
    await page.evaluate((m) => window.__send(m), msg);
    const found = await page.waitForFunction(
      (b, t) => window.__received.slice(b).some((r) => r.data && r.data.type === t),
      { timeout: ms }, before, wantType).then(() => true).catch(() => false);
    return { found, received: await page.evaluate(() => window.__received) };
  };

  // Failed-auth frame: no session yet -> sign-in form, zero project data, silence.
  await page.goto(`${HOST1}/`, { waitUntil: 'networkidle0' });
  const f0 = await embedFrame();
  check('embed frame loaded inside allowlisted host', !!f0);
  await new Promise((r) => setTimeout(r, 1500));
  const unauthDom = await f0.evaluate(() => document.body.textContent + '|' + (document.querySelector('input[type=password]') ? 'has-login' : 'no-login'));
  check('unauthenticated frame shows sign-in and no key data', unauthDom.includes('has-login') && !unauthDom.includes('hero.title'), unauthDom.slice(0, 90));
  const unauthPing = await sendAndWait({ source: 'open-locale-host', type: 'ol:ping' }, 'ol:pong', 1500);
  check('unauthenticated frame does not answer host messages', !unauthPing.found);

  // Sign in through the frame's own form (host page never sees credentials).
  await f0.type('input[type=email]', email);
  await f0.type('input[type=password]', password);
  await f0.evaluate(() => document.querySelector('form').requestSubmit());
  const authed = await page.waitForFunction(
    () => window.__received || true, { timeout: 5000 }).catch(() => null);
  void authed;
  await f0.waitForFunction(() => document.body.textContent.includes('hero.title'), { timeout: 10000 });
  const authDom = await f0.evaluate(() => document.body.textContent);
  check('after in-frame sign-in the keys render', authDom.includes('hero.title'));

  const pong = await sendAndWait({ source: 'open-locale-host', type: 'ol:ping' }, 'ol:pong');
  check('allowlisted host origin gets a pong', pong.found);
  const pongMsg = pong.received.map((r) => r.data).find((d) => d && d.type === 'ol:pong');
  check('pong carries counts, not credentials', pongMsg && pongMsg.keys === 2 && pongMsg.branch === 'main');
  check('no message to the host ever contains the session token', !pong.received.some((r) => JSON.stringify(r).includes(jwt)));
  const hit = await sendAndWait({ source: 'open-locale-host', type: 'ol:highlight', key: 'hero.title' }, 'ol:highlighted');
  check('highlight of existing key answers found=true', hit.found && hit.received.some((r) => r.data.type === 'ol:highlighted' && r.data.found === true));
  const miss = await sendAndWait({ source: 'open-locale-host', type: 'ol:highlight', key: 'nope' }, 'ol:highlighted');
  check('highlight of unknown key answers found=false', miss.found && miss.received.some((r) => r.data.type === 'ol:highlighted' && r.data.found === false));
  for (const [bad, why] of [
    ['ol:ping', 'string payload'],
    [{ source: 'open-locale-host', type: 'ol:ping', extra: 1 }, 'extra field'],
    [{ source: 'open-locale-host', type: 'ol:wipe' }, 'unknown type'],
    [{ source: 'not-the-host', type: 'ol:ping' }, 'wrong source tag'],
    [{ source: 'open-locale-host', type: 'ol:highlight', key: 42 }, 'non-string key'],
  ]) {
    const r = await sendAndWait(bad, 'ol:pong', 1200);
    check(`malformed message ignored (${why})`, !r.found);
  }

  // Sibling same-origin frame messaging the embed directly: origin allowlisted
  // but source is not the parent window -> must be ignored.
  await page.goto(`${HOST1}/two`, { waitUntil: 'networkidle0' });
  await embedFrame();
  await new Promise((r) => setTimeout(r, 1500));
  const direct = await sendAndWait({ source: 'open-locale-host', type: 'ol:ping' }, 'ol:pong');
  check('two-frame page: parent ping still answered', direct.found);
  const beforeHelper = await page.evaluate(() => window.__received.length);
  await page.evaluate(() => window.__triggerHelper());
  await new Promise((r) => setTimeout(r, 1500));
  const afterHelper = await page.evaluate(() => window.__received.length);
  check('sibling-frame message (allowlisted origin, wrong source) ignored', afterHelper === beforeHelper, `${beforeHelper} -> ${afterHelper}`);

  // Nested ancestor chain: outer origin (4902) is not allowlisted, so the
  // browser must block the embed even though the direct parent (4901) is.
  host1Hits.length = 0;
  await page.goto(`http://127.0.0.1:${HOST2_PORT}/`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 3500));
  check('nested chain with non-allowlisted outer origin: frame blocked (no pong beacon)', !host1Hits.some((h) => h.startsWith('/beacon')), JSON.stringify(host1Hits));
  await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [HOST1, `http://127.0.0.1:${HOST2_PORT}`] } });
  await page.goto(`http://127.0.0.1:${HOST2_PORT}/`, { waitUntil: 'networkidle0' });
  const beaconed = await (async () => {
    for (let i = 0; i < 20; i++) {
      if (host1Hits.some((h) => h.startsWith('/beacon'))) return true;
      await new Promise((r) => setTimeout(r, 300));
    }
    return false;
  })();
  check('nested chain works when every ancestor is allowlisted', beaconed);

  // ---- host.js snippet (slice 21): served asset + real handshake/click ----
  const hostJs = await fetch(`${EMBED_ORIGIN}/embed/host.js`);
  check('host.js served as javascript with no-cache', hostJs.status === 200 && (hostJs.headers.get('content-type') || '').includes('javascript') && (hostJs.headers.get('cache-control') || '').includes('no-cache'));
  await page.goto(`${HOST1}/sdk`, { waitUntil: 'networkidle0' });
  const sdkPong = await page.waitForFunction(
    () => (window.__embedEvents || []).some((d) => d && d.type === 'ol:pong'),
    { timeout: 20000 }, ).then(() => true).catch(() => false);
  check('host.js runs the handshake: pong arrived as an ol:embed event', sdkPong);
  await page.click('span[data-ol-key]');
  const sdkHl = await page.waitForFunction(
    () => (window.__embedEvents || []).some((d) => d && d.type === 'ol:highlighted' && d.key === 'hero.title' && d.found === true),
    { timeout: 10000 }, ).then(() => true).catch(() => false);
  check('click on a data-ol-key element highlights in the frame (found=true)', sdkHl);
  const hasHighlightKey = await page.evaluate(() => typeof window.__handle.highlightKey === 'function');
  check('host SDK offers an explicit highlightKey action for a custom control', hasHighlightKey);
  if (hasHighlightKey) {
    await page.focus('#locate-subtitle');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__embedEvents.some(e => e.type === 'ol:highlighted' && e.key === 'hero.subtitle'), { timeout: 8000 });
    const sdkFrame = page.frames().find(f => f.url().includes(`/embed/projects/${pid}`));
    check('keyboard activation of a host button locates one key without changing host focus',
      await page.$eval('#locate-subtitle', el => document.activeElement === el && !el.hasAttribute('data-ol-key') &&
        window.__locateSent === true && window.__embedEvents.filter(e => e.type === 'ol:highlighted' && e.key === 'hero.subtitle' && e.found).length === 1) &&
      await sdkFrame.$eval('li.hl code', el => el.textContent === 'hero.subtitle'));
    if (shots) await page.screenshot({ path: join(shots, 'host-sdk-highlight-key.png') });
    let invalidReads = 0;
    const watchInvalid = request => { if (request.url() === API + '/projects/' + pid) invalidReads++; };
    page.on('request', watchInvalid);
    const rejected = await page.evaluate(() => [undefined, 42, '', 'a'.repeat(501)].every(key => window.__handle.highlightKey(key) === false));
    await new Promise(resolve => setTimeout(resolve, 350));
    page.off('request', watchInvalid);
    check('highlightKey rejects invalid names before contacting the frame', rejected && invalidReads === 0);

    // Two ordinary host selections can finish in reverse order on a slow link.
    let delayedChoice;
    const holdFirstChoice = request => {
      if (!delayedChoice && request.url() === API + '/projects/' + pid) { delayedChoice = request; return; }
      request.continue();
    };
    await page.evaluate(() => { window.__embedEvents.length = 0; });
    await page.setRequestInterception(true);
    page.on('request', holdFirstChoice);
    await page.click('span[data-ol-key]');
    for (let n=0;n<60 && !delayedChoice;n++) await new Promise(resolve => setTimeout(resolve, 25));
    if (!delayedChoice) throw new Error('Earlier highlight request did not start');
    await page.focus('#locate-subtitle');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__embedEvents.some(e => e.type === 'ol:highlighted' && e.key === 'hero.subtitle' && e.found), { timeout: 8000 });
    await sdkFrame.$eval('#key-filter',input => {
      input.value = 'hero.subtitle'; input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await delayedChoice.continue();
    await page.waitForFunction(() => window.__embedEvents.some(e => e.type === 'ol:highlighted' && e.key === 'hero.title' && e.found), { timeout: 8000 });
    page.off('request', holdFirstChoice);
    await page.setRequestInterception(false);
    check('a delayed host selection does not replace the newer highlight or clear the current filter',
      await sdkFrame.$eval('li.hl code', el => el.textContent === 'hero.subtitle') &&
      await sdkFrame.$eval('#key-filter', el => el.value === 'hero.subtitle') &&
      await page.$eval('#locate-subtitle', el => document.activeElement === el));
    check('the selected host key has a visible text label and a live announcement for the latest selection',
      await sdkFrame.evaluate(() => {
        const live = document.querySelector('#host-selection-status');
        const marks = [...document.querySelectorAll('.host-selection-label')].filter(el => el.getClientRects().length > 0);
        return live?.getAttribute('role') === 'status' && live.textContent === 'Selected from host page: hero.subtitle' &&
          marks.length === 1 && marks[0].textContent === 'Selected from host page' &&
          marks[0].closest('li').querySelector('code').textContent === 'hero.subtitle';
      }));
    if (shots) await page.screenshot({ path: join(shots, 'host-sdk-latest-highlight.png') });

  }
  const before = await page.evaluate(() => getComputedStyle(document.querySelector('span[data-ol-key]')).outlineStyle);
  const marked = await page.evaluate(() => ({ n: window.__handle.markKeys(true), style: getComputedStyle(document.querySelector('span[data-ol-key]')).outlineStyle }));
  const unmarked = await page.evaluate(() => { window.__handle.markKeys(false); return getComputedStyle(document.querySelector('span[data-ol-key]')).outlineStyle; });
  check('markKeys outlines data-ol-key elements and removes outlines', before !== 'dashed' && marked.n >= 1 && marked.style === 'dashed' && unmarked !== 'dashed', JSON.stringify({ before, marked, unmarked }));
  const dynamicMarks = await page.evaluate(() => {
    window.__handle.markKeys(true);
    const late = document.createElement('span');
    late.textContent = 'Late-rendered title';
    document.body.append(late);
    const untagged = getComputedStyle(late).outlineStyle;
    late.setAttribute('data-ol-key', 'hero.title');
    const tagged = getComputedStyle(late).outlineStyle;
    late.removeAttribute('data-ol-key');
    const removed = getComputedStyle(late).outlineStyle;
    const text = late.textContent;
    late.remove();
    window.__handle.markKeys(false);
    return { untagged, tagged, removed, text };
  });
  check('markKeys follows dynamic tags without changing host text',
    dynamicMarks.untagged !== 'dashed' && dynamicMarks.tagged === 'dashed' &&
    dynamicMarks.removed !== 'dashed' && dynamicMarks.text === 'Late-rendered title', JSON.stringify(dynamicMarks));
  const beforeForged = await page.evaluate(() => window.__embedEvents.length);
  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', {
      data: { source: 'open-locale-embed', type: 'ol:pong', keys: 99 },
      origin: 'https://evil.example.com', source: null,
    }));
  });
  await new Promise((r) => setTimeout(r, 800));
  check('host.js ignores forged messages (wrong origin/source)', (await page.evaluate(() => window.__embedEvents.length)) === beforeForged);

  const destroyAvailable = await page.evaluate(() => typeof window.__handle.destroy === 'function');
  check('host SDK supports cleanup when the embed is unmounted', destroyAvailable);
  if (destroyAvailable) {
    const same = await page.evaluate(() => OpenLocaleEmbed.init({ iframe: document.getElementById('ol') }) === window.__handle);
    check('reinitializing the same iframe keeps a single listener handle', same);
    await page.evaluate(() => window.__handle.markKeys(true));
    if (shots) await page.screenshot({ path: join(shots, 'host-sdk-marked.png') });
    let detachedReads = 0;
    const countReads = request => { if (request.url() === API + '/projects/' + pid) detachedReads++; };
    page.on('request', countReads);
    const detached = await page.evaluate(() => {
      const handle = window.__handle;
      handle.markKeys(true);
      handle.destroy();
      handle.destroy();
      window.__embedEvents.length = 0;
      // A disposed handle must not send or return messages.
      handle.send({ type: 'ol:ping' });
      return { ready: handle.isReady(), outline: getComputedStyle(document.querySelector('span[data-ol-key]')).outlineStyle,
        highlightRejected: handle.highlightKey?.('hero.subtitle') !== true };
    });
    await page.click('span[data-ol-key]');
    await new Promise(resolve => setTimeout(resolve, 850));
    check('destroy removes owned outlines and stops clicks and replies',
      !detached.ready && detached.highlightRejected && detached.outline !== 'dashed' && detachedReads === 0 && await page.evaluate(() => window.__embedEvents.length === 0));
    page.off('request', countReads);
    if (shots) await page.screenshot({ path: join(shots, 'host-sdk-disposed.png') });
    await page.evaluate(() => {
      window.__handle = OpenLocaleEmbed.init({ iframe: document.getElementById('ol'), markKeys: true });
    });
    await page.waitForFunction(() => window.__handle.isReady(), { timeout: 8000 });
    await page.click('span[data-ol-key]');
    await page.waitForFunction(() => window.__embedEvents.some(e => e.type === 'ol:highlighted'), { timeout: 8000 });
    await new Promise(resolve => setTimeout(resolve, 350));
    check('mounting a new SDK handle reconnects and sends one highlight per click', await page.evaluate(() =>
      window.__embedEvents.filter(e => e.type === 'ol:highlighted' && e.found).length === 1 &&
      getComputedStyle(document.querySelector('span[data-ol-key]')).outlineStyle === 'dashed'));
    check('destroy removes outlines only after the last active handle stops marking', await page.evaluate(() => {
      const other = document.createElement('iframe');
      other.src = document.getElementById('ol').src;
      document.body.appendChild(other);
      const handle = OpenLocaleEmbed.init({ iframe: other, markKeys: true });
      window.__handle.destroy();
      const el = document.querySelector('span[data-ol-key]');
      const kept = getComputedStyle(el).outlineStyle === 'dashed';
      handle.destroy();
      other.remove();
      return kept && getComputedStyle(el).outlineStyle !== 'dashed';
    }));
  }

  if (destroyAvailable && hasHighlightKey) {
    const missingScopeRejected = await page.evaluate(() => {
      window.__handle.destroy();
      try { OpenLocaleEmbed.init({ iframe: document.querySelector('#ol'), clickRoot: null }); }
      catch (error) { return error.message.includes('clickRoot'); }
      return false;
    });
    check('a missing click-root element is rejected instead of enabling document clicks', missingScopeRejected);
    await page.evaluate(() => {
      const area = document.createElement('section');
      area.id = 'editor-click-area';
      const excerpt = document.createElement('button');
      excerpt.type = 'button';
      excerpt.id = 'scoped-text';
      excerpt.dataset.olKey = 'hero.subtitle';
      excerpt.textContent = 'Subtitle inside the editor area';
      area.append(excerpt);
      document.querySelector('#ol').before(area);
      const iframe = document.querySelector('#ol');
      window.__handle.destroy();
      window.__handle = OpenLocaleEmbed.init({ iframe, clickRoot: area });
    });
    await page.waitForFunction(() => window.__handle.isReady(), { timeout: 8000 });
    const scopedFrame = page.frames().find(f => f.url().includes(`/embed/projects/${pid}`));
    await scopedFrame.evaluate(hostOrigin => {
      window.__testHighlightCount = 0;
      window.addEventListener('message', event => {
        if (event.origin !== hostOrigin || event.source !== window.parent) return;
        if (event.data?.source === 'open-locale-host' && event.data.type === 'ol:highlight') window.__testHighlightCount++;
        if (event.data?.source === 'test-click-barrier') window.__testClickBarrier = event.data.serial;
      });
    }, HOST1);
    let clickSerial = 0;
    const highlightPostsForAction = async action => {
      await scopedFrame.evaluate(() => { window.__testHighlightCount = 0; });
      await page.evaluate(() => { window.__embedEvents.length = 0; });
      await action();
      // This test-only marker follows the click on the same host-to-frame
      // message queue, without waiting for unrelated requests to settle.
      await page.$eval('#ol', (iframe, serial) => {
        iframe.contentWindow.postMessage({ source: 'test-click-barrier', serial }, new URL(iframe.src).origin);
      }, ++clickSerial);
      await scopedFrame.waitForFunction(serial => window.__testClickBarrier === serial, { timeout: 8000 }, clickSerial);
      return scopedFrame.evaluate(() => window.__testHighlightCount);
    };
    const highlightPostsForClick = selector => highlightPostsForAction(() => page.click(selector));
    check('a host click root does not forward annotated clicks outside its scope',
      await highlightPostsForClick('span[data-ol-key]') === 0);
    await page.focus('#scoped-text');
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.__embedEvents.some(e => e.type === 'ol:highlighted' && e.key === 'hero.subtitle' && e.found), { timeout: 8000 });
    check('a scoped annotated button locates its key once and keeps host keyboard focus',
      await scopedFrame.$eval('li.hl code',el => el.textContent === 'hero.subtitle') &&
      await page.$eval('#scoped-text',el => document.activeElement === el &&
        window.__embedEvents.filter(e => e.type === 'ol:highlighted' && e.key === 'hero.subtitle').length === 1));
    if (shots) await page.screenshot({ path: join(shots, 'host-sdk-scoped-clicks.png') });
    await page.evaluate(() => {
      const makeComponent = (id,key,label) => {
        const component = document.createElement('div');
        component.id = id;
        const shadow = component.attachShadow({mode:'open'});
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.olKey = key;
        button.textContent = label;
        shadow.append(button);
        return component;
      };
      const inside = makeComponent('shadow-inside','hero.subtitle','Subtitle inside an open component');
      inside.dataset.olKey = 'hero.title';
      document.querySelector('#editor-click-area').append(inside);
      document.querySelector('#editor-click-area').before(makeComponent('shadow-outside','hero.title','Title outside editor scope'));
    });
    const activateShadowButton = async selector => {
      await page.$eval(selector,el=>el.shadowRoot.querySelector('button').focus());
      await page.keyboard.press('Enter');
    };
    check('a scoped host ignores an annotated component outside the click root',
      await highlightPostsForAction(() => activateShadowButton('#shadow-outside')) === 0);
    const shadowPosts = await highlightPostsForAction(() => activateShadowButton('#shadow-inside'));
    if (shadowPosts) await page.waitForFunction(() => window.__embedEvents.some(e=>e.type==='ol:highlighted'),{timeout:8000});
    check('the nearest annotated control in open Shadow DOM locates the key once and keeps focus', shadowPosts===1 &&
      await page.$eval('#shadow-inside',el=>document.activeElement===el && el.shadowRoot.activeElement===el.shadowRoot.querySelector('button') &&
        window.__embedEvents.filter(e=>e.type==='ol:highlighted').map(e=>e.key).join()==='hero.subtitle') &&
      await scopedFrame.$eval('li.hl code',el=>el.textContent==='hero.subtitle'));
    if(shots) await page.screenshot({path:join(shots,'host-sdk-open-shadow-component.png')});
    await page.evaluate(() => {
      const iframe = document.querySelector('#ol');
      window.__handle.destroy();
      window.__handle = OpenLocaleEmbed.init({ iframe, clickRoot: false });
    });
    await page.waitForFunction(() => window.__handle.isReady(), { timeout: 8000 });
    check('manual-only mode does not forward any annotated click', await highlightPostsForClick('#scoped-text') === 0);
    await page.click('#locate-subtitle');
    await page.waitForFunction(() => window.__embedEvents.some(e => e.type === 'ol:highlighted' && e.key === 'hero.subtitle' && e.found), { timeout: 8000 });
    check('manual-only mode keeps highlightKey and the normal acknowledgement',await page.evaluate(() =>
      window.__locateSent === true && window.__embedEvents.filter(e => e.type === 'ol:highlighted' && e.key === 'hero.subtitle').length === 1));
  }

  // Real replies from two editor frames on one page should reach the right host controls.
  if (destroyAvailable && hasHighlightKey) {
    const viewportBeforePanes = page.viewport();
    await page.setViewport({width:1160,height:800});
    await page.evaluate(() => {
      window.__handle.destroy();
      const first = document.querySelector('#ol');
      const second = document.createElement('iframe');
      second.id = 'ol-second';
      second.src = first.src;
      first.title = 'Title editor';
      second.title = 'Subtitle editor';
      const panel = document.createElement('section');
      panel.style.cssText = 'display:flex;gap:16px;flex-wrap:wrap';
      first.before(panel);
      window.__scopedReplies = [[], []];
      window.__handle = null;
      window.__paneHandles = [first, second].map((frame, i) => {
        const group = document.createElement('section');
        const button = document.createElement('button');
        const status = document.createElement('p');
        const key = i ? 'hero.subtitle' : 'hero.title';
        button.id = 'locate-pane-' + i;
        button.textContent = i ? 'Find subtitle' : 'Find title';
        status.setAttribute('role', 'status');
        status.textContent = 'Connecting';
        frame.width = '500';
        frame.height = '540';
        group.append(button, status, frame);
        panel.append(group);
        frame.addEventListener('ol:embed-frame', event => {
          if (event.detail.type === 'ol:pong') status.textContent = 'Editor connected';
          if (event.detail.type === 'ol:highlighted') {
            window.__scopedReplies[i].push(event.detail.key);
            status.textContent = event.detail.found ? 'Found ' + event.detail.key : 'Key not found';
          }
        });
        const handle = OpenLocaleEmbed.init({iframe:frame,clickRoot:false});
        button.addEventListener('click', () => handle.highlightKey(key));
        return handle;
      });
    });
    await page.waitForFunction(() => window.__paneHandles.every(handle=>handle.isReady()), {timeout:8000});
    await page.evaluate(() => { window.__embedEvents.length = 0; });
    await page.click('#locate-pane-0');
    await page.click('#locate-pane-1');
    await page.waitForFunction(() => window.__embedEvents.filter(event=>event.type==='ol:highlighted').length>=2, {timeout:8000});
    check('two live frame-local listeners receive only their own editor reply', await page.evaluate(() =>
      window.__scopedReplies[0].join() === 'hero.title' && window.__scopedReplies[1].join() === 'hero.subtitle' &&
      [...document.querySelectorAll('section [role=status]')].map(el=>el.textContent).join('|') === 'Found hero.title|Found hero.subtitle'));
    check('existing window listeners still receive exactly one acknowledgement per reply', await page.evaluate(() =>
      window.__embedEvents.filter(event=>event.type==='ol:highlighted' && event.found).map(event=>event.key).sort().join() === 'hero.subtitle,hero.title'));
    if (shots) await page.screenshot({path:join(shots,'host-sdk-frame-local-status.png')});
    await page.evaluate(() => window.__paneHandles.forEach(handle=>handle.destroy()));
    await page.setViewport(viewportBeforePanes);
    await page.goto(`${HOST1}/sdk`,{waitUntil:'networkidle0'});
  }

  const reconnectAvailable = await page.evaluate(() => typeof window.__handle.reconnect === 'function');
  check('host SDK exposes a bounded manual reconnect action', reconnectAvailable);
  if (reconnectAvailable) {
    const lateContext = await browser.createBrowserContext();
    try {
      const late = await lateContext.newPage();
      await late.setViewport({width:900,height:780});
      await late.goto(`${HOST1}/sdk`,{waitUntil:'networkidle0'});
      const lateFrame = late.frames().find(f=>f.url().includes(`/embed/projects/${pid}`));
      await lateFrame.waitForSelector('#f',{timeout:8000});
      await new Promise(resolve=>setTimeout(resolve,5700));
      await lateFrame.type('input[type=email]',email);
      await lateFrame.type('input[type=password]',password);
      await lateFrame.evaluate(()=>document.querySelector('form').requestSubmit());
      await lateFrame.waitForSelector('#locked',{timeout:8000});
      await late.evaluate(()=>{
        const button=document.createElement('button');
        button.type='button'; button.id='retry-editor'; button.textContent='Reconnect editor';
        const hint=document.createElement('output');
        hint.textContent='Editor is waiting to reconnect';
        const toolbar=document.createElement('p');
        toolbar.append(button,' ',hint);
        document.querySelector('#ol').before(toolbar);
        button.addEventListener('click',()=>{
          window.__retryStarted=window.__handle.reconnect();
          window.__retryCoalesced=window.__handle.reconnect()===false;
        });
        window.addEventListener('ol:embed',event=>{
          if(event.detail.type==='ol:pong') hint.textContent='Editor connected';
        });
      });
      check('late sign-in waits for a new handshake after the initial attempt expires',
        await late.evaluate(()=>!window.__handle.isReady() && !window.__embedEvents.some(e=>e.type==='ol:pong')));
      await late.focus('#retry-editor');
      await late.keyboard.press('Enter');
      await late.waitForFunction(()=>window.__handle.isReady(),{timeout:8000});
      check('manual reconnect unlocks the late sign-in and coalesces repeat calls',
        await lateFrame.$eval('#key-filter',el=>!el.disabled) &&
        await late.$eval('#retry-editor',el=>el===document.activeElement && window.__retryStarted && window.__retryCoalesced) &&
        await late.evaluate(()=>window.__embedEvents.filter(e=>e.type==='ol:pong').length===1));
      if(shots) await late.screenshot({path:join(shots,'host-sdk-reconnect-after-signin.png')});
      check('a destroyed SDK handle cannot reconnect',await late.evaluate(()=>{
        window.__handle.destroy(); return window.__handle.reconnect()===false && !window.__handle.isReady();
      }));
    } finally {
      await lateContext.close();
    }
  }

  // Simulate a temporary read failure on an otherwise signed-in editor load.
  const keyListUrl = `${API}/projects/${pid}/keys?branch=main`;
  let bootKeyReads=0, heldBootRetry;
  const holdBootRead = request => {
    if(request.method()==='GET' && request.url()===keyListUrl) {
      bootKeyReads++;
      if(bootKeyReads===1) return request.respond({status:503,contentType:'application/json',body:'{}'});
      if(bootKeyReads===2) { heldBootRetry=request; return; }
    }
    request.continue();
  };
  await page.setRequestInterception(true);
  page.on('request',holdBootRead);
  await page.goto(`${HOST1}/`,{waitUntil:'networkidle0'});
  const bootFrame = await embedFrame();
  const hasBootRetry = !!await bootFrame.$('#retry-load');
  check('temporary editor load failure offers retry without asking for sign-in or showing partial keys',
    hasBootRetry && bootKeyReads===1 && !await bootFrame.$('#f') && !await bootFrame.$('li[data-key-id]'));
  if(hasBootRetry) {
    await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
    await bootFrame.focus('#retry-load');
    await page.keyboard.press('Enter');
    for(let n=0;n<60 && !heldBootRetry;n++) await new Promise(r=>setTimeout(r,25));
    if(!heldBootRetry) throw new Error('Manual editor retry did not start its key read');
    await bootFrame.$eval('#retry-load',button=>button.click());
    check('pending editor retry keeps data closed and ignores another activation',
      bootKeyReads===2 && await bootFrame.$eval('#retry-load',button=>button.getAttribute('aria-disabled')==='true' && button===document.activeElement) &&
      await bootFrame.$eval('#retry-load-status',el=>el.textContent.includes('Retrying')) &&
      !await bootFrame.$('li[data-key-id]') && await page.evaluate(()=>!window.__received.some(e=>e.data?.type==='ol:pong')));
    if(shots) {
      const recoveryHost = await page.$('#ol');
      await recoveryHost.evaluate(el=>{el.width='360';el.height='300';});
      await recoveryHost.screenshot({path:join(shots,'frame-project-load-retry-pending.png')});
      await recoveryHost.evaluate(el=>{el.width='520';el.height='600';});
    }
    await heldBootRetry.continue();
    await bootFrame.waitForSelector('#locked',{timeout:8000});
    check('keyboard retry moves focus to the host connection notice while editing remains locked',
      await bootFrame.evaluate(()=>document.activeElement.id==='locked' && document.querySelector('#key-filter').disabled));
    if(shots) await (await page.$('#ol')).screenshot({path:join(shots,'frame-retry-keyboard-locked.png')});
    await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
    await bootFrame.waitForFunction(()=>document.querySelector('#key-filter')?.disabled===false,{timeout:8000});
    check('manual editor retry uses the same session and requires the normal host handshake',
      bootKeyReads===2 && !await bootFrame.$('#f') &&
      await bootFrame.$$eval('li[data-key-id] code',els=>els.length===2 && els.some(el=>el.textContent==='hero.subtitle')));
    check('keyboard focus moves from the connection notice to key search when the host reconnects',
      await bootFrame.evaluate(()=>document.activeElement.id==='key-filter'));
    if(shots) await (await page.$('#ol')).screenshot({path:join(shots,'frame-retry-keyboard-ready.png')});

    bootKeyReads=0; heldBootRetry=null;
    await page.goto(`${HOST1}/`,{waitUntil:'networkidle0'});
    const leftFrame=await embedFrame();
    await leftFrame.focus('#retry-load');
    await page.keyboard.press('Enter');
    for(let n=0;n<60 && !heldBootRetry;n++) await new Promise(r=>setTimeout(r,25));
    if(!heldBootRetry) throw new Error('Second manual editor retry did not start its key read');
    await page.$eval('h1',heading=>{heading.tabIndex=-1;heading.focus();});
    await heldBootRetry.continue();
    await leftFrame.waitForSelector('#locked',{timeout:8000});
    await page.evaluate(()=>window.__send({source:'open-locale-host',type:'ol:ping'}));
    await leftFrame.waitForFunction(()=>document.querySelector('#key-filter')?.disabled===false,{timeout:8000});
    check('retry and reconnect leave focus on the host when the person moves away while it loads',
      await page.$eval('h1',heading=>heading===document.activeElement) &&
      await leftFrame.evaluate(()=>!document.hasFocus()));
  }
  page.off('request',holdBootRead);
  await page.setRequestInterception(false);

  // Revocation: remove all origins; a fresh load must be blocked by CSP.
  await call(`/projects/${pid}`, { jwt, method: 'PATCH', body: { embedOrigins: [] } });
  await page.goto(`${HOST1}/`, { waitUntil: 'networkidle0' });
  await new Promise((r) => setTimeout(r, 2000));
  const revokedPing = await sendAndWait({ source: 'open-locale-host', type: 'ol:ping' }, 'ol:pong', 1500);
  check('after origin removal a fresh embed is blocked (no pong)', !revokedPing.found);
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
console.log(failures ? `incontext: ${failures} FAILURES` : 'incontext pass complete');
process.exit(failures ? 1 : 0);
