// Uses only an empty local page, the checked-out SDK, and the disposable API.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import puppeteer from 'puppeteer-core';

const sdkFiles = new Map(['index.mjs', 'render.mjs'].map(name => [
  `/${name}`, readFileSync(new URL(`../../libs/sdk/src/${name}`, import.meta.url)),
]));

export async function startSdkTestPage() {
  const server = createServer((req, res) => {
    if (req.url === '/') {
      res.setHeader('Content-Type', 'text/html');
      res.end('<!doctype html><title>Local OTA SDK integration</title>');
    } else if (sdkFiles.has(req.url)) {
      res.setHeader('Content-Type', 'text/javascript');
      res.end(sdkFiles.get(req.url));
    } else {
      res.statusCode = 404;
      res.end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  return {
    origin: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((resolve, reject) => server.close(error => error ? reject(error) : resolve())),
  };
}

export async function verifyPinnedSdkCors({ origin, apiOrigin, token, project, pin }) {
  const browser = await puppeteer.launch({
    executablePath: process.env.PUPPETEER_EXECUTABLE_PATH ?? '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
  try {
    const page = await browser.newPage();
    const endpoint = `${apiOrigin}/api/projects/${project}/ota/1/en?publicationId=${pin}`;
    const unpinned = `${apiOrigin}/api/projects/${project}/ota/latest?locale=en`;
    const allowed = new Set([origin + '/', origin + '/index.mjs', origin + '/render.mjs', origin + '/favicon.ico', endpoint, unpinned]);
    const seen = [];
    await page.setRequestInterception(true);
    page.on('request', req => allowed.has(req.url()) ? req.continue() : req.abort());
    page.on('response', res => {
      if (res.url() === endpoint && res.request().method() === 'GET') seen.push(res.status());
    });
    await page.goto(origin);
    const result = await page.evaluate(async ({ apiOrigin, token, project, pin }) => {
      const { createClient } = await import('/index.mjs');
      const client = createClient({ url: apiOrigin, token });
      const discovered = await client.ota.latest(project, 'en');
      if (!discovered.publicationId) throw new Error('Latest pull did not expose a publication ID');
      const pinOption = { publicationId: discovered.publicationId };
      const first = await client.ota.version(project, 1, 'en', pinOption);
      const second = await client.ota.version(project, 1, 'en', { ...pinOption, etag: first.etag });
      const initial = await client.ota.versionCached(project, 1, 'en', pinOption);
      const revalidated = await client.ota.versionCached(project, 1, 'en', pinOption);
      return {
        crossOrigin: apiOrigin !== location.origin,
        discovered: discovered.publicationId === pin && discovered.bundle.version === 1,
        manual: first.publicationId === pin && second.publicationId === pin && !first.notModified && second.notModified && !('bundle' in second) &&
          first.bundle.translations['app.title'] === 'Title' && first.etag !== null && first.etag === second.etag &&
          /^[a-f0-9]{64}$/.test(first.sha256) && first.sha256 === second.sha256,
        managed: initial.publicationId === pin && revalidated.publicationId === pin && !initial.revalidated && revalidated.revalidated && revalidated.sha256 === first.sha256 &&
          revalidated.bundle.translations['app.title'] === 'Title',
      };
    }, { apiOrigin, token, project, pin });
    assert.deepEqual(result, { crossOrigin: true, discovered: true, manual: true, managed: true });
    assert.deepEqual(seen, [200, 304, 200, 304]);
  } finally {
    await browser.close();
  }
}
