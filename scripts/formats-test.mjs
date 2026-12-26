// CSV import/export: real PostgreSQL + real HTTP API. Run: node scripts/formats-test.mjs
import { execFileSync, spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PG_PORT = 55446, API_PORT = 3013;
const API = `http://127.0.0.1:${API_PORT}/api`;
const root = process.cwd();
let failures = 0;
// Fail-closed exit: a silent exit before the success path (for example a
// startup await that never settles with an empty event loop) leaves this at 1.
process.exitCode = 1;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : (failures++, 'FAIL')} ${n} ${x}`); };
async function call(path, { token, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-fmt-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
let api;
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_fmt');
  const url = `postgresql://postgres:postgres@localhost:${PG_PORT}/openlocale_fmt`;
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'fmt-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`${API}/projects`).then((r) => r.status === 401).catch(() => false);
  }
  if (!up) throw new Error('API did not start');

  const a = (await call('/auth/signup', { method: 'POST', body: { email: 'a@fmt.io', password: 'password-a', displayName: 'Alice A' } })).json;
  const b = (await call('/auth/signup', { method: 'POST', body: { email: 'b@fmt.io', password: 'password-b', displayName: 'Bob B' } })).json;
  const at = a.accessToken, bt = b.accessToken;
  const proj = (await call('/projects', { token: at, method: 'POST', body: { name: 'FMT', slug: 'fmt', locales: ['en', 'he'] } })).json;
  const P = `/projects/${proj.id}`;

  const formatExports = ['csv', 'android', 'stringsdict', 'ios', 'po', 'pot', 'xliff', 'resx', 'properties', 'arb', 'yaml', 'xcstrings', 'ini', 'js', 'stf', 'reactnative'];
  const exportHeaders = { Authorization: `Bearer ${at}` };
  const exportPaths = ['/export/en', ...formatExports.map(f => `/export/en/${f}`), '/export-bundle/json', '/tm/he/tmx'];
  for (const suffix of ['', ...formatExports.map(format => `/${format}`)]) {
    const wrongLocale = await call(`${P}/export/EN${suffix}`, { token: at });
    const denied = await call(`${P}/export/EN${suffix}`, { token: bt });
    check(`single-locale export rejects an unconfigured exact code (${suffix || 'json'})`,
      wrongLocale.status===404 && wrongLocale.json?.message==='Locale is not configured for this project' &&
      denied.status===404 && denied.json?.message==='Project not found', `${wrongLocale.status}/${denied.status}`);
  }
  const badCachePaths = [];
  for (const path of exportPaths) {
    const response = await fetch(`${API}${P}${path}`, { headers: exportHeaders });
    if (response.status !== 200 || response.headers.get('cache-control') !== 'no-store') badCachePaths.push(path);
    await response.arrayBuffer();
  }
  check('authenticated translation and memory exports explicitly forbid caching', badCachePaths.length === 0, badCachePaths.join(', '));

  for (const format of ['android', 'stringsdict', 'ios', 'po', 'pot', 'xliff', 'resx', 'properties', 'arb', 'yaml', 'xcstrings', 'ini', 'js', 'stf', 'reactnative']) {
    const path = `${API}${P}/export/en/${format}`;
    const headers = { Authorization: `Bearer ${at}` };
    const original = await (await fetch(path, { headers })).text();
    for (const query of ['branch=main&branch=main', 'branch=main&branch=other', 'branch=&branch=']) {
      check(`${format} repeated branch400 ${query}`, (await fetch(`${path}?${query}`, { headers })).status === 400);
    }
    check(`${format} repeated branch auth401`, (await fetch(`${path}?branch=main&branch=main`)).status === 401);
    check(`${format} repeated branch nonmember404`, (await fetch(`${path}?branch=main&branch=main`, { headers: { Authorization: `Bearer ${bt}` } })).status === 404);
    for (const query of ['branch=', 'branch=main']) {
      const response = await fetch(`${path}?${query}`, { headers });
      check(`${format} branch compatible ${query}`, response.status === 200 && await response.text() === original);
    }
    check(`${format} unknown branch404`, (await fetch(`${path}?branch=missing-format-branch`, { headers })).status === 404);
  }

  for (const format of ['json', 'csv']) {
    const path = `${API}${P}/export-bundle/${format}`;
    const headers = { Authorization: `Bearer ${at}` };
    const original = Buffer.from(await (await fetch(path, { headers })).arrayBuffer());
    for (const query of ['branch=main&branch=main', 'branch=main&branch=other', 'branch=&branch=', 'mode=raw&mode=raw', 'mode=raw&mode=safe', 'mode=&mode=']) {
      const res = await fetch(`${path}?${query}`, { headers });
      check(`${format} bundle repeated query400 ${query}`, res.status === 400 && !res.headers.has('content-disposition'));
      check(`${format} bundle repeated query auth401 ${query}`, (await fetch(`${path}?${query}`)).status === 401);
      check(`${format} bundle repeated query nonmember404 ${query}`, (await fetch(`${path}?${query}`, { headers: { Authorization: `Bearer ${bt}` } })).status === 404);
    }
    for (const query of ['branch=', 'branch=main', 'mode=', 'mode=safe']) {
      const res = await fetch(`${path}?${query}`, { headers });
      check(`${format} bundle compatible ${query}`, res.status === 200 && Buffer.from(await res.arrayBuffer()).equals(original));
    }
    check(`${format} bundle unknown branch404`, (await fetch(`${path}?branch=missing-bundle-branch`, { headers })).status === 404);
  }

  // Isolated project: prototype-named keys must survive real import/export.
  const protoProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Prototype data', slug: 'proto-data', locales: ['en'] } })).json;
  const protoPath = `/projects/${protoProject.id}`;
  const protoImport = await call(`${protoPath}/import/en`, { token: at, method: 'POST', body: { csv: 'key,value\n__proto__.probe,nested data\nconstructor.prototype.label,text\ntoString,literal\n' } });
  const protoNested = await call(`${protoPath}/export/en`, { token: at });
  const protoFlat = await call(`${protoPath}/export/en?flat=true`, { token: at });
  check('JSON dotted prototype keys import and export as own data', protoImport.status === 201 && protoNested.status === 200 && Object.hasOwn(protoNested.json, '__proto__') && protoNested.json.__proto__.probe === 'nested data' && protoNested.json.constructor.prototype.label === 'text' && protoNested.json.toString === 'literal' && protoFlat.json['__proto__.probe'] === 'nested data', JSON.stringify({protoImport,protoNested,protoFlat}));
  const literalImport = await call(`${protoPath}/import/he`, { token: at, method: 'POST', body: { csv: 'key,value\n__proto__,literal\n' } });
  // en instead: he is not a project locale, so this must not write anything.
  check('prototype regression request still respects locale membership', literalImport.status === 400);
  const literalProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Literal keys', slug: 'literal-keys', locales: ['en'] } })).json;
  const literalPath = `/projects/${literalProject.id}`;
  const literalOk = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { csv: 'key,value\n__proto__,literal\n' } });
  const literalExport = await call(`${literalPath}/export/en?flat=true`, { token: at });
  check('JSON exact __proto__ key survives database and flat export', literalOk.status === 201 && literalExport.status === 200 && Object.hasOwn(literalExport.json, '__proto__') && literalExport.json.__proto__ === 'literal', JSON.stringify({literalOk,literalExport}));

  const pluralObjImport = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { entries: {
    'json.items': { one: 'item', other: 'items' }, 'json.plain': 'text', 'json.nested': { section: { title: 'T' } },
  } } });
  const pluralObjCsv = await (await fetch(`${API}${literalPath}/export/en/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const pluralObjFlat = await call(`${literalPath}/export/en?flat=true`, { token: at });
  check('JSON category object imports as one plural key', pluralObjImport.status === 201 &&
    pluralObjCsv.includes('json.items[one]') && pluralObjCsv.includes('json.items[other]') &&
    pluralObjFlat.json['json.items'] === 'items' && pluralObjFlat.json['json.items.one'] === undefined, JSON.stringify(pluralObjFlat.json));
  check('JSON import still nests an object that is not a category map', pluralObjFlat.json['json.nested.section.title'] === 'T' &&
    pluralObjFlat.json['json.plain'] === 'text', JSON.stringify(pluralObjFlat.json));
  const nestedPlural = await call(`${literalPath}/export/en`, { token: at });
  check('JSON export writes a plural key as its category object', nestedPlural.status === 200 &&
    JSON.stringify(nestedPlural.json.json?.items) === JSON.stringify({ one: 'item', other: 'items' }) &&
    nestedPlural.json.json?.plain === 'text', JSON.stringify(nestedPlural.json.json?.items));
  const nestedRound = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { entries: nestedPlural.json } });
  const nestedRoundCsv = await (await fetch(`${API}${literalPath}/export/en/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const propPlural = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: {
    properties: 'prop.items={"one":"item","other":"items"}\nprop.plain=text\nprop.object={"a":"b"}\n' } });
  const propPluralOut = await (await fetch(`${API}${literalPath}/export/en/properties`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const propPluralCsv = await (await fetch(`${API}${literalPath}/export/en/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('properties carries a plural key as one JSON value', propPlural.status === 201 &&
    propPluralOut.includes('prop.items={"one":"item","other":"items"}') && propPluralOut.includes('prop.object={"a":"b"}'), propPluralOut);
  check('properties plural value imports as one plural key', propPluralCsv.includes('prop.items[one]') &&
    propPluralCsv.includes('prop.items[other]') && propPluralCsv.includes('prop.object'), propPluralCsv);
  const propPluralRound = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { properties: propPluralOut } });
  check('properties plural export re-imports unchanged', propPluralRound.status === 201 &&
    propPluralRound.json?.failed === 0 && propPluralRound.json?.unchangedSkipped >= 3, JSON.stringify(propPluralRound.json));
  const pluralValue = '{"one":"item","other":"items"}';
  const resxPluralOut = await (await fetch(`${API}${literalPath}/export/en/resx`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const plistPluralOut = await (await fetch(`${API}${literalPath}/export/en/plist`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const stringsPluralOut = await (await fetch(`${API}${literalPath}/export/en/ios`, { headers: { Authorization: `Bearer ${at}` } })).text();
  // .strings escapes the quotes of the JSON value, so compare its written form.
  const stringsPluralValue = pluralValue.replace(/"/g, '\\"');
  check('RESX plist and .strings carry a plural key as one JSON value', resxPluralOut.includes(pluralValue) &&
    plistPluralOut.includes(pluralValue) && stringsPluralOut.includes(stringsPluralValue),
    JSON.stringify({ resx: resxPluralOut.includes(pluralValue), plist: plistPluralOut.includes(pluralValue), strings: stringsPluralOut.includes(stringsPluralValue) }));
  const resxPluralImport = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { resx:
    '<?xml version="1.0" encoding="utf-8"?><root><data name="resx.items" xml:space="preserve"><value>' + pluralValue + '</value></data></root>' } });
  const plistPluralImport = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { plist:
    '<?xml version="1.0" encoding="UTF-8"?><plist version="1.0"><dict><key>plist.items</key><string>' + pluralValue + '</string></dict></plist>' } });
  const stringsPluralImport = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { strings:
    '"strings.items" = ' + JSON.stringify(pluralValue) + ';' } });
  const pluralValueCsv = await (await fetch(`${API}${literalPath}/export/en/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('RESX plist and .strings JSON values import as plural keys', resxPluralImport.status === 201 && plistPluralImport.status === 201 &&
    stringsPluralImport.status === 201 && ['resx', 'plist', 'strings'].every(n => pluralValueCsv.includes(`${n}.items[one]`) &&
      pluralValueCsv.includes(`${n}.items[other]`)), JSON.stringify({ resxPluralImport, plistPluralImport, stringsPluralImport }));
  const xliffPluralOut = await (await fetch(`${API}${literalPath}/export/en/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const xliff20PluralOut = await (await fetch(`${API}${literalPath}/export/en/xliff?version=2.0`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const yamlPluralOut = await (await fetch(`${API}${literalPath}/export/en/yaml`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const yamlPluralValue = pluralValue.replace(/"/g, '\\"');
  check('XLIFF 1.2 2.0 and YAML carry a plural key as one JSON value', xliffPluralOut.includes(pluralValue) &&
    xliff20PluralOut.includes(pluralValue) && yamlPluralOut.includes(yamlPluralValue),
    JSON.stringify({ xliff: xliffPluralOut.includes(pluralValue), xliff20: xliff20PluralOut.includes(pluralValue), yaml: yamlPluralOut.includes(yamlPluralValue) }));
  const xliffPluralImport = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { xliff:
    '<xliff version="1.2"><file><body><trans-unit id="xliff.plural"><source>s</source><target>' + pluralValue + '</target></trans-unit></body></file></xliff>' } });
  const yamlPluralImport = await call(`${literalPath}/import/en`, { token: at, method: 'POST', body: { yaml:
    'en:\n  yaml.plural: "' + yamlPluralValue + '"\n' } });
  const xliffYamlCsv = await (await fetch(`${API}${literalPath}/export/en/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF and YAML JSON values import as plural keys', xliffPluralImport.status === 201 && yamlPluralImport.status === 201 &&
    xliffYamlCsv.includes('xliff.plural[one]') && xliffYamlCsv.includes('yaml.plural[one]') && xliffYamlCsv.includes('yaml.plural[other]'),
    JSON.stringify({ xliffPluralImport, yamlPluralImport }));
  check('JSON plural object export re-imports as the same plural key', nestedRound.status === 201 &&
    nestedRound.json?.failed === 0 && nestedRoundCsv.includes('json.items[one]') && nestedRoundCsv.includes('json.items[other]'),
    JSON.stringify(nestedRound.json));
  const protoArb = await call(`${literalPath}/export/en/arb`, { token: at });
  check('ARB exact __proto__ key survives real single export', protoArb.status === 200 && Object.hasOwn(protoArb.json, '__proto__') && protoArb.json.__proto__ === 'literal');

  const mixedProtoProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Mixed ARB data', slug: 'mixed-arb-data', locales: ['en'] } })).json;
  const mixedProtoPath = `/projects/${mixedProtoProject.id}`;
  const mixedProtoEntries = Object.fromEntries([['__proto__', 'literal prototype'], ['constructor', 'literal constructor'], ['toString', 'literal string'], ['hasOwnProperty', 'literal own'], ['apples', '{count, plural, one {one apple} other {many apples}}']]);
  const mixedProtoImport = await call(`${mixedProtoPath}/import/en`, { token: at, method: 'POST', body: { arb: JSON.stringify(mixedProtoEntries) } });
  check('ARB mixed plain prototype names and ordinary plural all import', mixedProtoImport.status === 201 && mixedProtoImport.json.translationsUpserted === 5 && mixedProtoImport.json.failed === 0, JSON.stringify(mixedProtoImport.json));
  const mixedProtoExport = await call(`${mixedProtoPath}/export/en/arb`, { token: at });
  check('ARB mixed import preserves every own plain entry and ICU plural', Object.entries(mixedProtoEntries).every(([name, value]) => Object.hasOwn(mixedProtoExport.json, name) && mixedProtoExport.json[name] === value));
  const mixedProtoKeys = (await call(`${mixedProtoPath}/keys`, { token: at })).json;
  check('ARB plain prototype names do not inherit plural metadata', mixedProtoKeys.length === 5 && mixedProtoKeys.every(k => k.name === 'apples' ? k.isPlural && k.translations[0].pluralForms?.other === 'many apples' : !k.isPlural && k.translations[0].pluralForms === null));
  const explicitProtoPlural = await call(`${mixedProtoPath}/import/en`, { token: at, method: 'POST', body: { arb: JSON.stringify(Object.fromEntries([['__proto__', '{count, plural, one {one prototype} other {many prototypes}}']])) } });
  const explicitProtoKeys = (await call(`${mixedProtoPath}/keys`, { token: at })).json;
  check('ARB explicitly owned prototype plural still imports and upgrades', explicitProtoPlural.status === 201 && explicitProtoPlural.json.translationsUpserted === 1 && explicitProtoPlural.json.failed === 0 && explicitProtoKeys.some(k => k.name === '__proto__' && k.isPlural && k.translations[0].pluralForms?.other === 'many prototypes'));

  const protoPoProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Prototype PO data', slug: 'prototype-po-data', locales: ['en'] } })).json;
  const protoPoPath = `/projects/${protoPoProject.id}`;
  const protoPoText = 'msgid ""\nmsgstr ""\n"Plural-Forms: nplurals=2; plural=(n != 1);\\n"\n\nmsgid "__proto__"\nmsgid_plural "prototypes"\nmsgstr[0] "one prototype"\nmsgstr[1] "many prototypes"\n\nmsgid "constructor"\nmsgstr "plain constructor"\n';
  const protoPoImport = await call(`${protoPoPath}/import/en`, { token: at, method: 'POST', body: { po: protoPoText } });
  check('PO exact prototype plural and plain constructor import completely', protoPoImport.status === 201 && protoPoImport.json.translationsUpserted === 2 && protoPoImport.json.failed === 0);
  const protoPoKeys = (await call(`${protoPoPath}/keys`, { token: at })).json;
  check('PO exact prototype msgid stores plural metadata and both forms', protoPoKeys.some(k => k.name === '__proto__' && k.isPlural && k.translations[0].value === 'many prototypes' && k.translations[0].pluralForms?.one === 'one prototype' && k.translations[0].pluralForms?.other === 'many prototypes') && protoPoKeys.some(k => k.name === 'constructor' && !k.isPlural && k.translations[0].pluralForms === null));
  const protoPoOut = await (await fetch(`${API}${protoPoPath}/export/en/po`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('PO exact prototype export preserves plural slots instead of plain fallback', protoPoOut.includes('msgid "__proto__"\nmsgid_plural "__proto__"\nmsgstr[0] "one prototype"\nmsgstr[1] "many prototypes"'));
  const protoPoAgain = await call(`${protoPoPath}/import/en`, { token: at, method: 'POST', body: { po: protoPoText } });
  check('PO exact prototype reimport counts both unchanged without losing forms', protoPoAgain.status === 201 && protoPoAgain.json.unchangedSkipped === 2 && protoPoAgain.json.translationsUpserted === 0 && protoPoAgain.json.failed === 0);

  const changedProtoPo = protoPoText.replace('one prototype', 'one changed prototype');
  const beforePluralPreview = (await call(`${protoPoPath}/keys`, { token: at })).json;
  const beforePluralRuns = (await call(`${protoPoPath}/imports`, { token: at })).json.length;
  const pluralPreview = await call(`${protoPoPath}/import/en?dryRun=true`, { token: at, method: 'POST', body: { po: changedProtoPo } });
  check('PO dry-run detects plural-only change with unchanged other value', pluralPreview.status === 201 && pluralPreview.json.dryRun === true && pluralPreview.json.keysCreated === 0 && pluralPreview.json.translationsUpserted === 1 && pluralPreview.json.unchangedSkipped === 1 && pluralPreview.json.failed === 0);
  check('PO plural-only preview does not mutate keys forms or import runs', JSON.stringify((await call(`${protoPoPath}/keys`, { token: at })).json) === JSON.stringify(beforePluralPreview) && (await call(`${protoPoPath}/imports`, { token: at })).json.length === beforePluralRuns);
  const changedProtoActual = await call(`${protoPoPath}/import/en`, { token: at, method: 'POST', body: { po: changedProtoPo } });
  check('PO plural-only actual result matches preview write counters', changedProtoActual.status === 201 && changedProtoActual.json.translationsUpserted === pluralPreview.json.translationsUpserted && changedProtoActual.json.unchangedSkipped === pluralPreview.json.unchangedSkipped);
  const repeatedPluralPreview = await call(`${protoPoPath}/import/en?dryRun=true`, { token: at, method: 'POST', body: { po: changedProtoPo } });
  check('PO dry-run unchanged after explicit plural import', repeatedPluralPreview.json.translationsUpserted === 0 && repeatedPluralPreview.json.unchangedSkipped === 2 && repeatedPluralPreview.json.failed === 0);

  const potPreviewText = 'msgid "__proto__"\nmsgstr ""\n\nmsgid "fresh.template"\nmsgstr ""\n';
  const potPreviewKeysBefore = (await call(`${protoPoPath}/keys`, { token: at })).json;
  const potPreviewRunsBefore = (await call(`${protoPoPath}/imports`, { token: at })).json.length;
  const potPreview = await call(`${protoPoPath}/import/en?dryRun=true`, { token: at, method: 'POST', body: { pot: potPreviewText } });
  check('POT dry-run preserves existing nonempty value and predicts only fresh blank write', potPreview.status === 201 && potPreview.json.dryRun === true && potPreview.json.keysCreated === 1 && potPreview.json.translationsUpserted === 1 && potPreview.json.unchangedSkipped === 1 && potPreview.json.failed === 0);
  check('POT preserve-blank preview leaves keys forms and import runs untouched', JSON.stringify((await call(`${protoPoPath}/keys`, { token: at })).json) === JSON.stringify(potPreviewKeysBefore) && (await call(`${protoPoPath}/imports`, { token: at })).json.length === potPreviewRunsBefore);
  const potPreviewActual = await call(`${protoPoPath}/import/en`, { token: at, method: 'POST', body: { pot: potPreviewText } });
  check('POT actual preserve-blank counters match dry-run', potPreviewActual.status === 201 && potPreviewActual.json.keysCreated === potPreview.json.keysCreated && potPreviewActual.json.translationsUpserted === potPreview.json.translationsUpserted && potPreviewActual.json.unchangedSkipped === potPreview.json.unchangedSkipped);
  const potPreviewAfter = await call(`${protoPoPath}/import/en?dryRun=true`, { token: at, method: 'POST', body: { pot: potPreviewText } });
  check('POT repeat preview counts existing blank and nonblank values unchanged', potPreviewAfter.json.translationsUpserted === 0 && potPreviewAfter.json.unchangedSkipped === 2 && potPreviewAfter.json.keysCreated === 0);

  const pluralPreviewCases = [
    ['arb', one => JSON.stringify({ 'preview.arb': `{count, plural, one {${one}} other {many stable}}` })],
    ['xml', one => `<resources><plurals name="preview.android"><item quantity="one">${one}</item><item quantity="other">many stable</item></plurals></resources>`],
    ['stringsdict', one => `<plist version="1.0"><dict><key>preview.ios</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>one</key><string>${one}</string><key>other</key><string>many stable</string></dict></dict></plist>`],
  ];
  for (const [format, content] of pluralPreviewCases) {
    const initial = await call(`${protoPoPath}/import/en`, { token: at, method: 'POST', body: { [format]: content('one original') } });
    check(`${format} preview fixture saves original plural`, initial.status === 201 && initial.json.translationsUpserted === 1 && initial.json.failed === 0);
    const beforeKeys = (await call(`${protoPoPath}/keys`, { token: at })).json;
    const beforeRuns = (await call(`${protoPoPath}/imports`, { token: at })).json.length;
    const body = { [format]: content('one edited') };
    const preview = await call(`${protoPoPath}/import/en?dryRun=true`, { token: at, method: 'POST', body });
    check(`${format} dry-run detects plural-only edit`, preview.status === 201 && preview.json.dryRun === true && preview.json.translationsUpserted === 1 && preview.json.unchangedSkipped === 0 && preview.json.failed === 0);
    check(`${format} plural-only preview is read-only`, JSON.stringify((await call(`${protoPoPath}/keys`, { token: at })).json) === JSON.stringify(beforeKeys) && (await call(`${protoPoPath}/imports`, { token: at })).json.length === beforeRuns);
    const actual = await call(`${protoPoPath}/import/en`, { token: at, method: 'POST', body });
    check(`${format} actual plural-only import matches preview`, actual.status === 201 && actual.json.translationsUpserted === preview.json.translationsUpserted && actual.json.unchangedSkipped === preview.json.unchangedSkipped && actual.json.failed === 0);
    const repeated = await call(`${protoPoPath}/import/en?dryRun=true`, { token: at, method: 'POST', body });
    check(`${format} repeated plural preview is unchanged`, repeated.json.translationsUpserted === 0 && repeated.json.unchangedSkipped === 1 && repeated.json.failed === 0);
  }

  for (const [label, items] of [['unsupported-category', '<item quantity="few">few</item><item quantity="other">many</item>'], ['missing-other', '<item quantity="one">one</item>']]) {
    const name = `invalid.${label}`;
    const body = { xml: `<resources><plurals name="${name}">${items}</plurals><string name="valid.${label}">valid</string></resources>` };
    const before = JSON.stringify((await call(`${protoPoPath}/keys`, { token: at })).json);
    const preview = await call(`${protoPoPath}/import/en?dryRun=true`, { token: at, method: 'POST', body });
    check(`${label} preview predicts one plural failure and one valid write`, preview.status === 201 && preview.json.status === 'PARTIAL' && preview.json.failed === 1 && preview.json.keysCreated === 1 && preview.json.translationsUpserted === 1);
    check(`${label} rejected plural preview leaves storage unchanged`, JSON.stringify((await call(`${protoPoPath}/keys`, { token: at })).json) === before);
    const actual = await call(`${protoPoPath}/import/en`, { token: at, method: 'POST', body });
    check(`${label} actual plural validation counters match preview`, actual.status === 201 && actual.json.failed === preview.json.failed && actual.json.keysCreated === preview.json.keysCreated && actual.json.translationsUpserted === preview.json.translationsUpserted);
    check(`${label} failed plural key is never committed`, !(await call(`${protoPoPath}/keys`, { token: at })).json.some(k => k.name === name));
  }

  for (const [label, items] of [['existing-unsupported-category', '<item quantity="few">few replacement</item><item quantity="other">changed other</item>'], ['existing-missing-other', '<item quantity="one">changed one</item>']]) {
    const body = { xml: `<resources><plurals name="__proto__">${items}</plurals><string name="constructor">plain constructor</string></resources>` };
    const before = JSON.stringify((await call(`${protoPoPath}/keys`, { token: at })).json);
    const beforeRuns = (await call(`${protoPoPath}/imports`, { token: at })).json.length;
    const preview = await call(`${protoPoPath}/import/en?dryRun=true`, { token: at, method: 'POST', body });
    check(`${label} preview fails plural update and retains unchanged neighbor`, preview.status === 201 && preview.json.status === 'PARTIAL' && preview.json.failed === 1 && preview.json.keysCreated === 0 && preview.json.translationsUpserted === 0 && preview.json.unchangedSkipped === 1);
    check(`${label} preview preserves all existing keys forms and run count`, JSON.stringify((await call(`${protoPoPath}/keys`, { token: at })).json) === before && (await call(`${protoPoPath}/imports`, { token: at })).json.length === beforeRuns);
    const actual = await call(`${protoPoPath}/import/en`, { token: at, method: 'POST', body });
    check(`${label} actual result agrees with preview`, actual.status === 201 && actual.json.failed === preview.json.failed && actual.json.translationsUpserted === preview.json.translationsUpserted && actual.json.unchangedSkipped === preview.json.unchangedSkipped && actual.json.keysCreated === 0);
    check(`${label} failed actual update preserves exact prior keys and forms`, JSON.stringify((await call(`${protoPoPath}/keys`, { token: at })).json) === before);
  }

  // Seed via CSV import (with header row and quoted specials)
  const csvIn = 'key,value\napp.title,"My App"\nmsg.quote,"He said ""hi"", loudly"\nmsg.multi,"line1\nline2"\n';
  const imp = await call(`${P}/import/en`, { token: at, method: 'POST', body: { csv: csvIn } });
  check('CSV import accepted', imp.status === 201 && imp.json.translationsUpserted === 3, JSON.stringify(imp.json));

  const exp = await fetch(`${API}${P}/export/en/csv`, { headers: { Authorization: `Bearer ${at}` } });
  const text = await exp.text();
  check('CSV export content-type', (exp.headers.get('content-type') || '').includes('text/csv'));
  check('CSV export round-trips specials', text.startsWith('key,value\r\n') && text.includes('"He said ""hi"", loudly"') && text.includes('"line1\nline2"'), JSON.stringify(text.slice(0, 80)));

  // Import into he without header
  const impHe = await call(`${P}/import/he`, { token: at, method: 'POST', body: { csv: 'app.title,האפליקציה\nmsg.quote,ציטוט\n' } });
  check('headerless CSV import works', impHe.status === 201 && impHe.json.translationsUpserted === 2, JSON.stringify(impHe.json));

  const heText = await (await fetch(`${API}${P}/export/he/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('CSV export he has unicode values', heText.includes('app.title,האפליקציה'), heText.slice(0, 60));

  const threeCol = await call(`${P}/import/en`, { token: at, method: 'POST', body: { csv: 'a,b,c\n' } });
  check('3-column row rejected (400)', threeCol.status === 400 && threeCol.json?.code === 'CSV_CATALOG_REJECTED', String(threeCol.status));

  const cross = await fetch(`${API}${P}/export/en/csv`, { headers: { Authorization: `Bearer ${bt}` } });
  const crossImp = await call(`${P}/import/en`, { token: bt, method: 'POST', body: { csv: 'x,y\n' } });
  check('cross-team CSV export/import denied', cross.status === 404 && crossImp.status === 404, `${cross.status}/${crossImp.status}`);

  // Formula-injection: default export shields, raw mode preserves, import is verbatim
  await call(`${P}/import/en`, { token: at, method: 'POST', body: { entries: { 'evil.formula': '=HYPERLINK("http://x")', 'evil.padded': '  =SPACE()' } } });
  const paddedSafe = await (await fetch(`${API}${P}/export/en/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('leading whitespace before formula char is shielded', paddedSafe.includes("'  =SPACE()"), paddedSafe.split('\n').find((l) => l.includes('padded')) ?? '');
  const safeText = await (await fetch(`${API}${P}/export/en/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('default CSV export shields formula values', safeText.includes("'=HYPERLINK"), safeText.split('\n').find((l) => l.includes('evil')) ?? '');
  const rawText = await (await fetch(`${API}${P}/export/en/csv?mode=raw`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('raw mode preserves formula values losslessly', rawText.includes('evil.formula,"=HYPERLINK') && !rawText.includes("'=HYPERLINK"), rawText.split('\n').find((l) => l.includes('evil')) ?? '');
  for (const query of ['branch=main&branch=main', 'branch=main&branch=other', 'branch=&branch=', 'mode=raw&mode=raw', 'mode=raw&mode=safe', 'mode=&mode=']) {
    const path = `${P}/export/en/csv?${query}`;
    check(`CSV repeated query400 ${query}`, (await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${at}` } })).status === 400);
    check(`CSV repeated query auth401 ${query}`, (await fetch(`${API}${path}`)).status === 401);
    check(`CSV repeated query nonmember404 ${query}`, (await fetch(`${API}${path}`, { headers: { Authorization: `Bearer ${bt}` } })).status === 404);
  }
  for (const query of ['branch=', 'branch=main', 'mode=', 'mode=safe', 'mode=unknown']) {
    const res = await fetch(`${API}${P}/export/en/csv?${query}`, { headers: { Authorization: `Bearer ${at}` } });
    check(`CSV compatible query ${query}`, res.status === 200 && await res.text() === safeText);
  }
  check('CSV unknown branch remains404', (await fetch(`${API}${P}/export/en/csv?branch=missing-csv-branch`, { headers: { Authorization: `Bearer ${at}` } })).status === 404);
  check('invalid CSV queries preserve raw data', await (await fetch(`${API}${P}/export/en/csv?mode=raw`, { headers: { Authorization: `Bearer ${at}` } })).text() === rawText);

  await call(`${P}/import/en`, { token: at, method: 'POST', body: { csv: rawText } });
  const roundtrip = await (await fetch(`${API}${P}/export/en/csv?mode=raw`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('raw export-import roundtrip is lossless', roundtrip === rawText);

  // CSV plurals: one row per CLDR category the locale can reach.
  const csvPluralIn = 'key,value\r\ncsv.files[one],קובץ\r\ncsv.files[two],שניים\r\ncsv.files[other],קבצים\r\n';
  const impCsvPlural = await call(`${P}/import/he`, { token: at, method: 'POST', body: { csv: csvPluralIn } });
  const csvPluralFlat = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('CSV plural rows import as one plural key', impCsvPlural.status === 201 && impCsvPlural.json.translationsUpserted === 1 && csvPluralFlat['csv.files'] === 'קבצים', JSON.stringify(impCsvPlural.json));
  const csvPluralOut = await (await fetch(`${API}${P}/export/he/csv?mode=raw`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('CSV export writes one row per category',
    ['csv.files[one],קובץ', 'csv.files[two],שניים', 'csv.files[other],קבצים'].every((row) => csvPluralOut.split('\r\n').includes(row)),
    csvPluralOut.split('\r\n').filter((l) => l.includes('csv.files')).join(' | '));
  await call(`${P}/import/he`, { token: at, method: 'POST', body: { csv: csvPluralOut } });
  const csvPluralRound = await (await fetch(`${API}${P}/export/he/csv?mode=raw`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('CSV plural export-import roundtrip is lossless', csvPluralRound === csvPluralOut);
  const csvAmbiguous = await call(`${P}/import/he`, { token: at, method: 'POST', body: { csv: 'csv.files,plain\r\ncsv.files[other],x\r\n' } });
  check('CSV key that is both plain and plural rejects', csvAmbiguous.status === 400 && csvAmbiguous.json.code === 'CSV_PLURAL_AMBIGUOUS', JSON.stringify(csvAmbiguous.json));
  const csvIncomplete = await call(`${P}/import/he`, { token: at, method: 'POST', body: { csv: 'csv.only[one],x\r\n' } });
  check('CSV plural group without an other row rejects', csvIncomplete.status === 400 && csvIncomplete.json.code === 'CSV_PLURAL_INCOMPLETE', JSON.stringify(csvIncomplete.json));

  // Android XML round-trip + rejection
  const xmlIn = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<resources>',
    '  <string name="app.title">Rocks &amp; Co</string>',
    String.raw`  <string name="msg.quote">say \&quot;hi\&quot;\nnext</string>`,
    '</resources>',
  ].join('\n') + '\n';
  const impXml = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: xmlIn } });
  check('Android XML import accepted', impXml.status === 201 && impXml.json.translationsUpserted === 2, JSON.stringify(impXml.json));
  const xmlOut = await (await fetch(`${API}${P}/export/he/android`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('Android XML export has entities + escapes', xmlOut.includes('<string name="app.title">Rocks &amp; Co</string>') && xmlOut.includes("say \\\"hi\\\"\\nnext"), xmlOut.split("\n").find((l) => l.includes("msg.quote")) ?? "");
  const xmlRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: xmlOut } });
  check('Android export-import roundtrip stable', xmlRound.status === 201 && xmlRound.json.unchangedSkipped >= 2, JSON.stringify(xmlRound.json));
  const explicitAndroidDefaults = {xml:'<resources><string name="android_explicit_defaults" formatted="true" translatable="true">Hi %1$s</string></resources>'};
  const previewDefaults = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:explicitAndroidDefaults});
  const beforeDefaults = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const writeDefaults = await call(`${P}/import/he`, {token:at, method:'POST', body:explicitAndroidDefaults});
  const exportedDefaults = await (await fetch(`${API}${P}/export/he/android`, {headers:{Authorization:`Bearer ${at}`}})).text();
  check('Android explicit default attributes preview and write the same text as implicit defaults',
    previewDefaults.status === 201 && previewDefaults.json?.translationsUpserted === 1 && beforeDefaults.android_explicit_defaults === undefined &&
    writeDefaults.status === 201 && exportedDefaults.includes('<string name="android_explicit_defaults">Hi %1$s</string>'));
  const rejectedNonDefaults = await call(`${P}/import/he`, {token:at, method:'POST', body:{xml:`<resources><string name="android_explicit_defaults" formatted="false">Do not overwrite</string><string name="android_nondefault_sibling">Do not create</string></resources>`}});
  const afterNonDefaults = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('Android nondefault formatted flag rejects the entire file without modifying sibling rows', rejectedNonDefaults.status === 400 &&
    afterNonDefaults.android_nondefault_sibling === undefined && afterNonDefaults.android_explicit_defaults === (writeDefaults.status === 201 ? 'Hi %1$s' : undefined));
  const protectedAndroid = {xml:'<resources><string name="android_explicit_defaults" translatable="false" formatted="false">Do not replace %s %d</string>' +
    '<plurals name="android_protected_count" translatable="false"><item quantity="other">Protected</item></plurals>' +
    '<item type="string" name="android_private_metric" translatable="FALSE" formatted=" &#9;Fals&#101; ">100% off 20% off</item>' +
    '<string name="android_active_sibling">Applied</string></resources>'};
  const protectedAndroidState = async () => JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async path => (await call(`${P}/${path}`,{token:at})).json)));
  const protectedAndroidBefore = await protectedAndroidState();
  const protectedAndroidPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:protectedAndroid});
  const protectedAndroidPreviewUnchanged = await protectedAndroidState()===protectedAndroidBefore;
  const beforeProtectedAndroid = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const protectedAndroidWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:protectedAndroid});
  const afterProtectedAndroid = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('Android preview and import skip protected nonformatted strings and plurals without touching saved values',
    protectedAndroidPreviewUnchanged && !Object.hasOwn(afterProtectedAndroid,'android_private_metric') &&
    [protectedAndroidPreview,protectedAndroidWrite].every(r=>r.status===201&&r.json?.nonTranslatableSkipped===3&&r.json?.translationsUpserted===1) &&
    !Object.hasOwn(beforeProtectedAndroid,'android_active_sibling') && !Object.hasOwn(afterProtectedAndroid,'android_protected_count') &&
    afterProtectedAndroid.android_explicit_defaults==='Hi %1$s' && afterProtectedAndroid.android_active_sibling==='Applied');
  const duplicateProtectedAndroid = {xml:protectedAndroid.xml.replace('android_active_sibling','android_explicit_defaul&#116;s')};
  const duplicateProtectedResult = await call(`${P}/import/he`,{token:at,method:'POST',body:duplicateProtectedAndroid});
  const afterDuplicateProtected = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('Android decoded resource names must be unique even when one is protected',duplicateProtectedResult.status===400 && duplicateProtectedResult.json?.code==='ANDROID_XML_CATALOG_REJECTED' &&
    String(duplicateProtectedResult.json?.message).includes('Duplicate Android resource key') &&
    JSON.stringify(afterDuplicateProtected)===JSON.stringify(afterProtectedAndroid));
  const paddedFlagsState = async () => JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async path => (await call(`${P}/${path}`,{token:at})).json)));
  const paddedFlagsBefore = await paddedFlagsState();
  const paddedFlagsXml = '<resources><string name="android_explicit_defaults" translatable=" &#9;Fals&#101; ">Never overwrite</string>' +
    '<plurals name="android_flags_held" translatable=" FALSE "><item quantity="other">Not stored</item></plurals>' +
    '<item type="string" name="android_flags_active" formatted=" &#9;TR&#85;E&#13; ">Okay</item></resources>';
  const paddedFlagsPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{xml:paddedFlagsXml}});
  const paddedFlagsPreviewUnchanged = await paddedFlagsState()===paddedFlagsBefore;
  const paddedFlagsWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:{xml:paddedFlagsXml}});
  const paddedFlagsAfter = await call(`${P}/export/he?flat=true`,{token:at});
  check('Android padded boolean flags retain protected skips and writable defaults',paddedFlagsPreviewUnchanged &&
    [paddedFlagsPreview,paddedFlagsWrite].every(r=>r.status===201&&r.json?.nonTranslatableSkipped===2&&r.json?.translationsUpserted===1) &&
    paddedFlagsAfter.json?.android_explicit_defaults===afterProtectedAndroid.android_explicit_defaults &&
    paddedFlagsAfter.json?.android_flags_active==='Okay' && !Object.hasOwn(paddedFlagsAfter.json,'android_flags_held'));
  const invalidFlagsBefore = await paddedFlagsState();
  const invalidFlags = await call(`${P}/import/he`,{token:at,method:'POST',body:{xml:paddedFlagsXml.replace('TR&#85;E','Fals&#101;').replace('>Okay<','>Never written<')}});
  check('Android still rejects a false formatted flag without making any changes',invalidFlags.status===400 &&
    invalidFlags.json?.code==='ANDROID_XML_CATALOG_REJECTED' && !invalidFlags.json?.message.includes('Never written') &&
    await paddedFlagsState()===invalidFlagsBefore);
  const androidWithTools = {xml:'<resources xmlns:lint="http://schemas.android.com/tools">' +
    '<string name="android_lint_note" lint:ignore="MissingTranslation">Still translated</string>' +
    '<plurals name="android_lint_count" lint:ignore="MissingTranslation"><item quantity="other" lint:ignore="MissingTranslation">Many</item></plurals></resources>'};
  const androidToolsPreview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:androidWithTools});
  const beforeAndroidTools=(await call(`${P}/export/he?flat=true`,{token:at})).json;
  const androidToolsWrite=await call(`${P}/import/he`,{token:at,method:'POST',body:androidWithTools});
  const afterAndroidTools=(await call(`${P}/export/he?flat=true`,{token:at})).json;
  const androidToolsExport=await (await fetch(`${API}${P}/export/he/android`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('Android lint annotation with a renamed prefix is accepted as import metadata, not as a translation flag',
    [androidToolsPreview,androidToolsWrite].every(r=>r.status===201&&r.json?.translationsUpserted===2&&!r.json.nonTranslatableSkipped) &&
    !Object.hasOwn(beforeAndroidTools,'android_lint_note') && afterAndroidTools.android_lint_note==='Still translated' &&
    afterAndroidTools.android_lint_count==='Many' && !androidToolsExport.includes('lint:ignore'));
  const wrongToolsAndroid={xml:androidWithTools.xml.replace('http://schemas.android.com/tools','urn:unrelated').replace('Still translated','Do not replace')};
  const wrongToolsResult=await call(`${P}/import/he`,{token:at,method:'POST',body:wrongToolsAndroid});
  const afterWrongTools=(await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('Android rejects lint annotations with an unrelated namespace without overwriting saved text',
    wrongToolsResult.status===400&&JSON.stringify(afterWrongTools)===JSON.stringify(afterAndroidTools));
  const androidLocalToolsUri='http://schemas.android.com/tools';
  const androidLocalTools={xml:`<resources><string name="android_local_lint" xmlns:flag="${androidLocalToolsUri}" flag:ignore="Typos">Local caption</string>` +
    `<plurals name="android_local_count" xmlns:group="${androidLocalToolsUri}"><item quantity="one" group:ignore="Typos">One result</item>` +
    `<item quantity="other" xmlns:cell="${androidLocalToolsUri}" cell:ignore="Typos">Many results</item></plurals></resources>`};
  const androidLocalToolsState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(path=>call(`${P}/${path}`,{token:at}))));
  const localToolsBefore=await androidLocalToolsState();
  const localToolsPreview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:androidLocalTools});
  check('Android local tools bindings preview both translations without writing',localToolsPreview.status===201 &&
    localToolsPreview.json?.translationsUpserted===2 && await androidLocalToolsState()===localToolsBefore);
  const localToolsWrite=await call(`${P}/import/he`,{token:at,method:'POST',body:androidLocalTools});
  const localToolsExport=await fetch(`${API}${P}/export/he/android`,{headers:{Authorization:`Bearer ${at}`}});
  const localToolsText=await localToolsExport.text();
  check('Android scoped lint annotations do not alter stored strings and plural forms or appear on export',localToolsWrite.status===201 &&
    localToolsWrite.json?.translationsUpserted===2 && localToolsExport.ok &&
    localToolsText.includes('<string name="android_local_lint">Local caption</string>') &&
    localToolsText.includes('<item quantity="one">One result</item>') && localToolsText.includes('<item quantity="other">Many results</item>') &&
    !localToolsText.includes(':ignore'));
  const localToolsSaved=await androidLocalToolsState();
  const wrongLocalTools={xml:androidLocalTools.xml.replace('Local caption','Do not overwrite')
    .replace('</resources>','<string name="android_local_invalid" flag:ignore="Typos">Do not import</string></resources>')};
  const localToolsInvalid=await call(`${P}/import/he`,{token:at,method:'POST',body:wrongLocalTools});
  check('Android sibling never inherits a local tools prefix, and rejection is atomic',localToolsInvalid.status===400 &&
    localToolsInvalid.json?.code==='ANDROID_XML_CATALOG_REJECTED' && await androidLocalToolsState()===localToolsSaved);
  const emptyAndroidKey = 'android.explicit-empty';
  const seedEmptyAndroid = await call(`${P}/import/he`, { token: at, method: 'POST', body: { entries:{[emptyAndroidKey]:'Saved text'} } });
  const selfClosingAndroid = {xml:`<resources><string name = '${emptyAndroidKey}' /></resources>`};
  const previewEmptyAndroid = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body:selfClosingAndroid });
  const previewValuesAndroid = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const writeEmptyAndroid = await call(`${P}/import/he`, { token: at, method: 'POST', body:selfClosingAndroid });
  const writtenValuesAndroid = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('Android self-closing string previews a change and writes explicit empty without deleting the key',
    seedEmptyAndroid.status === 201 && previewEmptyAndroid.status === 201 && previewEmptyAndroid.json?.dryRun === true &&
    previewEmptyAndroid.json?.translationsUpserted === 1 && previewValuesAndroid[emptyAndroidKey] === 'Saved text' &&
    writeEmptyAndroid.status === 201 && writeEmptyAndroid.json?.translationsUpserted === 1 && writtenValuesAndroid[emptyAndroidKey] === '');
  const invalidEmptyAndroid = await call(`${P}/import/he`, { token: at, method: 'POST', body:{xml:'<resources><string name="android.do-not-write">new</string><string/></resources>'} });
  check('Android nameless self-closing string rejects the mixed upload before any write', invalidEmptyAndroid.status === 400 &&
    (await call(`${P}/export/he?flat=true`, {token:at})).json?.['android.do-not-write'] === undefined);
  const beforeAliasRef = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const aliasRef = {xml:'<resources><string name="app.title">Do not overwrite</string>' +
    '<plurals name="android_ref_count"><item quantity="one">@string/app.title</item><item quantity="other">Many</item></plurals></resources>'};
  const aliasRefPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:aliasRef});
  const aliasRefWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:aliasRef});
  const afterAliasRef = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('Android active resource references reject the upload instead of changing them to literal text',
    [aliasRefPreview,aliasRefWrite].every(r=>r.status===400&&r.json?.code==='ANDROID_XML_REFERENCE_REJECTED'&&String(r.json?.message).includes('reference')) &&
    JSON.stringify(afterAliasRef)===JSON.stringify(beforeAliasRef));
  const referenceStrings = {'android.alias-text':'@string/welcome', 'android.theme-text':'?attr/title', 'android.slash-text':String.raw`\@literal`};
  const referenceSeed = await call(`${P}/import/he`, {token:at, method:'POST', body:{entries:referenceStrings}});
  const referenceXml = await (await fetch(`${API}${P}/export/he/android`, {headers:{Authorization:`Bearer ${at}`}})).text();
  check('Android exports literal resource and theme markers with documented escapes', referenceSeed.status === 201 &&
    referenceXml.includes(String.raw`<string name="android.alias-text">\@string/welcome</string>`) &&
    referenceXml.includes(String.raw`<string name="android.theme-text">\?attr/title</string>`) &&
    referenceXml.includes(String.raw`<string name="android.slash-text">\\\@literal</string>`));
  const referenceRoundtrip = await call(`${P}/import/he`, {token:at, method:'POST', body:{xml:referenceXml}});
  const refsAfter = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('Android marker escapes reimport without changing the original literal values', referenceRoundtrip.status === 201 &&
    referenceRoundtrip.json?.translationsUpserted === 0 && Object.entries(referenceStrings).every(([key,value]) => refsAfter[key] === value));
  const paddedAndroid = '  spaced  "value"  ';
  const paddedAndroidImport = await call(`${P}/import/he`, {token:at, method:'POST', body:{xml:String.raw`<resources><string name="android.padding">"  spaced  \"value\"  "</string></resources>`}});
  const paddedAndroidXml = await (await fetch(`${API}${P}/export/he/android`, {headers:{Authorization:`Bearer ${at}`}})).text();
  const paddedAndroidRoundtrip = await call(`${P}/import/he`, {token:at, method:'POST', body:{xml:paddedAndroidXml}});
  const paddedAndroidValues = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('Android quoted spaces and literal quotes survive export and reimport', paddedAndroidImport.status === 201 &&
    paddedAndroidXml.includes(String.raw`<string name="android.padding">"  spaced  \"value\"  "</string>`) &&
    paddedAndroidRoundtrip.status === 201 && paddedAndroidRoundtrip.json?.translationsUpserted === 0 &&
    paddedAndroidValues['android.padding'] === paddedAndroid);
  const indentedAndroid = { xml: '<resources><string name="android.indented">\n   "  Account settings  "\n</string>' +
    '<plurals name="android.indented_plural"><item quantity="one">  "  One result  "  </item>' +
    '<item quantity="other">\n "  More results  "\n</item></plurals></resources>' };
  const androidIndentedPreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: indentedAndroid });
  const androidIndentedBefore = await call(`${P}/export/he?flat=true`, { token: at });
  const androidIndentedWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: indentedAndroid });
  const androidIndentedKeys = await call(`${P}/keys`, { token: at });
  const androidIndentedValue = name=>androidIndentedKeys.json?.find(k=>k.name===name)?.translations?.find(t=>t.localeCode==='he');
  check('Android preview and import ignore XML formatting around full-value quotes but preserve inner spaces',
    [androidIndentedPreview,androidIndentedWrite].every(r=>r.status===201 && r.json?.translationsUpserted===2) &&
    androidIndentedPreview.json?.dryRun===true && !Object.hasOwn(androidIndentedBefore.json,'android.indented') &&
    androidIndentedValue('android.indented')?.value==='  Account settings  ' &&
    androidIndentedValue('android.indented_plural')?.pluralForms?.one==='  One result  ' &&
    androidIndentedValue('android.indented_plural')?.pluralForms?.other==='  More results  ');

  const androidCdata = '<resources><string name="android.cdata"><![CDATA[<&amp;\r\n</string>\\n]]>&#13;</string>' +
    '<plurals name="android.cdata_count"><item quantity="other"><![CDATA[&other; <item>]]></item></plurals></resources>';
  const androidCdataPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{xml:androidCdata}});
  const androidCdataBefore = await call(`${P}/export/he?flat=true`,{token:at});
  const androidCdataImport = await call(`${P}/import/he`,{token:at,method:'POST',body:{xml:androidCdata}});
  const androidCdataAfter = await call(`${P}/export/he?flat=true`,{token:at});
  const androidCdataKeys = await call(`${P}/keys?search=android.cdata_count`,{token:at});
  const androidCdataForms = androidCdataKeys.json?.find(row=>row.name==='android.cdata_count')?.translations?.find(row=>row.localeCode==='he')?.pluralForms;
  check('Android CDATA preview and import preserve literal string and plural text',androidCdataPreview.status===201 &&
    androidCdataPreview.json?.translationsUpserted===2 && androidCdataBefore.json?.['android.cdata']===undefined &&
    androidCdataImport.status===201 && androidCdataImport.json?.translationsUpserted===2 &&
    androidCdataAfter.json?.['android.cdata']==='<&amp; </string>\n' && androidCdataForms?.other==='&other; <item>');
  const plainAndroid = { xml: '<resources><string name="android.plain">  Account\n settings &#x20; today  </string>' +
    '<plurals name="android.plain_count"><item quantity="other">  Many\t results  </item></plurals></resources>' };
  const androidPlainWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: plainAndroid });
  const androidPlainKeys = await call(`${P}/keys`, { token: at });
  const androidPlainValue = name => androidPlainKeys.json?.find(k=>k.name===name)?.translations?.find(t=>t.localeCode==='he');
  const androidPlainPreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body:{
    xml:'<resources><string name="android.plain">Account settings today</string>' +
      '<plurals name="android.plain_count"><item quantity="other">Many results</item></plurals></resources>'
  } });
  check('Android unquoted line wrapping and spaces match the stored value and make a compact reimport unchanged',
    androidPlainWrite.status===201 && androidPlainWrite.json?.translationsUpserted===2 &&
    androidPlainValue('android.plain')?.value==='Account settings today' &&
    androidPlainValue('android.plain_count')?.pluralForms?.other==='Many results' &&
    androidPlainPreview.status===201 && androidPlainPreview.json?.unchangedSkipped===2 &&
    androidPlainPreview.json?.translationsUpserted===0);
  const segmentsAndroid = { xml:'<resources><string name="android.segments">Ready  &quot;  to go  &quot;  now</string>' +
    '<plurals name="android.segment_count"><item quantity="other">Many "  results  " today</item></plurals></resources>' };
  const segmentsWrite = await call(`${P}/import/he`, { token:at, method:'POST', body:segmentsAndroid });
  const segmentsKeys = await call(`${P}/keys`, { token:at });
  const segmentsValue = name=>segmentsKeys.json?.find(k=>k.name===name)?.translations?.find(t=>t.localeCode==='he');
  const segmentsExport = await (await fetch(`${API}${P}/export/he/android`, {headers:{Authorization:`Bearer ${at}`}})).text();
  const segmentsReimport = await call(`${P}/import/he?dryRun=true`, {token:at,method:'POST',body:{xml:segmentsExport}});
  check('Android quoted segments import their literal spaces and roundtrip through a canonical quoted export',
    segmentsWrite.status===201 && segmentsWrite.json?.translationsUpserted===2 &&
    segmentsValue('android.segments')?.value==='Ready   to go   now' &&
    segmentsValue('android.segment_count')?.pluralForms?.other==='Many   results   today' &&
    segmentsExport.includes('<string name="android.segments">"Ready   to go   now"</string>') &&
    segmentsReimport.status===201 && segmentsReimport.json?.translationsUpserted===0);
  const apostropheBefore = await Promise.all(['keys','imports','snapshots'].map(path=>call(`${P}/${path}`,{token:at})));
  const apostropheResponses = [];
  for (const [query,row] of [['?dryRun=true','<string name="android.bad_apostrophe">it&apos;s ready</string>'],
    ['',`<plurals name="android.bad_count"><item quantity="other">items' names</item></plurals>`]]) {
    apostropheResponses.push(await call(`${P}/import/he${query}`, { token:at, method:'POST', body:{
      xml:`<resources><string name="android.apostrophe_sibling">Never written</string>${row}</resources>`
    } }));
  }
  const apostropheAfter = await Promise.all(['keys','imports','snapshots'].map(path=>call(`${P}/${path}`,{token:at})));
  check('Android rejects unescaped apostrophes in preview and import before changing siblings, runs or snapshots',
    apostropheResponses.every(r=>r.status===400 && r.json?.code==='ANDROID_XML_APOSTROPHE_REJECTED' && !r.json?.message.includes('Never written')) &&
    JSON.stringify(apostropheBefore.map(r=>r.json))===JSON.stringify(apostropheAfter.map(r=>r.json)));
  const apostropheCorrected = await call(`${P}/import/he`, { token:at, method:'POST', body:{
    xml:String.raw`<resources><string name="android.corrected_apostrophe">it\&apos;s ready</string>` +
      `<plurals name="android.corrected_count"><item quantity="other">"items' names"</item></plurals></resources>`
  } });
  const apostropheValues = await call(`${P}/export/he?flat=true`,{token:at});
  check('Android saves escaped and quoted apostrophes as literal text after correction',apostropheCorrected.status===201 &&
    apostropheCorrected.json?.translationsUpserted===2 && apostropheValues.json?.['android.corrected_apostrophe']==="it's ready" &&
    apostropheValues.json?.['android.corrected_count']==="items' names");
  const androidEscapes = {xml:String.raw`<resources><string name="android.literal_escape">\ Ready\  now\!\</string>` +
    String.raw`<string name="android.saved_backslash">Path\\</string><plurals name="android.escape_count"><item quantity="other">Two\  results</item></plurals></resources>`};
  const escapeWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:androidEscapes});
  const escapeValues = await call(`${P}/export/he?flat=true`,{token:at});
  const escapeXml = await (await fetch(`${API}${P}/export/he/android`,{headers:{Authorization:`Bearer ${at}`}})).text();
  const escapeRoundtrip = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{xml:escapeXml}});
  check('Android literal escapes preserve spaces and punctuation, and doubled backslashes roundtrip',
    escapeWrite.status===201 && escapeWrite.json?.translationsUpserted===3 && escapeValues.json?.['android.literal_escape']===' Ready  now!' &&
    escapeValues.json?.['android.saved_backslash']==='Path\\' && escapeValues.json?.['android.escape_count']==='Two  results' &&
    escapeXml.includes(String.raw`<string name="android.saved_backslash">Path\\</string>`) &&
    escapeRoundtrip.status===201 && escapeRoundtrip.json?.translationsUpserted===0);
  const androidTyped = {xml:'<resources><item type="color" name="android.accent">#000000</item>' +
    '<item type="string" name="android.typed">Ready</item><item name="android.typed_empty" type="string"/>' +
    '<item name="android.typed_protected" type="string" translatable="false">Internal</item></resources>'};
  const typedPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:androidTyped});
  const typedBefore = await call(`${P}/export/he?flat=true`,{token:at});
  const typedWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:androidTyped});
  const typedValues = await call(`${P}/export/he?flat=true`,{token:at});
  check('Android typed string items preview and import, skip protected values and ignore color resources',
    [typedPreview,typedWrite].every(r=>r.status===201 && r.json?.keysCreated===2 && r.json?.translationsUpserted===2 &&
      r.json?.nonTranslatableSkipped===1) && !Object.hasOwn(typedBefore.json,'android.typed') &&
    typedValues.json?.['android.typed']==='Ready' && typedValues.json?.['android.typed_empty']==='' &&
    !Object.hasOwn(typedValues.json,'android.typed_protected') && !Object.hasOwn(typedValues.json,'android.accent'));
  const typedDuplicate = await call(`${P}/import/he`,{token:at,method:'POST',body:{xml:'<resources>' +
    '<item type="string" name="android.typed">Do not replace</item><string name="android.typed">Duplicate</string>' +
    '<string name="android.typed_sibling">Do not write</string></resources>'}});
  const typedUnchanged = await call(`${P}/export/he?flat=true`,{token:at});
  check('Android treats regular strings and typed items as the same namespace for atomic duplicate checks',
    typedDuplicate.status===400 && typedDuplicate.json?.code==='ANDROID_XML_CATALOG_REJECTED' &&
    JSON.stringify(typedUnchanged.json)===JSON.stringify(typedValues.json));
  const paddedTyped = {xml:'<resources><item type=" &#9;str&#105;ng&#13; " name="android.typed_padded"><![CDATA[Save & close]]></item>' +
    '<item type=" string " name="android.typed_padded_empty"/><item type=" string " name="android.typed_padded_protected" translatable="false">Internal</item></resources>'};
  const paddedTypedPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:paddedTyped});
  const paddedTypedBefore = await call(`${P}/export/he?flat=true`,{token:at});
  const paddedTypedWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:paddedTyped});
  const paddedTypedAfter = await call(`${P}/export/he?flat=true`,{token:at});
  check('Android padded typed strings preserve CDATA, empty values and protected skips',
    [paddedTypedPreview,paddedTypedWrite].every(r=>r.status===201&&r.json?.keysCreated===2&&r.json?.translationsUpserted===2&&r.json?.nonTranslatableSkipped===1) &&
    !Object.hasOwn(paddedTypedBefore.json,'android.typed_padded') && paddedTypedAfter.json?.['android.typed_padded']==='Save & close' &&
    paddedTypedAfter.json?.['android.typed_padded_empty']==='' && !Object.hasOwn(paddedTypedAfter.json,'android.typed_padded_protected'));
  const typedPluralState = () => Promise.all(['keys','imports','snapshots'].map(path=>call(`${P}/${path}`,{token:at})));
  const typedPluralBefore = await typedPluralState();
  const typedPluralRejected = [];
  for (const [query,resource] of [['?dryRun=true','<item type="plurals" name="android.alias">@plurals/cart.items</item>'],
    ['', '<item type="plurals" name="android.styled"><item quantity="other">Many</item></item>'],
    ...['?dryRun=true',''].map(query=>[query,'<item type=" &#9;plur&#97;ls&#13; " name="android.padded_alias">@plurals/cart.items</item>'])]) {
    typedPluralRejected.push(await call(`${P}/import/he${query}`,{token:at,method:'POST',body:{
      xml:`<resources><string name="android.typed_plural_sibling">Never written</string>${resource}</resources>`
    }}));
  }
  const typedPluralAfter = await typedPluralState();
  check('Android rejects typed plurals before preview or import can omit the resource and accept its siblings',
    typedPluralRejected.every(r=>r.status===400 && r.json?.code==='ANDROID_XML_CATALOG_REJECTED' &&
      r.json?.message.includes('<item type="plurals">') && !r.json?.message.includes('Never written')) &&
      JSON.stringify(typedPluralAfter.map(r=>r.json))===JSON.stringify(typedPluralBefore.map(r=>r.json)));
  const namespaceState = () => Promise.all(['keys','imports','snapshots'].map(path=>call(`${P}/${path}`,{token:at})));
  const foreignBefore = await namespaceState();
  const foreignBody = {xml:'<resources xmlns="urn&#58;foreign-fixture"><string name="android.typed">Never written</string>' +
    '<item type="string" name="android.foreign_new">Not a translation</item></resources>'};
  const foreignPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:foreignBody});
  const foreignImport = await call(`${P}/import/he`,{token:at,method:'POST',body:foreignBody});
  const foreignAfter = await namespaceState();
  check('Android rejects a nonempty default namespace before changing keys, runs or snapshots',
    [foreignPreview,foreignImport].every(r=>r.status===400 && r.json?.code==='ANDROID_XML_NAMESPACE_REJECTED' &&
      !r.json?.message.includes('foreign-fixture') && !r.json?.message.includes('Never written')) &&
    JSON.stringify(foreignAfter.map(r=>r.json))===JSON.stringify(foreignBefore.map(r=>r.json)));
  const namespaceCorrected = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{
    xml:'<resources xmlns="" xmlns:tools="http://schemas.android.com/tools"><string name="android.typed" tools:ignore="MissingTranslation">Ready</string></resources>'
  }});
  check('Android still accepts an empty default namespace alongside an ordinary tools prefix',
    namespaceCorrected.status===201 && namespaceCorrected.json?.unchangedSkipped===1 && namespaceCorrected.json?.translationsUpserted===0);
  const lintPrefixesAndroid = {xml:'<resources xmlns:_tooling="http://schemas.android.com/tools" ' +
    'xmlns:editor.lint="http://schemas.android.com/tools"><string name="android.lint_prefix" _tooling:ignore="MissingTranslation">Ready</string>' +
    '<plurals name="android.lint_prefix_plural" editor.lint:ignore="MissingQuantity"><item quantity="other">Many</item></plurals></resources>'};
  const lintPrefixWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:lintPrefixesAndroid});
  const lintPrefixBefore = await call(`${P}/export/he?flat=true`,{token:at});
  const lintPrefixWrongUri = await call(`${P}/import/he`,{token:at,method:'POST',body:{
    xml:lintPrefixesAndroid.xml.replace('xmlns:_tooling="http://schemas.android.com/tools"','xmlns:_tooling="urn:other"').replace('>Ready<','>Never written<')
  }});
  const lintPrefixAfter = await call(`${P}/export/he?flat=true`,{token:at});
  const lintPrefixExport = await (await fetch(`${API}${P}/export/he/android`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('Android accepts tools prefixes with underscores and dots, but does not store annotations or accept another URI',
    lintPrefixWrite.status===201 && lintPrefixWrite.json?.translationsUpserted===2 &&
    lintPrefixBefore.json?.['android.lint_prefix']==='Ready' && lintPrefixBefore.json?.['android.lint_prefix_plural']==='Many' &&
    lintPrefixWrongUri.status===400 && lintPrefixWrongUri.json?.code==='ANDROID_XML_CATALOG_REJECTED' &&
    JSON.stringify(lintPrefixBefore.json)===JSON.stringify(lintPrefixAfter.json) &&
    !lintPrefixExport.includes('editor.lint:') && !lintPrefixExport.includes('_tooling:'));
  const multilineAndroid = (text, plural) => '<resources>' +
    `<string name="android.eol">"${text}"</string>` +
    `<plurals name="android.eol_plural"><item quantity="other">"${plural}"</item></plurals></resources>`;
  const androidMultilineImport = await call(`${P}/import/he`, { token: at, method: 'POST', body: {
    xml: multilineAndroid('  a\r\nb\rc&#13;d\\n  ', 'a\rb&#xD;c'),
  } });
  const androidMultilineKeys = (await call(`${P}/keys`, { token: at })).json;
  const androidMultilineValue = (name) => androidMultilineKeys.find(k => k.name === name)?.translations.find(t => t.localeCode === 'he');
  check('Android stores normalized literal line endings and keeps numeric references and escapes in strings and plurals',
    androidMultilineImport.status === 201 && androidMultilineValue('android.eol')?.value === '  a\nb\nc\rd\n  ' &&
    androidMultilineValue('android.eol_plural')?.pluralForms?.other === 'a\nb\rc');
  const androidMultilinePreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: {
    xml: multilineAndroid('  a\nb\nc&#13;d\\n  ', 'a\nb&#xD;c'),
  } });
  check('Android LF preview finds both mixed-line-ending values unchanged', androidMultilinePreview.status === 201 &&
    androidMultilinePreview.json?.translationsUpserted === 0 && androidMultilinePreview.json?.unchangedSkipped === 2);
  const unicodeAndroid = { xml: String.raw`<resources><string name="android.unicode">\u00e9 \\u263A</string><plurals name="android.unicode_count"><item quantity="other">\u03A9 items</item></plurals></resources>` };
  const unicodeAndroidWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: unicodeAndroid });
  const unicodeAndroidKeys = (await call(`${P}/keys`, { token: at })).json;
  const unicodeAndroidValue = name => unicodeAndroidKeys.find(k => k.name === name)?.translations.find(t => t.localeCode === 'he');
  check('Android Unicode escapes decode in stored text and plurals; doubled backslashes remain literal', unicodeAndroidWrite.status === 201 &&
    unicodeAndroidValue('android.unicode')?.value === String.raw`é \u263A` && unicodeAndroidValue('android.unicode_count')?.pluralForms?.other === 'Ω items');
  const malformedUnicodeAndroid = { xml: String.raw`<resources><string name="android.unicode">Do not overwrite</string><plurals name="android.unicode_count"><item quantity="other">\uZZZZ</item></plurals></resources>` };
  const malformedUnicodePreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: malformedUnicodeAndroid });
  const malformedUnicodeWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: malformedUnicodeAndroid });
  check('Android invalid Unicode escape rejects preview and leaves previous text intact', malformedUnicodePreview.status === 400 &&
    malformedUnicodeWrite.status === 400 && (await call(`${P}/export/he?flat=true`, { token: at })).json['android.unicode'] === String.raw`é \u263A`);
  const noRootXml = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<xliff version="1.2"><file><body><trans-unit id="android.noroot"><source>s</source><target>t</target></trans-unit></body></file></xliff>' } });
  check('Android import without a <resources> root rejected (400)', noRootXml.status === 400 && noRootXml.json?.code === 'ANDROID_XML_CATALOG_REJECTED', String(noRootXml.status));
  const truncatedAndroid = { xml: '<resources><string name="android.incomplete">Do not save</string>' };
  const beforeTruncatedAndroid = await call(`${P}/export/he?flat=true`, { token: at });
  const beforeTruncatedAndroidRuns = await call(`${P}/imports`, { token: at });
  const previewTruncatedAndroid = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: truncatedAndroid });
  const importTruncatedAndroid = await call(`${P}/import/he`, { token: at, method: 'POST', body: truncatedAndroid });
  const afterTruncatedAndroid = await call(`${P}/export/he?flat=true`, { token: at });
  const afterTruncatedAndroidRuns = await call(`${P}/imports`, { token: at });
  check('truncated Android resources return 400 in preview and import and leave keys and history intact',
    previewTruncatedAndroid.status === 400 && importTruncatedAndroid.status === 400 &&
    JSON.stringify(afterTruncatedAndroid.json) === JSON.stringify(beforeTruncatedAndroid.json) &&
    beforeTruncatedAndroidRuns.status === 200 && afterTruncatedAndroidRuns.status === 200 &&
    JSON.stringify(afterTruncatedAndroidRuns.json) === JSON.stringify(beforeTruncatedAndroidRuns.json));
  const androidStrayEnd = {xml:'<resources><string name="android.unicode">Do not replace</string></plurals></resources>'};
  const previewStrayEnd = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:androidStrayEnd});
  const importStrayEnd = await call(`${P}/import/he`, {token:at, method:'POST', body:androidStrayEnd});
  const afterStrayEnd = await call(`${P}/export/he?flat=true`, {token:at});
  const afterStrayEndRuns = await call(`${P}/imports`, {token:at});
  check('Android stray resource end tags reject preview and import without changing values or history',
    previewStrayEnd.status === 400 && importStrayEnd.status === 400 &&
    JSON.stringify(afterStrayEnd.json) === JSON.stringify(afterTruncatedAndroid.json) && afterStrayEndRuns.status === 200 &&
    JSON.stringify(afterStrayEndRuns.json) === JSON.stringify(afterTruncatedAndroidRuns.json));
  const androidHiddenRecord = {xml:'<resources><string name="android.unicode">Do not replace</string>' +
    '<extension><plurals name="android.wrapped"><item quantity="other">Do not add</item></plurals></extension></resources>'};
  const previewHiddenAndroid = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:androidHiddenRecord});
  const importHiddenAndroid = await call(`${P}/import/he`, {token:at, method:'POST', body:androidHiddenRecord});
  const afterHiddenAndroid = await call(`${P}/export/he?flat=true`, {token:at});
  const afterHiddenAndroidRuns = await call(`${P}/imports`, {token:at});
  check('Android wrapped resources reject preview and import without changing values or history',
    previewHiddenAndroid.status === 400 && importHiddenAndroid.status === 400 &&
    JSON.stringify(afterHiddenAndroid.json) === JSON.stringify(afterTruncatedAndroid.json) &&
    JSON.stringify(afterHiddenAndroidRuns.json) === JSON.stringify(afterTruncatedAndroidRuns.json));
  const emptyRootAndroid = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { xml: '<resources/>' } });
  check('Android preview accepts a self-closing resources root with no strings', emptyRootAndroid.status === 201 &&
    emptyRootAndroid.json?.dryRun === true && emptyRootAndroid.json?.keysCreated === 0 && emptyRootAndroid.json?.translationsUpserted === 0);
  const nested = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<resources><string name="x">a <b>bold</b></string></resources>' } });
  check('nested markup rejected (400)', nested.status === 400, String(nested.status));
  // Atomicity: a mixed import (one valid <string> plus an unsupported
  // <string-array>) must 400 and leave keys, translations and history exactly
  // as before. (<plurals> is supported since slice 4 - see below.)
  const before = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const mixed = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<resources><string name="mixed.new">should not land</string><string-array name="cats"><item>one</item></string-array></resources>' } });
  const after = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('mixed valid+unsupported import rejected (400)', mixed.status === 400, String(mixed.status));
  check('rejected mixed import leaves all keys unchanged', JSON.stringify(before) === JSON.stringify(after) && after['mixed.new'] === undefined, JSON.stringify(after).slice(0, 120));
  // Direct write evidence: activity feed count must not move across a rejected import.
  const actCount = async () => (await call(`${P}/activity`, { token: at })).json.items.length;
  const actBefore = await actCount();
  await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<resources><string name="mixed.two">nope</string><string-array name="a"><item>x</item></string-array></resources>' } });
  const actAfter = await actCount();
  check('rejected mixed import writes no history/activity', typeof actBefore === 'number' && actAfter === actBefore, `${actBefore} -> ${actAfter}`);
  // Android <plurals> (slice 4 subset): CLDR-quantity items import as plural
  // metadata + forms, and export back as a <plurals> element.
  const pluralImp = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<resources><plurals name="cart.items"><item quantity="one">\u05e4\u05e8\u05d9\u05d8</item><item quantity="two">\u05e4\u05e8\u05d9\u05d8\u05d9\u05dd</item><item quantity="other">\u05e4\u05e8\u05d9\u05d8\u05d9\u05dd \u05e8\u05d1\u05d9\u05dd</item></plurals></resources>' } });
  check('Android plurals import accepted', pluralImp.status === 201 && pluralImp.json.keysCreated === 1, `${pluralImp.status} ${JSON.stringify(pluralImp.json)}`);
  const keysPl = await (await fetch(`${API}${P}/keys`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const plKey = keysPl.find((k) => k.name === 'cart.items');
  const plForms = plKey?.translations.find((t) => t.localeCode === 'he')?.pluralForms;
  check('imported plurals set isPlural and forms', plKey?.isPlural === true && plForms?.one === '\u05e4\u05e8\u05d9\u05d8' && plForms?.other === '\u05e4\u05e8\u05d9\u05d8\u05d9\u05dd \u05e8\u05d1\u05d9\u05dd', JSON.stringify(plForms));
  check('plural plain value carries the "other" form', plKey?.translations.find((t) => t.localeCode === 'he')?.value === '\u05e4\u05e8\u05d9\u05d8\u05d9\u05dd \u05e8\u05d1\u05d9\u05dd');
  const sparseAndroidXml = {xml:`<resources><plurals name = 'android.sparse'><item quantity='one'>"  one  "</item \t><item quantity='other' /></plurals \n></resources>`};
  const sparsePreview = await call(`${P}/import/he?dryRun=true`, { token: at, method:'POST', body:sparseAndroidXml });
  const sparseBefore = (await call(`${P}/keys`, { token: at })).json;
  const sparseSave = await call(`${P}/import/he`, { token: at, method:'POST', body:sparseAndroidXml });
  const sparseKeys = (await call(`${P}/keys`, { token: at })).json;
  const sparseKey = sparseKeys.find(k => k.name === 'android.sparse');
  const sparseTranslation = sparseKey?.translations.find(t => t.localeCode === 'he');
  check('Android self-closing plural item previews without writing and stores an explicit empty other form',
    sparsePreview.status === 201 && sparsePreview.json?.keysCreated === 1 && sparsePreview.json?.failed === 0 &&
    !sparseBefore.some(k => k.name === 'android.sparse') && sparseSave.status === 201 && sparseSave.json?.keysCreated === 1 &&
    sparseKey?.isPlural && sparseTranslation?.value === '' && sparseTranslation?.pluralForms?.one === '  one  ' && sparseTranslation?.pluralForms?.other === '');
  const malformedAndroidGroup = await call(`${P}/import/he`, { token: at, method:'POST', body:{xml:'<resources><string name="android.group-atomic">same request</string><plurals name="android.bad"><note>unsupported</note><item quantity="other">text</item></plurals></resources>'} });
  check('Android plural unknown child rejects the whole file before writing', malformedAndroidGroup.status === 400 &&
    (await call(`${P}/export/he?flat=true`, {token:at})).json?.['android.group-atomic'] === undefined);
  const xmlPlOut = await (await fetch(`${API}${P}/export/he/android`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const cartXml = xmlPlOut.split('<plurals name="cart.items">')[1]?.split('</plurals>')[0] ?? '';
  const sparseXml = xmlPlOut.split('<plurals name="android.sparse">')[1]?.split('</plurals>')[0] ?? '';
  check('Android export emits a <plurals> element with ordered CLDR items',
    [...cartXml.matchAll(/<item quantity="([a-z]+)">/g)].map(([,q])=>q).join(',') === 'one,two,other');
  check('Android export preserves the empty other item explicitly', sparseXml.includes('<item quantity="other"></item>'));
  const badCat = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<resources><plurals name="bad.cat"><item quantity="million">x</item></plurals></resources>' } });
  check('non-CLDR quantity rejected (400)', badCat.status === 400, String(badCat.status));
  const dupCat = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<resources><plurals name="dup.cat"><item quantity="one">a</item><item quantity="one">b</item></plurals></resources>' } });
  check('duplicate quantity rejected (400)', dupCat.status === 400, String(dupCat.status));
  const quantityPath = `${P}/import/he`;
  const quantityPayload = (other=' &#x6F;ther ') => ({xml:'<resources><string name="android.quantity_caption">Results</string>' +
    '<plurals name="android.quantity_count"><item quantity=" &#9;o&#110;e ">One result</item>' +
    `<item quantity="${other}">Many results</item></plurals></resources>`});
  const quantityState = async () => JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async part => {
    const r=await call(`${P}/${part}`,{token:at}); return [r.status,r.json];
  })));
  const quantityBefore = await quantityState();
  const quantityPreview = await call(`${quantityPath}?dryRun=true`,{token:at,method:'POST',body:quantityPayload()});
  check('Android encoded plural quantities preview as canonical categories without writes',quantityPreview.status===201 &&
    quantityPreview.json?.keysCreated===2 && quantityPreview.json?.translationsUpserted===2 && await quantityState()===quantityBefore);
  const quantityWrite = await call(quantityPath,{token:at,method:'POST',body:quantityPayload()});
  const savedQuantity = (await call(`${P}/keys`,{token:at})).json.find(k=>k.name==='android.quantity_count')?.translations.find(t=>t.localeCode==='he');
  const exportedQuantity = (await (await fetch(`${API}${P}/export/he/android`,{headers:{Authorization:`Bearer ${at}`}})).text())
    .split('<plurals name="android.quantity_count">')[1]?.split('</plurals>')[0];
  check('Android imports encoded plural categories and exports their ordinary spellings',quantityWrite.status===201 &&
    savedQuantity?.pluralForms?.one==='One result' && savedQuantity?.pluralForms?.other==='Many results' &&
    exportedQuantity?.includes('<item quantity="one">One result</item>') && exportedQuantity?.includes('<item quantity="other">Many results</item>'));
  const quantitySaved = await quantityState();
  const quantityDuplicate = await call(quantityPath,{token:at,method:'POST',body:{xml:quantityPayload('&#111;ne').xml.replace('>Results<','>Never saved<')}});
  check('Android rejects duplicate decoded quantities before all effects',quantityDuplicate.status===400 &&
    quantityDuplicate.json?.code==='ANDROID_XML_CATALOG_REJECTED' && !quantityDuplicate.json?.message.includes('Never saved') && await quantityState()===quantitySaved);
  // "few" is a valid CLDR category but NOT in hebrew's set: the key-level
  // failure is recorded on the import run, not a 400 (per-key semantics).
  const wrongLocale = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<resources><plurals name="few.cat"><item quantity="few">x</item><item quantity="other">y</item></plurals></resources>' } });
  check('category outside the locale set fails the key, not the import', wrongLocale.status === 201 && wrongLocale.json.failed === 1 && (await (await fetch(`${API}${P}/keys`, { headers: { Authorization: `Bearer ${at}` } })).json()).every((k) => k.name !== 'few.cat'), `${wrongLocale.status} ${JSON.stringify(wrongLocale.json)}`);
  // Direct translation-history evidence on the seeded key: a rejected import must
  // not append history rows (activity count alone would not prove this).
  const histCount = async () => {
    const keys = (await call(`${P}/keys`, { token: at })).json;
    const k = keys.find((x) => x.name === 'app.title');
    return (await call(`${P}/keys/${k.id}/translations/he/history`, { token: at })).json.length;
  };
  const histBefore = await histCount();
  await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<resources><plurals name="cats"><item quantity="one">one</item></plurals></resources>' } });
  const histAfter = await histCount();
  check('rejected import writes no translation-history rows', typeof histBefore === 'number' && histAfter === histBefore, `${histBefore} -> ${histAfter}`);

  // iOS .strings round-trip + rejection
  const iosIn = '"app.title" = "האפליקציה";\n"msg.esc" = "line1\\nline2";\n';
  const impIos = await call(`${P}/import/he`, { token: at, method: 'POST', body: { strings: iosIn } });
  check('iOS strings import accepted', impIos.status === 201, JSON.stringify(impIos.json));
  const iosOut = await (await fetch(`${API}${P}/export/he/ios`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('iOS export format', iosOut.includes('"app.title" = "האפליקציה";'), iosOut.split('\n')[0] ?? '');
  const iosUnicode = {strings:String.raw`"ios\U002Eunicode" = "Espa\U00F1ol \UD83D\UDE00";`};
  const iosUnicodePreview = await call(`${P}/import/he?dryRun=true`, {token:at,method:'POST',body:iosUnicode});
  const iosBeforeUnicode = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const iosUnicodeWrite = await call(`${P}/import/he`, {token:at,method:'POST',body:iosUnicode});
  const iosAfterUnicode = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('iOS Unicode escapes in key and value decode after a read-only preview', iosUnicodePreview.status === 201 &&
    iosUnicodePreview.json?.keysCreated === 1 && iosBeforeUnicode['ios.unicode'] === undefined && iosUnicodeWrite.status === 201 &&
    iosAfterUnicode['ios.unicode'] === 'Español 😀');
  const jsonCollisionState=async()=>JSON.stringify(await Promise.all([
    call(`${P}/export/he?flat=true`,{token:at}), call(`${P}/imports`,{token:at}), call(`${P}/snapshots`,{token:at}),
  ]).then(rows=>rows.map(row=>row.json)));
  const jsonBeforeCollision=await jsonCollisionState();
  for(const [order,entries] of [
    ['dotted first',{'json.same':'one',json:{same:'two'},'json.unwritten':'three'}],
    ['nested first',{json:{same:'two'},'json.same':'one','json.unwritten':'three'}],
  ]){
    const preview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{entries}});
    const write=await call(`${P}/import/he`,{token:at,method:'POST',body:{entries}});
    check(`JSON flattened collision (${order}) rejects preview and import without changing state`,
      [preview,write].every(r=>r.status===400&&r.json?.code==='JSON_IMPORT_KEY_COLLISION')&&await jsonCollisionState()===jsonBeforeCollision);
  }

  const makeDepthEntries=(depth)=>{
    let entries={leaf:'value'};
    for(let i=0;i<depth;i++)entries={layer:entries};
    return entries;
  };
  const depthPreview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{entries:makeDepthEntries(101)}});
  const depthWrite=await call(`${P}/import/he`,{token:at,method:'POST',body:{entries:makeDepthEntries(101)}});
  const depthBoundary=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{entries:makeDepthEntries(100)}});
  check('JSON nesting rejects depth 101 before writes while accepting depth 100',
    [depthPreview,depthWrite].every(r=>r.status===400&&r.json?.code==='JSON_IMPORT_DEPTH_EXCEEDED')&&
    depthBoundary.status===201&&depthBoundary.json?.keysCreated===1&&await jsonCollisionState()===jsonBeforeCollision);

  const iosUnicodeCollision = await call(`${P}/import/he`, {token:at,method:'POST',body:{strings:String.raw`"ios.unicode" = "one";
"ios\U002Eunicode" = "two";`}});
  check('iOS literal and escaped duplicate keys reject without writes', iosUnicodeCollision.status === 400 &&
    String(iosUnicodeCollision.json?.message).includes('Duplicate iOS .strings key') &&
    (await call(`${P}/export/he?flat=true`, {token:at})).json?.['ios.unicode'] === 'Español 😀');
  const bareStrings = { strings:'ios.bare.title = "Translated title"; ios.bare.link = https://example.invalid/docs; ios.bare.short;' };
  const barePreview = await call(`${P}/import/he?dryRun=true`, {token:at,method:'POST',body:bareStrings});
  const bareBefore = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const bareImport = await call(`${P}/import/he`, {token:at,method:'POST',body:bareStrings});
  const bareAfter = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('iOS .strings previews and imports bare tokens, shorthand and URL text', barePreview.status===201 && barePreview.json?.keysCreated===3 &&
    bareBefore['ios.bare.title']===undefined && bareImport.status===201 && bareAfter['ios.bare.title']==='Translated title' &&
    bareAfter['ios.bare.link']==='https://example.invalid/docs' && bareAfter['ios.bare.short']==='ios.bare.short');
  const bareCollision = await call(`${P}/import/he`, {token:at,method:'POST',body:{strings:'new.unwritten=unused; ios.bare.title=first; "ios.bare.title"=second;'}});
  check('mixed quoted and bare duplicate iOS names are rejected before writes', bareCollision.status===400 &&
    /Duplicate iOS/.test(bareCollision.json?.message??'') && JSON.stringify((await call(`${P}/export/he?flat=true`,{token:at})).json)===JSON.stringify(bareAfter));
  const singleQuotedIos = {strings:String.raw`'ios.single.title' = 'It\'s a title'; ios.single.empty = ''; 'ios.single.short';`};
  const singleIosPreview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:singleQuotedIos});
  const beforeSingleIos=(await call(`${P}/export/he?flat=true`,{token:at})).json;
  const singleIosWrite=await call(`${P}/import/he`,{token:at,method:'POST',body:singleQuotedIos});
  const afterSingleIos=(await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('iOS single-quoted entry preview is read-only and import preserves escapes, empty text and shorthand',
    singleIosPreview.status===201 && singleIosPreview.json?.keysCreated===3 && !Object.hasOwn(beforeSingleIos,'ios.single.title') && singleIosWrite.status===201 &&
    afterSingleIos['ios.single.title']==="It's a title" && afterSingleIos['ios.single.empty']==='' && afterSingleIos['ios.single.short']==='ios.single.short');
  const singleIosDuplicate=await call(`${P}/import/he`,{token:at,method:'POST',body:{strings:`unwritten=valid; 'ios.single.title'=first; "ios.single.title"=second;`}});
  check('iOS duplicate names across quote styles reject without writes', singleIosDuplicate.status===400 &&
    /Duplicate iOS/.test(singleIosDuplicate.json?.message??'') && JSON.stringify((await call(`${P}/export/he?flat=true`,{token:at})).json)===JSON.stringify(afterSingleIos));
  // XML exports reject control characters that are valid in .strings.
  const iosEscapeProject=(await call('/projects',{token:at,method:'POST',body:{name:'iOS control escapes',slug:'ios-control-escapes',locales:['en','he']}})).json;
  const iosEscapePath=`/projects/${iosEscapeProject.id}`;
  const escapedIos={strings:String.raw`"ios\056appleEscapes" = "Bell\aPage\fNext\040line\012done";`};
  const escapedIosPreview=await call(`${iosEscapePath}/import/he?dryRun=true`,{token:at,method:'POST',body:escapedIos});
  const escapedIosBefore=(await call(`${iosEscapePath}/export/he?flat=true`,{token:at})).json;
  const escapedIosWrite=await call(`${iosEscapePath}/import/he`,{token:at,method:'POST',body:escapedIos});
  const escapedIosAfter=(await call(`${iosEscapePath}/export/he?flat=true`,{token:at})).json;
  const escapedIosFile=await (await fetch(`${API}${iosEscapePath}/export/he/ios`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('iOS named and ASCII octal escapes preview without writes, store decoded text and export safe escapes',
    escapedIosPreview.status===201 && escapedIosPreview.json.keysCreated===1 && !Object.hasOwn(escapedIosBefore,'ios.appleEscapes') &&
    escapedIosWrite.status===201 && escapedIosAfter['ios.appleEscapes']==='Bell\x07Page\fNext line\ndone' &&
    escapedIosFile.includes(String.raw`"ios.appleEscapes" = "Bell\aPage\fNext line\ndone";`));
  const unsupportedOctal=await call(`${iosEscapePath}/import/he`,{token:at,method:'POST',body:{strings:String.raw`not.written = before; ios.appleEscapes="\200";`}});
  check('iOS non-ASCII octal bytes fail before any write', unsupportedOctal.status===400 &&
    JSON.stringify((await call(`${iosEscapePath}/export/he?flat=true`,{token:at})).json)===JSON.stringify(escapedIosAfter));
  const compactStrings = {strings:'"ios.compact.first" = "section;one"; /* translator note */ "ios.compact.second" = "section two";'};
  const compactPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:compactStrings});
  const compactBefore = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const compactWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:compactStrings});
  const compactAfter = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('iOS compact strings preview and import every complete semicolon-terminated entry', compactPreview.status === 201 &&
    compactPreview.json?.keysCreated === 2 && compactBefore['ios.compact.first'] === undefined && compactWrite.status === 201 &&
    compactAfter['ios.compact.first'] === 'section;one' && compactAfter['ios.compact.second'] === 'section two');
  const badCompact = await call(`${P}/import/he`, {token:at, method:'POST', body:{strings:'"ios.compact.first" = "changed"; "bad tail" = "unterminated entry"'}});
  check('iOS malformed compact tail rejects the whole file without accepting a valid prefix', badCompact.status === 400 &&
    (await call(`${P}/export/he?flat=true`, {token:at})).json?.['ios.compact.first'] === 'section;one');
  const splitStrings = {strings:'"ios.split" /* translator\n notes */\r\n=\n"words stay together"\n;'};
  const splitPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:splitStrings});
  const splitBefore = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const splitWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:splitStrings});
  const splitAfter = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('iOS line breaks between entry tokens preview without writing and import the exact value', splitPreview.status === 201 &&
    splitPreview.json?.keysCreated === 1 && splitBefore['ios.split'] === undefined && splitWrite.status === 201 && splitAfter['ios.split'] === 'words stay together');
  const splitQuoted = await call(`${P}/import/he`, {token:at, method:'POST', body:{strings:'"ios.split" = "line one\nline two";'}});
  check('iOS literal line break inside a quoted token stays out of the supported subset', splitQuoted.status === 400 &&
    (await call(`${P}/export/he?flat=true`, {token:at})).json?.['ios.split'] === 'words stay together');
  const iosShortcut = {strings:String.raw`"ios\U002Eshortcut"; "ios.shortempty" = "";`};
  const shortcutPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:iosShortcut});
  const shortcutBefore = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const shortcutWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:iosShortcut});
  const shortcutAfter = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('iOS shortcut previews without writing and stores the decoded key as the value', shortcutPreview.status === 201 &&
    shortcutPreview.json?.keysCreated === 2 && !Object.hasOwn(shortcutBefore,'ios.shortcut') && shortcutWrite.status === 201 &&
    shortcutAfter['ios.shortcut'] === 'ios.shortcut' && shortcutAfter['ios.shortempty'] === '');
  const shortcutDuplicate = await call(`${P}/import/he`, {token:at, method:'POST', body:{strings:'"ios.shortcut"; "ios.shortcut" = "changed";'}});
  check('iOS shorthand and explicit duplicate keys do not overwrite the original', shortcutDuplicate.status === 400 &&
    String(shortcutDuplicate.json?.message).includes('Duplicate iOS .strings key') &&
    (await call(`${P}/export/he?flat=true`, {token:at})).json?.['ios.shortcut'] === 'ios.shortcut');
  const badLine = await call(`${P}/import/he`, { token: at, method: 'POST', body: { strings: 'not an entry\n' } });
  check('malformed strings line rejected (400)', badLine.status === 400, String(badLine.status));
  const crossXml = await fetch(`${API}${P}/export/he/android`, { headers: { Authorization: `Bearer ${bt}` } });
  check('cross-team android export denied (404)', crossXml.status === 404, String(crossXml.status));

  // PO (gettext) round-trip + rejection
  const poIn = [
    '# fixture comment',
    'msgid "po.title"',
    'msgstr "My \\"App\\""',
    '',
    'msgid "po.multi"',
    'msgstr "line1\\nline2"',
    '',
    '#~ msgid "po.obsolete"',
    '#~ msgstr "old"',
    '',
  ].join('\n');
  const impPo = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: poIn } });
  check('PO import accepted (obsolete skipped)', impPo.status === 201 && impPo.json.translationsUpserted === 2, JSON.stringify(impPo.json));
  const compactPo = {po:['msgid "po.compact.first"','msgstr "First"','#~ msgid "po.compact.old"','#~ msgstr "Obsolete"',
    'msgid "po.compact.second"','msgstr "Second"'].join('\n')};
  const handoffCompactPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:compactPo});
  const handoffCompactBefore = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const handoffCompactWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:compactPo});
  const handoffCompactSaved = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('PO imports adjacent live entries around obsolete entries without requiring blank lines',
    [handoffCompactPreview,handoffCompactWrite].every(r=>r.status===201&&r.json?.translationsUpserted===2)&&
    !Object.hasOwn(handoffCompactBefore,'po.compact.first')&&handoffCompactSaved['po.compact.first']==='First'&&
    handoffCompactSaved['po.compact.second']==='Second'&&!Object.hasOwn(handoffCompactSaved,'po.compact.old'));
  const handoffIncompletePo = {po:'msgid "po.compact.second"\nmsgid "po.compact.first"\nmsgstr "Do not overwrite"'};
  const handoffIncompletePoResult = await call(`${P}/import/he`,{token:at,method:'POST',body:handoffIncompletePo});
  const handoffAfterIncompletePo = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('PO incomplete entries reject the file rather than discarding a key or writing a neighbor',
    handoffIncompletePoResult.status===400 && JSON.stringify(handoffCompactSaved)===JSON.stringify(handoffAfterIncompletePo));
  const poDuplicateBefore = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const poDuplicateRuns = (await call(`${P}/imports`,{token:at})).json;
  for (const format of ['po','pot']) {
    const duplicateIdFile={ [format]:'msgid "po.title"\nmsgstr "Do not overwrite"\n' +
      'msgid "po."\n"title"\nmsgstr ""' };
    const preview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:duplicateIdFile});
    const write=await call(`${P}/import/he`,{token:at,method:'POST',body:duplicateIdFile});
    check(`${format.toUpperCase()} duplicate message IDs reject preview and import without a winner or import run`,
      [preview,write].every(r=>r.status===400&&r.json?.code==='GETTEXT_CATALOG_REJECTED'&&String(r.json?.message).includes('duplicate message IDs')) &&
      JSON.stringify((await call(`${P}/export/he?flat=true`,{token:at})).json)===JSON.stringify(poDuplicateBefore) &&
      JSON.stringify((await call(`${P}/imports`,{token:at})).json)===JSON.stringify(poDuplicateRuns));
  }
  const malformedPoQuoted = {po:'msgid "po.title"\nmsgstr "Do not replace"\n' + String.raw`msgid "po.quote-malformed"
msgstr "Escaped terminator\"`};
  const malformedQuoteBaseline = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const malformedQuotePreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:malformedPoQuoted});
  const malformedQuoteWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:malformedPoQuoted});
  const malformedQuoteAfter = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('PO rejects an escaped closing quote without overwriting another entry',
    [malformedQuotePreview,malformedQuoteWrite].every(r=>r.status===400&&r.json?.code==='GETTEXT_CATALOG_REJECTED') &&
    JSON.stringify(malformedQuoteAfter)===JSON.stringify(malformedQuoteBaseline));
  const compactQuotePo = {po:String.raw`msgid "po.quote" ".compact"
msgstr "Part one " "and \"two\""`};
  const compactQuoteWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:compactQuotePo});
  const compactQuoteValues = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('PO joins quoted fragments on one line without inserting quote delimiters',compactQuoteWrite.status===201 &&
    compactQuoteValues['po.quote.compact']==='Part one and "two"');
  const poControlProject = (await call('/projects',{token:at,method:'POST',body:{name:'PO control characters',slug:'po-control-characters',locales:['en']}})).json;
  const poControlScope = `/projects/${poControlProject.id}`;
  const poControlText = String.raw`msgid "po.controls"
msgstr "A\aB\bC\fD\vE"`;
  const poControlWrite = await call(`${poControlScope}/import/en`,{token:at,method:'POST',body:{po:poControlText}});
  const poControlsSaved = (await call(`${poControlScope}/export/en?flat=true`,{token:at})).json;
  check('PO import decodes standard gettext control escapes without changing literal backslash handling',
    poControlWrite.status===201 && poControlsSaved['po.controls']==='A\u0007B\bC\fD\vE');
  const poControlsExport = await (await fetch(`${API}${poControlScope}/export/en/po`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('PO export uses standard escape spellings for saved control characters',poControlsExport.includes(poControlText));
  const charsetPoBaseline = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const charsetPoRuns = (await call(`${P}/imports`,{token:at})).json;
  for (const format of ['po','pot']) {
    const body={ [format]:String.raw`msgid ""
msgstr ""
"Content-Type: text/plain; charset=ISO-8859-1\n"

msgid "po.title"
msgstr "Do not replace"` };
    const preview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body});
    const write=await call(`${P}/import/he`,{token:at,method:'POST',body});
    check(`${format.toUpperCase()} unsupported charset asks for UTF-8 without changing translations or history`,
      [preview,write].every(r=>r.status===400&&r.json?.code==='GETTEXT_CHARSET_REJECTED'&&String(r.json?.message).includes('UTF-8')) &&
      JSON.stringify((await call(`${P}/export/he?flat=true`,{token:at})).json)===JSON.stringify(charsetPoBaseline) &&
      JSON.stringify((await call(`${P}/imports`,{token:at})).json)===JSON.stringify(charsetPoRuns));
  }
  const poRes = await fetch(`${API}${P}/export/he/po`, { headers: { Authorization: `Bearer ${at}` } });
  const poOut = await poRes.text();
  check('PO export content-type', (poRes.headers.get('content-type') || '').includes('text/plain'));
  check('PO export has escaped entries', poOut.includes('msgid "po.title"\nmsgstr "My \\"App\\""') && poOut.includes('msgstr "line1\\nline2"'), poOut.split('\n').find((l) => l.includes('po.title')) ?? '');
  check('PO export declares UTF-8 for a singular-only catalog without adding a plural rule',
    poControlsExport.includes(String.raw`"Content-Type: text/plain; charset=UTF-8\n"`) && !poControlsExport.includes('Plural-Forms:'));
  const poRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: poOut } });
  check('PO export-import roundtrip stable', poRound.status === 201 && poRound.json.unchangedSkipped >= 2, JSON.stringify(poRound.json));
  const poPlural = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: 'msgid "apple"\nmsgid_plural "apples"\nmsgstr[0] "%d"\nmsgstr[1] "%d"\n' } });
  check('PO plural entry without a Plural-Forms header rejected (400)', poPlural.status === 400 && poPlural.json?.code === 'PO_PLURAL_REJECTED', String(poPlural.status));
  // PO msgid_plural subset (slices 7-8): slots map to CLDR categories
  // through the reviewed Plural-Forms header allowlist; the file's
  // expression is never evaluated.
  const heHeader = 'msgid ""\nmsgstr ""\n"Plural-Forms: nplurals=3; plural=(n==1) ? 0 : (n==2) ? 1 : 2;\\n"\n\n';
  const poPluralIn = heHeader + 'msgid "po.apples"\nmsgid_plural "po.apples"\nmsgstr[0] "tapuz echad"\nmsgstr[1] "shnei tapuzim"\nmsgstr[2] "tapuzim"\n';
  const poPlImp = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: poPluralIn } });
  check('PO plural import accepted', poPlImp.status === 201, `${poPlImp.status} ${JSON.stringify(poPlImp.json)}`);
  const poPlKeys = (await call(`${P}/keys`, { token: at })).json;
  const poPlKey = poPlKeys.find((k) => k.name === 'po.apples');
  check('PO plural import upgrades isPlural and maps slots to categories', poPlKey?.isPlural === true && JSON.stringify(poPlKey?.translations.find((t) => t.localeCode === 'he')?.pluralForms) === JSON.stringify({ one: 'tapuz echad', two: 'shnei tapuzim', other: 'tapuzim' }), JSON.stringify(poPlKey?.translations.find((t) => t.localeCode === 'he')?.pluralForms));
  check('PO plural import sets plain value to the other form', poPlKey?.translations.find((t) => t.localeCode === 'he')?.value === 'tapuzim');
  const poPlOut = await (await fetch(`${API}${P}/export/he/po`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('PO export emits msgid_plural entries and a Plural-Forms header', poPlOut.includes('Plural-Forms: nplurals=3; plural=(n==1) ? 0 : (n==2) ? 1 : 2;') && poPlOut.includes('msgid "po.apples"\nmsgid_plural "po.apples"\nmsgstr[0] "tapuz echad"\nmsgstr[1] "shnei tapuzim"\nmsgstr[2] "tapuzim"'), poPlOut.split('\n').find((l) => l.includes('po.apples')) ?? '');
  const poPlRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: poPlOut } });
  check('PO plural export -> import roundtrips (own output re-imports)', poPlRound.status === 201 && poPlRound.json.keysCreated === 0 && poPlRound.json.failed === 0, JSON.stringify(poPlRound.json));
  // A standard header from another locale family is fine: its reviewed
  // mapping is locale-independent, so {one, other} forms land in he.
  const poCrossLocale = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: 'msgid ""\nmsgstr ""\n"Plural-Forms: nplurals=2; plural=(n != 1);\\n"\n\nmsgid "po.cross"\nmsgid_plural "po.crosses"\nmsgstr[0] "a"\nmsgstr[1] "b"\n' } });
  check('PO standard header from another locale family accepted (201)', poCrossLocale.status === 201, String(poCrossLocale.status));
  const poCrossKey = (await call(`${P}/keys`, { token: at })).json.find((k) => k.name === 'po.cross');
  check('cross-locale-header forms map one/other', JSON.stringify(poCrossKey?.translations.find((t) => t.localeCode === 'he')?.pluralForms) === JSON.stringify({ one: 'a', other: 'b' }), JSON.stringify(poCrossKey?.translations.find((t) => t.localeCode === 'he')?.pluralForms));
  // Headers outside the reviewed allowlist are rejected fail-closed: the
  // standard Russian rule (slots one/few/many, no 'other') and an
  // unparseable expression both 400.
  const poRuHeader = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: 'msgid ""\nmsgstr ""\n"Plural-Forms: nplurals=3; plural=(n%10==1 && n%100!=11) ? 0 : (n%10>=2 && n%10<=4 && (n%100<10 || n%100>=20)) ? 1 : 2;\\n"\n\nmsgid "po.ru"\nmsgid_plural "po.rus"\nmsgstr[0] "a"\nmsgstr[1] "b"\nmsgstr[2] "c"\n' } });
  check('PO no-other header (Russian rule) rejected (400)', poRuHeader.status === 400 && poRuHeader.json?.code === 'PO_PLURAL_REJECTED' && String(poRuHeader.json?.message ?? '').includes('unsupported Plural-Forms'), `${poRuHeader.status} ${JSON.stringify(poRuHeader.json)}`);
  const poBadExpr = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: 'msgid ""\nmsgstr ""\n"Plural-Forms: nplurals=2; plural=nonsense();\\n"\n\nmsgid "po.bad"\nmsgid_plural "po.bads"\nmsgstr[0] "a"\nmsgstr[1] "b"\n' } });
  check('PO header expression outside the allowlist rejected (400)', poBadExpr.status === 400 && poBadExpr.json?.code === 'PO_PLURAL_REJECTED', String(poBadExpr.status));
  const poSlotMismatch = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: heHeader + 'msgid "po.slots"\nmsgid_plural "po.slots"\nmsgstr[0] "a"\nmsgstr[1] "b"\n' } });
  check('PO slot count below declared nplurals rejected (400)', poSlotMismatch.status === 400 && poSlotMismatch.json?.code === 'PO_PLURAL_REJECTED', String(poSlotMismatch.status));
  const poBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const poMixed = await call(`${P}/import/he`, { token: at, method: 'POST', body: { po: 'msgid "po.mixed"\nmsgstr "should not land"\n\nmsgctxt "button"\nmsgid "po.ctx"\nmsgstr "Save"\n' } });
  const poAfter = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('PO mixed valid+context import rejected (400) and leaves keys unchanged', poMixed.status === 400 && JSON.stringify(poBefore) === JSON.stringify(poAfter) && poAfter['po.mixed'] === undefined, String(poMixed.status));

  // PO respects the shared boundaries - branch scoping, locale write
  // grants, task key locks - enforced inside importJson/exportJson and
  // exercised here through the PO path itself.
  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'po-branch' } });
  const impBr = await call(`${P}/import/en?branch=po-branch`, { token: at, method: 'POST', body: { po: 'msgid "po.branchonly"\nmsgstr "branch value"\n' } });
  check('PO import scopes to the named branch', impBr.status === 201, JSON.stringify(impBr.json));
  const mainAfterBr = await (await fetch(`${API}${P}/export/en?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const brAfterBr = await (await fetch(`${API}${P}/export/en?flat=true&branch=po-branch`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('PO branch import invisible on main, present on the branch', mainAfterBr['po.branchonly'] === undefined && brAfterBr['po.branchonly'] === 'branch value');
  const brPoOut = await (await fetch(`${API}${P}/export/en/po?branch=po-branch`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('PO export reads the named branch', brPoOut.includes('msgid "po.branchonly"'));

  const c = (await call('/auth/signup', { method: 'POST', body: { email: 'c@fmt.io', password: 'password-c', displayName: 'He Only' } })).json;
  const ct = c.accessToken;
  await call(`${P}/members`, { token: at, method: 'POST', body: { email: 'c@fmt.io', role: 'MEMBER', allowedLocales: ['he'] } });
  const cEn = await call(`${P}/import/en`, { token: ct, method: 'POST', body: { po: 'msgid "po.denied"\nmsgstr "x"\n' } });
  check('PO import outside the member locale grant denied (403)', cEn.status === 403, String(cEn.status));
  const cHe = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { po: 'msgid "po.memberok"\nmsgstr "allowed"\n' } });
  check('PO import inside the member locale grant accepted', cHe.status === 201, String(cHe.status));
  const cExport = await fetch(`${API}${P}/export/en/po`, { headers: { Authorization: `Bearer ${ct}` } });
  check('PO export not narrowed by locale write grants', cExport.status === 200, String(cExport.status));

  // Lock po.title through a task; a PO import by a non-admin non-assignee
  // skips the locked key (reported in the run) while an unlocked key lands.
  const keysForLock = (await call(`${P}/keys`, { token: at })).json;
  const lockKey = keysForLock.find((k) => k.name === 'po.title');
  await call(`${P}/tasks`, { token: at, method: 'POST', body: { title: 'Lock po.title', lockKeys: true, keyIds: [lockKey.id] } });
  const lockImp = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { po: 'msgid "po.title"\nmsgstr "changed under lock"\n\nmsgid "po.unlocked"\nmsgstr "lands"\n' } });
  check('PO import skips the locked key and reports it', lockImp.status === 201 && lockImp.json.failed === 1 && lockImp.json.translationsUpserted === 1, JSON.stringify(lockImp.json));
  const heAfterLock = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('locked key keeps its value, unlocked key imported', heAfterLock['po.title'] === 'My "App"' && heAfterLock['po.unlocked'] === 'lands', JSON.stringify({ title: heAfterLock['po.title'], unlocked: heAfterLock['po.unlocked'] }));

  // XLIFF 1.2 round-trip, rejection and the shared boundaries.
  const xliffIn = [
    '<?xml version="1.0" encoding="utf-8"?>',
    '<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">',
    '  <file source-language="en" target-language="he" datatype="plaintext" original="open-locale">',
    '    <body>',
    '      <trans-unit id="xliff.title">',
    '        <source>My "App"</source>',
    '        <target>My &quot;App&quot; ✓</target>',
    '      </trans-unit>',
    '      <trans-unit id="xliff.chars">',
    '        <source>chars</source>',
    '        <target>A &amp; B &lt;C&gt;</target>',
    '      </trans-unit>',
    '      <trans-unit id="xliff.multi">',
    '        <source>line1 line2</source>',
    '        <target>line1',
    'line2</target>',
    '      </trans-unit>',
    '      <trans-unit id="xliff.untranslated">',
    '        <source>only source</source>',
    '      </trans-unit>',
    '    </body>',
    '  </file>',
    '</xliff>',
  ].join('\n');
  const impXl = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: xliffIn } });
  check('XLIFF import accepted (untranslated unit skipped, not wiped)', impXl.status === 201 && impXl.json.translationsUpserted === 3 && impXl.json.untranslatedSkipped === 1, JSON.stringify(impXl.json));
  const sourceSeed = await call(`${P}/import/en`, { token: at, method: 'POST', body: { entries: {
    'xliff.title': 'Base & <source>', 'xliff.chars': '', 'xliff.source-only': 'Base without target',
  } } });
  const xlRes = await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } });
  const xlOut = await xlRes.text();
  check('XLIFF export content-type', (xlRes.headers.get('content-type') || '').includes('x-xliff+xml'), xlRes.headers.get('content-type') ?? '');
  check('XLIFF export has languages and correct escaping', xlOut.includes('source-language="en"') && xlOut.includes('target-language="he"') && xlOut.includes('<target>My "App" ✓</target>') && xlOut.includes('<target>A &amp; B &lt;C&gt;</target>') && xlOut.includes('<target>line1\nline2</target>'), xlOut.split('\n').find((l) => l.includes('xliff.chars')) ?? '');
  const unitText = (xml, key) => xml.split(`<trans-unit id="${key}">`)[1]?.split('</trans-unit>')[0] ?? '';
  check('XLIFF pairs saved base text with its target and leaves missing base text empty', sourceSeed.status === 201 &&
    unitText(xlOut, 'xliff.title').includes('<source>Base &amp; &lt;source&gt;</source>') &&
    unitText(xlOut, 'xliff.title').includes('<target>My "App" ✓</target>') &&
    unitText(xlOut, 'xliff.chars').includes('<source></source>') && unitText(xlOut, 'xliff.multi').includes('<source></source>') &&
    !xlOut.includes('id="xliff.source-only"'));
  const forbiddenXliff = await fetch(`${API}${P}/export/he/xliff`, { headers:{Authorization:`Bearer ${bt}`} });
  check('XLIFF paired sources stay behind project membership', forbiddenXliff.status === 404 && !(await forbiddenXliff.text()).includes('Base &amp;'));
  const xlRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: xlOut } });
  check('XLIFF export-import roundtrip stable', xlRound.status === 201 && xlRound.json.unchangedSkipped >= 3, JSON.stringify(xlRound.json));
  const emptySourceDocument = '<xliff version="1.2" xmlns="urn:oasis:names:tc:xliff:document:1.2">' +
    '<file source-language="en" target-language="he" datatype="plaintext" original="fixture"><body>' +
    '<trans-unit id="xliff.empty-source"><source/><target>Translation</target></trans-unit>' +
    '<trans-unit id="xliff.title"><source/></trans-unit></body></file></xliff>';
  const emptySourceExport = async () => (await call(`${P}/export/he?flat=true`, { token: at })).json;
  const beforeEmptySource = await emptySourceExport();
  const emptySourcePreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { xliff: emptySourceDocument } });
  check('XLIFF preview accepts an explicit empty source and does not write', emptySourcePreview.status === 201 &&
    emptySourcePreview.json?.dryRun === true && emptySourcePreview.json?.translationsUpserted === 1 && emptySourcePreview.json?.untranslatedSkipped === 1 &&
    JSON.stringify(await emptySourceExport()) === JSON.stringify(beforeEmptySource));
  const emptySourceWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: emptySourceDocument } });
  const afterEmptySource = await emptySourceExport();
  check('XLIFF import saves the target with a self-closing source but does not overwrite a unit without a target',
    emptySourceWrite.status === 201 && emptySourceWrite.json?.untranslatedSkipped === 1 &&
    afterEmptySource['xliff.empty-source'] === 'Translation' && afterEmptySource['xliff.title'] === beforeEmptySource['xliff.title']);
  const inlineDoc = (source, target) => '<xliff version="1.2"><file><body>' +
    `<trans-unit id="xliff.inline"><source>${source}</source><target>${target}</target></trans-unit></body></file></xliff>`;
  const inlineTarget = 'Open <x id="1"/> now &amp; <ph id="2" ctype="image"/>';
  const beforeInline = await emptySourceExport();
  const inlinePreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { xliff: inlineDoc('Open <x id="1"/> now', inlineTarget) } });
  check('XLIFF previews empty inline placeholders as translation text without writing', inlinePreview.status === 201 &&
    inlinePreview.json?.dryRun === true && inlinePreview.json?.translationsUpserted === 1 && JSON.stringify(await emptySourceExport()) === JSON.stringify(beforeInline),
    JSON.stringify(inlinePreview.json));
  const inlineRefused = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', '<x id="1">wrapped</x>') } });
  check('XLIFF refuses an inline element with content it cannot keep and writes nothing', inlineRefused.status === 400 &&
    inlineRefused.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(beforeInline));
  const inlineWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('Open <x id="1"/> now', inlineTarget) } });
  const inlineExport = await (await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF stores placeholder text and re-emits it as markup with the rest escaped', inlineWrite.status === 201 &&
    unitText(inlineExport, 'xliff.inline').includes('<source></source>') &&
    unitText(inlineExport, 'xliff.inline').includes('<target>Open <x id="1"/> now &amp; <ph id="2" ctype="image"/></target>'),
    JSON.stringify(unitText(inlineExport, 'xliff.inline')));
  const xliff20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f1">' +
    '<unit id="xliff.v2"><segment><source>Source</source><target>Translated 2.0</target></segment></unit>' +
    '<unit id="xliff.v2.empty"><segment><source>Source</source></segment></unit></file></xliff>';
  const before20 = await emptySourceExport();
  const preview20 = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { xliff: xliff20 } });
  check('XLIFF 2.0 preview proposes one translation and skips the unit without a target', preview20.status === 201 &&
    preview20.json?.translationsUpserted === 1 && preview20.json?.untranslatedSkipped === 1 &&
    JSON.stringify(await emptySourceExport()) === JSON.stringify(before20), JSON.stringify(preview20.json));
  const badVersion = await fetch(`${API}${P}/export/he/xliff?version=2.1`, { headers: { Authorization: `Bearer ${at}` } });
  check('XLIFF export refuses a version other than 2.0', badVersion.status === 400, String(badVersion.status));
  const refused21 = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: xliff20.replace('version="2.0"', 'version="2.1"') } });
  check('XLIFF 2.1 is still refused and writes nothing', refused21.status === 400 &&
    JSON.stringify(await emptySourceExport()) === JSON.stringify(before20), String(refused21.status));
  const write20 = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: xliff20 } });
  const after20 = await emptySourceExport();
  check('XLIFF 2.0 import saves the translated segment and leaves the targetless unit alone', write20.status === 201 &&
    after20['xliff.v2'] === 'Translated 2.0' && after20['xliff.v2.empty'] === undefined);
  const export20 = await (await fetch(`${API}${P}/export/he/xliff?version=2.0`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF 2.0 export declares its version, languages and one segment per unit', export20.includes('xmlns="urn:oasis:names:tc:xliff:document:2.0"') &&
    export20.includes('version="2.0"') && export20.includes('srcLang="en"') && export20.includes('trgLang="he"') &&
    export20.includes('<unit id="xliff.v2">') && export20.includes('<segment>'), export20.split('\n').slice(0, 4).join('|'));
  const round20 = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: export20 } });
  check('XLIFF 2.0 export re-imports with no changed translation', round20.status === 201 &&
    round20.json?.translationsUpserted === 0 && round20.json?.unchangedSkipped >= 2, JSON.stringify(round20.json));
  const doc20 = (target) => '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' +
    `<unit id="xliff.code20"><segment><source>Tap</source><target>${target}</target></segment></unit></file></xliff>`;
  const coded20 = 'Tap <ph id="1"/> <pc id="2">bold</pc> <sc id="3"/>here<ec startRef="3"/>';
  const code20 = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: doc20(coded20) } });
  const code20Flat = await emptySourceExport();
  check('XLIFF 2.0 keeps inline codes as translation text', code20.status === 201 && code20Flat['xliff.code20'] === coded20, JSON.stringify(code20Flat['xliff.code20']));
  const code20Out = await (await fetch(`${API}${P}/export/he/xliff?version=2.0`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF 2.0 export writes the codes back as markup', code20Out.includes(`<target>${coded20}</target>`), '');
  const code20Round = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: code20Out } });
  check('XLIFF 2.0 code export re-imports unchanged', code20Round.status === 201 && code20Round.json?.translationsUpserted === 0, JSON.stringify(code20Round.json));
  const codedPoint = 'Ctrl+C=<cp hex="0003"/> and <pc id="4">x<cp hex="0001"/></pc>';
  const point20 = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: doc20(codedPoint) } });
  const point20Flat = await emptySourceExport();
  check('XLIFF 2.0 keeps a code point for a character XML cannot carry', point20.status === 201 && point20Flat['xliff.code20'] === codedPoint, JSON.stringify(point20Flat['xliff.code20']));
  const point20Out = await (await fetch(`${API}${P}/export/he/xliff?version=2.0`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF 2.0 exports the code point as written', point20Out.includes(`<target>${codedPoint}</target>`), '');
  const point20Round = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: point20Out } });
  check('XLIFF 2.0 code point export re-imports unchanged', point20Round.status === 201 && point20Round.json?.translationsUpserted === 0, JSON.stringify(point20Round.json));
  const pointState = await emptySourceExport();
  const pointBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: doc20('Tap <cp hex="0041"/> here') } });
  check('XLIFF 2.0 refuses a code point for a character XML can carry and writes nothing', pointBad.status === 400 &&
    pointBad.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(pointState), JSON.stringify(pointBad.json));
  const marked = 'Tap <sm id="m1" type="term"/>term<em startRef="m1"/> here';
  const mark20 = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: doc20(marked) } });
  const mark20Flat = await emptySourceExport();
  check('XLIFF 2.0 keeps annotation markers as translation text', mark20.status === 201 && mark20Flat['xliff.code20'] === marked, JSON.stringify(mark20Flat['xliff.code20']));
  const mark20Out = await (await fetch(`${API}${P}/export/he/xliff?version=2.0`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF 2.0 exports annotation markers as written', mark20Out.includes(`<target>${marked}</target>`), '');
  const mark20Round = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: mark20Out } });
  check('XLIFF 2.0 annotation marker export re-imports unchanged', mark20Round.status === 201 && mark20Round.json?.translationsUpserted === 0, JSON.stringify(mark20Round.json));
  const markState = await emptySourceExport();
  const markBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: doc20('Tap <sm id="m1"/>a<em startRef="m2"/> here') } });
  check('XLIFF 2.0 refuses an end marker without its start and writes nothing', markBad.status === 400 &&
    markBad.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(markState), JSON.stringify(markBad.json));
  const spanning = 'Tap <mrk id="m1" type="term">term</mrk> here';
  const span20 = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: doc20(spanning) } });
  const span20Flat = await emptySourceExport();
  check('XLIFF 2.0 keeps a spanning annotation as translation text', span20.status === 201 && span20Flat['xliff.code20'] === spanning, JSON.stringify(span20Flat['xliff.code20']));
  const span20Out = await (await fetch(`${API}${P}/export/he/xliff?version=2.0`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF 2.0 exports the spanning annotation as written', span20Out.includes(`<target>${spanning}</target>`), '');
  const span20Round = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: span20Out } });
  check('XLIFF 2.0 spanning annotation export re-imports unchanged', span20Round.status === 201 && span20Round.json?.translationsUpserted === 0, JSON.stringify(span20Round.json));
  const spanState = await emptySourceExport();
  const spanBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: doc20('Tap <pc id="1"><mrk id="m1">a</pc></mrk> here') } });
  check('XLIFF 2.0 refuses crossed annotation and code nesting and writes nothing', spanBad.status === 400 &&
    spanBad.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(spanState), JSON.stringify(spanBad.json));
  // The OASIS shape has an originalData block per unit, before its segment.
  // The branch keeps the extra keys out of the project's main scope.
  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'xliff-codes' } });
  const refDoc = (units) => '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' + units + '</file></xliff>';
  const refUnit = (name, target, data = '') => `<unit id="${name}">${data && `<originalData>${data}</originalData>`}<segment><source>Tap</source><target>${target}</target></segment></unit>`;
  const pairedRef = 'Tap <pc id="1" dataRefStart="d1" dataRefEnd="d2">bold</pc> here';
  const pairedData = '<data id="d1">&lt;b&gt;</data><data id="d2">&lt;/b&gt;</data>';
  const pairedStored = 'Tap <pc id="1" equiv="&lt;b&gt;" equivEnd="&lt;/b&gt;">bold</pc> here';
  const refName = 'xliff.code20.data';
  const phName = 'xliff.code20.placeholder';
  const phRef = '<ph id="1" dataRef="d1"/>';
  const refImport = await call(`${P}/import/he?branch=xliff-codes`, { token: at, method: 'POST', body: { xliff: refDoc(refUnit(refName, pairedRef, pairedData) + refUnit(phName, phRef, '<data id="d1">{0}</data>')) } });
  const refFlat = await (await fetch(`${API}${P}/export/he?flat=true&branch=xliff-codes`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLIFF 2.0 resolves start and end references independently', refImport.status === 201 && refFlat[refName] === pairedStored, JSON.stringify(refFlat[refName]));
  check('XLIFF 2.0 may reuse a data ID in another unit with a different value', refImport.status === 201 && refFlat[phName] === '<ph id="1" equiv="{0}"/>', JSON.stringify(refFlat[phName]));
  const refOut = await (await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF 2.0 exports each unit with its own originalData and standard reference attributes',
    /<unit id="xliff\.code20\.data">\s*<originalData>\s*<data id="d1">&lt;b&gt;<\/data>\s*<data id="d2">&lt;\/b&gt;<\/data>\s*<\/originalData>/.test(refOut) &&
    /<unit id="xliff\.code20\.placeholder">\s*<originalData>\s*<data id="d1">\{0\}<\/data>\s*<\/originalData>/.test(refOut) && refOut.includes(pairedRef),
    refOut.split('\n').filter((l) => l.includes('dataRef') || l.includes('originalData')).join(' | '));
  const refRound = await call(`${P}/import/he?branch=xliff-codes`, { token: at, method: 'POST', body: { xliff: refOut } });
  check('XLIFF 2.0 data reference round trip is stable', refRound.status === 201 && refRound.json?.translationsUpserted === 0, JSON.stringify(refRound.json));
  {
    const cdataKey = 'xliff.code20.cdata';
    const cdataPayload = '<data id="d1" xml:space="preserve">before> <![CDATA[ <b title="quote">&lt;literal&gt;</b> \t]]>after </data>';
    const cdataStored = '<ph id="1" equiv="before&gt;  &lt;b title=&quot;quote&quot;&gt;&amp;lt;literal&amp;gt;&lt;/b&gt; \tafter "/>';
    const cdataImport = await call(`${P}/import/he?branch=xliff-codes`, { token: at, method: 'POST', body: { xliff: refDoc(refUnit(cdataKey, phRef, cdataPayload)) } });
    const cdataFlat = await (await fetch(`${API}${P}/export/he?flat=true&branch=xliff-codes`, { headers: { Authorization: `Bearer ${at}` } })).json();
    check('XLIFF 2.0 originalData saves CDATA as literal text without trimming whitespace', cdataImport.status === 201 && cdataFlat[cdataKey] === cdataStored, JSON.stringify(cdataFlat[cdataKey]));
    const cdataExport = await (await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`, { headers: { Authorization: `Bearer ${at}` } })).text();
    const cdataRound = await call(`${P}/import/he?branch=xliff-codes`, { token: at, method: 'POST', body: { xliff: cdataExport } });
    check('XLIFF 2.0 rewrites CDATA as safe text and reimport leaves saved values unchanged',
      cdataExport.includes('before&gt;  &lt;b title=&quot;quote&quot;&gt;&amp;lt;literal&amp;gt;&lt;/b&gt; \tafter ') &&
      cdataRound.status === 201 && cdataRound.json?.translationsUpserted === 0, JSON.stringify(cdataRound.json));
    const invalidDataSpace = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: refDoc(refUnit(cdataKey, phRef, cdataPayload.replace('preserve','default'))) } });
    check('XLIFF 2.0 rejects a data whitespace mode other than preserve before writing', invalidDataSpace.status === 400 &&
      invalidDataSpace.json?.code === 'XLIFF_CATALOG_REJECTED' && !(cdataKey in await emptySourceExport()), JSON.stringify(invalidDataSpace.json));
  }
  {
    const key = 'xliff.code20.data.auto';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const payload = '<data id="d1" dir="auto" xml:space="preserve">  {token}  </data>';
    const xliff = refDoc(refUnit(key, phRef, payload));
    const write = await call(scope,{token:at,method:'POST',body:{xliff}});
    const snapshot = await read();
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 originalData accepts explicit automatic direction without losing the code payload',
      write.status===201&&snapshot.json?.[key]==='<ph id="1" equiv="  {token}  "/>'&&out.ok&&
      text.includes('<data id="d1">  {token}  </data>')&&!text.includes(' dir='),JSON.stringify(write.json));
    const bad = xliff.replace('dir="auto"','dir="rtl"').replace('{token}','{doNotSave}');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 originalData rejects forced direction without updating stored payloads',invalid.status===400&&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  {
    const key = 'xliff.code20.xml-spelling';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const stored = '<pc id="wrap">Words</pc> <sc id="span.1"/>text<ec startRef="span.1"/> <ph id="p"/>';
    const written = "<pc id = 'wrap'>Words</pc\n> <sc id='span.&#49;' />text<ec startRef = 'span.1'/> <ph\n id = 'p'/>";
    const xliff = refDoc(refUnit(key, written));
    const write = await call(scope,{token:at,method:'POST',body:{xliff}});
    const snapshot = await read();
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    const round = await call(scope,{token:at,method:'POST',body:{xliff:text}});
    check('XLIFF 2.0 round-trips alternate inline XML spelling as canonical markup',write.status===201&&snapshot.json?.[key]===stored&&
      out.ok&&text.includes(`<target>${stored}</target>`)&&round.status===201&&round.json?.translationsUpserted===0,JSON.stringify(write.json));
    const bad = xliff.replace("id = 'p'/>", "id = 'p' id = 'duplicate'/>").replace('Words','Do not write');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 still rejects duplicate attributes in alternate inline spelling before writing',invalid.status===400&&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  {
    const key = 'xliff.code20.unique';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const good = '<ph id="one"/> and <pc id="two">text</pc>';
    const write = await call(scope,{token:at,method:'POST',body:{xliff:refDoc(refUnit(key, good))}});
    const snapshot = await read();
    const bad = good.replace('id="two"',"id='&#111;ne'");
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:refDoc(refUnit(key, bad))}});
    const after = await read();
    check('XLIFF 2.0 rejects equivalent inline IDs within one value before writing',write.status===201&&snapshot.status===200&&
      snapshot.json?.[key]===good&&invalid.status===400&&invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&
      after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  {
    const key = 'xliff.code20.id-scope';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const good = refDoc(refUnit(key, '<ph id="code"/>')).replace('<segment>', '<segment id="block">');
    const write = await call(scope,{token:at,method:'POST',body:{xliff:good}});
    const snapshot = await read();
    const bad = good.replace('id="block"','id="c&#111;de"');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects a segment ID matching an inline code ID before writing',write.status===201&&snapshot.status===200&&
      snapshot.json?.[key]==='<ph id="code"/>'&&invalid.status===400&&invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&
      after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  {
    const key = 'xliff.code20.inline.auto-dir';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const value = '<pc id="wrap" dir="auto">Words</pc> <sc id="span" dir="auto"/>text<ec startRef="span" dir="auto"/>';
    const stored = '<pc id="wrap">Words</pc> <sc id="span"/>text<ec startRef="span"/>';
    const xliff = refDoc(refUnit(key, value));
    const write = await call(scope,{token:at,method:'POST',body:{xliff}});
    const snapshot = await read();
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 accepts automatic direction on inline spans and keeps marker order',
      write.status===201&&snapshot.json?.[key]===stored&&out.ok&&text.includes(`<target>${stored}</target>`),JSON.stringify(write.json));
    const bad = xliff.replace('dir="auto"','dir="rtl"').replace('Words','Do not save');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects forced direction on inline spans before saving',invalid.status===400&&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  {
    const key = 'xliff.code20.editing-hints';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const value = '<pc id="wrap" canCopy="yes">Words</pc> <ph id="ph" canDelete="yes"/> <sc id="span" canReorder="yes"/>text<ec startRef="span"/>';
    const stored = '<pc id="wrap">Words</pc> <ph id="ph"/> <sc id="span"/>text<ec startRef="span"/>';
    const xliff = refDoc(refUnit(key, value));
    const write = await call(scope,{token:at,method:'POST',body:{xliff}});
    const snapshot = await read();
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 accepts explicit default inline editing hints without changing codes',
      write.status===201&&snapshot.json?.[key]===stored&&out.ok&&text.includes(`<target>${stored}</target>`),JSON.stringify(write.json));
    const bad = xliff.replace('canReorder="yes"','canReorder="firstNo"').replace('Words','Do not save');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects non-default editing hints rather than dropping their restrictions',invalid.status===400&&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  {
    const key = 'xliff.code20.split-defaults';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const value = '<sc id="a" isolated="no" canOverlap="yes"/>A<sc id="b" canOverlap="yes"/>B' +
      '<ec startRef="a" canOverlap="yes" isolated="no"/>C<ec startRef="b"/>';
    const stored = '<sc id="a"/>A<sc id="b"/>B<ec startRef="a"/>C<ec startRef="b"/>';
    const xliff = refDoc(refUnit(key, value));
    const write = await call(scope,{token:at,method:'POST',body:{xliff}});
    const snapshot = await read();
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 accepts standard split-code flag defaults and keeps overlap order',
      write.status===201&&snapshot.json?.[key]===stored&&out.ok&&text.includes(`<target>${stored}</target>`),JSON.stringify(write.json));
    const bad = xliff.replace('isolated="no"','isolated="yes"');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects an isolated split marker before saving',invalid.status===400&&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  const refMissing = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: refDoc(refUnit(refName, pairedRef, '<data id="d1">&lt;b&gt;</data>')) } });
  check('XLIFF 2.0 refuses a paired code whose end reference has no item', refMissing.status === 400 && refMissing.json?.code === 'XLIFF_CATALOG_REJECTED', JSON.stringify(refMissing.json));
  const otherUnitRef = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: refDoc(refUnit(refName, pairedRef, pairedData) + refUnit(phName, phRef)) } });
  check('XLIFF 2.0 refuses an entire import if a reference only exists in another unit', otherUnitRef.status === 400 && otherUnitRef.json?.code === 'XLIFF_CATALOG_REJECTED' && !(refName in await emptySourceExport()), JSON.stringify(otherUnitRef.json));
  const code20DataRef = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: doc20('Tap <ph id="1" dataRef="d1"/> here') } });
  check('XLIFF 2.0 refuses a code whose data reference is absent from its unit', code20DataRef.status === 400 && code20DataRef.json?.code === 'XLIFF_CATALOG_REJECTED', JSON.stringify(code20DataRef.json));
  {
    const spaceFixture = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he" xml:space="preserve">' +
      '<file id="f" xml:space="default"><unit id="xliff.code20.metadata.before"><segment><source>Tap</source><target>First</target></segment></unit>' +
      '<unit id="xliff.code20.metadata" xml:space="preserve"><segment><source xml:lang="en" xml:space="default">Source</source>' +
      '<target xml:lang="HE" xml:space="preserve"> \t kept\r\n &#13; </target></segment></unit></file></xliff>';
    const good = await call(`${P}/import/he?branch=xliff-codes`, { token: at, method: 'POST', body: { xliff: spaceFixture } });
    const scoped = await (await fetch(`${API}${P}/export/he?flat=true&branch=xliff-codes`, { headers:{Authorization:`Bearer ${at}`} })).json();
    check('XLIFF 2.0 stores exact whitespace with standard xml:space and matching xml:lang', good.status===201 &&
      scoped['xliff.code20.metadata']===' \t kept\n \r ', JSON.stringify(scoped['xliff.code20.metadata']));
    const wrongSpace = await call(`${P}/import/he`, {token:at,method:'POST',body:{xliff:spaceFixture.replace('xml:lang="HE" xml:space="preserve"','xml:lang="HE" xml:space="strip"')}});
    const wrongLang = await call(`${P}/import/he?dryRun=true`, {token:at,method:'POST',body:{xliff:spaceFixture.replace('xml:lang="HE"','xml:lang="fr"')}});
    check('unsupported XLIFF 2.0 xml:space rejects the whole catalog with the whitespace code', wrongSpace.status===400 &&
      wrongSpace.json?.code==='XLIFF_WHITESPACE_MODE_REJECTED' && !('xliff.code20.metadata.before' in await emptySourceExport()), JSON.stringify(wrongSpace.json));
    check('mismatched XLIFF 2.0 target xml:lang rejects even in preview', wrongLang.status===400 &&
      wrongLang.json?.code==='XLIFF_TARGET_LOCALE_MISMATCH', JSON.stringify(wrongLang.json));
  }
  {
    const namedSegments = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">' +
      '<file id="f"><group id="ממשק"><unit id="xliff.annotated20" name="Menu &amp; settings">' +
      '<segment id="מקטע.1" state="translated"><source>Save</source><target>  שמור  </target></segment></unit></group></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const before = await read();
    const write = await call(scope, {token:at,method:'POST',body:{xliff:namedSegments}});
    const after = await read();
    const exported = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`, {headers:{Authorization:`Bearer ${at}`}});
    const xml = await exported.text();
    check('XLIFF 2.0 unit name and segment ID are import annotations, not saved keys', write.status===201 &&
      before.status===200 && !Object.hasOwn(before.json,'xliff.annotated20') && after.status===200 &&
      after.json?.['xliff.annotated20']==='  שמור  ' && !Object.hasOwn(after.json,'Menu & settings') &&
      !Object.hasOwn(after.json,'מקטע.1') && exported.ok && xml.includes('<unit id="xliff.annotated20">') &&
      !xml.includes('Menu &amp; settings') && !xml.includes('מקטע.1'), JSON.stringify(write.json));
    const invalid = await call(scope, {token:at,method:'POST',body:{xliff:namedSegments.replace('מקטע.1','two words').replace('  שמור  ','Do not save')}});
    const afterInvalid = await read();
    check('invalid XLIFF 2.0 segment ID rejects before replacing a translation', invalid.status===400 &&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED' && afterInvalid.status===200 &&
      JSON.stringify(afterInvalid.json)===JSON.stringify(after.json), JSON.stringify(invalid.json));
  }
  {
    const scopedNotes20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' +
      '<notes><note id="n" category="UI">File annotation</note></notes><group id="g"><notes><note id="n" priority="10">Group annotation</note></notes>' +
      '<unit id="xliff.noted20"><notes><note id="n" appliesTo="target"><![CDATA[Unit annotation <target>]]></note></notes>' +
      '<segment><source>Save</source><target>  שמור  </target></segment></unit></group></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const preview = await call(`${scope}&dryRun=true`, {token:at,method:'POST',body:{xliff:scopedNotes20}});
    const afterPreview = await read();
    const write = await call(scope, {token:at,method:'POST',body:{xliff:scopedNotes20}});
    const after = await read();
    const exported = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`, {headers:{Authorization:`Bearer ${at}`}});
    const xml = await exported.text();
    check('XLIFF 2.0 imports the translation, not plain file, group or unit notes',
      [preview,write].every(r=>r.status===201 && r.json?.translationsUpserted===1) &&
      afterPreview.status===200 && !Object.hasOwn(afterPreview.json,'xliff.noted20') && after.status===200 &&
      after.json?.['xliff.noted20']==='  שמור  ' && exported.ok && xml.includes('<target>  שמור  </target>') && !xml.includes('annotation'),
      JSON.stringify(write.json));
    const invalid = await call(scope, {token:at,method:'POST',body:{xliff:scopedNotes20.replace('priority="10"','priority="11"').replace('  שמור  ','Do not save')}});
    const afterInvalid = await read();
    check('malformed XLIFF 2.0 notes reject before changes are saved', invalid.status===400 &&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED' && afterInvalid.status===200 &&
      JSON.stringify(afterInvalid.json)===JSON.stringify(after.json), JSON.stringify(invalid.json));
  }
  {
    const fixture = await call('/projects', {token:at,method:'POST',body:{name:'XLIFF 2 export names',slug:'xliff20-export-names',locales:['en','he']}});
    const base = `/projects/${fixture.json?.id}`;
    const opts = {headers:{Authorization:`Bearer ${at}`}};
    const out = (query = '') => fetch(`${API}${base}/export/he/xliff${query}`,opts);
    const empty = await out('?version=2.0');
    const emptyXml = await empty.text();
    const emptyRound = await call(`${base}/import/he?dryRun=true`, {token:at,method:'POST',body:{xliff:emptyXml}});
    check('empty XLIFF 2.0 exports a complete catalog with zero translation units', fixture.status===201 && empty.status===200 &&
      empty.headers.get('X-OpenLocale-XLIFF-Version')==='2.0' && emptyXml.includes('<group id="empty"/>') && !emptyXml.includes('<unit') &&
      emptyRound.status===201 && emptyRound.json?.translationsUpserted===0, emptyXml);
    const source = await call(`${base}/import/en`, {token:at,method:'POST',body:{entries:{'source only key':'Source'}}});
    const target = await call(`${base}/import/he`, {token:at,method:'POST',body:{entries:{'תפריט.save':'Keep'}}});
    const normal = await out('?version=2.0');
    const normalXml = await normal.text();
    const handoff = await out('?version=2.0&includeUntranslated=true');
    const handoffBody = await handoff.text();
    const legacy = await out('?includeUntranslated=true');
    const legacyXml = await legacy.text();
    check('XLIFF 2.0 validates only selected keys and does not advertise a failed handoff as a download',
      source.status===201 && target.status===201 && normal.status===200 && normalXml.includes('<unit id="תפריט.save">') &&
      !normalXml.includes('source only key') && handoff.status===422 && handoffBody.includes('XLIFF_20_EXPORT_KEY_NAME') &&
      !handoff.headers.has('X-OpenLocale-XLIFF-Version') && !handoff.headers.has('X-OpenLocale-XLIFF-Include-Untranslated') &&
      legacy.status===200 && legacyXml.includes('id="source only key"'), handoffBody);
    const added = await call(`${base}/import/he`, {token:at,method:'POST',body:{entries:{'target/with/slash':'Do not remap'}}});
    const rejected = await out('?version=2.0');
    const fallback = await out();
    check('XLIFF 2.0 rejects a non-token key instead of renaming it; 1.2 preserves it', added.status===201 && rejected.status===422 &&
      !rejected.headers.has('X-OpenLocale-XLIFF-Version') && (await rejected.text()).includes('XLIFF_20_EXPORT_KEY_NAME') &&
      fallback.status===200 && (await fallback.text()).includes('id="target/with/slash"'));
  }
  {
    const splitSpans20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' +
      '<unit id="xliff.nested.spans"><segment><source><sc id="1"/>A<sc id="2"/>B<ec startRef="2"/>C<ec startRef="1"/></source>' +
      '<target><sc id="1"/>א<sc id="2"/>ב<ec startRef="2"/>ג<ec startRef="1"/></target></segment></unit>' +
      '<unit id="xliff.crossing.spans"><segment><source><sc id="1"/>A<sc id="2"/>B<ec startRef="1"/>C<ec startRef="2"/></source>' +
      '<target><sc id="1"/>א<sc id="2"/>ב<ec startRef="1"/>ג<ec startRef="2"/></target></segment></unit></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const write = await call(scope,{token:at,method:'POST',body:{xliff:splitSpans20}});
    const snapshot = await read();
    const exported = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`, {headers:{Authorization:`Bearer ${at}`}});
    const xml = await exported.text();
    const round = await call(scope,{token:at,method:'POST',body:{xliff:xml}});
    check('XLIFF 2.0 nested and overlapping spanning codes retain marker order through export and reimport',
      write.status===201 && write.json?.translationsUpserted===2 && snapshot.status===200 && exported.ok &&
      ['xliff.nested.spans','xliff.crossing.spans'].every(key=>typeof snapshot.json?.[key]==='string' &&
        xml.split(`<unit id="${key}">`)[1]?.split('</unit>')[0].includes(`<target>${snapshot.json[key]}</target>`)) &&
      round.status===201 && round.json?.translationsUpserted===0,JSON.stringify(write.json));
    const invalid = splitSpans20.replace('<target><sc id="1"/>א<sc id="2"/>ב<ec startRef="2"/>ג<ec startRef="1"/>',
      '<target><ec startRef="1"/>Do not save<sc id="1"/>');
    const bad = await call(scope,{token:at,method:'POST',body:{xliff:invalid}});
    const after = await read();
    check('XLIFF 2.0 rejects an end marker before its start without changing the branch', bad.status===400 &&
      bad.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(bad.json));
  }
  {
    const namedCodes20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' +
      '<unit id="xliff.named.codes"><originalData><data id="תוכן">{0}</data></originalData>' +
      '<segment><source><sc id="span.one"/>A<ec startRef="span.one"/> <ph id="placeholder" dataRef="תוכן"/></source>' +
      '<target><sc id="span.one"/>א<ec startRef="span.one"/> <ph id="placeholder" dataRef="תוכן"/></target></segment></unit></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const write = await call(scope,{token:at,method:'POST',body:{xliff:namedCodes20}});
    const snapshot = await read();
    const output = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`, {headers:{Authorization:`Bearer ${at}`}});
    const text = await output.text();
    const round = await call(scope,{token:at,method:'POST',body:{xliff:text}});
    check('XLIFF 2.0 named inline IDs and Unicode original data preserve the saved code through export and reimport',
      write.status===201&&snapshot.json?.['xliff.named.codes']==='<sc id="span.one"/>א<ec startRef="span.one"/> <ph id="placeholder" equiv="{0}"/>' &&
      output.ok && /<ph id="placeholder" dataRef="d[0-9]+"\/>/.test(text) && round.status===201&&round.json?.translationsUpserted===0,JSON.stringify(write.json));
    const bad = await call(scope,{token:at,method:'POST',body:{xliff:namedCodes20.replaceAll('id="placeholder"','id="two words"')}});
    const after = await read();
    check('XLIFF 2.0 rejects invalid named inline IDs before saving',bad.status===400&&bad.json?.code==='XLIFF_CATALOG_REJECTED'&&
      snapshot.status===200&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(bad.json));
  }
  {
    const files20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">' +
      '<file id="one"><unit id="xliff.files.first"><segment><source>First</source><target>First saved</target></segment></unit></file>' +
      '<file id="קובץ.2"><unit id="xliff.files.second"><segment><source>Second</source><target>Second saved</target></segment></unit></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const write = await call(scope,{token:at,method:'POST',body:{xliff:files20}});
    const snapshot = await read();
    check('XLIFF 2.0 imports distinct file sections without prefixing the unit keys',write.status===201&&write.json?.translationsUpserted===2&&
      snapshot.status===200&&snapshot.json?.['xliff.files.first']==='First saved'&&snapshot.json?.['xliff.files.second']==='Second saved');
    const bad = files20.replace('id="קובץ.2"','id="&#111;ne"').replace('First saved','Do not save');
    const preview = await call(`${scope}&dryRun=true`,{token:at,method:'POST',body:{xliff:bad}});
    const rejected = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects equivalent duplicate file IDs before preview or write', [preview,rejected].every(r=>r.status===400&&r.json?.code==='XLIFF_CATALOG_REJECTED')&&
      after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(rejected.json));
  }
  {
    const stateOrder20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' +
      '<unit id="xliff.state.order"><segment state="final"><source>Save</source><target order="+01">  שמור  </target></segment></unit></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const write = await call(scope,{token:at,method:'POST',body:{xliff:stateOrder20}});
    const snapshot = await read();
    const keySearch = await call(`${P}/keys?branch=xliff-codes&search=xliff.state.order`, {token:at});
    const savedTarget = keySearch.json?.find?.(key=>key.name==='xliff.state.order')?.translations?.find(row=>row.localeCode==='he');
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 accepts first-position target order without applying external final review state',write.status===201&&
      snapshot.json?.['xliff.state.order']==='  שמור  '&&savedTarget?.status==='UNVERIFIED' && out.ok &&
      text.includes('<target>  שמור  </target>')&&!text.includes('order="+01"')&&!text.includes('state="final"'),JSON.stringify(savedTarget));
    const errors = [];
    for (const invalid of [stateOrder20.replace('order="+01"','order="2"'),stateOrder20.replace('state="final"','state="approved"')]) {
      errors.push(await call(scope,{token:at,method:'POST',body:{xliff:invalid.replace('  שמור  ','Do not save')}}));
    }
    const after = await read();
    check('XLIFF 2.0 refuses an out-of-range target position and invalid segment state before updating',
      errors.every(e=>e.status===400&&e.json?.code==='XLIFF_CATALOG_REJECTED') && after.status===200&&
      JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(errors));
  }
  {
    const subState20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' +
      '<unit id="xliff.substate"><segment state="final" subState="team&#58;approval:final"><source>Save</source><target>Saved</target></segment></unit></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const write = await call(scope,{token:at,method:'POST',body:{xliff:subState20}});
    const snapshot = await read();
    const keys = await call(`${P}/keys?branch=xliff-codes&search=xliff.substate`, {token:at});
    const saved = keys.json?.find?.(key=>key.name==='xliff.substate')?.translations?.find(row=>row.localeCode==='he');
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 imports qualified segment subState without applying local review status or exporting the annotation',
      write.status===201&&snapshot.json?.['xliff.substate']==='Saved'&&saved?.status==='UNVERIFIED'&&out.ok&&
      text.includes('id="xliff.substate"')&&!text.includes('subState='),JSON.stringify(saved));
    const bad = subState20.replace(' state="final"','').replace('>Saved</target>','>Do not save</target>');
    const rejected = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects subState without explicit state before saving',rejected.status===400&&
      rejected.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(rejected.json));
  }
  {
    const resegment = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">' +
      '<file id="f" canResegment="no"><group id="g" canResegment="yes"><unit id="xliff.resegment" canResegment="no">' +
      '<segment canResegment="yes"><source>Save</source><target>  Saved  </target></segment></unit></group></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const write = await call(scope,{token:at,method:'POST',body:{xliff:resegment}});
    const snapshot = await read();
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 accepts canResegment as import-only metadata without changing translation text',
      write.status===201&&snapshot.json?.['xliff.resegment']==='  Saved  '&&out.ok&&
      text.includes('id="xliff.resegment"')&&!text.includes('canResegment='),JSON.stringify(write.json));
    const bad = resegment.replace('<segment canResegment="yes">','<segment canResegment="true">').replace('  Saved  ','Do not save');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects a malformed canResegment value before saving',invalid.status===400&&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  {
    const xliff = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">' +
      '<file id="f"><group id="g" type="producer:dialog"><unit id="xliff.custom-type" type="כלי:פעולה">' +
      '<segment><source>Save</source><target>  Saved  </target></segment></unit></group></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const write = await call(scope,{token:at,method:'POST',body:{xliff}});
    const snapshot = await read();
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 accepts custom group and unit types without renaming keys or exporting metadata',
      write.status===201&&snapshot.json?.['xliff.custom-type']==='  Saved  '&&out.ok&&
      text.includes('id="xliff.custom-type"')&&!text.includes('producer:dialog')&&!text.includes('כלי:פעולה'),JSON.stringify(write.json));
    const bad = xliff.replace('producer:dialog','xlf:dialog').replace('  Saved  ','Do not save');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects reserved group type prefixes before saving',invalid.status===400&&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  {
    const xliff = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">' +
      '<file id="f" srcDir="auto"><group id="g" trgDir="auto"><unit id="xliff.dir" srcDir="auto" trgDir="auto">' +
      '<segment><source>Save</source><target>  שמור  </target></segment></unit></group></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const read = () => call(`${P}/export/he?flat=true&branch=xliff-codes`, {token:at});
    const write = await call(scope,{token:at,method:'POST',body:{xliff}});
    const snapshot = await read();
    const out = await fetch(`${API}${P}/export/he/xliff?version=2.0&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('XLIFF 2.0 accepts explicit automatic direction defaults without changing target text or exporting overrides',
      write.status===201&&snapshot.json?.['xliff.dir']==='  שמור  '&&out.ok&&
      text.includes('id="xliff.dir"')&&text.includes('<target>  שמור  </target>')&&!text.includes('srcDir=')&&!text.includes('trgDir='),JSON.stringify(write.json));
    const bad = xliff.replace('trgDir="auto"','trgDir="rtl"').replace('  שמור  ','Do not save');
    const invalid = await call(scope,{token:at,method:'POST',body:{xliff:bad}});
    const after = await read();
    check('XLIFF 2.0 rejects explicit direction overrides before saving',invalid.status===400&&
      invalid.json?.code==='XLIFF_CATALOG_REJECTED'&&after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(invalid.json));
  }
  const isolatedPreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', 'Line <it id="7" pos="open"/> break') } });
  check('XLIFF previews an isolated tag as translation text without writing', isolatedPreview.status === 201 && isolatedPreview.json?.dryRun === true && isolatedPreview.json?.translationsUpserted === 1,
    JSON.stringify(isolatedPreview.json));
  const groupTarget = 'Open <g id="1">bold <x id="1"/> text</g> now';
  const groupPreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { xliff: inlineDoc('Open <g id="1">bold</g> now', groupTarget) } });
  const groupState = await emptySourceExport();
  check('XLIFF previews a balanced group wrapper as translation text without writing', groupPreview.status === 201 &&
    groupPreview.json?.dryRun === true && groupPreview.json?.translationsUpserted === 1);
  const groupBroken = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', 'Open <g id="1">never closed') } });
  check('XLIFF refuses an unbalanced group wrapper and writes nothing', groupBroken.status === 400 &&
    groupBroken.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(groupState));
  const groupWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('Open <g id="1">bold</g> now', groupTarget) } });
  const groupExport = await (await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF stores the group wrapper and re-emits it as markup', groupWrite.status === 201 &&
    unitText(groupExport, 'xliff.inline').includes(`<target>${groupTarget}</target>`), JSON.stringify(unitText(groupExport, 'xliff.inline')));
  const mrkTarget = 'Open <mrk mtype="term">term</mrk> now';
  const mrkWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('Open term now', mrkTarget) } });
  const mrkExport = await (await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF stores a balanced <mrk> wrapper and re-emits it as markup', mrkWrite.status === 201 &&
    unitText(mrkExport, 'xliff.inline').includes(`<target>${mrkTarget}</target>`), JSON.stringify(unitText(mrkExport, 'xliff.inline')));
  const mrkState = await emptySourceExport();
  const mrkBroken = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', 'Open <mrk mtype="term">never closed') } });
  check('XLIFF refuses an unbalanced <mrk> wrapper and writes nothing', mrkBroken.status === 400 &&
    mrkBroken.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(mrkState), JSON.stringify(mrkBroken.json));
  const mrkAttr = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', 'Open <mrk mtype="term" comment="x">t</mrk> now') } });
  check('XLIFF refuses a <mrk> attribute outside the accepted set', mrkAttr.status === 400 && mrkAttr.json?.code === 'XLIFF_CATALOG_REJECTED', JSON.stringify(mrkAttr.json));
  const codeTarget = '<bpt id="1">&lt;b&gt;</bpt>bold<ept id="1">&lt;/b&gt;</ept>';
  const codeStored = '<bpt id="1" equiv="&lt;b&gt;"/>bold<ept id="1" equiv="&lt;/b&gt;"/>';
  const codeWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('bold', codeTarget) } });
  const codeExport = await (await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF keeps paired code elements and writes them back as elements', codeWrite.status === 201 &&
    unitText(codeExport, 'xliff.inline').includes(`<target>${codeTarget}</target>`), JSON.stringify(unitText(codeExport, 'xliff.inline')));
  const codeFlat = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLIFF stores the code as an escaped equiv attribute', codeFlat['xliff.inline'] === codeStored, JSON.stringify(codeFlat['xliff.inline']));
  const codeRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: codeExport } });
  check('XLIFF code element export re-imports unchanged', codeRound.status === 201 && codeRound.json?.unchangedSkipped >= 1, JSON.stringify(codeRound.json));
  const codeBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', '<bpt id="1">&lt;b&gt;</bpt>open only') } });
  check('XLIFF refuses an unpaired bpt', codeBad.status === 400 && codeBad.json?.code === 'XLIFF_CATALOG_REJECTED', JSON.stringify(codeBad.json));
  const referencedTarget = '<bpt id="2" rid="1">&lt;b&gt;</bpt>bold<ept id="3" rid="1">&lt;/b&gt;</ept>';
  const referencedStored = '<bpt id="2" rid="1" equiv="&lt;b&gt;"/>bold<ept id="3" rid="1" equiv="&lt;/b&gt;"/>';
  const referencedWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('bold', referencedTarget) } });
  const referencedExport = await (await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF keeps paired code elements with a reference and writes them back', referencedWrite.status === 201 &&
    unitText(referencedExport, 'xliff.inline').includes(`<target>${referencedTarget}</target>`), JSON.stringify(unitText(referencedExport, 'xliff.inline')));
  const referencedFlat = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLIFF stores the code reference beside the escaped code', referencedFlat['xliff.inline'] === referencedStored, JSON.stringify(referencedFlat['xliff.inline']));
  const referencedRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: referencedExport } });
  check('XLIFF referenced code export re-imports unchanged', referencedRound.status === 201 && referencedRound.json?.unchangedSkipped >= 1, JSON.stringify(referencedRound.json));
  const referencedState = await emptySourceExport();
  const referencedBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', '<bpt id="2" rid="1">&lt;b&gt;</bpt>t<ept id="3" rid="2">&lt;/b&gt;</ept>') } });
  check('XLIFF refuses a code pair whose references disagree and writes nothing', referencedBad.status === 400 &&
    referencedBad.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(referencedState), JSON.stringify(referencedBad.json));
  const replacementTarget = 'Tap <bx id="4" rid="2" ctype="bold"/>bold<ex id="5" rid="2"/> now';
  const replacementWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('Tap bold now', replacementTarget) } });
  const replacementExport = await (await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF stores paired replacement codes and re-emits them as written', replacementWrite.status === 201 &&
    unitText(replacementExport, 'xliff.inline').includes(`<target>${replacementTarget}</target>`), JSON.stringify(unitText(replacementExport, 'xliff.inline')));
  const replacementFlat = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLIFF stores the replacement codes verbatim', replacementFlat['xliff.inline'] === replacementTarget, JSON.stringify(replacementFlat['xliff.inline']));
  const replacementRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: replacementExport } });
  check('XLIFF replacement-code export re-imports unchanged', replacementRound.status === 201 && replacementRound.json?.unchangedSkipped >= 1, JSON.stringify(replacementRound.json));
  const replacementState = await emptySourceExport();
  const replacementBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', '<bx id="4" rid="2"/>open only') } });
  check('XLIFF refuses an unpaired replacement code and writes nothing', replacementBad.status === 400 &&
    replacementBad.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(replacementState), JSON.stringify(replacementBad.json));
  const replacementText = 'Click <x id="1" ctype="x-html-br" equiv-text="&lt;br/&gt;"/> now';
  const textWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('Click here now', replacementText) } });
  const textFlat = await emptySourceExport();
  check('XLIFF keeps inline replacement text exactly as written', textWrite.status === 201 && textFlat['xliff.inline'] === replacementText, JSON.stringify(textFlat['xliff.inline']));
  const textExport = await (await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF exports inline replacement text unchanged', unitText(textExport, 'xliff.inline').includes(`<target>${replacementText}</target>`), JSON.stringify(unitText(textExport, 'xliff.inline')));
  const textRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: textExport } });
  check('XLIFF replacement text export re-imports unchanged', textRound.status === 201 && textRound.json?.unchangedSkipped >= 1, JSON.stringify(textRound.json));
  const textState = await emptySourceExport();
  const textBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', '<x id="1" equiv-text="a" crc="9"/>') } });
  check('XLIFF refuses an unsupported attribute beside replacement text and writes nothing', textBad.status === 400 &&
    textBad.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(textState), JSON.stringify(textBad.json));
  const annotated = 'a <ph id="2" xid="u1" crc="3928171" equiv-text="{0}"/> b <x id="1" clone="no"/>';
  const annotWrite = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('a here b', annotated) } });
  const annotFlat = await emptySourceExport();
  check('XLIFF keeps code annotations in any order', annotWrite.status === 201 && annotFlat['xliff.inline'] === annotated, JSON.stringify(annotFlat['xliff.inline']));
  const annotExport = await (await fetch(`${API}${P}/export/he/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF exports code annotations unchanged', unitText(annotExport, 'xliff.inline').includes(`<target>${annotated}</target>`), JSON.stringify(unitText(annotExport, 'xliff.inline')));
  const annotRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: annotExport } });
  check('XLIFF code annotation export re-imports unchanged', annotRound.status === 201 && annotRound.json?.unchangedSkipped >= 1, JSON.stringify(annotRound.json));
  const annotState = await emptySourceExport();
  const annotBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineDoc('s', 'a <x id="1" crc="9"/> b') } });
  check('XLIFF refuses an annotation its element does not allow and writes nothing', annotBad.status === 400 &&
    annotBad.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(await emptySourceExport()) === JSON.stringify(annotState), JSON.stringify(annotBad.json));
  const inlineRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: inlineExport } });
  check('XLIFF placeholder export round-trips unchanged', inlineRound.status === 201 && inlineRound.json?.unchangedSkipped >= 1,
    JSON.stringify(inlineRound.json));
  const multilineXliff = (value) => '<xliff version="1.2"><file><body>' +
    `<trans-unit id="xliff.eol"><source>Source</source><target>${value}</target></trans-unit></body></file></xliff>`;
  const mixedEndings = await call(`${P}/import/he`, { token: at, method: 'POST', body: {
    xliff: multilineXliff('first\r\nsecond\rthird&#13;last'),
  } });
  check('XLIFF import folds raw line endings but preserves explicitly referenced carriage return', mixedEndings.status === 201 &&
    (await emptySourceExport())['xliff.eol'] === 'first\nsecond\nthird\rlast');
  const whitespaceSeed=await call(`${P}/import/en`,{token:at,method:'POST',body:{entries:{'xliff.eol':' \t Base\r\n line  '}}});
  const whitespaceFile=await fetch(`${API}${P}/export/he/xliff`,{headers:exportHeaders});
  const whitespaceXml=await whitespaceFile.text();
  const whitespacePreview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{xliff:whitespaceXml}});
  check('XLIFF export asks readers to preserve the exact saved source and target whitespace',whitespaceSeed.status===201 && whitespaceFile.ok &&
    /<file [^>]*\bxml:space="preserve"[^>]*>/.test(whitespaceXml) &&
    unitText(whitespaceXml,'xliff.eol').includes('<source> \t Base&#13;\n line  </source>') &&
    unitText(whitespaceXml,'xliff.eol').includes('<target>first\nsecond\nthird&#13;last</target>') &&
    whitespacePreview.status===201 && whitespacePreview.json?.translationsUpserted===0);
  const lfPreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: {
    xliff: multilineXliff('first\nsecond\nthird&#13;last'),
  } });
  check('XLIFF LF reimport preview is unchanged after a mixed-line-ending import', lfPreview.status === 201 &&
    lfPreview.json?.translationsUpserted === 0 && lfPreview.json?.unchangedSkipped === 1);
  const cdataXliff = '<xliff version="1.2"><file target-language="he"><body>' +
    '<trans-unit id="xliff.cdata"><source><![CDATA[<g>literal source</g>]]></source><target><![CDATA[<&amp;\r\n</target>]]> &#13;</target></trans-unit>' +
    '<trans-unit id="xliff.title"><source><![CDATA[not a <target>]]></source></trans-unit></body></file></xliff>';
  const beforeCdataXliff = await emptySourceExport();
  const cdataXliffPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{xliff:cdataXliff}});
  const afterCdataXliffPreview = await emptySourceExport();
  const cdataXliffWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:{xliff:cdataXliff}});
  const afterCdataXliff = await emptySourceExport();
  check('XLIFF CDATA preview and write preserve literal target text and skip the source-only unit',
    cdataXliffPreview.status===201 && cdataXliffPreview.json?.translationsUpserted===1 && cdataXliffPreview.json?.untranslatedSkipped===1 &&
    JSON.stringify(beforeCdataXliff)===JSON.stringify(afterCdataXliffPreview) && cdataXliffWrite.status===201 &&
    cdataXliffWrite.json?.untranslatedSkipped===1 && afterCdataXliff['xliff.title']===beforeCdataXliff['xliff.title'] &&
    afterCdataXliff['xliff.cdata']==='<&amp;\n</target> \r');
  const protectedXliff = '<xliff><file><body>' +
    '<trans-unit id="xliff.title" translate="no"><source>Source</source><target>Do not replace</target></trans-unit>' +
    '<trans-unit id="xliff.protected-new" translate="no"><source>Source</source><target>Do not create</target></trans-unit>' +
    '<trans-unit id="xliff.untranslated"><source>Source only</source></trans-unit>' +
    '<trans-unit id="xliff.writable" translate="yes"><source>Source</source><target>Saved</target></trans-unit></body></file></xliff>';
  const protectedBefore = await emptySourceExport();
  const protectedPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{xliff:protectedXliff}});
  const protectedAfterPreview = await emptySourceExport();
  const protectedWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:{xliff:protectedXliff}});
  const protectedAfter = await emptySourceExport();
  check('XLIFF preview and import count translate=no separately without overwriting or creating protected translations',
    [protectedPreview,protectedWrite].every(result=>result.status===201&&result.json?.nonTranslatableSkipped===2&&
      result.json?.untranslatedSkipped===1&&result.json?.translationsUpserted===1) &&
    JSON.stringify(protectedBefore)===JSON.stringify(protectedAfterPreview) && protectedAfter['xliff.title']===protectedBefore['xliff.title'] &&
    protectedAfter['xliff.protected-new']===undefined&&protectedAfter['xliff.writable']==='Saved');
  {
    const readProtectedBranch = async () => (await fetch(`${API}${P}/export/he?flat=true&branch=xliff-codes`,
      {headers:{Authorization:`Bearer ${at}`}})).json();
    const before = await readProtectedBranch();
    const protected20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he">' +
      '<file id="protected" translate="no"><unit id="xliff.code20.data"><segment><source>First</source><target>Do not update existing</target></segment></unit>' +
      '<unit id="xliff.protected20"><segment><source>Second</source></segment></unit>' +
      '<unit id="xliff.saved20" translate="yes"><segment><source>Third</source><target>Save the override</target></segment></unit></file>' +
      '<file id="normal"><unit id="xliff.explicit20" translate="no"><segment><source>Fourth</source><target>Do not create</target></segment></unit>' +
      '<unit id="xliff.source-only20"><segment><source>Fifth</source></segment></unit></file></xliff>';
    const preview = await call(`${P}/import/he?branch=xliff-codes&dryRun=true`,{token:at,method:'POST',body:{xliff:protected20}});
    const afterPreview = await readProtectedBranch();
    const rejected = await call(`${P}/import/he?branch=xliff-codes`,{token:at,method:'POST',body:{xliff:protected20.replace('id="normal"','id="normal" translate="off"')}});
    check('invalid XLIFF 2.0 translate mode fails closed after an earlier writable unit', rejected.status===400 &&
      rejected.json?.code==='XLIFF_CATALOG_REJECTED' && JSON.stringify(await readProtectedBranch())===JSON.stringify(before));
    const written = await call(`${P}/import/he?branch=xliff-codes`,{token:at,method:'POST',body:{xliff:protected20}});
    const after = await readProtectedBranch();
    check('XLIFF 2.0 honors inherited protection and unit overrides with separate skip counts',
      [preview,written].every(r=>r.status===201&&r.json?.nonTranslatableSkipped===3&&r.json?.untranslatedSkipped===1&&r.json?.translationsUpserted===1) &&
      JSON.stringify(afterPreview)===JSON.stringify(before) && typeof before['xliff.code20.data']==='string' &&
      after['xliff.code20.data']===before['xliff.code20.data'] &&
      !('xliff.protected20' in after) && !('xliff.explicit20' in after) && !('xliff.source-only20' in after) &&
      after['xliff.saved20']==='Save the override',JSON.stringify(written.json));
  }
  {
    const grouped20 = '<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="he"><file id="f">' +
      '<group id="outer" name="Menu" translate="no"><unit id="xliff.code20.data"><segment><source>Tap</source><target>Do not update</target></segment></unit>' +
      '<group id="inner" translate="yes" xml:space="preserve"><unit id="xliff.grouped20"><segment><source>Tap</source><target><![CDATA[ <Tap> ]]></target></segment></unit></group>' +
      '<unit id="xliff.group-protected20"><segment><source>Tap</source><target>Do not add</target></segment></unit></group></file></xliff>';
    const scope = `${P}/import/he?branch=xliff-codes`;
    const readBranch = async () => (await fetch(`${API}${P}/export/he?flat=true&branch=xliff-codes`,{headers:{Authorization:`Bearer ${at}`}})).json();
    const before = await readBranch();
    const preview = await call(`${scope}&dryRun=true`,{token:at,method:'POST',body:{xliff:grouped20}});
    const afterPreview = await readBranch();
    const written = await call(scope,{token:at,method:'POST',body:{xliff:grouped20}});
    const after = await readBranch();
    check('XLIFF 2.0 nested groups keep unit keys and protect inherited no units in preview and import',
      [preview,written].every(r=>r.status===201&&r.json?.nonTranslatableSkipped===2&&r.json?.translationsUpserted===1) &&
      JSON.stringify(afterPreview)===JSON.stringify(before) && after['xliff.grouped20']===' <Tap> ' &&
      typeof before['xliff.code20.data']==='string' && after['xliff.code20.data']===before['xliff.code20.data'] &&
      !('xliff.group-protected20' in after),JSON.stringify(written.json));
    const malformed = grouped20.replace('id="inner"','id="outer"');
    const bad = await call(scope,{token:at,method:'POST',body:{xliff:malformed}});
    check('duplicate group IDs reject XLIFF 2.0 without importing or changing any units', bad.status===400 &&
      bad.json?.code==='XLIFF_CATALOG_REJECTED' && JSON.stringify(await readBranch())===JSON.stringify(after),JSON.stringify(bad.json));
  }
  const truncatedXliff = '<xliff version="1.2"><file><body>' +
    '<trans-unit id="xliff.incomplete"><source>Source</source><target>Do not save</target></trans-unit></body></file>';
  const beforeTruncatedXliff = await emptySourceExport();
  const previewTruncatedXliff = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { xliff: truncatedXliff } });
  const importTruncatedXliff = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: truncatedXliff } });
  check('XLIFF with a truncated root returns 400 in preview and import with no saved changes',
    previewTruncatedXliff.status === 400 && importTruncatedXliff.status === 400 &&
    JSON.stringify(await emptySourceExport()) === JSON.stringify(beforeTruncatedXliff));
  const incompleteXliffUnit = '<xliff version="1.2"><file><body>' +
    '<trans-unit id="xliff.eol"><source>Source</source><target>Do not replace the saved value</target></trans-unit>' +
    '<trans-unit id="xliff.unclosed-unit"><source>Incomplete</source><target>Do not save</target></body></file></xliff>';
  const beforeIncompleteUnit = await emptySourceExport();
  const previewIncompleteUnit = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:{xliff:incompleteXliffUnit}});
  const importIncompleteUnit = await call(`${P}/import/he`, {token:at, method:'POST', body:{xliff:incompleteXliffUnit}});
  check('XLIFF with a complete root but unclosed unit fails preview and import without changing saved values',
    previewIncompleteUnit.status === 400 && importIncompleteUnit.status === 400 &&
    JSON.stringify(await emptySourceExport()) === JSON.stringify(beforeIncompleteUnit));
  const xlUnclosedFile = {xliff:'<xliff version="1.2"><file target-language="he"><body>' +
    '<trans-unit id="xliff.eol"><source>Source</source><target>Do not replace</target></trans-unit></body></xliff>'};
  const xlBeforeFile = await emptySourceExport();
  const xlFilePreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:xlUnclosedFile});
  const xlFileWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:xlUnclosedFile});
  check('XLIFF with an unclosed file wrapper rejects preview and import without saved changes',
    xlFilePreview.status === 400 && xlFileWrite.status === 400 && JSON.stringify(await emptySourceExport()) === JSON.stringify(xlBeforeFile));
  const xlOutsideBody = {xliff:'<xliff version="1.2"><file target-language="he">' +
    '<body><trans-unit id="xliff.eol"><source>Source</source><target>Do not replace</target></trans-unit></body>' +
    '<trans-unit id="xliff.outside-body"><source>Source</source><target>Do not create</target></trans-unit></file></xliff>'};
  const xlBeforeBody = await emptySourceExport();
  const xlBodyPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:xlOutsideBody});
  const xlBodyWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:xlOutsideBody});
  check('XLIFF with a translation unit outside its body rejects preview and import without saved changes',
    xlBodyPreview.status === 400 && xlBodyWrite.status === 400 && JSON.stringify(await emptySourceExport()) === JSON.stringify(xlBeforeBody));
  const xlNestedUnit = {xliff:'<xliff version="1.2"><file target-language="he"><body>' +
    '<trans-unit id="xliff.eol"><source>Source</source><target>Do not replace</target></trans-unit>' +
    '<extension><trans-unit id="xliff.wrapped"><source>Source</source><target>Do not create</target></trans-unit></extension>' +
    '</body></file></xliff>'};
  const xlBeforeNested = await emptySourceExport();
  const xlBeforeNestedRuns = await call(`${P}/imports`, {token:at});
  const xlNestedPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:xlNestedUnit});
  const xlNestedWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:xlNestedUnit});
  const xlAfterNestedRuns = await call(`${P}/imports`, {token:at});
  check('XLIFF nested units reject preview and import without changes or history', xlNestedPreview.status === 400 &&
    xlNestedWrite.status === 400 && JSON.stringify(await emptySourceExport()) === JSON.stringify(xlBeforeNested) &&
    JSON.stringify(xlAfterNestedRuns.json) === JSON.stringify(xlBeforeNestedRuns.json));
  const xlWrappedTarget = {xliff:'<xliff><trans-unit id="xliff.eol"><source>Source</source>' +
    '<extension><target>Must not replace the saved value</target></extension></trans-unit></xliff>'};
  const xlWrappedPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:xlWrappedTarget});
  const xlWrappedWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:xlWrappedTarget});
  const xlWrappedRuns = await call(`${P}/imports`, {token:at});
  check('XLIFF wrapped target rejects preview and import without changes or history', xlWrappedPreview.status === 400 &&
    xlWrappedWrite.status === 400 && JSON.stringify(await emptySourceExport()) === JSON.stringify(xlBeforeNested) &&
    JSON.stringify(xlWrappedRuns.json) === JSON.stringify(xlBeforeNestedRuns.json));
  const xlBefore = await emptySourceExport();
  const groupedXliff = {xliff:`<xliff version="1.2"><file><body><group id="g" translate="no">` +
    `<trans-unit id="xliff.title"><source>s</source><target>Do not overwrite</target></trans-unit>` +
    `<group translate="yes"><trans-unit id="xliff.grouped"><source>s</source><target>Grouped save</target></trans-unit>` +
    `</group></group></body></file></xliff>`};
  const xlGroupPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:groupedXliff});
  const xlGroupBeforeWrite = await emptySourceExport();
  const xlGroup = await call(`${P}/import/he`,{token:at,method:'POST',body:groupedXliff});
  const xlAfterGroup = await emptySourceExport();
  const xlNoRootBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const xlNoRoot = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: '<?xml version="1.0"?><resources><string name="xliff.noroot">x</string></resources>' } });
  const xlNoRootAfter = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLIFF document without an <xliff> root rejected (400), keys unchanged', xlNoRoot.status === 400 && JSON.stringify(xlNoRootBefore) === JSON.stringify(xlNoRootAfter) && xlNoRootAfter['xliff.noroot'] === undefined, String(xlNoRoot.status));
  check('XLIFF grouped preview and write honor inherited do-not-translate and allow an explicit nested override',
    [xlGroupPreview,xlGroup].every(r=>r.status===201&&r.json?.nonTranslatableSkipped===1&&r.json?.translationsUpserted===1) &&
    JSON.stringify(xlBefore)===JSON.stringify(xlGroupBeforeWrite) && xlAfterGroup['xliff.grouped']==='Grouped save' &&
    xlAfterGroup['xliff.title']===xlBefore['xliff.title']);
  const badGroup = {xliff:'<xliff><file><body><group><trans-unit id="xliff.grouped"><source>s</source><target>Wrong</target></trans-unit></group>' +
    '<group><trans-unit id="xliff.group&#101;d" translate="no"><source>s</source><target>Duplicate</target></trans-unit></group></body></file></xliff>'};
  const xlGroupRunsBefore = (await call(`${P}/imports`,{token:at})).json;
  const xlBadGroupPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:badGroup});
  const xlBadGroupWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:badGroup});
  check('XLIFF decoded IDs remain unique across groups, with atomic rejection and no extra history',
    xlBadGroupPreview.status===400 && xlBadGroupWrite.status===400 && JSON.stringify(xlAfterGroup)===JSON.stringify(await emptySourceExport()) &&
    JSON.stringify(xlGroupRunsBefore)===JSON.stringify((await call(`${P}/imports`,{token:at})).json));
  const metadataXliff = attrs => ({xliff:`<xliff version="1.2"><file target-language="he"><body><group ${attrs}>` +
    '<trans-unit id="xliff.metadata"><source>s</source><target>  First line\n  Second line  </target></trans-unit>' +
    '</group></body></file></xliff>'});
  const acceptedMetadata = metadataXliff('datatype="plaintext" resname="Main &amp; settings" restype="menu" xml:space="preserve"');
  const metadataPreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:acceptedMetadata});
  const metadataBeforeWrite = await emptySourceExport();
  const metadataWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:acceptedMetadata});
  const metadataAfterWrite = await emptySourceExport();
  check('XLIFF group resource metadata is accepted without changing keys or translation whitespace',
    [metadataPreview,metadataWrite].every(r=>r.status===201&&r.json?.translationsUpserted===1) &&
    !Object.hasOwn(metadataBeforeWrite,'xliff.metadata') && metadataAfterWrite['xliff.metadata']==='  First line\n  Second line  ' &&
    !Object.keys(metadataAfterWrite).some(key=>key.includes('Main & settings')));
  const phaseXliff = {xliff:'<xliff version="1.2"><file target-language="he"><header><phase-group><phase phase-name="local-review" process-name="review"/></phase-group></header><body>' +
    '<trans-unit id="xliff.phase-metadata"><source>Source</source><target state="final" phase-name="local-review" xml:lang="he">  Target &amp; exact  </target></trans-unit>' +
    '</body></file></xliff>'};
  const phaseState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async part=>(await call(`${P}/${part}`,{token:at})).json)));
  const phaseBefore=await phaseState();
  const phasePreview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:phaseXliff});
  check('XLIFF phase annotation previews one proposed translation without touching keys, history or snapshots',
    phasePreview.status===201 && phasePreview.json?.translationsUpserted===1 && phasePreview.json?.keysCreated===1 && await phaseState()===phaseBefore);
  const phaseWrite=await call(`${P}/import/he`,{token:at,method:'POST',body:phaseXliff});
  const phaseKey=(await call(`${P}/keys`,{token:at})).json.find(k=>k.name==='xliff.phase-metadata');
  const phaseTarget=phaseKey?.translations?.find(t=>t.localeCode==='he');
  const phaseExport=await (await fetch(`${API}${P}/export/he/xliff`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('XLIFF phase annotation saves exact target text without setting review status or exporting the annotation',
    phaseWrite.status===201 && phaseTarget?.value==='  Target & exact  ' && phaseTarget?.status==='UNVERIFIED' &&
    unitText(phaseExport,'xliff.phase-metadata').includes('<target>  Target &amp; exact  </target>') && !phaseExport.includes('local-review'));
  const equivXliff=mode=>({xliff:'<xliff version="1.2"><file target-language="he"><body>' +
    '<trans-unit id="xliff.equiv.valid"><source>Source</source><target equiv-trans="yes">  First &amp; exact  </target></trans-unit>' +
    `<trans-unit id="xliff.equiv.second"><source>Source</source><target equiv-trans="${mode}">  Second &amp; exact  </target></trans-unit></body></file></xliff>`});
  const equivBefore=await phaseState();
  const equivPreviewBad=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:equivXliff('unsupported-mode')});
  const equivWriteBad=await call(`${P}/import/he`,{token:at,method:'POST',body:equivXliff('unsupported-mode')});
  check('unsupported XLIFF equivalence metadata rejects the catalog before any write, including the valid sibling',
    [equivPreviewBad,equivWriteBad].every(r=>r.status===400&&r.json?.code==='XLIFF_EQUIVALENCE_MODE_REJECTED'&&r.json.message==='XLIFF target equiv-trans must be yes or no, or omitted.')&&await phaseState()===equivBefore);
  const equivPreview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:equivXliff('&#110;o')});
  check('XLIFF equivalence annotations preview both literal targets without writing',equivPreview.status===201&&
    equivPreview.json?.keysCreated===2&&equivPreview.json?.translationsUpserted===2&&await phaseState()===equivBefore);
  const equivWrite=await call(`${P}/import/he`,{token:at,method:'POST',body:equivXliff('&#110;o')});
  const equivKeys=(await call(`${P}/keys`,{token:at})).json;
  const equivExport=await (await fetch(`${API}${P}/export/he/xliff`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('both equivalence values save exact plain text as unverified and do not appear in export',equivWrite.status===201&&
    [['xliff.equiv.valid','First'],['xliff.equiv.second','Second']].every(([key,text])=>{
      const t=equivKeys.find(k=>k.name===key)?.translations?.find(row=>row.localeCode==='he');
      const xmlUnit=unitText(equivExport,key);
      return t?.value===`  ${text} & exact  `&&t.status==='UNVERIFIED'&&xmlUnit.includes(`<target>  ${text} &amp; exact  </target>`)&&!xmlUnit.includes('equiv-trans');
    }));
  const targetResname={xliff:'<xliff version="1.2"><file target-language="he"><body>' +
    '<trans-unit id="xliff.resource-name-one"><source>Source</source><target resname="xliff.title">  First &amp; exact  </target></trans-unit>' +
    '<trans-unit id="xliff.resource-name-two"><source>Source</source><target resname="xliff.title">  Second  </target></trans-unit></body></file></xliff>'};
  const targetResnameBefore=await phaseState(), targetResnameExisting=(await emptySourceExport())['xliff.title'];
  const targetResnamePreview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:targetResname});
  check('XLIFF target resource names preview proposed changes by unit ID without touching stored resources',
    targetResnamePreview.status===201&&targetResnamePreview.json?.keysCreated===2&&targetResnamePreview.json?.translationsUpserted===2&&await phaseState()===targetResnameBefore);
  const targetResnameWrite=await call(`${P}/import/he`,{token:at,method:'POST',body:targetResname});
  const targetResnameAfter=await emptySourceExport();
  const targetResnameExport=await (await fetch(`${API}${P}/export/he/xliff`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('XLIFF target resource names do not replace or merge IDs even when the label is an existing key',
    targetResnameWrite.status===201&&targetResnameWrite.json?.keysCreated===2&&targetResnameAfter['xliff.title']===targetResnameExisting&&
    targetResnameAfter['xliff.resource-name-one']==='  First & exact  '&&targetResnameAfter['xliff.resource-name-two']==='  Second  '&&
    ['xliff.resource-name-one','xliff.resource-name-two'].every(key=>unitText(targetResnameExport,key)&&!unitText(targetResnameExport,key).includes('resname')));
  const unsupportedXliffMode = 'private-mode';
  const xliffModeState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async path=>(await call(`${P}/${path}`,{token:at})).json)));
  const whitespaceModeBefore=await xliffModeState();
  const badModeXliff=(scope)=>{
    const pair='<trans-unit id="xliff.metadata"><source>Private source</source><target>Never save</target></trans-unit>' +
      '<trans-unit id="xliff.mode-sibling"><source>Base</source><target>Never create</target></trans-unit>';
    const xml='<xliff><file target-language="he"><body><group>'+pair+'</group></body></file></xliff>';
    return xml.replace(`<${scope}`,`<${scope} xml:space="${unsupportedXliffMode}"`);
  };
  for(const scope of ['file','group','trans-unit','target']){
    const results=[];
    for(const query of ['?dryRun=true','']) results.push(await call(`${P}/import/he${query}`,{token:at,method:'POST',body:{xliff:badModeXliff(scope)}}));
    check(`XLIFF rejects unsupported ${scope} whitespace modes before preview or write`,results.every(r=>r.status===400 &&
      r.json?.code==='XLIFF_WHITESPACE_MODE_REJECTED' && r.json?.message==='XLIFF xml:space must be default or preserve, or omitted.') &&
      await xliffModeState()===whitespaceModeBefore);
  }
  const xlMarkup = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: '<xliff version="1.2"><file><body><trans-unit id="xliff.markup"><source>a<x id="1" crc="9"/></source><target>x</target></trans-unit></body></file></xliff>' } });
  check('XLIFF inline markup outside the accepted subset rejected (400)', xlMarkup.status === 400, String(xlMarkup.status));
  const xlDupBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const xlDup = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xliff: '<xliff version="1.2"><file><body><trans-unit id="xliff.dup"><source>s</source><target>1</target></trans-unit><trans-unit id="xliff.dup"><source>s</source><target>2</target></trans-unit><trans-unit id="xliff.dupother"><source>s</source><target>also not landing</target></trans-unit></body></file></xliff>' } });
  const xlDupAfter = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLIFF duplicate id 400s the whole request, all keys byte-identical', xlDup.status === 400 && xlDup.json?.code === 'XLIFF_CATALOG_REJECTED' && JSON.stringify(xlDupBefore) === JSON.stringify(xlDupAfter) && xlDupAfter['xliff.dup'] === undefined && xlDupAfter['xliff.dupother'] === undefined, String(xlDup.status));

  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'xliff-branch' } });
  const impXlBr = await call(`${P}/import/en?branch=xliff-branch`, { token: at, method: 'POST', body: { xliff: '<xliff version="1.2"><file><body><trans-unit id="xliff.branchonly"><source>s</source><target>branch value</target></trans-unit></body></file></xliff>' } });
  check('XLIFF import scopes to the named branch', impXlBr.status === 201, JSON.stringify(impXlBr.json));
  const branchBaseSeed = await call(`${P}/import/en?branch=xliff-branch`, { token: at, method: 'POST', body: { entries: { 'xliff.title': 'Branch base' } } });
  const branchTargetSeed = await call(`${P}/import/he?branch=xliff-branch`, { token: at, method: 'POST', body: { entries: { 'xliff.title': 'Branch translation' } } });
  const mainAfterXlBr = await (await fetch(`${API}${P}/export/en?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const brAfterXlBr = await (await fetch(`${API}${P}/export/en?flat=true&branch=xliff-branch`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLIFF branch import invisible on main, present on the branch', mainAfterXlBr['xliff.branchonly'] === undefined && brAfterXlBr['xliff.branchonly'] === 'branch value');
  const brXlOut = await (await fetch(`${API}${P}/export/en/xliff?branch=xliff-branch`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF export reads the named branch', brXlOut.includes('id="xliff.branchonly"'));

  const branchTarget = await (await fetch(`${API}${P}/export/he/xliff?branch=xliff-branch`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF source comes from the target branch and base-locale exports mirror their own values',
    branchBaseSeed.status === 201 && branchTargetSeed.status === 201 && mainAfterXlBr['xliff.title'] === 'Base & <source>' &&
    unitText(branchTarget, 'xliff.title').includes('<source>Branch base</source>') &&
    unitText(branchTarget, 'xliff.title').includes('<target>Branch translation</target>') &&
    unitText(brXlOut, 'xliff.branchonly').includes('<source>branch value</source>') &&
    unitText(brXlOut, 'xliff.branchonly').includes('<target>branch value</target>'));

  const xliffPath = `${API}${P}/export/he/xliff`;
  const xliffOptions = {headers:{Authorization:`Bearer ${at}`}};
  const branchEmptyTarget = await call(`${P}/import/he?branch=xliff-branch`, {token:at,method:'POST',body:{entries:{'xliff.empty-on-branch':''}}});
  const mainHandoff = await fetch(`${xliffPath}?includeUntranslated=true`,xliffOptions);
  const mainHandoffText = await mainHandoff.text();
  const defaultHandoff = await (await fetch(`${xliffPath}?includeUntranslated=false`,xliffOptions)).text();
  const branchHandoff = await fetch(`${xliffPath}?branch=xliff-branch&includeUntranslated=true`,xliffOptions);
  const branchHandoffText = await branchHandoff.text();
  check('XLIFF opt-in exports source-only units from the selected branch and omits just their targets',
    [mainHandoff,branchHandoff].every(r=>r.status===200) && branchEmptyTarget.status===201 &&
    unitText(mainHandoffText,'xliff.source-only').includes('<source>Base without target</source>') &&
    !unitText(mainHandoffText,'xliff.source-only').includes('<target') && !unitText(defaultHandoff,'xliff.source-only') &&
    !unitText(mainHandoffText,'xliff.branchonly') && unitText(branchHandoffText,'xliff.branchonly').includes('<source>branch value</source>') &&
    !unitText(branchHandoffText,'xliff.branchonly').includes('<target') &&
    unitText(branchHandoffText,'xliff.empty-on-branch').includes('<target></target>'));
  const lateTarget = await call(`${P}/import/he?branch=xliff-branch`, {token:at,method:'POST',body:{entries:{'xliff.branchonly':'Later translation'}}});
  const handoffImport = await call(`${P}/import/he?branch=xliff-branch`,{token:at,method:'POST',body:{xliff:branchHandoffText}});
  const afterHandoffImport = (await call(`${P}/export/he?flat=true&branch=xliff-branch`,{token:at})).json;
  check('reimporting a translator handoff skips missing targets instead of wiping newer translations',
    lateTarget.status===201 && handoffImport.status===201 && handoffImport.json?.untranslatedSkipped>=1 &&
    afterHandoffImport['xliff.branchonly']==='Later translation' && afterHandoffImport['xliff.empty-on-branch']==='');
  const badHandoff = await Promise.all(['yes','true&includeUntranslated=false'].map(v=>fetch(`${xliffPath}?includeUntranslated=${v}`,xliffOptions)));
  const forbiddenHandoff = await fetch(`${xliffPath}?includeUntranslated=true`,{headers:{Authorization:`Bearer ${bt}`}});
  check('XLIFF untranslated export validates a single boolean and preserves membership checks',
    badHandoff.every(r=>r.status===400) && forbiddenHandoff.status===404 && !(await forbiddenHandoff.text()).includes('Base without target'));

  const cXlEn = await call(`${P}/import/en`, { token: ct, method: 'POST', body: { xliff: '<xliff version="1.2"><file><body><trans-unit id="xliff.denied"><source>s</source><target>x</target></trans-unit></body></file></xliff>' } });
  check('XLIFF import outside the member locale grant denied (403)', cXlEn.status === 403, String(cXlEn.status));
  const cXlHe = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { xliff: '<xliff version="1.2"><file><body><trans-unit id="xliff.memberok"><source>s</source><target>allowed</target></trans-unit></body></file></xliff>' } });
  check('XLIFF import inside the member locale grant accepted', cXlHe.status === 201, String(cXlHe.status));
  const cXlExport = await fetch(`${API}${P}/export/en/xliff`, { headers: { Authorization: `Bearer ${ct}` } });
  check('XLIFF export not narrowed by locale write grants', cXlExport.status === 200, String(cXlExport.status));

  const keysForXlLock = (await call(`${P}/keys`, { token: at })).json;
  const lockXlKey = keysForXlLock.find((k) => k.name === 'xliff.title');
  await call(`${P}/tasks`, { token: at, method: 'POST', body: { title: 'Lock xliff.title', lockKeys: true, keyIds: [lockXlKey.id] } });
  const xlLockImp = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { xliff: '<xliff version="1.2"><file><body><trans-unit id="xliff.title"><source>s</source><target>changed under lock</target></trans-unit><trans-unit id="xliff.unlocked"><source>s</source><target>lands</target></trans-unit></body></file></xliff>' } });
  check('XLIFF import skips the locked key and reports it', xlLockImp.status === 201 && xlLockImp.json.failed === 1 && xlLockImp.json.translationsUpserted === 1, JSON.stringify(xlLockImp.json));
  const heAfterXlLock = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLIFF locked key keeps its value, unlocked key imported', heAfterXlLock['xliff.title'] === 'My "App" ✓' && heAfterXlLock['xliff.unlocked'] === 'lands', JSON.stringify({ title: heAfterXlLock['xliff.title'], unlocked: heAfterXlLock['xliff.unlocked'] }));

  // Java .properties round-trip, rejection and the shared boundaries.
  const propIn = [
    '# fixture comment',
    'prop.title=My App ✓',
    'prop.greeting=\\u05e9\\u05dc\\u05d5\\u05dd',
    'prop.long=line one \\',
    '  line two',
    'prop.multi=a\\nb',
    '',
  ].join('\n');
  const impProp = await call(`${P}/import/he`, { token: at, method: 'POST', body: { properties: propIn } });
  check('PROPERTIES import accepted (comments, continuation, \\uXXXX)', impProp.status === 201 && impProp.json.translationsUpserted === 4, JSON.stringify(impProp.json));
  const heAfterProp = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('PROPERTIES escapes and continuation decoded', heAfterProp['prop.greeting'] === 'שלום' && heAfterProp['prop.long'] === 'line one line two' && heAfterProp['prop.multi'] === 'a\nb', JSON.stringify({ g: heAfterProp['prop.greeting'], l: heAfterProp['prop.long'] }));
  const propRes = await fetch(`${API}${P}/export/he/properties`, { headers: { Authorization: `Bearer ${at}` } });
  const propOut = await propRes.text();
  check('PROPERTIES export content-type', (propRes.headers.get('content-type') || '').includes('x-java-properties'), propRes.headers.get('content-type') ?? '');
  check('PROPERTIES export escapes newlines, keeps UTF-8 literal', propOut.includes('prop.multi=a\\nb') && propOut.includes('prop.greeting=שלום'), propOut.split('\n').find((l) => l.startsWith('prop.greeting')) ?? '');
  const propRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { properties: propOut } });
  check('PROPERTIES export-import roundtrip stable', propRound.status === 201 && propRound.json.unchangedSkipped >= 4, JSON.stringify(propRound.json));
  const propNoSepBody = {properties:'prop.greeting\nprop.noseparator\n'};
  const propNoSepPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:propNoSepBody});
  const propBeforeNoSep = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const propNoSep = await call(`${P}/import/he`, {token:at, method:'POST', body:propNoSepBody});
  const propAfterNoSep = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('PROPERTIES key-only entries preview and import as explicit empty values', propNoSepPreview.status === 201 &&
    propNoSepPreview.json?.translationsUpserted === 2 && propBeforeNoSep['prop.greeting'] === 'שלום' &&
    propBeforeNoSep['prop.noseparator'] === undefined && propNoSep.status === 201 &&
    propAfterNoSep['prop.greeting'] === '' && propAfterNoSep['prop.noseparator'] === '');
  const finalContinuation = {properties:'prop.end=file end'+'\\'};
  const finalPreview = await call(`${P}/import/he?dryRun=true`, {token:at,method:'POST',body:finalContinuation});
  const finalBefore = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const finalWrite = await call(`${P}/import/he`, {token:at,method:'POST',body:finalContinuation});
  check('PROPERTIES trailing continuation at EOF previews and imports without a literal slash', finalPreview.status === 201 &&
    finalPreview.json?.keysCreated === 1 && finalBefore['prop.end'] === undefined && finalWrite.status === 201 &&
    (await call(`${P}/export/he?flat=true`,{token:at})).json?.['prop.end'] === 'file end');
  const propDupBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const propDup = await call(`${P}/import/he`, { token: at, method: 'POST', body: { properties: 'prop.dup=1\nprop.dup=2\nprop.dupother=also not landing\n' } });
  const propDupAfter = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('PROPERTIES duplicate key 400s the whole request, all keys byte-identical', propDup.status === 400 && propDup.json?.code === 'PROPERTIES_CATALOG_REJECTED' && JSON.stringify(propDupBefore) === JSON.stringify(propDupAfter) && propDupAfter['prop.dup'] === undefined && propDupAfter['prop.dupother'] === undefined, String(propDup.status));

  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'prop-branch' } });
  const impPropBr = await call(`${P}/import/en?branch=prop-branch`, { token: at, method: 'POST', body: { properties: 'prop.branchonly=branch value\n' } });
  check('PROPERTIES import scopes to the named branch', impPropBr.status === 201, JSON.stringify(impPropBr.json));
  const mainAfterPropBr = await (await fetch(`${API}${P}/export/en?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const brAfterPropBr = await (await fetch(`${API}${P}/export/en?flat=true&branch=prop-branch`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('PROPERTIES branch import invisible on main, present on the branch', mainAfterPropBr['prop.branchonly'] === undefined && brAfterPropBr['prop.branchonly'] === 'branch value');
  const brPropOut = await (await fetch(`${API}${P}/export/en/properties?branch=prop-branch`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('PROPERTIES export reads the named branch', brPropOut.includes('prop.branchonly=branch value'));

  const cPropEn = await call(`${P}/import/en`, { token: ct, method: 'POST', body: { properties: 'prop.denied=x\n' } });
  check('PROPERTIES import outside the member locale grant denied (403)', cPropEn.status === 403, String(cPropEn.status));
  const cPropHe = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { properties: 'prop.memberok=allowed\n' } });
  check('PROPERTIES import inside the member locale grant accepted', cPropHe.status === 201, String(cPropHe.status));
  const cPropExport = await fetch(`${API}${P}/export/en/properties`, { headers: { Authorization: `Bearer ${ct}` } });
  check('PROPERTIES export not narrowed by locale write grants', cPropExport.status === 200, String(cPropExport.status));

  const keysForPropLock = (await call(`${P}/keys`, { token: at })).json;
  const lockPropKey = keysForPropLock.find((k) => k.name === 'prop.title');
  await call(`${P}/tasks`, { token: at, method: 'POST', body: { title: 'Lock prop.title', lockKeys: true, keyIds: [lockPropKey.id] } });
  const propLockImp = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { properties: 'prop.title=changed under lock\nprop.unlocked=lands\n' } });
  check('PROPERTIES import skips the locked key and reports it', propLockImp.status === 201 && propLockImp.json.failed === 1 && propLockImp.json.translationsUpserted === 1, JSON.stringify(propLockImp.json));
  const heAfterPropLock = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('PROPERTIES locked key keeps its value, unlocked key imported', heAfterPropLock['prop.title'] === 'My App ✓' && heAfterPropLock['prop.unlocked'] === 'lands', JSON.stringify({ title: heAfterPropLock['prop.title'], unlocked: heAfterPropLock['prop.unlocked'] }));

  // Flutter ARB round-trip, rejection and the shared boundaries.
  const arbIn = JSON.stringify({
    '@@locale': 'he',
    'arb.title': 'My App ✓',
    '@arb.title': { description: 'metadata ignored' },
    'arb.multi': 'line1\nline2',
    'arb.simple': 'Total: {amount}',
  });
  const impArb = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: arbIn } });
  check('ARB import accepted (metadata ignored)', impArb.status === 201 && impArb.json.translationsUpserted === 3, JSON.stringify(impArb.json));
  const arbLocaleProbe = {arb:JSON.stringify({'@@locale':'en','arb.title':'Do not replace','arb.wrong.locale':'Do not add'})};
  const arbBeforeLocaleProbe = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const arbBeforeLocaleRuns = (await call(`${P}/imports`,{token:at})).json;
  const arbWrongLocalePreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:arbLocaleProbe});
  const arbWrongLocaleWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:arbLocaleProbe});
  check('ARB declared locale mismatch blocks preview and import without writes or history',
    [arbWrongLocalePreview,arbWrongLocaleWrite].every(r=>r.status===400&&r.json?.code==='ARB_LOCALE_REJECTED'&&String(r.json?.message).includes('does not match the import locale')) &&
    JSON.stringify((await call(`${P}/export/he?flat=true`,{token:at})).json)===JSON.stringify(arbBeforeLocaleProbe) &&
    JSON.stringify((await call(`${P}/imports`,{token:at})).json)===JSON.stringify(arbBeforeLocaleRuns));
  const arbRes = await fetch(`${API}${P}/export/he/arb`, { headers: { Authorization: `Bearer ${at}` } });
  const arbOut = await arbRes.text();
  check('ARB export content-type and @@locale', (arbRes.headers.get('content-type') || '').includes('arb+json') && JSON.parse(arbOut)['@@locale'] === 'he', arbRes.headers.get('content-type') ?? '');
  const arbReservedProject = (await call('/projects',{token:at,method:'POST',body:{name:'ARB reserved names',slug:'arb-reserved-names',locales:['en','he']}})).json;
  const arbReservedPath = `/projects/${arbReservedProject.id}`;
  await call(`${arbReservedPath}/import/en`,{token:at,method:'POST',body:{entries:{'supportLabel':'Export this'}}});
  const arbExportFixture = async path => fetch(`${API}${arbReservedPath}${path}`,{headers:{Authorization:`Bearer ${at}`}});
  const arbReservedPrefixOnly = await call(`${arbReservedPath}/import/he`,{token:at,method:'POST',body:{entries:{'@privateFixture':'Keep saved wording'}}});
  const arbReservedPrefix = await arbExportFixture('/export/he/arb');
  await call(`${arbReservedPath}/import/he`,{token:at,method:'POST',body:{entries:{'@@locale':'A translation, not metadata'}}});
  const arbReservedLocale = await arbExportFixture('/export/he/arb');
  const arbReservedZip = await arbExportFixture('/export-bundle/arb');
  for (const [label,response] of [['@ prefix',arbReservedPrefix],['@@locale',arbReservedLocale],['ZIP',arbReservedZip]]) {
    const text = await response.text();
    check(`ARB export rejects reserved names without a partial file (${label})`, arbReservedPrefixOnly.status===201 && response.status===422 &&
      /ARB_RESERVED_KEY/.test(text) && /metadata/.test(text) && /JSON/.test(text) && !/@privateFixture|Keep saved wording|A translation, not metadata/.test(text) &&
      !(response.headers.get('content-disposition')??'').includes('attachment'));
  }
  const arbReservedEn = await arbExportFixture('/export/en/arb');
  const arbReservedHeJson = (await call(`${arbReservedPath}/export/he?flat=true`,{token:at})).json;
  check('ARB reserved names do not block another locale or change data available to JSON export',
    arbReservedEn.status===200 && (await arbReservedEn.json())['supportLabel']==='Export this' &&
    arbReservedHeJson['@privateFixture']==='Keep saved wording' && arbReservedHeJson['@@locale']==='A translation, not metadata');
  const arbParsed = JSON.parse(arbOut);
  check('ARB export carries the entries', arbParsed['arb.title'] === 'My App ✓' && arbParsed['arb.multi'] === 'line1\nline2' && arbParsed['arb.simple'] === 'Total: {amount}');
  const arbRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: arbOut } });
  check('ARB export-import roundtrip stable', arbRound.status === 201 && arbRound.json.unchangedSkipped >= 3, JSON.stringify(arbRound.json));
  // ICU plural subset: a value that is exactly one narrow plural message
  // imports as a plural key; out-of-subset ICU stays rejected.
  const arbPlural = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.plural': '{count, plural, one {# apple} other {# apples}}' }) } });
  check('ARB in-subset ICU plural import accepted', arbPlural.status === 201, `${arbPlural.status} ${JSON.stringify(arbPlural.json)}`);
  const arbKeys = (await call(`${P}/keys`, { token: at })).json;
  const arbPluralKey = arbKeys.find((k) => k.name === 'arb.plural');
  check('ARB ICU import upgrades isPlural and writes forms', arbPluralKey?.isPlural === true && JSON.stringify(arbPluralKey?.translations.find((t) => t.localeCode === 'he')?.pluralForms) === JSON.stringify({ one: '# apple', other: '# apples' }), JSON.stringify(arbPluralKey?.translations.find((t) => t.localeCode === 'he')?.pluralForms));
  check('ARB ICU import sets plain value to the other form', arbPluralKey?.translations.find((t) => t.localeCode === 'he')?.value === '# apples');
  const arbOut2 = JSON.parse(await (await fetch(`${API}${P}/export/he/arb`, { headers: { Authorization: `Bearer ${at}` } })).text());
  check('ARB export emits an ICU message for plural keys with forms', arbOut2['arb.plural'] === '{count, plural, one {# apple} other {# apples}}', arbOut2['arb.plural'] ?? '');
  const arbRound2 = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify(arbOut2) } });
  check('ARB plural export -> import roundtrips (own output re-imports)', arbRound2.status === 201 && arbRound2.json.keysCreated === 0 && arbRound2.json.failed === 0, JSON.stringify(arbRound2.json));
  const arbSelect = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.gender': '{g, select, male {he} other {they}}', 'arb.ok': 'should not land' }) } });
  const arbAfterSelect = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('ARB ICU select rejected (400) and leaves keys unchanged', arbSelect.status === 400 && arbAfterSelect['arb.ok'] === undefined && arbAfterSelect['arb.gender'] === undefined, String(arbSelect.status));
  const arbOffset = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.off': '{n, plural, offset:1 one {# apple} other {# apples}}' }) } });
  check('ARB plural with offset rejected (400)', arbOffset.status === 400, String(arbOffset.status));
  const arbExact = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.exact': '{n, plural, =0 {none} other {# apples}}' }) } });
  check('ARB plural with exact-value selector rejected (400)', arbExact.status === 400, String(arbExact.status));
  const arbNested = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.nested': '{n, plural, other {{g, select, male {he} other {they}} apples}}' }) } });
  check('ARB plural with nested message rejected (400)', arbNested.status === 400, String(arbNested.status));
  const arbMixed = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.mixed': 'You have {count, plural, one {# apple} other {# apples}}' }) } });
  check('ARB mixed text-plus-message rejected (400)', arbMixed.status === 400, String(arbMixed.status));
  const arbDuplicateBefore = (await call(`${P}/export/he?flat=true`,{token:at})).json;
  const arbDuplicateRuns = (await call(`${P}/imports`,{token:at})).json;
  const arbDuplicateBody={arb:String.raw`{"arb.title":"Do not replace","arb.titl\u0065":"Do not choose either"}`};
  const arbDuplicatePreview = await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:arbDuplicateBody});
  const arbDuplicateWrite = await call(`${P}/import/he`,{token:at,method:'POST',body:arbDuplicateBody});
  check('ARB duplicate decoded keys reject the upload and create no history',
    [arbDuplicatePreview,arbDuplicateWrite].every(r=>r.status===400&&r.json?.code==='ARB_CATALOG_REJECTED'&&String(r.json?.message).includes('duplicate top-level names')) &&
    JSON.stringify((await call(`${P}/export/he?flat=true`,{token:at})).json)===JSON.stringify(arbDuplicateBefore) &&
    JSON.stringify((await call(`${P}/imports`,{token:at})).json)===JSON.stringify(arbDuplicateRuns));
  const arbQuote = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.brace': "{n, plural, other {literal '{ brace}}" }) } });
  check('ARB ICU quoting for literal braces imports unescaped', arbQuote.status === 201 && (await call(`${P}/keys`, { token: at })).json.find((k) => k.name === 'arb.brace')?.translations.find((t) => t.localeCode === 'he')?.pluralForms?.other === 'literal { brace', `${arbQuote.status} ${JSON.stringify(arbQuote.json)}`);
  const arbBraceOut = JSON.parse(await (await fetch(`${API}${P}/export/he/arb`, { headers: { Authorization: `Bearer ${at}` } })).text());
  check('ARB export escapes literal braces so output re-imports', arbBraceOut['arb.brace'] === "{count, plural, other {literal '{ brace}}", arbBraceOut['arb.brace'] ?? '');
  const arbNonString = await call(`${P}/import/he`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.num': 3 }) } });
  check('ARB non-string value rejected (400)', arbNonString.status === 400, String(arbNonString.status));

  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'arb-branch' } });
  const impArbBr = await call(`${P}/import/en?branch=arb-branch`, { token: at, method: 'POST', body: { arb: JSON.stringify({ 'arb.branchonly': 'branch value' }) } });
  check('ARB import scopes to the named branch', impArbBr.status === 201, JSON.stringify(impArbBr.json));
  const mainAfterArbBr = await (await fetch(`${API}${P}/export/en?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const brAfterArbBr = await (await fetch(`${API}${P}/export/en?flat=true&branch=arb-branch`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('ARB branch import invisible on main, present on the branch', mainAfterArbBr['arb.branchonly'] === undefined && brAfterArbBr['arb.branchonly'] === 'branch value');
  const brArbOut = JSON.parse(await (await fetch(`${API}${P}/export/en/arb?branch=arb-branch`, { headers: { Authorization: `Bearer ${at}` } })).text());
  check('ARB export reads the named branch', brArbOut['arb.branchonly'] === 'branch value');

  const cArbEn = await call(`${P}/import/en`, { token: ct, method: 'POST', body: { arb: JSON.stringify({ 'arb.denied': 'x' }) } });
  check('ARB import outside the member locale grant denied (403)', cArbEn.status === 403, String(cArbEn.status));
  const cArbHe = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { arb: JSON.stringify({ 'arb.memberok': 'allowed' }) } });
  check('ARB import inside the member locale grant accepted', cArbHe.status === 201, String(cArbHe.status));
  const cArbExport = await fetch(`${API}${P}/export/en/arb`, { headers: { Authorization: `Bearer ${ct}` } });
  check('ARB export not narrowed by locale write grants', cArbExport.status === 200, String(cArbExport.status));

  const keysForArbLock = (await call(`${P}/keys`, { token: at })).json;
  const lockArbKey = keysForArbLock.find((k) => k.name === 'arb.title');
  await call(`${P}/tasks`, { token: at, method: 'POST', body: { title: 'Lock arb.title', lockKeys: true, keyIds: [lockArbKey.id] } });
  const arbLockImp = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { arb: JSON.stringify({ 'arb.title': 'changed under lock', 'arb.unlocked': 'lands' }) } });
  check('ARB import skips the locked key and reports it', arbLockImp.status === 201 && arbLockImp.json.failed === 1 && arbLockImp.json.translationsUpserted === 1, JSON.stringify(arbLockImp.json));
  const heAfterArbLock = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('ARB locked key keeps its value, unlocked key imported', heAfterArbLock['arb.title'] === 'My App ✓' && heAfterArbLock['arb.unlocked'] === 'lands', JSON.stringify({ title: heAfterArbLock['arb.title'], unlocked: heAfterArbLock['arb.unlocked'] }));

  // YAML (Rails-style subset) round-trip, rejection and the shared boundaries.
  const yamlIn = [
    '# fixture comment',
    '"yaml":',
    '  "title": "My App ✓"',
    '  "multi": "line1\\nline2"',
    'plain: plain value # trailing comment',
    '',
  ].join('\n');
  const impYaml = await call(`${P}/import/he`, { token: at, method: 'POST', body: { yaml: yamlIn } });
  check('YAML import accepted (nested + plain)', impYaml.status === 201 && impYaml.json.translationsUpserted === 3, JSON.stringify(impYaml.json));
  const heAfterYaml = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('YAML nested keys flatten with dots, escapes decode', heAfterYaml['yaml.title'] === 'My App ✓' && heAfterYaml['yaml.multi'] === 'line1\nline2' && heAfterYaml['plain'] === 'plain value', JSON.stringify({ t: heAfterYaml['yaml.title'], p: heAfterYaml['plain'] }));
  const yamlRes = await fetch(`${API}${P}/export/he/yaml`, { headers: { Authorization: `Bearer ${at}` } });
  const yamlOut = await yamlRes.text();
  check('YAML export content-type', (yamlRes.headers.get('content-type') || '').includes('yaml'), yamlRes.headers.get('content-type') ?? '');
  check('YAML export nests dotted keys quoted', yamlOut.includes('"yaml":') && yamlOut.includes('"title": "My App ✓"') && yamlOut.includes('"multi": "line1\\nline2"'), yamlOut.split('\n').find((l) => l.includes('yaml.title') || l.includes('"yaml"')) ?? '');
  const yamlRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { yaml: yamlOut } });
  check('YAML export-import roundtrip stable', yamlRound.status === 201 && yamlRound.json.unchangedSkipped >= 3, JSON.stringify(yamlRound.json));
  check('YAML export wraps in the target locale root', yamlOut.startsWith('# open-locale export\nhe:\n'), yamlOut.split('\n').slice(0, 2).join('|'));
  const yamlEscapesProject = (await call('/projects', {token:at,method:'POST',body:{name:'YAML escape fixture',slug:'yaml-escape-fixture',locales:['en','he']}})).json;
  const yamlEscapesPath = `/projects/${yamlEscapesProject.id}`;
  const yamlEscapeDoc = String.raw`"esc\x2Etest": "one\a\Ntwo\Lthree\P\U0001F642\/end"`;
  const importedEscapes = await call(`${yamlEscapesPath}/import/he`, {token:at,method:'POST',body:{yaml:yamlEscapeDoc}});
  const expectedEscapes = 'one\x07\x85two\u2028three\u2029🙂/end';
  const escapeYaml = await (await fetch(`${API}${yamlEscapesPath}/export/he/yaml`,{headers:{Authorization:`Bearer ${at}`}})).text();
  const escapeFlat = (await call(`${yamlEscapesPath}/export/he?flat=true`,{token:at})).json;
  const escapeRound = await call(`${yamlEscapesPath}/import/he?dryRun=true`,{token:at,method:'POST',body:{yaml:escapeYaml}});
  check('YAML standard escapes preserve exact stored text and round-trip without raw control characters',
    importedEscapes.status===201 && escapeFlat['esc.test']===expectedEscapes &&
    !/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u2028\u2029]/.test(escapeYaml) && escapeYaml.includes('🙂') &&
    escapeRound.status===201 && escapeRound.json.dryRun===true && escapeRound.json.translationsUpserted===0,
    JSON.stringify({ importedEscapes, stored: escapeFlat['esc.test'], expected: expectedEscapes, yaml: escapeYaml, escapeRound }));
  const badEscapeYaml = await call(`${yamlEscapesPath}/import/he`,{token:at,method:'POST',body:{yaml:String.raw`"esc.test": "\U00110000"`}});
  check('YAML rejects out-of-range Unicode escapes without changing stored text', badEscapeYaml.status===400 &&
    (await call(`${yamlEscapesPath}/export/he?flat=true`,{token:at})).json['esc.test']===expectedEscapes);
  const railsImp = await call(`${P}/import/he`, { token: at, method: 'POST', body: { yaml: 'he:\n  "rails":\n    "hello": "Shalom ✓"\n' } });
  const heAfterRails = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('YAML locale root stripped on import (rails.hello, not he.rails.hello)', railsImp.status === 201 && heAfterRails['rails.hello'] === 'Shalom ✓' && heAfterRails['he.rails.hello'] === undefined, JSON.stringify(railsImp.json));
  const wrongBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const wrongLoc = await call(`${P}/import/he`, { token: at, method: 'POST', body: { yaml: 'en:\n  wrong: x\n' } });
  const wrongAfter = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('YAML root naming a different locale rejected (400), keys unchanged', wrongLoc.status === 400 && JSON.stringify(wrongBefore) === JSON.stringify(wrongAfter) && wrongAfter['en.wrong'] === undefined && wrongAfter['wrong'] === undefined, String(wrongLoc.status));
  await call(`${P}/import/he`, { token: at, method: 'POST', body: { entries: { pref: 'parent', 'pref.child': 'kid' } } });
  const prefOut = await (await fetch(`${API}${P}/export/he/yaml`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('YAML export falls back to a flat map on prefix collision', prefOut.includes('(flat: a key is a dot-prefix of another)') && prefOut.includes('"pref.child": "kid"'), prefOut.split('\n').slice(0, 2).join('|'));
  const prefRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { yaml: prefOut } });
  check('YAML flat fallback roundtrips prefix-collision keys unchanged', prefRound.status === 201 && prefRound.json.translationsUpserted === 0 && prefRound.json.unchangedSkipped >= 2, JSON.stringify(prefRound.json));
  const dotBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const dotNest = await call(`${P}/import/he`, { token: at, method: 'POST', body: { yaml: '"zzn.b": 1\nzzn:\n  b: 2\n' } });
  const dotAfter = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('YAML literal-dot vs nested collision rejected (400), keys unchanged', dotNest.status === 400 && JSON.stringify(dotBefore) === JSON.stringify(dotAfter) && dotAfter['zzn.b'] === undefined, String(dotNest.status));
  const yamlBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const yamlList = await call(`${P}/import/he`, { token: at, method: 'POST', body: { yaml: 'yaml.list:\n  - item\n\nyaml.ok: should not land\n' } });
  const yamlAfterList = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('YAML list rejected (400) and leaves keys unchanged', yamlList.status === 400 && JSON.stringify(yamlBefore) === JSON.stringify(yamlAfterList) && yamlAfterList['yaml.ok'] === undefined, String(yamlList.status));
  const yamlAnchor = await call(`${P}/import/he`, { token: at, method: 'POST', body: { yaml: 'a: &anc v\nb: *anc\n' } });
  check('YAML anchor/alias rejected (400)', yamlAnchor.status === 400, String(yamlAnchor.status));

  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'yaml-branch' } });
  const impYamlBr = await call(`${P}/import/en?branch=yaml-branch`, { token: at, method: 'POST', body: { yaml: 'yaml:\n  branchonly: branch value\n' } });
  check('YAML import scopes to the named branch', impYamlBr.status === 201, JSON.stringify(impYamlBr.json));
  const mainAfterYamlBr = await (await fetch(`${API}${P}/export/en?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const brAfterYamlBr = await (await fetch(`${API}${P}/export/en?flat=true&branch=yaml-branch`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('YAML branch import invisible on main, present on the branch', mainAfterYamlBr['yaml.branchonly'] === undefined && brAfterYamlBr['yaml.branchonly'] === 'branch value');
  const brYamlOut = await (await fetch(`${API}${P}/export/en/yaml?branch=yaml-branch`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('YAML export reads the named branch', brYamlOut.includes('"branchonly": "branch value"'));

  const cYamlEn = await call(`${P}/import/en`, { token: ct, method: 'POST', body: { yaml: 'yaml:\n  denied: x\n' } });
  check('YAML import outside the member locale grant denied (403)', cYamlEn.status === 403, String(cYamlEn.status));
  const cYamlHe = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { yaml: 'yaml:\n  memberok: allowed\n' } });
  check('YAML import inside the member locale grant accepted', cYamlHe.status === 201, String(cYamlHe.status));
  const cYamlExport = await fetch(`${API}${P}/export/en/yaml`, { headers: { Authorization: `Bearer ${ct}` } });
  check('YAML export not narrowed by locale write grants', cYamlExport.status === 200, String(cYamlExport.status));

  const keysForYamlLock = (await call(`${P}/keys`, { token: at })).json;
  const lockYamlKey = keysForYamlLock.find((k) => k.name === 'yaml.title');
  await call(`${P}/tasks`, { token: at, method: 'POST', body: { title: 'Lock yaml.title', lockKeys: true, keyIds: [lockYamlKey.id] } });
  const yamlLockImp = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { yaml: 'yaml:\n  title: changed under lock\n  unlocked: lands\n' } });
  check('YAML import skips the locked key and reports it', yamlLockImp.status === 201 && yamlLockImp.json.failed === 1 && yamlLockImp.json.translationsUpserted === 1, JSON.stringify(yamlLockImp.json));
  const heAfterYamlLock = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('YAML locked key keeps its value, unlocked key imported', heAfterYamlLock['yaml.title'] === 'My App ✓' && heAfterYamlLock['yaml.unlocked'] === 'lands', JSON.stringify({ title: heAfterYamlLock['yaml.title'], unlocked: heAfterYamlLock['yaml.unlocked'] }));

  // --- RESX (.NET XML resources) ---
  const cdataProject = (await call('/projects', { token: at, method: 'POST', body: {name:'RESX CDATA',slug:'resx-cdata',locales:['en']} })).json;
  const cdataScope = `/projects/${cdataProject.id}`;
  const cdataText = '<root><data name="cdata.key"><value>prefix &amp; <![CDATA[<&amp;\r\n</value>]]> &lt;end&gt;</value></data></root>';
  const cdataPreview = await call(`${cdataScope}/import/en?dryRun=true`,{token:at,method:'POST',body:{resx:cdataText}});
  const cdataBefore = await call(`${cdataScope}/export/en?flat=true`,{token:at});
  const cdataWrite = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:{resx:cdataText}});
  const cdataStored = await call(`${cdataScope}/export/en?flat=true`,{token:at});
  check('RESX preview and import agree on literal CDATA without exposing content as markup',cdataPreview.json?.translationsUpserted===1 &&
    cdataBefore.json?.['cdata.key']===undefined && cdataWrite.json?.translationsUpserted===1 &&
    cdataStored.json?.['cdata.key']==='prefix & <&amp;\n</value> <end>');
  const cdataExport = await fetch(`${API}${cdataScope}/export/en/resx`,{headers:exportHeaders}).then(r=>r.text());
  const cdataRound = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:{resx:cdataExport}});
  check('RESX CDATA values export as ordinary escaped XML and reimport unchanged',
    !cdataExport.includes('<![CDATA[')&&cdataExport.includes('&lt;&amp;amp;')&&cdataRound.json?.unchangedSkipped===1);
  const misplacedCdata = await call(`${cdataScope}/import/en`,{token:at,method:'POST',
    body:{resx:'<root><![CDATA[ignored]]><data name="new.key"><value>must not be saved</value></data></root>'}});
  const afterMisplaced = await call(`${cdataScope}/export/en?flat=true`,{token:at});
  check('RESX rejects CDATA at the document root without replacing saved data',misplacedCdata.status===400&&
    JSON.stringify(afterMisplaced.json)===JSON.stringify(cdataStored.json));
  for (const [format, wrap] of [
    ['resx',value=>`<root><data name="cdata.key"><value>${value}</value></data></root>`],
    ['xliff',value=>`<xliff><trans-unit id="cdata.key"><source>s</source><target>${value}</target></trans-unit></xliff>`],
    ['xml',value=>`<resources><string name="cdata.key">${value}</string></resources>`],
  ]) {
    const beforeRuns = (await call(`${cdataScope}/imports`,{token:at})).json;
    const preview = await call(`${cdataScope}/import/en?dryRun=true`,{token:at,method:'POST',body:{[format]:wrap('Invalid ]]> text')}});
    const write = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:{[format]:wrap('Invalid ]]> text')}});
    const after = await call(`${cdataScope}/export/en?flat=true`,{token:at});
    const afterRuns = (await call(`${cdataScope}/imports`,{token:at})).json;
    check(`${format} bare CDATA closing token rejects preview and import without writes or history`,
      preview.status===400 && write.status===400 && JSON.stringify(after.json)===JSON.stringify(cdataStored.json) &&
      JSON.stringify(afterRuns)===JSON.stringify(beforeRuns));
  }
  const resxWithNote = {resx:'<root><data name="commented"><value>  Saved &amp; exact  </value>' +
    '<comment><![CDATA[Guidance about <value> & terminology]]></comment></data></root>'};
  const notePreviewResx = await call(`${cdataScope}/import/en?dryRun=true`,{token:at,method:'POST',body:resxWithNote});
  const noNoteWrite = (await call(`${cdataScope}/export/en?flat=true`,{token:at})).json;
  const noteWriteResx = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:resxWithNote});
  const noteSavedResx = (await call(`${cdataScope}/export/en?flat=true`,{token:at})).json;
  const noteResxExport = await fetch(`${API}${cdataScope}/export/en/resx`,{headers:exportHeaders}).then(r=>r.text());
  check('RESX accepts CDATA in a direct translator comment without storing it or changing value whitespace',
    [notePreviewResx,noteWriteResx].every(r=>r.status===201&&r.json?.translationsUpserted===1) &&
    !Object.hasOwn(noNoteWrite,'commented') && noteSavedResx.commented==='  Saved & exact  ' && !noteResxExport.includes('terminology'));
  const invalidNoteResx = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:{resx:
    '<root><data name="commented"><value>Do not overwrite</value></data>' +
    '<data name="invalid"><value>Do not add</value><comment><b>Not text</b></comment></data></root>'}});
  const afterResxInvalidNote = (await call(`${cdataScope}/export/en?flat=true`,{token:at})).json;
  check('RESX invalid translator comments reject the import without partially applying earlier rows',
    invalidNoteResx.status===400 && JSON.stringify(afterResxInvalidNote)===JSON.stringify(noteSavedResx));
  {
    const resx = '<root><metadata name="design.note"><value><![CDATA[Printer <format> & size]]></value>' +
      '<comment><![CDATA[Translator note]]></comment></metadata>' +
      '<data name="metadata.string"><value>  Save  </value></data></root>';
    const read = () => call(`${cdataScope}/export/en?flat=true`, {token:at});
    const preview = await call(`${cdataScope}/import/en?dryRun=true`,{token:at,method:'POST',body:{resx}});
    const write = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:{resx}});
    const snapshot = await read();
    const fetched = await fetch(`${API}${cdataScope}/export/en/resx`,{headers:exportHeaders});
    const out = await fetched.text();
    check('RESX accepts CDATA in direct metadata without storing or exporting that annotation',
      [preview,write].every(r=>r.status===201&&r.json?.translationsUpserted===1) && snapshot.status===200 &&
      snapshot.json?.['metadata.string']==='  Save  '&&!Object.hasOwn(snapshot.json,'design.note')&&
      fetched.ok&&!out.includes('Printer')&&!out.includes('Translator note'),JSON.stringify(write.json));
    const misplaced = resx.replace('<value><![CDATA[Printer <format> & size]]></value>', '<![CDATA[Outside the value]]>')
      .replace('  Save  ', 'Do not write');
    const bad = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:{resx:misplaced}});
    const after = await read();
    check('RESX still rejects CDATA outside direct metadata value or comment before saving',
      bad.status===400&&bad.json?.code==='RESX_CATALOG_REJECTED'&&after.status===200&&
      JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(bad.json));
  }
  {
    const resx = '<root><resheader name="version"><value><![CDATA[2.0]]></value></resheader>' +
      '<data name="header.string"><value>  Save  </value></data></root>';
    const read = () => call(`${cdataScope}/export/en?flat=true`, {token:at});
    const preview = await call(`${cdataScope}/import/en?dryRun=true`,{token:at,method:'POST',body:{resx}});
    const write = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:{resx}});
    const snapshot = await read();
    const fetched = await fetch(`${API}${cdataScope}/export/en/resx`,{headers:exportHeaders});
    const out = await fetched.text();
    check('RESX accepts CDATA in a resource header without importing it as a translation',
      [preview,write].every(r=>r.status===201&&r.json?.translationsUpserted===1)&&snapshot.status===200&&
      snapshot.json?.['header.string']==='  Save  '&&!Object.hasOwn(snapshot.json,'version')&&
      fetched.ok&&out.includes('<resheader name="version"><value>2.0</value></resheader>')&&!out.includes('<![CDATA['),JSON.stringify(write.json));
    const misplaced = resx.replace('<value><![CDATA[2.0]]></value>', '<![CDATA[2.0]]>').replace('  Save  ','Do not write');
    const bad = await call(`${cdataScope}/import/en`,{token:at,method:'POST',body:{resx:misplaced}});
    const after = await read();
    check('RESX still rejects CDATA directly in the header container before writing',
      bad.status===400&&bad.json?.code==='RESX_CATALOG_REJECTED'&&after.status===200&&
      JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(bad.json));
  }
  const resxImp = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: '<root><data name="resx.title" xml:space="preserve"><value>My App ✓</value></data><data name="resx.chars"><value>A &amp; B &lt;C&gt;</value></data></root>' } });
  check('RESX import lands values with unescaping', resxImp.status === 201 && resxImp.json.translationsUpserted === 2, JSON.stringify(resxImp.json));
  const heAfterResx = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('RESX imported values readable', heAfterResx['resx.title'] === 'My App ✓' && heAfterResx['resx.chars'] === 'A & B <C>', JSON.stringify({ t: heAfterResx['resx.title'], c: heAfterResx['resx.chars'] }));
  const resxOut = await (await fetch(`${API}${P}/export/he/resx`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('RESX export has resheaders, xml:space and escaped values', resxOut.includes('<root>') && resxOut.includes('<resheader name="resmimetype">') && resxOut.includes('<data name="resx.chars" xml:space="preserve">') && resxOut.includes('<value>A &amp; B &lt;C&gt;</value>'), resxOut.split('\n').find((l) => l.includes('resx.chars')) ?? '');
  const resxRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: resxOut } });
  check('RESX export -> import roundtrips unchanged', resxRound.status === 201 && resxRound.json.translationsUpserted === 0 && resxRound.json.unchangedSkipped >= 2, JSON.stringify(resxRound.json));
  const multilineResx = (value) => `<root><data name="resx.eol" xml:space="preserve"><value>${value}</value></data></root>`;
  const resxMixed = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: multilineResx('  a\r\nb\rc&#13;d  ') } });
  const resxStored = await call(`${P}/export/he?flat=true`, { token: at });
  check('RESX stores literal line endings as LF and keeps escaped carriage returns and spaces', resxMixed.status === 201 &&
    resxStored.status === 200 && resxStored.json['resx.eol'] === '  a\nb\nc\rd  ');
  const resxLf = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { resx: multilineResx('  a\nb\nc&#13;d  ') } });
  check('RESX LF-only preview finds the mixed-line-ending import unchanged', resxLf.status === 201 &&
    resxLf.json?.translationsUpserted === 0 && resxLf.json?.unchangedSkipped === 1);
  const resxModeFixture=(scope,mode)=>('<root><data name="resx.title"><value>Never replace</value></data>'+
    '<data name="resx.whitespace-sibling"><value>Never create</value></data></root>').replace(`<${scope}`,`<${scope} xml:space="${mode}"`);
  const resxModeState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async path=>(await call(`${P}/${path}`,{token:at})).json)));
  const beforeResxMode=await resxModeState();
  for(const scope of ['root','data','value']){
    const results=[];
    for(const query of ['?dryRun=true','']) results.push(await call(`${P}/import/he${query}`,{token:at,method:'POST',body:{resx:resxModeFixture(scope,'private-mode')}}));
    check(`RESX rejects unsupported ${scope} whitespace modes before preview or write`,results.every(r=>r.status===400&&
      r.json?.code==='RESX_WHITESPACE_MODE_REJECTED'&&r.json?.message==='RESX xml:space must be default or preserve, or omitted.')&&
      await resxModeState()===beforeResxMode);
  }
  const correctedResxMode=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body:{resx:resxModeFixture('value','def&#97;ult')}});
  check('RESX preview accepts a corrected XML-decoded mode without changing server state',correctedResxMode.status===201 &&
    correctedResxMode.json?.translationsUpserted===2&&await resxModeState()===beforeResxMode);
  const resxBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const resxTyped = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: '<root><data name="resx.bin" type="System.Drawing.Bitmap, System.Drawing"><value>QkFTRTY0</value></data></root>' } });
  const resxAfterTyped = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('RESX skips a typed resource as non-translatable and leaves keys unchanged', resxTyped.status === 201 &&
    resxTyped.json.nonTranslatableSkipped === 1 && JSON.stringify(resxBefore) === JSON.stringify(resxAfterTyped) && resxAfterTyped['resx.bin'] === undefined,
    JSON.stringify(resxTyped.json));
  const resxDup = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: '<root><data name="resx.title"><value>1</value></data><data name="resx.title"><value>2</value></data></root>' } });
  check('RESX duplicate name rejected (400)', resxDup.status === 400, String(resxDup.status));
  const resxMeta = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: '<root><metadata><value name="resx.m">v</value></metadata></root>' } });
  check('RESX ignores a metadata section and writes nothing', resxMeta.status === 201 &&
    resxMeta.json.translationsUpserted === 0 && resxMeta.json.keysCreated === 0, JSON.stringify(resxMeta.json));
  const beforeEmptyResxSections = await call(`${P}/export/he?flat=true`,{token:at});
  const beforeEmptyResxRuns = await call(`${P}/imports`,{token:at});
  for (const name of ['metadata','assembly']) {
    const body={resx:`<root><data name="resx.title"><value>Do not replace</value></data><${name}/></root>`};
    const preview=await call(`${P}/import/he?dryRun=true`,{token:at,method:'POST',body});
    check(`RESX preview ignores a self-closing ${name} section and keeps the row`,
      preview.status===201 && preview.json?.translationsUpserted===1 &&
      JSON.stringify((await call(`${P}/export/he?flat=true`,{token:at})).json)===JSON.stringify(beforeEmptyResxSections.json) &&
      JSON.stringify((await call(`${P}/imports`,{token:at})).json)===JSON.stringify(beforeEmptyResxRuns.json), JSON.stringify(preview.json));
  }

  const resxDtd = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: '<!DOCTYPE root [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]><root><data name="resx.xxe"><value>&xxe;</value></data></root>' } });
  const resxAfterDtd = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('RESX DOCTYPE/ENTITY declaration rejected (400) and leaves keys unchanged', resxDtd.status === 400 && JSON.stringify(resxAfterTyped) === JSON.stringify(resxAfterDtd) && resxAfterDtd['resx.xxe'] === undefined, String(resxDtd.status));
  const resxEnt = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: '<root><data name="resx.ent"><value>a &custom; b</value></data></root>' } });
  check('RESX unknown entity reference rejected (400)', resxEnt.status === 400, String(resxEnt.status));
  const resxUnknownName = {resx:'<root><data name="resx.title"><value>&constructor;</value></data></root>'};
  const resxUnknownPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:resxUnknownName});
  const resxUnknownWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:resxUnknownName});
  const resxAfterUnknown = (await call(`${P}/export/he`, {token:at})).json;
  check('RESX inherited-name unknown entity rejects preview and import without changing stored values',
    resxUnknownPreview.status === 400 && resxUnknownWrite.status === 400 && JSON.stringify(resxAfterUnknown) === JSON.stringify(resxAfterDtd));
  const resxNum = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: '<root><data name="resx.num"><value>&#0;</value></data></root>' } });
  check('RESX forbidden numeric character reference rejected (400)', resxNum.status === 400, String(resxNum.status));
  const resxNs = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx: '<root xmlns="urn:x"><data name="resx.ns"><value>v</value></data></root>' } });
  check('RESX namespaced root rejected (400)', resxNs.status === 400, String(resxNs.status));
  // --- POT (gettext template) ---
  const potImp = await call(`${P}/import/he`, { token: at, method: 'POST', body: { pot: 'msgid "pot.title"\nmsgstr ""\n\nmsgid "pot.chars"\nmsgstr ""' } });
  check('POT import creates keys with empty translations', potImp.status === 201 && potImp.json.keysCreated === 2, JSON.stringify(potImp.json));
  const potJson = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('POT-imported keys hold empty values in the flat export', potJson['pot.title'] === '' && potJson['pot.chars'] === '', JSON.stringify(potJson['pot.title']));
  const potOut = await (await fetch(`${API}${P}/export/he/pot`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('POT export declares UTF-8 without treating a header as a translation entry',
    potOut.includes(String.raw`"Content-Type: text/plain; charset=UTF-8\n"`) && !potOut.includes('Plural-Forms:'));
  check('POT export emits every msgid with msgstr empty, blanking translated keys too', potOut.includes('msgid "pot.title"\nmsgstr ""') && potOut.includes('msgid "resx.title"\nmsgstr ""') && potOut.includes('translation template (POT)') && !/msgstr "[^"]/.test(potOut), potOut.split('\n').find((l) => l.includes('pot.title')) ?? '');
  // Roundtrip into a fresh empty branch: a template import writes empty values, so it must not touch main.
  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'pot-round' } });
  const potRound = await call(`${P}/import/he?branch=pot-round`, { token: at, method: 'POST', body: { pot: potOut } });
  const heAfterPotRound = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('POT export -> import roundtrips into an empty branch without touching main', potRound.status === 201 && potRound.json.keysCreated >= 2 && heAfterPotRound['resx.title'] === 'My App ✓', JSON.stringify(potRound.json));
  const potPlural = await call(`${P}/import/he`, { token: at, method: 'POST', body: { pot: 'msgid "p"\nmsgid_plural "ps"\nmsgstr[0] ""\nmsgstr[1] ""' } });
  const potAfterPlural = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('POT plural entry rejected (400) and leaves keys unchanged', potPlural.status === 400 && JSON.stringify(heAfterPotRound) === JSON.stringify(potAfterPlural) && potAfterPlural['p'] === undefined, String(potPlural.status));
  const potPreserve = await call(`${P}/import/he`, { token: at, method: 'POST', body: { pot: 'msgid "resx.title"\nmsgstr ""\n\nmsgid "pot.fresh"\nmsgstr ""' } });
  const heAfterPreserve = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('POT blank template entries never erase existing translations', potPreserve.status === 201 && potPreserve.json.translationsUpserted === 1 && potPreserve.json.unchangedSkipped === 1 && heAfterPreserve['resx.title'] === 'My App ✓' && heAfterPreserve['pot.fresh'] === '', JSON.stringify(potPreserve.json));

  const potMember = await call(`${P}/import/en`, { token: ct, method: 'POST', body: { pot: 'msgid "pot.member"\nmsgstr ""' } });
  check('POT import outside the member locale grant denied (403)', potMember.status === 403, String(potMember.status));
  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'pot-branch' } });
  const impPotBr = await call(`${P}/import/en?branch=pot-branch`, { token: at, method: 'POST', body: { pot: 'msgid "pot.branchonly"\nmsgstr ""' } });
  const mainAfterPotBr = await (await fetch(`${API}${P}/export/en?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('POT import scopes to the named branch', impPotBr.status === 201 && mainAfterPotBr['pot.branchonly'] === undefined, String(impPotBr.status));
  const potBrOut = await (await fetch(`${API}${P}/export/en/pot?branch=pot-branch`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('POT export reads the named branch', potBrOut.includes('msgid "pot.branchonly"') && !/msgstr "[^"]/.test(potBrOut), potBrOut.split('\n').find((l) => l.includes('branchonly')) ?? '');

  const resxDry = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { resx: resxOut } });
  check('RESX import previews through dry-run without writing', resxDry.status === 201 && resxDry.json.dryRun === true && resxDry.json.unchangedSkipped >= 2, JSON.stringify(resxDry.json));

  const cResxEn = await call(`${P}/import/en`, { token: ct, method: 'POST', body: { resx: '<root><data name="resx.denied"><value>x</value></data></root>' } });
  check('RESX import outside the member locale grant denied (403)', cResxEn.status === 403, String(cResxEn.status));
  const cResxHe = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { resx: '<root><data name="resx.memberok"><value>allowed</value></data></root>' } });
  check('RESX import inside the member locale grant accepted', cResxHe.status === 201, String(cResxHe.status));
  const keysForResxLock = (await call(`${P}/keys`, { token: at })).json;
  await call(`${P}/tasks`, { token: at, method: 'POST', body: { title: 'Lock resx.title', lockKeys: true, keyIds: [keysForResxLock.find((k) => k.name === 'resx.title').id] } });
  const resxLockImp = await call(`${P}/import/he`, { token: ct, method: 'POST', body: { resx: '<root><data name="resx.title"><value>changed under lock</value></data><data name="resx.unlocked"><value>lands</value></data></root>' } });
  check('RESX import skips the locked key and reports it', resxLockImp.status === 201 && resxLockImp.json.failed === 1 && resxLockImp.json.translationsUpserted === 1, JSON.stringify(resxLockImp.json));
  const heAfterResxLock = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('RESX locked key keeps its value, unlocked key imported', heAfterResxLock['resx.title'] === 'My App ✓' && heAfterResxLock['resx.unlocked'] === 'lands', JSON.stringify({ t: heAfterResxLock['resx.title'], u: heAfterResxLock['resx.unlocked'] }));

  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'resx-branch' } });
  const impResxBr = await call(`${P}/import/en?branch=resx-branch`, { token: at, method: 'POST', body: { resx: '<root><data name="resx.branchonly"><value>branch value</value></data></root>' } });
  const mainAfterResxBr = await (await fetch(`${API}${P}/export/en?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const brAfterResxBr = await (await fetch(`${API}${P}/export/en?flat=true&branch=resx-branch`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('RESX import scopes to the named branch', impResxBr.status === 201 && mainAfterResxBr['resx.branchonly'] === undefined && brAfterResxBr['resx.branchonly'] === 'branch value', String(impResxBr.status));
  const brResxOut = await (await fetch(`${API}${P}/export/en/resx?branch=resx-branch`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('RESX export reads the named branch', brResxOut.includes('<data name="resx.branchonly" xml:space="preserve">'), '');

  // --- iOS .stringsdict (plural subset: one-level NSStringPluralRuleType) ---
  const sdDoc = '<?xml version="1.0" encoding="UTF-8"?>\n<plist version="1.0">\n<dict>\n    <key>sd.cats</key>\n    <dict>\n      <key>NSStringFormatSpecTypeKey</key>\n      <string>NSStringPluralRuleType</string>\n      <key>one</key>\n      <string>one cat</string>\n      <key>other</key>\n      <string>many cats</string>\n    </dict>\n    <key>sd.few</key>\n    <dict>\n      <key>NSStringFormatSpecTypeKey</key>\n      <string>NSStringPluralRuleType</string>\n      <key>two</key>\n      <string>two dogs</string>\n      <key>other</key>\n      <string>dogs</string>\n    </dict>\n</dict>\n</plist>';
  const sdImp = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: sdDoc } });
  check('stringsdict import accepted', sdImp.status === 201, `${sdImp.status} ${JSON.stringify(sdImp.json)}`);
  const sdKeys = (await call(`${P}/keys`, { token: at })).json;
  const sdFormsOf = (name) => sdKeys.find((k) => k.name === name)?.translations.find((t) => t.localeCode === 'he')?.pluralForms;
  check('stringsdict import upgrades isPlural and writes forms', sdKeys.find((k) => k.name === 'sd.cats')?.isPlural === true && JSON.stringify(sdFormsOf('sd.cats')) === JSON.stringify({ one: 'one cat', other: 'many cats' }) && JSON.stringify(sdFormsOf('sd.few')) === JSON.stringify({ two: 'two dogs', other: 'dogs' }), JSON.stringify(sdFormsOf('sd.cats')));
  const heAfterSd = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('stringsdict import sets plain value to the other form', heAfterSd['sd.cats'] === 'many cats' && heAfterSd['sd.few'] === 'dogs', JSON.stringify({ c: heAfterSd['sd.cats'], f: heAfterSd['sd.few'] }));
  const sdOut = await (await fetch(`${API}${P}/export/he/stringsdict`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('stringsdict export emits plist entries in the documented subset', sdOut.includes('<plist version="1.0">') && sdOut.includes('<key>sd.few</key>') && sdOut.includes('<string>NSStringPluralRuleType</string>') && sdOut.includes('<key>two</key>') && sdOut.includes('<string>two dogs</string>') && !sdOut.includes('<!DOCTYPE'), sdOut.split('\n').find((l) => l.includes('sd.few')) ?? '');
  check('stringsdict HTTP export declares a matching Apple localized format variable',
    /<key>NSStringLocalizedFormatKey<\/key>\s*<string>%#@count@<\/string>\s*<key>count<\/key>\s*<dict>/.test(sdOut));
  const sdRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: sdOut } });
  check('stringsdict export -> import roundtrips (own output re-imports)', sdRound.status === 201 && sdRound.json.keysCreated === 0 && sdRound.json.failed === 0, JSON.stringify(sdRound.json));
  const sdOutEn = await (await fetch(`${API}${P}/export/en/stringsdict`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('stringsdict export omits plural keys without forms in that locale', !sdOutEn.includes('sd.cats') && !sdOutEn.includes('sd.few'), sdOutEn.slice(0, 200));
  const sdNewlines = sdDoc.replace('<key>sd.cats</key>', '<key>sd.newlines</key>')
    .replace('<string>many cats</string>', '<string>first\r\nsecond\rthird&#13;last</string>');
  const sdNewlinesImport = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: sdNewlines } });
  const sdNewlinesJson = await call(`${P}/export/he?flat=true`, { token: at });
  const sdNewlinesOut = await (await fetch(`${API}${P}/export/he/stringsdict`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const sdNewlinesRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: sdNewlinesOut } });
  check('stringsdict normalizes physical line breaks and roundtrips explicit carriage returns',
    sdNewlinesImport.status === 201 && sdNewlinesJson.json?.['sd.newlines'] === 'first\nsecond\nthird\rlast' &&
    sdNewlinesOut.includes('<string>first\nsecond\nthird&#13;last</string>') && sdNewlinesRound.status === 201 &&
    sdNewlinesRound.json?.translationsUpserted === 0 && sdNewlinesRound.json?.failed === 0);
  // The shared decoder must agree with strict validation in attributes and text.
  const paddedRefValue='&#000000000000065; &#x00000000001F600; &amp;#000000000000065;';
  const paddedRefExpected='A 😀 &#000000000000065;';
  const paddedRefId='&#000000000112;added_';
  for (const [format, key, request, plural] of [
    ['Android','padded_android', {xml:`<resources><plurals name="${paddedRefId}android"><item quantity="&#x00000000006F;ther">${paddedRefValue}</item></plurals></resources>`},true],
    ['XLIFF','padded_xliff', {xliff:`<xliff><trans-unit id="${paddedRefId}xliff"><source>Example</source><target>${paddedRefValue}</target></trans-unit></xliff>`},false],
    ['RESX','padded_resx', {resx:`<root><data name="${paddedRefId}resx"><value>${paddedRefValue}</value></data></root>`},false],
    ['stringsdict','padded_stringsdict', {stringsdict:`<plist version="1.0"><dict><key>${paddedRefId}stringsdict</key><dict>`+
      `<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>&#x00000000006F;ther</key>`+
      `<string>${paddedRefValue}</string></dict></dict></plist>`},true],
  ]) {
    const written=await call(`${P}/import/he`,{token:at,method:'POST',body:request});
    const saved=(await call(`${P}/keys`,{token:at})).json.find(k=>k.name===key)?.translations.find(t=>t.localeCode==='he');
    check(`${format} zero-padded references decode in keys and text exactly once`,written.status===201 &&
      written.json?.translationsUpserted===1 && saved?.value===paddedRefExpected && (!plural || saved.pluralForms?.other===paddedRefExpected));
  }
  const sdNoPlist = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: '<dict><key>sd.x</key><dict></dict></dict>' } });
  check('stringsdict without a plist root rejected (400)', sdNoPlist.status === 400, String(sdNoPlist.status));
  const sdTruncated = sdDoc.replace('<key>sd.cats</key>', '<key>sd.truncated</key>').replace('</plist>', '');
  const sdTruncatedImport = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: sdTruncated } });
  const sdAfterTruncated = await call(`${P}/keys`, { token: at });
  check('stringsdict truncated plist rejects without writing keys', sdTruncatedImport.status === 400 && sdTruncatedImport.json?.code === 'IOS_STRINGSDICT_CATALOG_REJECTED' &&
    JSON.stringify(sdTruncatedImport.json).includes('malformed <plist> dictionary') && sdAfterTruncated.status === 200 &&
    !sdAfterTruncated.json.some(k => k.name === 'sd.truncated'));
  const sdDoctype = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: '<!DOCTYPE plist [ <!ENTITY xxe SYSTEM "file:///etc/passwd"> ]>\n<plist version="1.0"><dict></dict></plist>' } });
  check('stringsdict DOCTYPE/entity declaration rejected (400)', sdDoctype.status === 400, String(sdDoctype.status));
  const sdNonPlural = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: '<plist version="1.0"><dict><key>sd.w</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringFormatSpecTypeOther</string><key>other</key><string>x</string></dict></dict></plist>' } });
  check('stringsdict non-plural spec type rejected (400)', sdNonPlural.status === 400, String(sdNonPlural.status));
  const sdWidth = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: '<plist version="1.0"><dict><key>sd.w</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>NSStringVariableWidthRuleType</key><dict></dict><key>other</key><string>x</string></dict></dict></plist>' } });
  check('stringsdict width-variant (unknown dict key) rejected (400)', sdWidth.status === 400, String(sdWidth.status));
  const sdDup = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: '<plist version="1.0"><dict><key>sd.d</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>other</key><string>x</string><key>other</key><string>y</string></dict></dict></plist>' } });
  check('stringsdict duplicate category rejected (400)', sdDup.status === 400, String(sdDup.status));
  const sdNonString = sdDoc.replace('<key>sd.cats</key>', '<key>sd.nonstring</key>')
    .replace('<string>one cat</string>', '<integer>1</integer>')
    .replace('<key>sd.few</key>', '<key>sd.valid-sibling</key>');
  const sdNonStringImport = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stringsdict: sdNonString } });
  const sdAfterNonString = await call(`${P}/keys`, { token: at });
  check('stringsdict non-string plural value rejects before writing any key', sdNonStringImport.status === 400 &&
    JSON.stringify(sdNonStringImport.json).includes('non-string values') && sdAfterNonString.status === 200 &&
    !sdAfterNonString.json.some(k => ['sd.nonstring', 'sd.valid-sibling'].includes(k.name)));
  const sdWrapped = format => ({stringsdict: `<plist version="1.0"><dict><key>sd.wrapped</key><dict>
    <key>NSStringLocalizedFormatKey</key><string>${format}</string><key>files</key><dict>
    <key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>
    <key>NSStringFormatValueTypeKey</key><string>d</string><key>one</key><string>%d file</string>
    <key>other</key><string>%d files</string></dict></dict></dict></plist>`});
  const sdWrappedPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:sdWrapped('%#@files@')});
  const sdBeforeWrapped = (await call(`${P}/keys`,{token:at})).json;
  const sdWrappedWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:sdWrapped('%#@files@')});
  const sdWrappedRow = (await call(`${P}/keys`,{token:at})).json.find(k=>k.name==='sd.wrapped');
  const sdWrappedValue = sdWrappedRow?.translations.find(t=>t.localeCode==='he');
  check('Apple wrapped stringsdict plural previews without writes and imports its one plural rule', sdWrappedPreview.status === 201 &&
    sdWrappedPreview.json?.keysCreated === 1 && !sdBeforeWrapped.some(k=>k.name==='sd.wrapped') && sdWrappedWrite.status === 201 &&
    sdWrappedRow?.isPlural && sdWrappedValue?.pluralForms?.one === '%d file' && sdWrappedValue?.pluralForms?.other === '%d files');
  const sdSpacedTags = {stringsdict:sdWrapped('%#@files@').stringsdict.replace('sd.wrapped','sd.spacedtags')
    .replace(/<(\/?)(dict|key|string)>/g, '<$1$2 \t\n>')};
  const sdSpacedPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:sdSpacedTags});
  const sdSpacedBefore = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const sdSpacedWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:sdSpacedTags});
  const sdSpacedRow = (await call(`${P}/keys`, {token:at})).json.find(k => k.name === 'sd.spacedtags')?.translations.find(t => t.localeCode === 'he');
  check('stringsdict accepts XML whitespace at dictionary and field tag boundaries without changing plurals',
    sdSpacedPreview.status === 201 && sdSpacedPreview.json?.keysCreated === 1 && sdSpacedBefore['sd.spacedtags'] === undefined &&
    sdSpacedWrite.status === 201 && sdSpacedRow?.pluralForms?.one === '%d file' && sdSpacedRow?.pluralForms?.other === '%d files');
  const sdWrapperBad = await call(`${P}/import/he`, {token:at, method:'POST', body:sdWrapped('Found %#@files@')});
  check('stringsdict wrapper with surrounding text rejects without changing the stored value', sdWrapperBad.status === 400 &&
    (await call(`${P}/export/he?flat=true`,{token:at})).json?.['sd.wrapped'] === '%d files');
  const plistDeclaration = '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">';
  const declaredPlist = {stringsdict:'<?xml version="1.0"?>\n' + plistDeclaration + '\n' +
    sdWrapped('%#@files@').stringsdict.replace('sd.wrapped','sd.appleheader')};
  const sdHeaderPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:declaredPlist});
  const sdHeaderBefore = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const sdHeaderWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:declaredPlist});
  const sdHeaderAfter = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  check('standard Apple plist header previews without writes and imports the wrapped rule', sdHeaderPreview.status === 201 &&
    sdHeaderPreview.json?.keysCreated === 1 && sdHeaderBefore['sd.appleheader'] === undefined && sdHeaderWrite.status === 201 && sdHeaderAfter['sd.appleheader'] === '%d files');
  const sdDuplicateHeader = await call(`${P}/import/he`, {token:at, method:'POST', body:{stringsdict:plistDeclaration + declaredPlist.stringsdict.replace('<?xml version="1.0"?>\n','').replace('sd.appleheader','sd.repeatedheader')}});
  check('duplicate Apple plist declarations reject without writing a key', sdDuplicateHeader.status === 400 &&
    (await call(`${P}/export/he?flat=true`, {token:at})).json?.['sd.repeatedheader'] === undefined);
  const sdEmpty = {stringsdict:sdWrapped('%#@files@').stringsdict.replace('<string>%d files</string>','<string />')};
  const sdEmptyPreview = await call(`${P}/import/he?dryRun=true`, {token:at, method:'POST', body:sdEmpty});
  const sdBeforeEmpty = (await call(`${P}/export/he?flat=true`, {token:at})).json;
  const sdEmptyWrite = await call(`${P}/import/he`, {token:at, method:'POST', body:sdEmpty});
  const sdEmptyForms = (await call(`${P}/keys`, {token:at})).json.find(k=>k.name==='sd.wrapped')?.translations.find(t=>t.localeCode==='he');
  check('stringsdict self-closing string imports as explicit empty without removing the plural form', sdEmptyPreview.status === 201 &&
    sdEmptyPreview.json?.translationsUpserted === 1 && sdBeforeEmpty['sd.wrapped'] === '%d files' && sdEmptyWrite.status === 201 &&
    sdEmptyForms?.value === '' && sdEmptyForms?.pluralForms?.other === '' && sdEmptyForms?.pluralForms?.one === '%d file');
  const sdBranchOut = await (await fetch(`${API}${P}/export/he/stringsdict?branch=resx-branch`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('stringsdict export scopes to the named branch', !sdBranchOut.includes('sd.cats'), sdBranchOut.slice(0, 200));

  // Import dry-run preview: same parsing/grants/locks as a real import, strictly read-only.
  await call(`${P}/import/he`, { token: at, method: 'POST', body: { entries: { 'pv.chg': 'old', 'pv.same': 'same', 'pv.lock': 'orig' } } });
  const pvKeys = (await call(`${P}/keys`, { token: at })).json;
  await call(`${P}/tasks`, { token: at, method: 'POST', body: { title: 'Lock pv.lock', lockKeys: true, keyIds: [pvKeys.find((k) => k.name === 'pv.lock').id] } });
  const pvPayload = { entries: { 'pv.new': 'n', 'pv.chg': 'new', 'pv.same': 'same', 'pv.lock': 'changed' } };
  const runsBefore = (await call(`${P}/imports`, { token: at })).json.length;
  const pvBefore = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const pv = await call(`${P}/import/he?dryRun=true`, { token: ct, method: 'POST', body: pvPayload });
  const pvAfter = await (await fetch(`${API}${P}/export/he`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const runsAfter = (await call(`${P}/imports`, { token: at })).json.length;
  check('dry-run preview returns the counters a real import would produce', pv.status === 201 && pv.json.dryRun === true && pv.json.keysCreated === 1 && pv.json.translationsUpserted === 2 && pv.json.unchangedSkipped === 1 && pv.json.failed === 1 && pv.json.status === 'PARTIAL', JSON.stringify(pv.json));
  check('dry-run preview names the locked key and locking task in failures', Array.isArray(pv.json.failures) && pv.json.failures.some((f) => f.includes('pv.lock') && f.includes('Lock pv.lock')), JSON.stringify(pv.json.failures ?? null));
  check('dry-run preview writes nothing: keys byte-identical, no import run recorded', JSON.stringify(pvBefore) === JSON.stringify(pvAfter) && pvAfter['pv.new'] === undefined && runsBefore === runsAfter, `runs ${runsBefore}->${runsAfter}`);
  const pvReal = await call(`${P}/import/he`, { token: ct, method: 'POST', body: pvPayload });
  check('real import of the previewed payload matches the preview counters exactly', pvReal.status === 201 && pvReal.json.keysCreated === pv.json.keysCreated && pvReal.json.translationsUpserted === pv.json.translationsUpserted && pvReal.json.unchangedSkipped === pv.json.unchangedSkipped && pvReal.json.failed === pv.json.failed, JSON.stringify(pvReal.json));
  const lockedPluralBody = { xml: '<resources><plurals name="pv.lock"><item quantity="one">invalid without other</item></plurals><string name="pv.same">same</string></resources>' };
  const lockedPluralBefore = JSON.stringify((await call(`${P}/keys`, { token: at })).json);
  const lockedPluralRuns = (await call(`${P}/imports`, { token: at })).json.length;
  const lockedPluralPreview = await call(`${P}/import/he?dryRun=true`, { token: ct, method: 'POST', body: lockedPluralBody });
  check('locked invalid plural preview reports task lock before forms error', lockedPluralPreview.status === 201 && lockedPluralPreview.json.failed === 1 && lockedPluralPreview.json.unchangedSkipped === 1 && lockedPluralPreview.json.translationsUpserted === 0 && lockedPluralPreview.json.keysCreated === 0 && lockedPluralPreview.json.error.includes('Lock pv.lock') && !lockedPluralPreview.json.error.includes('requires an'));
  check('locked invalid plural preview leaves data and run count unchanged', JSON.stringify((await call(`${P}/keys`, { token: at })).json) === lockedPluralBefore && (await call(`${P}/imports`, { token: at })).json.length === lockedPluralRuns);
  const lockedPluralActual = await call(`${P}/import/he`, { token: ct, method: 'POST', body: lockedPluralBody });
  check('locked invalid plural actual reports same task error and counters', lockedPluralActual.status === 201 && lockedPluralActual.json.error.includes('Lock pv.lock') && lockedPluralActual.json.failed === lockedPluralPreview.json.failed && lockedPluralActual.json.unchangedSkipped === lockedPluralPreview.json.unchangedSkipped && lockedPluralActual.json.translationsUpserted === 0 && lockedPluralActual.json.keysCreated === 0);
  check('locked invalid plural actual preserves exact existing key and form data', JSON.stringify((await call(`${P}/keys`, { token: at })).json) === lockedPluralBefore);
  const pvBad = await call(`${P}/import/he?dryRun=true`, { token: ct, method: 'POST', body: { entries: { 'pv.bad': 42 } } });
  check('dry-run preview counts non-string JSON values as failed like the write path', pvBad.status === 201 && pvBad.json.failed === 1 && pvBad.json.keysCreated === 0 && (pvBad.json.error || '').includes('Non-string'), JSON.stringify(pvBad.json));
  const pvDenied = await call(`${P}/import/en?dryRun=true`, { token: ct, method: 'POST', body: pvPayload });
  check('dry-run preview enforces the same locale write grant (403)', pvDenied.status === 403, String(pvDenied.status));
  await call(`${P}/branches`, { token: at, method: 'POST', body: { name: 'preview-branch' } });
  const pvBrWrite = await call(`${P}/import/en?branch=preview-branch`, { token: at, method: 'POST', body: { entries: { 'pv.scoped': 'on branch' } } });
  const pvMain = await call(`${P}/import/en?dryRun=true`, { token: at, method: 'POST', body: { entries: { 'pv.scoped': 'on branch' } } });
  const pvBr = await call(`${P}/import/en?dryRun=true&branch=preview-branch`, { token: at, method: 'POST', body: { entries: { 'pv.scoped': 'on branch' } } });
  check('import previews confirm the resolved default and named branches', pvMain.status===201&&pvBr.status===201&&
    pvMain.json?.locale==='en'&&pvMain.json?.branch==='main'&&pvBr.json?.locale==='en'&&pvBr.json?.branch==='preview-branch');
  check('single-file write receipts name the branch resolved by the API',
    pvReal.status===201&&pvReal.json?.branch==='main'&&!!pvReal.json?.importId&&
    pvBrWrite.status===201&&pvBrWrite.json?.branch==='preview-branch'&&!!pvBrWrite.json?.importId);
  check('dry-run preview scopes counters to the named branch', pvMain.json.keysCreated === 1 && pvBr.json.keysCreated === 0 && pvBr.json.unchangedSkipped === 1, JSON.stringify({ main: pvMain.json.keysCreated, branch: pvBr.json.keysCreated }));

  const runs = (await call(`${P}/imports`, { token: at })).json;
  check('CSV imports recorded as import runs', Array.isArray(runs) ? runs.length >= 2 : (runs.items?.length ?? 0) >= 2, JSON.stringify(runs).slice(0, 120));

  // Export bundle: one store-only zip, one entry per locale, per format.
  const readZip = (buf) => {
    if (buf.readUInt32LE(buf.length - 22) !== 0x06054b50) throw new Error('no EOCD');
    const count = buf.readUInt16LE(buf.length - 12);
    let off = buf.readUInt32LE(buf.length - 6);
    const out = new Map();
    for (let i = 0; i < count; i++) {
      if (buf.readUInt32LE(off) !== 0x02014b50) throw new Error('no central header');
      const nameLen = buf.readUInt16LE(off + 28);
      const size = buf.readUInt32LE(off + 20);
      const local = buf.readUInt32LE(off + 42);
      const localNameLen = buf.readUInt16LE(local + 26);
      out.set(buf.subarray(off + 46, off + 46 + nameLen).toString('utf8'), buf.subarray(local + 30 + localNameLen, local + 30 + localNameLen + size));
      off += 46 + nameLen;
    }
    return out;
  };
  const extFor = { csv: '.csv', android: '.xml', ios: '.strings', stringsdict: '.stringsdict', po: '.po', pot: '.pot', xliff: '.xlf', properties: '.properties', arb: '.arb', yaml: '.yaml', resx: '.resx' };
  const bundleJson = await fetch(`${API}${P}/export-bundle/json`, { headers: { Authorization: `Bearer ${at}` } });
  const whitespaceZip=await fetch(`${API}${P}/export-bundle/xliff`,{headers:exportHeaders});
  const whitespaceZipEntries=whitespaceZip.ok?readZip(Buffer.from(await whitespaceZip.arrayBuffer())):new Map();
  const whitespaceHebrew=whitespaceZipEntries.get('he.xlf')?.toString('utf8')??'';
  check('XLIFF ZIP entries use the same whitespace declaration and preserved text',whitespaceZipEntries.size===2 &&
    [...whitespaceZipEntries.values()].every(bytes=>/<file [^>]*\bxml:space="preserve"[^>]*>/.test(bytes.toString('utf8'))) &&
    unitText(whitespaceHebrew,'xliff.eol').includes('<source> \t Base&#13;\n line  </source>') &&
    unitText(whitespaceHebrew,'xliff.eol').includes('<target>first\nsecond\nthird&#13;last</target>'));
  const jsonEntries = readZip(Buffer.from(await bundleJson.arrayBuffer()));
  check('json bundle: zip content-type, attachment disposition, one entry per locale', bundleJson.status === 200 && (bundleJson.headers.get('content-type') || '').includes('application/zip') && (bundleJson.headers.get('content-disposition') || '').includes('fmt-json.zip') && jsonEntries.size === 2 && jsonEntries.has('en.json') && jsonEntries.has('he.json'), `${bundleJson.status} ${bundleJson.headers.get('content-disposition')} ${[...jsonEntries.keys()].join(',')}`);
  const heFlatForBundle = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('json bundle entry carries the same flat map as the flat endpoint', JSON.stringify(JSON.parse(jsonEntries.get('he.json').toString('utf8'))) === JSON.stringify(heFlatForBundle));
  for (const f of Object.keys(extFor)) {
    const single = await (await fetch(`${API}${P}/export/he/${f}`, { headers: { Authorization: `Bearer ${at}` } })).text();
    const bundleEntries = readZip(Buffer.from(await (await fetch(`${API}${P}/export-bundle/${f}`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer()));
    check(`${f} bundle entry byte-equals the single-locale export`, bundleEntries.get(`he${extFor[f]}`)?.toString('utf8') === single && bundleEntries.has(`en${extFor[f]}`), String(bundleEntries.get(`he${extFor[f]}`)?.length));
  }
  // CSV keeps the established default: the bundle is spreadsheet-safe unless
  // mode=raw is passed explicitly, matching the single-locale endpoint.
  const csvSafeSingle = await (await fetch(`${API}${P}/export/he/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const csvRawSingle = await (await fetch(`${API}${P}/export/he/csv?mode=raw`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const protoArbBundle = readZip(Buffer.from(await (await fetch(`${API}${literalPath}/export-bundle/arb`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer()));
  const protoArbEntry = JSON.parse(protoArbBundle.get('en.arb').toString('utf8'));
  check('ARB exact __proto__ key survives real bundle entry', Object.hasOwn(protoArbEntry, '__proto__') && protoArbEntry.__proto__ === 'literal');
  const csvSafeBundle = readZip(Buffer.from(await (await fetch(`${API}${P}/export-bundle/csv`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer()));
  const csvRawBundle = readZip(Buffer.from(await (await fetch(`${API}${P}/export-bundle/csv?mode=raw`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer()));
  check('csv bundle defaults to spreadsheet-safe, mode=raw opts into lossless', csvSafeBundle.get('he.csv')?.toString('utf8') === csvSafeSingle && csvRawBundle.get('he.csv')?.toString('utf8') === csvRawSingle && csvSafeBundle.get('en.csv')?.toString('utf8').includes("'=HYPERLINK") && csvRawBundle.get('en.csv')?.toString('utf8').includes('evil.formula,"=HYPERLINK'));
  const badBundle = await call(`${P}/export-bundle/nope`, { token: at });
  check('unknown bundle format rejected (400)', badBundle.status === 400, String(badBundle.status));
  const memberBundle = await fetch(`${API}${P}/export-bundle/po`, { headers: { Authorization: `Bearer ${ct}` } });
  check('bundle export not narrowed by locale write grants (member 200)', memberBundle.status === 200, String(memberBundle.status));
  const mainBundle = readZip(Buffer.from(await (await fetch(`${API}${P}/export-bundle/json`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer()));
  const brBundle = readZip(Buffer.from(await (await fetch(`${API}${P}/export-bundle/json?branch=preview-branch`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer()));
  check('bundle respects the branch scope', !JSON.parse(mainBundle.get('en.json').toString('utf8'))['pv.scoped'] && JSON.parse(brBundle.get('en.json').toString('utf8'))['pv.scoped'] === 'on branch');

  const yamlQuotedProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'YAML quoted', slug: 'yaml-quoted', locales: ['en'] } })).json;
  const yamlQuotedBase = `/projects/${yamlQuotedProject.id}`;
  const yamlQuotedEntries = { anchor: 'use &name here', alias: 'use *name here', tag: 'use !name here', list: '- item', flow: '{a: b}' };
  await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { entries: yamlQuotedEntries } });
  const yamlQuotedOut = await (await fetch(`${API}${yamlQuotedBase}/export/en/yaml`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const yamlQuotedRound = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: yamlQuotedOut } });
  const yamlQuotedAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML quoted syntax-like values reimport unchanged', yamlQuotedRound.status === 201 && yamlQuotedRound.json?.unchangedSkipped === 5 && yamlQuotedRound.json?.translationsUpserted === 0 && Object.keys(yamlQuotedAfter).length === 5 && Object.entries(yamlQuotedEntries).every(([name,value]) => yamlQuotedAfter[name] === value));
  const commentedYaml = {yaml:[String.raw`annotated: "say \"hi\" # literal" # keep in source only`,
    "alsoAnnotated: 'it''s # another'  # notes", 'emptyAnnotated: "" # no words'].join('\n')};
  const yamlCommentPreview = await call(`${yamlQuotedBase}/import/en?dryRun=true`,{token:at,method:'POST',body:commentedYaml});
  const beforeYamlComments = (await call(`${yamlQuotedBase}/export/en?flat=true`,{token:at})).json;
  const yamlCommentWrite = await call(`${yamlQuotedBase}/import/en`,{token:at,method:'POST',body:commentedYaml});
  const afterYamlComments = (await call(`${yamlQuotedBase}/export/en?flat=true`,{token:at})).json;
  check('YAML preview and import accept quoted translator comments and store only literal values',
    yamlCommentPreview.status===201 && yamlCommentPreview.json.dryRun===true && yamlCommentPreview.json.keysCreated===3 &&
    beforeYamlComments.annotated===undefined && yamlCommentWrite.status===201 && yamlCommentWrite.json.keysCreated===3 &&
    afterYamlComments.annotated==='say "hi" # literal' && afterYamlComments.alsoAnnotated==="it's # another" && afterYamlComments.emptyAnnotated==='');
  const separatorProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'YAML separators', slug: 'yaml-separators', locales: ['en'] } })).json;
  const separatorBase = `/projects/${separatorProject.id}`;
  const separatorFile = { yaml: 'en:\t# locale\n  title:\tHello\t  # translator\n  padding:\t"  inside  "\t# note\n  hash:\tunbroken#hash\n  plain: trailing\t  \n' };
  const separatorPreview = await call(`${separatorBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: separatorFile });
  const separatorPreviewData = await call(`${separatorBase}/export/en?flat=true`, { token: at });
  const separatorPreviewRuns = await call(`${separatorBase}/imports`, { token: at });
  check('YAML tab separators preview normally without creating translations or import runs', separatorPreview.status === 201 &&
    separatorPreview.json?.dryRun === true && separatorPreview.json?.translationsUpserted === 4 && separatorPreviewData.status === 200 &&
    Object.keys(separatorPreviewData.json).length === 0 && separatorPreviewRuns.status === 200 && separatorPreviewRuns.json.length === 0);
  const separatorWrite = await call(`${separatorBase}/import/en`, { token: at, method: 'POST', body: separatorFile });
  const separatorSaved = await call(`${separatorBase}/export/en?flat=true`, { token: at });
  check('YAML tab separators import without saving translator comments or plain padding', separatorWrite.status === 201 &&
    separatorSaved.status === 200 && Object.keys(separatorSaved.json).length === 4 && separatorSaved.json.title === 'Hello' &&
    separatorSaved.json.padding === '  inside  ' && separatorSaved.json.hash === 'unbroken#hash' && separatorSaved.json.plain === 'trailing');

  const colonKeyFile = { yaml: 'en:\n  dialog:open: Open dialog\n  actions:toolbar:\n    close: Close\n  topic#tag: Literal hash\n' };
  const colonKeyPreview = await call(`${separatorBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: colonKeyFile });
  const colonKeyBefore = await call(`${separatorBase}/export/en?flat=true`, { token: at });
  const colonKeyWrite = await call(`${separatorBase}/import/en`, { token: at, method: 'POST', body: colonKeyFile });
  const colonKeyAfter = await call(`${separatorBase}/export/en?flat=true`, { token: at });
  check('YAML plain keys keep literal colons for preview and import', colonKeyPreview.status === 201 &&
    colonKeyPreview.json?.dryRun === true && colonKeyPreview.json?.keysCreated === 3 && colonKeyBefore.json?.['dialog:open'] === undefined &&
    colonKeyWrite.status === 201 && colonKeyWrite.json?.keysCreated === 3 && colonKeyAfter.json?.['dialog:open'] === 'Open dialog' &&
    colonKeyAfter.json?.['actions:toolbar.close'] === 'Close' && colonKeyAfter.json?.['topic#tag'] === 'Literal hash');
  const colonCatalogState = async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(path=>call(`${separatorBase}/${path}`, { token: at }))));
  const colonCommentBefore = await colonCatalogState();
  const commentKeyFile = { yaml: 'legitimate: separate value\nphantom # translator note: not a translation\n' };
  for (const suffix of ['?dryRun=true','']) {
    const rejectedKey = await call(`${separatorBase}/import/en${suffix}`, { token: at, method: 'POST', body: commentKeyFile });
    check(`YAML comment colons reject the catalog before any changes (${suffix ? 'preview' : 'write'})`, rejectedKey.status === 400 &&
      rejectedKey.json?.code === 'YAML_CATALOG_REJECTED' && await colonCatalogState() === colonCommentBefore);
  }

  const alignedQuoted={yaml:'"en" :\n  "button:align" \t : "  Save  "\n  \'  empty pad  \'\t: |-\n    literal\n  "aligned.parent"  : # nesting\n    "leaf" : text\n'};
  const alignedBefore=await colonCatalogState();
  const alignedPreview=await call(`${separatorBase}/import/en?dryRun=true`,{token:at,method:'POST',body:alignedQuoted});
  check('aligned quoted YAML keys preview exact paths without writing',alignedPreview.status===201&&alignedPreview.json?.keysCreated===3&&
    alignedPreview.json?.translationsUpserted===3&&await colonCatalogState()===alignedBefore);
  const alignedInvalid=await call(`${separatorBase}/import/en`,{token:at,method:'POST',body:{yaml:'"valid.probe" : Safe\n"not a key" # note: not a translation\n'}});
  check('a YAML comment where a quoted key needs its colon rejects the entire import',alignedInvalid.status===400&&
    alignedInvalid.json?.code==='YAML_CATALOG_REJECTED'&&await colonCatalogState()===alignedBefore);
  const alignedWrite=await call(`${separatorBase}/import/en`,{token:at,method:'POST',body:alignedQuoted});
  const alignedAfter=(await call(`${separatorBase}/export/en?flat=true`,{token:at})).json;
  check('aligned YAML colons do not enter quoted keys or alter their values',alignedWrite.status===201&&alignedAfter['button:align']==='  Save  '&&
    alignedAfter['  empty pad  ']==='literal'&&alignedAfter['aligned.parent.leaf']==='text');

  const spaceKeyFile = { yaml: 'en:\n  \u00a0caption: nonbreaking first\n  caption: ordinary\n  caption\u00a0: nonbreaking last\n  \u2003wide: em space\n' };
  const spaceKeyPreview = await call(`${separatorBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: spaceKeyFile });
  const spaceKeyBefore = await call(`${separatorBase}/export/en?flat=true`, { token: at });
  const spaceKeyWrite = await call(`${separatorBase}/import/en`, { token: at, method: 'POST', body: spaceKeyFile });
  const spaceKeyAfter = await call(`${separatorBase}/export/en?flat=true`, { token: at });
  check('YAML preview and import distinguish non-ASCII whitespace in plain keys from indentation', spaceKeyPreview.status === 201 &&
    spaceKeyPreview.json?.dryRun === true && spaceKeyPreview.json?.keysCreated === 4 && spaceKeyBefore.json?.caption === undefined &&
    spaceKeyWrite.status === 201 && spaceKeyWrite.json?.keysCreated === 4 && spaceKeyAfter.json?.caption === 'ordinary' &&
    spaceKeyAfter.json?.['\u00a0caption'] === 'nonbreaking first' && spaceKeyAfter.json?.['caption\u00a0'] === 'nonbreaking last' &&
    spaceKeyAfter.json?.['\u2003wide'] === 'em space');

  const yamlPlainSyntax = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: 'bad: use &name here\nother: use *name here\nthird: use !name here\n' } });
  const yamlPlainAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML unquoted syntax-like values still rejected without writes', yamlPlainSyntax.status === 400 && JSON.stringify(yamlPlainAfter) === JSON.stringify(afterYamlComments));

  for (const [label, scalar] of [['double', '"one" "two"'], ['single', "'one' 'two'"], ['double-junk', '"one"junk"'], ['single-junk', "'one'junk'"], ['unseparated-comment', '"one"# note']]) {
    const malformedYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: `valid: safe\nmalformed: ${scalar}\n` } });
    const malformedYamlAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
    check(`YAML malformed ${label} quotes reject whole import without writes`, malformedYaml.status === 400 && JSON.stringify(malformedYamlAfter) === JSON.stringify(afterYamlComments));
  }

  const spacedYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: `spaced:   "  padded  "\n"apostrophe":   'it''s'\nplain:   text\n` } });
  const spacedYamlAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML separator spaces do not change scalar values', spacedYaml.status === 201 && spacedYamlAfter.spaced === '  padded  ' && spacedYamlAfter.apostrophe === "it's" && spacedYamlAfter.plain === 'text');
  for (const [label, scalar] of [['tag', '!tag value'], ['flow', '{a: b}'], ['list', '[a]'], ['invalid-block-header', '>0'], ['escape', '"bad\\q"']]) {
    const badSpacedYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: `valid: safe\nmalformed:   ${scalar}\n` } });
    const badSpacedAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
    check(`YAML extra separator spaces cannot bypass ${label} rejection`, badSpacedYaml.status === 400 && JSON.stringify(badSpacedAfter) === JSON.stringify(spacedYamlAfter));
  }

  for (const [label, indent] of [['one-space', ' \t'], ['two-spaces', '  \t'], ['multiple-tabs', ' \t\t']]) {
    const tabIndentYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: `valid: safe\n${indent}malformed: value\n` } });
    const tabIndentAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
    check(`YAML ${label} tab indentation rejects without writes`, tabIndentYaml.status === 400 && JSON.stringify(tabIndentAfter) === JSON.stringify(spacedYamlAfter));
  }

  for (const [label, yaml] of [['root-scalar', 'valid: safe\n  child: wrong\n'], ['nested-scalar', 'root:\n  valid: safe\n    child: wrong\n']]) {
    const scalarChildYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml } });
    const scalarChildAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
    check(`YAML ${label} child indentation rejects without writes`, scalarChildYaml.status === 400 && JSON.stringify(scalarChildAfter) === JSON.stringify(spacedYamlAfter));
  }

  for (const [label, yaml] of [['maps', 'a:\n  x: first\na:\n  y: second\n'], ['leaf-map', 'a: leaf\na:\n  x: child\n'], ['map-leaf', 'a:\n  x: child\na: leaf\n'], ['nested-quoted', 'root:\n  a:\n    x: first\n  "a":\n    y: second\n']]) {
    const duplicateMapYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml } });
    const duplicateMapAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
    check(`YAML duplicate sibling ${label} rejects without writes`, duplicateMapYaml.status === 400 && JSON.stringify(duplicateMapAfter) === JSON.stringify(spacedYamlAfter));
  }

  for (const [label, yaml] of [['child-width', 'root:\n    a: first\n  b: second\n'], ['partial-dedent', 'root:\n  nested:\n    a: first\n   b: second\n'], ['root-width', '  a: first\nb: second\n']]) {
    const siblingIndentYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml } });
    const siblingIndentAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
    check(`YAML inconsistent ${label} rejects without writes`, siblingIndentYaml.status === 400 && JSON.stringify(siblingIndentAfter) === JSON.stringify(spacedYamlAfter));
  }

  const yamlDeepProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'YAML depth', slug: 'yaml-depth', locales: ['en'] } })).json;
  const yamlDeepBase = `/projects/${yamlDeepProject.id}`;
  const yamlDeepName = Array(102).fill('part').join('.');
  const yamlDeepEntries = { [yamlDeepName]: 'deep', 'normal.child': 'normal' };
  await call(`${yamlDeepBase}/import/en`, { token: at, method: 'POST', body: { entries: yamlDeepEntries } });
  const yamlDeepOut = await (await fetch(`${API}${yamlDeepBase}/export/en/yaml`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('YAML deep dotted names export complete flat map within depth budget', yamlDeepOut.includes('(flat: a key exceeds 100 nested map levels)') && yamlDeepOut.split('\n').length === 5 && yamlDeepOut.includes('"normal.child": "normal"'));
  const yamlDeepRound = await call(`${yamlDeepBase}/import/en`, { token: at, method: 'POST', body: { yaml: yamlDeepOut } });
  const yamlDeepAfter = (await call(`${yamlDeepBase}/export/en?flat=true`, { token: at })).json;
  check('YAML deep flat fallback reimports exact names unchanged', yamlDeepRound.status === 201 && yamlDeepRound.json?.unchangedSkipped === 2 && yamlDeepRound.json?.translationsUpserted === 0 && Object.keys(yamlDeepAfter).length === 2 && Object.entries(yamlDeepEntries).every(([name,value]) => yamlDeepAfter[name] === value));

  for (const [label, key] of [['anchor', '&anchor'], ['alias', '*alias'], ['tag', '!tag'], ['flow-list', '[a]'], ['flow-map', '{a}'], ['complex', '? complex']]) {
    const syntaxKeyYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: `valid: safe\n${key}: value\n` } });
    const syntaxKeyAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
    check(`YAML unsupported plain ${label} key rejects without writes`, syntaxKeyYaml.status === 400 && JSON.stringify(syntaxKeyAfter) === JSON.stringify(spacedYamlAfter));
  }

  const markerNameYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: '---name: first\n...name: second\n---: third\n...: fourth\n' } });
  const markerNameAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML plain names with document marker prefixes remain literal', markerNameYaml.status === 201 && markerNameAfter['---name'] === 'first' && markerNameAfter['...name'] === 'second' && markerNameAfter['---'] === 'third' && markerNameAfter['...'] === 'fourth');
  const singleDocYaml = '--- # start\nen:\n  marked: "  preserved  "\n... # end\n';
  const markerPreview = await call(`${yamlQuotedBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: { yaml: singleDocYaml } });
  const afterMarkerPreview = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  const markerImport = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: singleDocYaml } });
  const markerImportAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML single marked document previews and imports without changing string spacing', markerPreview.status === 201 &&
    JSON.stringify(afterMarkerPreview) === JSON.stringify(markerNameAfter) && markerImport.status === 201 && markerImportAfter.marked === '  preserved  ');
  const multipleDocs = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: '---\nfirst: untouched\n...\n---\nsecond: untouched\n' } });
  const multipleDocsAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML second document rejects the whole import without writes', multipleDocs.status === 400 && JSON.stringify(multipleDocsAfter) === JSON.stringify(markerImportAfter));

  const yamlDeclared = '%YAML 1.2 # version\r\n---\r\nen:\r\n  yaml.versioned: "  Exact  "\r\n  version-looking: false\r\n...\r\n';
  const yamlDeclaredState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async part=>(await call(`${yamlQuotedBase}/${part}`,{token:at})).json)));
  const yamlDeclaredBefore=await yamlDeclaredState();
  const yamlDeclaredPreview=await call(`${yamlQuotedBase}/import/en?dryRun=true`,{token:at,method:'POST',body:{yaml:yamlDeclared}});
  check('YAML 1.2 declaration previews a single marked map without writing',yamlDeclaredPreview.status===201&&
    yamlDeclaredPreview.json?.keysCreated===2&&yamlDeclaredPreview.json?.translationsUpserted===2&&await yamlDeclaredState()===yamlDeclaredBefore);
  const invalidYamlDeclared = ['%YAML 1.1\n---\n', '%YAML 1.2\n', '%YAML 1.2\n%TAG !local! tag:example.invalid,2020:translations/\n---\n'];
  const yamlDeclaredRejects=await Promise.all(invalidYamlDeclared.map(prefix=>call(`${yamlQuotedBase}/import/en`,{token:at,method:'POST',body:{yaml:prefix+'never-created: literal\n'}})));
  check('unsupported YAML declarations, other directives and missing opening markers do not write',
    yamlDeclaredRejects.every(r=>r.status===400&&r.json?.code==='YAML_DIRECTIVE_REJECTED'&&r.json.message==='Use at most one %YAML 1.2 declaration before a standalone --- line. Other directives or versions are not supported.')&&await yamlDeclaredState()===yamlDeclaredBefore);
  const yamlDeclaredWrite=await call(`${yamlQuotedBase}/import/en`,{token:at,method:'POST',body:{yaml:yamlDeclared}});
  const yamlDeclaredAfter=(await call(`${yamlQuotedBase}/export/en?flat=true`,{token:at})).json;
  check('YAML version declaration preserves padded and boolean-looking values as exact strings',yamlDeclaredWrite.status===201&&
    yamlDeclaredAfter['yaml.versioned']==='  Exact  '&&yamlDeclaredAfter['version-looking']==='false');

  const commentTokenYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: 'comment.anchor: first # &anchor\ncomment.alias: second # *alias\ncomment.tag: third # !tag\n' } });
  const commentTokenAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML unsupported-looking plain comment text is ignored', commentTokenYaml.status === 201 && commentTokenAfter['comment.anchor'] === 'first' && commentTokenAfter['comment.alias'] === 'second' && commentTokenAfter['comment.tag'] === 'third');
  const realAnchorYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: 'valid: safe\nbad: &anchor value # ordinary comment\n' } });
  const realAnchorAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML real syntax before a comment still rejects without writes', realAnchorYaml.status === 400 && JSON.stringify(realAnchorAfter) === JSON.stringify(commentTokenAfter));

  const literalYaml = '---\nen:\n  literalBlock: |+ # keep blank lines\n    First line  \n      Extra indentation\n    # part of the translation\n\n  blockSibling: next\n...\n';
  const literalPreview = await call(`${yamlQuotedBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: { yaml: literalYaml } });
  const afterLiteralPreview = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  const yamlBlockImport = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: literalYaml } });
  const yamlBlockExport = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML literal block preview is read-only and import preserves exact text and sibling keys',
    literalPreview.status === 201 && literalPreview.json.keysCreated === 2 && JSON.stringify(afterLiteralPreview) === JSON.stringify(commentTokenAfter) &&
    yamlBlockImport.status === 201 && yamlBlockExport.literalBlock === 'First line  \n  Extra indentation\n# part of the translation\n\n' && yamlBlockExport.blockSibling === 'next');
  const invalidLiteral = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: 'untouched: new\nbad: |2\n not enough indentation\n' } });
  const afterInvalidLiteral = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML rejects a partially indented literal block without writing other keys', invalidLiteral.status === 400 && JSON.stringify(afterInvalidLiteral) === JSON.stringify(yamlBlockExport));

  const foldedYaml = '---\nen:\n  foldedBlock: >-\n    Wrapped first\n    and second line.\n\n    A new paragraph.\n      Literal indentation.\n  foldedSibling: separate\n...\n';
  const foldedPreview = await call(`${yamlQuotedBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: { yaml: foldedYaml } });
  const afterFoldPreview = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  const foldedImport = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: foldedYaml } });
  const foldedExport = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML folded blocks preview without writes and import paragraphs with correct breaks', foldedPreview.status === 201 &&
    foldedPreview.json.keysCreated === 2 && JSON.stringify(afterFoldPreview) === JSON.stringify(yamlBlockExport) && foldedImport.status === 201 &&
    foldedExport.foldedBlock === 'Wrapped first and second line.\nA new paragraph.\n  Literal indentation.' && foldedExport.foldedSibling === 'separate');
  const badFolded = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: 'bad: >3\n  invalid\nunwritten: new\n' } });
  check('YAML malformed folded indentation rejects without writes', badFolded.status === 400 &&
    JSON.stringify((await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json) === JSON.stringify(foldedExport));

  for (const [label, value] of [['mapping', 'inner: value'], ['trailing', 'trailing:'], ['tab', 'inner:\tvalue']]) {
    const colonYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: `valid: safe\nbad: ${value}\n` } });
    const colonAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
    check(`YAML plain colon ${label} rejects without writes`, colonYaml.status === 400 && JSON.stringify(colonAfter) === JSON.stringify(foldedExport));
  }

  const valueSpacingProject=(await call('/projects',{token:at,method:'POST',body:{name:'YAML value typography',slug:'yaml-value-typography',locales:['fr']}})).json;
  const valueSpacingPath=`/projects/${valueSpacingProject.id}`;
  const valueSpacingState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async part=>(await call(`${valueSpacingPath}/${part}`,{token:at})).json)));
  const valueSpacingBefore=await valueSpacingState();
  const valueSpacingDoc={yaml:'fr:\n  hours: Heure :\u00a012 h\n  status: Disponible :\u202fen stock # translator note\n  label: Appel :\u2003matin\n'};
  const valueSpacingPreview=await call(`${valueSpacingPath}/import/fr?dryRun=true`,{token:at,method:'POST',body:valueSpacingDoc});
  check('YAML previews colon punctuation followed by typographic spaces as plain target text without writing',
    valueSpacingPreview.status===201&&valueSpacingPreview.json?.keysCreated===3&&valueSpacingPreview.json?.translationsUpserted===3&&await valueSpacingState()===valueSpacingBefore);
  const valueSpacingControl=await call(`${valueSpacingPath}/import/fr`,{token:at,method:'POST',body:{yaml:'fr:\n  title: never saved\n  bad: label:\u000bbad\n'}});
  check('YAML still rejects a control character after a colon and does not write neighboring entries',
    valueSpacingControl.status===400&&valueSpacingControl.json?.code==='YAML_CATALOG_REJECTED'&&await valueSpacingState()===valueSpacingBefore);
  const valueSpacingWrite=await call(`${valueSpacingPath}/import/fr`,{token:at,method:'POST',body:valueSpacingDoc});
  const valueSpacingAfter=(await call(`${valueSpacingPath}/export/fr?flat=true`,{token:at})).json;
  check('YAML imports nonbreaking, narrow nonbreaking and em spaces after literal colons exactly',valueSpacingWrite.status===201&&
    valueSpacingAfter.hours==='Heure :\u00a012 h'&&valueSpacingAfter.status==='Disponible :\u202fen stock'&&valueSpacingAfter.label==='Appel :\u2003matin');

  const mapCommentYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: 'commentmap: # context\n  child: value\n' } });
  const mapCommentAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML comment-only map opener retains child path', mapCommentYaml.status === 201 && mapCommentAfter['commentmap.child'] === 'value' && !Object.hasOwn(mapCommentAfter, 'commentmap'));
  const nullCommentYaml = await call(`${yamlQuotedBase}/import/en`, { token: at, method: 'POST', body: { yaml: 'valid: safe\nnullcomment: # no scalar\n' } });
  const nullCommentAfter = (await call(`${yamlQuotedBase}/export/en?flat=true`, { token: at })).json;
  check('YAML comment-only null leaf rejects without writes', nullCommentYaml.status === 400 && JSON.stringify(nullCommentAfter) === JSON.stringify(mapCommentAfter));

  const blankBlockYaml = ['en:', '  block.empty: |-', '', '      ', '    # excluded comment',
    '  block.keep: >+', '', '      ', '    # also excluded', '  block.sibling: "  Exact  "', ''].join('\n');
  const blankBlockBefore=await yamlDeclaredState();
  const blankBlockPreview=await call(`${yamlQuotedBase}/import/en?dryRun=true`,{token:at,method:'POST',body:{yaml:blankBlockYaml}});
  check('YAML blank-only blocks followed by comments preview with no writes',blankBlockPreview.status===201&&
    blankBlockPreview.json?.keysCreated===3&&await yamlDeclaredState()===blankBlockBefore);
  const blankBlockWrite=await call(`${yamlQuotedBase}/import/en`,{token:at,method:'POST',body:{yaml:blankBlockYaml}});
  const blankBlockAfter=(await call(`${yamlQuotedBase}/export/en?flat=true`,{token:at})).json;
  check('YAML blank-only blocks save the chosen empty or kept-line text and preserve the next key',blankBlockWrite.status===201&&
    blankBlockAfter['block.empty']===''&&blankBlockAfter['block.keep']==='\n\n'&&blankBlockAfter['block.sibling']==='  Exact  ');

  const propsSlashProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties backslash', slug: 'props-backslash', locales: ['en'] } })).json;
  const propsSlashBase = `/projects/${propsSlashProject.id}`;
  const propsBomText='\uFEFF# exported comment\nprops.bom=left\uFEFFright';
  const propsBomPreview = await call(`${propsSlashBase}/import/en?dryRun=true`,{token:at,method:'POST',body:{properties:propsBomText}});
  const propsBomSaved = await call(`${propsSlashBase}/import/en`,{token:at,method:'POST',body:{properties:propsBomText}});
  const propsBomValues = (await call(`${propsSlashBase}/export/en?flat=true`,{token:at})).json;
  check('properties preview and import ignore the leading BOM and retain a literal marker inside the value',
    [propsBomPreview,propsBomSaved].every(r=>r.status===201&&r.json?.translationsUpserted===1) &&
    Object.keys(propsBomValues).length===1 && propsBomValues['props.bom']==='left\uFEFFright');
  const propsSlashEntries = { 'path\\name': 'slash', 'mixed\\name=: part': 'mixed', normal: 'plain' };
  await call(`${propsSlashBase}/import/en`, { token: at, method: 'POST', body: { entries: propsSlashEntries } });
  const propsSlashOut = await (await fetch(`${API}${propsSlashBase}/export/en/properties`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const propsSlashRound = await call(`${propsSlashBase}/import/en`, { token: at, method: 'POST', body: { properties: propsSlashOut } });
  const propsSlashAfter = (await call(`${propsSlashBase}/export/en?flat=true`, { token: at })).json;
  check('properties backslash names reimport exact unchanged map', propsSlashRound.status === 201 && propsSlashRound.json?.unchangedSkipped === 4 && propsSlashRound.json?.translationsUpserted === 0 && Object.keys(propsSlashAfter).length === 4 && Object.entries(propsSlashEntries).every(([name,value]) => propsSlashAfter[name] === value));

  const propsPaddingProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties padding', slug: 'props-padding', locales: ['en'] } })).json;
  const propsPaddingBase = `/projects/${propsPaddingProject.id}`;
  const propsPaddingEntries = { one: ' padded', many: '   padded  ', spaces: '   ', tab: '\t padded', empty: '' };
  await call(`${propsPaddingBase}/import/en`, { token: at, method: 'POST', body: { entries: propsPaddingEntries } });
  const propsPaddingOut = await (await fetch(`${API}${propsPaddingBase}/export/en/properties`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const propsPaddingRound = await call(`${propsPaddingBase}/import/en`, { token: at, method: 'POST', body: { properties: propsPaddingOut } });
  const propsPaddingAfter = (await call(`${propsPaddingBase}/export/en?flat=true`, { token: at })).json;
  check('properties leading value spaces reimport exact unchanged map', propsPaddingRound.status === 201 && propsPaddingRound.json?.unchangedSkipped === 5 && propsPaddingRound.json?.translationsUpserted === 0 && Object.keys(propsPaddingAfter).length === 5 && Object.entries(propsPaddingEntries).every(([name,value]) => propsPaddingAfter[name] === value));

  const propsMarkerProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties markers', slug: 'props-markers', locales: ['en'] } })).json;
  const propsMarkerBase = `/projects/${propsMarkerProject.id}`;
  const propsMarkerEntries = { '#hash': 'hash', '!bang': 'bang', 'mid#hash!bang': 'inside' };
  await call(`${propsMarkerBase}/import/en`, { token: at, method: 'POST', body: { entries: propsMarkerEntries } });
  const propsMarkerOut = await (await fetch(`${API}${propsMarkerBase}/export/en/properties`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const propsMarkerRound = await call(`${propsMarkerBase}/import/en`, { token: at, method: 'POST', body: { properties: propsMarkerOut } });
  const propsMarkerAfter = (await call(`${propsMarkerBase}/export/en?flat=true`, { token: at })).json;
  check('properties comment-marker names reimport exact unchanged map', propsMarkerRound.status === 201 && propsMarkerRound.json?.unchangedSkipped === 3 && propsMarkerRound.json?.translationsUpserted === 0 && Object.keys(propsMarkerAfter).length === 3 && Object.entries(propsMarkerEntries).every(([name,value]) => propsMarkerAfter[name] === value));

  const propsKeyPaddingProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties key padding', slug: 'props-key-padding', locales: ['en'] } })).json;
  const propsKeyPaddingBase = `/projects/${propsKeyPaddingProject.id}`;
  const propsKeyPaddingEntries = { 'trailing ': 'one', 'both  ': 'two', ' ': 'space', ' leading': 'lead' };
  await call(`${propsKeyPaddingBase}/import/en`, { token: at, method: 'POST', body: { entries: propsKeyPaddingEntries } });
  const propsKeyPaddingOut = await (await fetch(`${API}${propsKeyPaddingBase}/export/en/properties`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const propsKeyPaddingRound = await call(`${propsKeyPaddingBase}/import/en`, { token: at, method: 'POST', body: { properties: propsKeyPaddingOut } });
  const propsKeyPaddingAfter = (await call(`${propsKeyPaddingBase}/export/en?flat=true`, { token: at })).json;
  check('properties padded key names reimport exact unchanged map', propsKeyPaddingRound.status === 201 && propsKeyPaddingRound.json?.unchangedSkipped === 4 && propsKeyPaddingRound.json?.translationsUpserted === 0 && Object.keys(propsKeyPaddingAfter).length === 4 && Object.entries(propsKeyPaddingEntries).every(([name,value]) => propsKeyPaddingAfter[name] === value));

  const propsIndentedProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties indent', slug: 'props-indent', locales: ['en'] } })).json;
  const propsIndentedBase = `/projects/${propsIndentedProject.id}`;
  const propsIndented = await call(`${propsIndentedBase}/import/en`, { token: at, method: 'POST', body: { properties: '  one=value\n\ttwo: other\n  \\ leading=literal\n' } });
  const propsIndentedAfter = (await call(`${propsIndentedBase}/export/en?flat=true`, { token: at })).json;
  check('properties entry indentation is syntax not key text', propsIndented.status === 201 && Object.keys(propsIndentedAfter).length === 3 && propsIndentedAfter.one === 'value' && propsIndentedAfter.two === 'other' && propsIndentedAfter[' leading'] === 'literal');

  const propsParityProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties parity', slug: 'props-parity', locales: ['en'] } })).json;
  const propsParityBase = `/projects/${propsParityProject.id}`;
  const propsParity = await call(`${propsParityBase}/import/en`, { token: at, method: 'POST', body: { properties: 'odd=value' + '\\'.repeat(3) + '\n  joined\neven=value' + '\\'.repeat(4) + '\nnext=separate\n' } });
  const propsParityAfter = (await call(`${propsParityBase}/export/en?flat=true`, { token: at })).json;
  check('properties continuation uses odd backslash parity', propsParity.status === 201 && Object.keys(propsParityAfter).length === 3 && propsParityAfter.odd === 'value\\joined' && propsParityAfter.even === 'value' + '\\'.repeat(2) && propsParityAfter.next === 'separate');

  const propsCommentProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties comment continuation', slug: 'props-comment-cont', locales: ['en'] } })).json;
  const propsCommentBase = `/projects/${propsCommentProject.id}`;
  const propsComment = await call(`${propsCommentBase}/import/en`, { token: at, method: 'POST', body: { properties: '# note' + '\\' + '\none=first\n! note' + '\\' + '\ntwo=second\n  # note' + '\\' + '\nthree=third\nvalue=first' + '\\' + '\n  # literal\n' } });
  const propsCommentAfter = (await call(`${propsCommentBase}/export/en?flat=true`, { token: at })).json;
  check('properties standalone comments cannot consume following entries', propsComment.status === 201 && Object.keys(propsCommentAfter).length === 4 && propsCommentAfter.one === 'first' && propsCommentAfter.two === 'second' && propsCommentAfter.three === 'third' && propsCommentAfter.value === 'first# literal');

  const propsEmptyContinuation = ['  \\', '  # comment\\', 'afterHash=kept', '\\', '! comment\\', 'afterBang=also kept'].join('\r\n');
  const propsEmptyContImport = await call(`${propsCommentBase}/import/en`, { token: at, method: 'POST', body: { properties: propsEmptyContinuation } });
  const propsEmptyContStored = (await call(`${propsCommentBase}/export/en?flat=true`, { token: at })).json;
  const propsEmptyContPreview = await call(`${propsCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: { properties: propsEmptyContinuation } });
  check('properties empty continuations cannot extend a comment over the next entry', propsEmptyContImport.status===201 &&
    propsEmptyContImport.json?.translationsUpserted===2 && propsEmptyContStored.afterHash==='kept' &&
    propsEmptyContStored.afterBang==='also kept' && propsEmptyContPreview.json?.unchangedSkipped===2);

  const propsAsciiProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties ASCII', slug: 'props-ascii', locales: ['en'] } })).json;
  const propsAsciiBase = `/projects/${propsAsciiProject.id}`;
  const unicodeFixture = { ' title.שלום 🌍 ': ' café 🌍 \\u05e9\n' };
  const propsAsciiSeed = await call(`${propsAsciiBase}/import/en`, { token: at, method: 'POST', body: { entries: unicodeFixture } });
  const propsAsciiUrl = `${API}${propsAsciiBase}/export/en/properties`;
  const propsAsciiResponse = await fetch(`${propsAsciiUrl}?encoding=ascii`, { headers: exportHeaders });
  const propsAsciiText = await propsAsciiResponse.text();
  const propsUtfResponse = await fetch(`${propsAsciiUrl}?encoding=utf8`, { headers: exportHeaders });
  const propsDefaultResponse = await fetch(propsAsciiUrl, { headers: exportHeaders });
  check('properties ASCII export escapes Java Unicode and explicit UTF-8 matches default', propsAsciiSeed.status===201 &&
    propsAsciiResponse.status===200 && /^[\x20-\x7e\n]+$/.test(propsAsciiText) && propsAsciiText.includes('\\ud83c\\udf0d') &&
    propsUtfResponse.status===200 && propsDefaultResponse.status===200 && await propsUtfResponse.text()===await propsDefaultResponse.text());
  const asciiBundleUrl = `${API}${propsAsciiBase}/export-bundle/properties`;
  const asciiBundleResponse = await fetch(`${asciiBundleUrl}?encoding=ascii`, { headers: exportHeaders });
  const utfBundleResponse = await fetch(`${asciiBundleUrl}?encoding=utf8`, { headers: exportHeaders });
  const defaultPropertiesBundle = await fetch(asciiBundleUrl, { headers: exportHeaders });
  const asciiBundleEntries = asciiBundleResponse.ok ? readZip(Buffer.from(await asciiBundleResponse.arrayBuffer())) : new Map();
  const invalidPropsBundleQuery = await fetch(`${asciiBundleUrl}?encoding=ascii&encoding=utf8`, { headers: exportHeaders });
  const invalidOtherBundleQuery = await fetch(`${API}${propsAsciiBase}/export-bundle/json?encoding=ascii`, { headers: exportHeaders });
  check('properties bundle ASCII entry equals single-locale ASCII and explicit UTF-8 keeps default ZIP bytes',
    asciiBundleResponse.status===200 && asciiBundleEntries.get('en.properties')?.toString()===propsAsciiText &&
    utfBundleResponse.status===200 && defaultPropertiesBundle.status===200 &&
    Buffer.from(await utfBundleResponse.arrayBuffer()).equals(Buffer.from(await defaultPropertiesBundle.arrayBuffer())));
  check('bundle rejects repeats and encoding on non-properties formats without returning an attachment',
    [invalidPropsBundleQuery,invalidOtherBundleQuery].every(response=>response.status===400&&!response.headers.has('content-disposition')));
  const propsAsciiRound = await call(`${propsAsciiBase}/import/en`, { token: at, method: 'POST', body: { properties: propsAsciiText } });
  check('properties ASCII output reimports the exact Unicode key and value unchanged', propsAsciiRound.status===201 &&
    propsAsciiRound.json?.unchangedSkipped===1 && propsAsciiRound.json?.translationsUpserted===0);
  const propsBadEncoding = await fetch(`${propsAsciiUrl}?encoding=ascii&encoding=utf8`, { headers: exportHeaders });
  const propsUnknownEncoding = await fetch(`${propsAsciiUrl}?encoding=latin1`, { headers: exportHeaders });
  check('properties rejects repeated or unsupported encoding selection', propsBadEncoding.status===400 && propsUnknownEncoding.status===400);

  const propsUnicodeProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties continuation Unicode', slug: 'props-cont-unicode', locales: ['en'] } })).json;
  const propsUnicodeBase = `/projects/${propsUnicodeProject.id}`;
  const propsUnicode = await call(`${propsUnicodeBase}/import/en`, { token: at, method: 'POST', body: { properties: 'unicode=first' + '\\' + '\n  \u00a0second\nascii=first' + '\\' + '\n \t\fsecond\n' } });
  const propsUnicodeAfter = (await call(`${propsUnicodeBase}/export/en?flat=true`, { token: at })).json;
  check('properties continuation preserves Unicode whitespace as data', propsUnicode.status === 201 && Object.keys(propsUnicodeAfter).length === 2 && propsUnicodeAfter.unicode === 'first\u00a0second' && propsUnicodeAfter.ascii === 'firstsecond');

  const propsFormProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties form feed', slug: 'props-form-feed', locales: ['en'] } })).json;
  const propsFormBase = `/projects/${propsFormProject.id}`;
  const propsForm = await call(`${propsFormBase}/import/en`, { token: at, method: 'POST', body: { properties: 'one\fvalue\ntwo\f=\fother\nthree=\fthird\nfour=\\ffourth\n' } });
  const propsFormAfter = (await call(`${propsFormBase}/export/en?flat=true`, { token: at })).json;
  check('properties form-feed separators normalize without losing escaped data', propsForm.status === 201 && Object.keys(propsFormAfter).length === 4 && propsFormAfter.one === 'value' && propsFormAfter.two === 'other' && propsFormAfter.three === 'third' && propsFormAfter.four === '\ffourth');

  const propsCRProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Properties CR', slug: 'props-cr', locales: ['en'] } })).json;
  const propsCRBase = `/projects/${propsCRProject.id}`;
  const propsCR = await call(`${propsCRBase}/import/en`, { token: at, method: 'POST', body: { properties: 'one=first\rtwo=second\rthree=escaped\\rvalue\r' } });
  const propsCRAfter = (await call(`${propsCRBase}/export/en?flat=true`, { token: at })).json;
  check('properties standalone CR separates entries while escaped CR stays data', propsCR.status === 201 && Object.keys(propsCRAfter).length === 3 && propsCRAfter.one === 'first' && propsCRAfter.two === 'second' && propsCRAfter.three === 'escaped\rvalue');

  const resxCommentProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'RESX comments', slug: 'resx-comments', locales: ['en'] } })).json;
  const resxCommentBase = `/projects/${resxCommentProject.id}`;
  const resxComment = await call(`${resxCommentBase}/import/en`, { token: at, method: 'POST', body: { resx: '<root><!-- <data name="disabled"><value>phantom</value></data> --><data name="real"><value>ok</value></data></root>' } });
  const resxCommentAfter = (await call(`${resxCommentBase}/export/en?flat=true`, { token: at })).json;
  check('RESX comments cannot create phantom entries', resxComment.status === 201 && Object.keys(resxCommentAfter).length === 1 && resxCommentAfter.real === 'ok');
  for (const [label, comment] of [['unfinished', '<!-- unfinished'], ['interior', '<!-- bad -- body -->'], ['trailing', '<!-- bad --->'], ['closer', '-->']]) {
    const badResxComment = await call(`${resxCommentBase}/import/en`, { token: at, method: 'POST', body: { resx: `<root><data name="valid"><value>safe</value></data>${comment}</root>` } });
    const badResxAfter = (await call(`${resxCommentBase}/export/en?flat=true`, { token: at })).json;
    check(`RESX malformed ${label} comment rejects without writes`, badResxComment.status === 400 && JSON.stringify(badResxAfter) === JSON.stringify(resxCommentAfter));
  }

  const truncatedResx = '<root><data name="resx.incomplete"><value>Do not save</value></data>';
  const beforeTruncatedResx = await call(`${resxCommentBase}/imports`, { token: at });
  const previewTruncatedResx = await call(`${resxCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: { resx: truncatedResx } });
  const importTruncatedResx = await call(`${resxCommentBase}/import/en`, { token: at, method: 'POST', body: { resx: truncatedResx } });
  const afterTruncatedResx = await call(`${resxCommentBase}/export/en?flat=true`, { token: at });
  const afterTruncatedRuns = await call(`${resxCommentBase}/imports`, { token: at });
  check('truncated RESX returns 400 in preview and import without saving keys or recording an import run',
    previewTruncatedResx.status === 400 && importTruncatedResx.status === 400 &&
    previewTruncatedResx.json?.code === 'RESX_CATALOG_REJECTED' && importTruncatedResx.json?.code === 'RESX_CATALOG_REJECTED' &&
    JSON.stringify(afterTruncatedResx.json) === JSON.stringify(resxCommentAfter) &&
    beforeTruncatedResx.status === 200 && afterTruncatedRuns.status === 200 &&
    JSON.stringify(afterTruncatedRuns.json) === JSON.stringify(beforeTruncatedResx.json));
  const incompleteResxEntry = '<root><data name="real"><value>Do not replace</value></data>' +
    '<data name="resx.unclosed-entry"><value>Do not save</value></root>';
  const previewIncompleteResx = await call(`${resxCommentBase}/import/en?dryRun=true`, {token:at, method:'POST', body:{resx:incompleteResxEntry}});
  const importIncompleteResx = await call(`${resxCommentBase}/import/en`, {token:at, method:'POST', body:{resx:incompleteResxEntry}});
  const afterIncompleteResx = await call(`${resxCommentBase}/export/en?flat=true`, {token:at});
  const afterIncompleteResxRuns = await call(`${resxCommentBase}/imports`, {token:at});
  check('RESX with a complete root but unclosed resource fails preview and import without saved changes or an import run',
    previewIncompleteResx.status === 400 && importIncompleteResx.status === 400 &&
    JSON.stringify(afterIncompleteResx.json) === JSON.stringify(resxCommentAfter) &&
    afterIncompleteResxRuns.status === 200 && JSON.stringify(afterIncompleteResxRuns.json) === JSON.stringify(afterTruncatedRuns.json));
  const quotedResx = `<root><data name = 'quoted.key' xml:space = "preserve"><value>  Exact &amp; text  </value></data></root>`;
  const nestedResx = '<root><data name="direct"><value>Do not partially save</value></data>' +
    '<group><data name="nested"><value>Not a root resource</value></data></group></root>';
  const beforeNestedRuns = await call(`${resxCommentBase}/imports`, {token:at});
  const nestedResxPreview = await call(`${resxCommentBase}/import/en?dryRun=true`, {token:at, method:'POST', body:{resx:nestedResx}});
  const nestedResxImport = await call(`${resxCommentBase}/import/en`, {token:at, method:'POST', body:{resx:nestedResx}});
  const afterNestedResx = await call(`${resxCommentBase}/export/en?flat=true`, {token:at});
  const afterNestedRuns = await call(`${resxCommentBase}/imports`, {token:at});
  check('nested RESX resource rejects preview and import without writes or import history',
    nestedResxPreview.status === 400 && nestedResxImport.status === 400 &&
    JSON.stringify(afterNestedResx.json) === JSON.stringify(resxCommentAfter) &&
    JSON.stringify(afterNestedRuns.json) === JSON.stringify(beforeNestedRuns.json));
  const wrappedResxValue = '<root><data name="real"><comment><value>Not the resource value</value></comment></data></root>';
  const resxWrappedPreview = await call(`${resxCommentBase}/import/en?dryRun=true`, {token:at, method:'POST', body:{resx:wrappedResxValue}});
  const resxWrappedWrite = await call(`${resxCommentBase}/import/en`, {token:at, method:'POST', body:{resx:wrappedResxValue}});
  const resxWrappedValues = await call(`${resxCommentBase}/export/en?flat=true`, {token:at});
  const resxWrappedRuns = await call(`${resxCommentBase}/imports`, {token:at});
  check('RESX wrapped value rejects preview and import without changes or history', resxWrappedPreview.status === 400 &&
    resxWrappedWrite.status === 400 && JSON.stringify(resxWrappedValues.json) === JSON.stringify(resxCommentAfter) &&
    JSON.stringify(resxWrappedRuns.json) === JSON.stringify(beforeNestedRuns.json));
  const quotedResult = await call(`${resxCommentBase}/import/en`, { token: at, method: 'POST', body: { resx: quotedResx } });
  const quotedValues = (await call(`${resxCommentBase}/export/en?flat=true`, { token: at })).json;
  check('RESX import accepts a single-quoted name with XML spacing and keeps value bytes', quotedResult.status === 201 && quotedValues['quoted.key'] === '  Exact & text  ');
  const invalidQuoted = await call(`${resxCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: {
    resx: `<root><data name="quoted.key" type = 'Unsupported'><value>not a string resource</value></data></root>`,
  } });
  const quotedAfterInvalid = (await call(`${resxCommentBase}/export/en?flat=true`, { token: at })).json;
  check('RESX preview skips a typed attribute however it is quoted or spaced', invalidQuoted.status === 201 &&
    invalidQuoted.json?.nonTranslatableSkipped === 1 && invalidQuoted.json?.translationsUpserted === 0 &&
    quotedAfterInvalid['quoted.key'] === quotedValues['quoted.key'], JSON.stringify(invalidQuoted.json));

  const resxTypedString = {resx:'<root><data name="declared.string" type="System.String, mscorlib">' +
    '<value>  Exact &amp; saved  </value></data><data name="declared.empty" type="System.String"><value/></data></root>'};
  const typedStringPreview = await call(`${resxCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:resxTypedString});
  const beforeTypedWrite = (await call(`${resxCommentBase}/export/en?flat=true`,{token:at})).json;
  const typedStringWrite = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:resxTypedString});
  const afterTypedWrite = (await call(`${resxCommentBase}/export/en?flat=true`,{token:at})).json;
  const plainResxText = await (await fetch(`${API}${resxCommentBase}/export/en/resx`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('RESX preview and import accept explicitly declared plain strings and export normal string resources',
    [typedStringPreview,typedStringWrite].every(r=>r.status===201&&r.json?.translationsUpserted===2) &&
    !Object.hasOwn(beforeTypedWrite,'declared.string') && afterTypedWrite['declared.string']==='  Exact & saved  ' &&
    afterTypedWrite['declared.empty']==='' && plainResxText.includes('<value>  Exact &amp; saved  </value>') &&
    !plainResxText.includes('type="System.String'));
  const otherTypeDocument = {resx:'<root><data name="declared.string" type="System.String"><value>Do not write</value></data>' +
    '<data name="declared.other" type="System.Int32, mscorlib"><value>123</value></data></root>'};
  const otherTypeResult = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:otherTypeDocument});
  const afterOtherType = (await call(`${resxCommentBase}/export/en?flat=true`,{token:at})).json;
  check('RESX imports the valid declared string and skips its non-string sibling',otherTypeResult.status===201 &&
    otherTypeResult.json?.nonTranslatableSkipped===1 && afterOtherType['declared.string']==='Do not write' &&
    afterOtherType['declared.other']===undefined);

  {
    const corelib = 'System.String, System.Private.CoreLib';
    const full = `${corelib}, Version=8.0.0.0, Culture=neutral, PublicKeyToken=7cec85d7bea7798e`;
    const resx = `<root><data name="corelib.short" type="${corelib}"><value>  Saved  </value></data>` +
      `<data name="corelib.full" type="${full}"><value>Exact &amp; literal</value></data>` +
      `<data name="corelib.other" type="${corelib.replace('String','Int32')}"><value>12</value></data>` +
      `<data name="corelib.mime" type="${corelib}" mimetype="text/plain"><value>Do not import</value></data></root>`;
    const read = () => call(`${resxCommentBase}/export/en?flat=true`, {token:at});
    const preview = await call(`${resxCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:{resx}});
    const write = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:{resx}});
    const snapshot = await read();
    const out = await fetch(`${API}${resxCommentBase}/export/en/resx`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('RESX accepts supported CoreLib string declarations while skipping MIME and non-string entries',
      [preview,write].every(r=>r.status===201&&r.json?.translationsUpserted===2&&r.json?.nonTranslatableSkipped===2) &&
      snapshot.status===200&&snapshot.json?.['corelib.short']==='  Saved  '&&snapshot.json?.['corelib.full']==='Exact & literal'&&
      !Object.hasOwn(snapshot.json,'corelib.other')&&!Object.hasOwn(snapshot.json,'corelib.mime')&&
      out.ok&&text.includes('name="corelib.full"')&&!text.includes('System.Private.CoreLib'),JSON.stringify(write.json));
  }
  {
    const framework = 'System.String, mscorlib, Version=2.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089';
    const resx = `<root><data name="framework.old" type="${framework}"><value>  Older string  </value></data>` +
      `<data name="framework.wrong" type="${framework.replace('mscorlib','System.Private.CoreLib')}"><value>Do not import</value></data></root>`;
    const preview = await call(`${resxCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:{resx}});
    const write = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:{resx}});
    const snapshot = await call(`${resxCommentBase}/export/en?flat=true`, {token:at});
    const out = await fetch(`${API}${resxCommentBase}/export/en/resx`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('RESX accepts an older Framework string declaration and skips a mismatched assembly identity',
      [preview,write].every(r=>r.status===201&&r.json?.translationsUpserted===1&&r.json?.nonTranslatableSkipped===1) &&
      snapshot.status===200&&snapshot.json?.['framework.old']==='  Older string  '&&!Object.hasOwn(snapshot.json,'framework.wrong')&&
      out.ok&&text.includes('name="framework.old"')&&!text.includes('type="System.String'),JSON.stringify(write.json));
  }
  const twoValues = '<root><data name="quoted.key"><value>first</value><value>second</value></data></root>';
  const duplicateValuePreview = await call(`${resxCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: { resx: twoValues } });
  const duplicateValueImport = await call(`${resxCommentBase}/import/en`, { token: at, method: 'POST', body: { resx: twoValues } });
  const afterTwoValues = (await call(`${resxCommentBase}/export/en?flat=true`, { token: at })).json;
  check('RESX duplicate value elements reject preview and import without changing saved text', duplicateValuePreview.status === 400 &&
    duplicateValueImport.status === 400 && afterTwoValues['quoted.key'] === quotedValues['quoted.key']);

  {
    const read = () => call(`${resxCommentBase}/export/en?flat=true`, {token:at});
    const before = await read();
    const bad = '<root><data name="quoted.key"><value>Do not save</value></data>' +
      '<data name="extra.string"><value>Value</value><comment>Note</comment><extra/></data></root>';
    const preview = await call(`${resxCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:{resx:bad}});
    const write = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:{resx:bad}});
    const after = await read();
    check('RESX rejects unsupported string children without saving any resource',
      [preview,write].every(r=>r.status===400 && r.json?.code==='RESX_CATALOG_REJECTED') &&
      before.status===200 && after.status===200 && JSON.stringify(before.json)===JSON.stringify(after.json),JSON.stringify(write.json));
  }

  const schemaResx = { resx: '<root xmlns:xsd="http://www.w3.org/2001/XMLSchema">' +
    '<xsd:schema><xsd:element name="data"/></xsd:schema>' +
    '<data name="schema.title"><value>  Account &amp; Billing  </value></data></root>' };
  const schemaPreview = await call(`${resxCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: schemaResx });
  const schemaBeforeWrite = await call(`${resxCommentBase}/export/en?flat=true`, { token: at });
  const schemaWrite = await call(`${resxCommentBase}/import/en`, { token: at, method: 'POST', body: schemaResx });
  const schemaAfterWrite = await call(`${resxCommentBase}/export/en?flat=true`, { token: at });
  check('RESX root schema prefix works for preview and import without storing schema declarations',
    [schemaPreview,schemaWrite].every(r=>r.status===201&&r.json?.translationsUpserted===1) &&
    schemaPreview.json?.dryRun===true && schemaBeforeWrite.json?.['schema.title']===undefined &&
    schemaAfterWrite.json?.['schema.title']==='  Account & Billing  ' && !Object.hasOwn(schemaAfterWrite.json,'data'));
  {
    const uri = 'urn:schemas-microsoft-com:xml-msdata';
    const resx = `<root xmlns:xsd="http://www.w3.org/2001/XMLSchema" xmlns:msdata="${uri}">` +
      '<xsd:schema><xsd:element name="value" msdata:Ordinal="2"/></xsd:schema>' +
      '<data name="msdata.label"><value>  Save  </value></data></root>';
    const read = () => call(`${resxCommentBase}/export/en?flat=true`, {token:at});
    const write = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:{resx}});
    const snapshot = await read();
    const exported = await fetch(`${API}${resxCommentBase}/export/en/resx`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await exported.text();
    check('RESX accepts a root msdata declaration for the embedded schema without storing it',
      write.status===201&&write.json?.translationsUpserted===1&&snapshot.status===200&&
      snapshot.json?.['msdata.label']==='  Save  '&&exported.ok&&!text.includes('xmlns:msdata'),JSON.stringify(write.json));
    const invalid = resx.replace(uri,'urn:other').replace('  Save  ','Do not write');
    const bad = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:{resx:invalid}});
    const after = await read();
    check('RESX rejects a misbound root msdata prefix before saving',bad.status===400&&bad.json?.code==='RESX_CATALOG_REJECTED'&&
      after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(bad.json));
  }
  {
    const resx = '<root xmlns=""><data name="unqualified.label"><value>  Saved  </value></data></root>';
    const read = () => call(`${resxCommentBase}/export/en?flat=true`, {token:at});
    const preview = await call(`${resxCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:{resx}});
    const write = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:{resx}});
    const snapshot = await read();
    const out = await fetch(`${API}${resxCommentBase}/export/en/resx`,{headers:{Authorization:`Bearer ${at}`}});
    const text = await out.text();
    check('RESX accepts an empty default namespace and exports an unqualified resource',
      [preview,write].every(r=>r.status===201&&r.json?.translationsUpserted===1) && snapshot.status===200 &&
      snapshot.json?.['unqualified.label']==='  Saved  '&&out.ok&&text.includes('<root>')&&!text.includes('xmlns='),JSON.stringify(write.json));
    const invalid = resx.replace('xmlns=""','xmlns="urn:foreign"').replace('  Saved  ','Do not save');
    const bad = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:{resx:invalid}});
    const after = await read();
    check('RESX rejects nonempty default namespaces without changing saved values',bad.status===400&&bad.json?.code==='RESX_CATALOG_REJECTED'&&
      after.status===200&&JSON.stringify(snapshot.json)===JSON.stringify(after.json),JSON.stringify(bad.json));
  }
  const resxUnsupportedNamespace = await call(`${resxCommentBase}/import/en`, { token: at, method: 'POST',
    body: { resx: '<root xmlns:xsd="urn:other"><data name="schema.title"><value>Do not save</value></data></root>' } });
  const resxVisual = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { resx:
    '<root><assembly alias="System.Drawing" name="System.Drawing, Version=4.0.0.0"/>' +
    '<data name="resx.label" xml:space="preserve"><value>שמור</value></data>' +
    '<data name="resx.icon" type="System.Drawing.Icon, System.Drawing" mimetype="application/x-microsoft.net.object.bytearray.base64"><value>AAABAAEA</value></data>' +
    '<metadata><value name="$this.FileName">Form1.resx</value></metadata></root>' } });
  check('RESX preview keeps the strings of a Visual Studio file and skips its typed resource', resxVisual.status === 201 &&
    resxVisual.json.dryRun === true && resxVisual.json.translationsUpserted === 1 && resxVisual.json.nonTranslatableSkipped === 1,
    JSON.stringify(resxVisual.json));
  const resxMalformedMetadata = await call(`${P}/import/he`, { token: at, method: 'POST', body: { resx:
    '<root><data name="k"><value>v</value></data><metadata><value name="x">y</value></root>' } });
  check('RESX refuses a malformed metadata section', resxMalformedMetadata.status === 400 &&
    resxMalformedMetadata.json?.code === 'RESX_CATALOG_REJECTED', JSON.stringify(resxMalformedMetadata.json));
  {
    const nested = '<root><data name="resx.annotation.sibling"><value>Never write this sibling</value></data>' +
      '<data name="schema.title"><value>Before<metadata/>After</value></data></root>';
    const read = () => call(`${resxCommentBase}/export/en?flat=true`, {token:at});
    const before = await read();
    const preview = await call(`${resxCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:{resx:nested}});
    const write = await call(`${resxCommentBase}/import/en`,{token:at,method:'POST',body:{resx:nested}});
    const after = await read();
    check('RESX rejects a nested annotation in translation text without writing any sibling',
      [preview,write].every(r=>r.status===400 && r.json?.code==='RESX_CATALOG_REJECTED') &&
      before.status===200 && before.json?.['schema.title']==='  Account & Billing  ' && after.status===200 &&
      JSON.stringify(before.json)===JSON.stringify(after.json), JSON.stringify(write.json));
  }
  check('RESX still rejects a different namespace URI on the schema prefix', resxUnsupportedNamespace.status===400 &&
    resxUnsupportedNamespace.json?.code==='RESX_CATALOG_REJECTED' &&
    (await call(`${resxCommentBase}/export/en?flat=true`, { token: at })).json?.['schema.title']==='  Account & Billing  ');

  const xliffCommentProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'XLIFF comments', slug: 'xliff-comments', locales: ['en'] } })).json;
  const xliffCommentBase = `/projects/${xliffCommentProject.id}`;
  const xliffComment = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: { xliff: '<xliff><!-- <trans-unit id="disabled"><source>phantom</source><target>phantom</target></trans-unit> --><trans-unit id="real"><source>ok</source><target>ok</target></trans-unit></xliff>' } });
  const xliffCommentAfter = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  check('XLIFF comments cannot create phantom units', xliffComment.status === 201 && Object.keys(xliffCommentAfter).length === 1 && xliffCommentAfter.real === 'ok');
  for (const [label, comment] of [['unfinished', '<!-- unfinished'], ['interior', '<!-- bad -- body -->'], ['trailing', '<!-- bad --->'], ['closer', '-->']]) {
    const badXliffComment = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: { xliff: `<xliff><trans-unit id="valid"><source>safe</source><target>safe</target></trans-unit>${comment}</xliff>` } });
    const badXliffAfter = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
    check(`XLIFF malformed ${label} comment rejects without writes`, badXliffComment.status === 400 && JSON.stringify(badXliffAfter) === JSON.stringify(xliffCommentAfter));
  }

  const attributedXliff = `<xliff><trans-unit id="attributed"><source xml:lang="he">מקור</source><target state='translated' xml:lang="en" xml:space="preserve">  saved &amp; exact  </target></trans-unit></xliff>`;
  const attributePreview = await call(`${xliffCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: { xliff: attributedXliff } });
  const beforeAttribute = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const attributeImport = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: { xliff: attributedXliff } });
  const afterAttribute = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const afterAttributeList = (await call(`${xliffCommentBase}/keys?search=attributed`, { token: at })).json;
  check('XLIFF attributed target previews and imports exact text without importing review status', attributePreview.status === 201 &&
    attributePreview.json.dryRun === true && attributePreview.json.translationsUpserted === 1 && beforeAttribute.attributed === undefined &&
    attributeImport.status === 201 && afterAttribute.attributed === '  saved & exact  ' && afterAttributeList[0]?.translations?.[0]?.status === 'UNVERIFIED');
  const ambiguous = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: {
    xliff: '<xliff><trans-unit id="attributed"><source>Source</source><target state="translated">change</target><target>another</target></trans-unit></xliff>',
  } });
  const afterAmbiguous = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  check('XLIFF multiple targets reject the file without changing a saved value', ambiguous.status === 400 && afterAmbiguous.attributed === afterAttribute.attributed);

  const quotedXliff = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: {
    xliff: `<xliff><trans-unit id = 'quoted&#46;key' resname="alternate"><source>Source</source><target>Exact target</target></trans-unit></xliff>`,
  } });
  const quotedXliffValues = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  check('XLIFF single-quoted id is decoded and used instead of resource metadata', quotedXliff.status === 201 && quotedXliffValues['quoted.key'] === 'Exact target' && quotedXliffValues.alternate === undefined);
  const duplicateIdAttr = await call(`${xliffCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: {
    xliff: `<xliff><trans-unit id="quoted.key" id = 'alternate'><source>Source</source><target>ignored</target></trans-unit></xliff>`,
  } });
  check('XLIFF duplicate id attributes reject the preview', duplicateIdAttr.status === 400);

  const originalMixedBreaks = 'first\r\nsecond\rthird';
  const mixedBreaks = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: { entries: { 'xml.breaks': originalMixedBreaks } } });
  for (const format of ['resx', 'xliff', 'android']) {
    const payload = await fetch(`${API}${xliffCommentBase}/export/en/${format}`, { headers: { Authorization: `Bearer ${at}` } });
    const text = await payload.text();
    const roundtrip = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: { [format === 'android' ? 'xml' : format]: text } });
    const values = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
    check(`${format} escapes stored carriage returns and reimports without changing the original`, mixedBreaks.status === 201 &&
      payload.status === 200 && text.includes(format === 'android' ? '"first&#13;\\nsecond&#13;third"' : 'first&#13;\nsecond&#13;third') && !text.includes('\r') && roundtrip.status === 201 &&
      roundtrip.json.translationsUpserted === 0 && values['xml.breaks'] === originalMixedBreaks);
  }

  const xmlLiteralProject = await call('/projects', {token:at,method:'POST',body:{name:'XML literal text',slug:'xml-literal-text',locales:['en']}});
  const xmlLiteralBase = `/projects/${xmlLiteralProject.json.id}`;
  await call(`${xmlLiteralBase}/import/en`,{token:at,method:'POST',body:{entries:{real:'saved text'}}});
  const xmlLiteralState = async () => JSON.stringify({
    texts:(await call(`${xmlLiteralBase}/export/en?flat=true`,{token:at})).json,
    runs:(await call(`${xmlLiteralBase}/imports`,{token:at})).json,
  });
  for (const [field, text] of [
    ['xml','<resources><string name="xml.literal.android">bad\u0001value</string></resources>'],
    ['resx','<root><data name="xml.literal.resx"><value>bad\ufffevalue</value></data></root>'],
    ['xliff','<xliff><trans-unit id="real"><source>Safe</source><target>bad\u000bvalue</target></trans-unit></xliff>'],
    ['stringsdict','<plist><dict><key>xml.literal.plural</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>other</key><string>bad\uffffvalue</string></dict></dict></plist>'],
  ]) {
    const before = await xmlLiteralState();
    const body = {[field]:text};
    const preview = await call(`${xmlLiteralBase}/import/en?dryRun=true`,{token:at,method:'POST',body});
    const write = await call(`${xmlLiteralBase}/import/en`,{token:at,method:'POST',body});
    check(`${field} forbidden literal XML text rejects preview and import without changing state`,
      [preview,write].every(r=>r.status===400&&r.json?.code==='XML_IMPORT_CHARACTERS_REJECTED'&&String(r.json?.message).includes('XML 1.0')) && (await xmlLiteralState())===before);
  }

  const validXmlChars = '<xliff><trans-unit id="literal.ok"><source>Safe</source><target>\tFirst\r\nSecond 😀</target></trans-unit></xliff>';
  const validXmlCharWrite = await call(`${xmlLiteralBase}/import/en`, {token:at,method:'POST',body:{xliff:validXmlChars}});
  check('literal XML tabs, normalized line endings and a supplementary character still import', validXmlCharWrite.status === 201 &&
    (await call(`${xmlLiteralBase}/export/en?flat=true`,{token:at})).json?.['literal.ok'] === '\tFirst\nSecond 😀');

  const unsafeExportProject = await call('/projects',{token:at,method:'POST',body:{name:'XML export boundary',slug:'xml-export-boundary',locales:['en','he']}});
  const unsafeExportBase = `/projects/${unsafeExportProject.json.id}`;
  const rawXmlInvalid = 'Keep\u0001 exactly';
  const unsafeSource = await call(`${unsafeExportBase}/import/en`,{token:at,method:'POST',body:{entries:{'unsafe.source':rawXmlInvalid}}});
  const validTarget = await call(`${unsafeExportBase}/import/he`,{token:at,method:'POST',body:{entries:{'unsafe.source':'Valid target'}}});
  const unsafePlural = await call(`${unsafeExportBase}/import/en`,{token:at,method:'POST',body:{arb:JSON.stringify({
    'unsafe.plural':'{count, plural, one {one\ufffe item} other {many items}}',
  })}});
  check('XML export fixture saves non-XML source, target and non-other plural form',
    unsafeSource.status===201 && validTarget.status===201 && unsafePlural.status===201 && unsafePlural.json.translationsUpserted===1);
  const beforeUnsafeExport = await call(`${unsafeExportBase}/imports`,{token:at});
  for (const [label, path] of [
    ['Android','/export/en/android'], ['RESX','/export/en/resx'], ['XLIFF paired source','/export/he/xliff'],
    ['stringsdict non-other form','/export/en/stringsdict'], ['TMX memory','/tm/he/tmx'],
    ...['android','resx','xliff','stringsdict'].map(format => [format+' ZIP',`/export-bundle/${format}`]),
  ]) {
    const response = await fetch(`${API}${unsafeExportBase}${path}`,{headers:{Authorization:`Bearer ${at}`}});
    const error = await response.json().catch(()=>null);
    check(`${label} export refuses invalid XML without returning a download`, response.status===422 &&
      error?.message?.includes('XML 1.0') && !response.headers.has('content-disposition') && !error.message.includes(rawXmlInvalid));
  }
  const unaffectedResx = await fetch(`${API}${unsafeExportBase}/export/he/resx`,{headers:{Authorization:`Bearer ${at}`}});
  const stillStored = await call(`${unsafeExportBase}/export/en?flat=true`,{token:at});
  const afterUnsafeExport = await call(`${unsafeExportBase}/imports`,{token:at});
  check('blocked XML export keeps original data and does not block a valid locale or JSON', unaffectedResx.status===200 &&
    (await unaffectedResx.text()).includes('Valid target') && stillStored.json?.['unsafe.source']===rawXmlInvalid &&
    JSON.stringify(beforeUnsafeExport.json)===JSON.stringify(afterUnsafeExport.json));

  const positionalProject=await call('/projects',{token:at,method:'POST',body:{name:'Android positions',slug:'android-positions',locales:['en','he']}});
  const positionalBase=`/projects/${positionalProject.json.id}`;
  const invalidFormatValue='Customer %s has %d items';
  await call(`${positionalBase}/import/en`,{token:at,method:'POST',body:{entries:{format_test:invalidFormatValue}}});
  await call(`${positionalBase}/import/he`,{token:at,method:'POST',body:{xml:'<resources><plurals name="quantity_test"><item quantity="other">%s %d</item></plurals></resources>'}});
  for (const path of ['/export/en/android','/export-bundle/android']) {
    const r=await fetch(`${API}${positionalBase}${path}`,{headers:exportHeaders}),body=await r.json().catch(()=>null);
    check(`Android positional rejection blocks ${path} without returning a file or saved text`,r.status===422&&
      body?.code==='ANDROID_XML_EXPORT_POSITIONAL'&&!r.headers.has('content-disposition')&&!body?.message.includes(invalidFormatValue));
  }
  const untouchedFormat=await call(`${positionalBase}/export/en?flat=true`,{token:at});
  const formatPlural=await fetch(`${API}${positionalBase}/export/he/android`,{headers:exportHeaders});
  check('Android positional check leaves exact JSON text and permits plain plural items',untouchedFormat.json?.format_test===invalidFormatValue&&
    formatPlural.ok&&(await formatPlural.text()).includes('<item quantity="other">%s %d</item>'));
  const positioned='Customer %1$s has %2$d items';
  await call(`${positionalBase}/import/en`,{token:at,method:'POST',body:{entries:{format_test:positioned}}});
  const repairedAndroid=await fetch(`${API}${positionalBase}/export/en/android`,{headers:exportHeaders});
  const repairedZip=await fetch(`${API}${positionalBase}/export-bundle/android`,{headers:exportHeaders});
  check('reviewed positional arguments export unchanged in both Android file and ZIP',repairedAndroid.ok&&
    (await repairedAndroid.text()).includes(`<string name="format_test">${positioned}</string>`)&&repairedZip.ok&&
    readZip(Buffer.from(await repairedZip.arrayBuffer())).get('en.xml')?.toString('utf8').includes(positioned));

  const androidNamesProject = await call('/projects',{token:at,method:'POST',body:{name:'Android names',slug:'android-names',locales:['en','he']}});
  const androidNamesBase = `/projects/${androidNamesProject.json.id}`;
  const androidNames = {xml:'<resources><string name=" label ">Save</string><item type="string" name="&#9;caption&#13;"/>' +
    '<plurals name=" &#x63;ount "><item quantity="other">Many</item></plurals></resources>'};
  const androidNamesState = async () => JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async part=>
    (await call(`${androidNamesBase}/${part}`,{token:at})).json)));
  const androidNamesBefore = await androidNamesState();
  const namesPreview = await call(`${androidNamesBase}/import/en?dryRun=true`,{token:at,method:'POST',body:androidNames});
  const namesPreviewUnchanged = await androidNamesState()===androidNamesBefore;
  const namesWrite = await call(`${androidNamesBase}/import/en`,{token:at,method:'POST',body:androidNames});
  const namesValues = await call(`${androidNamesBase}/export/en?flat=true`,{token:at});
  check('Android preview and import use the same canonical string and plural resource names',namesPreviewUnchanged &&
    [namesPreview,namesWrite].every(r=>r.status===201&&r.json?.keysCreated===3&&r.json?.translationsUpserted===3) &&
    namesValues.json?.label==='Save'&&namesValues.json?.caption===''&&namesValues.json?.count==='Many' && Object.keys(namesValues.json).length===3);
  const namesBeforeDuplicate = await androidNamesState();
  for (const [query,type] of [['?dryRun=true','preview'],['','write']]) {
    const duplicate = await call(`${androidNamesBase}/import/en${query}`,{token:at,method:'POST',body:{xml:
      '<resources><string name="sibling">Never written</string><string name="label">Replacement</string>' +
      '<item name=" &#108;abel&#13; " type="string" translatable="false">Protected</item></resources>'}});
    check(`Android ${type} rejects a duplicate decoded and trimmed name before any changes`,duplicate.status===400 &&
      duplicate.json?.code==='ANDROID_XML_CATALOG_REJECTED' && duplicate.json?.message==='Duplicate Android resource key' &&
      await androidNamesState()===namesBeforeDuplicate);
  }
  const oldPaddedName=' label ';
  const legacyName = await call(`${androidNamesBase}/import/en`,{token:at,method:'POST',body:{entries:{[oldPaddedName]:'Legacy exact'}}});
  await call(`${androidNamesBase}/import/he`,{token:at,method:'POST',body:{entries:{label:'Other locale'}}});
  const exportNamesState = await androidNamesState();
  for (const [label,path] of [['single file','/export/en/android'],['all locales ZIP','/export-bundle/android']]) {
    const res = await fetch(`${API}${androidNamesBase}${path}`,{headers:exportHeaders});
    const body = await res.json().catch(()=>null);
    check(`Android ${label} blocks saved names AAPT2 would trim`,legacyName.status===201&&res.status===422 &&
      body?.code==='ANDROID_XML_EXPORT_KEY_NAME' && !res.headers.has('content-disposition') && !body?.message.includes('Legacy exact'));
  }
  const validNamesExport = await fetch(`${API}${androidNamesBase}/export/he/android`,{headers:exportHeaders});
  const legacyJson = await call(`${androidNamesBase}/export/en?flat=true`,{token:at});
  check('Blocked Android export leaves another locale and exact JSON keys unchanged',validNamesExport.status===200 &&
    (await validNamesExport.text()).includes('<string name="label">Other locale</string>') && legacyJson.json?.label==='Save' &&
    legacyJson.json?.[oldPaddedName]==='Legacy exact' && await androidNamesState()===exportNamesState);
  const blankLegacy = await call(`${androidNamesBase}/import/he`,{token:at,method:'POST',body:{entries:{'':'Empty key literal'}}});
  const blankExport = await fetch(`${API}${androidNamesBase}/export/he/android`,{headers:exportHeaders});
  check('Android export rejects an empty saved key name',blankLegacy.status===201&&blankLegacy.json?.translationsUpserted===1&&
    blankExport.status===422 && (await blankExport.json())?.code==='ANDROID_XML_EXPORT_KEY_NAME');

  const invalidNameProject = await call('/projects',{token:at,method:'POST',body:{name:'Android name grammar',slug:'android-name-grammar',locales:['en','he']}});
  const invalidNameBase = `/projects/${invalidNameProject.json.id}`;
  const validUnicode = await call(`${invalidNameBase}/import/he`,{token:at,method:'POST',body:{xml:
    '<resources><string name="שלום">Ready</string><plurals name="_count-é"><item quantity="other">Many 😀</item></plurals></resources>'}});
  const validUnicodeExport = await fetch(`${API}${invalidNameBase}/export/he/android`,{headers:exportHeaders});
  const unicodeXml = await validUnicodeExport.text();
  check('Android permits Unicode names in its supported identifier set and preserves supplementary translation text',
    validUnicode.status===201 && validUnicode.json?.translationsUpserted===2 && validUnicodeExport.status===200 &&
    unicodeXml.includes('name="שלום"') && unicodeXml.includes('name="_count-é"') && unicodeXml.includes('Many 😀'));
  const grammarState = async () => JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(async part=>
    (await call(`${invalidNameBase}/${part}`,{token:at})).json)));
  const grammarBefore = await grammarState();
  for (const query of ['?dryRun=true','']) {
    const invalidCatalog = await call(`${invalidNameBase}/import/he${query}`,{token:at,method:'POST',body:{xml:
      '<resources><string name="שלום">Never changed</string><item type="string" name="9bad&#47;name">Invalid</item></resources>'}});
    check(`Android invalid resource names reject ${query?'preview':'write'} without accepting sibling text`,invalidCatalog.status===400 &&
      invalidCatalog.json?.code==='ANDROID_XML_CATALOG_REJECTED' && invalidCatalog.json?.message.includes('invalid Android resource names') &&
      !invalidCatalog.json?.message.includes('Never changed') && await grammarState()===grammarBefore);
  }
  const invalidLegacyKey='9legacy/key';
  const grammarJson = await call(`${invalidNameBase}/import/en`,{token:at,method:'POST',body:{entries:{[invalidLegacyKey]:'Keep exact'}}});
  for (const path of ['/export/en/android','/export-bundle/android']) {
    const blocked = await fetch(`${API}${invalidNameBase}${path}`,{headers:exportHeaders});
    const error = await blocked.json().catch(()=>null);
    check(`Android name grammar blocks incompatible JSON names in ${path}`,grammarJson.status===201 && blocked.status===422 &&
      error?.code==='ANDROID_XML_EXPORT_KEY_NAME' && !blocked.headers.has('content-disposition') && !error?.message.includes(invalidLegacyKey));
  }
  check('JSON still returns the original Android-incompatible name',
    (await call(`${invalidNameBase}/export/en?flat=true`,{token:at})).json?.[invalidLegacyKey]==='Keep exact');

  const paddedKey = 'padded.close';
  const paddedValue = '  saved & exact  ';
  for (const [format, text] of [
    ['xliff', '<xliff version="1.2"><file><body><trans-unit id="padded.close"><source>s</source \t><target>  saved &amp; exact  </target\n></trans-unit\r\n></body></file></xliff>'],
    ['resx', '<root><data name="padded.close"><value>  saved &amp; exact  </value\t></data\r\n></root>'],
  ]) {
    const body = {[format]: text.replace(paddedKey, `${format}.${paddedKey}`)};
    const key = `${format}.${paddedKey}`;
    const preview = await call(`${xliffCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body });
    const readAfterPreview = await call(`${xliffCommentBase}/export/en?flat=true`, { token: at });
    const saved = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body });
    const after = await call(`${xliffCommentBase}/export/en?flat=true`, { token: at });
    check(`${format} padded XML closing tags preview and import without trimming values`, preview.status === 201 &&
      preview.json?.dryRun === true && preview.json?.keysCreated === 1 && readAfterPreview.json?.[key] === undefined &&
      saved.status === 201 && saved.json?.keysCreated === 1 && after.json?.[key] === paddedValue);
  }

  const wrongVersion = { xliff: `<xliff version="2.1" xmlns="urn:oasis:names:tc:xliff:document:2.0" srcLang="en" trgLang="he"><file id="f"><unit id="real"><segment><source>old</source><target>new</target></segment></unit></file></xliff>` };
  const beforeWrong = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const runsBeforeWrong = (await call(`${xliffCommentBase}/imports`, { token: at })).json;
  const wrongPreview = await call(`${xliffCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: wrongVersion });
  const wrongImport = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: wrongVersion });
  const afterWrong = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const runsAfterWrong = (await call(`${xliffCommentBase}/imports`, { token: at })).json;
  check('XLIFF 2.1 rejects preview and import without a successful empty receipt or import run', wrongPreview.status === 400 &&
    wrongImport.status === 400 && [wrongPreview,wrongImport].every(r=>r.json?.code==='XLIFF_CATALOG_REJECTED') && String(wrongImport.json.message).includes('plain-text XLIFF document') && JSON.stringify(beforeWrong) === JSON.stringify(afterWrong) &&
    Array.isArray(runsBeforeWrong) && runsBeforeWrong.length > 0 && JSON.stringify(runsBeforeWrong) === JSON.stringify(runsAfterWrong));

  const wrongLanguage = { xliff: '<xliff version="1.2"><file target-language="he"><body>' +
    '<trans-unit id="real"><source>s</source><target>Do not overwrite</target></trans-unit></body></file></xliff>' };
  const wrongLangBefore = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const wrongLangRuns = (await call(`${xliffCommentBase}/imports`, { token: at })).json;
  const wrongLangPreview = await call(`${xliffCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: wrongLanguage });
  const wrongLangImport = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: wrongLanguage });
  const wrongLangAfter = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const wrongLangRunsAfter = (await call(`${xliffCommentBase}/imports`, { token: at })).json;
  check('XLIFF declared target-language mismatch rejects preview and import without saved changes or history',
    [wrongLangPreview, wrongLangImport].every(r => r.status === 400 && r.json?.code === 'XLIFF_TARGET_LOCALE_MISMATCH' && r.json?.message?.includes('target-language does not match')) &&
    JSON.stringify(wrongLangBefore) === JSON.stringify(wrongLangAfter) && JSON.stringify(wrongLangRuns) === JSON.stringify(wrongLangRunsAfter));
  const caseLanguage = { xliff: wrongLanguage.xliff.replace('target-language="he"', 'target-language="EN"').replace('Do not overwrite', 'ok') };
  const caseLangPreview = await call(`${xliffCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: caseLanguage });
  check('XLIFF target-language match ignores case', caseLangPreview.status === 201 && caseLangPreview.json?.unchangedSkipped === 1);

  const targetLanguageConflict = { xliff: '<xliff><file target-language="en"><body>' +
    '<trans-unit id="other_unit"><source>s</source><target xml:lang="EN">Do not create</target></trans-unit>' +
    '<trans-unit id="real"><source>s</source><target xml:lang="he"/></trans-unit></body></file></xliff>' };
  const targetLangBefore = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const targetLangRuns = (await call(`${xliffCommentBase}/imports`, { token: at })).json;
  const targetLangPreview = await call(`${xliffCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: targetLanguageConflict });
  const targetLangImport = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: targetLanguageConflict });
  const targetLangAfter = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const targetLangRunsAfter = (await call(`${xliffCommentBase}/imports`, { token: at })).json;
  check('XLIFF conflicting target xml:lang prevents a clear and any neighboring writes despite matching file locale',
    [targetLangPreview, targetLangImport].every(r => r.status === 400 && r.json?.code === 'XLIFF_TARGET_LOCALE_MISMATCH' && r.json?.message?.includes('target xml:lang does not match')) &&
    targetLangBefore.real === 'ok' && JSON.stringify(targetLangBefore) === JSON.stringify(targetLangAfter) &&
    JSON.stringify(targetLangRuns) === JSON.stringify(targetLangRunsAfter));

  const twoFiles = { xliff: `<xliff version="1.2"><file target-language="en"><body><trans-unit id="real"><source>s</source><target>other text</target></trans-unit></body></file><file target-language="fr"><body><trans-unit id="other-file"><source>s</source><target>Bonjour</target></trans-unit></body></file></xliff>` };
  const beforeTwoFiles = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  const previewTwoFiles = await call(`${xliffCommentBase}/import/en?dryRun=true`, { token: at, method: 'POST', body: twoFiles });
  const importTwoFiles = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: twoFiles });
  const afterTwoFiles = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  check('XLIFF refuses conflicting file-section locales before any write', previewTwoFiles.status === 400 && importTwoFiles.status === 400 &&
    String(importTwoFiles.json.message).includes('file target-language does not match') && beforeTwoFiles.real === 'ok' &&
    JSON.stringify(beforeTwoFiles) === JSON.stringify(afterTwoFiles));

  const sameLocaleXlf = (id,value) => `<file target-language="en"><body><trans-unit id="${id}"><source>s</source><target>${value}</target></trans-unit></body></file>`;
  const multipleXlf = {xliff:`<xliff>${sameLocaleXlf('multi.first','First')}${sameLocaleXlf('multi.second','Second')}</xliff>`};
  const multiPreview = await call(`${xliffCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:multipleXlf});
  const multiBeforeWrite = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  const multiWrite = await call(`${xliffCommentBase}/import/en`,{token:at,method:'POST',body:multipleXlf});
  const multiStored = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  check('XLIFF preview and import support multiple same-locale file sections',
    [multiPreview,multiWrite].every(r=>r.status===201&&r.json?.translationsUpserted===2) && !multiBeforeWrite['multi.first'] &&
    multiStored['multi.first']==='First' && multiStored['multi.second']==='Second');
  const duplicateMulti = {xliff:`<xliff>${sameLocaleXlf('multi.first','Do not overwrite')}${sameLocaleXlf('multi.firs&#116;','Duplicate')}</xliff>`};
  const duplicateRejected = await call(`${xliffCommentBase}/import/en`,{token:at,method:'POST',body:duplicateMulti});
  const afterDuplicateMulti = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  check('XLIFF rejects duplicate decoded ids across file sections before changing translations',
    duplicateRejected.status===400&&JSON.stringify(afterDuplicateMulti)===JSON.stringify(multiStored));

  const noteUnit = '<trans-unit id="note.title"><source>Source</source><target>Translated &amp; saved</target>' +
    '<note from="Reviewer" priority="2" annotates="target">Context &lt;title&gt;</note><note/></trans-unit>';
  const noteFile = unit => ({xliff:`<xliff version="1.2"><file target-language="en"><body>${unit}</body></file></xliff>`});
  const noteDryRun = await call(`${xliffCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:noteFile(noteUnit)});
  const noteBeforeWrite = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  const noteWrite = await call(`${xliffCommentBase}/import/en`,{token:at,method:'POST',body:noteFile(noteUnit)});
  const noteStored = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  const noteExport = await (await fetch(`${API}${xliffCommentBase}/export/en/xliff`,{headers:{Authorization:`Bearer ${at}`}})).text();
  check('XLIFF accepts plain notes without storing them or counting them as translations',
    [noteDryRun,noteWrite].every(r=>r.status===201&&r.json?.translationsUpserted===1) &&
    !Object.hasOwn(noteBeforeWrite,'note.title')&&noteStored['note.title']==='Translated & saved'&&
    noteExport.includes('<target>Translated &amp; saved</target>')&&!noteExport.includes('Context &lt;title&gt;'));
  const notedGroup = (value, note) => `<group id="common">${note}` +
    `<trans-unit id="note.grouped"><source>Source</source><target>${value}</target>` +
    '<note><![CDATA[Unit guidance about <target>]]></note></trans-unit></group>';
  const groupWithNote = noteFile(notedGroup('Grouped translation','<note><![CDATA[Group guidance about <group> & literal]]></note>'));
  const groupNotePreview = await call(`${xliffCommentBase}/import/en?dryRun=true`,{token:at,method:'POST',body:groupWithNote});
  const beforeGroupWrite = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  const groupNoteWrite = await call(`${xliffCommentBase}/import/en`,{token:at,method:'POST',body:groupWithNote});
  const groupedStored = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  check('XLIFF preview and import accept grouped plain-text annotations and save only the target',
    [groupNotePreview,groupNoteWrite].every(r=>r.status===201&&r.json?.translationsUpserted===1)&&
    !Object.hasOwn(beforeGroupWrite,'note.grouped') && groupedStored['note.grouped']==='Grouped translation');
  const groupBadNote = await call(`${xliffCommentBase}/import/en`,{token:at,method:'POST',
    body:noteFile(noteUnit.replace('Translated &amp; saved','Do not replace')+notedGroup('Do not save','<note><b>Unsupported</b></note>'))});
  const groupAfterBad = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  check('XLIFF invalid group note leaves earlier units and the existing grouped translation unchanged',
    groupBadNote.status===400 && JSON.stringify(groupAfterBad)===JSON.stringify(groupedStored));

  const malformedNote = '<trans-unit id="note.invalid"><source>s</source><target>Do not save</target><note><b>Markup</b></note></trans-unit>';
  const noteRuns = (await call(`${xliffCommentBase}/imports`,{token:at})).json;
  const notesRejected = await call(`${xliffCommentBase}/import/en`,{token:at,method:'POST',
    body:noteFile(noteUnit.replace('Translated &amp; saved','Do not overwrite')+malformedNote)});
  const afterNotesRejected = (await call(`${xliffCommentBase}/export/en?flat=true`,{token:at})).json;
  const noteRunsAfter = (await call(`${xliffCommentBase}/imports`,{token:at})).json;
  check('XLIFF malformed notes reject the import without a partial write or import receipt',notesRejected.status===400 &&
    JSON.stringify(afterNotesRejected)===JSON.stringify(groupedStored)&&JSON.stringify(noteRunsAfter)===JSON.stringify(noteRuns));

  const xliffDtdBefore = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  for (const [label, declaration] of [['doctype', '<!DOCTYPE xliff>'], ['entity', '<!ENTITY custom "value">'], ['lowercase', '<!doctype xliff>']]) {
    const xliffDtd = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: { xliff: declaration + '<xliff><trans-unit id="valid"><source>safe</source><target>safe</target></trans-unit></xliff>' } });
    const xliffDtdAfter = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
    check(`XLIFF active ${label} declaration rejects without writes`, xliffDtd.status === 400 && JSON.stringify(xliffDtdAfter) === JSON.stringify(xliffDtdBefore));
  }

  const numericImport = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: {
    xliff: '<xliff><trans-unit id="numeric"><source>Example</source><target>&#65; &#x2713; &amp;#65;</target></trans-unit></xliff>',
  } });
  const numericExport = await (await fetch(`${API}${xliffCommentBase}/export/en/xliff`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLIFF numeric references decode once and export literal reference safely',
    numericImport.status === 201 && numericExport.includes('<target>A ✓ &amp;#65;</target>'));

  const xliffEntityBefore = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
  for (const [label, raw] of [['custom', '&custom;'], ['inherited-name', '&constructor;'], ['forbidden numeric', '&#0;'], ['bare', '&bare']]) {
    for (const [field, id, source, target] of [['id', raw, 's', 't'], ['source', 'valid', raw, 't'], ['target', 'valid', 's', raw]]) {
      const xliffEntity = await call(`${xliffCommentBase}/import/en`, { token: at, method: 'POST', body: { xliff: `<xliff><trans-unit id="${id}"><source>${source}</source><target>${target}</target></trans-unit></xliff>` } });
      const xliffEntityAfter = (await call(`${xliffCommentBase}/export/en?flat=true`, { token: at })).json;
      check(`XLIFF unsupported ${label} entity in ${field} rejects without writes`, xliffEntity.status === 400 && JSON.stringify(xliffEntityAfter) === JSON.stringify(xliffEntityBefore));
    }
  }

  const emptyYamlCatalog = (await call('/projects',{token:at,method:'POST',body:{name:'Empty YAML catalog',slug:'empty-yaml-catalog',locales:['en','he']}})).json;
  const emptyYamlPath = `/projects/${emptyYamlCatalog.id}`;
  const emptyYamlResponse = await fetch(`${API}${emptyYamlPath}/export/en/yaml`,{headers:{Authorization:`Bearer ${at}`}});
  const emptyYamlBody = await emptyYamlResponse.text();
  const emptyYamlZipResponse = await fetch(`${API}${emptyYamlPath}/export-bundle/yaml`,{headers:{Authorization:`Bearer ${at}`}});
  const emptyYamlZip = Buffer.from(await emptyYamlZipResponse.arrayBuffer());
  const sameLocaleEmptyYaml = await call(`${emptyYamlPath}/import/en?dryRun=true`,{token:at,method:'POST',body:{yaml:emptyYamlBody}});
  const wrongLocaleEmptyYaml = await call(`${emptyYamlPath}/import/he`,{token:at,method:'POST',body:{yaml:emptyYamlBody}});
  check('empty YAML exports preview as zero translations only for the matching wrapper locale',
    emptyYamlResponse.status===200 && /en: \{\}/.test(emptyYamlBody) && sameLocaleEmptyYaml.status===201 &&
    sameLocaleEmptyYaml.json.keysCreated===0 && sameLocaleEmptyYaml.json.translationsUpserted===0 && wrongLocaleEmptyYaml.status===400);
  await call(`${emptyYamlPath}/import/he`,{token:at,method:'POST',body:{entries:{title:'Keep this'}}});
  const emptyYamlZipImport = await fetch(`${API}${emptyYamlPath}/import-bundle/yaml`,{method:'POST',
    headers:{'Content-Type':'application/zip',Authorization:`Bearer ${at}`},body:emptyYamlZip});
  const emptyYamlZipReceipt = await emptyYamlZipImport.json();
  check('empty YAML ZIP round-trips both locales without clearing existing translations',
    emptyYamlZipResponse.status===200 && emptyYamlZipImport.status===201 && emptyYamlZipReceipt.failedLocales?.length===0 &&
    ['en','he'].every(locale=>emptyYamlZipReceipt.imported?.some(row=>row.locale===locale&&row.keysCreated===0&&row.translationsUpserted===0)) &&
    (await call(`${emptyYamlPath}/export/he?flat=true`,{token:at})).json.title==='Keep this');

  const norwegianProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Norwegian YAML', slug: 'norwegian-yaml', locales: ['en', 'no'] } })).json;
  const norwegianBase = `/projects/${norwegianProject.id}`;
  const norwegianHeaders = { Authorization: `Bearer ${at}` };
  const norwegianEmpty = await fetch(`${API}${norwegianBase}/export/no/yaml`, { headers: norwegianHeaders });
  const norwegianEmptyText = await norwegianEmpty.text();
  const norwegianSeed = await call(`${norwegianBase}/import/no`, { token: at, method: 'POST', body: { entries: { 'navigation.save': 'Lagre' } } });
  const norwegianYaml = await fetch(`${API}${norwegianBase}/export/no/yaml`, { headers: norwegianHeaders });
  const norwegianText = await norwegianYaml.text();
  const norwegianRound = await call(`${norwegianBase}/import/no`, { token: at, method: 'POST', body: { yaml: norwegianText } });
  check('Norwegian YAML exports keep the locale root a string in empty and populated files', norwegianEmpty.status === 200 &&
    norwegianEmptyText.includes('\n"no": {}\n') && norwegianSeed.status === 201 && norwegianYaml.status === 200 &&
    norwegianText.includes('\n"no":\n') && norwegianRound.status === 201 && norwegianRound.json?.unchangedSkipped === 1);
  const norwegianZip = await fetch(`${API}${norwegianBase}/export-bundle/yaml`, { headers: norwegianHeaders });
  const norwegianZipBytes = Buffer.from(await norwegianZip.arrayBuffer());
  const norwegianZipRound = await fetch(`${API}${norwegianBase}/import-bundle/yaml`, { method: 'POST', headers: { ...norwegianHeaders,
    'Content-Type': 'application/zip' }, body: norwegianZipBytes });
  const norwegianZipReceipt = await norwegianZipRound.json();
  check('Norwegian YAML ZIP keeps the exact locale filename and stable value', norwegianZip.status === 200 &&
    readZip(norwegianZipBytes).get('no.yaml')?.toString('utf8') === norwegianText && norwegianZipRound.status === 201 &&
    norwegianZipReceipt.failedLocales?.length === 0 && norwegianZipReceipt.imported?.some(row=>row.locale === 'no' && row.unchangedSkipped === 1) &&
    (await call(`${norwegianBase}/export/no?flat=true`, { token: at })).json?.['navigation.save'] === 'Lagre');

  const yamlEmptyProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'YAML segments', slug: 'yaml-segments', locales: ['en'] } })).json;
  const yamlEmptyBase = `/projects/${yamlEmptyProject.id}`;
  const yamlEmptyEntries = { '.leading': 'lead', 'trailing.': 'trail', 'middle..segment': 'middle', 'normal.child': 'normal' };
  await call(`${yamlEmptyBase}/import/en`, { token: at, method: 'POST', body: { entries: yamlEmptyEntries } });
  const yamlEmptyOut = await (await fetch(`${API}${yamlEmptyBase}/export/en/yaml`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('YAML empty dotted segments export complete flat map', yamlEmptyOut.includes('(flat: a key contains an empty dot segment)') && Object.keys(yamlEmptyEntries).every(name => yamlEmptyOut.includes('"'+name+'":')));
  const yamlEmptyRound = await call(`${yamlEmptyBase}/import/en`, { token: at, method: 'POST', body: { yaml: yamlEmptyOut } });
  const yamlEmptyAfter = (await call(`${yamlEmptyBase}/export/en?flat=true`, { token: at })).json;
  check('YAML empty dotted segments reimport exact names unchanged', yamlEmptyRound.status === 201 && yamlEmptyRound.json?.translationsUpserted === 0 && yamlEmptyRound.json?.unchangedSkipped === 4 && Object.keys(yamlEmptyAfter).length === 4 && Object.entries(yamlEmptyEntries).every(([name,value]) => yamlEmptyAfter[name] === value));

  const yamlPrefixProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'YAML prefix keys', slug: 'yaml-prefix-keys', locales: ['en'] } })).json;
  const yamlPrefixBase = `/projects/${yamlPrefixProject.id}`;
  const yamlPrefixEntries = { 'menu.title': 'Title', 'menu-other': 'Other', menu: 'Menu', 'menu-title': 'Label' };
  const yamlPrefixSave = await call(`${yamlPrefixBase}/import/en`, { token: at, method: 'POST', body: { entries: yamlPrefixEntries } });
  const yamlPrefixExport = await fetch(`${API}${yamlPrefixBase}/export/en/yaml`, { headers: { Authorization: `Bearer ${at}` } });
  const yamlPrefixBody = await yamlPrefixExport.text();
  const yamlPrefixRound = await call(`${yamlPrefixBase}/import/en`, { token: at, method: 'POST', body: { yaml: yamlPrefixBody } });
  const yamlPrefixAfter = await call(`${yamlPrefixBase}/export/en?flat=true`, { token: at });
  check('YAML prefix-collision fallback keeps punctuation neighbors and reimports all translations unchanged',
    yamlPrefixSave.status === 201 && yamlPrefixExport.status === 200 && yamlPrefixBody.includes('(flat: a key is a dot-prefix of another)') &&
    yamlPrefixRound.status === 201 && yamlPrefixRound.json?.translationsUpserted === 0 && yamlPrefixRound.json?.unchangedSkipped === 4 &&
    yamlPrefixAfter.status === 200 && Object.keys(yamlPrefixAfter.json).length === 4 &&
    Object.entries(yamlPrefixEntries).every(([name, value]) => yamlPrefixAfter.json[name] === value));

  // Import bundle: export a zip from FMT and import it into a fresh project.
  const proj2 = (await call('/projects', { token: at, method: 'POST', body: { name: 'FMT2', slug: 'fmt2', locales: ['en', 'he'] } })).json;
  const P2 = `/projects/${proj2.id}`;
  const expZip = Buffer.from(await (await fetch(`${API}${P}/export-bundle/json`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer());
  for (const format of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    const badExport = await call(`${P}/export-bundle/${format}`, { token: at });
    check(`inherited-name bundle export ${format} rejects400`, badExport.status === 400, `got ${badExport.status}`);
    const badImport = await fetch(`${API}${P2}/import-bundle/${format}`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: expZip });
    check(`inherited-name bundle import ${format} rejects400`, badImport.status === 400, `got ${badImport.status}`);
  }
  const bundleProbeBefore = JSON.stringify({ keys: (await call(`${P2}/keys`, { token: at })).json, runs: (await call(`${P2}/imports`, { token: at })).json, snapshots: (await call(`${P2}/snapshots`, { token: at })).json });
  for (const query of ['branch=main&branch=main', 'branch=main&branch=other', 'branch=&branch=']) {
    const path = `${API}${P2}/import-bundle/json?${query}`;
    check(`bundle import repeated branch400 ${query}`, (await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: expZip })).status === 400);
    check(`bundle import repeated branch auth401 ${query}`, (await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/zip' }, body: expZip })).status === 401);
    check(`bundle import repeated branch nonmember404 ${query}`, (await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${bt}` }, body: expZip })).status === 404);
  }
  const bundleProbeAfter = JSON.stringify({ keys: (await call(`${P2}/keys`, { token: at })).json, runs: (await call(`${P2}/imports`, { token: at })).json, snapshots: (await call(`${P2}/snapshots`, { token: at })).json });
  check('invalid bundle import branch creates no keys runs snapshots', bundleProbeAfter === bundleProbeBefore);

  const zipSource = execFileSync('node_modules/.bin/esbuild', ['apps/api/src/app/translations/zip.ts', '--bundle', '--platform=node', '--format=esm'], { encoding: 'utf8' });
  const { buildZip: buildFixtureZip } = await import('data:text/javascript;base64,'+Buffer.from(zipSource).toString('base64'));
  const yamlDirectiveZip=buildFixtureZip([
    {name:'he.yaml',data:Buffer.from('%YAML 1.1\n---\nhe:\n  yaml.directive-rejected: never persisted\n')},
    {name:'en.yaml',data:Buffer.from('%YAML 1.2\n---\nen:\n  yaml.directive-neighbor: "  Neighbor  "\n')},
  ]);
  const yamlDirectiveZipBefore=await emptySourceExport();
  const yamlDirectiveZipResponse=await fetch(`${API}${P}/import-bundle/yaml`,{method:'POST',headers:{Authorization:`Bearer ${at}`,'Content-Type':'application/zip'},body:yamlDirectiveZip});
  const yamlDirectiveZipReceipt=await yamlDirectiveZipResponse.json();
  check('YAML ZIP explains the refused locale declaration and imports a separately valid locale',yamlDirectiveZipResponse.status===201&&
    yamlDirectiveZipReceipt.failedLocales?.length===1&&yamlDirectiveZipReceipt.failedLocales[0].locale==='he'&&yamlDirectiveZipReceipt.failedLocales[0].status===400&&
    yamlDirectiveZipReceipt.failedLocales[0].error==='Use at most one %YAML 1.2 declaration before a standalone --- line. Other directives or versions are not supported.'&&
    yamlDirectiveZipReceipt.imported?.[0]?.locale==='en'&&JSON.stringify(await emptySourceExport())===JSON.stringify(yamlDirectiveZipBefore)&&
    (await call(`${P}/export/en?flat=true`,{token:at})).json?.['yaml.directive-neighbor']==='  Neighbor  ');

  // XLSX import: Key/Value columns, shared and inline strings, plural rows.
  const xlsxBook = buildFixtureZip([
    { name: 'xl/workbook.xml', data: Buffer.from('<workbook><sheets><sheet name="S" sheetId="1" r:id="rId1"/></sheets></workbook>') },
    { name: 'xl/_rels/workbook.xml.rels', data: Buffer.from('<Relationships><Relationship Id="rId1" Type="worksheet" Target="worksheets/sheet1.xml"/></Relationships>') },
    { name: 'xl/sharedStrings.xml', data: Buffer.from('<sst><si><t>Key</t></si><si><t>Value</t></si><si><t>xlsx.title</t></si><si><t>גיליון</t></si></sst>') },
    { name: 'xl/worksheets/sheet1.xml', data: Buffer.from('<worksheet><sheetData>' +
      '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c></row>' +
      '<row r="2"><c r="A2" t="s"><v>2</v></c><c r="B2" t="s"><v>3</v></c></row>' +
      '<row r="3"><c r="A3" t="inlineStr"><is><t>xlsx.files[other]</t></is></c><c r="B3" t="inlineStr"><is><t>קבצים</t></is></c></row>' +
      '</sheetData></worksheet>') },
  ]);
  const xlsxImport = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xlsx: xlsxBook.toString('base64') } });
  const xlsxFlat = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLSX import reads shared and inline strings', xlsxImport.status === 201 && xlsxImport.json.translationsUpserted === 2 && xlsxFlat['xlsx.title'] === 'גיליון' && xlsxFlat['xlsx.files'] === 'קבצים', JSON.stringify(xlsxImport.json));
  const xlsxCsv = await (await fetch(`${API}${P}/export/he/csv?mode=raw`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('XLSX plural row becomes a plural key', xlsxCsv.includes('xlsx.files[other],קבצים'), xlsxCsv.split('\r\n').filter((l) => l.includes('xlsx.files')).join(' | '));
  const xlsxNotZip = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xlsx: Buffer.from('nope').toString('base64') } });
  check('XLSX body that is not a zip rejects', xlsxNotZip.status === 400 && xlsxNotZip.json.code === 'XLSX_CATALOG_REJECTED', JSON.stringify(xlsxNotZip.json));
  const xlsxNoHeader = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xlsx: buildFixtureZip([{ name: 'xl/worksheets/sheet1.xml', data: Buffer.from('<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>name</t></is></c></row></sheetData></worksheet>') }]).toString('base64') } });
  check('XLSX sheet without the Key,Value header rejects', xlsxNoHeader.status === 400 && xlsxNoHeader.json.code === 'XLSX_CATALOG_REJECTED', JSON.stringify(xlsxNoHeader.json));
  const xlsxExport = await fetch(`${API}${P}/export/he/xlsx`, { headers: { Authorization: `Bearer ${at}` } });
  const xlsxBytes = Buffer.from(await xlsxExport.arrayBuffer());
  check('XLSX export content-type, attachment name and zip magic',
    (xlsxExport.headers.get('content-type') || '').includes('spreadsheetml.sheet') && (xlsxExport.headers.get('content-disposition') || '').includes('he.xlsx') && xlsxBytes.subarray(0, 2).toString() === 'PK',
    `${xlsxExport.headers.get('content-type')} ${xlsxExport.headers.get('content-disposition')}`);
  const xlsxBack = await call(`${P}/import/en`, { token: at, method: 'POST', body: { xlsx: xlsxBytes.toString('base64') } });
  const xlsxBackFlat = await (await fetch(`${API}${P}/export/en?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('XLSX export re-imports the same values',
    xlsxBack.status === 201 && xlsxBack.json.failed === 0 && xlsxBackFlat['xlsx.title'] === 'גיליון' && xlsxBackFlat['xlsx.files'] === 'קבצים',
    JSON.stringify(xlsxBack.json));
  check('XLSX export is denied across teams', (await fetch(`${API}${P}/export/he/xlsx`, { headers: { Authorization: `Bearer ${bt}` } })).status === 404);
  const xlsxBundleRes = await fetch(`${API}${P}/export-bundle/xlsx`, { headers: { Authorization: `Bearer ${at}` } });
  const xlsxBundleBytes = Buffer.from(await xlsxBundleRes.arrayBuffer());
  const xlsxBundle = readZip(xlsxBundleBytes);
  check('xlsx bundle entry byte-equals the single-locale export',
    xlsxBundle.get('he.xlsx')?.equals(xlsxBytes) && xlsxBundle.has('en.xlsx'), [...xlsxBundle.keys()].join(','));
  const xlsxBundleImport = await fetch(`${API}${P2}/import-bundle/xlsx`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: xlsxBundleBytes });
  const xlsxBundleReceipt = await xlsxBundleImport.json();
  const p2Flat = await (await fetch(`${API}${P2}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('xlsx bundle import applies every locale',
    xlsxBundleImport.status === 201 && (xlsxBundleReceipt.failedLocales ?? []).length === 0 && xlsxBundleReceipt.imported?.length === 2 && p2Flat['xlsx.title'] === 'גיליון',
    JSON.stringify({ imported: xlsxBundleReceipt.imported?.length, failed: xlsxBundleReceipt.failedLocales }));
  const resxModeZip=buildFixtureZip([
    {name:'he.resx',data:Buffer.from(resxModeFixture('value','private-mode'))},
    {name:'en.resx',data:Buffer.from('<root><data name="resx.mode-neighbor" xml:space="default"><value>  Neighbor  </value></data></root>')},
  ]);
  const resxModeZipResponse=await fetch(`${API}${P}/import-bundle/resx`,{method:'POST',headers:{Authorization:`Bearer ${at}`,'Content-Type':'application/zip'},body:resxModeZip});
  const resxModeReceipt=await resxModeZipResponse.json();
  const resxModeTarget=(await call(`${P}/export/he?flat=true`,{token:at})).json;
  check('RESX ZIP rejects the locale with an unsupported whitespace mode and saves the valid neighbor exactly',resxModeZipResponse.status===201&&
    resxModeReceipt.failedLocales?.length===1&&resxModeReceipt.failedLocales[0].locale==='he'&&resxModeReceipt.failedLocales[0].status===400&&
    resxModeReceipt.failedLocales[0].error==='RESX xml:space must be default or preserve, or omitted.'&&
    resxModeReceipt.imported?.[0]?.locale==='en'&&!Object.hasOwn(resxModeTarget,'resx.whitespace-sibling')&&
    resxModeTarget['resx.title']===resxBefore['resx.title']&&(await call(`${P}/export/en?flat=true`,{token:at})).json?.['resx.mode-neighbor']==='  Neighbor  ');
  const whitespaceModeBundle=buildFixtureZip([
    {name:'he.xlf',data:Buffer.from(badModeXliff('target'))},
    {name:'en.xlf',data:Buffer.from('<xliff><file target-language="en" xml:space="default"><body><trans-unit id="xliff.mode-neighbor"><source>Base</source><target>  Neighbor  </target></trans-unit></body></file></xliff>')},
  ]);
  const whitespaceModeZip=await fetch(`${API}${P}/import-bundle/xliff`,{method:'POST',headers:{Authorization:`Bearer ${at}`,'Content-Type':'application/zip'},body:whitespaceModeBundle});
  const whitespaceModeReceipt=await whitespaceModeZip.json();
  check('XLIFF ZIP rejects the locale with an unsupported whitespace mode, but imports a valid neighbor',whitespaceModeZip.status===201 &&
    whitespaceModeReceipt.failedLocales?.length===1 && whitespaceModeReceipt.failedLocales[0].locale==='he' &&
    whitespaceModeReceipt.failedLocales[0].status===400 && whitespaceModeReceipt.failedLocales[0].error==='XLIFF xml:space must be default or preserve, or omitted.' &&
    whitespaceModeReceipt.imported?.[0]?.locale==='en' && !Object.hasOwn(await emptySourceExport(),'xliff.mode-sibling') &&
    (await call(`${P}/export/en?flat=true`,{token:at})).json?.['xliff.mode-neighbor']==='  Neighbor  ');
  const invalidEquivZip=buildFixtureZip([
    {name:'he.xlf',data:Buffer.from(equivXliff('unsupported-mode').xliff.replaceAll('xliff.equiv.','xliff.equiv-zip.'))},
    {name:'en.xlf',data:Buffer.from('<xliff><file target-language="en"><body><trans-unit id="xliff.equiv-zip.neighbor"><source>Source</source><target equiv-trans="no">  Neighbor  </target></trans-unit></body></file></xliff>')},
  ]);
  const equivZipBefore=await emptySourceExport();
  const equivZipResponse=await fetch(`${API}${P}/import-bundle/xliff`,{method:'POST',headers:{Authorization:`Bearer ${at}`,'Content-Type':'application/zip'},body:invalidEquivZip});
  const equivZipReceipt=await equivZipResponse.json();
  check('XLIFF ZIP gives fixed equivalence advice for the refused locale and imports the valid neighbor',equivZipResponse.status===201&&
    equivZipReceipt.failedLocales?.length===1&&equivZipReceipt.failedLocales[0].locale==='he'&&equivZipReceipt.failedLocales[0].status===400&&
    equivZipReceipt.failedLocales[0].error==='XLIFF target equiv-trans must be yes or no, or omitted.'&&equivZipReceipt.imported?.[0]?.locale==='en'&&
    JSON.stringify(await emptySourceExport())===JSON.stringify(equivZipBefore)&&
    (await call(`${P}/export/en?flat=true`,{token:at})).json?.['xliff.equiv-zip.neighbor']==='  Neighbor  ');
  const protectedBundle = buildFixtureZip([{name:'he.xlf',data:Buffer.from(protectedXliff)}]);
  const androidProtectedZip = buildFixtureZip([{name:'he.xml',data:Buffer.from('<resources><item type="string" name="zip_protected" translatable="false" formatted="false">No write %s %d</item></resources>')}]);
  const androidProtectedResponse = await fetch(`${API}${P}/import-bundle/android`,{method:'POST',
    headers:{Authorization:`Bearer ${at}`,'Content-Type':'application/zip'},body:androidProtectedZip});
  const androidProtectedReceipt = await androidProtectedResponse.json();
  check('Android ZIP receipt reports protected resources per locale without adding a skipped entry',androidProtectedResponse.status===201 &&
    androidProtectedReceipt.imported?.[0]?.nonTranslatableSkipped===1 && androidProtectedReceipt.imported?.[0]?.translationsUpserted===0 &&
    androidProtectedReceipt.skipped?.length===0 && !Object.hasOwn((await call(`${P}/export/he?flat=true`,{token:at})).json,'zip_protected'));

  const protectedBundleResponse = await fetch(`${API}${P}/import-bundle/xliff`,{method:'POST',
    headers:{'Content-Type':'application/zip',Authorization:`Bearer ${at}`},body:protectedBundle});
  const protectedBundleReceipt = await protectedBundleResponse.json();
  check('XLIFF ZIP receipt reports non-translatable and source-only units separately for its locale',protectedBundleResponse.status===201 &&
    protectedBundleReceipt.imported?.[0]?.locale==='he' && protectedBundleReceipt.imported[0].nonTranslatableSkipped===2 &&
    protectedBundleReceipt.imported[0].untranslatedSkipped===1 && protectedBundleReceipt.imported[0].unchangedSkipped===1);
  const zipXliffLocale = (key, value) => `<xliff><file target-language="he"><body><trans-unit id="${key}"><source>s</source><target>${value}</target></trans-unit></body></file></xliff>`;
  const localeXliffZip = buildFixtureZip([
    { name: 'en.xlf', data: Buffer.from(zipXliffLocale('xliff.zip_wrong_language', 'Do not save')) },
    { name: 'he.xlf', data: Buffer.from(zipXliffLocale('xliff.zip_right_language', 'Save')) },
  ]);
  const localeXliffZipResponse = await fetch(`${API}${P2}/import-bundle/xliff`, { method: 'POST', headers: {
    'Content-Type': 'application/zip', Authorization: `Bearer ${at}`,
  }, body: localeXliffZip });
  const localeXliffReceipt = await localeXliffZipResponse.json();
  const enAfterXliffZip = (await call(`${P2}/export/en?flat=true`, { token: at })).json;
  const heAfterXliffZip = (await call(`${P2}/export/he?flat=true`, { token: at })).json;
  check('XLIFF ZIP checks target-language per filename-selected locale and still accepts its matching neighbor',
    localeXliffZipResponse.status === 201 && localeXliffReceipt.failedLocales?.length === 1 &&
    localeXliffReceipt.failedLocales[0].locale === 'en' && localeXliffReceipt.failedLocales[0].status === 400 &&
    localeXliffReceipt.imported?.length === 1 && localeXliffReceipt.imported[0].locale === 'he' &&
    !Object.hasOwn(enAfterXliffZip, 'xliff.zip_wrong_language') && heAfterXliffZip['xliff.zip_right_language'] === 'Save');
  const encodingProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'Encoding fixture', slug: 'encoding-fixture', locales: ['en', 'he'] } })).json;
  const encodingBase = `/projects/${encodingProject.id}`;
  for (const [label, invalid] of [['invalid', Buffer.from([0xff])], ['truncated', Buffer.from([0xe2,0x82])], ['overlong', Buffer.from([0xc0,0xaf])]]) {
    const archive = buildFixtureZip([
      { name: 'en.json', data: Buffer.concat([Buffer.from('{"bad":"'), invalid, Buffer.from('"}')]) },
      { name: 'he.json', data: Buffer.from(JSON.stringify({ literal: 'valid replacement '+String.fromCharCode(0xfffd) })) },
    ]);
    const response = await fetch(`${API}${encodingBase}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: archive });
    const result = await response.json();
    check(`bundle ${label} UTF8 reports locale400 without replacement import`, response.status === 201 && result.failedLocales?.some(l => l.locale === 'en' && l.status === 400 && /UTF-8/.test(l.error)) && !result.imported?.some(l => l.locale === 'en'));
    check(`bundle ${label} UTF8 valid neighbor still imports exact replacement character`, result.imported?.some(l => l.locale === 'he') && (await call(`${encodingBase}/export/he?flat=true`, { token: at })).json.literal === 'valid replacement '+String.fromCharCode(0xfffd));
    const encodingRuns = (await call(`${encodingBase}/imports`, { token: at })).json;
    const encodingSnaps = (await call(`${encodingBase}/snapshots`, { token: at })).json;
    check(`bundle ${label} UTF8 invalid locale creates no key run or snapshot`, Object.keys((await call(`${encodingBase}/export/en?flat=true`, { token: at })).json).length === 0 && encodingRuns.every(r => r.localeCode !== 'en') && encodingSnaps.length === encodingRuns.length);
  }

  for (const [index, invalidJson] of ['{bad', 'null', '[]', '["wrong"]', '"string"', '42', 'true'].entries()) {
    const archive = buildFixtureZip([
      { name: 'en.json', data: Buffer.from(invalidJson) },
      { name: 'he.json', data: Buffer.from(JSON.stringify({ neighbor: `valid ${index}` })) },
    ]);
    const response = await fetch(`${API}${encodingBase}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: archive });
    const result = await response.json();
    check(`bundle invalid JSON root locale400 ${index}`, response.status === 201 && result.failedLocales?.some(l => l.locale === 'en' && l.status === 400 && /JSON/.test(l.error)) && !result.imported?.some(l => l.locale === 'en'));
    check(`bundle invalid JSON valid neighbor continues ${index}`, result.imported?.some(l => l.locale === 'he') && (await call(`${encodingBase}/export/he?flat=true`, { token: at })).json.neighbor === `valid ${index}`);
    const runs = (await call(`${encodingBase}/imports`, { token: at })).json;
    const snaps = (await call(`${encodingBase}/snapshots`, { token: at })).json;
    check(`bundle invalid JSON creates no invalid-locale state ${index}`, Object.keys((await call(`${encodingBase}/export/en?flat=true`, { token: at })).json).length === 0 && runs.every(r => r.localeCode !== 'en') && snaps.length === runs.length);
  }

  const bomArchive = buildFixtureZip([
    { name: 'en.json', data: Buffer.from('\uFEFF'+JSON.stringify({ 'bom.literal': 'left\uFEFFright' })) },
    { name: 'he.json', data: Buffer.from('\uFEFF\uFEFF'+JSON.stringify({ 'bom.invalid': 'should not import' })) },
  ]);
  const bomResponse = await fetch(`${API}${encodingBase}/import-bundle/json`, { method: 'POST',
    headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: bomArchive });
  const bomResult = await bomResponse.json();
  const bomEn = await call(`${encodingBase}/export/en?flat=true`, { token: at });
  const bomHe = await call(`${encodingBase}/export/he?flat=true`, { token: at });
  check('bundle JSON accepts one leading BOM without changing translation text', bomResponse.status === 201 &&
    bomResult.imported?.some(l => l.locale === 'en' && l.translationsUpserted === 1) &&
    bomEn.status === 200 && bomEn.json?.['bom.literal'] === 'left\uFEFFright');
  check('bundle JSON rejects two leading BOMs without writing the invalid locale',
    bomResult.failedLocales?.some(l => l.locale === 'he' && l.status === 400 && /valid JSON/.test(l.error)) &&
    bomHe.status === 200 && bomHe.json?.['bom.invalid'] === undefined);

  const importEncodingZip = async (format, entries) => {
    const response = await fetch(`${API}${encodingBase}/import-bundle/${format}`, {method:'POST',
      headers:{'Content-Type':'application/zip',Authorization:`Bearer ${at}`}, body:buildFixtureZip(entries)});
    return {status:response.status, json:await response.json()};
  };
  const potSafety = (await call('/projects',{token:at,method:'POST',body:{name:'POT template fixture',slug:'pot-template-fixture',locales:['en','he']}})).json;
  const potSafetyPath = `/projects/${potSafety.id}`;
  await call(`${potSafetyPath}/import/en`,{token:at,method:'POST',body:{entries:{title:'Keep this'}}});
  const readPotSafety = async () => ({
    translations:(await call(`${potSafetyPath}/export/en?flat=true`,{token:at})).json,
    runs:(await call(`${potSafetyPath}/imports`,{token:at})).json,
    snapshots:(await call(`${potSafetyPath}/snapshots`,{token:at})).json,
  });
  const beforePotSafety = await readPotSafety();
  const populatedPot = 'msgid "new.blank"\nmsgstr ""\n\nmsgid "title"\nmsgstr ""\n"New text"\n';
  const potPreviewSafety = await call(`${potSafetyPath}/import/en?dryRun=true`,{token:at,method:'POST',body:{pot:populatedPot}});
  const potWriteSafety = await call(`${potSafetyPath}/import/en`,{token:at,method:'POST',body:{pot:populatedPot}});
  const afterPotSafety = await readPotSafety();
  check('populated POT rejects preview and import as a whole without changing saved text or creating history',
    [potPreviewSafety,potWriteSafety].every(r=>r.status===400&&String(r.json?.message).includes('non-empty msgstr')) &&
    beforePotSafety.translations.title==='Keep this' && JSON.stringify(afterPotSafety)===JSON.stringify(beforePotSafety));
  const potSafetyBundleResponse = await fetch(`${API}${potSafetyPath}/import-bundle/pot`,{method:'POST',
    headers:{'Content-Type':'application/zip',Authorization:`Bearer ${at}`},body:buildFixtureZip([
      {name:'en.pot',data:Buffer.from('msgid "zip.bad"\nmsgstr " "\n')},
      {name:'he.pot',data:Buffer.from('msgid "zip.good"\nmsgstr ""\n')},
    ])});
  const potSafetyBundle = await potSafetyBundleResponse.json();
  check('POT bundle rejects a populated locale file while importing its valid template neighbor',
    potSafetyBundleResponse.status===201 && potSafetyBundle.failedLocales?.some(row=>row.locale==='en'&&row.status===400&&row.error.includes('non-empty msgstr')) &&
    !potSafetyBundle.imported?.some(row=>row.locale==='en') && potSafetyBundle.imported?.some(row=>row.locale==='he'&&row.keysCreated===1) &&
    (await call(`${potSafetyPath}/export/en?flat=true`,{token:at})).json['zip.bad']===undefined &&
    (await call(`${potSafetyPath}/export/he?flat=true`,{token:at})).json['zip.good']==='');
  const deliveredPo = await call(`${potSafetyPath}/import/en`,{token:at,method:'POST',body:{po:'msgid "title"\nmsgstr "Intentional update"\n'}});
  check('PO still imports populated msgstr as intentional translation delivery', deliveredPo.status===201 &&
    (await call(`${potSafetyPath}/export/en?flat=true`,{token:at})).json.title==='Intentional update');

  const duplicateJson = await importEncodingZip('json', [
    {name:'en.json',data:Buffer.from(String.raw`{"bom":{"literal":"bad","li\u0074eral":"worse"},"duplicateNew":"no"}`)},
    {name:'he.json',data:Buffer.from('{"neighbor":{"a":{"name":"first"},"b":{"name":"second"}}}')},
  ]);
  const duplicateJsonEn = (await call(`${encodingBase}/export/en?flat=true`, {token:at})).json;
  const duplicateJsonHe = (await call(`${encodingBase}/export/he?flat=true`, {token:at})).json;
  check('bundle JSON duplicate decoded object names fail only the affected locale without writes',
    duplicateJson.status===201 && duplicateJson.json.failedLocales?.some(row=>row.locale==='en'&&row.status===400&&row.error.includes('duplicate object names')) &&
    !duplicateJson.json.imported?.some(row=>row.locale==='en') && duplicateJsonEn['bom.literal']==='left\uFEFFright' && duplicateJsonEn.duplicateNew===undefined &&
    duplicateJson.json.imported?.some(row=>row.locale==='he'&&row.translationsUpserted===2) &&
    duplicateJsonHe['neighbor.a.name']==='first' && duplicateJsonHe['neighbor.b.name']==='second');
  for (const [format,ext,text] of [
    ['arb','arb','\uFEFF{"@@locale":"he","first.bom":"left\uFEFFright","second.bom":"saved"}'],
    ['yaml','yaml','\uFEFFfirst.bom: "left\uFEFFright"\nsecond.bom: saved\n'],
  ]) {
    const zip=await importEncodingZip(format,[{name:`he.${ext}`,data:Buffer.from(text.replaceAll('.bom',`.bom.${format}`))}]);
    const values=(await call(`${encodingBase}/export/he?flat=true`,{token:at})).json;
    check(`${format.toUpperCase()} ZIP accepts one UTF-8 BOM and preserves a literal marker inside the value`,
      zip.status===201 && zip.json.imported?.some(row=>row.locale==='he'&&row.translationsUpserted===2) &&
      values[`first.bom.${format}`]==='left\uFEFFright' && values[`second.bom.${format}`]==='saved');
  }
  const arbLocaleZip = await importEncodingZip('arb',[
    {name:'en.arb',data:Buffer.from(JSON.stringify({'@@locale':'he','arb.zip.wrong':'Do not save'}))},
    {name:'he.arb',data:Buffer.from(JSON.stringify({'@@locale':'HE','arb.zip.right':'Saved'}))},
  ]);
  check('ARB ZIP checks each declared locale against the filename-selected locale',arbLocaleZip.status===201 &&
    arbLocaleZip.json.failedLocales?.some(row=>row.locale==='en'&&row.status===400) &&
    arbLocaleZip.json.imported?.some(row=>row.locale==='he'&&row.translationsUpserted===1) &&
    (await call(`${encodingBase}/export/he?flat=true`,{token:at})).json['arb.zip.right']==='Saved' &&
    !Object.hasOwn((await call(`${encodingBase}/export/en?flat=true`,{token:at})).json,'arb.zip.wrong'));
  const propsBomZip = await importEncodingZip('properties',[{name:'he.properties',data:Buffer.from('\uFEFFprops.zip.bom=ready')}]);
  const propsBomZipValues = (await call(`${encodingBase}/export/he?flat=true`,{token:at})).json;
  check('properties ZIP strips the UTF-8 BOM before the first key',propsBomZip.status===201 &&
    propsBomZip.json.imported?.some(row=>row.locale==='he'&&row.translationsUpserted===1) &&
    propsBomZipValues['props.zip.bom']==='ready' && !Object.hasOwn(propsBomZipValues,'\uFEFFprops.zip.bom'));

  const iosEncodingKey = 'ios.bundle.encoding';
  const iosPair = await importEncodingZip('ios', [
    {name:'en.strings', data:Buffer.from(`\uFEFF"${iosEncodingKey}" = "hello 😀";`, 'utf16le')},
    {name:'he.strings', data:Buffer.from(`\uFEFF"${iosEncodingKey}" = "שלום 😀";`, 'utf16le').swap16()},
  ]);
  const iosEn = (await call(`${encodingBase}/export/en?flat=true`, {token:at})).json;
  const iosHe = (await call(`${encodingBase}/export/he?flat=true`, {token:at})).json;
  check('iOS ZIP imports BOM-marked UTF-16LE and UTF-16BE by their respective locale filenames', iosPair.status === 201 &&
    iosPair.json.imported?.length === 2 && iosPair.json.failedLocales?.length === 0 && iosEn[iosEncodingKey] === 'hello 😀' && iosHe[iosEncodingKey] === 'שלום 😀');
  const iosMixed = await importEncodingZip('ios', [
    {name:'en.strings', data:Buffer.from([0xFF,0xFE,0x00,0xD8])},
    {name:'he.strings', data:Buffer.from(`"${iosEncodingKey}" = "neighbor remains valid 😀";`)},
  ]);
  check('iOS ZIP malformed UTF-16 fails only that locale, keeps saved data, and accepts neighboring UTF-8', iosMixed.status === 201 &&
    iosMixed.json.failedLocales?.some(l => l.locale === 'en' && l.status === 400 && /UTF-16 with a BOM/.test(l.error)) &&
    iosMixed.json.imported?.some(l => l.locale === 'he') &&
    (await call(`${encodingBase}/export/en?flat=true`, {token:at})).json?.[iosEncodingKey] === 'hello 😀' &&
    (await call(`${encodingBase}/export/he?flat=true`, {token:at})).json?.[iosEncodingKey] === 'neighbor remains valid 😀');
  const xlfEncodingKey = 'xliff.bundle.encoding';
  const encodedXlf = (locale, value) => `<?xml version="1.0" encoding="UTF-16"?><xliff version="1.2"><file target-language="${locale}"><body><trans-unit id="${xlfEncodingKey}"><source>Hello</source><target>${value}</target></trans-unit></body></file></xliff>`;
  const xlfPair = await importEncodingZip('xliff', [
    {name:'en.xlf', data:Buffer.from('\uFEFF'+encodedXlf('en','hello 😀'),'utf16le')},
    {name:'he.xlf', data:Buffer.from('\uFEFF'+encodedXlf('he','שלום 😀'),'utf16le').swap16()},
  ]);
  const readXlfValue = async locale => (await call(`${encodingBase}/export/${locale}?flat=true`,{token:at})).json?.[xlfEncodingKey];
  check('XLIFF ZIP decodes BOM-marked UTF-16 in both byte orders', xlfPair.status === 201 &&
    xlfPair.json.imported?.length === 2 && xlfPair.json.failedLocales?.length === 0 &&
    await readXlfValue('en') === 'hello 😀' && await readXlfValue('he') === 'שלום 😀');
  const wrongXlf = await importEncodingZip('xliff', [
    {name:'en.xlf',data:Buffer.from(encodedXlf('en','must not overwrite'),'utf16le')},
    {name:'he.xlf',data:Buffer.from([0xfe,0xff,0xd8,0x00])},
  ]);
  check('XLIFF ZIP refuses BOM-less and malformed UTF-16 with locale errors without updating either locale', wrongXlf.status === 201 &&
    wrongXlf.json.imported?.length === 0 && wrongXlf.json.failedLocales?.length === 2 &&
    wrongXlf.json.failedLocales.every(l=>l.status===400 && l.error.includes('UTF-16 with a BOM')) &&
    await readXlfValue('en') === 'hello 😀' && await readXlfValue('he') === 'שלום 😀');
  const resxEncodingKey = 'resx.bundle.encoding';
  const encodedResx = value => `<?xml version="1.0" encoding="utf-16"?><root><data name="${resxEncodingKey}" xml:space="preserve"><value>${value}</value></data></root>`;
  const resxPair = await importEncodingZip('resx',[
    {name:'en.resx',data:Buffer.from('\uFEFF'+encodedResx('  hello 😀  '),'utf16le')},
    {name:'he.resx',data:Buffer.from('\uFEFF'+encodedResx('שלום 😀'),'utf16le').swap16()},
  ]);
  const readResxValue = async locale => (await call(`${encodingBase}/export/${locale}?flat=true`,{token:at})).json?.[resxEncodingKey];
  check('RESX ZIP accepts BOM-marked UTF-16 in both byte orders with exact text and spacing',resxPair.status===201 &&
    resxPair.json.imported?.length===2 && resxPair.json.failedLocales?.length===0 &&
    await readResxValue('en')==='  hello 😀  ' && await readResxValue('he')==='שלום 😀');
  const badResx = await importEncodingZip('resx',[
    {name:'en.resx',data:Buffer.from(encodedResx('do not save'),'utf16le')},
    {name:'he.resx',data:Buffer.from([0xfe,0xff,0xd8,0x00])},
  ]);
  check('RESX ZIP rejects BOM-less and malformed UTF-16 and keeps existing values',badResx.status===201 && badResx.json.imported?.length===0 &&
    badResx.json.failedLocales?.length===2 && badResx.json.failedLocales.every(l=>l.status===400 && l.error.includes('RESX')) &&
    await readResxValue('en')==='  hello 😀  ' && await readResxValue('he')==='שלום 😀');
  const androidEncodingKey = 'android_bundle_encoding';
  const androidPluralKey = 'android_bundle_count';
  const encodedAndroid = (text,count) => `<?xml version="1.0" encoding="UTF-16"?><resources><string name="${androidEncodingKey}">${text}</string>` +
    `<plurals name="${androidPluralKey}"><item quantity="other">${count}</item></plurals></resources>`;
  const androidPair = await importEncodingZip('android',[
    {name:'en.xml',data:Buffer.from('\uFEFF'+encodedAndroid('Hello 😀','Many 😀'),'utf16le')},
    {name:'he.xml',data:Buffer.from('\uFEFF'+encodedAndroid('שלום 😀','רבים 😀'),'utf16le').swap16()},
  ]);
  const readAndroid = async () => (await call(`${encodingBase}/keys`,{token:at})).json.filter(k=>[androidEncodingKey,androidPluralKey].includes(k.name));
  const androidBefore = await readAndroid();
  const androidValues = androidBefore.find(k=>k.name===androidEncodingKey)?.translations;
  const androidForms = androidBefore.find(k=>k.name===androidPluralKey)?.translations;
  check('Android XML ZIP accepts BOM-marked UTF-16LE and UTF-16BE for exact strings and plural text', androidPair.status===201 &&
    androidPair.json.imported?.length===2 && androidPair.json.failedLocales?.length===0 &&
    androidValues?.some(t=>t.localeCode==='en' && t.value==='Hello 😀') && androidValues?.some(t=>t.localeCode==='he' && t.value==='שלום 😀') &&
    androidForms?.some(t=>t.localeCode==='en' && t.pluralForms?.other==='Many 😀') && androidForms?.some(t=>t.localeCode==='he' && t.pluralForms?.other==='רבים 😀'));
  const badAndroid = await importEncodingZip('android',[
    {name:'en.xml',data:Buffer.from(encodedAndroid('should not overwrite','no'),'utf16le')},
    {name:'he.xml',data:Buffer.from([0xfe,0xff,0xd8,0x00])},
  ]);
  check('Android XML ZIP refuses malformed and BOM-less UTF-16 and does not change existing strings or plural forms',badAndroid.status===201 &&
    badAndroid.json.imported?.length===0 && badAndroid.json.failedLocales?.length===2 &&
    badAndroid.json.failedLocales.every(l=>l.status===400 && l.error.includes('Android XML')) &&
    JSON.stringify(await readAndroid())===JSON.stringify(androidBefore));
  const sdEncodingKey = 'stringsdict.bundle.encoding';
  const encodedSd = (one,other) => `<?xml version="1.0" encoding="UTF-16"?><plist version="1.0"><dict><key>${sdEncodingKey}</key>` +
    `<dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>one</key><string>${one}</string>` +
    `<key>other</key><string>${other}</string></dict></dict></plist>`;
  const sdPair = await importEncodingZip('stringsdict',[
    {name:'en.stringsdict',data:Buffer.from('\uFEFF'+encodedSd('One 😀','Many 😀'),'utf16le')},
    {name:'he.stringsdict',data:Buffer.from('\uFEFF'+encodedSd('פריט 😀','פריטים 😀'),'utf16le').swap16()},
  ]);
  const readSdEncoding = async () => (await call(`${encodingBase}/keys`,{token:at})).json.find(k=>k.name===sdEncodingKey);
  const sdEncodingBefore = await readSdEncoding();
  const sdEncodingForms = locale => sdEncodingBefore?.translations?.find(t=>t.localeCode===locale)?.pluralForms;
  check('iOS stringsdict ZIP accepts BOM-marked UTF-16 in both byte orders and preserves exact plural text', sdPair.status===201 &&
    sdPair.json.imported?.length===2 && sdPair.json.failedLocales?.length===0 && sdEncodingBefore?.isPlural===true &&
    sdEncodingForms('en')?.one==='One 😀' && sdEncodingForms('en')?.other==='Many 😀' &&
    sdEncodingForms('he')?.one==='פריט 😀' && sdEncodingForms('he')?.other==='פריטים 😀');
  const badSd = await importEncodingZip('stringsdict',[
    {name:'en.stringsdict',data:Buffer.from(encodedSd('no','no'),'utf16le')},
    {name:'he.stringsdict',data:Buffer.from([0xfe,0xff,0xd8,0x00])},
  ]);
  check('iOS stringsdict ZIP rejects BOM-less and malformed UTF-16 and leaves existing plural forms unchanged', badSd.status===201 &&
    badSd.json.imported?.length===0 && badSd.json.failedLocales?.length===2 &&
    badSd.json.failedLocales.every(l=>l.status===400 && l.error.includes('.stringsdict')) &&
    JSON.stringify(await readSdEncoding())===JSON.stringify(sdEncodingBefore));
  const wrongZip = await importEncodingZip('json', [{name:'en.json',data:Buffer.from('\uFEFF{"wrong.encoding":"no"}', 'utf16le')}]);
  check('a UTF-16 JSON ZIP entry remains invalid without writing data', wrongZip.status === 201 &&
    wrongZip.json.failedLocales?.some(l => l.locale === 'en' && l.status === 400 && /UTF-8/.test(l.error)) &&
    !wrongZip.json.imported?.length && (await call(`${encodingBase}/export/en?flat=true`, {token:at})).json?.['wrong.encoding'] === undefined);

  const unicodeImportState = async () => JSON.stringify({
    values:(await call(`${encodingBase}/export/en?flat=true`,{token:at})).json,
    runs:(await call(`${encodingBase}/imports`,{token:at})).json,
  });
  for (const [label, body, expectedCode] of [
    ['key', {entries:{['unicode.invalid.\uD800']:'value','unicode.sibling':'not written'}}, 'IMPORT_TEXT_REJECTED'],
    ['value', {properties:'unicode.invalid=\\uDE00\nunicode.sibling=not written'}, 'IMPORT_TEXT_REJECTED'],
    ['parsed ARB plural form', {arb:JSON.stringify({'unicode.invalid':'{count, plural, one {\uD800} other {valid}}'})}, 'IMPORT_TEXT_REJECTED'],
    ['XML preflight', {xml:'<resources><plurals name="unicode.invalid"><item quantity="one">\uD800</item><item quantity="other">valid</item></plurals></resources>'}, 'XML_IMPORT_CHARACTERS_REJECTED'],
  ]) {
    const before = await unicodeImportState();
    const preview = await call(`${encodingBase}/import/en?dryRun=true`,{token:at, method:'POST', body});
    const write = await call(`${encodingBase}/import/en`,{token:at, method:'POST', body});
    const after = await unicodeImportState();
    check(`unpaired Unicode in an import ${label} fails preview and write before changing state`, [preview,write].every(r=>r.status===400&&r.json?.code===expectedCode) &&
      String(preview.json?.message).includes('unpaired UTF-16') && String(write.json?.message).includes('unpaired UTF-16') && before === after);
  }
  const nulBaseline = await unicodeImportState();
  const nulBody = { entries:{'unicode.nul':'NUL\u0000text', 'unicode.sibling':'not written'} };
  const nulPreview = await call(`${encodingBase}/import/en?dryRun=true`,{token:at,method:'POST',body:nulBody});
  const nulWrite = await call(`${encodingBase}/import/en`,{token:at,method:'POST',body:nulBody});
  check('decoded NUL rejects the whole catalog before preview or writes',
    [nulPreview,nulWrite].every(r=>r.status===400&&r.json?.code==='IMPORT_TEXT_REJECTED'&&String(r.json?.message).includes('NUL')) &&
    await unicodeImportState() === nulBaseline);
  const validPair = await call(`${encodingBase}/import/en`,{token:at,method:'POST',body:{properties:'unicode.paired=\\uD83D\\uDE00'}});
  check('paired Unicode escapes still store a supplementary character', validPair.status === 201 &&
    (await call(`${encodingBase}/export/en?flat=true`,{token:at})).json?.['unicode.paired'] === '😀');

  const impBundle = await fetch(`${API}${P2}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: expZip });
  const impBundleJson = await impBundle.json();
  check('bundle keeps a single branch in its top-level receipt',impBundle.status===201&&impBundleJson.branch==='main'&&
    impBundleJson.imported?.length>0&&impBundleJson.imported.every(entry=>!Object.hasOwn(entry,'branch')));
  const heIn2 = await (await fetch(`${API}${P2}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('export->import bundle round-trip lands both locales', impBundle.status === 201 && impBundleJson.imported.length === 2 && impBundleJson.skipped.length === 0 && impBundleJson.failedLocales.length === 0 && heIn2['yaml.title'] === 'My App ✓', JSON.stringify({ status: impBundle.status, imported: impBundleJson.imported?.length, failed: impBundleJson.failedLocales }));
  const badFmt = await fetch(`${API}${P2}/import-bundle/nope`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: expZip });
  check('unknown bundle import format rejected (400)', badFmt.status === 400, String(badFmt.status));
  const noZip = await call(`${P2}/import-bundle/json`, { token: at, method: 'POST', body: {} });
  check('bundle import without an application/zip body rejected (400)', noZip.status === 400, String(noZip.status));
  const tampered = Buffer.from(expZip);
  tampered[30 + 'en.json'.length] ^= 0xff; // first entry's first payload byte
  const tamperedRes = await fetch(`${API}${P2}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: tampered });
  check('CRC-tampered bundle rejected (400), nothing imported', tamperedRes.status === 400, String(tamperedRes.status));
  // Entry naming no project locale: skipped with a reason, others land.
  const proj3 = (await call('/projects', { token: at, method: 'POST', body: { name: 'FMT3', slug: 'fmt3', locales: ['en'] } })).json;
  const imp3 = await (await fetch(`${API}/projects/${proj3.id}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: expZip })).json();
  check('bundle entry naming no project locale is skipped with a reason', imp3.imported.length === 1 && imp3.skipped.some((x) => x.name === 'he.json' && x.reason.includes('no project locale')), JSON.stringify(imp3.skipped));
  // Member grant boundary: member ct (he-only in proj2 too) imports he, en is reported failed (403), no abort.
  await call(`${P2}/members`, { token: at, method: 'POST', body: { email: 'c@fmt.io', role: 'MEMBER', allowedLocales: ['he'] } });
  const ctBundle = await (await fetch(`${API}${P2}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${ct}` }, body: expZip })).json();
  check('member bundle import: granted locale imports, other locale reported 403', ctBundle.imported.some((x) => x.locale === 'he') && ctBundle.failedLocales.some((x) => x.locale === 'en' && x.status === 403), JSON.stringify(ctBundle.failedLocales));

  // Hostile archives fail closed with zero writes.
  const p2Before = await (await fetch(`${API}${P2}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const disagree = Buffer.from(expZip);
  disagree.writeUInt16LE(8, 8); // local says deflate, central says store
  const disagreeRes = await fetch(`${API}${P2}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: disagree });
  const cdBase = expZip.length - 22 - (46 + 'en.json'.length) - (46 + 'he.json'.length);
  const overlap = Buffer.from(expZip);
  overlap.writeUInt32LE(expZip.length, cdBase + 24); // first entry size reaches into the central directory
  const overlapRes = await fetch(`${API}${P2}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: overlap });
  const p2After = await (await fetch(`${API}${P2}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('central/local disagreement and overlapping range rejected (400), zero writes', disagreeRes.status === 400 && overlapRes.status === 400 && JSON.stringify(p2Before) === JSON.stringify(p2After), `${disagreeRes.status}/${overlapRes.status}`);

  // Lock boundary through the bundle path: locked key skipped, others land.
  await call(`${P}/import/he`, { token: at, method: 'POST', body: { entries: { plain: 'changed for bundle legs', 'yaml.title': 'changed under lock attempt' } } });
  const zip2 = Buffer.from(await (await fetch(`${API}${P}/export-bundle/json`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer());
  const p2Keys = (await call(`${P2}/keys`, { token: at })).json;
  const p2LockKey = p2Keys.find((k) => k.name === 'yaml.title');
  const p2LockTask = await call(`${P2}/tasks`, { token: at, method: 'POST', body: { title: 'Bundle lock', lockKeys: true, keyIds: [p2LockKey.id] } });
  // Locked-key skips apply to MEMBERs (ADMIN/OWNER override locks), so the
  // lock leg runs as ct; en lands in failedLocales (403), he is partial.
  const lockBundle = await (await fetch(`${API}${P2}/import-bundle/json`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${ct}` }, body: zip2 })).json();
  const p2HeLocked = await (await fetch(`${API}${P2}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const heImp = lockBundle.imported.find((x) => x.locale === 'he') ?? {};
  check('bundle import skips the locked key per locale, others land', heImp.failed === 1 && p2HeLocked['yaml.title'] === 'My App ✓' /* the write path reports counts only; the reason text is covered by the dry-run preview legs */ && p2HeLocked['plain'] === 'changed for bundle legs', JSON.stringify({ failed: heImp.failed, title: p2HeLocked['yaml.title'], plain: p2HeLocked['plain'] }));
  await call(`${P2}/tasks/${p2LockTask.json.id}`, { token: at, method: 'PATCH', body: { status: 'DONE' } });

  // Qt Linguist .ts: import, export, round-trip and the plural rejection.
  const qtIn = '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE TS>\n<TS version="2.1" language="he">\n<context>\n    <name>Main</name>\n' +
    '    <message>\n        <source>qt.greeting</source>\n        <translation>שלום</translation>\n    </message>\n' +
    '    <message>\n        <source>qt.unfinished</source>\n        <translation type="unfinished"></translation>\n    </message>\n' +
    '</context>\n</TS>\n';
  const impQt = await call(`${P}/import/he`, { token: at, method: 'POST', body: { qt: qtIn } });
  check('QT import accepts source/translation pairs and skips unfinished', impQt.status === 201 && impQt.json.translationsUpserted === 1, JSON.stringify(impQt.json));
  const qtHe = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('QT import keys by source text', qtHe['qt.greeting'] === 'שלום' && qtHe['qt.unfinished'] === undefined, JSON.stringify({ g: qtHe['qt.greeting'], u: qtHe['qt.unfinished'] }));
  const qtRes = await fetch(`${API}${P}/export/he/qt`, { headers: { Authorization: `Bearer ${at}` } });
  const qtOut = await qtRes.text();
  check('QT export content-type and document shape',
    (qtRes.headers.get('content-type') || '').includes('xml') && qtOut.includes('<TS version="2.1" language="he">') &&
    qtOut.includes('<source>qt.greeting</source>') && qtOut.includes('<translation>שלום</translation>'),
    qtOut.split('\n').filter((l) => l.includes('qt.greeting')).join(' | '));
  const qtRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { qt: qtOut } });
  check('QT export-import round-trip is stable', qtRound.status === 201 && qtRound.json.unchangedSkipped >= 1, JSON.stringify(qtRound.json));
  const qtBadPlural = await call(`${P}/import/he`, { token: at, method: 'POST', body: { qt: '<TS version="2.1"><context><name>X</name><message numerus="yes"><source>qt.count.bad</source><translation><numerusform>a</numerusform><numerusform>b</numerusform></translation></message></context></TS>' } });
  check('QT numerus form count must match the locale', qtBadPlural.status === 400 && qtBadPlural.json.code === 'QT_CATALOG_REJECTED', JSON.stringify(qtBadPlural.json));
  // Hebrew carries one/two/other in CLDR order; the stored value is "other".
  const qtNumerus = '<?xml version="1.0" encoding="utf-8"?>\n<TS version="2.1" language="he">\n<context>\n    <name>Main</name>\n' +
    '    <message numerus="yes">\n        <source>qt.count.files</source>\n        <translation>\n' +
    '            <numerusform>קובץ אחד</numerusform>\n            <numerusform>שני קבצים</numerusform>\n' +
    '            <numerusform>קבצים</numerusform>\n' +
    '        </translation>\n    </message>\n</context>\n</TS>\n';
  const impQtNumerus = await call(`${P}/import/he`, { token: at, method: 'POST', body: { qt: qtNumerus } });
  check('QT numerus import accepts one form per CLDR category', impQtNumerus.status === 201 && impQtNumerus.json.translationsUpserted === 1, JSON.stringify(impQtNumerus.json));
  const qtNumFlat = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('QT numerus import stores the other form as the value', qtNumFlat['qt.count.files'] === 'קבצים', JSON.stringify({ v: qtNumFlat['qt.count.files'] }));
  const qtNumOut = await (await fetch(`${API}${P}/export/he/qt`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const qtNumAt = qtNumOut.indexOf('<message numerus="yes">\n        <source>qt.count.files</source>');
  const qtNumMsg = qtNumAt < 0 ? '' : qtNumOut.slice(qtNumAt, qtNumOut.indexOf('</message>', qtNumAt));
  const qtNumForms = [...qtNumMsg.matchAll(/<numerusform>(.*?)<\/numerusform>/g)].map((m) => m[1]);
  check('QT export writes one numerusform per category in CLDR order',
    JSON.stringify(qtNumForms) === JSON.stringify(['קובץ אחד', 'שני קבצים', 'קבצים']),
    JSON.stringify({ forms: qtNumForms, msg: qtNumMsg }));
  const qtNumRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { qt: qtNumOut } });
  check('QT numerus export-import round-trip is stable', qtNumRound.status === 201 && qtNumRound.json.failed === 0 && qtNumRound.json.translationsUpserted === 0, JSON.stringify(qtNumRound.json));
  // A plural key holding only some categories cannot be a Qt numerus message:
  // it exports as a plain entry so the file always re-imports.
  const impPartial = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xml: '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <plurals name="qt.count.partial">\n        <item quantity="other">חלקי</item>\n    </plurals>\n</resources>\n' } });
  const qtPartialOut = await (await fetch(`${API}${P}/export/he/qt`, { headers: { Authorization: `Bearer ${at}` } })).text();
  const qtPartialMsg = qtPartialOut.slice(qtPartialOut.indexOf('qt.count.partial') - 60);
  check('QT export falls back to a plain entry when a category is missing',
    !qtPartialMsg.slice(0, qtPartialMsg.indexOf('</message>')).includes('numerus="yes"') && qtPartialMsg.includes('<translation>חלקי</translation>'),
    JSON.stringify({ imp: impPartial.json, msg: qtPartialMsg.slice(0, qtPartialMsg.indexOf('</message>')) }));
  const qtPartialRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { qt: qtPartialOut } });
  check('QT export with a partial plural still re-imports clean', qtPartialRound.status === 201, JSON.stringify(qtPartialRound.json));

  // PHP array: import, export, round-trip and the subset rejection.
  const phpIn = "<?php\n\nreturn [\n    'php.greeting' => 'שלום',\n    'php.quote' => 'it\\'s',\n];\n";
  const impPhp = await call(`${P}/import/he`, { token: at, method: 'POST', body: { php: phpIn } });
  check('PHP import accepts single-quoted pairs', impPhp.status === 201 && impPhp.json.translationsUpserted === 2, JSON.stringify(impPhp.json));
  const phphe = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('PHP import unescapes quotes', phphe['php.quote'] === "it's" && phphe['php.greeting'] === 'שלום', JSON.stringify({ q: phphe['php.quote'] }));
  const phpRes = await fetch(`${API}${P}/export/he/php`, { headers: { Authorization: `Bearer ${at}` } });
  const phpOut = await phpRes.text();
  check('PHP export shape and escaping',
    phpOut.startsWith('<?php') && phpOut.includes("'php.greeting' => 'שלום',") && phpOut.includes("'php.quote' => 'it\\'s',"),
    phpOut.split('\n').filter((l) => l.includes('php.quote')).join(' | '));
  const phpRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { php: phpOut } });
  check('PHP export-import round-trip is stable', phpRound.status === 201 && phpRound.json.unchangedSkipped >= 2, JSON.stringify(phpRound.json));
  const phpBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { php: "<?php return [ 'a' => ['nested'] ];" } });
  check('PHP nested arrays reject the whole file', phpBad.status === 400 && phpBad.json.code === 'PHP_CATALOG_REJECTED', JSON.stringify(phpBad.json));

  // lupdate-style Qt .ts: location and comment metadata are dropped, not rejected.
  const qtMeta = '<?xml version="1.0" encoding="utf-8"?>\n<!DOCTYPE TS>\n<TS version="2.1" language="he">\n<context>\n    <name>Main</name>\n' +
    '    <message>\n        <location filename="main.cpp" line="42"/>\n        <source>qt.meta</source>\n' +
    '        <comment>Shown on the start screen</comment>\n        <translation>שלום מטא</translation>\n    </message>\n</context>\n</TS>\n';
  const impQtMeta = await call(`${P}/import/he`, { token: at, method: 'POST', body: { qt: qtMeta } });
  const qtMetaHe = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('QT import drops lupdate location and comment metadata', impQtMeta.status === 201 && qtMetaHe['qt.meta'] === 'שלום מטא', JSON.stringify({ imp: impQtMeta.json, value: qtMetaHe['qt.meta'] }));

  const qtUnknown = await call(`${P}/import/he`, { token: at, method: 'POST', body: { qt: '<TS version="2.1"><context><name>X</name><message><source>qt.weird</source><weird/><translation>x</translation></message></context></TS>' } });
  check('QT unknown child elements reject the message', qtUnknown.status === 400 && qtUnknown.json.code === 'QT_CATALOG_REJECTED', JSON.stringify(qtUnknown.json));

  // Apple plist: import, export, round-trip and the subset rejection.
  const plistIn = '<?xml version="1.0" encoding="UTF-8"?>\n<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">\n<plist version="1.0">\n<dict>\n' +
    '\t<key>plist.greeting</key>\n\t<string>שלום</string>\n\t<key>plist.empty</key>\n\t<string></string>\n</dict>\n</plist>\n';
  const impPlist = await call(`${P}/import/he`, { token: at, method: 'POST', body: { plist: plistIn } });
  check('PLIST import accepts key/string pairs and keeps empty values', impPlist.status === 201 && impPlist.json.translationsUpserted === 2, JSON.stringify(impPlist.json));
  const plistHe = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('PLIST import maps keys and empty values', plistHe['plist.greeting'] === 'שלום' && plistHe['plist.empty'] === '', JSON.stringify({ g: plistHe['plist.greeting'], e: plistHe['plist.empty'] }));
  const plistRes = await fetch(`${API}${P}/export/he/plist`, { headers: { Authorization: `Bearer ${at}` } });
  const plistOut = await plistRes.text();
  check('PLIST export shape',
    (plistRes.headers.get('content-type') || '').includes('xml') && plistOut.includes('<plist version="1.0">') &&
    plistOut.includes('<key>plist.greeting</key>') && plistOut.includes('<string>שלום</string>'),
    plistOut.split('\n').filter((l) => l.includes('plist.greeting')).join(' | '));
  const plistRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { plist: plistOut } });
  check('PLIST export-import round-trip is stable', plistRound.status === 201 && plistRound.json.unchangedSkipped >= 2, JSON.stringify(plistRound.json));
  const plistBad = await call(`${P}/import/he`, { token: at, method: 'POST', body: { plist: '<plist version="1.0"><dict><key>a</key><array><string>b</string></array></dict></plist>' } });
  check('PLIST nested arrays reject the whole file', plistBad.status === 400 && plistBad.json.code === 'PLIST_CATALOG_REJECTED', JSON.stringify(plistBad.json));

  // Apple .xcstrings: the version 1.0 catalog subset, import, export, plural
  // forms, skip and reject paths, and the bundle entry.
  const xcIn = JSON.stringify({
    sourceLanguage: 'en', version: '1.0',
    strings: {
      'xc.greeting': { comment: 'shown on launch', extractionState: 'manual', localizations: { he: { stringUnit: { state: 'translated', value: 'שלום' } }, de: { stringUnit: { value: 'Hallo' } } } },
      'xc.sourceOnly': { shouldTranslate: false, localizations: { he: { stringUnit: { value: 'no' } } } },
      'xc.missing': { localizations: { de: { stringUnit: { value: 'nur deutsch' } } } },
      'xc.items': { localizations: { he: { variations: { plural: { one: { stringUnit: { value: 'פריט' } }, other: { stringUnit: { value: 'פריטים' } } } } } } },
    },
  });
  const impXc = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xcstrings: xcIn } });
  check('Xcstrings import reads the selected language and skips the rest',
    impXc.status === 201 && impXc.json.translationsUpserted === 2 && impXc.json.untranslatedSkipped === 1 &&
    impXc.json.nonTranslatableSkipped === 1,
    JSON.stringify(impXc.json));
  const xcHe = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const xcCsv = await (await fetch(`${API}${P}/export/he/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('Xcstrings plural localization imports as one plural key',
    xcCsv.includes('xc.items[one]') && xcCsv.includes('xc.items[other]') && !Object.prototype.hasOwnProperty.call(xcHe, 'xc.missing'),
    JSON.stringify({ greeting: xcHe['xc.greeting'], missing: xcHe['xc.missing'] }));
  const xcRes = await fetch(`${API}${P}/export/he/xcstrings`, { headers: { Authorization: `Bearer ${at}` } });
  const xcOut = await xcRes.text();
  const xcParsed = JSON.parse(xcOut);
  check('Xcstrings export is a version 1.0 catalog for the target locale',
    (xcRes.headers.get('content-type') || '').includes('application/json') && xcParsed.sourceLanguage === 'en' &&
    xcParsed.version === '1.0' && xcParsed.strings['xc.greeting'].localizations.he.stringUnit.value === 'שלום' &&
    xcParsed.strings['xc.greeting'].localizations.he.stringUnit.state === 'translated',
    JSON.stringify({ type: xcRes.headers.get('content-type'), source: xcParsed.sourceLanguage, keys: Object.keys(xcParsed.strings).length }));
  check('Xcstrings export keeps plural forms as variations.plural',
    xcParsed.strings['xc.items'].localizations.he.variations.plural.other.stringUnit.value === 'פריטים' &&
    xcParsed.strings['xc.items'].localizations.he.variations.plural.one.stringUnit.value === 'פריט',
    JSON.stringify(xcParsed.strings['xc.items']).slice(0, 200));
  const xcRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xcstrings: xcOut } });
  check('Xcstrings export-import round-trip is stable', xcRound.status === 201 && xcRound.json.unchangedSkipped >= 2, JSON.stringify(xcRound.json));
  const xcPreview = await call(`${P}/import/he?dryRun=true`, { token: at, method: 'POST', body: { xcstrings: xcIn } });
  check('Xcstrings preview reports without writing', xcPreview.status === 201 && xcPreview.json.dryRun === true, JSON.stringify(xcPreview.json).slice(0, 200));
  const xcVersion = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xcstrings: '{"sourceLanguage":"en","version":"1.1","strings":{}}' } });
  check('Xcstrings other catalog version rejects the file', xcVersion.status === 400 && xcVersion.json.code === 'XCSTRINGS_CATALOG_REJECTED', JSON.stringify(xcVersion.json));
  const xcDevice = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xcstrings: JSON.stringify({ sourceLanguage: 'en', version: '1.0', strings: { 'xc.dev': { localizations: { he: { variations: { device: { iphone: { stringUnit: { value: 'x' } } } } } } } } }) } });
  check('Xcstrings device variations reject the file', xcDevice.status === 400 && xcDevice.json.code === 'XCSTRINGS_CATALOG_REJECTED', JSON.stringify(xcDevice.json));
  const xcDup = await call(`${P}/import/he`, { token: at, method: 'POST', body: { xcstrings: '{"sourceLanguage":"en","version":"1.0","strings":{"a":{"localizations":{"he":{"stringUnit":{"value":"x"}}}},"a":{"localizations":{"he":{"stringUnit":{"value":"y"}}}}}}' } });
  check('Xcstrings duplicate object names reject the file', xcDup.status === 400 && xcDup.json.code === 'XCSTRINGS_CATALOG_REJECTED', JSON.stringify(xcDup.json));
  const xcBundle = await (await fetch(`${API}${P}/export-bundle/xcstrings`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer();
  const xcBundleBack = await (await fetch(`${API}${P}/import-bundle/xcstrings`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: xcBundle })).json();
  check('Xcstrings bundle export and import round-trip',
    xcBundleBack.format === 'xcstrings' && xcBundleBack.imported.length === 2 && xcBundleBack.failedLocales.length === 0,
    JSON.stringify({ format: xcBundleBack.format, imported: xcBundleBack.imported?.map((i) => i.locale), failed: xcBundleBack.failedLocales }));

  // PHP .ini: flat key = value lines, quoted and bare values, comments.
  const iniIn = '; comment\nini.greeting = "שלום"\nini.quote = "it\\"s"\nini.bare = plain text\nini.empty = ""\n';
  const impIni = await call(`${P}/import/he`, { token: at, method: 'POST', body: { ini: iniIn } });
  check('INI import reads quoted, bare and empty values', impIni.status === 201 && impIni.json.translationsUpserted === 4, JSON.stringify(impIni.json));
  const iniHe = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('INI import maps keys and decodes escapes',
    iniHe['ini.greeting'] === 'שלום' && iniHe['ini.quote'] === 'it"s' && iniHe['ini.bare'] === 'plain text' && iniHe['ini.empty'] === '',
    JSON.stringify({ q: iniHe['ini.quote'], b: iniHe['ini.bare'] }));
  const iniRes = await fetch(`${API}${P}/export/he/ini`, { headers: { Authorization: `Bearer ${at}` } });
  const iniOut = await iniRes.text();
  check('INI export shape',
    (iniRes.headers.get('content-type') || '').includes('text/plain') && iniOut.startsWith('; open-locale export\n') &&
    iniOut.includes('ini.greeting = "שלום"') && iniOut.includes('ini.quote = "it\\"s"'),
    iniOut.split('\n').filter((l) => l.startsWith('ini.')).join(' | '));
  const iniRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { ini: iniOut } });
  check('INI export-import round-trip is stable', iniRound.status === 201 && iniRound.json.unchangedSkipped >= 4, JSON.stringify(iniRound.json));
  const iniSection = await call(`${P}/import/he`, { token: at, method: 'POST', body: { ini: '[section]\nkey = "value"\n' } });
  check('INI sections reject the whole file', iniSection.status === 400 && iniSection.json.code === 'INI_CATALOG_REJECTED', JSON.stringify(iniSection.json));
  const iniDup = await call(`${P}/import/he`, { token: at, method: 'POST', body: { ini: 'a = "one"\na = "two"\n' } });
  check('INI duplicate keys reject the whole file', iniDup.status === 400 && iniDup.json.code === 'INI_CATALOG_REJECTED', JSON.stringify(iniDup.json));
  const iniPluralOut = await (await fetch(`${API}${P}/export/en/ini`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('INI carries a plural key as one JSON value',
    iniPluralOut.includes('cart.items = "{\\"one\\":\\"פריט\\",\\"other\\":'),
    iniPluralOut.split('\n').filter((l) => l.startsWith('cart.items')).join(' | '));

  // JavaScript: a flat exported object, both wrappers, comments and rejections.
  const jsIn = '// header\nexport default {\n  "js.greeting": "שלום",\n  "js.quote": \'it\\\'s\',\n  "js.url": "https://example.test/a", // trailing\n};\n';
  const impJs = await call(`${P}/import/he`, { token: at, method: 'POST', body: { js: jsIn } });
  check('JS import reads an exported flat object with comments', impJs.status === 201 && impJs.json.translationsUpserted === 3, JSON.stringify(impJs.json));
  const jsHe = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('JS import maps keys and decodes escapes',
    jsHe['js.greeting'] === 'שלום' && jsHe['js.quote'] === "it's" && jsHe['js.url'] === 'https://example.test/a',
    JSON.stringify({ q: jsHe['js.quote'], u: jsHe['js.url'] }));
  const jsCjs = await call(`${P}/import/he`, { token: at, method: 'POST', body: { js: "module.exports = { 'js.cjs': 'from commonjs' };\n" } });
  check('JS import accepts a CommonJS export', jsCjs.status === 201 && jsCjs.json.translationsUpserted === 1, JSON.stringify(jsCjs.json));
  const jsRes = await fetch(`${API}${P}/export/he/js`, { headers: { Authorization: `Bearer ${at}` } });
  const jsOut = await jsRes.text();
  check('JS export shape',
    (jsRes.headers.get('content-type') || '').includes('javascript') && jsOut.startsWith('// open-locale export\nexport default {\n') &&
    jsOut.includes('"js.greeting": "שלום"') && jsOut.includes('"js.quote": "it\'s"'),
    jsOut.split('\n').filter((l) => l.includes('js.')).join(' | '));
  const jsRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { js: jsOut } });
  check('JS export-import round-trip is stable', jsRound.status === 201 && jsRound.json.unchangedSkipped >= 4, JSON.stringify(jsRound.json));
  const jsNested = await call(`${P}/import/he`, { token: at, method: 'POST', body: { js: 'export default { nested: { a: "b" } };' } });
  check('JS nested objects reject the whole file', jsNested.status === 400 && jsNested.json.code === 'JS_CATALOG_REJECTED', JSON.stringify(jsNested.json));
  const jsVar = await call(`${P}/import/he`, { token: at, method: 'POST', body: { js: 'const messages = { a: "b" };' } });
  check('JS a variable wrapper rejects the whole file', jsVar.status === 400 && jsVar.json.code === 'JS_CATALOG_REJECTED', JSON.stringify(jsVar.json));
  const jsPluralOut = await (await fetch(`${API}${P}/export/en/js`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('JS carries a plural key as one JSON string value', jsPluralOut.includes('"cart.items": "{\\"one\\":'), jsPluralOut.split('\n').filter((l) => l.includes('cart.items')).join(' | '));

  // SubRip: cues keyed by their timecode line, on a project whose keys are cues.
  const srtProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'SRT fixture', slug: 'srt-fixture', locales: ['en', 'he'] } })).json;
  const srtPath = `/projects/${srtProject.id}`;
  const srtIn = '1\r\n00:02:17,440 --> 00:02:20,375\r\nSenator, we are making\r\nour <b>final</b> approach.\r\n\r\n' +
    '2\r\n00:02:24,948 --> 00:02:26,247 X1:201 X2:516 Y1:397 Y2:423\r\n[b]Very good, {i}Lieutenant{/i}.[/b]\r\n';
  const impSrt = await call(`${srtPath}/import/he`, { token: at, method: 'POST', body: { srt: srtIn } });
  check('SRT import reads cues and keeps inline markup', impSrt.status === 201 && impSrt.json.translationsUpserted === 2, JSON.stringify(impSrt.json));
  const srtHe = await (await fetch(`${API}${srtPath}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('SRT import keys a cue by its timecode line',
    srtHe['00:02:17,440 --> 00:02:20,375'] === 'Senator, we are making\nour <b>final</b> approach.' &&
    srtHe['00:02:24,948 --> 00:02:26,247 X1:201 X2:516 Y1:397 Y2:423'] === '[b]Very good, {i}Lieutenant{/i}.[/b]',
    JSON.stringify(Object.keys(srtHe)));
  const srtRes = await fetch(`${API}${srtPath}/export/he/srt`, { headers: { Authorization: `Bearer ${at}` } });
  const srtOut = await srtRes.text();
  check('SRT export renumbers cues in timecode order',
    (srtRes.headers.get('content-type') || '').includes('text/plain') &&
    srtOut.startsWith('1\n00:02:17,440 --> 00:02:20,375\nSenator, we are making\n') &&
    srtOut.includes('\n\n2\n00:02:24,948 --> 00:02:26,247 X1:201'),
    JSON.stringify(srtOut.slice(0, 120)));
  const srtRound = await call(`${srtPath}/import/he`, { token: at, method: 'POST', body: { srt: srtOut } });
  check('SRT export-import round-trip is stable', srtRound.status === 201 && srtRound.json.unchangedSkipped === 2, JSON.stringify(srtRound.json));
  const srtKeys = await call(`${P}/export/he/srt`, { token: at });
  check('SRT export refuses keys that are not timecodes', srtKeys.status === 422 && srtKeys.json.code === 'SRT_EXPORT_KEY_NAME', JSON.stringify(srtKeys.json));
  const srtBadIndex = await call(`${srtPath}/import/he`, { token: at, method: 'POST', body: { srt: 'one\n00:00:01,000 --> 00:00:02,000\ntext\n' } });
  check('SRT a non-numeric cue index rejects the whole file', srtBadIndex.status === 400 && srtBadIndex.json.code === 'SRT_CATALOG_REJECTED', JSON.stringify(srtBadIndex.json));
  const srtDup = await call(`${srtPath}/import/he`, { token: at, method: 'POST', body: { srt: '1\n00:00:01,000 --> 00:00:02,000\na\n\n2\n00:00:01,000 --> 00:00:02,000\nb\n' } });
  check('SRT a duplicate timecode rejects the whole file', srtDup.status === 400 && srtDup.json.code === 'SRT_CATALOG_REJECTED', JSON.stringify(srtDup.json));
  const srtBundle = await (await fetch(`${API}${srtPath}/export-bundle/srt`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer();
  const srtBundleBack = await (await fetch(`${API}${srtPath}/import-bundle/srt`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: srtBundle })).json();
  check('SRT bundle export and import round-trip',
    srtBundleBack.format === 'srt' && srtBundleBack.imported.length === 2 && srtBundleBack.failedLocales.length === 0,
    JSON.stringify({ imported: srtBundleBack.imported?.map((i) => i.locale), failed: srtBundleBack.failedLocales }));

  // Salesforce Translation: bilingual .stf, sections, escapes and locale check.
  const stfIn = '# Salesforce translation\nLanguage code: he\nType: Bilingual\n' +
    '------------------TRANSLATED-------------------\n# KEY\tLABEL\tTRANSLATION\tOUT OF DATE\n' +
    'CustomLabel.Greeting\tHello\tשלום\t-\nCustomLabel.Multi\tOne\\ntwo\tאחד\\nשניים\t*\n' +
    '------------------UNTRANSLATED-------------------\n# KEY\tLABEL\nCustomLabel.FAQ\tFAQ\n';
  const impStf = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stf: stfIn } });
  check('STF import reads the translated section and counts untranslated rows',
    impStf.status === 201 && impStf.json.translationsUpserted === 2 && impStf.json.untranslatedSkipped === 1,
    JSON.stringify(impStf.json));
  const stfHe = await (await fetch(`${API}${P}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('STF import decodes escapes into the saved value',
    stfHe['CustomLabel.Greeting'] === 'שלום' && stfHe['CustomLabel.Multi'] === 'אחד\nשניים',
    JSON.stringify({ g: stfHe['CustomLabel.Greeting'], m: stfHe['CustomLabel.Multi'] }));
  const stfRes = await fetch(`${API}${P}/export/he/stf`, { headers: { Authorization: `Bearer ${at}` } });
  const stfOut = await stfRes.text();
  check('STF export is a bilingual file with the locale declared',
    (stfRes.headers.get('content-type') || '').includes('text/plain') && stfOut.includes('Language code: he\n') &&
    stfOut.includes('------------------TRANSLATED-------------------\n# KEY\tLABEL\tTRANSLATION\tOUT OF DATE\n') &&
    stfOut.includes('CustomLabel.Greeting\tשלום\tשלום\t-\n') &&
    stfOut.includes('------------------UNTRANSLATED-------------------\n# KEY\tLABEL\n'),
    JSON.stringify(stfOut.split('\n').filter((l) => l.includes('CustomLabel.Greeting')).join(' | ')));
  const stfRound = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stf: stfOut } });
  check('STF export-import round-trip is stable', stfRound.status === 201 && stfRound.json.unchangedSkipped >= 100, JSON.stringify(stfRound.json));
  const stfLocale = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stf: stfIn.replace('Language code: he', 'Language code: fr') } });
  check('STF a mismatched language code rejects the whole file', stfLocale.status === 400 && stfLocale.json.code === 'STF_LOCALE_REJECTED', JSON.stringify(stfLocale.json));
  const stfBadRow = await call(`${P}/import/he`, { token: at, method: 'POST', body: { stf: 'Key\tLabel\tValue\t-\n' } });
  check('STF a row before any section rejects the whole file', stfBadRow.status === 400 && stfBadRow.json.code === 'STF_CATALOG_REJECTED', JSON.stringify(stfBadRow.json));
  const stfBundle = await (await fetch(`${API}${P}/export-bundle/stf`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer();
  const stfBundleBack = await (await fetch(`${API}${P}/import-bundle/stf`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: stfBundle })).json();
  check('STF bundle export and import round-trip',
    stfBundleBack.format === 'stf' && stfBundleBack.imported.length === 2 && stfBundleBack.failedLocales.length === 0,
    JSON.stringify({ imported: stfBundleBack.imported?.map((i) => i.locale), failed: stfBundleBack.failedLocales }));

  // React Native (i18n): nested objects and plural category objects in one
  // module, on a project with no key that is also another key's prefix (a
  // prefix collision makes the nested JSON export fall back to a flat map).
  const rnProject = (await call('/projects', { token: at, method: 'POST', body: { name: 'RN fixture', slug: 'rn-fixture', locales: ['en', 'he'] } })).json;
  const rnPath = `/projects/${rnProject.id}`;
  const rnIn = 'export default {\n  "rn.greeting": "שלום",\n  "rn.nested": { "key": "nested value" },\n' +
    '  "rn.items": { "one": "פריט", "other": "פריטים" },\n};\n';
  const impRn = await call(`${rnPath}/import/he`, { token: at, method: 'POST', body: { reactnative: rnIn } });
  check('RN import flattens nested keys and imports a plural object', impRn.status === 201 && impRn.json.translationsUpserted === 3, JSON.stringify(impRn.json));
  const rnCsv = await (await fetch(`${API}${rnPath}/export/he/csv`, { headers: { Authorization: `Bearer ${at}` } })).text();
  check('RN nested key and plural categories land as separate keys',
    rnCsv.includes('rn.nested.key') && rnCsv.includes('rn.items[one]') && rnCsv.includes('rn.items[other]'),
    rnCsv.split('\n').filter((l) => l.startsWith('rn.')).join(' | '));
  const rnRes = await fetch(`${API}${rnPath}/export/he/reactnative`, { headers: { Authorization: `Bearer ${at}` } });
  const rnOut = await rnRes.text();
  check('RN export writes a nested module',
    (rnRes.headers.get('content-type') || '').includes('javascript') &&
    rnOut.startsWith('// open-locale export\nexport default {\n') &&
    rnOut.includes('"rn": {') && rnOut.includes('"nested": {') && rnOut.includes('"items": {'),
    JSON.stringify(rnOut.slice(0, 200)));
  const rnRound = await call(`${rnPath}/import/he`, { token: at, method: 'POST', body: { reactnative: rnOut } });
  check('RN export-import round-trip is stable', rnRound.status === 201 && rnRound.json.unchangedSkipped === 3, JSON.stringify(rnRound.json));
  const rnBad = await call(`${rnPath}/import/he`, { token: at, method: 'POST', body: { reactnative: 'var translations = { "a": "b" };' } });
  check('RN a variable wrapper rejects the whole file', rnBad.status === 400 && rnBad.json.code === 'REACT_NATIVE_CATALOG_REJECTED', JSON.stringify(rnBad.json));
  const rnArray = await call(`${rnPath}/import/he`, { token: at, method: 'POST', body: { reactnative: 'export default { "a": ["b"] };' } });
  check('RN an array value rejects the whole file', rnArray.status === 400 && rnArray.json.code === 'REACT_NATIVE_CATALOG_REJECTED', JSON.stringify(rnArray.json));
  const rnBundle = await (await fetch(`${API}${rnPath}/export-bundle/reactnative`, { headers: { Authorization: `Bearer ${at}` } })).arrayBuffer();
  const rnBundleBack = await (await fetch(`${API}${rnPath}/import-bundle/reactnative`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: rnBundle })).json();
  check('RN bundle export and import round-trip',
    rnBundleBack.format === 'reactnative' && rnBundleBack.imported.length === 2 && rnBundleBack.failedLocales.length === 0,
    JSON.stringify({ imported: rnBundleBack.imported?.map((i) => i.locale), failed: rnBundleBack.failedLocales }));

  // Branch boundary: bundle import scopes to the named branch, main untouched.
  await call(`${P2}/branches`, { token: at, method: 'POST', body: { name: 'bundle-imp-br' } });
  const p2MainPre = await (await fetch(`${API}${P2}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const brBundleRes = await (await fetch(`${API}${P2}/import-bundle/json?branch=bundle-imp-br`, { method: 'POST', headers: { 'Content-Type': 'application/zip', Authorization: `Bearer ${at}` }, body: zip2 })).json();
  const p2BrHe = await (await fetch(`${API}${P2}/export/he?flat=true&branch=bundle-imp-br`, { headers: { Authorization: `Bearer ${at}` } })).json();
  const p2MainPost = await (await fetch(`${API}${P2}/export/he?flat=true`, { headers: { Authorization: `Bearer ${at}` } })).json();
  check('bundle import on a branch lands there and leaves main untouched', brBundleRes.branch === 'bundle-imp-br' && p2BrHe['yaml.title'] === 'changed under lock attempt' && JSON.stringify(p2MainPre) === JSON.stringify(p2MainPost), JSON.stringify({ br: p2BrHe['yaml.title'] }));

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
console.log('All CSV format checks passed');
process.exitCode = 0;
