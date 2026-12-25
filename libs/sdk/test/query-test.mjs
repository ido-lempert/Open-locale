// SDK query-parameter contract: exact query strings, encoding, and option
// handling on the fetch-facing URL. Synthetic responses only, no network.
import assert from 'node:assert/strict';
import { createClient } from '../src/index.mjs';

let count = 0;
const pass = name => { console.log(`PASS ${name}`); count++; };

// Capturing fetch: records the URL and init, answers with the smallest
// response each entry point accepts (OTA calls fail on the missing digest,
// which still leaves the request fully observable).
let seen;
const client = createClient({
  url: 'https://example.invalid',
  token: 'test-only',
  fetchImpl: async (url, options) => {
    seen = { url: new URL(url), options };
    if (seen.url.pathname.endsWith('/tmx')) return new Response('<tmx version="1.4"><body/></tmx>', {
      headers:{'Content-Type':'application/x-tmx+xml; charset=utf-8'},
    });
    if (seen.url.pathname.endsWith('/csv') && seen.url.searchParams.get('mode') === 'raw') return new Response('key,value\n', {
      headers:{'Content-Type':'text/csv; charset=utf-8','X-OpenLocale-CSV-Mode':'raw'},
    });
    const importLocale = /\/import\/([^/]+)$/.exec(seen.url.pathname)?.[1];
    const response = seen.url.pathname.includes('/import-bundle/') ? {
      format: 'json', branch: seen.url.searchParams.get('branch') ?? 'main', imported: [], skipped: [], failedLocales: [],
    } : importLocale ? {
      locale: decodeURIComponent(importLocale), branch: seen.url.searchParams.get('branch') ?? 'main', status: 'COMPLETED', keysCreated: 0, translationsUpserted: 0, unchangedSkipped: 0, failed: 0,
      ...(seen.url.searchParams.has('dryRun') ? { dryRun: true } : { importId: 'saved-run' }),
    } : seen.url.pathname.endsWith('/tm/suggest') ? {suggestions:[]} : {};
    return new Response(JSON.stringify(response), { status: 200, headers: { 'Content-Type': 'application/json' } });
  },
});

const query = () => [...seen.url.searchParams.entries()];
const ota = run => run().catch(() => {}); // digest failure is expected here

// 1. No options means no query string at all - no dangling '?' or empty keys.
for (const [name, run] of [
  ['projects.list', () => client.projects.list()],
  ['keys.list', () => client.keys.list('p')],
  ['keys.create', () => client.keys.create('p', 'n')],
  ['translations.get', () => client.translations.get('p', 'en')], // flat=true is added below
  ['translations.put', () => client.translations.put('p', 'k', 'en', 'v')],
  ['ota.latest', () => ota(() => client.ota.latest('p', 'en'))],
  ['ota.version', () => ota(() => client.ota.version('p', 1, 'en'))],
  ['io.importEntries', () => client.io.importEntries('p', 'en', {})],
  ['io.exportText', () => client.io.exportText('p', 'en', 'po')],
]) {
  await run();
  if (name === 'translations.get') {
    assert.deepEqual(query(), [['flat', 'true']]);
    pass(`query ${name} adds only flat=true without branch`);
  } else if (name === 'ota.latest') {
    assert.deepEqual(query(), [['locale', 'en']]);
    pass(`query ${name} adds only locale without branch`);
  } else {
    assert.equal(seen.url.search, '');
    pass(`query ${name} emits no query string without options`);
  }
}

// 2. Special characters survive a round trip: the server reads back exactly
// what the caller passed, and no fragment ever leaks into the URL.
const nasty = 'a&b=c%d#e+f g\x00שלום';
for (const [name, run, param] of [
  ['keys.list branch', () => client.keys.list('p', { branch: nasty }), 'branch'],
  ['keys.list search', () => client.keys.list('p', { search: nasty }), 'search'],
  ['translations.put branch', () => client.translations.put('p', 'k', 'en', 'v', { branch: nasty }), 'branch'],
  ['ota.latest locale', () => ota(() => client.ota.latest('p', nasty)), 'locale'],
  ['ota.latest publicationId', () => ota(() => client.ota.latest('p', 'en', { publicationId: nasty })), 'publicationId'],
]) {
  await run();
  assert.equal(seen.url.searchParams.get(param), nasty);
  assert.equal(seen.url.hash, '');
  pass(`query ${name} round-trips special characters`);
}

// 3. Exact parameter order is part of the contract: branch first, then extras
// in the order the SDK lists them.
await client.translations.get('p', 'en', { branch: 'b' });
assert.deepEqual(query(), [['branch', 'b'], ['flat', 'true']]);
pass('query translations.get order is branch,flat');
await ota(() => client.ota.latest('p', 'en', { branch: 'b', publicationId: 'pub' }));
assert.deepEqual(query(), [['branch', 'b'], ['locale', 'en'], ['publicationId', 'pub']]);
pass('query ota.latest order is branch,locale,publicationId');
await ota(() => client.ota.version('p', 2, 'en', { branch: 'b', publicationId: 'pub' }));
assert.deepEqual(query(), [['branch', 'b'], ['publicationId', 'pub']]);
assert.equal(seen.url.pathname, '/api/projects/p/ota/2/en');
pass('query ota.version keeps version and locale in the path, branch+pin in query');

