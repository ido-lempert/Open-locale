import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const cli = fileURLToPath(new URL('../src/main.mjs', import.meta.url));
const envCanary = 'synthetic-loopback-env-canary';
const fileCanary = 'synthetic-loopback-file-canary';
const json = (value, status = 200) => ({ status, body: JSON.stringify(value) });

async function fixture(t, reply = () => json({ message: 'unexpected request' }, 500)) {
  const cwd = await mkdtemp(join(tmpdir(), 'open-locale-cli-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    // Record only the key's provenance so assertion failures cannot print the header value.
    const key = req.headers['x-api-key'];
    const request = {
      method: req.method,
      path: req.url,
      key: key === envCanary ? 'env' : key === fileCanary ? 'file' : key === undefined ? 'absent' : 'unexpected',
      authorizationPresent: 'authorization' in req.headers,
      contentType: req.headers['content-type'],
      body: Buffer.concat(chunks).toString('utf8'),
    };
    requests.push(request);
    const { status, body, headers, disconnect } = await reply(request);
    if (disconnect) { req.socket.destroy(); return; }
    res.writeHead(status, headers);
    res.end(body);
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise((resolve, reject) => {
    server.close((err) => err ? reject(err) : resolve());
    server.closeAllConnections();
  }));
  const url = `http://127.0.0.1:${server.address().port}`;
  const write = (name, contents) => writeFile(join(cwd, name), contents);
  const read = (name) => readFile(join(cwd, name), 'utf8');
  const readBytes = (name) => readFile(join(cwd, name));

  async function run(args, overrides = {}) {
    // Never inherit a real OPENLOCALE_TOKEN, URL, proxy, or NODE_OPTIONS.
    const env = { OPENLOCALE_URL: url, OPENLOCALE_TOKEN: envCanary, OPENLOCALE_PROJECT: 'env-project', ...overrides };
    const result = await new Promise((resolve, reject) => {
      execFile(process.execPath, [cli, ...args], { cwd, env, timeout: 5_000 }, (err, stdout, stderr) => {
        if (err && (!Number.isInteger(err.code) || err.killed || err.signal)) return reject(err);
        resolve({ code: err?.code ?? 0, stdout, stderr });
      });
    });
    for (const [stream, text] of Object.entries({ stdout: result.stdout, stderr: result.stderr })) {
      for (const canary of [envCanary, fileCanary]) {
        assert.ok(!text.includes(canary), `${stream} must not contain a credential`);
      }
    }
    return result;
  }

  return { requests, url, write, read, readBytes, run };
}

function assertFailure(result, message) {
  assert.equal(result.code, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, message);
}

test('help is offline and exits 0; missing and unknown commands exit 1', async (t) => {
  const { run, requests } = await fixture(t);
  const env = { OPENLOCALE_TOKEN: undefined, OPENLOCALE_PROJECT: undefined };
  const help = await run(['--help'], env);
  assert.equal(help.code, 0);
  assert.match(help.stdout, /^open-locale <command>/);
  assert.equal(help.stderr, '');

  const missing = await run([], env);
  assert.equal(missing.code, 1);
  assert.equal(missing.stdout, help.stdout);
  assert.equal(missing.stderr, '');
  assertFailure(await run(['unrecognized-command'], env), /^error: unknown command:/);
  assert.deepEqual(requests, []);
});

test('keys encodes search and branch; env config overrides the file', async (t) => {
  const { run, requests, url, write } = await fixture(t, () => json([{ name: 'home.title', description: 'Title' }]));
  await write('open-locale.json', JSON.stringify({ url: `${url}/config-file`, token: fileCanary, project: 'file-project' }));
  const result = await run(['keys', '--search', 'a & b?', '--branch', 'release/אב #1']);
  assert.deepEqual(result, { code: 0, stdout: 'home.title\tTitle\n', stderr: '1 key(s)\n' });
  assert.deepEqual(requests, [{
    method: 'GET', path: '/api/projects/env-project/keys?search=a+%26+b%3F&branch=release%2F%D7%90%D7%91+%231',
    key: 'env', authorizationPresent: false, contentType: 'application/json', body: '',
  }]);
});

test('file config is used without env overrides; docs emits no credential or HTTP request', async (t) => {
  const { run, requests, url, write } = await fixture(t, () => json([]));
  await write('open-locale.json', JSON.stringify({ url: `${url}/`, token: fileCanary, project: 'file-project' }));
  const env = { OPENLOCALE_URL: undefined, OPENLOCALE_TOKEN: undefined, OPENLOCALE_PROJECT: undefined };
  assert.deepEqual(await run(['docs'], env), { code: 0, stdout: `${url}/api/openapi.json\n`, stderr: '' });
  assert.deepEqual(requests, []);

  assert.deepEqual(await run(['keys'], env), { code: 0, stdout: '', stderr: '0 key(s)\n' });
  assert.deepEqual(requests, [{
    method: 'GET', path: '/api/projects/file-project/keys', key: 'file', authorizationPresent: false,
    contentType: 'application/json', body: '',
  }]);
});

test('rejects missing credentials and invalid flag combinations before HTTP', async (t) => {
  const { run, requests, write } = await fixture(t);
  await write('locale.json', '{}');
  await write('bundle.zip', 'unused fixture');
  const cases = [
    [['keys'], /^error: no API token:/, { OPENLOCALE_TOKEN: undefined }],
    [['keys'], /^error: no project id:/, { OPENLOCALE_PROJECT: undefined }],
    [['push', 'missing.json', '--locale', 'he'], /^error: push needs an existing file:/],
    [['push', 'locale.json'], /^error: push needs --locale/],
    [['push', 'bundle.zip', '--dry-run'], /^error: dry-run is not supported for bundle push:/],
    [['pull', '--all', '--locale', 'he'], /^error: pull --all exports every locale/],
    [['pull', '--all'], /^error: pull --all needs -o/],
    [['pull', '--locale', 'he', '--format', 'fake'], /^error: unknown format/],
    [['imports', '--branch', 'preview'], /^error: import runs are not branch-scoped/],
    [['imports', '--limit', '1.5'], /^error: --limit must be a positive integer/],
  ];
  for (const [args, error, env] of cases) assertFailure(await run(args, env), error);
  await write('open-locale.json', '{');
  assertFailure(await run(['keys']), /^error: open-locale.json is not valid JSON/);
  assert.deepEqual(requests, []);
});

test('pull chooses the format and branch and writes the raw payload with -o', async (t) => {
  const payload = '\uFEFFkey,he\r\ngreeting,שלום\r\n';
  const { run, read, requests } = await fixture(t, () => ({ status: 200, body: payload }));
  const result = await run(['pull', '--locale', 'he', '--format', 'csv', '--branch', 'a/b', '-o', 'he.csv']);
  assert.deepEqual(result, { code: 0, stdout: 'wrote he.csv (he, csv)\n', stderr: '' });
  assert.equal(await read('he.csv'), payload);
  assert.equal(requests.length, 1);
  assert.equal(requests[0].path, '/api/projects/env-project/export/he/csv?branch=a%2Fb');
  assert.deepEqual(await run(['pull', '--locale', 'he', '--format', 'csv']), { code: 0, stdout: payload, stderr: '' });
});

test('push --dry-run sends preview and branch flags with JSON; failed preview exits 1', async (t) => {
  const { run, requests, write } = await fixture(t, () => json({
    locale: 'he', branch: 'work/a b', status: 'FAILED', translationsUpserted: 0, keysCreated: 0, unchangedSkipped: 0,
    failed: 1, dryRun: true, failures: ['invalid entry\nadditional detail'],
  }));
  await write('locale.json', '{"greeting":"שלום"}');
  const result = await run(['push', 'locale.json', '--locale', 'he', '--dry-run', '--branch', 'work/a b']);
  assert.equal(result.code, 1);
  assert.match(result.stdout, /^dry run FAILED: .*preview only/);
  assert.equal(result.stderr, 'would fail: invalid entry\\x0aadditional detail\n');
  assert.deepEqual(requests, [{
    method: 'POST', path: '/api/projects/env-project/import/he?branch=work%2Fa+b&dryRun=true',
    key: 'env', authorizationPresent: false, contentType: 'application/json', body: '{"entries":{"greeting":"שלום"}}',
  }]);
});

test('401 and 403 exit 1 without printing credentials or upstream response bodies', async (t) => {
  for (const [status, error] of [
    [401, 'error: authentication failed (401): check the API token\n'],
    [403, 'error: not permitted (403): the token lacks the needed scope or role\n'],
  ]) {
    // Negative probe: a stub diagnostic containing a synthetic secret must not reach either stream.
    const { run, requests } = await fixture(t, () => json({ message: `upstream diagnostic: ${envCanary}` }, status));
    for (const args of [['keys'], ['pull', '--locale', 'he']]) {
      assert.deepEqual(await run(args), { code: 1, stdout: '', stderr: error });
    }
    assert.equal(requests.length, 2);
    assert.ok(requests.every((request) => request.key === 'env' && !request.authorizationPresent));
  }
});

test('other API and raw-export errors exit 1; failed export creates no file', async (t) => {
  const { run, requests, read } = await fixture(t, () => ({ status: 502, body: 'not JSON' }));
  assert.deepEqual(await run(['keys']), {
    code: 1, stdout: '', stderr: 'error: API GET /projects/env-project/keys -> 502: unknown error\n',
  });
  assert.deepEqual(await run(['pull', '--locale', 'he', '-o', 'no-export.json']), {
    code: 1, stdout: '', stderr: 'error: export -> 502\n',
  });
  await assert.rejects(read('no-export.json'), { code: 'ENOENT' });
  assert.equal(requests.length, 2);
});


test('routes .stringsdict files and bundle formats without changing payloads', async (t) => {
  const plist = '<plist version="1.0"><dict><key>count</key></dict></plist>\n';
  const emptyZip = Buffer.alloc(22);
  emptyZip.writeUInt32LE(0x06054b50);
  const { run, read, write, requests } = await fixture(t, ({ method, path }) => {
    if (method === 'GET') return { status: 200, body: path.includes('/export-bundle/') ? emptyZip : plist };
    return path.includes('/import-bundle/')
      ? json({ format: 'stringsdict', branch: 'main', imported: [], skipped: [], failedLocales: [] }, 201)
      : json({ locale: 'he', branch: 'release', status: 'COMPLETED', ...(path.includes('dryRun=true') ? { dryRun: true } : { importId: 'run-fixture' }), translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0 }, 201);
  });
  await write('he.STRINGSdict', plist);
  const preview = await run(['push', 'he.STRINGSdict', '--locale', 'he', '--dry-run', '--branch', 'release']);
  assert.equal(preview.code, 0);
  assert.match(preview.stdout, /preview only/);
  assert.deepEqual(JSON.parse(requests[0].body), { stringsdict: plist });
  assert.equal(requests[0].path, '/api/projects/env-project/import/he?branch=release&dryRun=true');
  const pull = await run(['pull', '--locale', 'he', '--format', 'stringsdict']);
  assert.deepEqual(pull, { code: 0, stdout: plist, stderr: '' });
  assert.equal(requests[1].path, '/api/projects/env-project/export/he/stringsdict');
  assert.equal((await run(['pull', '--all', '--format', 'stringsdict', '-o', 'bundle.zip'])).code, 0);
  assert.equal(await read('bundle.zip'), emptyZip.toString());
  assert.equal(requests[2].path, '/api/projects/env-project/export-bundle/stringsdict');
  assert.equal((await run(['push', 'bundle.zip', '--format', 'stringsdict'])).code, 0);
  assert.equal(requests[3].path, '/api/projects/env-project/import-bundle/stringsdict');
  assert.equal(requests[3].contentType, 'application/zip');
  assert.equal(requests[3].body, emptyZip.toString());
});

test('bundle --fail-on-skipped opts into exit 1 without losing the import receipt', async (t) => {
  const { run, write, requests } = await fixture(t, () => json({
    format: 'json', branch: 'main', imported: [{ locale: 'en', translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0 }],
    skipped: [{ name: 'fr.json', reason: 'no project locale matches the entry name' }],
    failedLocales: [],
  }, 201));
  await write('bundle.zip', 'zip fixture');
  await write('en.json', '{}');
  assertFailure(await run(['push', 'en.json', '--locale', 'en', '--fail-on-skipped']), /^error: --fail-on-skipped is only available for bundle push/);
  assert.deepEqual(requests, []);
  const normal = await run(['push', 'bundle.zip']);
  assert.equal(normal.code, 0);
  assert.match(normal.stderr, /skipped entry fr\.json \(not imported; exit stays 0 for skips alone\)/);
  const strict = await run(['push', 'bundle.zip', '--fail-on-skipped']);
  assert.equal(strict.code, 1);
  assert.equal(strict.stdout, normal.stdout);
  assert.match(strict.stderr, /skipped entry fr\.json \(not imported\)/);
  assert.match(strict.stderr, /--fail-on-skipped: 1 bundle entry skipped; successful imports were not rolled back/);
  assert.equal(requests.length, 2);
  assert.deepEqual(requests[0], requests[1]);
});

test('bundle --fail-on-skipped still exits 0 if nothing was skipped or failed', async (t) => {
  const { run, write } = await fixture(t, () => json({
    format: 'json', branch: 'main', imported: [{ locale: 'en', translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0 }],
    skipped: [], failedLocales: [],
  }, 201));
  await write('bundle.zip', 'zip fixture');
  const result = await run(['push', 'bundle.zip', '--fail-on-skipped']);
  assert.equal(result.code, 0);
  assert.doesNotMatch(result.stderr, /--fail-on-skipped/);
});

test('XLIFF receipts distinguish source-only and do-not-translate units in a preview, import and per ZIP locale', async (t) => {
  const counts = { translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0 };
  const { run, write } = await fixture(t, ({ path }) => json(path.includes('/import-bundle/') ? {
    format: 'xliff', branch: 'main', imported: [{ ...counts, locale: 'en', untranslatedSkipped: 1 }, { ...counts, locale: 'he', untranslatedSkipped: 2, nonTranslatableSkipped: 1 }],
    skipped: [], failedLocales: [],
  } : {
    ...counts, locale: 'en', branch: 'main', status: 'COMPLETED', untranslatedSkipped: 1, nonTranslatableSkipped: 2,
    ...(path.includes('dryRun=true') ? { dryRun: true } : { importId: 'run-xliff' }),
  }, 201));
  await write('locale.xlf', '<xliff/>');
  await write('bundle.zip', 'zip fixture');
  const preview = await run(['push', 'locale.xlf', '--locale', 'en', '--dry-run']);
  assert.equal(preview.code, 0);
  assert.match(preview.stdout, /0 failed, 1 unit without a target would be skipped, 2 units marked do not translate would be skipped \(preview only/);
  const actual = await run(['push', 'locale.xlf', '--locale', 'en']);
  assert.equal(actual.code, 0);
  assert.match(actual.stdout, /0 failed, 1 unit without a target was skipped, 2 units marked do not translate were skipped \(run run-xliff\)/);
  const bundle = await run(['push', 'bundle.zip', '--format', 'xliff', '--fail-on-skipped']);
  assert.equal(bundle.code, 0);
  assert.match(bundle.stdout, /^en: .*0 failed, 1 unit without a target was skipped$/m);
  assert.match(bundle.stdout, /^he: .*0 failed, 2 units without a target were skipped, 1 unit marked do not translate was skipped$/m);
});

test('Android receipts report protected resource skips for single and bundle imports', async t=>{
  let protectedCount=2;
  const counts={translationsUpserted:1,keysCreated:1,unchangedSkipped:0,failed:0};
  const {run,write}=await fixture(t,({path})=>json(path.includes('/import-bundle/') ? {
    format: 'android', branch: 'main', imported:[{...counts,locale:'he',nonTranslatableSkipped:protectedCount}],skipped:[],failedLocales:[],
  } : {...counts,locale: 'he', branch: 'main', status:'COMPLETED',nonTranslatableSkipped:protectedCount,
    ...(path.includes('dryRun=true')?{dryRun:true}:{importId:'android-run'})},201));
  await write('strings.xml','<resources/>'); await write('bundled.zip','fixture');
  const preview=await run(['push','strings.xml','--locale','he','--dry-run']);
  assert.equal(preview.code,0); assert.match(preview.stdout,/2 units marked do not translate would be skipped/);
  const actual=await run(['push','strings.xml','--locale','he']);
  assert.equal(actual.code,0); assert.match(actual.stdout,/2 units marked do not translate were skipped/);
  const bundle=await run(['push','bundled.zip','--format','android','--fail-on-skipped']);
  assert.equal(bundle.code,0); assert.match(bundle.stdout,/^he: .*2 units marked do not translate were skipped$/m);
  protectedCount=-1;
  assertFailure(await run(['push','strings.xml','--locale','he','--dry-run']),/incomplete import preview/);
  assertFailure(await run(['push','bundled.zip','--format','android']),/incomplete import receipt/);
});

test('invalid XLIFF skip counters do not produce a confirmed receipt', async (t) => {
  let invalidField, invalidValue;
  const { run, write } = await fixture(t, ({ path }) => {
    const counts = { translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0, [invalidField]: invalidValue };
    return json(path.includes('/import-bundle/') ? {
      format: 'xliff', branch: 'main', imported: [{ ...counts, locale: 'en' }], skipped: [], failedLocales: [],
    } : {
      ...counts, locale: 'en', branch: 'main', status: 'COMPLETED',
      ...(path.includes('dryRun=true') ? { dryRun: true } : { importId: 'run-xliff' }),
    }, 201);
  });
  await write('locale.xlf', '<xliff/>');
  await write('bundle.zip', 'zip fixture');
  for (const [field,value] of [['untranslatedSkipped', -1], ['untranslatedSkipped','1'], ['untranslatedSkipped',1.5], ['untranslatedSkipped',Number.MAX_SAFE_INTEGER + 1], ['nonTranslatableSkipped',-1]]) {
    invalidField = field;
    invalidValue = value;
    for (const flags of [[], ['--dry-run']]) {
      const result = await run(['push', 'locale.xlf', '--locale', 'en', ...flags]);
      assertFailure(result, /incomplete import (receipt|preview)/);
      assert.equal(result.stdout, '');
    }
    const bundle = await run(['push', 'bundle.zip', '--format', 'xliff']);
    assert.equal(bundle.code, 1);
    assert.match(bundle.stderr, /incomplete import receipt/);
    assert.equal(bundle.stdout, '');
  }
});

test('single-file partial preview and import return exit 1 and still show the receipt and error', async (t) => {
  const { run, write } = await fixture(t, ({ path }) => json({
    locale: 'en', branch: 'main', status: 'PARTIAL', translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 1,
    ...(path.includes('dryRun=true') ? { dryRun: true, failures: ['Non-string values rejected for: invalid'] }
      : { importId: 'run-partial', error: 'Non-string values rejected for: invalid' }),
  }, 201));
  await write('locale.json', '{"valid":"text","invalid":12}');
  const preview = await run(['push', 'locale.json', '--locale', 'en', '--dry-run']);
  assert.equal(preview.code, 1);
  assert.match(preview.stdout, /^dry run PARTIAL: 1 upserted, .*1 failed \(preview only/);
  assert.equal(preview.stderr, 'would fail: Non-string values rejected for: invalid\n');
  const actual = await run(['push', 'locale.json', '--locale', 'en']);
  assert.equal(actual.code, 1);
  assert.match(actual.stdout, /^import PARTIAL: 1 upserted, .*1 failed \(run run-partial\)/);
  assert.equal(actual.stderr, 'warning: Non-string values rejected for: invalid\n');
});

test('push accepts one leading UTF-8 BOM without stripping BOMs inside translation text', async (t) => {
  const { run, write, requests } = await fixture(t, () => json({
    locale: 'en', branch: 'main', status: 'COMPLETED', dryRun: true, translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0,
  }, 201));
  await write('locale.json', '\uFEFF{"greeting":"first\uFEFFsecond"}');
  const result = await run(['push', 'locale.json', '--locale', 'en', '--dry-run']);
  assert.equal(result.code, 0);
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0].body), { entries: { greeting: 'first\uFEFFsecond' } });
  await write('locale.json', '\uFEFF\uFEFF{"greeting":"text"}');
  assertFailure(await run(['push', 'locale.json', '--locale', 'en']), /^error: translation file is not valid JSON/);
  assert.equal(requests.length, 1);
});

