// Real local browser -> OTA bundle -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.OTA_BROWSER_TEST_PG_PORT ?? 55545), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, completed = false, api, web, browser, prisma;
process.exitCode = 1;
// Preserve failures even if incomplete startup cleanup leaves no live handles.
process.on('exit',()=>{if(!completed||failures)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-ota-bundle-browser-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('ota_bundle_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/ota_bundle_browser`;
  prisma=new PrismaClient({datasources:{db:{url}}});
  execFileSync('node_modules/.bin/prisma',['migrate','deploy'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
  api=spawn(process.execPath,['dist/apps/api/main.js'],{env:{...process.env,DATABASE_URL:url,JWT_SECRET:'sync-browser-secret',NODE_ENV:'test',PORT:String(API_PORT)},stdio:'pipe'});
  await waitFor(`${API}/projects`);
  const call=async(path,body,token,method)=>{const r=await fetch(`${API}${path}`,{method:method??(body?'POST':'GET'),headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});if(!r.ok)throw new Error(`${path}: ${r.status}`);return r.json();};
  const owner=await call('/auth/signup',{email:'sync-owner@example.com',password:'pass1234',displayName:'Owner'});
  const token=owner.accessToken;
  const project=await call('/projects',{name:'Sync browser',slug:'sync-browser',locales:['en','he']},token);
  const P=`/projects/${project.id}`;
  web=spawn('node_modules/.bin/nx',['serve','web','--port',String(WEB_PORT)],{stdio:'pipe',detached:true});await waitFor(WEB);
  browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH??'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
  const diagnostics=[];const page=await browser.newPage();page.on('console',m=>diagnostics.push(m.text()));page.on('pageerror',e=>diagnostics.push(e.message));await page.setViewport({width:1280,height:900});
  await page.goto(`${WEB}/login`,{waitUntil:'networkidle0'});await page.evaluate(t=>localStorage.setItem('ol_token',t),token);


  const entries=Object.fromEntries(Array.from({length:51},(_,n)=>['key'+n,n===0?'':'Published '+n]));entries['key50']='Published 50 (alias key2)';entries['key1']='<img src=x onerror=alert(1)> '+ 'long-value-'.repeat(50);
  await call(`${P}/import/en`,{entries},token);await call(`${P}/import/he`,{entries:{key0:'שלום'}},token);
  const pub=await call(`${P}/ota/publish`,{},token);await call(`${P}/import/en`,{entries:{key2:'Live changed after publish'}},token);
  await call(`${P}/branches`,{name:'feature-test'},token);await call(`${P}/import/en?branch=feature-test`,{entries:{key2:'Feature published'}},token);const feature=await call(`${P}/ota/publish`,{branch:'feature-test'},token);
  const mutations=[];page.on('request',r=>{if(r.url().includes('/api/')&&!['GET','OPTIONS'].includes(r.method()))mutations.push(r.method());});
  await page.goto(`${WEB}${P}/settings`,{waitUntil:'networkidle0'});await page.waitForSelector(`a[href="${P}/ota/1/en?branch=main&publicationId=${pub.id}"]`);await page.click(`a[href="${P}/ota/1/en?branch=main&publicationId=${pub.id}"]`);await page.waitForSelector('.bundle-row');
  check('settings exact version locale branch link opens retained bundle',new URL(page.url()).pathname===`${P}/ota/1/en`&&new URL(page.url()).searchParams.get('branch')==='main'&&new URL(page.url()).searchParams.get('publicationId')===pub.id&&await page.$$eval('.bundle-row',r=>r.length===50));
  check('published bytes remain unchanged despite later live edit',await page.$eval('.bundle-list',e=>e.textContent.includes('Published 2')&&!e.textContent.includes('Live changed after publish')));
  check('literal hostile value rendered as text and empty value labeled',await page.$eval('.bundle-list',e=>e.textContent.includes('<img src=x onerror=alert(1)>')&&!e.querySelector('img')&&e.textContent.includes('Empty value')));
  check('publication context includes dated zone and read-only retention limits',await page.$eval('main',e=>e.textContent.includes('25 recent versions')&&e.textContent.includes('does not publish or confirm client delivery')&&e.textContent.includes('51 translation values'))&&await page.$eval('time',e=>!!e.getAttribute('datetime')&&e.textContent.includes('GMT')));
  await page.screenshot({path:'/downloads/ota-bundle-desktop.png',fullPage:false});await page.setViewport({width:390,height:844});check('long published value fits mobile without horizontal overflow',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/downloads/ota-bundle-mobile.png',fullPage:false});
  await page.click('[name=nextBundlePage]');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===1);check('next local page shows remaining entry only',await page.$$eval('.bundle-row',r=>r.length===1)&&await page.$eval('[name=nextBundlePage]',e=>e.disabled));await page.click('[name=previousBundlePage]');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===50);check('previous local page returns first50',await page.$$eval('.bundle-row',r=>r.length===50)&&await page.$eval('[name=previousBundlePage]',e=>e.disabled));
  let searchReads=0;const watchSearch=req=>{if(new URL(req.url()).pathname.includes('/ota/'))searchReads++;};page.on('request',watchSearch);
  await page.click('[name=nextBundlePage]');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===1);await page.type('[name=bundleSearch]','PUBLISHED 50');await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('key50')&&document.querySelectorAll('.bundle-row').length===1);
  check('local case-insensitive value search finds retained off-page entry and resets page',await page.$eval('.bundle-pages',e=>e.textContent.includes('1 / 1'))&&await page.$eval('[name=bundleMatches]',e=>e.textContent.includes('1 of 51')));
  await page.click('[name=clearBundleSearch]');await page.waitForFunction(()=>document.querySelector('[name=bundleSearch]')?.value==='');await page.type('[name=bundleSearch]','key0');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===1&&document.querySelector('.bundle-row')?.textContent.includes('Empty value'));check('key search finds published empty value',await page.$eval('.bundle-row',e=>e.textContent.includes('key0')));
  await page.click('[name=clearBundleSearch]');await page.waitForFunction(()=>document.querySelector('[name=bundleSearch]')?.value==='');await page.type('[name=bundleSearch]','.*[no-match]');await page.waitForSelector('[name=bundleEmpty]');check('literal regex punctuation gives no-match not empty-publication guidance',await page.$eval('[name=bundleEmpty]',e=>e.textContent==='No published keys or values match this search.')&&await page.$eval('[name=nextBundlePage]',e=>e.disabled));await page.screenshot({path:'/downloads/ota-bundle-search-empty.png',fullPage:false});
  await page.click('[name=clearBundleSearch]');await page.waitForFunction(()=>document.querySelector('[name=bundleSearch]')?.value==='');await page.type('[name=bundleSearch]','<img');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===1&&document.querySelector('.bundle-row')?.textContent.includes('<img'));check('literal HTML search shows text only without markup',!(await page.$('.bundle-row img'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));await page.screenshot({path:'/downloads/ota-bundle-search-mobile.png',fullPage:false});
  const setQuery=async text=>page.$eval('[name=bundleSearch]',(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},text);
  await setQuery('key2');await page.waitForFunction(()=>document.querySelector('[name=bundleMatches]')?.textContent.startsWith('12 of 51'));
  await page.select('[name=bundleSearchScope]','keys');await page.waitForFunction(()=>document.querySelector('[name=bundleMatches]')?.textContent.startsWith('11 of 51'));
  check('keys-only scope ignores matching value text and preserves the local query',await page.$$eval('.bundle-key',els=>els.length===11&&els.every(e=>e.textContent.startsWith('key2')))&&await page.$eval('[name=bundleSearch]',e=>e.value==='key2'));
  await page.setViewport({width:1280,height:900});await page.$eval('.bundle-search-controls',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/ota-search-keys-only-desktop.png',fullPage:false});
  await page.select('[name=bundleSearchScope]','values');await page.waitForFunction(()=>document.querySelector('[name=bundleMatches]')?.textContent.startsWith('1 of 51'));
  check('values-only scope ignores matching keys and keeps the exact published text',await page.$eval('.bundle-row',e=>e.querySelector('.bundle-key').textContent==='key50'&&e.querySelector('.bundle-value').textContent==='Published 50 (alias key2)'));
  await page.setViewport({width:390,height:844});await page.$eval('.bundle-search-controls',e=>e.scrollIntoView({block:'center'}));
  check('search scope and selected value fit 390px',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/downloads/ota-search-values-only-mobile.png',fullPage:false});
  await page.click('[name=clearBundleSearch]');await page.waitForFunction(()=>document.querySelector('[name=bundleMatches]')?.textContent.startsWith('51 of 51'));
  check('clearing search text keeps the scope and leaves all rows visible',await page.$eval('[name=bundleSearchScope]',e=>e.value==='values'));
  await page.$eval('[name=resetBundleView]',e=>e.click());await page.waitForFunction(()=>document.querySelector('[name=bundleSearchScope]')?.value==='all');
  check('local reset restores the default search scope',await page.$eval('[name=resetBundleView]',e=>e.disabled));
  await page.select('[name=bundleSearchScope]','values');await setQuery('key2');
  check('all local search and clear interactions make no API reads',searchReads===0);page.off('request',watchSearch);
  const route=async(branch,locale='en')=>page.evaluate(({path,branch})=>{history.pushState({},'',path+'?branch='+encodeURIComponent(branch));dispatchEvent(new PopStateEvent('popstate'));},{path:`${P}/ota/1/${locale}`,branch});
  await route('feature-test');await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('Feature published'));check('query-only reused component clears local search',await page.$eval('[name=bundleSearch]',e=>e.value==='')&&await page.$eval('[name=bundleSearchScope]',e=>e.value==='all'));check('query-only reused component reads distinct branch version',await page.$eval('.bundle-list',e=>!e.textContent.includes('Published 2')));
  await route('main','he');await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('שלום'));check('same component locale route clears previous locale bytes',await page.$$eval('.bundle-row',r=>r.length===1)&&!await page.$eval('.bundle-list',e=>e.textContent.includes('Feature published')));
  await route('main');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===50);
  await page.setRequestInterception(true);let reads=0,held=false,release;const gate=new Promise(r=>release=r);const hold=async req=>{if(new URL(req.url()).pathname===`/api${P}/ota/1/en`){reads++;held=true;await gate;return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-ota-error'})});}return req.continue();};page.on('request',hold);await page.click('[name=refreshBundle]');for(let n=0;n<100&&!held;n++)await new Promise(r=>setTimeout(r,20));if(!held)throw new Error('bundle read not held');await page.click('[name=refreshBundle]');
  check('held refresh clears old bytes and disables duplicate read',reads===1&&!!await page.$('[name=bundleLoading]')&&!(await page.$('.bundle-row'))&&await page.$eval('[name=refreshBundle]',e=>e.disabled));release();await page.waitForSelector('[role=alert]');check('failed read hides bytes and raw backend error',!(await page.$('.bundle-row'))&&!(await page.$('[name=bundleEmpty]'))&&!(await page.content()).includes('private-ota-error'));await page.screenshot({path:'/downloads/ota-bundle-error.png',fullPage:true});page.off('request',hold);await page.setRequestInterception(false);await page.click('[name=refreshBundle]');await page.waitForSelector('.bundle-row');check('manual retry restores persisted publication',await page.$$eval('.bundle-row',r=>r.length===50));
  const oldBranch=await prisma.branch.findFirstOrThrow({where:{projectId:project.id,name:'feature-test'}});await call(`${P}/branches/${oldBranch.id}`,null,token,'DELETE');await call(`${P}/branches`,{name:'feature-test'},token);await call(`${P}/import/en?branch=feature-test`,{entries:{replacement:'Replacement bytes'}},token);const replacement=await call(`${P}/ota/publish`,{branch:'feature-test'},token);
  await page.evaluate(({path,pin})=>{history.pushState({},'',path+'?branch=feature-test&publicationId='+pin);dispatchEvent(new PopStateEvent('popstate'));},{path:`${P}/ota/1/en`,pin:feature.id});await page.waitForSelector('[role=alert]');check('actual recreated branchv1 old pinned link fails closed',replacement.version===1&&replacement.id!==feature.id&&!(await page.$('.bundle-row')));
  await page.screenshot({path:'/downloads/ota-bundle-old-pin.png',fullPage:false});await page.goto(`${WEB}${P}/settings`,{waitUntil:'networkidle0'});await page.click(`a[href="${P}/ota/1/en?branch=feature-test&publicationId=${replacement.id}"]`);await page.waitForSelector('.bundle-row');check('fresh settings replacement link pins correct identity bytes',await page.$eval('.bundle-list',e=>e.textContent.includes('Replacement bytes'))&&await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),replacement.id));
  await page.screenshot({path:'/downloads/ota-bundle-new-pin.png',fullPage:false});await page.evaluate(({path,pin})=>{history.pushState({},'',path+'?branch=main&publicationId='+pin);dispatchEvent(new PopStateEvent('popstate'));},{path:`${P}/ota/1/en`,pin:pub.id});await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===50);
  const scopedReads=[];const captureScope=req=>{const url=new URL(req.url());if(url.pathname.startsWith(`/api${P}/ota/`))scopedReads.push(url.pathname+url.search);};page.on('request',captureScope);
  const navigateScope=(locale,params)=>page.evaluate(url=>{history.pushState({},'',url);dispatchEvent(new PopStateEvent('popstate'));},`${P}/ota/1/${locale}?${params}`);
  const ambiguousAlert='[name=bundleAmbiguousLink]';
  await navigateScope('en',new URLSearchParams([['branch','main'],['branch','feature-test'],['publicationId',pub.id]]));
  await page.waitForSelector(ambiguousAlert);
  check('repeated branch hides old rows, identity and read actions without an API call',scopedReads.length===0&&!(await page.$('.bundle-row,[name=bundleIdentity],[name=refreshBundle],[name=downloadBundle],.bundle-scope'))&&await page.$eval(ambiguousAlert,e=>e.getAttribute('role')==='alert'&&e.textContent.includes('Open a fresh Inspect link from Settings')));
  await page.setViewport({width:1280,height:900});await page.screenshot({path:'/downloads/ota-bundle-ambiguous-link-desktop.png',fullPage:false});
  await navigateScope('en',new URLSearchParams({branch:'main',publicationId:pub.id}));await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===50);
  check('valid exact link recovers from repeated branch in the same browser view',scopedReads.length===1&&!(await page.$(ambiguousAlert))&&await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),pub.id));
  await navigateScope('en',new URLSearchParams([['branch','main'],['publicationId',pub.id],['publicationId',pub.id]]));await page.waitForSelector(ambiguousAlert);
  await page.setViewport({width:390,height:844});
  check('even identical repeated pins show no bundle and make no API call',scopedReads.length===1&&!(await page.$('.bundle-row,[name=bundleIdentity],[name=refreshBundle]'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&await page.$eval('header a',e=>e.getAttribute('href')===location.pathname.split('/ota/')[0]+'/settings'));
  await page.screenshot({path:'/downloads/ota-bundle-ambiguous-link-mobile.png',fullPage:false});
  await navigateScope('en',new URLSearchParams({branch:'feature-test',publicationId:replacement.id}));await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('Replacement bytes'));
  scopedReads.length=0;
  await navigateScope('he',new URLSearchParams({branch:'main',publicationId:pub.id}));await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('שלום'));
  check('one navigation changing path and pin reads only the final complete scope',scopedReads.length===1&&scopedReads[0]===`/api${P}/ota/1/he?branch=main&publicationId=${pub.id}`);
  await navigateScope('en',new URLSearchParams({branch:'main',publicationId:pub.id}));await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===50);page.off('request',captureScope);
  await call(`${P}/import/en`,{entries:{key2:'Main version 2 published separately'}},token);
  const secondMain=await call(`${P}/ota/publish`,{},token);
  await call(`${P}/import/en`,{entries:{key2:'Main version 3 published separately',additional:'New in version 3'}},token);
  const thirdMain=await call(`${P}/ota/publish`,{},token);
  const pickerReads=[];const trackPicker=req=>{const {pathname,search}=new URL(req.url());if(pathname.startsWith(`/api${P}/ota`))pickerReads.push(pathname+search);};page.on('request',trackPicker);
  await page.setViewport({width:1280,height:900});
  await page.click('[name=loadBundleVersions]');await page.waitForSelector('[name=bundleVersionLinks]');
  const candidateLinks=await page.$$eval('[name=bundleVersionLinks] a',els=>els.map(e=>e.getAttribute('href')));
  const expectedLinks=[thirdMain,secondMain].map(p=>`${P}/ota/${p.version}/en?branch=main&publicationId=${p.id}`);
  check('version list reads metadata only and offers exact same-locale pins newest version first',JSON.stringify(candidateLinks)===JSON.stringify(expectedLinks)&&pickerReads.join()===`/api${P}/ota`&&await page.$eval('[name=bundleVersionsCount]',e=>e.textContent.includes('2 other retained versions'))&&await page.$eval('.bundle-list',e=>e.textContent.includes('Published 2')&&!e.textContent.includes('Main version 3 published separately')));
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'/downloads/ota-bundle-other-versions-desktop.png',fullPage:false});
  await setQuery('key2');
  const compare3='[name=compareBundleVersion][value="3"]';
  const compare2='[name=compareBundleVersion][value="2"]';
  const summary='[name=bundleComparisonStatus]';
  const clickCompare=async sel=>{
    await page.$eval(sel,e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForFunction(selector=>{const e=document.querySelector(selector),r=e?.getBoundingClientRect();return r&&!e.disabled&&e.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));},{},sel);
    await page.click(sel);
  };
  await clickCompare(compare3);
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('50 unchanged'),{},summary);
  check('comparison reads the exact other pin and counts all keys without replacing the filtered view',pickerReads.length===2&&pickerReads[1]===`/api${expectedLinks[0]}`&&await page.$eval(summary,e=>['From v1 to v3','1 added','0 removed','1 changed','50 unchanged'].every(t=>e.textContent.includes(t)))&&await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),pub.id)&&await page.$eval('[name=bundleSearch]',e=>e.value==='key2')&&!(await page.content()).includes('Main version 3 published separately'));
  await page.$eval(summary,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-retained-compare-desktop.png',fullPage:false});
  await prisma.otaPublication.delete({where:{id:secondMain.id}});
  await page.setViewport({width:390,height:844});await clickCompare(compare2);
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Could not compare with v2.'),{},summary);
  check('removed comparator never shows stale counts and preserves the open bundle on mobile',pickerReads.length===3&&pickerReads[2]===`/api${expectedLinks[1]}`&&await page.$eval(summary,e=>!e.querySelector('li')&&e.textContent.includes('The open bundle is unchanged.'))&&await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),pub.id)&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval(summary,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-retained-compare-mobile.png',fullPage:false});
  await clickCompare('[name=clearBundleComparison]');await page.waitForFunction(sel=>!document.querySelector(sel),{},summary);check('clear comparison discards status locally without another request',pickerReads.length===3&&!(await page.$(summary)));
  await page.click(`[name=bundleVersionLinks] a[href="${expectedLinks[0]}"]`);await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('Main version 3 published separately'));
  check('opening another pin reads only that exact bundle and resets the picker',pickerReads.length===4&&pickerReads[3]===`/api${expectedLinks[0]}`&&!(await page.$('[name=bundleVersionLinks]'))&&await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),thirdMain.id));page.off('request',trackPicker);
  await navigateScope('en',new URLSearchParams({branch:'main',publicationId:pub.id}));await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('Published 2'));
  const member=await call('/auth/signup',{email:'bundle-member@example.com',password:'pass1234',displayName:'Member'});await prisma.teamMember.create({data:{teamId:project.teamId,userId:member.user.id,role:'MEMBER'}});await page.evaluate(t=>localStorage.setItem('ol_token',t),member.accessToken);await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.bundle-row');check('ordinary project member can inspect existing publication',await page.$$eval('.bundle-row',r=>r.length===50));
  const outsider=await call('/auth/signup',{email:'bundle-outsider@example.com',password:'pass1234',displayName:'Outsider'});const denied=await fetch(`${API}${P}/ota/1/en?branch=main`,{headers:{Authorization:`Bearer ${outsider.accessToken}`}});check('live bundle API rejects unrelated account with404',denied.status===404);
  await prisma.otaPublication.delete({where:{id:pub.id}});
  await page.setViewport({width:390,height:844});await page.click('[name=loadBundleVersions]');await page.waitForSelector('[name=bundleVersionsMissing]');
  check('pruned current pin does not offer alternate URLs or replace already-loaded data',!(await page.$('[name=bundleVersionLinks]'))&&await page.$eval('.bundle-list',e=>e.textContent.includes('Published 2'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('.bundle-versions',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-bundle-other-versions-mobile.png',fullPage:false});
  await page.click('[name=refreshBundle]');await page.waitForSelector('[role=alert]');check('pruned or deleted version clears previous bytes on404',!(await page.$('.bundle-row')));
  check('bundle navigation refresh paging retry and denial cause no mutations',mutations.length===0);check('no bundle page runtime errors',!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d)));
  console.log(failures?'OTA BUNDLE BROWSER CHECKS FAILED':'ALL OTA BUNDLE BROWSER CHECKS PASSED');completed=true;process.exitCode=failures?1:0;
} catch(e){failures++;console.log(`FAIL suite aborted: ${e?.stack??e}`);process.exitCode=1;}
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
