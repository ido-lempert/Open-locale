// Real HTTP on ephemeral loopback ports; never requires a Compose stack.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { checkCompose } from './lib/compose-smoke.mjs';

const ok = '{"status":"ok","db":"up"}';
const shell = '<!doctype html><ol-root></ol-root><link rel="stylesheet" href="styles-AB12CD.css"><script src="main-AB12CD.js" type="module"></script>';
let missingBundle = false;
let missingStyles = false;
let cacheLogin = false;
const noCache = { 'Cache-Control': 'no-cache' };
let proxy = 'healthy';
let embedFallback = false;
let missingDeepLink = false;
const live = '{"status":"ok"}';
let proxyLive = live;
const noStore = { 'Cache-Control': 'no-store' };
const api = createServer((req, res) => {
  if (req.url === '/api/live') return res.writeHead(200, noStore).end(live);
  if (req.url === '/api/health') return res.writeHead(200, noStore).end(ok);
  return res.writeHead(404).end();
});
const web = createServer((req, res) => {
  if (req.url === '/') return res.writeHead(200, noCache).end(shell);
  if (req.url === '/styles-AB12CD.css') return missingStyles
    ? res.writeHead(200, { 'Content-Type': 'text/html' }).end(shell)
    : res.writeHead(200, { 'Content-Type': 'text/css; charset=utf-8' }).end('body { color: black; }');
  if (req.url === '/main-AB12CD.js') return missingBundle
    ? res.writeHead(200, { 'Content-Type': 'text/html' }).end(shell)
    : res.writeHead(200, { 'Content-Type': 'application/javascript' }).end('export {};');
  if (req.url === '/login') return missingDeepLink ? res.writeHead(404).end() : res.writeHead(200, cacheLogin ? { 'Cache-Control': 'public, max-age=60' } : noCache).end(shell);
  if (req.url === '/embed/host.js') {
    if (embedFallback) return res.writeHead(200, { 'Content-Type': 'text/html' }).end(shell);
    return res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' })
      .end('window.OpenLocaleEmbed = { init };');
  }
  if (req.url === '/api/live') return res.writeHead(200, noStore).end(proxyLive);
  if (req.url !== '/api/health') return res.writeHead(404).end();
  if (proxy === 'fallback') return res.end(shell);
  if (proxy === 'redirect') return res.writeHead(302, { Location: '/' }).end();
  if (proxy === 'database down') return res.end('{"status":"ok","db":"down"}');
  if (proxy === 'cached readiness') return res.writeHead(200, { 'Cache-Control': 'public, max-age=60' }).end(ok);
  return res.writeHead(200, noStore).end(ok);
});
async function listen(server) {
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return `http://127.0.0.1:${server.address().port}`;
}
try {
  const apiUrl = await listen(api);
  const webUrl = await listen(web);
  async function run() {
    const logs = [], errors = [];
    const code = await checkCompose({ api: apiUrl, web: webUrl,
      stdout: line => logs.push(line), stderr: line => errors.push(line) });
    return { code, logs, errors };
  }
  const healthy = await run();
  assert.equal(healthy.code, 0);
  assert.equal(healthy.logs.length, 7);
  assert.deepEqual(healthy.errors, []);
  console.log('PASS smoke accepts the web shell and both liveness and readiness paths');
  for (const [mode, reason] of [
    ['fallback', 'expected health JSON'], ['redirect', 'expected HTTP 200, got 302'], ['database down', 'expected health JSON'],
    ['cached readiness', 'expected health endpoint to be no-store'],
  ]) {
    proxy = mode;
    const { code, logs, errors } = await run();
    assert.equal(code, 1);
    assert.equal(logs.length, 6);
    assert.equal(errors.length, 1);
    assert.ok(errors[0].startsWith('FAIL web proxy to API and database'), errors[0]);
    assert.ok(errors[0].includes(reason), errors[0]);
    console.log(`PASS smoke rejects proxy ${mode} without masking healthy paths`);
  }
  proxy = 'healthy';
  proxyLive = ok;
  const wrongLive = await run();
  assert.equal(wrongLive.code, 1);
  assert.equal(wrongLive.logs.length, 6);
  assert.equal(wrongLive.errors.length, 1);
  assert.match(wrongLive.errors[0], /^FAIL web proxy to API liveness.*expected process-only liveness JSON/);
  console.log('PASS readiness cannot accidentally stand in for proxied liveness');
  proxyLive = live;
  embedFallback = true;
  const embed = await run();
  assert.equal(embed.code, 1);
  assert.equal(embed.logs.length, 6);
  assert.equal(embed.errors.length, 1);
  assert.match(embed.errors[0], /^FAIL web proxy to in-context editor host script/);
  console.log('PASS smoke rejects an HTML fallback on the embed host script route');
  embedFallback = false;
  missingDeepLink = true;
  const deepLink = await run();
  assert.equal(deepLink.code, 1);
  assert.equal(deepLink.logs.length, 6);
  assert.equal(deepLink.errors.length, 1);
  assert.match(deepLink.errors[0], /^FAIL web login deep link.*expected HTTP 200, got 404/);
  console.log('PASS smoke detects a missing web login deep link even if the home page works');
  missingDeepLink = false;
  missingBundle = true;
  const bundle = await run();
  assert.equal(bundle.code, 1);
  assert.equal(bundle.logs.length, 6);
  assert.equal(bundle.errors.length, 1);
  assert.match(bundle.errors[0], /^FAIL web app shell.*expected the Angular entry bundle as JavaScript/);
  console.log('PASS smoke detects an HTML fallback in place of the Angular entry bundle');
  missingBundle = false;
  missingStyles = true;
  const styles = await run();
  assert.equal(styles.code, 1);
  assert.equal(styles.logs.length, 6);
  assert.equal(styles.errors.length, 1);
  assert.match(styles.errors[0], /^FAIL web app shell.*expected the Angular stylesheet as CSS/);
  console.log('PASS smoke rejects an HTML fallback in place of the Angular stylesheet');
  missingStyles = false;
  cacheLogin = true;
  const cached = await run();
  assert.equal(cached.code, 1);
  assert.equal(cached.logs.length, 6);
  assert.equal(cached.errors.length, 1);
  assert.match(cached.errors[0], /^FAIL web login deep link.*expected app shell to require revalidation/);
  console.log('PASS smoke detects cached HTML at a login deep link even if the home shell revalidates');
} finally {
  api.close();
  web.close();
}
