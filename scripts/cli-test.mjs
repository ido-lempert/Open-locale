// CLI end-to-end: real PostgreSQL + real built API + the real CLI as a child process.
// Run: node scripts/cli-test.mjs   (requires dist/apps/api built)
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import { mkdtempSync, rmSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PG_PORT = 55451, API_PORT = 3018;
const API = `http://127.0.0.1:${API_PORT}/api`;
const root = process.cwd();
const CLI = join(root, 'apps', 'cli', 'src', 'main.mjs');
let failures = 0;
// Fail-closed exit: a silent exit before the success path (for example a
// startup await that never settles with an empty event loop) leaves this at 1.
process.exitCode = 1;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : (failures++, 'FAIL')} ${n} ${x}`); };
async function call(path, { jwt, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (jwt) headers.Authorization = `Bearer ${jwt}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}
const cli = (args, cwd) => {
  // stdout and stderr are always merged: skip/failure detail goes to stderr
  // even on a zero exit, and assertions read the full picture.
  // The fixture's local config must win over any real CLI settings in the shell.
  const env = { ...process.env };
  for (const key of ['OPENLOCALE_URL', 'OPENLOCALE_PROJECT', 'OPENLOCALE_TOKEN']) delete env[key];
  const r = spawnSync(process.execPath, [CLI, ...args], { cwd, env, encoding: 'utf8' });
  return { status: r.status ?? 1, out: `${r.stdout ?? ''}${r.stderr ?? ''}` };
};

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-cli-'));
const workDir = mkdtempSync(join(tmpdir(), 'ol-cli-work-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
let api;
let prisma;
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_cli');
  const url = `postgresql://postgres:postgres@localhost:${PG_PORT}/openlocale_cli`;
  prisma = new PrismaClient({ datasources: { db: { url } } });
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'cli-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`${API}/projects`).then((r) => r.status === 401).catch(() => false);
  }
  if (!up) throw new Error('API did not start');

  const email = `cli${Date.now()}@t.dev`;
  const jwt = (await call('/auth/signup', { method: 'POST', body: { email, password: 'pass1234', displayName: 'Cli' } })).json.accessToken;
  const proj = await call('/projects', { jwt, method: 'POST', body: { name: 'Cli Proj', slug: `cli-${Date.now()}`, baseLocale: 'en', locales: ['en', 'he'] } });
  const tok = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'cli', scopes: ['read', 'write'] } });
  writeFileSync(join(workDir, 'open-locale.json'), JSON.stringify({ url: `http://127.0.0.1:${API_PORT}`, token: tok.json.token, project: proj.json.id }));

  // push
  writeFileSync(join(workDir, 'he.json'), '\uFEFF' + JSON.stringify({ 'app.title': 'כותרת', 'app.sub': 'תת' }));
  const push = cli(['push', 'he.json', '--locale', 'he'], workDir);
  check('cli push imports a JSON file with a UTF-8 BOM', push.status === 0 && /upserted/.test(push.out) && push.out.includes('2 upserted'), push.out.trim());
  const viaApi = await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt });
  check('pushed values visible via API export', viaApi.json?.['app.title'] === 'כותרת');

  writeFileSync(join(workDir, 'he-duplicates.json'), String.raw`{"app":{"title":"wrong","titl\u0065":"also wrong"},"newKey":"no"}`);
  const duplicates = cli(['push', 'he-duplicates.json', '--locale', 'he'], workDir);
  const afterDuplicates = await call(`/projects/${proj.json.id}/export/he?flat=true`, {jwt});
  check('CLI rejects ambiguous JSON without changing the saved locale', duplicates.status === 1 &&
    /duplicate object names/.test(duplicates.out) && afterDuplicates.json?.['app.title'] === 'כותרת' &&
    afterDuplicates.json?.newKey === undefined);

  // Source-only XLIFF units must not erase a saved translation or look like failures.
  const xlfDoc = body => `<xliff version="1.2"><file><body>${body}</body></file></xliff>`;
  const sourceOnly = id => `<trans-unit id="${id}"><source>Only source</source></trans-unit>`;
  const targeted = '<trans-unit id="xliff.cli"><source>Source</source><target>Saved by CLI</target></trans-unit>';
  const xlf = xlfDoc(sourceOnly('app.title') + targeted);
  writeFileSync(join(workDir, 'he.xlf'), xlf);
  const xliffPreview = cli(['push', 'he.xlf', '--locale', 'he', '--dry-run'], workDir);
  const beforeXliff = await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt });
  check('real XLIFF CLI preview reports skipped units and writes nothing', xliffPreview.status === 0 &&
    xliffPreview.out.includes('1 unit without a target would be skipped') && beforeXliff.json?.['xliff.cli'] === undefined);
  const xliffPush = cli(['push', 'he.xlf', '--locale', 'he'], workDir);
  const afterXliff = await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt });
  check('real XLIFF CLI import reports skips and preserves saved source-only text', xliffPush.status === 0 &&
    xliffPush.out.includes('1 unit without a target was skipped') && afterXliff.json?.['app.title'] === 'כותרת' && afterXliff.json?.['xliff.cli'] === 'Saved by CLI');
  const handoffBranch = 'cli-xliff-handoff';
  await call(`/projects/${proj.json.id}/branches`, {jwt,method:'POST',body:{name:handoffBranch}});
  await call(`/projects/${proj.json.id}/import/en?branch=${handoffBranch}`,{jwt,method:'POST',body:{entries:{'cli.source.only':'Base & ready'}}});
  const handoffArgs = ['pull','--locale','he','--format','xliff','--branch',handoffBranch];
  const fileHandoff = cli([...handoffArgs,'--include-untranslated','-o','handoff.xlf'],workDir);
  const ordinaryXliff = cli(handoffArgs,workDir);
  const handoffFile = existsSync(join(workDir,'handoff.xlf')) ? readFileSync(join(workDir,'handoff.xlf'),'utf8') : '';
  const handoffUnit = handoffFile.split('<trans-unit id="cli.source.only">')[1]?.split('</trans-unit>')[0];
  check('real CLI XLIFF handoff includes only saved base text for the source-only branch key',
    fileHandoff.status===0 && fileHandoff.out.includes('XLIFF for translation') && ordinaryXliff.status===0 &&
    handoffUnit?.includes('<source>Base &amp; ready</source>') && !handoffUnit?.includes('<target') && !ordinaryXliff.out.includes('cli.source.only'));
  const zipSource = execFileSync('node_modules/.bin/esbuild', ['apps/api/src/app/translations/zip.ts', '--bundle', '--platform=node', '--format=esm'], { encoding: 'utf8' });
  const { buildZip } = await import('data:text/javascript;base64,' + Buffer.from(zipSource).toString('base64'));
  writeFileSync(join(workDir, 'xliff.zip'), buildZip([
    { name: 'en.xlf', data: Buffer.from(xlfDoc(sourceOnly('app.title') + targeted)) },
    { name: 'he.xlf', data: Buffer.from(xlfDoc(sourceOnly('app.title') + sourceOnly('xliff.cli'))) },
  ]));
  const xliffZip = cli(['push', 'xliff.zip', '--format', 'xliff', '--fail-on-skipped'], workDir);
  const afterXliffBundle = await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt });
  const afterXliffBundleEn = await call(`/projects/${proj.json.id}/export/en?flat=true`, { jwt });
  check('real XLIFF CLI ZIP shows per-locale counts without tripping fail-on-skipped', xliffZip.status === 0 &&
    /^en: .*1 unit without a target was skipped$/m.test(xliffZip.out) && /^he: .*2 units without a target were skipped$/m.test(xliffZip.out) &&
    afterXliffBundle.json?.['app.title'] === 'כותרת' && afterXliffBundleEn.json?.['xliff.cli'] === 'Saved by CLI');

  // keys
  const keys = cli(['keys'], workDir);
  check('cli keys lists pushed keys', keys.status === 0 && keys.out.includes('app.title') && keys.out.includes('app.sub'));

  // pull json to file
  const pull = cli(['pull', '--locale', 'he', '-o', 'out.json'], workDir);
  const pulled = existsSync(join(workDir, 'out.json')) ? JSON.parse(readFileSync(join(workDir, 'out.json'), 'utf8')) : null; // nested export
  check('cli pull writes the export file', pull.status === 0 && pulled?.app?.sub === 'תת', pull.out.trim());

  // pull android to stdout
  const pullA = cli(['pull', '--locale', 'he', '--format', 'android'], workDir);
  check('cli pull android prints strings.xml', pullA.status === 0 && pullA.out.includes('<string'), pullA.out.trim().slice(0, 120));

  // additional formats
  writeFileSync(join(workDir, 'he.po'), 'msgid "app.title"\nmsgstr "כותרת פו"\n');
  const pushPo = cli(['push', 'he.po', '--locale', 'he'], workDir);
  check('cli push imports a PO file', pushPo.status === 0 && pushPo.out.includes('1 upserted'), pushPo.out.trim());
  const pullYaml = cli(['pull', '--locale', 'he', '--format', 'yaml'], workDir);
  check('cli pull yaml prints the locale root', pullYaml.status === 0 && pullYaml.out.includes('he:'), pullYaml.out.trim().slice(0, 80));
  const pullArb = cli(['pull', '--locale', 'he', '--format', 'arb'], workDir);
  check('cli pull arb carries the locale marker', pullArb.status === 0 && pullArb.out.includes('"@@locale": "he"'), pullArb.out.trim().slice(0, 80));
  writeFileSync(join(workDir, 'he.resx'), '<root><data name="app.title" xml:space="preserve"><value>רסקס</value></data></root>');
  const pushResx = cli(['push', 'he.resx', '--locale', 'he'], workDir);
  check('cli push imports a RESX file', pushResx.status === 0 && pushResx.out.includes('1 upserted'), pushResx.out.trim().slice(0, 120));
  const pullResx = cli(['pull', '--locale', 'he', '--format', 'resx'], workDir);
  check('cli pull resx prints the root and resheaders', pullResx.status === 0 && pullResx.out.includes('<root>') && pullResx.out.includes('resmimetype') && pullResx.out.includes('רסקס'), pullResx.out.trim().slice(0, 120));
  writeFileSync(join(workDir, 'he.pot'), 'msgid "pot.cli"\nmsgstr ""\n');
  const pushPot = cli(['push', 'he.pot', '--locale', 'he'], workDir);
  check('cli push .pot imports template entries', pushPot.status === 0 && /1 key\(s\) created/.test(pushPot.out), pushPot.out.trim().slice(0, 120));
  const pullPot = cli(['pull', '--locale', 'he', '--format', 'pot'], workDir);
  check('cli pull pot prints msgids with empty msgstr', pullPot.status === 0 && pullPot.out.includes('msgid "pot.cli"\nmsgstr ""') && pullPot.out.includes('translation template (POT)'), pullPot.out.trim().slice(0, 120));
  const asciiPropsSeed = await call(`/projects/${proj.json.id}/import/he`, { jwt, method: 'POST', body: { entries: {'cli.ascii':'שלום 🌍'} } });
  const cliAsciiProps = cli(['pull','--locale','he','--format','properties','--ascii'],workDir);
  const cliUtfProps = cli(['pull','--locale','he','--format','properties'],workDir);
  check('CLI properties opt-in emits ASCII escapes while default stays UTF-8', asciiPropsSeed.status===201 &&
    cliAsciiProps.status===0 && /^[\x20-\x7e\n]+$/.test(cliAsciiProps.out) &&
    cliAsciiProps.out.includes('cli.ascii=\\u05e9\\u05dc\\u05d5\\u05dd \\ud83c\\udf0d') &&
    cliUtfProps.status===0 && cliUtfProps.out.includes('cli.ascii=שלום 🌍'));
  const asciiBundle = cli(['pull','--all','--format','properties','--ascii','-o','ascii-properties.zip'],workDir);
  const asciiBundlePath = join(workDir,'ascii-properties.zip');
  const asciiBundleBytes = existsSync(asciiBundlePath) ? readFileSync(asciiBundlePath) : null;
  const asciiBundleResp = await fetch(`${API}/projects/${proj.json.id}/export-bundle/properties?encoding=ascii`,
    {headers:{'X-Api-Key':tok.json.token}});
  const asciiBundleExpected = Buffer.from(await asciiBundleResp.arrayBuffer());
  const asciiBundleRound = cli(['push','ascii-properties.zip','--format','properties'],workDir);
  const asciiKeyAfter = await call(`/projects/${proj.json.id}/export/he?flat=true`,{jwt});
  check('CLI ASCII properties ZIP matches the API bytes and reimports the exact Unicode value unchanged',
    asciiBundle.status===0 && asciiBundleResp.status===200 && asciiBundleBytes?.equals(asciiBundleExpected) &&
    asciiBundleRound.status===0 && asciiBundleRound.out.includes('he: 0 upserted') && asciiKeyAfter.json?.['cli.ascii']==='שלום 🌍');
  const rawCsvSeed = await call(`/projects/${proj.json.id}/import/he`,{jwt,method:'POST',body:{entries:{'cli.csv.raw':'+Sample label'}}});
  const standardCsv = cli(['pull','--locale','he','--format','csv'],workDir);
  const rawCsv = cli(['pull','--locale','he','--format','csv','--raw-csv','-o','raw.csv'],workDir);
  const rawPath = join(workDir,'raw.csv');
  const rawCsvBundle = cli(['pull','--all','--format','csv','--raw-csv','-o','raw-csv.zip'],workDir);
  const rawCsvArchive = join(workDir,'raw-csv.zip');
  const rawCsvBundleRes = await fetch(`${API}/projects/${proj.json.id}/export-bundle/csv?mode=raw`,{headers:{'X-Api-Key':tok.json.token}});
  const rawCsvBundleBytes = Buffer.from(await rawCsvBundleRes.arrayBuffer());
  check('CLI raw CSV preserves a leading plus while ordinary pulls keep spreadsheet-safe output',rawCsvSeed.status===201 &&
    standardCsv.status===0 && standardCsv.out.includes("cli.csv.raw,'+Sample label") && rawCsv.status===0 &&
    readFileSync(rawPath,'utf8').includes('cli.csv.raw,+Sample label'));
  check('CLI raw CSV bundle matches API bytes and retains raw values',rawCsvBundle.status===0 && rawCsvBundleRes.status===200 &&
    rawCsvBundleRes.headers.get('X-OpenLocale-CSV-Mode')==='raw' && readFileSync(rawCsvArchive).equals(rawCsvBundleBytes) &&
    rawCsvBundleBytes.includes(Buffer.from('cli.csv.raw,+Sample label')));
  const badFmt = cli(['pull', '--locale', 'he', '--format', 'toml'], workDir);
  check('cli pull rejects an unknown format', badFmt.status === 1 && badFmt.out.includes('unknown format'), badFmt.out.trim());

  // bundle round-trip through the CLI
  const seedBundle = await call(`/projects/${proj.json.id}/import/en`, { jwt, method: 'POST', body: { entries: { 'app.title': 'Bundle source' } } });
  if (seedBundle.status !== 201) throw new Error(`could not seed bundle source: ${seedBundle.status}`);
  const pullAll = cli(['pull', '--all', '--format', 'json', '-o', 'bundle.zip'], workDir);
  const bundleBuf = existsSync(join(workDir, 'bundle.zip')) ? readFileSync(join(workDir, 'bundle.zip')) : Buffer.alloc(0);
  const entryCount = bundleBuf.length > 22 && bundleBuf.readUInt32LE(bundleBuf.length - 22) === 0x06054b50 ? bundleBuf.readUInt16LE(bundleBuf.length - 12) : 0;
  check('cli pull --all writes a store-only zip with one entry per locale', pullAll.status === 0 && entryCount === 2, pullAll.out.trim());
  const bundleServed = await fetch(`${API}/projects/${proj.json.id}/export-bundle/json`,{headers:{'X-Api-Key':tok.json.token}});
  const servedBundleBytes = Buffer.from(await bundleServed.arrayBuffer());
  check('CLI validates and saves the exact multi-entry ZIP response bytes',
    pullAll.status===0 && bundleServed.status===200 && bundleBuf.equals(servedBundleBytes));
  const pushZip = cli(['push', 'bundle.zip'], workDir);
  check('cli push bundle imports every locale with a per-locale summary', pushZip.status === 0 && pushZip.out.includes('en:') && pushZip.out.includes('he:') && pushZip.out.includes('store-only'), pushZip.out.trim().slice(0, 200));
  const tamperedZip = Buffer.from(bundleBuf);
  tamperedZip[30 + 'en.json'.length] ^= 0xff;
  writeFileSync(join(workDir, 'bad.zip'), tamperedZip);
  const pushBad = cli(['push', 'bad.zip'], workDir);
  check('cli push of a CRC-tampered bundle fails nonzero with the reason', pushBad.status === 1 && pushBad.out.includes('CRC mismatch'), pushBad.out.trim().slice(0, 160));
  const mixZip = Buffer.from(bundleBuf);
  const cdBase = mixZip.length - 22 - 2 * (46 + 'en.json'.length);
  const heRec = cdBase + 46 + 'en.json'.length;
  mixZip.fill(0x66, heRec + 46, heRec + 47); // 'h' -> 'f'
  mixZip.fill(0x72, heRec + 47, heRec + 48); // 'e' -> 'r'
  const heLocal = mixZip.readUInt32LE(heRec + 42);
  mixZip.fill(0x66, heLocal + 30, heLocal + 31);
  mixZip.fill(0x72, heLocal + 31, heLocal + 32);
  writeFileSync(join(workDir, 'mix.zip'), mixZip);
  const pushMix = cli(['push', 'mix.zip'], workDir);
  check('cli push bundle reports an unmatched entry as skipped, exit 0', pushMix.status === 0 && pushMix.out.includes('skipped entry fr.json') && pushMix.out.includes('exit stays 0') && pushMix.out.includes('en:'), pushMix.out.trim().slice(0, 200));

  // Use the same archive against a fresh project so exit 1 cannot hide a rollback.
  const strictTarget = await call('/projects', { jwt, method: 'POST', body: {
    name: 'CLI Strict Bundle Target', slug: `cli-strict-target-${Date.now()}`, baseLocale: 'en', locales: ['en', 'he'],
  } });
  if (strictTarget.status !== 201 || !strictTarget.json?.id) throw new Error(`could not create strict bundle target: ${strictTarget.status}`);
  const strictDir = mkdtempSync(join(workDir, 'strict-'));
  writeFileSync(join(strictDir, 'open-locale.json'), JSON.stringify({ url: `http://127.0.0.1:${API_PORT}`, token: tok.json.token, project: strictTarget.json.id }));
  const pushMixStrict = cli(['push', join(workDir, 'mix.zip'), '--fail-on-skipped'], strictDir);
  check('cli bundle --fail-on-skipped returns 1 after reporting a skip and an accepted locale',
    pushMixStrict.status === 1 && pushMixStrict.out.includes('skipped entry fr.json') &&
    pushMixStrict.out.includes('en:') && pushMixStrict.out.includes('successful imports were not rolled back'));
  const strictExport = await call(`/projects/${strictTarget.json.id}/export/en?flat=true`, { jwt });
  check('cli strict bundle exit 1 does not roll back the matching locale', strictExport.status === 200 && strictExport.json?.['app.title'] === 'Bundle source');

  // Partial key failure through the CLI: a task-locked key fails inside an
  // HTTP-200 locale import, and the CLI must still exit 1. Lock skips apply to
  // MEMBERs (ADMIN/OWNER override), so this leg runs as a member token.
  const memEmail = `clim${Date.now()}@t.dev`;
  const memSignup = (await call('/auth/signup', { method: 'POST', body: { email: memEmail, password: 'pass1234', displayName: 'Cli Member' } })).json;
  const memJwt = memSignup.accessToken;
  const memUserId = memSignup.user.id;
  await call(`/projects/${proj.json.id}/members`, { jwt, method: 'POST', body: { email: memEmail, role: 'MEMBER', allowedLocales: ['en', 'he'] } });
  const memTok = (await call('/auth/tokens', { jwt: memJwt, method: 'POST', body: { name: 'cli-member', scopes: ['read', 'write'] } })).json.token;
  // Diverge the live value so the bundle's older value would be a real write,
  // then lock the key before the member pushes the bundle.
  await call(`/projects/${proj.json.id}/import/he`, { jwt, method: 'POST', body: { entries: { 'app.title': 'שונה' } } });
  const cliKeys = (await call(`/projects/${proj.json.id}/keys`, { jwt })).json;
  const lockTask = (await call(`/projects/${proj.json.id}/tasks`, { jwt, method: 'POST', body: { title: 'lock app.title', lockKeys: true, keyIds: [cliKeys.find((k) => k.name === 'app.title').id] } })).json;
  writeFileSync(join(workDir, 'open-locale.json'), JSON.stringify({ url: `http://127.0.0.1:${API_PORT}`, token: memTok, project: proj.json.id }));
  const pushLocked = cli(['push', 'bundle.zip'], workDir);
  check('cli push bundle exits nonzero when a key is locked, locale HTTP still succeeds', pushLocked.status === 1 && pushLocked.out.includes('he:') && pushLocked.out.includes('1 failed') && !pushLocked.out.includes('(403)'), pushLocked.out.trim().slice(0, 200));
  await call(`/projects/${proj.json.id}/tasks/${lockTask.id}`, { jwt, method: 'PATCH', body: { status: 'DONE' } });

  // Grant-denied locale through the CLI: member loses en, so en lands in
  // failedLocales (403) and the CLI must exit 1 while he still imports.
  await call(`/projects/${proj.json.id}/members/${memUserId}`, { jwt, method: 'PATCH', body: { allowedLocales: ['he'] } });
  const pushDenied = cli(['push', 'bundle.zip'], workDir);
  check('cli push bundle exits nonzero when a locale is grant-denied', pushDenied.status === 1 && pushDenied.out.includes('en failed (403)') && pushDenied.out.includes('he:'), pushDenied.out.trim().slice(0, 200));

  // Branch scoping through the CLI: --branch writes and reads only the branch.
  // Pin main to a distinct marker first so branch writes can never pass by
  // accidentally matching main's current value.
  await call(`/projects/${proj.json.id}/branches`, { jwt, method: 'POST', body: { name: 'cli-br' } });
  await call(`/projects/${proj.json.id}/import/he`, { jwt, method: 'POST', body: { entries: { 'app.title': 'ראשי' } } });
  writeFileSync(join(workDir, 'open-locale.json'), JSON.stringify({ url: `http://127.0.0.1:${API_PORT}`, token: tok.json.token, project: proj.json.id }));
  writeFileSync(join(workDir, 'br.json'), JSON.stringify({ 'app.title': 'ענף' }));
  const readBranch = `/projects/${proj.json.id}/export/he?flat=true&branch=cli-br`;
  const auditPath = `/projects/${proj.json.id}/imports`;
  const branchBeforePreview = await call(readBranch, { jwt });
  const runsBeforePreview = await call(auditPath, { jwt });
  const branchPreview = cli(['push', 'br.json', '--locale', 'he', '--branch', 'cli-br', '--dry-run'], workDir);
  const branchAfterPreview = await call(readBranch, { jwt });
  const runsAfterPreview = await call(auditPath, { jwt });
  check('CLI confirms a named-branch preview without changing branch data or import history', branchPreview.status === 0 &&
    branchPreview.out.includes('preview only - nothing written') && branchBeforePreview.status === 200 && branchAfterPreview.status === 200 &&
    runsBeforePreview.status === 200 && runsAfterPreview.status === 200 &&
    JSON.stringify(branchBeforePreview.json) === JSON.stringify(branchAfterPreview.json) &&
    JSON.stringify(runsBeforePreview.json) === JSON.stringify(runsAfterPreview.json));
  const pushBr = cli(['push', 'br.json', '--locale', 'he', '--branch', 'cli-br'], workDir);
  const pullBr = cli(['pull', '--locale', 'he', '--branch', 'cli-br'], workDir);
  const pullMain = cli(['pull', '--locale', 'he'], workDir);
  check('cli push/pull --branch writes and reads only the branch', pushBr.status === 0 && pullBr.out.includes('ענף') && !pullMain.out.includes('ענף') && pullMain.out.includes('ראשי'), `${pushBr.status}|${pullBr.status}|${pullMain.status}`);
  const flatBranch = cli(['pull', '--locale', 'he', '--branch', 'cli-br', '--flat', '-o', 'he-flat.json'], workDir);
  const flattened = existsSync(join(workDir, 'he-flat.json')) ? JSON.parse(readFileSync(join(workDir, 'he-flat.json'), 'utf8')) : null;
  const nestedBranch = pullBr.status === 0 ? JSON.parse(pullBr.out) : null;
  check('CLI explicit flat JSON preserves dotted keys on the selected branch while default remains nested',
    flatBranch.status === 0 && flattened?.['app.title'] === 'ענף' && !Object.hasOwn(flattened, 'app') && nestedBranch?.app?.title === 'ענף');
  const flatMain = cli(['pull', '--locale', 'he', '--flat'], workDir);
  check('CLI flat stdout remains clean JSON and defaults to main', flatMain.status === 0 && JSON.parse(flatMain.out)['app.title'] === 'ראשי');
  const fallbackBranch = 'cli-prefix-exports';
  const fallbackScope = await call(`/projects/${proj.json.id}/branches`,{jwt,method:'POST',body:{name:fallbackBranch}});
  const fallbackSeed = await call(`/projects/${proj.json.id}/import/he?branch=${fallbackBranch}`,{jwt,method:'POST',
    body:{entries:{'cli.prefix':'plain root','cli.prefix.child':'literal child'}}});
  const fallbackPull = cli(['pull','--locale','he','--branch',fallbackBranch,'-o','prefix-export.json'],workDir);
  const fallbackServed = await fetch(`${API}/projects/${proj.json.id}/export/he?branch=${fallbackBranch}`,{headers:{'X-Api-Key':tok.json.token}});
  const fallbackBytes = Buffer.from(await fallbackServed.arrayBuffer());
  const fallbackData = fallbackServed.ok ? JSON.parse(fallbackBytes.toString()) : {};
  check('default JSON CLI pull preserves exact flat fallback bytes for prefix-colliding keys',
    fallbackScope.status===201 && fallbackSeed.status===201 && fallbackPull.status===0 && fallbackServed.ok &&
    fallbackData['cli.prefix']==='plain root' && fallbackData['cli.prefix.child']==='literal child' &&
    readFileSync(join(workDir,'prefix-export.json')).equals(fallbackBytes));
  // Bundle push --branch routes every locale import to the named branch.
  const pushZipBr = cli(['push', 'bundle.zip', '--branch', 'cli-br'], workDir);
  const brHe = (await call(`/projects/${proj.json.id}/export/he?flat=true&branch=cli-br`, { jwt })).json;
  const mainHe = (await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt })).json;
  check('cli bundle push --branch lands on the branch, main untouched', pushZipBr.status === 0 && brHe['app.title'] === 'רסקס' && mainHe['app.title'] === 'ראשי', JSON.stringify({ br: brHe['app.title'], main: mainHe['app.title'] }));

  const csvBranch = 'cli-csv-bundle';
  const csvBranchReady = await call(`/projects/${proj.json.id}/branches`, { jwt, method: 'POST', body: { name: csvBranch } });
  const csvBundleWrite = cli(['push', 'raw-csv.zip', '--format', 'csv', '--branch', csvBranch], workDir);
  const csvOnBranch = await call(`/projects/${proj.json.id}/export/he?flat=true&branch=${csvBranch}`, { jwt });
  const mainAfterCsv = await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt });
  check('CLI confirms a CSV ZIP receipt on a named branch and leaves main unchanged',
    csvBranchReady.status === 201 && csvBundleWrite.status === 0 && /^he: .*upserted/m.test(csvBundleWrite.out) &&
    csvOnBranch.status === 200 && csvOnBranch.json?.['cli.csv.raw'] === '+Sample label' &&
    mainAfterCsv.status === 200 && JSON.stringify(mainAfterCsv.json) === JSON.stringify(mainHe));

  // Dry-run through the CLI: previews counts, writes nothing, bundle rejected.
  writeFileSync(join(workDir, 'dr.json'), JSON.stringify({ 'app.title': 'טיוטה', 'app.new': 'חדש' }));
  const preDr = (await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt })).json;
  const pushDr = cli(['push', 'dr.json', '--locale', 'he', '--dry-run'], workDir);
  const postDr = (await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt })).json;
  check('cli push --dry-run previews counts and writes nothing', pushDr.status === 0 && pushDr.out.includes('dry run') && pushDr.out.includes('1 key(s) created') && pushDr.out.includes('snapshot') && JSON.stringify(preDr) === JSON.stringify(postDr) && postDr['app.new'] === undefined, pushDr.out.trim().slice(0, 200));
  const pushDrZip = cli(['push', 'bundle.zip', '--dry-run'], workDir);
  check('cli push --dry-run on a bundle zip is rejected before upload', pushDrZip.status === 1 && pushDrZip.out.includes('no preview mode'), pushDrZip.out.trim().slice(0, 160));

  // A non-string JSON entry fails while a separate valid entry can still be imported.
  writeFileSync(join(workDir, 'partial.json'), JSON.stringify({ 'partial.valid': 'saved', 'partial.invalid': 12 }));
  const partialPreview = cli(['push', 'partial.json', '--locale', 'he', '--dry-run'], workDir);
  const beforePartial = await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt });
  check('cli single-file partial preview exits 1 and writes nothing', partialPreview.status === 1 &&
    partialPreview.out.includes('dry run PARTIAL') && partialPreview.out.includes('would fail:') &&
    partialPreview.out.includes('partial.invalid') && beforePartial.status === 200 && beforePartial.json?.['partial.valid'] === undefined);
  const partialImport = cli(['push', 'partial.json', '--locale', 'he'], workDir);
  const afterPartial = await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt });
  check('cli single-file partial import exits 1 but valid keys still apply', partialImport.status === 1 &&
    partialImport.out.includes('import PARTIAL') && partialImport.out.includes('warning:') &&
    partialImport.out.includes('partial.invalid') && afterPartial.status === 200 &&
    afterPartial.json?.['partial.valid'] === 'saved' && afterPartial.json?.['partial.invalid'] === undefined);

  const plist = '<plist version="1.0"><dict><key>cli.plural</key><dict>' +
    '<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>' +
    '<key>one</key><string>one&#32;item</string><key>other</key><string>many&#x20;items</string>' +
    '</dict></dict></plist>';
  writeFileSync(join(workDir, 'he.stringsdict'), plist);
  const plistPreview = cli(['push', 'he.stringsdict', '--locale', 'he', '--dry-run'], workDir);
  const beforePlist = (await call(`/projects/${proj.json.id}/export/he?flat=true`, { jwt })).json;
  check('cli stringsdict preview writes nothing', plistPreview.status === 0 && plistPreview.out.includes('preview only') && beforePlist['cli.plural'] === undefined);
  const plistPush = cli(['push', 'he.stringsdict', '--locale', 'he'], workDir);
  const plistPull = cli(['pull', '--locale', 'he', '--format', 'stringsdict'], workDir);
  check('cli stringsdict push and pull round trip through the API', plistPush.status === 0 && plistPull.status === 0 &&
    ['cli.plural', 'one item', 'many items'].every(value => plistPull.out.includes(`<string>${value}</string>`) || plistPull.out.includes(`<key>${value}</key>`)));

  writeFileSync(join(workDir, 'invalid.stringsdict'), plist.replace('cli.plural', 'cli.invalid').replace('&#32;', '&unknown;'));
  const invalidPlist = cli(['push', 'invalid.stringsdict', '--locale', 'he'], workDir);
  const afterInvalidPlist = await call(`/projects/${proj.json.id}/keys`, { jwt });
  check('cli stringsdict rejects an unresolved entity without writing a key', invalidPlist.status === 1 &&
    invalidPlist.out.includes('unresolved character references') && afterInvalidPlist.status === 200 &&
    !afterInvalidPlist.json.some(k => k.name === 'cli.invalid'));

  const utf16Strings = '"cli.utf16" = "שלום 😀";';
  writeFileSync(join(workDir, 'preview.strings'), Buffer.from('\uFEFF' + utf16Strings, 'utf16le').swap16());
  writeFileSync(join(workDir, 'import.strings'), Buffer.from('\uFEFF' + utf16Strings, 'utf16le'));
  const utf16Preview = cli(['push','preview.strings','--locale','he','--dry-run'],workDir);
  const utf16Before = await call(`/projects/${proj.json.id}/export/he?flat=true`,{jwt});
  const utf16Write = cli(['push','import.strings','--locale','he'],workDir);
  const utf16After = await call(`/projects/${proj.json.id}/export/he?flat=true`,{jwt});
  check('CLI UTF-16BE iOS preview is read-only and UTF-16LE import stores exact Unicode', utf16Preview.status === 0 &&
    utf16Preview.out.includes('nothing written') && !Object.hasOwn(utf16Before.json,'cli.utf16') && utf16Write.status === 0 &&
    utf16After.json?.['cli.utf16'] === 'שלום 😀');

  // A fresh target prevents skipped ZIP entries from passing on existing data.
  // Distinct forms for the same key catch swapped or flattened locale entries.
  writeFileSync(join(workDir, 'en.stringsdict'), plist.replace('one&#32;item', 'one source').replace('many&#x20;items', 'many sources'));
  const enPlistPush = cli(['push', 'en.stringsdict', '--locale', 'en'], workDir);
  if (enPlistPush.status !== 0) throw new Error(`could not seed en stringsdict: ${enPlistPush.out.trim()}`);
  const pluralZip = 'plural-bundle.zip';
  const pluralPull = cli(['pull', '--all', '--format', 'stringsdict', '-o', pluralZip], workDir);
  const target = await call('/projects', { jwt, method: 'POST', body: {
    name: 'CLI Plural Bundle Target', slug: `cli-plural-target-${Date.now()}`, baseLocale: 'en', locales: ['en', 'he'],
  } });
  if (target.status !== 201 || !target.json?.id) throw new Error(`could not create bundle target: ${target.status}`);
  const configPath = join(workDir, 'open-locale.json');
  const sourceConfig = readFileSync(configPath, 'utf8');
  let pluralPush;
  try {
    writeFileSync(configPath, JSON.stringify({ ...JSON.parse(sourceConfig), project: target.json.id }));
    pluralPush = cli(['push', pluralZip, '--format', 'stringsdict'], workDir);
  } finally {
    writeFileSync(configPath, sourceConfig);
  }
  check('cli stringsdict ZIP exports and reports imports for both locales',
    pluralPull.status === 0 && pluralPush.status === 0 && !pluralPush.out.includes('skipped entry') &&
    ['en', 'he'].every(locale => pluralPush.out.includes(`${locale}: 1 upserted`)),
    `${pluralPull.out.trim()} | ${pluralPush.out.trim()}`);
  const targetKeys = await call(`/projects/${target.json.id}/keys`, { jwt });
  const targetPluralKey = targetKeys.status === 200 && targetKeys.json?.find(k => k.name === 'cli.plural');
  const forms = (locale) => targetPluralKey?.translations?.find(t => t.localeCode === locale)?.pluralForms;
  const hasExactForms = (locale, one, other) => {
    const stored = forms(locale);
    return stored?.one === one && stored?.other === other && Object.keys(stored).length === 2;
  };
  check('cli stringsdict ZIP preserves exact plural forms in the new project', targetPluralKey?.isPlural === true &&
    hasExactForms('en', 'one source', 'many sources') && hasExactForms('he', 'one item', 'many items'),
    JSON.stringify({ en: forms('en'), he: forms('he') }));

  // Import-run audit through the CLI: earlier pushes left runs behind.
  const imp = cli(['imports'], workDir);
  const runLines = imp.out.split('\n').filter((l) => l.includes(' upserted, '));
  check('cli imports lists the runs made by earlier pushes', imp.status === 0 && runLines.length >= 3 && imp.out.includes('COMPLETED') && imp.out.includes('he'), `${runLines.length} runs`);
  const imp1 = cli(['imports', '--limit', '1'], workDir);
  const runLines1 = imp1.out.split('\n').filter((l) => l.includes(' upserted, '));
  check('cli imports --limit caps the list', imp1.status === 0 && runLines1.length === 1 && imp1.out.includes('1 of'), `${runLines1.length} shown`);

  // Terminal safety: server-supplied names with control characters are escaped.
  await call(`/projects/${proj.json.id}/import/he`, { jwt, method: 'POST', body: { entries: { 'evil\nkey': 'x', 'esc\u001b[2Jclear': 'y' } } });
  const keysHostile = cli(['keys'], workDir);
  check('cli keys escapes control characters in server-supplied names', keysHostile.status === 0 && keysHostile.out.includes('\\x0a') && keysHostile.out.includes('\\x1b') && !keysHostile.out.includes('\u001b'), keysHostile.out.trim().slice(0, 160));

  // Null actorId (actor row gone via SetNull) renders as unknown actor.
  const latestRun = await prisma.importRun.findFirst({ where: { projectId: proj.json.id }, orderBy: { createdAt: 'desc' } });
  await prisma.importRun.update({ where: { id: latestRun.id }, data: { actorId: null } });
  const impNull = cli(['imports', '--limit', '50'], workDir);
  const nullLine = impNull.out.split('\n').find((l) => l.includes(latestRun.id)) ?? '';
  check('cli imports renders a null actor as unknown actor', impNull.status === 0 && nullLine.includes('unknown actor') && !impNull.out.includes('api token'), nullLine.trim().slice(0, 160));

  const impBr = cli(['imports', '--branch', 'cli-br'], workDir);
  check('cli imports rejects --branch with guidance', impBr.status === 1 && impBr.out.includes('not branch-scoped'), impBr.out.trim().slice(0, 120));

  // read-only enforcement through the CLI
  const roTok = await call('/auth/tokens', { jwt, method: 'POST', body: { name: 'cli-ro', scopes: ['read'] } });
  writeFileSync(join(workDir, 'open-locale.json'), JSON.stringify({ url: `http://127.0.0.1:${API_PORT}`, token: roTok.json.token, project: proj.json.id }));
  const xliff20Args = [...handoffArgs,'--xliff-version','2.0'];
  const cli20Handoff = cli([...xliff20Args,'--include-untranslated','-o','handoff20.xlf'],workDir);
  const cli20Text = cli(xliff20Args,workDir);
  const cli20File = existsSync(join(workDir,'handoff20.xlf')) ? readFileSync(join(workDir,'handoff20.xlf')) : Buffer.alloc(0);
  const cli20Unit = cli20File.toString('utf8').split('<unit id="cli.source.only">')[1]?.split('</unit>')[0];
  const api20Handoff = await fetch(`${API}/projects/${proj.json.id}/export/he/xliff?branch=${handoffBranch}&version=2.0&includeUntranslated=true`,
    {headers:{'X-Api-Key':roTok.json.token}});
  const cli20Expected = Buffer.from(await api20Handoff.arrayBuffer());
  check('read-only CLI XLIFF 2.0 confirms both handoff options and writes the exact API bytes',
    cli20Handoff.status===0 && cli20Handoff.out.includes('XLIFF 2.0 for translation') &&
    api20Handoff.status===200 && cli20File.equals(cli20Expected) &&
    cli20Unit?.includes('<source>Base &amp; ready</source>') && !cli20Unit?.includes('<target'));
  check('CLI XLIFF 2.0 without the handoff option leaves out source-only units and 1.2 stays the default',
    cli20Text.status===0 && cli20Text.out.includes('version="2.0" srcLang="en" trgLang="he"') &&
    !cli20Text.out.includes('cli.source.only') && ordinaryXliff.status===0 && ordinaryXliff.out.includes('<xliff version="1.2"'));
  const incompatible = await call(`/projects/${proj.json.id}/import/en?branch=${handoffBranch}`, {jwt,method:'POST',
    body:{entries:{'key with spaces':'Saved source only'}}});
  const blockedPath = join(workDir,'recovery.xlf');
  writeFileSync(blockedPath,'existing file');
  const blocked20 = cli([...xliff20Args,'--include-untranslated','-o','recovery.xlf'],workDir);
  check('CLI XLIFF 2.0 key-name failure is actionable and preserves the previous file', incompatible.status===201 &&
    blocked20.status===1 && blocked20.out.includes('Rerun without --xliff-version 2.0') && !blocked20.out.includes('key with spaces') &&
    readFileSync(blockedPath,'utf8')==='existing file',blocked20.out.trim());
  const retry12 = cli([...handoffArgs,'--include-untranslated','-o','recovery.xlf'],workDir);
  const retryText = readFileSync(blockedPath,'utf8');
  check('explicit CLI 1.2 handoff retry keeps branch and original key names', retry12.status===0 &&
    retryText.includes('version="1.2"') && retryText.includes('id="key with spaces"') && retryText.includes('Saved source only'));
  const metadataBefore = cli(['locales'],workDir);
  const localeAdded = await call(`/projects/${proj.json.id}/locales`,{jwt,method:'POST',body:{code:'pt-BR'}});
  const metadataAfter = cli(['locales'],workDir);
  check('read-only CLI reads current exact project locales and identifies the base locale',
    metadataBefore.status===0 && metadataAfter.status===0 && localeAdded.status===201 &&
    JSON.stringify(JSON.parse(metadataBefore.out))===JSON.stringify({baseLocale:'en',locales:['en','he']}) &&
    JSON.stringify(JSON.parse(metadataAfter.out))===JSON.stringify({baseLocale:'en',locales:['en','he','pt-BR']}));
  const outsiderJwt = (await call('/auth/signup',{method:'POST',body:{email:`outside-${Date.now()}@t.dev`,
    password:'pass1234',displayName:'Outside CLI'}})).json.accessToken;
  const outsiderToken = (await call('/auth/tokens',{jwt:outsiderJwt,method:'POST',body:{name:'cli-outsider',scopes:['read']}})).json.token;
  const outsiderDir = mkdtempSync(join(workDir,'outsider-'));
  writeFileSync(join(outsiderDir,'open-locale.json'),JSON.stringify({url:`http://127.0.0.1:${API_PORT}`,token:outsiderToken,project:proj.json.id}));
  const foreignLocales = cli(['locales'],outsiderDir);
  check('CLI locales does not expose project metadata to a token outside the team',
    foreignLocales.status===1 && foreignLocales.out.includes('404') && !foreignLocales.out.includes('pt-BR'));
  const retainedPath = join(workDir,'retained-locale.json');
  const retainedLocale = '{"seed":"keep existing export"}';
  writeFileSync(retainedPath,retainedLocale);
  const typoLocale = cli(['pull','--locale','HE','-o','retained-locale.json'],workDir);
  check('CLI pull rejects an unconfigured locale instead of overwriting an existing export with an empty map',
    typoLocale.status===1 && typoLocale.out.includes('404') && readFileSync(retainedPath,'utf8')===retainedLocale);
  const emptyConfiguredLocale = cli(['pull','--locale','pt-BR'],workDir);
  check('CLI pull still returns an empty map for a configured locale with no translations',
    emptyConfiguredLocale.status===0 && emptyConfiguredLocale.out==='{}');
  const roPush = cli(['push', 'he.json', '--locale', 'he'], workDir);
  check('cli push with read-only token fails with 403 message', roPush.status === 1 && roPush.out.includes('403'), roPush.out.trim());
  const tmKey = (await call(`/projects/${proj.json.id}/keys`,{jwt,method:'POST',body:{name:'cli.tmx.fixture'}})).json;
  for(const [locale,value] of [['en','  CLI source & memory  '],['he','CLI target\rtext']]) {
    await call(`/projects/${proj.json.id}/keys/${tmKey.id}/translations`,{jwt,method:'PUT',body:{locale,value}});
  }
  const tmxPull = cli(['tmx','--locale','he','-o','read-memory.tmx','--no-clobber'],workDir);
  const tmxPath = join(workDir,'read-memory.tmx');
  const tmxBytes = existsSync(tmxPath) ? readFileSync(tmxPath) : null;
  const tmxResponse = await fetch(`${API}/projects/${proj.json.id}/tm/he/tmx`, {headers:{'X-Api-Key':roTok.json.token}});
  const servedTmx = Buffer.from(await tmxResponse.arrayBuffer());
  check('read-only CLI TMX export writes the exact project memory bytes', tmxPull.status===0 && tmxResponse.status===200 &&
    tmxBytes?.equals(servedTmx) && tmxBytes.toString().includes('CLI source &amp; memory') && tmxBytes.toString().includes('CLI target&#13;text'));
  const tmxBase = cli(['tmx','--locale','en','-o','base-memory.tmx'],workDir);
  check('CLI rejects base-locale TMX without creating a file',tmxBase.status===1&&tmxBase.out.includes('400')&&!existsSync(join(workDir,'base-memory.tmx')));
  const cliMemory = cli(['tm-suggest','--locale','he','--source','  CLI source & memory  '],workDir);
  const cliMemoryResults = cliMemory.status===0 ? JSON.parse(cliMemory.out) : null;
  check('read-only CLI memory lookup keeps the exact source whitespace and saved target', cliMemory.status===0 &&
    cliMemoryResults?.suggestions?.[0]?.sourceText==='  CLI source & memory  ' &&
    cliMemoryResults?.suggestions?.[0]?.targetText==='CLI target\rtext' && cliMemoryResults?.suggestions?.[0]?.score===1);
  const cliOtaBefore = cli(['ota-list'],workDir);
  const mainPublication = await call(`/projects/${proj.json.id}/ota/publish`,{jwt,method:'POST',body:{}});
  const testOtaBranch = await call(`/projects/${proj.json.id}/branches`,{jwt,method:'POST',body:{name:'cli-ota-preview'}});
  const branchPluralPath = `/projects/${proj.json.id}/import/he?branch=cli-ota-preview`;
  const branchPlural = await call(branchPluralPath,{jwt,method:'POST',body:{stringsdict:plist}});
  if (branchPlural.status!==201) throw new Error(`could not seed OTA preview branch plural: ${branchPlural.status}`);
  const branchPublication = await call(`/projects/${proj.json.id}/ota/publish`,{jwt,method:'POST',body:{branch:'cli-ota-preview'}});
  const changedPlural = await call(branchPluralPath,{jwt,method:'POST',body:{stringsdict:plist.replace('many&#x20;items','live edit')}});
  const liveBranch = await call(`/projects/${proj.json.id}/keys?branch=cli-ota-preview`,{jwt});
  const liveForms = liveBranch.json?.find(k=>k.name==='cli.plural')?.translations?.find(t=>t.localeCode==='he')?.pluralForms;
  if (changedPlural.status!==201 || liveForms?.other!=='live edit') {
    throw new Error(`could not verify live branch plural changed after OTA publish: ${changedPlural.status}`);
  }
  const cliOta = cli(['ota-list'],workDir);
  const publications = cliOta.status===0 ? JSON.parse(cliOta.out) : [];
  check('read-only CLI lists retained OTA releases across branches without fetching bundles',
    cliOtaBefore.status===0 && JSON.parse(cliOtaBefore.out).length===0 && testOtaBranch.status===201 && publications.length===2 &&
    publications.some(p=>p.id===mainPublication.json.id&&p.branch==='main'&&p.version===1&&p.locales.includes('he')) &&
    publications.some(p=>p.id===branchPublication.json.id&&p.branch==='cli-ota-preview'&&p.version===1) &&
    publications.every(p=>typeof p.translations==='number'&&!('payload' in p)));
  const pinnedOtaArgs = ['ota-pull','--locale','he','--branch','cli-ota-preview','--version','1','--publication-id',branchPublication.json.id];
  const pinnedOta = cli([...pinnedOtaArgs,'-o','pinned.json','--no-clobber'],workDir);
  const pinnedResponse = await fetch(`${API}/projects/${proj.json.id}/ota/1/he?branch=cli-ota-preview&publicationId=${branchPublication.json.id}`,
    {headers:{'X-Api-Key':roTok.json.token}});
  const pinnedLive = Buffer.from(await pinnedResponse.arrayBuffer());
  const pinnedPath = join(workDir,'pinned.json');
  const pinnedFile = existsSync(pinnedPath)?readFileSync(pinnedPath):null;
  check('read-only CLI verifies and saves the exact pinned OTA bundle on its branch',pinnedOta.status===0&&pinnedResponse.status===200&&
    pinnedFile?.equals(pinnedLive)&&JSON.parse(pinnedFile.toString()).branch==='cli-ota-preview');
  const wrongOta = cli(['ota-pull','--locale','he','--branch','cli-ota-preview','--version','1','--publication-id',mainPublication.json.id,'-o','pinned.json'],workDir);
  check('CLI OTA refuses a same-version pin from another branch without replacing the file',wrongOta.status===1&&wrongOta.out.includes('404')&&
    existsSync(pinnedPath)&&readFileSync(pinnedPath).equals(pinnedLive));
  const withPlurals = cli([...pinnedOtaArgs,'--include-plural-forms'],workDir);
  const pluralReceipt = withPlurals.status===0 ? JSON.parse(withPlurals.out) : null;
  const expectedForms = pluralReceipt?.pluralForms?.['cli.plural'];
  check('read-only CLI pulls captured rather than live plural categories on a pinned branch while default stays flat',
    withPlurals.status===0 && expectedForms?.one==='one item' && expectedForms?.other==='many items' &&
    Object.keys(expectedForms).length===2 && !Object.hasOwn(JSON.parse(pinnedLive.toString()),'pluralForms'));
  // Simulate a pre-migration release, which did not capture plural data.
  await prisma.$executeRaw`UPDATE ota_publications SET plural_payload = NULL WHERE id = ${mainPublication.json.id}::uuid`;
  const legacyOta = cli(['ota-pull','--locale','he','--version','1','--publication-id',mainPublication.json.id,'--include-plural-forms'],workDir);
  check('CLI preserves null plural forms on an older publication rather than inventing empty forms',
    legacyOta.status===0 && JSON.parse(legacyOta.out).pluralForms===null);
  const badTok = cli(['keys'], mkdtempSync(join(tmpdir(), 'ol-cli-nocfg-')));
  check('cli without config fails with guidance', badTok.status === 1 && badTok.out.includes('OPENLOCALE_TOKEN'));
} catch (err) {
  // embedded-postgres can reject with `undefined` when the postmaster dies at
  // startup; through an async finally that exception exits 0 SILENTLY. Catch
  // and exit deterministically instead.
  console.error('SUITE INCOMPLETE:', err);
  process.exit(1);
} finally {
  if (prisma) await prisma.$disconnect().catch(() => {});
  if (api) api.kill('SIGTERM');
  await pg.stop();
  rmSync(dataDir, { recursive: true, force: true });
  rmSync(workDir, { recursive: true, force: true });
}
console.log(failures ? `cli: ${failures} FAILURES` : 'cli pass complete');
process.exit(failures ? 1 : 0);
