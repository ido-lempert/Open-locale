import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createClient, OpenLocaleError } from '../src/index.mjs';

const publication = (text, locale = 'en') => {
  const body = JSON.stringify({ version: 1, branch: 'main', locale, translations: { hello: text } });
  return { body, headers: { etag: 'W/"v1-' + locale + '"', 'x-openlocale-bundle-sha256': createHash('sha256').update(body).digest('hex') } };
};
const notModified = headers => new Response(null, { status: 304, headers });
const response = entry => new Response(entry.body, { headers: entry.headers });
const clientFor = (fetchImpl) => createClient({ url:'https://example.invalid', token:'local-fixture', fetchImpl });

const en = publication('Hello');
const he = publication('שלום', 'he');
{
  const calls = [];
  const client = clientFor(async (url, opts) => {
    calls.push({ url: new URL(url), opts });
    const expected = calls.at(-1).url.searchParams.get('locale') === 'he' ? he : en;
    return opts.headers['If-None-Match'] ? notModified(expected.headers) : response(expected);
  });
  const first = await client.ota.latestCached('project', 'en');
  assert.equal(first.revalidated, false);
  first.bundle.translations.hello = 'Changed by caller';
  const second = await client.ota.latestCached('project', 'en');
  assert.equal(second.revalidated, true);
  assert.equal(second.bundle.translations.hello, 'Hello');
  assert.equal(calls[1].opts.headers['If-None-Match'], en.headers.etag);
  assert.equal(calls[1].opts.cache, 'no-store');
  assert.equal((await client.ota.latestCached('project', 'he')).bundle.translations.hello, 'שלום');
  assert.equal(calls[2].opts.headers['If-None-Match'], undefined);
  await client.ota.latestCached('project', 'en', { publicationId: 'p1' });
  assert.equal(calls[3].url.searchParams.get('publicationId'), 'p1');
  assert.equal(calls[3].opts.headers['If-None-Match'], undefined);
  console.log('PASS verified 304 reuse isolates scope and caller mutations');
}
{
  let requests = 0;
  const client = clientFor(async (_url, opts) => {
    requests++;
    if (requests === 2) return notModified({ etag: en.headers.etag });
    assert.equal(opts.headers['If-None-Match'], undefined);
    return response(en);
  });
  await client.ota.latestCached('p', 'en');
  const refreshed = await client.ota.latestCached('p', 'en');
  assert.equal(refreshed.revalidated, false);
  assert.equal(requests, 3);
  console.log('PASS mismatched 304 makes one unconditional refresh');
}
{
  let status = 200, calls = 0;
  const client = clientFor(async () => {
    calls++;
    if (status === 401) return new Response('{}', { status });
    return status === 304 ? notModified(en.headers) : response(en);
  });
  const r = await Promise.all([client.ota.latestCached('p', 'en'), client.ota.latestCached('p', 'en')]);
  assert.equal(calls, 1);
  assert.notEqual(r[0].bundle, r[1].bundle);
  status = 401;
  await assert.rejects(client.ota.latestCached('p', 'en'), error => error instanceof OpenLocaleError && error.status === 401);
  status = 304;
  await assert.rejects(client.ota.latestCached('p', 'en'), /cached bundle could not be confirmed/);
  assert.equal(calls, 3);
  console.log('PASS same-scope calls share transport and errors never fall back to stale data');
}
{
  const validators = [];
  const client = clientFor(async (url, opts) => {
    validators.push(opts.headers['If-None-Match']);
    if (url.includes('/wild/')) return response({ ...en, headers: { ...en.headers, etag: '*' } });
    return response(en);
  });
  for (let i = 0; i < 9; i++) await client.ota.latestCached('p' + i, 'en');
  await client.ota.latestCached('p8', 'en');
  await client.ota.latestCached('p0', 'en');
  await client.ota.latestCached('wild', 'en');
  await client.ota.latestCached('wild', 'en');
  assert.deepEqual(validators.slice(9), [en.headers.etag, undefined, undefined, undefined]);
  console.log('PASS bounded cache evicts old entries and never forwards a wildcard validator');
}