// 4. dryRun is sent only as the literal string 'true'; false and undefined
// leave it out entirely so a preview flag can never become a real import.
await client.io.importEntries('p', 'en', {}, { dryRun: true });
assert.deepEqual(query(), [['dryRun', 'true']]);
pass('query dryRun true is sent as the string true');
for (const [label, value] of [['false', false], ['undefined', undefined]]) {
  await client.io.importEntries('p', 'en', {}, { dryRun: value });
  assert.equal(seen.url.searchParams.has('dryRun'), false);
  pass(`query dryRun ${label} is omitted`);
}

// 5. An explicit empty publication pin is sent (the server rejects empty
// pins), while null and undefined are skipped.
await ota(() => client.ota.latest('p', 'en', { publicationId: '' }));
assert.deepEqual(query(), [['locale', 'en'], ['publicationId', '']]);
pass('query empty publicationId is sent verbatim');
for (const [label, value] of [['null', null], ['undefined', undefined]]) {
  await ota(() => client.ota.latest('p', 'en', { publicationId: value }));
  assert.equal(seen.url.searchParams.has('publicationId'), false);
  pass(`query ${label} publicationId is omitted`);
}

// 6. The conditional-revalidation etag is a request header, never a query
// parameter.
await ota(() => client.ota.latest('p', 'en', { etag: '"v1"', branch: 'b' }));
assert.equal(seen.options.headers['If-None-Match'], '"v1"');
assert.equal(seen.url.searchParams.has('etag'), false);
pass('query etag travels as If-None-Match, not as a parameter');
await ota(() => client.ota.latest('p', 'en'));
assert.equal(seen.options.headers['If-None-Match'], undefined);
pass('query no etag means no If-None-Match header');

// 7. Query options never smuggle a second '?' or fragment into the path.
await client.keys.list('p', { branch: 'x?y=z' });
assert.equal(seen.url.searchParams.get('branch'), 'x?y=z');
assert.equal([...seen.url.searchParams.keys()].length, 1);
pass('query value containing ? stays a single value');

// Plural metadata belongs in the existing REST bodies, not the URL.
await client.keys.create('p', 'items', { branch: 'release', isPlural: true });
assert.deepEqual(JSON.parse(seen.options.body), { name: 'items', branch: 'release', isPlural: true });
assert.deepEqual(query(), [['branch', 'release']]);
pass('plural creation sends flags and the branch in the body');
await client.keys.create('p', 'plain', { isPlural: false });
assert.deepEqual(JSON.parse(seen.options.body), { name: 'plain', isPlural: false });
pass('explicit false is sent without a branch');
await client.translations.put('p', 'k', 'en', '', { pluralForms: { one: '', other: 'items' } });
assert.deepEqual(JSON.parse(seen.options.body), { locale: 'en', value: '', pluralForms: { one: '', other: 'items' } });
pass('plural save sends exact base and form strings');
await client.translations.put('p', 'k', 'en', 'legacy');
assert.deepEqual(JSON.parse(seen.options.body), { locale: 'en', value: 'legacy' });
pass('legacy plain save omits plural forms');

await client.translations.put('p', 'k', 'en', 'create', { expectedVersion: 0 });
assert.deepEqual(JSON.parse(seen.options.body), { locale: 'en', value: 'create', expectedVersion: 0 });
pass('create-only translation sends version zero');
const rowId = '00000000-0000-4000-8000-000000000001';
await client.translations.put('p', 'k', 'en', 'update', { expectedVersion: 2, expectedRowId: rowId });
assert.deepEqual(JSON.parse(seen.options.body), { locale: 'en', value: 'update', expectedVersion: 2, expectedRowId: rowId });
pass('conditional translation sends exact version and row identity');
const requestBeforeInvalid = seen;
for (const options of [{ expectedRowId: rowId }, { expectedVersion: 0, expectedRowId: rowId }, { expectedVersion: null }, { expectedVersion: -1 }, { expectedVersion: 1.5 }, { expectedVersion: 1, expectedRowId: null }]) {
  await assert.rejects(async () => client.translations.put('p', 'k', 'en', 'invalid', options), { name: 'OpenLocaleError', status: 0 });
  assert.equal(seen, requestBeforeInvalid);
}
pass('invalid conditional options cannot fall back to an unguarded request');

await client.translations.setStatus('p', 'k', 'h/e', 'REVIEWED', { expectedVersion: 2, expectedRowId: rowId });
assert.equal(seen.url.pathname, '/api/projects/p/keys/k/translations/h%2Fe/status');
assert.equal(seen.options.method, 'PATCH');
assert.equal(seen.options.redirect, 'error');
assert.deepEqual(JSON.parse(seen.options.body), { status: 'REVIEWED', expectedVersion: 2, expectedRowId: rowId });
pass('review uses the encoded locale path and both preconditions');
const lastReviewRequest = seen;
for (const guard of [undefined, {}, { expectedVersion: 2 }, { expectedRowId: rowId }, { expectedVersion: 0, expectedRowId: rowId }]) {
  await assert.rejects(async () => client.translations.setStatus('p', 'k', 'en', 'REVIEWED', guard), { name: 'OpenLocaleError', status: 0 });
  assert.equal(seen, lastReviewRequest);
}
pass('review never sends without both valid preconditions');

await client.translations.history('p/a', 'k#b', 'he?x=1');
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/keys/k%23b/translations/he%3Fx%3D1/history');
assert.equal(seen.url.search, '');
assert.equal(seen.options.method, 'GET');
assert.equal(seen.options.body, undefined);
assert.equal(seen.options.redirect, 'error');
pass('history is a read-only request with literal scope components');

