// Local command-order and fail-closed checks; no Docker, package download or database.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fixture = mkdtempSync(join(tmpdir(), 'ol-api-startup-fixture-'));
try {
  for (const file of ['docker-database-url.cjs', 'docker-start.sh']) copyFileSync(`apps/api/${file}`, join(fixture, file));
  mkdirSync(join(fixture, 'node_modules/.bin'), { recursive: true });
  mkdirSync(join(fixture, 'dist'));
  // A seeded command is only for the negative/environment cases; the nginx
  // rehearsal runs this same startup file with the actual Prisma executable.
  writeFileSync(join(fixture, 'node_modules/.bin/prisma'), `#!/usr/bin/env node
const assert = require('node:assert/strict');
assert.deepEqual(process.argv.slice(2), ['migrate', 'deploy']);
assert.equal(new URL(process.env.DATABASE_URL).hostname, 'db');
console.log('migration');
process.exit(process.env.FIXTURE_MIGRATION_FAIL ? 23 : 0);
`, {mode: 0o700});
  writeFileSync(join(fixture, 'dist/main.js'), `console.log('api ' + process.pid);`);
  const valid = { POSTGRES_USER: 'fixture', POSTGRES_PASSWORD: 'fixture@/', POSTGRES_DB: 'fixture_db' };
  const run = extra => spawnSync('sh', ['docker-start.sh'], {
    cwd: fixture, env: { PATH: process.env.PATH, ...extra }, encoding:'utf8', timeout: 5000,
  });
  const absent = run({POSTGRES_PASSWORD: 'fixture@/'});
  assert.equal(absent.status, 1);
  assert.equal(absent.stdout, '');
  assert.match(absent.stderr, /Missing POSTGRES_USER/);
  console.log('PASS invalid input stops before migration and API');
  const failed = run({...valid, FIXTURE_MIGRATION_FAIL: '1'});
  assert.equal(failed.status, 23);
  assert.equal(failed.stdout, 'migration\n');
  console.log('PASS a failed migration exits before API');
  const healthy = run(valid);
  assert.equal(healthy.status, 0);
  assert.equal(healthy.stdout, `migration\napi ${healthy.pid}\n`);
  console.log('PASS migration runs first and Node replaces the startup shell');
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
