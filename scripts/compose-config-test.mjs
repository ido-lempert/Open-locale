// Verify the rendered Compose model with disposable values. No Docker daemon needed.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const fixture = {
  POSTGRES_USER: 'composefixture', POSTGRES_PASSWORD: 'localfixture', POSTGRES_DB: 'composition',
  JWT_SECRET: 'fixture-jwt-not-for-use', TOTP_ENCRYPTION_KEY: 'fixture-totp-not-for-use',
};
const dir = mkdtempSync(join(tmpdir(), 'ol-compose-config-'));
const envFile = join(dir, 'empty.env');
const compose = process.env.COMPOSE_BIN;
try {
  writeFileSync(envFile, '');
  function render(values) {
    const result = spawnSync(compose || 'docker', [
      ...(compose ? [] : ['compose']), '--project-name', 'openlocale-config-check',
      '--env-file', envFile, '-f', 'docker-compose.yml', 'config', '--format', 'json',
    ], { env: { PATH: process.env.PATH, HOME: process.env.HOME, ...values }, encoding: 'utf8', timeout: 10_000 });
    if (result.error) throw new Error(`Compose config could not run: ${result.error.code ?? 'unknown error'}`);
    return result;
  }
  for (const required of Object.keys(fixture)) {
    const values = { ...fixture };
    delete values[required];
    const result = render(values);
    assert.notEqual(result.status, 0, `${required} must be required`);
    assert.ok(result.stderr.includes(required), `Compose must name the missing ${required}`);
    console.log(`PASS Compose requires ${required}`);
  }
  const result = render(fixture);
  assert.equal(result.status, 0, 'Compose must render using fixture values');
  const { services, volumes } = JSON.parse(result.stdout);
  assert.deepEqual(Object.keys(services).sort(), ['api', 'db', 'web']);
  assert.equal(services.api.depends_on.db.condition, 'service_healthy');
  assert.equal(services.web.depends_on.api.condition, 'service_healthy');
  assert.equal(services.db.ports[0].host_ip, '127.0.0.1', 'PostgreSQL must remain loopback-only');
  assert.equal(services.db.volumes[0].source, 'db-data');
  assert.ok(Object.hasOwn(volumes, 'db-data'));
  assert.equal(services.api.environment.NODE_ENV, 'production');
  assert.equal(services.api.environment.DATABASE_URL, 'postgresql://composefixture:localfixture@db:5432/composition');
  const dbProbe = services.db.healthcheck.test[1].replace(/\$\$/g, '$');
  assert.equal(dbProbe, 'pg_isready -h 127.0.0.1 -U "${POSTGRES_USER}" -d "${POSTGRES_DB}"');
  console.log('PASS rendered Compose model preserves port, health, volume and runtime wiring');
} finally {
  rmSync(dir, { recursive: true, force: true });
}