assert.equal(typeof client.io.importText, 'function', 'SDK exposes importText for supported text formats');
for (const [format, field] of Object.entries({csv:'csv', android:'xml', ios:'strings', stringsdict:'stringsdict',
  po:'po', pot:'pot', xliff:'xliff', resx:'resx', properties:'properties', arb:'arb', yaml:'yaml'})) {
  const body = 'multiline\nנוסח 😀';
  await client.io.importText('p', 'he', format, body, {branch:'preview branch', dryRun:true});
  assert.deepEqual(query(), [['branch', 'preview branch'], ['dryRun', 'true']]);
  assert.equal(seen.url.pathname, '/api/projects/p/import/he');
  assert.equal(seen.options.method, 'POST');
  assert.deepEqual(JSON.parse(seen.options.body), {[field]:body});
}
pass('importText maps every supported format to the correct body field and scope');
const lastTextImport = seen;
for (const args of [['json', '{}'], ['constructor', 'x'], ['CSV', 'x'], ['csv', null], ['csv', 'x', {dryRun:'false'}], ['csv', 'x', {dryRun:null}], ['csv', 'x', {branch:' '}]]) {
  await assert.rejects(() => client.io.importText('p', 'he', ...args), {name:'OpenLocaleError', status:0});
  assert.equal(seen, lastTextImport);
}
await assert.rejects(() => client.io.importText('p', 42, 'csv', 'key,value'), {name:'OpenLocaleError',status:0});
assert.equal(seen, lastTextImport);
pass('importText rejects invalid formats, text, locale and preview options before sending');
await client.io.importText('p', 'he', 'csv', 'key,value\nkey,text', {dryRun:false});
assert.equal(seen.url.search, '');
pass('importText sends explicit false as a normal import without a preview flag');

assert.equal(typeof client.io.listImportRuns, 'function', 'SDK exposes the recent import history read');
await client.io.listImportRuns('p/a');
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/imports');
assert.equal(seen.url.search, '');
assert.equal(seen.options.method, 'GET');
assert.equal(seen.options.body, undefined);
const recentRunRequest = seen;
await assert.rejects(async () => client.io.listImportRuns('..'), {name:'OpenLocaleError',status:0});
assert.equal(seen, recentRunRequest);
pass('import history is a read-only project-wide request with an encoded project ID');

await client.keys.list('p', {branch:'feature', search:'key.', tag:'launch', status:'READY FOR QA', locale:'he', valueSearch:nasty, valueMatch:'exact'});
assert.deepEqual(query(), [['branch','feature'], ['search','key.'], ['tag','launch'], ['status','READY FOR QA'],
  ['locale','he'], ['valueSearch',nasty], ['valueMatch','exact']], 'key query keeps all saved-value filters');
assert.equal(seen.url.hash, '');
pass('key query sends literal saved-value, status, tag and locale filters');
const lastFilteredKeyRequest = seen;
for (const options of [{valueSearch:'text'}, {status:'REVIEWED'}, {valueMatch:'exact',locale:'he'},
  {valueSearch:'',locale:'he'}, {tag:''}, {status:'',locale:'en'}, {valueSearch:'text',valueMatch:'fuzzy',locale:'en'}]) {
  await assert.rejects(async () => client.keys.list('p', options), {name:'OpenLocaleError',status:0});
  assert.equal(seen, lastFilteredKeyRequest);
}
pass('incomplete key filters cannot silently turn into a broader request');

assert.equal(typeof client.tm?.suggest, 'function', 'SDK exposes translation memory suggestions');
assert.equal(typeof client.tm?.exportTmx, 'function');
await client.tm.suggest('p/a', 'he', nasty);
assert.deepEqual(query(), [['locale','he'], ['source',nasty]]);
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/tm/suggest');
assert.equal(seen.url.hash, '');
assert.equal(seen.options.method, 'GET');
assert.equal(seen.options.body, undefined);
await client.tm.exportTmx('p/a', 'x/y');
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/tm/x%2Fy/tmx');
assert.equal(seen.url.search, '');
assert.equal(seen.options.method, 'GET');
assert.equal(seen.options.body, undefined);
const lastMemoryRequest = seen;
for (const [locale, source] of [['', 'hello'], ['he', 42], ['he', undefined]]) {
  await assert.rejects(async () => client.tm.suggest('p', locale, source), {name:'OpenLocaleError',status:0});
  assert.equal(seen, lastMemoryRequest);
}
pass('translation memory methods send encoded read-only requests and reject invalid suggestion scope locally');

{
  const exact = {sourceText:'  Café  ',targetText:'  saved  ',score:1};
  const similar = {sourceText:'Cafe\u0301',targetText:'fuzzy translation',score:0.75};
  let reply = {body:JSON.stringify({suggestions:[exact,similar]}), status:200};
  const memory = createClient({url:'https://example.invalid',token:'fixture',fetchImpl:async()=>new Response(reply.body,{status:reply.status})});
  assert.deepEqual(await memory.tm.suggest('p','fr','  Café  '),{suggestions:[exact,similar]});
  reply.body=JSON.stringify({suggestions:[]});
  assert.deepEqual(await memory.tm.suggest('p','fr','missing'),{suggestions:[]});
  for(const body of ['not JSON','{}','{"suggestions":null}',...[[null],[{...exact,sourceText:42}],[{...exact,targetText:''}],
    [{...exact,score:'1'}],[{...exact,score:-0.1}],[{...exact,score:1.1}],Array(6).fill(exact)].map(suggestions=>JSON.stringify({suggestions}))]) {
    reply.body=body;
    await assert.rejects(memory.tm.suggest('p','fr','query'),{name:'OpenLocaleError',status:200,message:'Memory suggestion response is invalid'});
  }
  reply={body:'{"message":"Forbidden"}',status:403};
  await assert.rejects(memory.tm.suggest('p','fr','query'),{name:'OpenLocaleError',status:403,message:'Forbidden'});
  pass('memory suggestions preserve exact text and reject malformed successful receipts');
}