test('push rejects non-object JSON roots locally but passes nested objects to the API', async (t) => {
  const { run, write, requests } = await fixture(t, () => json({
    locale: 'en', branch: 'main', status: 'COMPLETED', importId: 'run-fixture', translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0,
  }, 201));
  for (const source of ['null', '["one"]', '"one"', '12', 'true']) {
    await write('locale.json', source);
    assertFailure(await run(['push', 'locale.json', '--locale', 'en']), /^error: translation JSON must have an object at the top level/);
  }
  await write('locale.json', '["one"]');
  assertFailure(await run(['push', 'locale.json', '--locale', 'en', '--dry-run']), /^error: translation JSON must have an object at the top level/);
  assert.deepEqual(requests, []);
  await write('locale.json', '{"heading":{"title":"Welcome"}}');
  assert.equal((await run(['push', 'locale.json', '--locale', 'en'])).code, 0);
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0].body), { entries: { heading: { title: 'Welcome' } } });
});

test('JSON push rejects duplicate decoded names before preview or import', async (t) => {
  const { run, write, requests } = await fixture(t, () => json({
    locale: 'en', branch: 'main', status: 'COMPLETED', importId: 'run-fixture', translationsUpserted: 2, keysCreated: 2, unchangedSkipped: 0, failed: 0,
  }, 201));
  await write('locale.json', '\uFEFF'+String.raw`{"group":{"synthetic-private-key":"synthetic-private-value","synthetic-private-ke\u0079":"different"}}`);
  for (const flags of [[], ['--dry-run']]) {
    const result = await run(['push', 'locale.json', '--locale', 'en', ...flags]);
    assertFailure(result, /^error: translation JSON has duplicate object names/);
    assert.doesNotMatch(result.stderr, /synthetic-private-(key|value)/);
  }
  assert.deepEqual(requests, []);
  const entries = { a: { title: 'literal {"title":"value"}' }, b: { title: 'separate scope' } };
  await write('locale.json', JSON.stringify(entries));
  assert.equal((await run(['push', 'locale.json', '--locale', 'en'])).code, 0);
  assert.equal(requests.length, 1);
  assert.deepEqual(JSON.parse(requests[0].body), { entries });
});

