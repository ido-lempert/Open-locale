// Real local browser -> bundle import continuation -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.EDITOR_FILE_SCOPE_TEST_PG_PORT ?? 55620), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, completed = false, api, web, browser, prisma;
process.exitCode = 1;
process.on('exit',()=>{if(!completed||failures)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-bundle-scope-browser-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('bundle_scope_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/bundle_scope_browser`;
  prisma=new PrismaClient({datasources:{db:{url}}});
  execFileSync('node_modules/.bin/prisma',['migrate','deploy'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
  api=spawn(process.execPath,['dist/apps/api/main.js'],{env:{...process.env,DATABASE_URL:url,JWT_SECRET:'sync-browser-secret',NODE_ENV:'test',PORT:String(API_PORT)},stdio:'pipe'});
  await waitFor(`${API}/projects`);
  const call=async(path,body,token,method)=>{const r=await fetch(`${API}${path}`,{method:method??(body?'POST':'GET'),headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});if(!r.ok)throw new Error(`${path}: ${r.status}`);return r.json();};
  const owner=await call('/auth/signup',{email:'sync-owner@example.com',password:'pass1234',displayName:'Owner'});
  const token=owner.accessToken;
  const project=await call('/projects',{name:'Sync browser',slug:'sync-browser',locales:['en','he']},token);
  const P=`/projects/${project.id}`;
  web=spawn('node_modules/.bin/nx',['serve','web','--port',String(WEB_PORT)],{env:{...process.env,NX_DAEMON:'false'},stdio:'pipe',detached:true});await waitFor(WEB);
  browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH??'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
  const diagnostics=[];const page=await browser.newPage();page.on('console',m=>diagnostics.push(m.text()));page.on('pageerror',e=>diagnostics.push(e.message));await page.setViewport({width:1280,height:900});
  await page.goto(`${WEB}/login`,{waitUntil:'networkidle0'});await page.evaluate(t=>localStorage.setItem('ol_token',t),token);


  await call(`${P}/import/en`,{entries:{alpha:'Bundle source'}},token);const zip=await fetch(`${API}${P}/export-bundle/json`,{headers:{Authorization:`Bearer ${token}`}}).then(r=>r.arrayBuffer());await call(`${P}/import/en`,{entries:{alpha:'Original'}},token);await page.goto(`${WEB}${P}`,{waitUntil:'networkidle0'});await page.waitForSelector('[aria-label="alpha in en"]');
  let oversizedPosts = 0;
  const countOversizedPost = req => { if (req.method() === 'POST' && new URL(req.url()).pathname.includes('/import-bundle/')) oversizedPosts++; };
  page.on('request', countOversizedPost);
  await page.evaluate(() => {
    const input = document.querySelector('[name=bundleFile]'), data = new DataTransfer();
    data.items.add(new File([new Uint8Array(40 * 1024 * 1024 + 1)], 'too-large.zip'));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  check('oversized ZIP shows the upload limit and sends no request', oversizedPosts === 0 &&
    await page.$eval('.error', e => e.textContent.includes('40 MiB upload limit') && e.textContent.includes('Nothing was sent')) &&
    await page.$eval('[aria-label="alpha in en"]', e => !e.disabled));
  page.off('request', countOversizedPost);
  await page.$eval('.error', e => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: '/downloads/editor-bundle-oversized.png' });
  const zipForReceipt = await call('/projects', { name: 'Bundle source project', slug: 'source-fixture', locales: ['en', 'fr'] }, token);
  await call(`/projects/${zipForReceipt.id}/import/en`, { entries: { 'bundle.saved': 'Accepted translation' } }, token);
  const mixed = [...new Uint8Array(await (await fetch(`${API}/projects/${zipForReceipt.id}/export-bundle/json`,
    { headers: { Authorization: `Bearer ${token}` } })).arrayBuffer())];
  await page.evaluate(bytes => {
    const input = document.querySelector('[name=bundleFile]'), data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'mixed.zip', { type: 'application/zip' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, mixed);
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.notice'));
  check('bundle receipt distinguishes successful writes from skipped entries', await page.$eval('.notice', e =>
    e.classList.contains('import-warning') && e.textContent.includes('en: 1 created, 1 updated') &&
    e.textContent.includes('skipped fr.json') && e.textContent.includes('Successful changes are not rolled back')));
  const updated = await call(`${P}/export/en?flat=true`, null, token);
  check('valid locale writes remain applied alongside a skipped locale', updated['bundle.saved'] === 'Accepted translation');
  await page.$eval('.notice', e => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: '/downloads/editor-bundle-skipped.png' });
  const zipSource = execFileSync('node_modules/.bin/esbuild', ['apps/api/src/app/translations/zip.ts', '--bundle', '--platform=node', '--format=esm'], { encoding: 'utf8' });
  const { buildZip } = await import('data:text/javascript;base64,' + Buffer.from(zipSource).toString('base64'));
  const units = body => Buffer.from(`<xliff version="1.2"><file><body>${body}</body></file></xliff>`);
  const sourceOnly = id => `<trans-unit id="${id}"><source>Only source</source></trans-unit>`;
  const translated = '<trans-unit id="xliff.bundle"><source>Source</source><target>Saved from the bundle</target></trans-unit>';
  const xliffZip = buildZip([
    { name: 'en.xlf', data: units(sourceOnly('alpha') + translated) },
    { name: 'he.xlf', data: units(sourceOnly('alpha') + sourceOnly('xliff.bundle')) },
  ]);
  await page.select('[name=ioFormat]', 'xliff');
  await page.evaluate(bytes => {
    const input = document.querySelector('[name=bundleFile]'), data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], 'units.zip', { type: 'application/zip' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, [...xliffZip]);
  await page.waitForSelector('[aria-label="xliff.bundle in en"]');
  check('XLIFF ZIP receipt reports source-only units per locale without an archive-entry warning', await page.$eval('.notice', e =>
    !e.classList.contains('import-warning') && e.textContent.includes('en: 1 created, 1 updated, 0 unchanged, 1 unit without a target skipped') &&
    e.textContent.includes('he: 0 created, 0 updated, 0 unchanged, 2 units without a target skipped')));
  const xliffValues = await call(`${P}/export/en?flat=true`, null, token);
  check('XLIFF ZIP preserves source-only stored text and applies the unit with a target', xliffValues.alpha === 'Original' && xliffValues['xliff.bundle'] === 'Saved from the bundle');
  await page.$eval('.notice', e => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: '/downloads/editor-xliff-zip-receipt.png' });
  await page.setViewport({ width: 390, height: 844 });
  await page.$eval('.notice', e => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: '/downloads/editor-xliff-zip-receipt-mobile.png' });
  await page.setViewport({ width: 1280, height: 900 });

  await page.reload({ waitUntil: 'networkidle0' });
  await page.waitForSelector('[aria-label="alpha in en"]');
  let held,imports=0,reads=0,puts=0,failImport=false;await page.setRequestInterception(true);page.on('request',req=>{const path=new URL(req.url()).pathname;if(req.method()==='POST'&&path.includes(`/api${P}/import-bundle/`)){imports++;if(failImport)return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'PRIVATE_BUNDLE_ERROR'})});held=req;return;}if(req.method()==='PUT'&&path.endsWith('/translations'))puts++;if(req.method()==='GET'&&path===`/api${P}/keys`)reads++;req.continue();});
  const pick=async()=>page.evaluate(bytes=>{const input=document.querySelector('[name=bundleFile]'),data=new DataTransfer();data.items.add(new File([new Uint8Array(bytes)],'bundle.zip',{type:'application/zip'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));},[...new Uint8Array(zip)]);
  await page.$eval('[aria-label="alpha in en"]',e=>{e.value='Existing local draft';e.dispatchEvent(new Event('input',{bubbles:true}));});await pick();await page.waitForFunction(()=>document.querySelector('.error')?.textContent.includes('Bundle import unavailable'));check('dirty local draft blocks bundle before request',imports===0&&puts===0);await page.screenshot({path:'/downloads/editor-bundle-draft-blocked.png',fullPage:false});
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('[aria-label="alpha in en"]');await pick();for(let n=0;n<100&&!held;n++)await new Promise(r=>setTimeout(r,20));if(!held)throw new Error('bundle POST not held');await page.waitForSelector('[name=importPending]');check('bundle shares pending controls with both single-file inputs',await page.$eval('[name=bundleFile]',e=>e.disabled)&&await page.$eval('[name=importFile]',e=>e.disabled)&&await page.$eval('[name=previewFile]',e=>e.disabled));await page.click('[aria-label="alpha in en"]');await page.keyboard.down('Control');await page.keyboard.press('KeyA');await page.keyboard.up('Control');await page.keyboard.type('Typed during bundle');await page.click('[name=newKey]');const before=reads;await held.continue();await page.waitForSelector('[name=retryKeys]');check('confirmed bundle keeps newer draft/no reload while DB receives bundle source',puts===0&&reads===before&&await page.$eval('[aria-label="alpha in en"]',e=>e.value==='Typed during bundle')&&(await call(`${P}/export/en?flat=true`,null,token)).alpha==='Bundle source'&&await page.$eval('.notice',e=>e.textContent.includes('not rolled back')&&e.textContent.includes('Local values were kept')));await page.screenshot({path:'/downloads/editor-bundle-draft-retained.png',fullPage:false});
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('[aria-label="alpha in en"]');failImport=true;await pick();await page.waitForFunction(()=>document.querySelector('.error')?.textContent.includes('Bundle import result could not be confirmed'));await pick();await page.waitForFunction(()=>document.querySelector('.error')?.textContent.includes('Bundle import unavailable'));check('unknown bundle marks grid unconfirmed and blocks blind replay',imports===2&&!!await page.$('[name=retryKeys]')&&!(await page.$eval('main',e=>e.innerText)).includes('PRIVATE_'));
  // Simulate a malformed successful response without sending this POST to the server.
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForSelector('[aria-label="alpha in en"]');
  held = null;
  failImport = false;
  const beforeMalformed = JSON.stringify(await call(`${P}/keys`,null,token));
  const counts = { imports, reads };
  await pick();
  for (let n = 0; n < 100 && !held; n++) await new Promise(r => setTimeout(r,20));
  if (!held) throw new Error('malformed receipt POST was not held');
  await held.respond({status:200,contentType:'application/json',body:JSON.stringify({
    format:'json',branch:'main',imported:[{locale:'en',keysCreated:1}],skipped:[],failedLocales:[],
  })});
  await page.waitForFunction(() => document.querySelector('.error')?.textContent.includes('Bundle import result could not be confirmed'));
  check('malformed 200 bundle receipt claims no result, does not reload or replay, and marks grid unconfirmed',
    imports === counts.imports + 1 && reads === counts.reads && !!await page.$('[name=retryKeys]') && !await page.$('.notice') &&
    JSON.stringify(await call(`${P}/keys`,null,token)) === beforeMalformed);
  await page.$eval('.error', e => e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-bundle-malformed-receipt.png'});
  check('no bundle continuation runtime errors',!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d)));completed=true;process.exitCode=failures?1:0;
} catch(e){failures++;console.log(`FAIL suite aborted: ${e?.stack??String(e)}`);process.exitCode=1;}
finally {
  await browser?.close();
  // Nx serve launches a child server. Reap its process group, not only Nx,
  // so a successful suite does not leave the web listener behind.
  const stopped = [web,api].filter(Boolean).map(child => new Promise(resolve => {
    if (child.exitCode !== null || child.signalCode !== null) return resolve();
    child.once('close', resolve);
    if (child === web) { try { process.kill(-child.pid,'SIGKILL'); } catch { child.kill('SIGKILL'); } }
    else child.kill('SIGKILL');
  }));
  await Promise.all(stopped);
  await prisma?.$disconnect();await pg.stop().catch(()=>{});rmSync(dataDir,{recursive:true,force:true});
}
// Some child shutdown callbacks can reset exitCode. Exit with the verified result.
process.exit(!completed||failures?1:0);
