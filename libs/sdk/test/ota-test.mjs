// SDK OTA contract: integrity verification, conditional revalidation, scope
// matching and error precedence, against synthetic responses only.
// A corrupted or tampered bundle must NEVER resolve as data.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { createClient, OpenLocaleError } from '../src/index.mjs';

let count = 0;
const pass = name => { console.log(`PASS ${name}`); count++; };

const bundle = { version: 1, branch: 'main', translations: { greeting: 'Hello' } };
const digestOf = body => createHash('sha256').update(body).digest('hex');

// Client whose fetch answers every pull with the given status/body/headers,
// recording the request headers for inspection.
function fakePull({ status = 200, body = '', headers = {} } = {}) {
  const calls = [];
  const client = createClient({
    url: 'https://example.invalid',
    token: 'test-only',
    fetchImpl: async (url, options) => {
      calls.push({ url: new URL(url), headers: options.headers, cache: options.cache });
      return new Response(status === 304 ? null : body, { status, headers });
    },
  });
  return { client, calls };
}
const signed = data => {
  const body = JSON.stringify(data);
  return { body, headers: { 'x-openlocale-bundle-sha256': digestOf(body) } };
};

// 1. A signed fresh bundle resolves with its digest, ETag and parsed bundle.
{
  const { body, headers } = signed(bundle);
  const { client, calls } = fakePull({ body, headers: { ...headers, etag: '"v1"' } });
  const result = await client.ota.latest('p', 'en');
  assert.equal(calls[0].cache, 'no-store');
  assert.equal(result.notModified, false);
  assert.equal(result.etag, '"v1"');
  assert.equal(result.sha256, headers['x-openlocale-bundle-sha256']);
  assert.deepEqual(result.bundle, bundle);
  pass('OTA fresh signed bundle resolves with etag, digest and bundle');
}

// 2. An absent response ETag resolves to null, never to undefined or the
// request expression.
{
  const { body, headers } = signed(bundle);
  const { client } = fakePull({ body, headers });
  const result = await client.ota.latest('p', 'en');
  assert.equal(result.etag, null);
  assert.equal(result.publicationId, null);
  pass('OTA fresh bundle without ETag resolves etag null');
}

// 3. Conditional revalidation: If-None-Match is sent, and a 304 resolves to
// { notModified: true } with the SELECTED response ETag, the digest header
// passed through for the caller to compare, and no bundle at all. The SDK
// cannot verify the caller's cached body bytes on a 304.
{
  const { client, calls } = fakePull({
    status: 304,
    headers: { etag: '"v2"', 'x-openlocale-bundle-sha256': 'not-even-hex' },
  });
  const result = await client.ota.latest('p', 'en', { etag: '"v1"' });
  assert.equal(calls[0].headers['If-None-Match'], '"v1"');
  assert.equal(calls[0].cache, 'no-store');
  assert.equal(result.notModified, true);
  assert.equal(result.etag, '"v2"');
  assert.equal(result.sha256, 'not-even-hex'); // passthrough, caller compares
  assert.equal('bundle' in result, false);
  pass('OTA 304 sends If-None-Match and returns etag+digest without a bundle');
}
{
  const { client } = fakePull({ status: 304 });
  const result = await client.ota.latest('p', 'en');
  assert.equal(result.etag, null);
  assert.equal(result.sha256, null);
  assert.equal(result.publicationId, null);
  pass('OTA 304 without headers resolves etag and digest null');
}

// 4. A body whose bytes do not match the digest header rejects, even though
// the JSON itself is well formed. No partial bundle escapes.
{
  const body = JSON.stringify(bundle);
  const { client } = fakePull({ body, headers: { 'x-openlocale-bundle-sha256': digestOf(body + ' ') } });
  const error = await client.ota.latest('p', 'en').catch(e => e);
  assert(error instanceof OpenLocaleError);
  assert.equal(error.message, 'OTA bundle integrity check failed: digest mismatch');
  pass('OTA tampered body rejects on digest mismatch');
}

