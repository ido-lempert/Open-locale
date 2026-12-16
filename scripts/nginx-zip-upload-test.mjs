// Optional local integration check. Requires built API/web apps and nginx on PATH,
// or set NGINX_BIN to a compatible nginx executable. No Docker required.
import assert from 'node:assert/strict';
import { spawn, execFileSync } from 'node:child_process';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync, mkdirSync, symlinkSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import puppeteer from 'puppeteer-core';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import { checkCompose } from './lib/compose-smoke.mjs';
import databaseUrlFrom from '../apps/api/docker-database-url.cjs';
const webRoot = resolve('dist/apps/web/browser');
assert.ok(readFileSync(join(webRoot, 'index.html')).includes('<ol-root'), 'Build the web app first: npx nx build web');
const expectedMajor = process.env.PG_EXPECTED_MAJOR;
assert.ok(expectedMajor === undefined || /^[1-9][0-9]?$/.test(expectedMajor), 'PG_EXPECTED_MAJOR must be a positive major version number');
const serverBin = process.env.PG_SERVER_BIN;
if (serverBin) for (const command of ['initdb', 'pg_ctl', 'postgres', 'createdb']) {
  assert.ok(existsSync(join(serverBin, command)), `PG_SERVER_BIN must contain ${command}`);
}
process.exitCode = 1;
const d = mkdtempSync(join(tmpdir(), 'ol-nginx-runtime-'));
const nginx = process.env.NGINX_BIN || 'nginx';
const PG_PORT = 55891, apiPort = 3075, webPort = 4275;
const databaseDir = join(d, 'pg');
const password = `${randomBytes(24).toString('hex')}@:/#?%`;
const pg = serverBin ? localPostgres(serverBin) : new EmbeddedPostgres({
  // The fixture owns cleanup below; keep the temporary cluster across its restart.
  databaseDir, user: 'postgres', password, port: PG_PORT, persistent: true,
});
function localPostgres(server) {
  const exec = (bin, args, env = undefined) => execFileSync(join(server, bin), args, { env, encoding: 'utf8', timeout: 20_000 });
  return {
    initialise() {
      const passwordFile = join(d, 'db-password');
      writeFileSync(passwordFile, `${password}\n`, { mode: 0o600 });
      try {
        const share = process.env.PG_SHARE_DIR ? ['-L', process.env.PG_SHARE_DIR] : [];
        exec('initdb', ['-D', databaseDir, ...share, '--username=postgres', `--pwfile=${passwordFile}`,
          '--auth=scram-sha-256', '--encoding=UTF8', '--no-locale']);
      } finally { rmSync(passwordFile, { force: true }); }
    },
    start() {
      exec('pg_ctl', ['-D', databaseDir, '-l', join(d, 'postgres.log'),
        '-o', `-p ${PG_PORT} -k ${d} -h 127.0.0.1`, '-w', '-t', '10', 'start']);
    },
    createDatabase(name) {
      exec('createdb', ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', 'postgres', name],
        { PATH: process.env.PATH, PGPASSWORD: password });
    },
    stop() {
      if (existsSync(join(databaseDir, 'postmaster.pid'))) exec('pg_ctl', ['-D', databaseDir, '-m', 'fast', '-w', '-t', '10', 'stop']);
    },
  };
}
let api, proxy, browser;
const direct = `http://127.0.0.1:${apiPort}/api`;
const web = `http://127.0.0.1:${webPort}`;
const through = `${web}/api`;
const apiRoot = join(d, 'api-runtime');
mkdirSync(apiRoot);
for (const [name, source] of Object.entries({
  node_modules: 'node_modules', prisma: 'prisma', dist: 'dist/apps/api',
  'package.json': 'apps/api/package.json', 'docker-start.sh': 'apps/api/docker-start.sh',
  'docker-database-url.cjs': 'apps/api/docker-database-url.cjs',
})) symlinkSync(resolve(source), join(apiRoot, name));
const launchApi = env => spawn('sh', ['docker-start.sh'], { cwd: apiRoot, env, stdio: ['ignore', 'ignore', 'inherit'] });
async function stopChild(child) {
  if (!child || child.exitCode !== null || child.signalCode !== null) return;
  const stopped = once(child, 'exit');
  const timer = setTimeout(() => child.kill('SIGKILL'), 5000).unref();
  try {
    child.kill('SIGTERM');
    return await stopped;
  } finally { clearTimeout(timer); }
}
async function ready(url, child) {
  for (let i = 0; i < 80; i++) {
    if (child.exitCode !== null || child.signalCode !== null) throw new Error(`service exited before becoming ready: ${url}`);
    if (await fetch(url, { signal: AbortSignal.timeout(1000) }).then(r => r.ok).catch(() => false)) return;
    await new Promise(r => setTimeout(r, 100));
  }
  throw new Error(`not ready: ${url}`);
}
async function call(base,path,body,token) {
  const response = await fetch(base+path, { method: body ? 'POST' : 'GET', headers: {'Content-Type': 'application/json', ...(token ? {Authorization:`Bearer ${token}`} : {})}, body: body ? JSON.stringify(body) : undefined });
  assert.ok(response.ok, `${path}: HTTP ${response.status}`); return response.json();
}
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('ol_nginx');
  // Use production startup guards without inheriting provider or worker configuration.
  const env = {
    PATH: process.env.PATH,
    LD_LIBRARY_PATH: process.env.LD_LIBRARY_PATH,
    DATABASE_URL: databaseUrlFrom({ POSTGRES_USER: 'postgres', POSTGRES_PASSWORD: password, POSTGRES_DB: 'ol_nginx' }, '127.0.0.1', PG_PORT),
    JWT_SECRET: randomBytes(48).toString('hex'),
    TOTP_ENCRYPTION_KEY: randomBytes(32).toString('hex'),
    PORT: String(apiPort), NODE_ENV: 'production', HOST: '127.0.0.1',
  };
  // Read server identity through the exact connection supplied to the API.
  // A binary's --version does not prove which database answered the test.
  const fixtureDb = new PrismaClient({ datasources: { db: { url: env.DATABASE_URL } } });
  try {
    const [identity] = await fixtureDb.$queryRaw`
      SELECT current_database() AS database,
             current_setting('server_version_num')::int AS "versionNumber"`;
    assert.equal(identity?.database, 'ol_nginx', 'must use the disposable nginx fixture database');
    assert.ok(Number.isInteger(identity?.versionNumber) && identity.versionNumber >= 100000,
      'fixture PostgreSQL must report a supported server version number');
    const major = Math.trunc(identity.versionNumber / 10000);
    if (expectedMajor !== undefined) assert.equal(major, Number(expectedMajor), 'connected fixture PostgreSQL major does not match PG_EXPECTED_MAJOR');
    console.log(`PASS fixture PostgreSQL reports server major ${major} (server_version_num=${identity.versionNumber})`);
  } finally { await fixtureDb.$disconnect(); }
  api = launchApi(env);
  await ready(direct+'/health', api);
  console.log('PASS the image startup script ran real migrations before serving the disposable API');
  const credentials = {email:'nginx-fixture@example.test',password:'fixture-pass1234'};
  const {accessToken} = await call(direct, '/auth/signup', {...credentials,displayName:'Fixture'});
  const {id} = await call(direct, '/projects', {name:'Nginx fixture',slug:'nginx-fixture',baseLocale:'en',locales:['en','he']}, accessToken);
  const src = readFileSync('apps/web/nginx.conf','utf8').replace('listen 80;',`listen 127.0.0.1:${webPort};`).replaceAll('http://api:3000',`http://127.0.0.1:${apiPort}`).replace('root /usr/share/nginx/html;', `root ${JSON.stringify(webRoot)};`);
  const conf = join(d,'nginx.conf');
  mkdirSync(join(d,'body'));
  writeFileSync(conf, `pid ${d}/nginx.pid; error_log stderr; events {} http { types { text/html html; text/css css; application/javascript js; } access_log off; client_body_temp_path ${d}/body; proxy_temp_path ${d}/proxy; fastcgi_temp_path ${d}/fastcgi; uwsgi_temp_path ${d}/uwsgi; scgi_temp_path ${d}/scgi; ${src} }`);
  execFileSync(nginx,['-t','-p',d,'-c',conf],{stdio:'inherit'});
  proxy = spawn(nginx,['-p',d,'-c',conf,'-g','daemon off;'],{stdio:['ignore','ignore','inherit']});
  await ready(through+'/health', proxy);
  assert.equal(await checkCompose({ api: `http://127.0.0.1:${apiPort}`, web }), 0,
    'nginx must serve the built app, deep links and editor assets as well as proxying API health');
  for (const path of ['/', '/index.html', '/login']) {
    const response = await fetch(web + path);
    assert.equal(response.status, 200);
    assert.equal(response.headers.get('cache-control'), 'no-cache', `app shell at ${path} must require revalidation`);
    await response.arrayBuffer();
  }
  console.log('PASS nginx requires revalidation for app shell and login deep link');
  for (const asset of ['main-missing-fixture.js', 'styles-missing-fixture.css', 'main-missing-fixture.js.map']) {
    const response = await fetch(`${web}/${asset}`);
    assert.equal(response.status, 404, `missing build asset ${asset} must not return the app shell`);
    await response.arrayBuffer();
  }
  console.log('PASS nginx returns 404 for missing build assets without changing deep links');
  const index = readFileSync(join(webRoot, 'index.html'), 'utf8');
  const assetsWithHash = [...index.matchAll(/(?:src|href)="((?:main|styles)-[a-zA-Z0-9_-]{8}\.(?:js|css))"/g)].map(match => match[1]);
  assert.ok(assetsWithHash.some(name => name.endsWith('.js')) && assetsWithHash.some(name => name.endsWith('.css')));
  for (const name of new Set(assetsWithHash)) {
    const asset = await fetch(`${web}/${name}`);
    assert.equal(asset.status, 200);
    assert.equal(asset.headers.get('cache-control'), 'public, max-age=31536000, immutable', `cache policy for ${name}`);
    await asset.arrayBuffer();
  }
  const main = assetsWithHash.find(name => name.startsWith('main-'));
  assert.ok(main, 'the built shell must link the main entry script');
  const compressed = await fetch(`${web}/${main}`, { headers: { 'Accept-Encoding': 'gzip' } });
  assert.equal(compressed.headers.get('content-encoding'), 'gzip', 'main script should use gzip when accepted');
  assert.match(compressed.headers.get('vary') ?? '', /(?:^|,\s*)Accept-Encoding(?:,|$)/i);
  assert.deepEqual(Buffer.from(await compressed.arrayBuffer()), readFileSync(join(webRoot,main)));
  const plain = await fetch(`${web}/${main}`, { headers: { 'Accept-Encoding': 'identity' } });
  assert.equal(plain.headers.get('content-encoding'), null);
  assert.deepEqual(Buffer.from(await plain.arrayBuffer()), readFileSync(join(webRoot,main)));
  console.log('PASS nginx negotiates Angular asset compression without changing the script');
  const missing = await fetch(`${web}/main-ZZZZ9999.js`);
  assert.equal(missing.status, 404);
  assert.ok(!missing.headers.get('cache-control')?.includes('immutable'), 'missing asset must not get the immutable policy');
  await missing.arrayBuffer();
  const embed = await fetch(`${web}/embed/host.js`);
  assert.equal(embed.headers.get('cache-control'), 'no-cache', 'embed script keeps the API cache policy');
  assert.equal(embed.headers.get('content-encoding'), null, 'the build asset compression rule must not affect embed routes');
  await embed.arrayBuffer();
  console.log('PASS nginx caches only successful fingerprinted build assets as immutable');
  const zipSource = execFileSync('node_modules/.bin/esbuild',['apps/api/src/app/translations/zip.ts','--bundle','--platform=node','--format=esm']);
  const {buildZip} = await import('data:text/javascript;base64,'+zipSource.toString('base64'));
  const bundle = buildZip([{name:'en.json',data:Buffer.from('{"verified":"through nginx"}'+ ' '.repeat(1150000))}]);
  assert.ok(bundle.length > 1024*1024);
  const path=`/projects/${id}/import-bundle/json`;
  const auth={Authorization:`Bearer ${accessToken}`};
  const response=await fetch(through+path,{method:'POST',headers:{...auth,'Content-Type':'application/zip'},body:bundle});
  assert.equal(response.status,201);
  assert.equal((await response.json()).imported[0].translationsUpserted,1);
  assert.equal((await call(direct,`/projects/${id}/export/en?flat=true`,null,accessToken)).verified,'through nginx');
  console.log('PASS real nginx accepts a >1 MiB ZIP on the import route and the database contains the translation');
  const other=await fetch(through+`/projects/${id}/import/en`,{method:'POST',headers:{...auth,'Content-Type':'application/json'},body:'{}'+' '.repeat(1150000)});
  assert.equal(other.status,413);
  console.log('PASS nginx retains the lower limit on regular imports');
  browser = await puppeteer.launch({ executablePath: process.env.PUPPETEER_EXECUTABLE_PATH || '/usr/bin/google-chrome',
    args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage();
  const assets = [];
  page.on('response', res => {
    const url = new URL(res.url());
    if (url.origin === web) assets.push({ path: url.pathname, status: res.status(), type: res.headers()['content-type'], cache: res.headers()['cache-control'] });
  });
  await page.setViewport({ width: 1280, height: 900 });
  await page.goto(`${web}/login`, { waitUntil: 'networkidle0' });
  assert.ok(assets.some(a => /^\/styles-[\w-]+\.css$/.test(a.path) && a.status === 200 && a.type?.startsWith('text/css')),
    'nginx must serve the built Angular stylesheet as CSS');
  await page.type('[name=email]', credentials.email);
  await page.type('[name=password]', credentials.password);
  await page.click('button[type=submit]');
  await page.waitForSelector(`a[href="/projects/${id}"]`);
  assert.equal(new URL(page.url()).pathname, '/projects');
  console.log('PASS production login through nginx reaches the projects page');
  assets.length = 0;
  await page.goto(`${web}/projects/${id}/settings`, { waitUntil: 'networkidle0' });
  await page.waitForSelector('[name=automationActivityLink]');
  assert.ok(assets.some(a => /^\/chunk-[\w-]+\.js$/.test(a.path) && a.status === 200 && a.type?.includes('javascript') && a.cache?.includes('immutable')),
    'nginx must serve at least one built JavaScript chunk');
  if (process.env.NGINX_TEST_SCREENSHOT) await page.screenshot({ path: process.env.NGINX_TEST_SCREENSHOT });
  console.log('PASS signed-in settings deep link renders with a lazy chunk through nginx');
  // Keep nginx and its database running while the API process is replaced.
  const [code, signal] = await stopChild(api) ?? [];
  assert.ok(code === 0 || signal === 'SIGTERM', 'API must stop without forced termination');
  const down = await fetch(through+'/health', { signal: AbortSignal.timeout(5000) });
  assert.equal(down.status, 502, 'proxy must not report healthy while the API is stopped');
  await down.arrayBuffer();
  const processDown = await fetch(through+'/live', { signal: AbortSignal.timeout(5000) });
  assert.equal(processDown.status, 502, 'liveness cannot succeed with the API process down');
  await processDown.arrayBuffer();
  api = launchApi(env);
  await ready(through+'/health', api);
  const persisted = await call(through, `/projects/${id}/export/en?flat=true`, null, accessToken);
  assert.equal(persisted.verified, 'through nginx', 'the stored translation must survive the API restart');
  console.log('PASS nginx recovers after API restart and the original session can read the persisted translation');
  // Separately restart PostgreSQL while nginx and the API stay alive, using
  // the same isolated data directory (no initdb or fixture recreation).
  await pg.stop();
  for (const [label, base] of [['direct', direct], ['through nginx', through]]) {
    const unhealthy = await fetch(base+'/health', { signal: AbortSignal.timeout(7000) });
    assert.equal(unhealthy.status, 503, `API health must report HTTP 503 for the stopped PostgreSQL fixture (${label})`);
    assert.deepEqual(await unhealthy.json(), { status: 'unavailable', db: 'down' });
    assert.equal(unhealthy.headers.get('cache-control'), 'no-store');
    const live = await fetch(base+'/live', { signal: AbortSignal.timeout(5000) });
    assert.equal(live.status, 200, `liveness must stay up when only the database is stopped (${label})`);
    assert.deepEqual(await live.json(), { status: 'ok' });
    assert.equal(live.headers.get('cache-control'), 'no-store');
  }
  console.log('PASS readiness reports PostgreSQL downtime while liveness stays healthy, directly and through nginx');
  await pg.start();
  // Recycle the API's connection pool after the database is back. The live
  // process is not assumed to recover on its own after a database outage.
  const [recoveryCode, recoverySignal] = await stopChild(api) ?? [];
  assert.ok(recoveryCode === 0 || recoverySignal === 'SIGTERM', 'API must stop cleanly during database recovery');
  api = launchApi(env);
  await ready(through+'/health', api);
  const healthy = await fetch(through+'/health', { signal: AbortSignal.timeout(5000) });
  assert.deepEqual(await healthy.json(), { status: 'ok', db: 'up' });
  assert.equal(healthy.headers.get('cache-control'), 'no-store');
  const restored = await call(through, `/projects/${id}/export/en?flat=true`, null, accessToken);
  assert.equal(restored.verified, 'through nginx', 'the stored translation must survive the PostgreSQL restart');
  console.log('PASS after PostgreSQL and API restart, nginx serves the stored translation');
} finally {
  await browser?.close();
  for (const c of [proxy, api]) await stopChild(c);
  // Stop the isolated database before deleting its files.
  await pg.stop();
  rmSync(d,{recursive:true,force:true});
}
process.exitCode = 0;
