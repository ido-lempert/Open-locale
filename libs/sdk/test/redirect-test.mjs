// SDK redirect contract: every entry point calls fetch with redirect:'error',
// so a redirect response rejects instead of being followed, and the API token
// and request body are never forwarded to the redirect target - same origin
// or cross origin. Local loopback servers only, no external network.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createClient } from '../src/index.mjs';

let count = 0;
const pass = name => { console.log(`PASS ${name}`); count++; };

// 1. Static contract: every entry point passes redirect:'error' to fetch.
const entryPoints = [
  ['request', c => c.request('/x')],
  ['request raw', c => c.request('/x', { raw: true })],
  ['projects.list', c => c.projects.list()],
  ['projects.get', c => c.projects.get('p')],
  ['keys.list', c => c.keys.list('p')],
  ['keys.create', c => c.keys.create('p', 'n')],
  ['translations.get', c => c.translations.get('p', 'en')],
  ['translations.put', c => c.translations.put('p', 'k', 'en', 'v')],
  ['translations.history', c => c.translations.history('p', 'k', 'en')],
  ['ota.latest', c => c.ota.latest('p', 'en').catch(() => {})],
  ['ota.version', c => c.ota.version('p', 1, 'en').catch(() => {})],
  ['io.importEntries', c => c.io.importEntries('p', 'en', {})],
  ['io.exportText', c => c.io.exportText('p', 'en', 'po')],
];
for (const [name, run] of entryPoints) {
  let init;
  const client = createClient({
    url: 'https://example.invalid',
    token: 'test-only',
    fetchImpl: async (url, options) => {
      init = options;
      return new Response('{}', { status: 200, headers: { 'Content-Type': 'application/json' } });
    },
  });
  await run(client).catch(() => {});
  assert.equal(init.redirect, 'error');
  assert.equal(init.headers['X-Api-Key'], 'test-only');
  pass(`redirect option ${name} passes redirect:error with the token`);
}

// 2. Live contract: a redirect never reaches its target with the token or
// body, for every redirect status, same-origin and cross-origin.
let targetHits, tokenAtTarget, bodyAtTarget, redirectStatus, sameOrigin;
const target = createServer((req, res) => {
  targetHits++;
  tokenAtTarget ||= req.headers['x-api-key'] !== undefined;
  req.resume();
  req.on('end', () => { res.setHeader('Content-Type', 'application/json'); res.end('{}'); });
});
const origin = createServer((req, res) => {
  if (req.url === '/destination') { req.resume(); req.on('end', () => res.end('{}')); return; }
  const location = sameOrigin ? '/destination' : `http://127.0.0.1:${target.address().port}/destination`;
  res.writeHead(redirectStatus, { Location: location });
  res.end();
});
const listen = server => new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
try {
  await listen(target);
  await listen(origin);
  const client = createClient({ url: `http://127.0.0.1:${origin.address().port}`, token: 'fake-redirect-test' });
  for (const status of [301, 302, 303, 307, 308]) {
    redirectStatus = status;
    for (const local of [false, true]) {
      sameOrigin = local;
      for (const [label, run] of [
        ['request', () => client.projects.list()],
        ['OTA', () => client.ota.latest('project', 'en')],
        ['raw export', () => client.io.exportText('project', 'en', 'po')],
        ['import write', () => client.io.importEntries('project', 'en', { 'private-test-only': 'fake-text' })],
        ['translation write', () => client.translations.put('project', 'key', 'en', 'fake-text')],
      ]) {
        targetHits = 0; tokenAtTarget = false;
        const error = await run().then(() => null).catch(e => e);
        assert(error, `${status} ${label}: expected rejection`);
        assert.equal(targetHits, 0);
        assert.equal(tokenAtTarget, false);
        pass(`redirect ${status} ${local ? 'same' : 'cross'}-origin ${label} rejects and target sees nothing`);
      }
    }
  }
} finally {
  origin.closeAllConnections(); target.closeAllConnections();
  await Promise.all([origin, target].map(server => new Promise(resolve => server.close(resolve))));
}

// 3. A 304 is a 3xx but not a redirect: OTA treats it as cache revalidation,
// not as an error and not as a follow.
{
  const client = createClient({
    url: 'https://example.invalid',
    token: 'test-only',
    fetchImpl: async () => new Response(null, { status: 304, headers: { etag: '"v9"' } }),
  });
  const result = await client.ota.latest('p', 'en', { etag: '"v8"' });
  assert.equal(result.notModified, true);
  assert.equal(result.etag, '"v9"');
  pass('redirect-adjacent 304 resolves as notModified, not an error');
}

console.log(`SDK redirect contract ${count} checks passed`);