// 5. Missing or malformed digest headers reject before the bundle is read;
// only lowercase hex is a digest.
for (const [label, header] of [
  ['absent', undefined],
  ['not hex', 'invalid'],
  ['uppercase', digestOf('x').toUpperCase()],
  ['truncated', digestOf('x').slice(0, 63)],
]) {
  const { client } = fakePull({ body: JSON.stringify(bundle), headers: header === undefined ? {} : { 'x-openlocale-bundle-sha256': header } });
  const error = await client.ota.latest('p', 'en').catch(e => e);
  assert(error instanceof OpenLocaleError);
  assert.equal(error.message, 'OTA bundle missing its integrity digest');
  pass(`OTA digest ${label} rejects as missing`);
}

// 6. HTTP errors take precedence over integrity: a signed error body still
// surfaces as an OpenLocaleError with status, path and joined message.
{
  const { client } = fakePull({ status: 403, body: JSON.stringify({ message: ['First', 'Second'] }) });
  const error = await client.ota.latest('p', 'en', { branch: 'feature' }).catch(e => e);
  assert(error instanceof OpenLocaleError);
  assert.equal(error.status, 403);
  assert.equal(error.message, 'First; Second');
  assert.equal(error.path, '/projects/p/ota/latest?branch=feature&locale=en');
  pass('OTA error status precedes integrity and joins array messages');
}

// 7. Scope matching: the returned bundle must be the branch, locale and
// version that were requested.
for (const [label, data, run] of [
  ['branch mismatch', { ...bundle, branch: 'other' }, c => c.ota.latest('p', 'en')],
  ['explicit branch mismatch', bundle, c => c.ota.latest('p', 'en', { branch: 'feature' })],
  ['locale mismatch', { ...bundle, locale: 'he' }, c => c.ota.latest('p', 'en')],
  ['version mismatch', { ...bundle, version: 2 }, c => c.ota.version('p', 1, 'en')],
]) {
  const { body, headers } = signed(data);
  const { client } = fakePull({ body, headers });
  const error = await run(client).catch(e => e);
  assert(error instanceof OpenLocaleError);
  assert.equal(error.message, 'OTA bundle does not match requested scope');
  pass(`OTA scope ${label} rejects`);
}
{
  // A bundle without a locale field is acceptable for either pull.
  const { body, headers } = signed(bundle);
  const { client } = fakePull({ body, headers });
  assert.equal((await client.ota.version('p', 1, 'en')).bundle.version, 1);
  pass('OTA bundle without a locale field matches any requested locale');
}

// 8. Version bounds: stored versions are int32; larger or fractional values
// are invalid required fields.
for (const [label, version, ok] of [
  ['int32 maximum', 2147483647, true],
  ['above int32', 2147483648, false],
  ['fractional', 1.5, false],
  ['zero', 0, false],
]) {
  const { body, headers } = signed({ ...bundle, version });
  const { client } = fakePull({ body, headers });
  const result = await client.ota.latest('p', 'en').catch(e => e);
  if (ok) assert.equal(result.bundle.version, version);
  else {
    assert(result instanceof OpenLocaleError);
    assert.equal(result.message, 'OTA bundle has invalid required fields');
  }
  pass(`OTA version bound ${label} ${ok ? 'accepted' : 'rejected'}`);
}

// 9. Both pulls carry the token and no body; OTA never sends a JSON
// content-type payload.
{
  const { body, headers } = signed({ version: 3, branch: 'dev', translations: bundle.translations });
  const { client, calls } = fakePull({ body, headers: {...headers, 'x-openlocale-publication-id': 'pub-1'} });
  await client.ota.version('p', 3, 'he', { branch: 'dev', publicationId: 'pub-1' });
  assert.equal(calls[0].url.pathname, '/api/projects/p/ota/3/he');
  assert.deepEqual([...calls[0].url.searchParams.entries()], [['branch', 'dev'], ['publicationId', 'pub-1']]);
  assert.equal(calls[0].headers['X-Api-Key'], 'test-only');
  assert.equal(calls[0].headers['Content-Type'], undefined);
  pass('OTA version pull sends token, path and query without a JSON body');
}