{
  const tmxText = '<?xml version="1.0" encoding="UTF-8"?>\n<tmx version="1.4"><body><tu><tuv xml:lang="he"><seg>שלום &amp; hi&#13;</seg></tuv></tu></body></tmx>\n';
  let response = {body:tmxText,status:200,type:'application/x-tmx+xml; charset=utf-8'};
  const memory = createClient({url:'https://example.invalid',token:'fixture',fetchImpl:async()=>new Response(response.body,{
    status:response.status,headers:{'Content-Type':response.type},
  })});
  assert.equal(await memory.tm.exportTmx('p','he'),tmxText);
  for (const [body,type] of [[tmxText,'text/plain'],['<html>Sign in</html>','text/html'],
    ['<html>Sign in</html>','application/x-tmx+xml'],['<tmx version="1.4"><body/>','application/x-tmx+xml'],
    [`<tmx version="1.4'><body/></tmx>`,'application/x-tmx+xml'],
    [new Uint8Array([0xff]),'application/x-tmx+xml']]) {
    response={body,type,status:200};
    await assert.rejects(memory.tm.exportTmx('p','he'), {name:'OpenLocaleError',status:200,message:/TMX export/});
  }
  response={body:'{"message":"Selected data cannot be exported"}',type:'application/json',status:422};
  await assert.rejects(memory.tm.exportTmx('p','he'),{name:'OpenLocaleError',status:422,message:'Selected data cannot be exported'});
  pass('SDK TMX download preserves returned text and rejects HTML, truncated and undecodable downloads');
}

assert.equal(typeof client.io.exportBundle, 'function', 'SDK exposes the locale ZIP download helper');
const emptyZip = new Uint8Array(22);
new DataView(emptyZip.buffer).setUint32(0, 0x06054b50, true);
let bundleFixture = { body: emptyZip, type: 'application/zip', mode: 'raw' };
let bundleCalls = 0;
const bundleClient = createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async (url, options) => {
  bundleCalls++;
  seen = {url:new URL(url), options};
  return new Response(bundleFixture.body, {headers:{'content-type':bundleFixture.type, ...(bundleFixture.mode ? {'X-OpenLocale-CSV-Mode':bundleFixture.mode} : {})}});
}});
assert.deepEqual(await bundleClient.io.exportBundle('p/a', 'csv', {branch:'branch x',mode:'raw'}), emptyZip);
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/export-bundle/csv');
assert.deepEqual(query(), [['branch','branch x'], ['mode','raw']]);
assert.equal(seen.options.method, 'GET');
assert.equal(seen.options.body, undefined);
pass('locale ZIP download sends a scoped read and returns bytes');
await assert.rejects(() => bundleClient.io.exportBundle('p', 'json', {mode:'raw'}), {name:'OpenLocaleError',status:0});
assert.equal(bundleCalls, 1);
for (const fixture of [{body:emptyZip,type:'text/html'}, {body:'not zip',type:'application/zip'},
  {body:Uint8Array.from([...emptyZip, 0]),type:'application/zip'}]) {
  bundleFixture = fixture;
  await assert.rejects(() => bundleClient.io.exportBundle('p', 'json'), {name:'OpenLocaleError',status:200});
}
pass('locale ZIP download refuses unexpected content and incomplete archive envelopes');

{
  const asciiText = 'key=caf\\u00e9 \\ud83c\\udf0d\n';
  let fixture;
  let calls = 0;
  const sdk = createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async(url,options)=>{
    calls++;
    seen={url:new URL(url),options};
    return new Response(fixture.body,{headers:fixture.headers});
  }});
  const receipt = {'X-OpenLocale-Properties-Encoding':'ascii'};
  fixture={body:asciiText,headers:receipt};
  assert.equal(await sdk.io.exportText('p/a','he','properties',{branch:'preview x',encoding:'ascii'}),asciiText);
  assert.equal(seen.url.pathname,'/api/projects/p%2Fa/export/he/properties');
  assert.deepEqual(query(),[['branch','preview x'],['encoding','ascii']]);
  assert.equal(seen.options.method,'GET');
  fixture={body:emptyZip,headers:{...receipt,'Content-Type':'application/zip'}};
  assert.deepEqual(await sdk.io.exportBundle('p','properties',{encoding:'ascii'}),emptyZip);
  assert.deepEqual(query(),[['encoding','ascii']]);
  fixture={body:'key=café 🌍',headers:{}};
  assert.equal(await sdk.io.exportText('p','he','properties',{encoding:'utf8'}),fixture.body);
  assert.deepEqual(query(),[['encoding','utf8']]);
  fixture={body:asciiText,headers:{}};
  await assert.rejects(sdk.io.exportText('p','he','properties',{encoding:'ascii'}),/did not confirm ASCII/);
  fixture={body:'key=café 🌍',headers:receipt};
  await assert.rejects(sdk.io.exportText('p','he','properties',{encoding:'ascii'}),/returned non-ASCII/);
  fixture={body:emptyZip,headers:{'Content-Type':'application/zip'}};
  await assert.rejects(sdk.io.exportBundle('p','properties',{encoding:'ascii'}),/did not confirm ASCII/);
  const previousCalls=calls;
  await assert.rejects(sdk.io.exportText('p','en','csv',{encoding:'ascii'}),{name:'OpenLocaleError',status:0});
  await assert.rejects(sdk.io.exportBundle('p','properties',{encoding:'latin1'}),{name:'OpenLocaleError',status:0});
  assert.equal(calls,previousCalls);
  pass('SDK properties ASCII requires the receipt for text or ZIP and checks text bytes');
}