test('push rejects malformed UTF-8 locally without encoding replacement characters', async (t) => {
  const { run, write, requests } = await fixture(t, () => json({
    locale: 'en', branch: 'main', status: 'COMPLETED', importId: 'run-fixture', translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0,
  }, 201));
  await write('locale.json', Buffer.concat([Buffer.from('{"greeting":"'), Buffer.from([0xc3, 0x28]), Buffer.from('"}')]));
  await write('locale.po', Buffer.concat([Buffer.from('msgid "greeting"\nmsgstr "'), Buffer.from([0x80]), Buffer.from('"\n')]));
  for (const args of [['locale.json', '--dry-run'], ['locale.po']]) {
    const [file, ...flags] = args;
    assertFailure(await run(['push', file, '--locale', 'en', ...flags]), /^error: translation file is not valid UTF-8/);
  }
  assert.deepEqual(requests, []);
  await write('locale.json', '{"greeting":"literal � text"}');
  assert.equal((await run(['push', 'locale.json', '--locale', 'en'])).code, 0);
  assert.deepEqual(JSON.parse(requests[0].body), { entries: { greeting: 'literal � text' } });
});

test('iOS push accepts BOM-marked UTF-16 in both byte orders', async (t) => {
  const { run, write, requests } = await fixture(t, request => json({
    locale: 'he', branch: 'main', status:'COMPLETED', ...(request.path.includes('dryRun=true') ? {dryRun:true} : {importId:'run-fixture'}),
    translationsUpserted:1, keysCreated:1, unchangedSkipped:0, failed:0,
  }, 201));
  const text = '"greeting" = "שלום 😀";';
  const le = Buffer.from('\uFEFF' + text, 'utf16le');
  await write('Localizable.strings', le);
  await write('Preview.STRINGS', Buffer.from(le).swap16());
  assert.equal((await run(['push','Localizable.strings','--locale','he'])).code, 0);
  const preview = await run(['push','Preview.STRINGS','--locale','he','--dry-run']);
  assert.equal(preview.code, 0);
  assert.match(preview.stdout, /nothing written/);
  assert.deepEqual(requests.map(r=>JSON.parse(r.body)), [{strings:text},{strings:text}]);
  assert.match(requests[1].path, /\?dryRun=true$/);
});

test('iOS push refuses malformed UTF-16 and the CLI does not enable it for other formats', async (t) => {
  const { run, write, requests } = await fixture(t);
  await write('bad.strings', Buffer.from([0xff,0xfe,0x00,0xd8]));
  await write('bomless.strings', Buffer.from('"hello" = "value";', 'utf16le'));
  await write('wrong.json', Buffer.from('\uFEFF{}', 'utf16le'));
  for (const file of ['bad.strings', 'bomless.strings']) {
    assertFailure(await run(['push',file,'--locale','en']), /not valid UTF-8 or UTF-16 with a BOM/);
  }
  assertFailure(await run(['push','wrong.json','--locale','en']), /not valid UTF-8;/);
  assert.deepEqual(requests, []);
});

test('XLIFF push decodes both BOM-marked UTF-16 byte orders and refuses malformed bytes locally', async (t) => {
  const { run, write, requests } = await fixture(t, request => json({
    locale: 'he', branch: 'main', status:'COMPLETED', ...(request.path.includes('dryRun=true') ? {dryRun:true} : {importId:'run-fixture'}),
    translationsUpserted:1, keysCreated:1, unchangedSkipped:0, failed:0,
  }, 201));
  const text = '<?xml version="1.0" encoding="UTF-16"?><xliff><file><body><trans-unit id="greet"><source>Hello</source><target>שלום 😀</target></trans-unit></body></file></xliff>';
  const le = Buffer.from('\uFEFF' + text,'utf16le');
  await write('input.xlf',le);
  await write('input.XLIFF',Buffer.from(le).swap16());
  await write('bad.xlf',Buffer.from([0xff,0xfe,0x00,0xd8]));
  await write('bomless.xlf', le.subarray(2));
  const preview = await run(['push','input.xlf','--locale','he','--dry-run']);
  assert.equal(preview.code,0);
  assert.match(preview.stdout,/nothing written/);
  assert.equal((await run(['push','input.XLIFF','--locale','he'])).code,0);
  for (const file of ['bad.xlf','bomless.xlf']) assertFailure(await run(['push',file,'--locale','he']),/XLIFF file is not valid UTF-8 or UTF-16 with a BOM/);
  assert.deepEqual(requests.map(r=>JSON.parse(r.body)),[{xliff:text},{xliff:text}]);
});

test('RESX push decodes UTF-16 with a BOM in both byte orders and rejects malformed bytes',async t=>{
  const {run,write,requests}=await fixture(t, request=>json({
    locale: 'en', branch: 'main', status:'COMPLETED', ...(request.path.includes('dryRun=true') ? {dryRun:true} : {importId:'run-fixture'}),
    translationsUpserted:1, keysCreated:1, unchangedSkipped:0, failed:0,
  },201));
  const text='<?xml version="1.0" encoding="utf-16"?><root><data name="title"><value>שלום 😀</value></data></root>';
  const le=Buffer.from('\uFEFF'+text,'utf16le');
  await write('Resources.resx',le);
  await write('Other.RESX',Buffer.from(le).swap16());
  await write('bad.resx',Buffer.from([0xff,0xfe,0x61]));
  await write('no-bom.resx',le.subarray(2));
  const preview=await run(['push','Resources.resx','--locale','en','--dry-run']);
  assert.equal(preview.code,0);
  assert.match(preview.stdout,/nothing written/);
  assert.equal((await run(['push','Other.RESX','--locale','en'])).code,0);
  for(const file of ['bad.resx','no-bom.resx']) assertFailure(await run(['push',file,'--locale','en']),/RESX file is not valid UTF-8 or UTF-16 with a BOM/);
  assert.deepEqual(requests.map(r=>JSON.parse(r.body)),[{resx:text},{resx:text}]);
});

test('Android XML push decodes BOM-marked UTF-16 and refuses invalid encoding',async t=>{
  const {run,write,requests}=await fixture(t, request=>json({
    locale: 'he', branch: 'main', status:'COMPLETED', ...(request.path.includes('dryRun=true') ? {dryRun:true} : {importId:'run-fixture'}),
    translationsUpserted:1, keysCreated:1, unchangedSkipped:0, failed:0,
  },201));
  const text='<?xml version="1.0" encoding="utf-16"?><resources><string name="title">שלום 😀</string></resources>';
  const le=Buffer.from('\uFEFF'+text,'utf16le');
  await write('strings.xml',le);
  await write('strings-be.XML',Buffer.from(le).swap16());
  await write('bad.xml',Buffer.from([0xfe,0xff,0xd8,0x00]));
  await write('no-bom.xml',le.subarray(2));
  const preview=await run(['push','strings.xml','--locale','he','--dry-run']);
  assert.equal(preview.code,0);
  assert.match(preview.stdout,/nothing written/);
  assert.equal((await run(['push','strings-be.XML','--locale','he'])).code,0);
  for(const file of ['bad.xml','no-bom.xml']) assertFailure(await run(['push',file,'--locale','he']),/Android XML file is not valid UTF-8 or UTF-16 with a BOM/);
  assert.deepEqual(requests.map(r=>JSON.parse(r.body)),[{xml:text},{xml:text}]);
});

