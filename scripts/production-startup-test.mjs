// Check the built API's production configuration guards without starting a database.
// Run: node scripts/production-startup-test.mjs (requires: nx build api)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const api = fileURLToPath(new URL('../dist/apps/api/main.js', import.meta.url));
assert.ok(existsSync(api), 'Build the API first: npx nx build api');
const { DEV_FALLBACK_JWT_SECRET } = await import('../apps/api/src/app/auth/dev-secret.ts');
const env = {
  PATH: process.env.PATH,
  NODE_ENV: 'production',
  // Invalid, standalone configuration: if the JWT guard regresses, the
  // independent TOTP guard still stops the process before opening a listener.
  TOTP_ENCRYPTION_KEY: '',
};
const exampleEnv = readFileSync(new URL('../.env.example', import.meta.url), 'utf8');
function exampleValue(name) {
  const value = new RegExp(`^${name}=(.*)$`, 'm').exec(exampleEnv)?.[1];
  assert.ok(value, `${name} must have an example value to check`);
  return value;
}
const jwtError = 'JWT_SECRET must be set to a non-default value in production';
const totpError = 'A strong explicit TOTP_ENCRYPTION_KEY';
for (const [label, extra, expected] of [
  ['unset JWT secret', {}, jwtError],
  ['whitespace-only JWT secret', { JWT_SECRET: '   ' }, jwtError],
  ['built-in development JWT secret', { JWT_SECRET: DEV_FALLBACK_JWT_SECRET }, jwtError],
  ['missing TOTP key with an explicit JWT secret', { JWT_SECRET: randomBytes(48).toString('hex') }, totpError],
  ['example JWT placeholder', { JWT_SECRET: exampleValue('JWT_SECRET') }, jwtError],
  ['example TOTP placeholder', { JWT_SECRET: randomBytes(48).toString('hex'), TOTP_ENCRYPTION_KEY: exampleValue('TOTP_ENCRYPTION_KEY') }, 'TOTP_ENCRYPTION_KEY must not be the example placeholder in production'],
]) {
  const child = spawnSync(process.execPath, [api], {
    env: { ...env, ...extra }, encoding: 'utf8', timeout: 5000,
  });
  assert.equal(child.error?.code, undefined, `${label}: child must run without timing out`);
  assert.equal(child.status, 1, `${label}: boot must fail`);
  assert.ok(child.stderr.includes(expected), `${label}: expected the configuration guard to reject boot`);
  console.log(`PASS production boot rejects ${label}`);
}
