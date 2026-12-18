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
    const pin = new URL(url).searchParams.get('publicationId');
    const headers = pin ? { ...expected.headers, 'x-openlocale-publication-id': pin } : expected.headers;
    return opts.headers['If-None-Match'] ? notModified(headers) : response({ ...expected, headers });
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
  const ids = ['first-publication', 'second-publication', 'second-publication'];
  const validators = [];
  const client = clientFor(async (_url, opts) => {
    validators.push(opts.headers['If-None-Match']);
    const headers = { ...en.headers, 'x-openlocale-publication-id': ids[validators.length - 1] };
    return validators.length === 2 ? notModified(headers) : response({ ...en, headers });
  });
  const first = await client.ota.latestCached('p', 'en');
  const refreshed = await client.ota.latestCached('p', 'en');
  assert.deepEqual(validators, [undefined, en.headers.etag, undefined], 'changed publication ID forces an unconditioned pull');
  assert.equal(first.publicationId, 'first-publication');
  assert.equal(refreshed.publicationId, 'second-publication');
  assert.equal(refreshed.revalidated, false);
  console.log('PASS conflicting publication identity on 304 refreshes instead of reusing bytes');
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
{
  const requests = [];
  const client = clientFor(async (url, opts) => {
    const pin = new URL(url).searchParams.get('publicationId');
    requests.push({ path: new URL(url).pathname, pin, etag: opts.headers['If-None-Match'] });
    const headers = pin ? { ...en.headers, 'x-openlocale-publication-id': pin } : en.headers;
    return opts.headers['If-None-Match'] ? notModified(headers) : response({ ...en, headers });
  });
  await client.ota.latestCached('p', 'en');
  const fresh = await client.ota.versionCached('p', 1, 'en', { publicationId: 'p1' });
  const reuse = await client.ota.versionCached('p', 1, 'en', { publicationId: 'p1' });
  const otherPin = await client.ota.versionCached('p', 1, 'en', { publicationId: 'other' });
  assert.equal(fresh.revalidated, false);
  assert.equal(reuse.revalidated, true);
  assert.equal(reuse.bundle.version, 1);
  assert.equal(otherPin.revalidated, false);
  await assert.rejects(client.ota.versionCached('p', 2, 'en'), /OTA bundle does not match requested scope/);
  assert.deepEqual(requests, [
    { path: '/api/projects/p/ota/latest', pin: null, etag: undefined },
    { path: '/api/projects/p/ota/1/en', pin: 'p1', etag: undefined },
    { path: '/api/projects/p/ota/1/en', pin: 'p1', etag: en.headers.etag },
    { path: '/api/projects/p/ota/1/en', pin: 'other', etag: undefined },
    { path: '/api/projects/p/ota/2/en', pin: null, etag: undefined },
  ]);
  console.log('PASS managed version cache is scoped to requested version and publication pin');
}

{
  const calls = [];
  const body = JSON.stringify({ version: 1, branch: 'main', locale: 'en', translations: { hello: 'Hello' }, pluralForms: { hello: { one: '', other: 'Hello' } } });
  const enriched = { body, headers: { etag: 'W/"v1-en-plurals"', 'x-openlocale-bundle-sha256': createHash('sha256').update(body).digest('hex') } };
  const client = clientFor(async (url, opts) => {
    const expected = new URL(url).searchParams.get('includePluralForms') === 'true' ? enriched : en;
    calls.push(opts.headers['If-None-Match']);
    return opts.headers['If-None-Match'] ? notModified(expected.headers) : response(expected);
  });
  await client.ota.versionCached('p', 1, 'en');
  const enrichedPull = await client.ota.versionCached('p', 1, 'en', { includePluralForms: true });
  const enrichedReuse = await client.ota.versionCached('p', 1, 'en', { includePluralForms: true });
  const flatReuse = await client.ota.versionCached('p', 1, 'en');
  assert.deepEqual(calls, [undefined, undefined, enriched.headers.etag, en.headers.etag]);
  assert.equal(enrichedPull.revalidated, false);
  assert.equal(enrichedReuse.bundle.pluralForms.hello.one, '');
  assert.equal(flatReuse.bundle.pluralForms, undefined);
  console.log('PASS OTA cache separates the flat and plural representations of a version');
}

{
  let corruptPin = false;
  const client = clientFor(async (_url, opts) => {
    const headers = { ...en.headers, 'x-openlocale-publication-id': corruptPin ? 'different' : 'pin' };
    return opts.headers['If-None-Match'] ? notModified(headers) : response({ ...en, headers });
  });
  const options = { publicationId: 'pin' };
  await client.ota.latestCached('p', 'en', options);
  corruptPin = true;
  await assert.rejects(client.ota.latestCached('p', 'en', options), /did not confirm the requested publication/);
  corruptPin = false;
  assert.equal((await client.ota.latestCached('p', 'en', options)).revalidated, false);
  console.log('PASS wrong pin on conditional OTA response does not serve or preserve a cached copy');
}