{
  const text='\uFEFF<xliff><trans-unit id="title"><source>Olá 世界</source></trans-unit></xliff>\n';
  const mime='application/x-xliff+xml; charset=utf-8';
  const receipt={'Content-Type':mime,'X-OpenLocale-XLIFF-Include-Untranslated':'true'};
  let fixture={body:text,headers:receipt},calls=0;
  const sdk=createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async(url,options)=>{
    seen={url:new URL(url),options};calls++;return new Response(fixture.body,{headers:fixture.headers});
  }});
  const exportHandoff=()=>sdk.io.exportText('p/a','pt-BR','xliff',{branch:'release/one',includeUntranslated:true});
  assert.equal(await exportHandoff(),text);
  assert.equal(seen.url.pathname,'/api/projects/p%2Fa/export/pt-BR/xliff');
  assert.deepEqual(query(),[['branch','release/one'],['includeUntranslated','true']]);
  assert.equal(seen.options.method,'GET');
  fixture={body:'<xliff/>',headers:{'Content-Type':mime}};
  await assert.rejects(exportHandoff,/did not confirm.*XLIFF/);
  assert.equal(await sdk.io.exportText('p','he','xliff',{includeUntranslated:false}),'<xliff/>');
  assert.deepEqual(query(),[['includeUntranslated','false']]);
  fixture={body:'<html/>',headers:{...receipt,'Content-Type':'text/html'}};
  await assert.rejects(exportHandoff,/expected XLIFF/);
  fixture={body:new Uint8Array([0xff]),headers:receipt};
  await assert.rejects(exportHandoff,/not complete UTF-8/);
  const count=calls;
  await assert.rejects(sdk.io.exportText('p','he','po',{includeUntranslated:true}),{name:'OpenLocaleError',status:0});
  await assert.rejects(sdk.io.exportText('p','he','xliff',{includeUntranslated:'true'}),{name:'OpenLocaleError',status:0});
  await assert.rejects(sdk.io.exportBundle('p','xliff',{includeUntranslated:true}),{name:'OpenLocaleError',status:0});
  assert.equal(calls,count);
  pass('SDK only returns confirmed XLIFF handoffs with valid UTF-8 and rejects unsupported use locally');
}

{
  const text = '\uFEFF<xliff version="2.0"><file id="f"><unit id="title"><segment><source>Olá 世界</source></segment></unit></file></xliff>\n';
  const mime = 'application/x-xliff+xml; charset=utf-8';
  const versionHeader = 'X-OpenLocale-XLIFF-Version';
  const handoffHeader = 'X-OpenLocale-XLIFF-Include-Untranslated';
  const receipt = {'Content-Type': mime, [versionHeader]: '2.0'};
  let fixture = {body: text, headers: receipt}, calls = 0;
  const sdk = createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async(url, options) => {
    seen={url:new URL(url),options}; calls++; return new Response(fixture.body, {headers:fixture.headers});
  }});
  const export20 = (options = {}) => sdk.io.exportText('p/a','pt-BR','xliff',{branch:'release/one',xliffVersion:'2.0',...options});
  assert.equal(await export20(), text);
  assert.equal(seen.url.pathname, '/api/projects/p%2Fa/export/pt-BR/xliff');
  assert.deepEqual(query(), [['branch','release/one'],['version','2.0']]);
  fixture = {body: '<xliff version="1.2"/>', headers: {'Content-Type': mime}};
  await assert.rejects(export20, /did not confirm XLIFF 2\.0/);
  fixture = {body: text, headers: {...receipt, [versionHeader]: '1.2'}};
  await assert.rejects(export20, /did not confirm XLIFF 2\.0/);
  fixture = {body: '<html/>', headers: {...receipt, 'Content-Type': 'text/html'}};
  await assert.rejects(export20, /expected XLIFF text/);
  fixture = {body: new Uint8Array([0xff]), headers: receipt};
  await assert.rejects(export20, /not complete UTF-8/);
  fixture = {body: text, headers: receipt};
  await assert.rejects(() => export20({includeUntranslated:true}), /did not confirm the XLIFF export for translation/);
  fixture = {body: text, headers: {...receipt, [handoffHeader]: 'true'}};
  assert.equal(await export20({includeUntranslated:true}), text);
  assert.deepEqual(query(), [['branch','release/one'],['includeUntranslated','true'],['version','2.0']]);
  const count = calls;
  await assert.rejects(sdk.io.exportText('p','he','po',{xliffVersion:'2.0'}), {name:'OpenLocaleError',status:0});
  await assert.rejects(sdk.io.exportText('p','he','xliff',{xliffVersion:'1.2'}), {name:'OpenLocaleError',status:0});
  await assert.rejects(sdk.io.exportBundle('p','xliff',{xliffVersion:'2.0'}), {name:'OpenLocaleError',status:0});
  assert.equal(calls, count);
  pass('SDK XLIFF 2.0 requires a matching version receipt, checks text and confirms handoff separately');
}