test('iOS stringsdict push decodes BOM-marked UTF-16 in both orders and rejects malformed bytes',async t=>{
  const {run,write,requests}=await fixture(t, request=>json({
    locale: 'he', branch: 'main', status:'COMPLETED', ...(request.path.includes('dryRun=true') ? {dryRun:true} : {importId:'run-fixture'}),
    translationsUpserted:1, keysCreated:1, unchangedSkipped:0, failed:0,
  },201));
  const text='<?xml version="1.0" encoding="UTF-16"?><plist version="1.0"><dict><key>count</key><dict>' +
    '<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>other</key><string>פריטים 😀</string></dict></dict></plist>';
  const le=Buffer.from('\uFEFF'+text,'utf16le');
  await write('Localizable.stringsdict',le);
  await write('Other.STRINGSDICT',Buffer.from(le).swap16());
  await write('bad.stringsdict',Buffer.from([0xff,0xfe,0x00,0xd8]));
  await write('no-bom.stringsdict',le.subarray(2));
  const preview=await run(['push','Localizable.stringsdict','--locale','he','--dry-run']);
  assert.equal(preview.code,0);
  assert.match(preview.stdout,/nothing written/);
  assert.equal((await run(['push','Other.STRINGSDICT','--locale','he'])).code,0);
  for(const file of ['bad.stringsdict','no-bom.stringsdict']) assertFailure(await run(['push',file,'--locale','he']),/iOS \.stringsdict file is not valid UTF-8 or UTF-16 with a BOM/);
  assert.deepEqual(requests.map(r=>JSON.parse(r.body)),[{stringsdict:text},{stringsdict:text}]);
});

test('push reports a local file-selection error for directories before contacting the API', async (t) => {
  const { run, requests } = await fixture(t);
  assertFailure(await run(['push', '.', '--locale', 'en']), /^error: push needs a regular file, not a directory or device/);
  assert.deepEqual(requests, []);
});

test('value flags with missing or repeated values fail without reading or writing the default scope', async (t) => {
  const { run, write, requests } = await fixture(t);
  await write('en.json', '{}');
  const cases = [
    [['push', 'en.json', '--locale', 'en', '--branch'], /--branch needs a value/],
    [['push', 'en.json', '--locale', 'en', '--branch', ''], /--branch needs a value/],
    [['push', 'en.json', '--locale', 'en', '--branch', '--dry-run'], /--branch needs a value/],
    [['push', 'en.json', '--locale', 'en', '--branch', 'one', '--branch', 'two'], /--branch may only be specified once/],
    [['pull', '--locale', 'en', '-o'], /-o needs a value/],
    [['pull', '--all', '--format'], /--format needs a value/],
    [['keys', '--search', '--branch', 'main'], /--search needs a value/],
    [['imports', '--limit'], /--limit needs a value/],
  ];
  for (const [args, error] of cases) assertFailure(await run(args), error);
  assert.deepEqual(requests, []);
});

test('unknown or out-of-scope arguments never turn a preview into an upload', async (t) => {
  const { run, write, requests } = await fixture(t);
  await write('en.json', '{}');
  for (const args of [
    ['push', 'en.json', '--locale', 'en', '--dryrun'],
    ['push', 'en.json', '--locale', 'en', 'dry-run'],
    ['push', 'en.json', '--locale', 'en', '--format', 'yaml'],
    ['pull', '--locale', 'en', '--dry-run'],
  ]) assertFailure(await run(args), /argument is not supported for this command|--format is only available for bundle push/);
  assert.deepEqual(requests, []);
});

test('ota-list prints retained metadata across branches and rejects branch options locally', async (t) => {
  const rows = [
    {id:'pub-main', version:1, branch:'main', createdAt:'2026-12-19T09:01:00.000Z', locales:['en','he'], translations:2},
    {id:'pub-preview', version:1, branch:'preview', createdAt:'2026-12-19T09:03:00.000Z', locales:['he'], translations:1},
  ];
  let result = rows.map(row=>({...row,payload:{unrelated:'must not appear'}}));
  const {run,requests} = await fixture(t,()=>json(result));
  const listing=await run(['ota-list']);
  assert.equal(listing.code,0);
  assert.equal(listing.stderr,'');
  assert.deepEqual(JSON.parse(listing.stdout),rows);
  assert.equal(requests[0].path,'/api/projects/env-project/ota');
  assert.equal(requests[0].method,'GET');
  assert.equal(requests[0].body,'');
  assert.equal(requests[0].key,'env');
  result=[];
  assert.deepEqual(JSON.parse((await run(['ota-list'])).stdout),[]);
  assertFailure(await run(['ota-list','--branch','preview']),/not supported/);
  assert.equal(requests.length,2);
});

test('ota-list does not print malformed publication metadata',async t=>{
  const row={id:'release',version:1,branch:'main',createdAt:'2026-12-19T09:01:00.000Z',locales:['en'],translations:2};
  let result;
  const {run}=await fixture(t,()=>json(result));
  for (const value of [{items:[row]},[null],[{...row,version:0}],[{...row,createdAt:'2026-02-30T00:00:00.000Z'}],
    [{...row,locales:['en',42]}],[{...row,translations:{en:'body'}}]]) {
    result=value;
    assertFailure(await run(['ota-list']),/invalid OTA publication metadata/);
  }
});

test('locales returns only the configured project locale codes and base locale as sorted JSON', async t=>{
  const {run,requests}=await fixture(t,()=>json({id:'env-project',baseLocale:'pt-BR',teamId:'private-team',
    embedOrigins:['https://private.example.invalid'],locales:[{code:'pt-BR',projectId:'env-project'},
      {code:'he',extra:'ignored'},{code:'en'}]}));
  const result=await run(['locales']);
  assert.equal(result.code,0);
  assert.equal(result.stderr,'');
  assert.deepEqual(JSON.parse(result.stdout),{baseLocale:'pt-BR',locales:['en','he','pt-BR']});
  assert.equal(requests[0].path,'/api/projects/env-project');
  assert.equal(requests[0].method,'GET');
  assert.equal(requests[0].key,'env');
  assertFailure(await run(['locales','--branch','preview']),/not supported/);
  assert.equal(requests.length,1);
});

test('locales recognizes the same project when an uppercase UUID is serialized in lowercase', async t=>{
  const id='2c5aacdd-7178-4239-9cb8-e6f61191ed4a';
  const {run,requests}=await fixture(t,()=>json({id,baseLocale:'he',locales:[{code:'he'}]}));
  const result=await run(['locales'],{OPENLOCALE_PROJECT:id.toUpperCase()});
  assert.equal(result.code,0);
  assert.deepEqual(JSON.parse(result.stdout),{baseLocale:'he',locales:['he']});
  assert.equal(requests[0].path,`/api/projects/${id.toUpperCase()}`);
});

test('locales rejects wrong-project and invalid locale inventories without emitting JSON', async t=>{
  const project={id:'env-project',baseLocale:'en',locales:[{code:'en'},{code:'he'}]};
  let response;
  const {run}=await fixture(t,()=>response);
  for(const variant of [{id:'other-project'},{baseLocale:'fr'},{locales:[{code:'en'},{code:'en'}]},
    {locales:[{code:'en'},{code:'  '}]},{locales:[{code:'en'},null]},{locales:{en:true}}]) {
    response=json({...project,...variant});
    assertFailure(await run(['locales']),/invalid project locale metadata/);
  }
  response=json({message:'private metadata diagnostic'},404);
  const denied=await run(['locales']);
  assertFailure(denied,/404/);
  assert.ok(!denied.stderr.includes('private metadata diagnostic'));
});

test('ota-pull checks exact branch, locale, version, pin and hash before returning the original bytes', async t=>{
  const data={version:1,branch:'preview',locale:'he',translations:{headline:'שלום'}};
  const body=JSON.stringify(data,null,1)+'\n';
  const digest=createHash('sha256').update(body).digest('hex');
  const {run,read,requests}=await fixture(t,()=>({status:200,body,headers:{'Content-Type':'application/json',
    'X-OpenLocale-Bundle-SHA256':digest,'X-OpenLocale-Publication-Id':'pub-preview'}}));
  const opts=['--locale','he','--branch','preview','--publication-id','pub-preview'];
  const listing=await run(['ota-pull',...opts,'--version','1']);
  assert.deepEqual(listing,{code:0,stdout:body,stderr:''});
  assert.equal(requests[0].path,'/api/projects/env-project/ota/1/he?branch=preview&publicationId=pub-preview');
  assert.equal(requests[0].key,'env');assert.equal(requests[0].method,'GET');
  assert.equal((await run(['ota-pull',...opts,'-o','latest.json','--no-clobber'])).code,0);
  assert.equal(await read('latest.json'),body);
  assert.equal(requests[1].path,'/api/projects/env-project/ota/latest?branch=preview&locale=he&publicationId=pub-preview');
  for (const args of [['--version','1/he'],['--version','0'],['--version','2147483648'],['--no-clobber'],['-o','latest.json','--no-clobber']]) {
    assertFailure(await run(['ota-pull',...opts,...args]),/positive 32-bit integer|needs -o|already exists/);
  }
  assert.equal(requests.length,2);
});

