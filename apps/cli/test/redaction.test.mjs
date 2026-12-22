import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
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
  const cwd = await mkdtemp(join(tmpdir(), 'open-locale-cli-redaction-test-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const requests = [];
  const server = createServer(async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const key = req.headers['x-api-key'];
    requests.push({
      method: req.method,
      path: req.url,
      key: key === envCanary ? 'env' : key === fileCanary ? 'file' : key === undefined ? 'absent' : 'unexpected',
      body: Buffer.concat(chunks).toString('utf8'),
    });
    const { status, body } = reply(req);
    res.writeHead(status);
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

  async function run(args, overrides = {}) {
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

  return { requests, url, write, read, run };
}

test('negative probe: an echoed credential in a non-401/403 server message never reaches stdout/stderr', async (t) => {
  const secretHex = 'a1b2c3d4e5f60718293a4b5c6d7e8f90';
  const message = `import failed: token=${envCanary} rejected; Bearer ${fileCanary}abc123; key fingerprint ${secretHex}; quota exceeded`;
  const { run, requests } = await fixture(t, () => json({ message }, 500));
  for (const args of [['keys'], ['imports']]) {
    const result = await run(args);
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    // The diagnostic still shows path, status and the non-secret context...
    assert.match(result.stderr, /^error: API GET \/projects\/env-project\/\w+ -> 500: import failed: /);
    assert.match(result.stderr, /quota exceeded\n$/);
    // ...with every credential shape masked.
    assert.match(result.stderr, /token=\[redacted\] rejected/);
    assert.match(result.stderr, /Bearer \[redacted\]/);
    assert.match(result.stderr, /fingerprint \[redacted\]/);
    assert.ok(!result.stderr.includes(secretHex), 'hex secret must be masked');
    assert.ok(!result.stderr.includes(`${fileCanary}abc123`), 'bearer value must be masked');
  }
  // Raw-path commands never print the server message at all.
  assert.deepEqual(await run(['pull', '--locale', 'he']), { code: 1, stdout: '', stderr: 'error: export -> 500\n' });
  assert.equal(requests.length, 3);
});

test('normal server diagnostics still show verbatim', async (t) => {
  const { run } = await fixture(t, () => json({ message: 'locale code already exists on branch main' }, 409));
  assert.deepEqual(await run(['keys']), {
    code: 1,
    stdout: '',
    stderr: 'error: API GET /projects/env-project/keys -> 409: locale code already exists on branch main\n',
  });
});

test('import diagnostics are redacted: dry-run failures and import-run errors', async (t) => {
  const { run, write } = await fixture(t, (req) => {
    if (req.url.includes('/import/')) {
      return json({
        locale: 'he', branch: 'main', status: 'FAILED', translationsUpserted: 0, keysCreated: 0, unchangedSkipped: 0,
        failed: 2, dryRun: true, failures: ['invalid entry: empty value', `key bad: secret=${envCanary}`],
      });
    }
    return json([{
      createdAt: '2026-12-10T00:00:00.000Z', localeCode: 'he', status: 'FAILED',
      translationsUpserted: 0, keysCreated: 0, unchangedSkipped: 0, failed: 2,
      actor: { email: 'dev@example.com' }, id: 'run-1', error: 'upstream said password=hunter2 and quit',
    }]);
  });
  await write('locale.json', '{"greeting":"שלום"}');
  const dry = await run(['push', 'locale.json', '--locale', 'he', '--dry-run']);
  assert.equal(dry.code, 1);
  assert.match(dry.stdout, /^dry run FAILED: /);
  // Normal diagnostic text survives; only the credential is masked.
  assert.match(dry.stderr, /would fail: invalid entry: empty value\n/);
  assert.match(dry.stderr, /would fail: key bad: secret=\[redacted\]\n/);

  const audit = await run(['imports']);
  assert.equal(audit.code, 0);
  assert.match(audit.stdout, /he {2}FAILED /);
  assert.match(audit.stdout, /dev@example\.com/);
  assert.match(audit.stdout, / - upstream said password=\[redacted\] and quit/);
  assert.ok(!audit.stdout.includes('hunter2'), 'credential in import-run error must be masked');
});

test('push warnings and bundle failure lines are redacted', async (t) => {
  const { run, write } = await fixture(t, (req) => {
    if (req.url.includes('/import-bundle/')) {
      return json({
        format: 'json', branch: 'main', imported: [],
        skipped: [{ name: `stolen-${envCanary}.json`, reason: 'no matching locale' }],
        failedLocales: [{ locale: 'he', status: 500, error: `token: ${envCanary}` }],
      });
    }
    return json({
      locale: 'he', branch: 'main', status: 'PARTIAL', translationsUpserted: 1, keysCreated: 0, unchangedSkipped: 0,
      failed: 1, importId: 'run-2', error: `upstream echoed api_key=${envCanary}`,
    });
  });
  await write('locale.json', '{"greeting":"שלום"}');
  await write('bundle.zip', 'unused fixture');
  const push = await run(['push', 'locale.json', '--locale', 'he']);
  assert.equal(push.code, 1);
  assert.match(push.stderr, /^warning: upstream echoed api_key=\[redacted\]\n$/);

  const bundle = await run(['push', 'bundle.zip']);
  assert.equal(bundle.code, 1);
  assert.match(bundle.stderr, /skipped entry stolen-\[redacted\]\.json \(not imported; exit stays 0 for skips alone\): no matching locale\n/);
  assert.match(bundle.stderr, /he failed \(500\): token: \[redacted\]\n/);
});

test('raw export payloads stay byte-unchanged even when they look like credentials', async (t) => {
  const payload = `{"api_key":"${'a'.repeat(40)}","note":"token=${'b'.repeat(48)}","hex":"${'c'.repeat(32)}"}\n`;
  const { run, read } = await fixture(t, () => ({ status: 200, body: payload }));
  const stdout = await run(['pull', '--locale', 'he']);
  assert.equal(stdout.code, 0);
  assert.equal(stdout.stdout, payload);
  const file = await run(['pull', '--locale', 'he', '-o', 'he.json']);
  assert.deepEqual(file, { code: 0, stdout: 'wrote he.json (he, json)\n', stderr: '' });
  assert.equal(await read('he.json'), payload);
});

test('malformed translation JSON reports a safe local error without uploading', async (t) => {
  const { run, write, requests } = await fixture(t);
  const privateText = 'private-translation-draft';
  await write('locale.json', `not-json ${privateText}`);
  for (const flags of [[], ['--dry-run']]) {
    const result = await run(['push', 'locale.json', '--locale', 'en', ...flags]);
    assert.equal(result.code, 1);
    assert.equal(result.stdout, '');
    assert.ok(!result.stderr.includes(privateText), 'local parse error must not reveal translation text');
    assert.equal(result.stderr, 'error: translation file is not valid JSON; fix its syntax and try again\n');
  }
  assert.deepEqual(requests, []);
});