{
  const csv = '\uFEFFkey,value\r\nlabel,+Sample label\r\n';
  const receipt = {'Content-Type':'text/csv; charset=utf-8','X-OpenLocale-CSV-Mode':'raw'};
  let variant = {body:csv,headers:receipt};
  const sdk=createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async()=>new Response(variant.body,{headers:variant.headers})});
  assert.equal(await sdk.io.exportText('p','he','csv',{mode:'raw'}),csv);
  variant={body:csv,headers:{'Content-Type':'text/csv'}};
  await assert.rejects(sdk.io.exportText('p','he','csv',{mode:'raw'}),/did not confirm raw CSV/);
  variant={body:csv,headers:{...receipt,'Content-Type':'text/html'}};
  await assert.rejects(sdk.io.exportText('p','he','csv',{mode:'raw'}),/expected CSV text/);
  variant={body:new Uint8Array([0xff]),headers:receipt};
  await assert.rejects(sdk.io.exportText('p','he','csv',{mode:'raw'}),/not complete UTF-8/);
  variant={body:emptyZip,headers:{'Content-Type':'application/zip'}};
  assert.deepEqual(await sdk.io.exportBundle('p','csv'),emptyZip);
  await assert.rejects(sdk.io.exportBundle('p','csv',{mode:'raw'}),/did not confirm raw CSV/);
  pass('SDK only returns confirmed raw CSV and preserves its valid UTF-8 text exactly');
}

assert.equal(typeof client.io.importBundle, 'function', 'SDK exposes binary locale bundle import');
await client.io.importBundle('p/a', 'json', emptyZip, {branch:'draft branch'});
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/import-bundle/json');
assert.deepEqual(query(), [['branch','draft branch']]);
assert.equal(seen.options.method, 'POST');
assert.equal(seen.options.headers['Content-Type'], 'application/zip');
assert.deepEqual(seen.options.body, emptyZip);
assert.equal(seen.options.redirect, 'error');
const lastBinaryImport = seen;
for (const [format, bytes, options] of [['json',emptyZip,{dryRun:true}], ['json',emptyZip,{dryRun:false}],
  ['json',emptyZip,{branch:''}], ['zip',emptyZip,{}], ['json',new Uint8Array(0),{}], ['json','not binary',{}]]) {
  await assert.rejects(() => client.io.importBundle('p', format, bytes, options), {name:'OpenLocaleError',status:0});
  assert.equal(seen, lastBinaryImport);
}
pass('bundle import sends binary ZIP bytes and refuses preview or invalid scope before posting');

let bundleReceipt = '<html>unexpected response</html>';
let receiptPosts = 0;
const receiptClient = createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async (_url, options) => {
  assert.equal(options.method, 'POST');
  receiptPosts++;
  return new Response(bundleReceipt, {status:201});
}});
await assert.rejects(() => receiptClient.io.importBundle('p', 'json', emptyZip),
  {name:'OpenLocaleError',status:201,message:/outcome could not be confirmed.*history before retrying/i});
assert.equal(receiptPosts, 1);
pass('invalid ZIP import receipt rejects as unconfirmed without repeating the POST');
const completeBundleReceipt = {format:'json', branch:'main', imported:[{locale:'en', importId:'import-1', status:'COMPLETED',
  keysCreated:1, translationsUpserted:1, unchangedSkipped:0, failed:0}], skipped:[{name:'notes.txt',reason:'not a locale file'}],
  failedLocales:[{locale:'he', status:400, error:'invalid locale file'}]};
for (const changed of [{branch:'other'}, {format:'csv'}, {failedLocales:[null]}, {skipped:[{name:'notes.txt'}]},
  {imported:[{...completeBundleReceipt.imported[0], status:'RUNNING'}]},
  {imported:[{...completeBundleReceipt.imported[0], translationsUpserted:-1}]}]) {
  bundleReceipt = JSON.stringify({...completeBundleReceipt,...changed});
  await assert.rejects(() => receiptClient.io.importBundle('p', 'json', emptyZip),
    {name:'OpenLocaleError',status:201,message:/outcome could not be confirmed/i});
}
bundleReceipt = JSON.stringify(completeBundleReceipt);
assert.deepEqual(await receiptClient.io.importBundle('p', 'json', emptyZip), completeBundleReceipt);
assert.equal(receiptPosts, 8);
pass('ZIP import rejects scope and receipt mismatches but preserves valid per-locale outcomes');
let lostPosts = 0;
const lostClient = createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async () => {
  lostPosts++;
  throw new TypeError('connection closed');
}});
await assert.rejects(() => lostClient.io.importBundle('p', 'json', emptyZip),
  {name:'OpenLocaleError',status:0,message:/history before retrying/i});
assert.equal(lostPosts, 1);
pass('ZIP import reports an uncertain transport outcome without retrying');

let textImportReceipt = '{"status":"COMPLETED"}';
let textReceiptPosts = 0;
const textReceiptClient = createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async (_url, options) => {
  assert.equal(options.method, 'POST');
  textReceiptPosts++;
  return new Response(textImportReceipt, {status:201});
}});
await assert.rejects(() => textReceiptClient.io.importText('p', 'he', 'csv', 'key,value'),
  {name:'OpenLocaleError',status:201,message:/outcome could not be confirmed/i});