test('ota-pull refuses invalid success receipts without overwriting a file',async t=>{
  const body=JSON.stringify({version:1,branch:'main',locale:'he',translations:{headline:'Hello'}});
  const digest=value=>createHash('sha256').update(value).digest('hex');
  const headers={'Content-Type':'application/json','X-OpenLocale-Bundle-SHA256':digest(body),'X-OpenLocale-Publication-Id':'pin'};
  let response;
  const {run,read,write}=await fixture(t,()=>response);
  await write('existing.json','retained');
  const changed=[{branch:'wrong'},{locale:'en'},{version:2},{translations:{headline:42}}];
  for (const [replyBody, replyHeaders] of [
    [body+' ',headers],[body,{...headers,'X-OpenLocale-Bundle-SHA256':''}],[body,{...headers,'X-OpenLocale-Publication-Id':'wrong'}],
    [body,{...headers,'Content-Type':'text/html'}],...changed.map(change=>{
      const raw=JSON.stringify({...JSON.parse(body),...change});return [raw,{...headers,'X-OpenLocale-Bundle-SHA256':digest(raw)}];
    }),
  ]) {
    response={status:200,body:replyBody,headers:replyHeaders};
    assertFailure(await run(['ota-pull','--locale','he','--version','1','--publication-id','pin','-o','existing.json']),/OTA bundle/);
    assert.equal(await read('existing.json'),'retained');
  }
});

test('ota-pull opts into immutable plural forms and preserves distinct empty and legacy shapes', async t=>{
  const base={version:1,branch:'main',locale:'he',translations:{cart:'many items'}};
  let bundle=base;
  const {run,requests}=await fixture(t,()=>{
    const body=JSON.stringify(bundle,null,1)+'\n';
    return {status:200,body,headers:{'Content-Type':'application/json',
      'X-OpenLocale-Bundle-SHA256':createHash('sha256').update(body).digest('hex')}};
  });
  assert.deepEqual(await run(['ota-pull','--locale','he']),{code:0,stdout:JSON.stringify(base,null,1)+'\n',stderr:''});
  assert.equal(new URL(requests[0].path,'https://example.invalid').searchParams.has('includePluralForms'),false);
  for (const forms of [{cart:{one:'one item',other:'many items'}},{},null]) {
    bundle={...base,pluralForms:forms};
    assert.deepEqual(await run(['ota-pull','--locale','he','--include-plural-forms']),
      {code:0,stdout:JSON.stringify(bundle,null,1)+'\n',stderr:''});
    assert.equal(new URL(requests.at(-1).path,'https://example.invalid').searchParams.get('includePluralForms'),'true');
  }
});

test('ota-pull refuses missing or invalid opted-in plural forms before replacing output', async t=>{
  const base={version:1,branch:'main',locale:'he',translations:{cart:'many items'}};
  let bundle;
  const {run,write,read,requests}=await fixture(t,()=>{
    const body=JSON.stringify(bundle);
    return {status:200,body,headers:{'Content-Type':'application/json',
      'X-OpenLocale-Bundle-SHA256':createHash('sha256').update(body).digest('hex')}};
  });
  await write('current.json','retained');
  const args=['ota-pull','--locale','he','--version','1','--include-plural-forms','-o','current.json'];
  for (const forms of [undefined, [], {cart:null}, {cart:{one:'one'}}, {cart:{other:2}}, {cart:{one:1,other:'ok'}},
    {cart:{other:'ok',unknown:'not a plural category'}}]) {
    bundle={...base,pluralForms:forms};
    assertFailure(await run(args),/OTA bundle.*plural forms/);
    assert.equal(await read('current.json'),'retained');
  }
  assert.equal(requests[0]?.path,'/api/projects/env-project/ota/1/he?includePluralForms=true');
});

test('tm-suggest sends exact source text and prints ordered JSON without status lines', async (t) => {
  const source = '  Café & a question? #text  ';
  const candidates = [{sourceText:source,targetText:'  saved value  ',score:1},{sourceText:'Café',targetText:'Other',score:0.75}];
  let reply = json({suggestions:candidates});
  const {run,requests} = await fixture(t,()=>reply);
  const result = await run(['tm-suggest','--locale','he','--source',source]);
  assert.equal(result.code,0);
  assert.equal(result.stderr,'');
  assert.deepEqual(JSON.parse(result.stdout),{suggestions:candidates});
  const query = new URL(requests[0].path,'https://example.invalid');
  assert.equal(query.pathname,'/api/projects/env-project/tm/suggest');
  assert.deepEqual([...query.searchParams],[['locale','he'],['source',source]]);
  assert.equal(requests[0].method,'GET');
  assert.equal(requests[0].body,'');
  assert.equal(requests[0].key,'env');
  reply=json({suggestions:[]});
  const empty=await run(['tm-suggest','--locale','he','--source','missing']);
  assert.equal(empty.code,0);
  assert.deepEqual(JSON.parse(empty.stdout),{suggestions:[]});
  for(const invalid of [[],['--source','value'],['--locale','he'],['--locale','he','--source','  '],
    ['--locale','he','--source','value','--branch','other']]) {
    assertFailure(await run(['tm-suggest',...invalid]),/needs --locale|needs --source|needs a value|not supported/);
  }
  assert.equal(requests.length,2);
});

test('tm-suggest rejects an invalid receipt instead of printing a plausible result', async (t) => {
  let body;
  const {run} = await fixture(t, () => json(body));
  for (const invalid of [{},{suggestions:[null]},{suggestions:[{sourceText:'a',targetText:'b',score:'1'}]},
    {suggestions:[{sourceText:'a',targetText:'b',score:1.1}]},{suggestions:Array(6).fill({sourceText:'a',targetText:'b',score:1})}]) {
    body=invalid;
    assertFailure(await run(['tm-suggest','--locale','he','--source','example']),/invalid memory suggestions/);
  }
});

test('tmx exports only the selected project-wide target locale and keeps bytes unchanged', async (t) => {
  const body = '<?xml version="1.0" encoding="UTF-8"?>\n<tmx version="1.4"><body><tu><tuv xml:lang="he"><seg>שלום&#13;</seg></tuv></tu></body></tmx>\n';
  const {run,read,write,requests} = await fixture(t, () => ({status:200,body,headers:{'Content-Type':'application/x-tmx+xml; charset=utf-8'}}));
  assert.deepEqual(await run(['tmx','--locale','he']), {code:0,stdout:body,stderr:''});
  assert.equal(requests[0].path,'/api/projects/env-project/tm/he/tmx');
  assert.equal(requests[0].method,'GET');
  assert.equal(requests[0].body,'');
  assert.equal(requests[0].key,'env');
  assert.equal((await run(['tmx','--locale','he','-o','memory.tmx','--no-clobber'])).code,0);
  assert.equal(await read('memory.tmx'),body);
  await write('already.tmx','retained');
  assertFailure(await run(['tmx','--locale','he','-o','already.tmx','--no-clobber']),/already exists/);
  assert.equal(await read('already.tmx'),'retained');
  for(const args of [[],['--locale','he','--branch','other'],['--locale','he','--all'],['--locale','he','--no-clobber']]) {
    assertFailure(await run(['tmx',...args]),/needs --locale|not supported|needs -o/);
  }
  assert.equal(requests.length,2);
});

test('tmx rejects invalid success responses and blocked exports before writing', async (t) => {
  let reply;
  const {run,read,write} = await fixture(t, () => reply);
  await write('memory.tmx','retained');
  for (const [status,type,body,message] of [
    [200,'text/html','<html>sign in</html>',/invalid TMX/],
    [200,'application/x-tmx+xml','<tmx version="1.4"><body/>',/invalid TMX/],
    [200,'application/x-tmx+xml',Buffer.from([0xff]),/invalid TMX/],
    [422,'application/json','{"message":"PRIVATE"}',/XML 1.0/],
  ]) {
    reply={status,body,headers:{'Content-Type':type}};
    const failed=await run(['tmx','--locale','he','-o','memory.tmx']);
    assertFailure(failed,message);
    assert(!failed.stderr.includes('PRIVATE'));
    assert.equal(await read('memory.tmx'),'retained');
  }
});

test('pull --no-clobber preserves existing files for single and bundle exports', async (t) => {
  const { run, read, write, requests } = await fixture(t, () => ({ status: 200, body: '{"export":"fixture"}' }));
  await write('existing.json', 'local work');
  await write('existing.zip', 'local archive');
  for (const [args, file, prior] of [
    [['--locale', 'en'], 'existing.json', 'local work'],
    [['--all'], 'existing.zip', 'local archive'],
  ]) {
    assertFailure(await run(['pull', ...args, '-o', file, '--no-clobber']), /output file already exists/);
    assert.equal(await read(file), prior);
  }
  assertFailure(await run(['pull', '--locale', 'en', '--no-clobber']), /--no-clobber needs -o/);
  assert.deepEqual(requests, []);
  assert.equal((await run(['pull', '--locale', 'en', '-o', 'new.json', '--no-clobber'])).code, 0);
  assert.equal(await read('new.json'), '{"export":"fixture"}');
  assert.equal((await run(['pull', '--locale', 'en', '-o', 'existing.json'])).code, 0);
  assert.equal(await read('existing.json'), '{"export":"fixture"}');
});

test('pull --no-clobber protects a destination created while the request is in flight', async (t) => {
  let createOutput;
  const { run, read, write } = await fixture(t, async () => {
    await createOutput();
    return { status: 200, body: '{"remote":"export"}' };
  });
  createOutput = () => write('race.json', 'new local work');
  assertFailure(await run(['pull', '--locale', 'en', '-o', 'race.json', '--no-clobber']), /output file already exists/);
  assert.equal(await read('race.json'), 'new local work');
});


test('API redirects stop the command rather than silently using another path', async (t) => {
  const { run, write, requests } = await fixture(t, ({ path }) => path === '/other'
    ? json([]) : { status: 307, headers: { Location: '/other' }, body: '' });
  assertFailure(await run(['keys']), /API returned a redirect.*configured URL/);
  await write('en.json', '{}');
  assertFailure(await run(['push', 'en.json', '--locale', 'en']), /API returned a redirect.*check whether the import applied before retrying/);
  assert.deepEqual(requests.map(({ method, path }) => [method, path]), [
    ['GET', '/api/projects/env-project/keys'], ['POST', '/api/projects/env-project/import/en'],
  ]);
});