{
  const forms = { greeting: { one: '', other: 'Hello everyone' } };
  const { client, calls } = fakePull(signed({ ...bundle, pluralForms: forms }));
  const result = await client.ota.latest('p', 'en', { includePluralForms: true });
  assert.equal(calls[0].url.searchParams.get('includePluralForms'), 'true');
  assert.deepEqual(result.bundle.pluralForms, forms);
  const version = await client.ota.version('p', 1, 'en', { includePluralForms: true });
  assert.equal(calls[1].url.searchParams.get('includePluralForms'), 'true');
  assert.deepEqual(version.bundle.pluralForms, forms);
  for (const invalid of [undefined, [], { greeting: [] }, { greeting: { one: 'No other' } }, { greeting: { other: false } }]) {
    const broken = fakePull(signed({ ...bundle, pluralForms: invalid }));
    await assert.rejects(broken.client.ota.latest('p', 'en', { includePluralForms: true }), /invalid plural forms/);
  }
  const legacy = fakePull(signed({ ...bundle, pluralForms: null }));
  assert.equal((await legacy.client.ota.latest('p', 'en', { includePluralForms: true })).bundle.pluralForms, null);
  pass('OTA plural options reach both reads and require an explicit valid plural map or null');
}

{
  const signedBody = signed(bundle);
  for (const observed of ['other', undefined]) {
    const headers = observed ? { 'x-openlocale-publication-id': observed } : {};
    const fresh = fakePull({ body: signedBody.body, headers: { ...signedBody.headers, ...headers } });
    const revalidated = fakePull({ status: 304, headers: { ...signedBody.headers, ...headers, etag: '"v1"' } });
    await assert.rejects(fresh.client.ota.latest('p', 'en', { publicationId: 'p1' }), /did not confirm the requested publication/);
    await assert.rejects(revalidated.client.ota.version('p', 1, 'en', { publicationId: 'p1', etag: '"v1"' }), /did not confirm the requested publication/);
  }
  pass('pinned OTA 200 and 304 require a matching publication response header');
}

{
  const { client, calls } = fakePull(signed(bundle));
  const invalidVersions = [undefined, null, '1', true, NaN, Infinity, 0, -1, 1.5, 2147483648, { toString() { return '1'; } }];
  for (const method of ['version', 'versionCached']) {
    for (const version of invalidVersions) {
      await assert.rejects(client.ota[method]('p', version, 'en'), error =>
        error instanceof OpenLocaleError && error.status === 0 && error.path === '/projects/p/ota' &&
        /positive 32-bit integer/.test(error.message));
      assert.equal(calls.length, 0, 'invalid version must not send a fetch');
    }
  }
  pass('both OTA version methods reject invalid inputs before making a request');
}
{
  const version = 2147483647;
  const { client, calls } = fakePull(signed({ ...bundle, version }));
  assert.equal((await client.ota.version('p', version, 'en')).bundle.version, version);
  assert.equal((await client.ota.versionCached('p', version, 'en')).bundle.version, version);
  assert(calls.every(call => call.url.pathname.endsWith('/ota/2147483647/en')));
  pass('both OTA version methods accept the highest supported integer');
}

{
  const row = {id:'pub-1',version:1,branch:'preview',createdAt:'2026-12-19T01:00:00.000Z',locales:['en','he'],translations:3};
  const {client,calls} = fakePull({body:JSON.stringify([{...row, payload:{en:{private:'not part of metadata'}}}])});
  assert.deepEqual(await client.ota.listPublications('project/with namespace'), [row]);
  assert.equal(calls[0].url.pathname, '/api/projects/project%2Fwith%20namespace/ota');
  assert.equal(calls[0].url.search, '');
  assert.equal(calls[0].headers['X-Api-Key'], 'test-only');
  assert.deepEqual(await fakePull({body:'[]'}).client.ota.listPublications('p'), []);
  pass('SDK lists only project-wide publication metadata with the read token');
  for (const data of [{items:[row]}, [row, null], [{...row,id:''}], [{...row,version:0}],
    [{...row,branch:''}], [{...row,createdAt:'2026-02-30T00:00:00.000Z'}],
    [{...row,locales:['en',12]}], [{...row,translations:-1}], [{...row,translations:{en:'text'}}]]) {
    await assert.rejects(fakePull({body:JSON.stringify(data)}).client.ota.listPublications('p'),
      error => error instanceof OpenLocaleError && error.status === 200 && /invalid publication metadata/.test(error.message));
  }
  await assert.rejects(fakePull({status:403, body:'{"message":"Forbidden"}'}).client.ota.listPublications('p'),
    error => error instanceof OpenLocaleError && error.status === 403 && error.message === 'Forbidden');
  pass('SDK rejects malformed publication lists and preserves HTTP errors');
}

console.log(`SDK OTA contract ${count} checks passed`);