assert.equal(textReceiptPosts, 1);
pass('incomplete text import receipt is unconfirmed and does not trigger a retry');
const confirmedTextWrite = {locale:'he', branch:'main', status:'PARTIAL', keysCreated:1, translationsUpserted:1, unchangedSkipped:0, failed:1, importId:'saved-run', error:'one item failed'};
const {importId: ignoredRunId, ...textPreviewFields} = confirmedTextWrite;
const confirmedTextPreview = {...textPreviewFields,dryRun:true};
for (const receipt of [{...confirmedTextPreview, locale:'en'}, {...confirmedTextPreview, importId:'unexpected-write'}, confirmedTextWrite]) {
  textImportReceipt = JSON.stringify(receipt);
  await assert.rejects(() => textReceiptClient.io.importText('p', 'he', 'csv', 'key,value', {dryRun:true}),
    {name:'OpenLocaleError',status:201,message:/preview could not be confirmed/i});
}
textImportReceipt = JSON.stringify(confirmedTextPreview);
assert.deepEqual(await textReceiptClient.io.importText('p', 'he', 'csv', 'key,value', {dryRun:true}), confirmedTextPreview);
await assert.rejects(() => textReceiptClient.io.importText('p', 'he', 'csv', 'key,value'),
  {name:'OpenLocaleError',status:201,message:/history before retrying/i});
textImportReceipt = JSON.stringify({...confirmedTextWrite, dryRun:'false'});
await assert.rejects(() => textReceiptClient.io.importText('p', 'he', 'csv', 'key,value'),
  {name:'OpenLocaleError',status:201,message:/history before retrying/i});
textImportReceipt = JSON.stringify(confirmedTextWrite);
assert.deepEqual(await textReceiptClient.io.importText('p', 'he', 'csv', 'key,value'), confirmedTextWrite);
assert.equal(textReceiptPosts, 8);
pass('text receipts distinguish previews from writes and preserve partial outcomes');

let scopeReceipt;
const scopePosts=[];
const scopeClient=createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async (url, options)=>{
  assert.equal(options.method,'POST');
  scopePosts.push(new URL(url));
  return new Response(JSON.stringify(scopeReceipt),{status:201});
}});
const sendScopedJson=options=>scopeClient.io.importEntries('p','he',{key:'Fixture'},options);
const sendScopedText=options=>scopeClient.io.importText('p','he','csv','key,value',options);
for(const [sendScoped,branch] of [[sendScopedJson,undefined],[sendScopedText,'review-branch']]){
  for(const dryRun of [true,false]){
    const expected=branch??'main';
    const mode=dryRun?{dryRun:true}:{importId:'fixture-run'};
    for(const returnedBranch of [undefined,branch?'main':'Private response branch']){
      const before=scopePosts.length;
      scopeReceipt={locale:'he',branch:returnedBranch,status:'COMPLETED',keysCreated:1,translationsUpserted:1,unchangedSkipped:0,failed:0,...mode};
      const error=await sendScoped({branch,dryRun}).catch(e=>e);
      assert.equal(error.name,'OpenLocaleError');
      assert.equal(error.status,201);
      assert.match(error.message,dryRun?/No preview counts are available/i:/check import history before retrying/i);
      assert.doesNotMatch(error.message,/Private response branch/);
      assert.equal(scopePosts.length,before+1);
      assert.equal(scopePosts.at(-1).searchParams.get('branch'),branch??null);
    }
    scopeReceipt={...scopeReceipt,branch:expected};
    assert.equal((await sendScoped({branch,dryRun})).branch,expected);
  }
}
pass('JSON and text imports require the resolved branch for previews and writes, without retries');

let jsonReceiptPosts = 0;
const jsonReceiptClient = createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async (_url, options) => {
  assert.equal(options.method, 'POST');
  jsonReceiptPosts++;
  return new Response('{}', {status:201});
}});
await assert.rejects(() => jsonReceiptClient.io.importEntries('p', 'he', { key:'value' }),
  {name:'OpenLocaleError',status:201,message:/outcome could not be confirmed.*history before retrying/i});
assert.equal(jsonReceiptPosts, 1);
pass('JSON import rejects a malformed receipt as unconfirmed without retrying');
const cyclicEntries = {};
cyclicEntries.self = cyclicEntries;
for (const [entries, options] of [[{}, {dryRun:'false'}], [{}, {branch:''}], [[], {}], [cyclicEntries, {}]]) {
  await assert.rejects(() => jsonReceiptClient.io.importEntries('p', 'he', entries, options), {name:'OpenLocaleError',status:0});
}
assert.equal(jsonReceiptPosts, 1);
pass('JSON import rejects an invalid branch, dry-run option or unserializable payload before sending');

await client.io.exportText('p/a', 'he', 'csv', {branch:'release branch', mode:'raw'});
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/export/he/csv');
assert.deepEqual(query(), [['branch','release branch'], ['mode','raw']], 'single-locale CSV export sends the explicitly selected mode');
const lastCsvExport = seen;
for (const [format, mode] of [['po','raw'], ['csv','unknown'], ['csv',null]]) {
  await assert.rejects(() => client.io.exportText('p', 'he', format, {mode}), {name:'OpenLocaleError',status:0});
  assert.equal(seen, lastCsvExport);
}
pass('CSV export sends explicit mode only for CSV and rejects invalid modes locally');

assert.equal(typeof client.keys.listComments, 'function', 'SDK exposes key comment reads');
await client.keys.listComments('p/a', 'key#2', {locale:nasty});
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/keys/key%232/comments');
assert.deepEqual(query(), [['locale',nasty]]);
assert.equal(seen.url.hash, '');
assert.equal(seen.options.method, 'GET');
assert.equal(seen.options.body, undefined);
await client.keys.listComments('p', 'key');
assert.equal(seen.url.search, '');
const lastCommentRead = seen;
for (const locale of ['', '  ', null, 42]) {
  await assert.rejects(() => client.keys.listComments('p', 'key', {locale}), {name:'OpenLocaleError',status:0});
  assert.equal(seen, lastCommentRead);
}
pass('SDK comment reads encode scope and never silently broaden an invalid locale filter');