test('invalid config fields fail locally without exposing their values', async (t) => {
  const { run, write, requests } = await fixture(t);
  const noEnv = { OPENLOCALE_URL: undefined, OPENLOCALE_TOKEN: undefined, OPENLOCALE_PROJECT: undefined };
  await write('open-locale.json', 'null');
  assertFailure(await run(['keys'], noEnv), /open-locale.json must contain an object/);
  await write('open-locale.json', '{"url":12,"token":"fixture","project":"fixture"}');
  assertFailure(await run(['keys'], noEnv), /API URL must be an absolute HTTP or HTTPS URL/);
  const privateUrl = 'http://synthetic-private:password@127.0.0.1:3000';
  const result = await run(['keys'], { OPENLOCALE_URL: privateUrl });
  assertFailure(result, /API URL must be an absolute HTTP or HTTPS URL/);
  assert.ok(!result.stderr.includes('synthetic-private'));
  await write('open-locale.json', '{"token":12,"project":"fixture"}');
  assertFailure(await run(['keys'], noEnv), /API token must be a nonempty string/);
  assert.deepEqual(requests, []);
});

test('CLI keeps project and locale values inside their URL path segments', async (t) => {
  const { run, requests } = await fixture(t, () => ({ status: 200, body: '{}' }));
  const result = await run(['pull', '--locale', 'he/IL?#'], { OPENLOCALE_PROJECT: 'project/one?' });
  assert.equal(result.code, 0);
  assert.equal(requests[0].path, '/api/projects/project%2Fone%3F/export/he%2FIL%3F%23');
  assertFailure(await run(['pull', '--locale', '..']), /locale must not be a dot path segment/);
  assertFailure(await run(['keys'], { OPENLOCALE_PROJECT: '.' }), /project id must not be a dot path segment/);
  assert.equal(requests.length, 1);
});

test('a lost API connection gives a concise error and never replays an import', async (t) => {
  const { run, write, requests } = await fixture(t, () => ({ disconnect: true }));
  await write('en.json', '{}');
  assertFailure(await run(['push', 'en.json', '--locale', 'en']), /^error: API request failed before a response; check whether the import applied before retrying\n$/);
  assertFailure(await run(['keys']), /^error: API request failed before a response; check the server URL and connection\n$/);
  assert.deepEqual(requests.map(({method}) => method), ['POST', 'GET']);
});

test('unreadable JSON receipts do not imply imports failed or get replayed', async (t) => {
  const { run, write, requests } = await fixture(t, ({ method }) => ({
    status: method === 'POST' ? 201 : 200, body: '<html>unexpected response</html>',
  }));
  await write('en.json', '{}');
  assertFailure(await run(['push', 'en.json', '--locale', 'en']), /API returned an unreadable JSON response; check whether the import applied before retrying/);
  assertFailure(await run(['push', 'en.json', '--locale', 'en', '--dry-run']), /API returned an unreadable JSON response; check the server URL and connection/);
  assertFailure(await run(['keys']), /API returned an unreadable JSON response; check the server URL and connection/);
  assert.deepEqual(requests.map(({ method }) => method), ['POST', 'POST', 'GET']);
});

test('incomplete import receipts cannot report success', async (t) => {
  const { run, write, requests } = await fixture(t, ({ path }) =>
    json(path.includes('/import-bundle/') ? { format: 'json', branch: 'main', imported: [] } : { locale: 'en', branch: 'main', status: 'COMPLETED', ...(path.includes('dryRun=true') ? { dryRun: true } : {}) }, 201));
  await write('en.json', '{}');
  await write('bundle.zip', 'zip fixture');
  for (const args of [['en.json', '--locale', 'en'], ['bundle.zip']]) {
    assertFailure(await run(['push', ...args]), /API returned an incomplete import receipt; check whether the import applied before retrying/);
  }
  assertFailure(await run(['push', 'en.json', '--locale', 'en', '--dry-run']), /API returned an incomplete import preview/);
  assert.equal(requests.length, 3);
});

test('an incomplete export does not replace an existing output file', async (t) => {
  const { run, read, write } = await fixture(t, () => ({
    status: 200, headers: { 'Content-Length': '150', Connection: 'close' }, body: 'partial',
  }));
  for (const [args, file] of [[['--locale', 'en'], 'existing.json'], [['--all'], 'existing.zip']]) {
    await write(file, 'local copy');
    assertFailure(await run(['pull', ...args, '-o', file]), /^error: export download was incomplete; check the connection and try again\n$/);
    assert.equal(await read(file), 'local copy');
  }
  assertFailure(await run(['pull', '--locale', 'en']), /^error: export download was incomplete/);
});

test('keys and imports reject incomplete lists before printing any rows', async (t) => {
  const { run } = await fixture(t, ({ path }) => json(path.endsWith('/keys')
    ? [{ name: 'valid.first' }, {}]
    : [{ id: 'run-1', status: 'COMPLETED', createdAt: '2026-12-15', localeCode: 'en', translationsUpserted: 1,
      keysCreated: 1, unchangedSkipped: 0, failed: 0 }, { id: 'run-2' }]));
  assertFailure(await run(['keys']), /^error: API returned an incomplete key list/);
  assertFailure(await run(['imports']), /^error: API returned an incomplete import run list/);
});

test('push rejects a ZIP larger than the API request limit without uploading it', async (t) => {
  const { run, write, requests } = await fixture(t, () => json({ format: 'json', branch: 'main', imported: [], skipped: [], failedLocales: [] }, 201));
  await write('large.zip', Buffer.alloc(40 * 1024 * 1024 + 1));
  assertFailure(await run(['push', 'large.zip']), /^error: bundle exceeds the 40 MiB upload limit/);
  assert.deepEqual(requests, []);
});

test('pull --flat requests only single-locale JSON and keeps branch and output bytes', async (t) => {
  const payload = '{"feature.title":"Title"}\n';
  const { run, requests, read } = await fixture(t, () => ({ status: 200, body: payload }));
  const result = await run(['pull', '--locale', 'he', '--branch', 'a/b', '--flat', '-o', 'he.json']);
  assert.equal(result.code, 0);
  assert.equal(await read('he.json'), payload);
  assert.equal(requests[0].path, '/api/projects/env-project/export/he?branch=a%2Fb&flat=true');
  assert.deepEqual(await run(['pull', '--locale', 'he', '--format', 'json', '--flat']), { code: 0, stdout: payload, stderr: '' });
  assert.equal(requests[1].path, '/api/projects/env-project/export/he?flat=true');
  assertFailure(await run(['pull', '--all', '--flat', '-o', 'bundle.zip']), /already contain flat JSON/);
  assertFailure(await run(['pull', '--locale', 'he', '--format', 'csv', '--flat']), /only supported for JSON/);
  assert.equal(requests.length, 2);
});

test('pull refuses invalid JSON before writing a file or stdout', async (t) => {
  let body;
  const { run, read, write } = await fixture(t, () => ({ status: 200, body }));
  await write('keep.json', 'local work');
  for (const bad of ['<html>not an export</html>', '["not an object"]', '{', Buffer.from([0x7b, 0x22, 0xff, 0x22, 0x3a, 0x22, 0x22, 0x7d])]) {
    body = bad;
    assertFailure(await run(['pull', '--locale', 'en', '-o', 'keep.json']), /invalid JSON export/);
    assert.equal(await read('keep.json'), 'local work');
    assertFailure(await run(['pull', '--locale', 'en']), /invalid JSON export/);
  }
  body = '{"hello":{"world":"unexpected nested map"}}';
  assertFailure(await run(['pull', '--locale', 'en', '--flat']), /expected a flat map of strings/);
  body = '\uFEFF{ "hello.world": "שלום" }\r\n';
  assert.deepEqual(await run(['pull', '--locale', 'en', '--flat']), { code: 0, stdout: body, stderr: '' });
});

test('properties pull can request ASCII escaping for a single branch-scoped export', async t=>{
  const payload='greeting=\\u05e9\\u05dc\\u05d5\\u05dd\\ud83c\\udf0d\n';
  let body=payload;
  const {run,read,requests}=await fixture(t,()=>({status:200,body}));
  const args=['pull','--format','properties','--locale','he','--branch','test-branch','--ascii'];
  assert.deepEqual(await run(args),{code:0,stdout:payload,stderr:''});
  const url=new URL(requests[0].path,'https://example.invalid');
  assert.equal(url.pathname,'/api/projects/env-project/export/he/properties');
  assert.deepEqual(Object.fromEntries(url.searchParams),{branch:'test-branch',encoding:'ascii'});
  assert.equal((await run([...args,'-o','output.properties'])).code,0);
  assert.equal(await read('output.properties'),payload);
  body='greeting=שלום\n';
  assertFailure(await run([...args,'-o','output.properties']),/did not return ASCII properties/);
  assert.equal(await read('output.properties'),payload);
  assertFailure(await run(['pull','--locale','he','--ascii']),/only.*properties/);
  assertFailure(await run(['pull','--all','--format','csv','--ascii','-o','bundle.zip']),/only.*properties/);
  assert.equal(requests.length,3);
});

test('default JSON pull refuses non-string leaves and excessive depth without replacing a file', async t=>{
  let body;
  const {run,write,read}=await fixture(t,()=>({status:200,headers:{'Content-Type':'application/json'},body}));
  await write('keep.json','previous translation export');
  const deep = depth => '{"step":'.repeat(depth)+'{"final":"text"}'+'}'.repeat(depth);
  for (const invalid of ['{"statusCode":503,"message":"unavailable"}','{"app":{"invalid":null}}',
    '{"app":{"invalid":true}}','{"app":{"invalid":["text"]}}',deep(101)]) {
    body=invalid;
    assertFailure(await run(['pull','--locale','en','-o','keep.json']),/invalid JSON export/);
    assert.equal(await read('keep.json'),'previous translation export');
  }
  for(const valid of ['{}','\uFEFF{ "app": { "__proto__": "text", "greeting": "שלום" }}\r\n',
    '{"app":"root", "app.title":"literal fallback"}',deep(100)]) {
    body=valid;
    assert.deepEqual(await run(['pull','--locale','en']),{code:0,stdout:body,stderr:''});
  }
});

test('bundle pull refuses an invalid ZIP footer before replacing a local file', async (t) => {
  let body;
  const { run, read, write } = await fixture(t, () => ({ status: 200, body }));
  await write('keep.zip', 'local archive');
  const footer = Buffer.alloc(22);
  footer.writeUInt32LE(0x06054b50);
  const badOffset = Buffer.from(footer);
  badOffset.writeUInt32LE(100, 16);
  const badCount = Buffer.from(footer);
  badCount.writeUInt16LE(1, 10);
  for (const bad of ['<html>not a ZIP</html>', footer.subarray(0, 21), badOffset, badCount]) {
    body = bad;
    assertFailure(await run(['pull', '--all', '-o', 'keep.zip']), /invalid ZIP bundle/);
    assert.equal(await read('keep.zip'), 'local archive');
  }
});

function storeZipFixture(name, value, payloadCrc) {
  const fixtureName=Buffer.from(name);
  const payload=Buffer.from(value);
  const local=Buffer.alloc(30), central=Buffer.alloc(46), footer=Buffer.alloc(22);
  const centralOffset=local.length+fixtureName.length+payload.length;
  local.writeUInt32LE(0x04034b50);local.writeUInt16LE(0x0800,6);
  local.writeUInt32LE(payloadCrc,14);local.writeUInt32LE(payload.length,18);local.writeUInt32LE(payload.length,22);local.writeUInt16LE(fixtureName.length,26);
  central.writeUInt32LE(0x02014b50);central.writeUInt16LE(0x0800,8);
  central.writeUInt32LE(payloadCrc,16);central.writeUInt32LE(payload.length,20);central.writeUInt32LE(payload.length,24);central.writeUInt16LE(fixtureName.length,28);
  footer.writeUInt32LE(0x06054b50);footer.writeUInt16LE(1,8);footer.writeUInt16LE(1,10);
  footer.writeUInt32LE(central.length+fixtureName.length,12);footer.writeUInt32LE(centralOffset,16);
  return { archive:Buffer.concat([local,fixtureName,payload,central,fixtureName,footer]),
    centralOffset,payloadStart:local.length+fixtureName.length };
}

test('raw CSV opts into exact single-file and bundle downloads without changing the default', async t=>{
  const raw='key,value\r\nlabel,+Sample label\r\n';
  const safe="key,value\r\nlabel,'+Sample label\r\n";
  const archive=storeZipFixture('he.csv','ascii=yes\n',0x9e6d5115).archive;
  let confirm=true;
  const {run,read,readBytes,write,requests}=await fixture(t,({path})=>{
    const url=new URL(path,'https://example.invalid');
    const rawMode=url.searchParams.get('mode')==='raw';
    return {status:200,body:url.pathname.includes('/export-bundle/') ? archive : rawMode ? raw : safe,
      headers:rawMode&&confirm ? {'X-OpenLocale-CSV-Mode':'raw'} : {}};
  });
  const opts=['pull','--format','csv','--branch','preview'];
  assert.deepEqual(await run([...opts,'--locale','he']),{code:0,stdout:safe,stderr:''});
  assert.deepEqual(await run([...opts,'--locale','he','--raw-csv']),{code:0,stdout:raw,stderr:''});
  assert.equal(requests[1].path,'/api/projects/env-project/export/he/csv?branch=preview&mode=raw');
  assert.equal((await run([...opts,'--all','--raw-csv','-o','csv.zip'])).code,0);
  assert.equal(requests[2].path,'/api/projects/env-project/export-bundle/csv?branch=preview&mode=raw');
  assert.deepEqual(await readBytes('csv.zip'),archive);
  confirm=false;
  await write('keep.csv','previous CSV');
  assertFailure(await run([...opts,'--locale','he','--raw-csv','-o','keep.csv']),/did not confirm raw CSV/);
  assertFailure(await run([...opts,'--all','--raw-csv','-o','csv.zip']),/did not confirm raw CSV/);
  assert.equal(await read('keep.csv'),'previous CSV');
  assert.deepEqual(await readBytes('csv.zip'),archive);
  assertFailure(await run(['pull','--locale','he','--raw-csv']),/only.*CSV/);
  assert.equal(requests.length,5);
});

test('XLIFF pull can request an exact, confirmed source-only handoff without changing regular exports', async t=>{
  const text='<?xml version="1.0" encoding="utf-8"?>\n<xliff><trans-unit id="title"><source>Olá 世界</source></trans-unit></xliff>\n';
  const mime='application/x-xliff+xml; charset=utf-8';
  const receipt={'Content-Type':mime,'X-OpenLocale-XLIFF-Include-Untranslated':'true'};
  let variant={body:text,headers:receipt};
  const {run,read,readBytes,write,requests}=await fixture(t,()=>({status:200,...variant}));
  const base=['pull','--format','xliff','--locale','pt-BR','--branch','release/one'];
  const handoff=[...base,'--include-untranslated'];
  assert.deepEqual(await run(handoff),{code:0,stdout:text,stderr:''});
  assert.equal(requests[0].path,'/api/projects/env-project/export/pt-BR/xliff?branch=release%2Fone&includeUntranslated=true');
  assert.equal(requests[0].method,'GET');
  assert.equal((await run([...handoff,'-o','handoff.xlf'])).code,0);
  assert.deepEqual(await readBytes('handoff.xlf'),Buffer.from(text));
  const ordinary=await run(base);assert.equal(ordinary.stdout,text);
  assert.equal(requests[2].path,'/api/projects/env-project/export/pt-BR/xliff?branch=release%2Fone');
  const count=requests.length;
  assertFailure(await run(['pull','--locale','pt-BR','--include-untranslated']),/only.*single-locale XLIFF/);
  assertFailure(await run(['pull','--format','xliff','--all','--include-untranslated','-o','bundle.zip']),/only.*single-locale XLIFF/);
  assert.equal(requests.length,count);
  await write('keep.xlf','previous text');
  variant={body:text,headers:{'Content-Type':mime}};
  assertFailure(await run([...handoff,'-o','keep.xlf']),/did not confirm.*XLIFF/);
  assert.equal(await read('keep.xlf'),'previous text');
  variant={body:'<html>Not XLIFF</html>',headers:{...receipt,'Content-Type':'text/html'}};
  assertFailure(await run(handoff),/expected XLIFF/);
  variant={body:Buffer.from([0xff]),headers:receipt};
  assertFailure(await run([...handoff,'-o','keep.xlf']),/not valid UTF-8/);
  assert.equal(await read('keep.xlf'),'previous text');
});

test('XLIFF 2.0 pull requires a version receipt before replacing a file or writing stdout', async t => {
  const text = '\uFEFF<?xml version="1.0"?>\n<xliff version="2.0"><file id="f"><unit id="title"><segment><source>Olá 世界</source></segment></unit></file></xliff>\n';
  const mime = 'application/x-xliff+xml; charset=utf-8';
  const versionHeader = 'X-OpenLocale-XLIFF-Version';
  const handoffHeader = 'X-OpenLocale-XLIFF-Include-Untranslated';
  const receipt = {'Content-Type': mime, [versionHeader]: '2.0'};
  let variant = {body: text, headers: receipt};
  const {run, read, readBytes, write, requests} = await fixture(t, () => ({status:200, ...variant}));
  const base = ['pull','--format','xliff','--locale','pt-BR','--branch','release/one','--xliff-version','2.0'];
  assert.deepEqual(await run(base), {code:0, stdout:text, stderr:''});
  assert.equal(requests[0].path, '/api/projects/env-project/export/pt-BR/xliff?branch=release%2Fone&version=2.0');
  assert.equal(requests[0].method, 'GET');
  assert.equal((await run([...base,'-o','keep.xlf'])).code, 0);
  assert.deepEqual(await readBytes('keep.xlf'), Buffer.from(text));
  await write('keep.xlf', 'previous text');
  variant = {body:'<xliff version="1.2"/>',headers:{'Content-Type': mime}};
  const unconfirmed = await run(base);
  assertFailure(unconfirmed, /did not confirm XLIFF 2\.0/);
  assert.equal(unconfirmed.stdout, '');
  assertFailure(await run([...base,'-o','keep.xlf']), /did not confirm XLIFF 2\.0/);
  assert.equal(await read('keep.xlf'), 'previous text');
  variant = {body:text,headers:{...receipt, [versionHeader]:'1.2'}};
  assertFailure(await run(base), /did not confirm XLIFF 2\.0/);
  variant = {body:'<html/>',headers:{...receipt, 'Content-Type':'text/html'}};
  assertFailure(await run(base), /expected XLIFF text/);
  variant = {body:Buffer.from([0xff]),headers:receipt};
  assertFailure(await run([...base,'-o','keep.xlf']), /not valid UTF-8/);
  assert.equal(await read('keep.xlf'), 'previous text');
  variant = {body:text,headers:receipt};
  assertFailure(await run([...base,'--include-untranslated']), /did not confirm the XLIFF export for translation/);
  variant = {body:text,headers:{...receipt, [handoffHeader]:'true'}};
  assert.deepEqual(await run([...base,'--include-untranslated']), {code:0, stdout:text, stderr:''});
  assert.equal(requests.at(-1).path, '/api/projects/env-project/export/pt-BR/xliff?branch=release%2Fone&includeUntranslated=true&version=2.0');
  const count = requests.length;
  assertFailure(await run(['pull','--format','csv','--locale','he','--xliff-version','2.0']), /only.*single-locale XLIFF/);
  assertFailure(await run(['pull','--format','xliff','--all','-o','bundle.zip','--xliff-version','2.0']), /only.*single-locale XLIFF/);
  assertFailure(await run([...base.slice(0,-1),'1.2']), /must be 2\.0/);
  assertFailure(await run(base.slice(0,-1)), /needs a value/);
  assertFailure(await run([...base,'--xliff-version','2.0']), /may only be specified once/);
  assert.equal(requests.length, count);
});