assert.equal(typeof client.keys.listScreenshots, 'function', 'SDK exposes key screenshot reads');
await client.keys.listScreenshots('p/a','key#1');
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/keys/key%231/screenshots');
assert.equal(seen.options.method, 'GET');
assert.equal(seen.options.body, undefined);
const pngSignature = Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 0, 73, 69, 78, 68, 0, 0, 0, 0);
let shotResponse = {body:pngSignature, type:'image/png', length:'20'};
const screenshotClient = createClient({url:'https://example.invalid', token:'test-only', fetchImpl:async (url, options) => {
  seen = {url:new URL(url), options};
  return new Response(shotResponse.body, {headers:{'content-type':shotResponse.type, 'content-length':shotResponse.length}});
}});
assert.deepEqual(await screenshotClient.keys.downloadScreenshot('p/a','key#1','file/a'), {mimeType:'image/png', bytes:pngSignature});
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/keys/key%231/screenshots/file%2Fa');
assert.equal(seen.options.method, 'GET');
assert.equal(seen.options.body, undefined);
for (const response of [{body:'invalid',type:'text/html',length:'7'}, {body:'not PNG',type:'image/png',length:'7'},
  {body:pngSignature,type:'image/png',length:'21'}]) {
  shotResponse = response;
  await assert.rejects(() => screenshotClient.keys.downloadScreenshot('p','key','shot'), {name:'OpenLocaleError',status:200});
}
pass('SDK screenshot reads preserve scope and reject unsupported, mislabeled or incomplete image responses');

assert.equal(typeof client.keys.addComment, 'function', 'SDK exposes scoped comment and reply creation');
let commentPosts = 0;
let commentReceipt = {id:'comment-id', keyId:'key#1', body:'  Review text  ', localeCode:'he', parentId:'parent-id'};
const commentClient = createClient({url:'https://example.invalid', token:'test-only', fetchImpl:async (url, options) => {
  commentPosts++;
  seen = {url:new URL(url), options};
  return new Response(JSON.stringify(commentReceipt), {status:201});
}});
const commentOptions = {locale:'he',parentId:'parent-id'};
const postedComment = await commentClient.keys.addComment('p/a','key#1','  Review text  ',commentOptions);
assert.deepEqual(postedComment, commentReceipt);
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/keys/key%231/comments');
assert.equal(seen.options.method, 'POST');
assert.deepEqual(JSON.parse(seen.options.body), {body:'  Review text  ',...commentOptions});
for (const args of [[' ', {}], ['x'.repeat(2001),{}], ['Note',{locale:''}], ['Note',{parentId:''}], ['Note',{branch:'other'}]]) {
  await assert.rejects(() => commentClient.keys.addComment('p','k',...args), {name:'OpenLocaleError',status:0});
}
assert.equal(commentPosts, 1);
commentReceipt = {...commentReceipt, localeCode:null};
await assert.rejects(() => commentClient.keys.addComment('p/a','key#1','  Review text  ',commentOptions),
  {name:'OpenLocaleError',status:201,message:/outcome could not be confirmed/i});
assert.equal(commentPosts, 2);
pass('SDK comment creation preserves text and reply scope and does not retry an unconfirmed write');

assert.equal(typeof client.keys.uploadScreenshot, 'function', 'SDK exposes binary key screenshot upload');
let screenshotUploads = 0;
let screenshotReceipt = {id:'shot-1',filename:'context.png',mimeType:'image/png',byteSize:pngSignature.length,createdAt:'2026-01-01T00:00:00.000Z'};
const uploadClient = createClient({url:'https://example.invalid',token:'test-only',fetchImpl:async (url, options) => {
  screenshotUploads++;
  seen = {url:new URL(url), options};
  return new Response(JSON.stringify(screenshotReceipt), {status:201});
}});
const screenshotOptions = {filename:'context.png', mimeType:'image/png'};
assert.deepEqual(await uploadClient.keys.uploadScreenshot('p/a','key#1',pngSignature,screenshotOptions), screenshotReceipt);
assert.equal(seen.url.pathname, '/api/projects/p%2Fa/keys/key%231/screenshots');
assert.equal(seen.options.method, 'POST');
assert.equal(seen.options.headers['Content-Type'], undefined);
const formFile = seen.options.body.get('file');
assert.equal(formFile.name, 'context.png');
assert.equal(formFile.type, 'image/png');
assert.deepEqual(new Uint8Array(await formFile.arrayBuffer()), pngSignature);
for (const options of [{...screenshotOptions,filename:'../other.png'}, {...screenshotOptions,mimeType:'text/html'},
  {...screenshotOptions,mimeType:'image/gif'}, {...screenshotOptions,branch:'other'}]) {
  await assert.rejects(() => uploadClient.keys.uploadScreenshot('p','key',pngSignature,options), {name:'OpenLocaleError',status:0});
}
assert.equal(screenshotUploads, 1);
screenshotReceipt = {...screenshotReceipt, byteSize:1};
await assert.rejects(() => uploadClient.keys.uploadScreenshot('p','key',pngSignature,screenshotOptions),
  {name:'OpenLocaleError',status:201,message:/outcome could not be confirmed/i});
assert.equal(screenshotUploads, 2);
pass('SDK screenshot upload sends scoped multipart bytes and rejects mismatched receipts without retrying');

console.log(`SDK query contract ${count} checks passed`);