test('XLIFF 2.0 pull gives explicit recovery only for a bounded key-name rejection', async t => {
  const code = 'XLIFF_20_EXPORT_KEY_NAME';
  let reply = json({code, message:'PRIVATE key name and token'}, 422);
  const {run, read, write, requests} = await fixture(t, () => reply);
  const base = ['pull','--format','xliff','--locale','he','--branch','release/one'];
  const opt = [...base,'--xliff-version','2.0'];
  await write('keep.xlf','previous translation');
  for (const args of [opt, [...opt,'--include-untranslated','-o','keep.xlf']]) {
    const result = await run(args);
    assertFailure(result,/No file was written.*without --xliff-version 2\.0.*XLIFF 1\.2/);
    assert.doesNotMatch(result.stderr,/PRIVATE/);
  }
  assert.equal(requests.length,2);
  assert.equal(await read('keep.xlf'),'previous translation');
  assertFailure(await run(base),/export -> 422/);
  for (const response of [json({code},503), json({code:'DIFFERENT'},422),
    {status:422,body:'invalid json'}, json({code, message:'x'.repeat(5000)},422)]) {
    reply = response;
    assertFailure(await run(opt),/export -> (422|503)/);
  }
  reply = {status:200,body:'<xliff version="1.2"/>',headers:{'Content-Type':'application/x-xliff+xml','X-OpenLocale-XLIFF-Include-Untranslated':'true'}};
  assert.equal((await run([...base,'--include-untranslated','-o','keep.xlf'])).code,0);
  assert.equal(await read('keep.xlf'),'<xliff version="1.2"/>');
  assert.equal(requests.at(-1).path,'/api/projects/env-project/export/he/xliff?branch=release%2Fone&includeUntranslated=true');
});

test('bundle pull rejects inconsistent store-only ZIP records before replacing a file', async t=>{
  const {archive,centralOffset,payloadStart}=storeZipFixture('he.json','{}',0xa3a6bf43);
  let body=archive;
  const {run,readBytes,write}=await fixture(t,()=>({status:200,body}));
  const args=['pull','--all','-o','keep.zip'];
  assert.equal((await run(args)).code,0);
  assert.deepEqual(await readBytes('keep.zip'),archive);
  for(const mutate of [b=>b.writeUInt32LE(0,centralOffset),b=>b.writeUInt16LE(8,centralOffset+10),
    b=>b.writeUInt32LE(1,centralOffset+42),b=>b.writeUInt32LE(1,centralOffset+16),
    b=>b.writeUInt32LE(1,centralOffset+20),b=>b.writeUInt16LE(65535,centralOffset+28),
    b=>b[centralOffset+46]^=1,b=>{ b.writeUInt32LE(1,18);b.writeUInt32LE(1,22);
      b.writeUInt32LE(1,centralOffset+20);b.writeUInt32LE(1,centralOffset+24); }]) {
    body=Buffer.from(archive);
    mutate(body);
    assertFailure(await run(args),/invalid ZIP bundle/);
    assert.deepEqual(await readBytes('keep.zip'),archive);
  }
  body=Buffer.from(archive);
  body[payloadStart]^=1; // Entry headers still agree; only a payload byte changed.
  assertFailure(await run(args),/ZIP bundle.*checksum/);
  assert.deepEqual(await readBytes('keep.zip'),archive);
});

test('properties bundle ASCII opt-in checks each entry before replacing a local archive', async t=>{
  const ascii=storeZipFixture('he.properties','ascii=yes\n',0x9e6d5115).archive;
  const utf8=storeZipFixture('he.properties','é=é\n',0x5531d685).archive;
  let body=ascii;
  const {run,readBytes,requests}=await fixture(t,()=>({status:200,body}));
  const args=['pull','--all','--format','properties','--branch','preview','--ascii','-o','keep.zip'];
  assert.equal((await run(args)).code,0);
  assert.deepEqual(await readBytes('keep.zip'),ascii);
  assert.equal(requests[0]?.path,'/api/projects/env-project/export-bundle/properties?branch=preview&encoding=ascii');
  body=utf8;
  assertFailure(await run(args),/did not return ASCII properties/);
  assert.deepEqual(await readBytes('keep.zip'),ascii);
  assert.equal((await run(args.filter(flag=>flag!=='--ascii'))).code,0);
  assert.deepEqual(await readBytes('keep.zip'),utf8);
});

test('preview does not claim nothing was written without a confirmed preview receipt', async (t) => {
  let extra;
  const { run, requests, write } = await fixture(t, () => json({ locale: 'en', branch: 'main', status: 'COMPLETED', translationsUpserted: 1,
    keysCreated: 1, unchangedSkipped: 0, failed: 0, ...extra }, 201));
  await write('en.json', '{"title":"Fixture"}');
  for (const marker of [{ importId: 'run-value' }, { dryRun: false }, { dryRun: 'true' }, { dryRun: true, importId: 'run-value' }]) {
    extra = marker;
    assertFailure(await run(['push', 'en.json', '--locale', 'en', '--dry-run']), /could not confirm an import preview.*check current saved translations/);
  }
  extra = { dryRun: true };
  assert.match((await run(['push', 'en.json', '--locale', 'en', '--dry-run'])).stdout, /preview only/);
  assert.equal(requests.length, 5);
  assert.ok(requests.every(({ path }) => path.endsWith('?dryRun=true')));
  extra = { dryRun: true, importId: 'contradictory-write' };
  assertFailure(await run(['push', 'en.json', '--locale', 'en']), /incomplete import receipt/);
  assert.equal(requests.length, 6);
});

test('single-file push confirms the exact locale and branch without replaying previews or writes', async t => {
  let receipt;
  const { run, requests, write } = await fixture(t, () => json(receipt, 201));
  await write('en.json', '{"title":"Fixture"}');
  await write('he.csv', 'key,he\ntitle,Fixture\n');
  for (const [file, locale, branch] of [['en.json','en',undefined], ['he.csv','he','release']]) {
    for (const preview of [true, false]) {
      const args = ['push', file, '--locale', locale, ...(branch ? ['--branch', branch] : []), ...(preview ? ['--dry-run'] : [])];
      const confirmed = { status: 'COMPLETED', translationsUpserted: 1, keysCreated: 1, unchangedSkipped: 0, failed: 0,
        locale, branch: branch ?? 'main', ...(preview ? { dryRun: true, failures: ['diagnostic-canary'] }
          : { importId: 'private-run-canary', error: 'diagnostic-canary' }) };
      for (const token of [{ locale: undefined }, { locale: 'private-locale-canary' }, { branch: undefined }, { branch: 'private-branch-canary' }]) {
        receipt = { ...confirmed, ...token };
        const before = requests.length;
        const result = await run(args);
        assertFailure(result, preview ? /could not confirm an import preview.*before retrying/ : /check whether the import applied before retrying/);
        assert.doesNotMatch(result.stderr, /canary/);
        assert.equal(requests.length, before + 1);
        assert.equal(requests.at(-1).method, 'POST');
        const url = new URL(requests.at(-1).path, 'http://fixture.invalid');
        assert.equal(url.pathname, `/api/projects/env-project/import/${locale}`);
        assert.equal(url.searchParams.get('branch'), branch ?? null);
        assert.equal(url.searchParams.get('dryRun'), preview ? 'true' : null);
      }
      receipt = { ...confirmed, failures: undefined, error: undefined };
      const result = await run(args);
      assert.equal(result.code, 0);
      assert.match(result.stdout, preview ? /preview only - nothing written/ : /run private-run-canary/);
    }
  }
});

test('bundle push confirms the archive format and branch before reporting any locale results', async t => {
  let receipt;
  const { run, requests, write } = await fixture(t, () => json(receipt, 201));
  await write('bundle.zip', 'archive fixture');
  for (const [format, branch] of [['json', undefined], ['csv', 'release']]) {
    const args = ['push', 'bundle.zip', ...(format === 'json' ? [] : ['--format', format]), ...(branch ? ['--branch', branch] : [])];
    const confirmed = { format, branch: branch ?? 'main', imported: [{ locale: 'he', translationsUpserted: 1,
      keysCreated: 1, unchangedSkipped: 0, failed: 0 }], skipped: [], failedLocales: [] };
    for (const change of [{ format: undefined }, { format: 'wrong-format-canary' }, { branch: undefined }, { branch: 'wrong-branch-canary' }]) {
      receipt = { ...confirmed, ...change, skipped: [{ name: 'skipped-canary.csv', reason: 'reason-canary' }],
        failedLocales: [{ locale: 'failed-canary', status: 403, error: 'error-canary' }] };
      const before = requests.length;
      const result = await run(args);
      assertFailure(result, /incomplete import receipt; check whether the import applied before retrying/);
      assert.doesNotMatch(result.stderr, /canary|upserted|successful imports were not rolled back/);
      assert.deepEqual(requests.slice(before).map(({ method, path, contentType, body }) => ({ method, path, contentType, body })), [{
        method: 'POST', path: `/api/projects/env-project/import-bundle/${format}${branch ? `?branch=${branch}` : ''}`,
        contentType: 'application/zip', body: 'archive fixture',
      }]);
    }
    receipt = confirmed;
    const result = await run(args);
    assert.equal(result.code, 0);
    assert.match(result.stdout, /^he: 1 upserted/);
  }
});
