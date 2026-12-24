// Real local browser -> OTA bundle -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync,mkdtempSync,readFileSync,readdirSync,rmSync } from 'node:fs';
import { isDeepStrictEqual } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { Prisma, PrismaClient } from '@prisma/client';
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
const downloadDir=mkdtempSync(join(tmpdir(),'ol-ota-comparison-download-'));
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
  const project=await call('/projects',{name:'Sync browser',slug:'sync-browser',locales:['en','he','fr']},token);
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
  await call(`${P}/import/en`,{entries:{key2:'Main version 3 published separately',...Object.fromEntries(Array.from({length:26},(_,n)=>[`release.${String(n).padStart(2,'0')}`,'Comparison-only fixture text']))}},token);
  await call(`${P}/import/fr`,{entries:{key0:'Bonjour'}},token);
  const thirdMain=await call(`${P}/ota/publish`,{},token);
  const pickerReads=[];const trackPicker=req=>{const {pathname,search}=new URL(req.url());if(pathname.startsWith(`/api${P}/ota`))pickerReads.push(pathname+search);};page.on('request',trackPicker);
  await page.setViewport({width:1280,height:900});
  await page.click('[name=loadBundleVersions]');await page.waitForSelector('[name=bundleVersionLinks]');
  const candidateLinks=await page.$$eval('[name=bundleVersionLinks] a',els=>els.map(e=>e.getAttribute('href')));
  const expectedLinks=[thirdMain,secondMain].map(p=>`${P}/ota/${p.version}/en?branch=main&publicationId=${p.id}`);
  check('version list reads metadata only and offers exact same-locale pins newest version first',JSON.stringify(candidateLinks)===JSON.stringify(expectedLinks)&&pickerReads.join()===`/api${P}/ota`&&await page.$eval('[name=bundleVersionsCount]',e=>e.textContent.includes('2 other retained versions'))&&await page.$eval('.bundle-list',e=>e.textContent.includes('Published 2')&&!e.textContent.includes('Main version 3 published separately')));
  await page.evaluate(()=>scrollTo(0,0));await page.screenshot({path:'/downloads/ota-bundle-other-versions-desktop.png',fullPage:false});
  const siblingDetails='[name=samePublicationLocales]',siblingLink='[name=inspectSamePublicationLocale]';
  const hasSiblingLocales=!!await page.$(siblingDetails);
  check('retained picker offers sibling locales for this exact publication after the metadata read',hasSiblingLocales);
  if(hasSiblingLocales){
    const beforeSibling=pickerReads.length;
    await page.$eval(siblingDetails+' summary',e=>e.scrollIntoView({block:'center'}));await page.click(siblingDetails+' summary');
    const sibling=await page.$eval(siblingLink,e=>({href:e.getAttribute('href'),target:e.target,rel:e.rel,text:e.textContent.trim()}));
    const hePath=`${P}/ota/1/he?branch=main&publicationId=${pub.id}`;
    check('sibling links list only other locales in the open pin and do not prefetch values',await page.$$eval(siblingLink,links=>links.length)===1&&
      sibling.href===hePath&&sibling.target==='_blank'&&sibling.rel==='noopener'&&sibling.text==='he'&&pickerReads.length===beforeSibling);
    await page.$eval(siblingDetails,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-same-publication-locales-desktop.png'});
    const localeTab=await browser.newPage();await localeTab.setViewport({width:390,height:844});const localeReads=[];
    localeTab.on('request',r=>{const u=new URL(r.url());if(u.pathname.startsWith(`/api${P}/ota`))localeReads.push(u.pathname+u.search);});
    try{
      await localeTab.goto(new URL(sibling.href,WEB).href,{waitUntil:'networkidle0'});await localeTab.waitForSelector('.bundle-row');
      check('sibling locale independently opens only the exact pinned bundle',isDeepStrictEqual(localeReads,[`/api${hePath}`])&&
        await localeTab.$eval('.bundle-list',e=>e.textContent.includes('שלום'))&&await page.$eval('.bundle-list',e=>e.textContent.includes('Published 2')));
      await localeTab.click('[name=loadBundleVersions]');await localeTab.waitForSelector(siblingDetails);
      await localeTab.$eval(siblingDetails+' summary',e=>e.scrollIntoView({block:'center'}));await localeTab.click(siblingDetails+' summary');
      check('mobile sibling link points back to the original exact pin without a comparison read',
        await localeTab.$eval(siblingLink,e=>e.getAttribute('href'))===`${P}/ota/1/en?branch=main&publicationId=${pub.id}`&&
        isDeepStrictEqual(localeReads,[`/api${hePath}`,`/api${P}/ota`])&&await localeTab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await localeTab.$eval(siblingDetails,e=>e.scrollIntoView({block:'center'}));await localeTab.screenshot({path:'/downloads/ota-same-publication-locales-mobile.png'});
      const siblingSearch='[name=samePublicationLocaleFilter]',siblingClear='[name=clearSamePublicationLocaleFilter]',siblingStatus='[name=samePublicationLocaleFilterStatus]';
      await localeTab.setViewport({width:1280,height:900});localeReads.length=0;
      const latestEn=`${P}/ota/${thirdMain.version}/en?branch=main&publicationId=${thirdMain.id}`;
      await localeTab.goto(`${WEB}${latestEn}`,{waitUntil:'networkidle0'});await localeTab.waitForSelector('.bundle-row');
      await localeTab.click('[name=loadBundleVersions]');await localeTab.waitForSelector(siblingDetails);
      await localeTab.$eval(siblingDetails+' summary',e=>e.scrollIntoView({block:'center'}));await localeTab.click(siblingDetails+' summary');
      const canFilterSiblings=!!await localeTab.$(siblingSearch);
      check('multiple locale links in the same retained pin have a local code filter',canFilterSiblings);
      if(canFilterSiblings){
        const latestFr=`${P}/ota/${thirdMain.version}/fr?branch=main&publicationId=${thirdMain.id}`;
        await localeTab.type(siblingSearch,' FR ');
        await localeTab.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('1 of 2'),{},siblingStatus);
        check('sibling filter ignores case and padding without changing the pin, version links or requests',
          isDeepStrictEqual(await localeTab.$$eval(siblingLink,els=>els.map(a=>a.getAttribute('href'))),[latestFr])&&
          await localeTab.$$eval('[name=bundleVersionLinks] a',els=>els.length)===2&&isDeepStrictEqual(localeReads,[`/api${latestEn}`,`/api${P}/ota`]));
        await localeTab.$eval(siblingSearch,e=>e.scrollIntoView({block:'center'}));await localeTab.screenshot({path:'/downloads/ota-sibling-locale-filter-desktop.png'});
        const localeInventory='[name=downloadSamePublicationLocaleInventory]',inventoryStatus='[name=samePublicationLocaleInventoryNotice]';
        const inventoryFile=join(downloadDir,'ota-publication-locales.json');
        const hasInventory=!!await localeTab.$(localeInventory);
        check('the retained publication offers a separate metadata-only locale inventory',hasInventory);
        const readInventory=async()=>{
          await localeTab.$eval(localeInventory,e=>e.scrollIntoView({block:'center'}));await localeTab.click(localeInventory);
          for(let tries=0;tries<100&&!existsSync(inventoryFile);tries++)await new Promise(r=>setTimeout(r,20));
          if(!existsSync(inventoryFile))throw new Error('locale inventory download did not finish');
          const payload=JSON.parse(readFileSync(inventoryFile,'utf8'));rmSync(inventoryFile);
          await localeTab.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Download requested'),{},inventoryStatus);
          return payload;
        };
        let inventory;
        if(hasInventory){
          const localeCdp=await localeTab.createCDPSession();await localeCdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir});
          inventory=await readInventory();
          check('locale inventory includes all listed codes and the exact pin despite the filter',isDeepStrictEqual(inventory,{schemaVersion:1,
            scope:'retained-ota-publication-locale-inventory',projectId:project.id,branch:'main',version:3,publicationId:thirdMain.id,activeLocale:'en',localeCount:3,locales:['en','fr','he']})&&
            isDeepStrictEqual(localeReads,[`/api${latestEn}`,`/api${P}/ota`]));
          await localeTab.$eval(localeInventory,e=>e.scrollIntoView({block:'center'}));await localeTab.screenshot({path:'/downloads/ota-publication-locale-inventory-desktop.png'});
        }

        await localeTab.setViewport({width:390,height:844});await localeTab.$eval(siblingSearch,e=>e.scrollIntoView({block:'center'}));
        await localeTab.$eval(siblingSearch,e=>e.select());await localeTab.type(siblingSearch,'zz');
        await localeTab.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('No other locale codes match'),{},siblingStatus);
        check('mobile no-match hides only the sibling links and announces how to recover',!(await localeTab.$(siblingLink))&&
          !!await localeTab.$('[name=bundleVersionLinks]')&&await localeTab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await localeTab.$eval(siblingSearch,e=>e.scrollIntoView({block:'center'}));await localeTab.screenshot({path:'/downloads/ota-sibling-locale-filter-mobile.png'});
        if(inventory){
          const unfiltered=await readInventory();
          check('a no-match filter still downloads the same complete locale inventory on mobile',isDeepStrictEqual(unfiltered,inventory)&&isDeepStrictEqual(localeReads,[`/api${latestEn}`,`/api${P}/ota`]));
          await localeTab.$eval(localeInventory,e=>e.scrollIntoView({block:'center'}));await localeTab.screenshot({path:'/downloads/ota-publication-locale-inventory-mobile.png'});
        }

        await localeTab.$eval(siblingClear,e=>e.scrollIntoView({block:'center'}));await localeTab.click(siblingClear);
        await localeTab.waitForFunction(sel=>document.querySelectorAll(sel).length===2,{},siblingLink);
        check('clearing the sibling locale filter restores all exact links and returns focus',
          await localeTab.$eval(siblingSearch,e=>e===document.activeElement&&e.value==='')&&isDeepStrictEqual(localeReads,[`/api${latestEn}`,`/api${P}/ota`]));
      }

      const latestFr=`${P}/ota/${thirdMain.version}/fr?branch=main&publicationId=${thirdMain.id}`;
      const absentLocaleVersions='[name=bundleVersionsWithoutCurrentLocale]',absentLocaleGroup='[name=bundleVersionWithoutCurrentLocale]',otherLocaleVersionLink='[name=inspectOtherLocaleVersion]';
      localeReads.length=0;await localeTab.setViewport({width:1280,height:900});
      await localeTab.goto(`${WEB}${latestFr}`,{waitUntil:'networkidle0'});await localeTab.waitForSelector('.bundle-row');
      await localeTab.click('[name=loadBundleVersions]');await localeTab.waitForSelector('[name=bundleVersionsEmpty]');
      const canBrowseOtherLocales=!!await localeTab.$(absentLocaleVersions);
      check('the retained picker lists other branch versions that do not list the open locale',canBrowseOtherLocales);
      if(canBrowseOtherLocales){
        const exactHref=(p,code)=>`${P}/ota/${p.version}/${code}?branch=main&publicationId=${p.id}`;
        const expected=[secondMain,pub].flatMap(p=>['en','he'].map(code=>exactHref(p,code)));
        const clickSummary=async sel=>{await localeTab.$eval(sel,e=>e.scrollIntoView({block:'center'}));await localeTab.click(sel);};
        await clickSummary(`${absentLocaleVersions} > summary`);
        const alternatePublished=`${absentLocaleGroup} > summary time[name=bundleOtherLocaleVersionPublished]`;
        check('collapsed alternate locale versions show their own exact publication times without another read',
          isDeepStrictEqual(await localeTab.$$eval(alternatePublished,els=>els.map(e=>[e.getAttribute('datetime'),!!e.textContent.trim(),!e.closest('details').open])),
            [[secondMain.createdAt,true,true],[pub.createdAt,true,true]])&&isDeepStrictEqual(localeReads,[`/api${latestFr}`,`/api${P}/ota`]));
        await clickSummary(`${absentLocaleGroup}[data-version="2"] > summary`);
        check('other-locale version links are newest first and keep exact pins without reading any other bundle',
          isDeepStrictEqual(await localeTab.$$eval(otherLocaleVersionLink,els=>els.map(e=>e.getAttribute('href'))),expected)&&
          await localeTab.$$eval(otherLocaleVersionLink,els=>els.every(e=>e.target==='_blank'&&e.rel==='noopener'))&&
          isDeepStrictEqual(localeReads,[`/api${latestFr}`,`/api${P}/ota`])&&!(await localeTab.$('[name=compareBundleVersion]')));
        await localeTab.$eval(absentLocaleVersions,e=>e.scrollIntoView({block:'center'}));await localeTab.screenshot({path:'/downloads/ota-alternate-version-dates-desktop.png'});
        await localeTab.setViewport({width:390,height:844});await clickSummary(`${absentLocaleGroup}[data-version="2"] > summary`);
        await clickSummary(`${absentLocaleGroup}[data-version="1"] > summary`);
        check('mobile can browse a different retained version with no change to the open locale',
          await localeTab.$eval(`${absentLocaleGroup}[data-version="1"]`,e=>e.open)&&await localeTab.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&
          await localeTab.$eval('.bundle-list',e=>e.textContent.includes('Bonjour'))&&isDeepStrictEqual(localeReads,[`/api${latestFr}`,`/api${P}/ota`]));
        await localeTab.$eval(absentLocaleVersions,e=>e.scrollIntoView({block:'center'}));await localeTab.screenshot({path:'/downloads/ota-alternate-version-dates-mobile.png'});
        await localeTab.goto(new URL(expected[0],WEB).href,{waitUntil:'networkidle0'});await localeTab.waitForSelector('.bundle-row');
        check('following an alternate-locale version link independently reads only that pinned version and locale',
          isDeepStrictEqual(localeReads,[`/api${latestFr}`,`/api${P}/ota`,`/api${expected[0]}`])&&await localeTab.$eval('.bundle-list',e=>e.textContent.includes('Main version 2 published separately')));
      }
    }finally{await localeTab.close();}
  }

  await setQuery('key2');
  const compare3='[name=compareBundleVersion][value="3"]';
  const compare2='[name=compareBundleVersion][value="2"]';
  const summary='[name=bundleComparisonStatus]';
  const clickCompare=async sel=>{
    await page.$eval(sel,e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForFunction(selector=>{const e=document.querySelector(selector),r=e?.getBoundingClientRect();return r&&!e.disabled&&e.getAttribute('aria-disabled')!=='true'&&e.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));},{},sel);
    await page.click(sel);
  };
  const manualRetry='[name=retryManualBundleComparison]';
  const manualProgress='[name=manualBundleComparisonProgress]';
  const liveManual=await page.$(manualProgress);
  const manualTarget=`/api${expectedLinks[0]}`;
  await page.setRequestInterception(true);
  let manualAttempts=0;
  let releaseManualFailure;const manualFailureGate=new Promise(resolve=>releaseManualFailure=resolve);
  const failManualOnce=async req=>{
    const url=new URL(req.url());
    if(url.pathname+url.search!==manualTarget||++manualAttempts!==1)return req.continue();
    await manualFailureGate;
    return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-manual-target-error'})});
  };
  page.on('request',failManualOnce);
  await page.focus(compare3);await page.keyboard.press('Enter');
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Reading v3'),{},summary);
  check('manual comparison keeps one pre-existing polite live region while the exact read runs',!!liveManual&&
    await page.evaluate((el,sel,result)=>el===document.querySelector(sel)&&el.getAttribute('role')==='status'&&
      el.getAttribute('aria-atomic')==='true'&&el.textContent.includes('Comparing v1 to v3')&&!document.querySelector(result).hasAttribute('role'),liveManual,manualProgress,summary));
  await page.keyboard.press('Enter');await page.keyboard.press('Space');await page.$eval(compare2,e=>e.click());
  check('initial manual Compare remains focused and unavailable without starting duplicate or other-target reads',
    await page.$eval(compare3,e=>e===e.ownerDocument.activeElement&&!e.disabled&&e.getAttribute('aria-disabled')==='true')&&
    await page.$eval(compare2,e=>!e.disabled&&e.getAttribute('aria-disabled')==='true')&&manualAttempts===1&&
    isDeepStrictEqual(pickerReads,[`/api${P}/ota`,manualTarget]));
  if(await page.$eval(compare3,e=>e.getAttribute('aria-disabled')==='true')){
    await page.$eval(compare3,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-manual-keyboard-pending-desktop.png',fullPage:false});
  }
  if(liveManual){
    await page.$eval(summary,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-manual-progress-pending-desktop.png',fullPage:false});
  }
  releaseManualFailure();
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Could not compare with v3.'),{},summary);
  if(liveManual)check('manual failure updates the same live region with retry guidance',
    await page.evaluate((el,sel)=>el===document.querySelector(sel)&&el.textContent.includes('Could not compare with v3')&&el.textContent.includes('Retry'),liveManual,manualProgress));
  check('manual Compare retains keyboard focus and becomes available after the delayed read fails',
    await page.$eval(compare3,e=>e===e.ownerDocument.activeElement&&!e.disabled&&e.getAttribute('aria-disabled')!=='true')&&
    !await page.$eval(compare2,e=>e.disabled||e.getAttribute('aria-disabled')==='true')&&manualAttempts===1);
  if(await page.$eval(compare3,e=>e===e.ownerDocument.activeElement)){
    await page.setViewport({width:390,height:844});await page.$eval(compare3,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-manual-keyboard-failure-mobile.png',fullPage:false});
    await page.setViewport({width:1280,height:900});
  }
  const canRetryManual=!!await page.$(manualRetry);
  check('manual comparison failure offers an exact retry without changing the open bundle',canRetryManual&&
    isDeepStrictEqual(pickerReads,[`/api${P}/ota`,manualTarget])&&!(await page.$('[name=downloadBundleComparisonSummary],[name=manualBundleFlatComparison]'))&&
    await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),pub.id)&&!(await page.content()).includes('private-manual-target-error'));
  if(canRetryManual){
    await page.select('[name=bundleOtherVersionFilter]',`${secondMain.id}:2`);
    await page.waitForSelector('[name=bundleOtherVersionMatch]');
    await page.$eval(summary,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-manual-exact-retry-desktop.png',fullPage:false});
    await page.setViewport({width:390,height:844});
    await page.focus(manualRetry);await page.keyboard.press('Enter');
    await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('50 unchanged'),{},summary);
    check('manual retry rereads only the failed pin even when the picker shows a different version',manualAttempts===2&&
      isDeepStrictEqual(pickerReads,[`/api${P}/ota`,manualTarget,manualTarget])&&!(await page.$(manualRetry))&&
      await page.$eval(summary,e=>e===e.ownerDocument.activeElement&&['From v1 to v3','26 added','0 removed','1 changed','50 unchanged'].every(t=>e.textContent.includes(t)))&&
      await page.$eval('[name=bundleOtherVersionFilter]',(e,id)=>e.value===`${id}:2`,secondMain.id)&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.$eval(summary,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-manual-exact-retry-mobile.png',fullPage:false});
    if(liveManual){
      check('manual retry updates that existing live region with the ready direction',
        await page.evaluate((el,sel)=>el===document.querySelector(sel)&&el.textContent.includes('Comparison ready: v1 to v3.'),liveManual,manualProgress));
      await page.screenshot({path:'/downloads/ota-manual-progress-ready-mobile.png',fullPage:false});
    }
    await page.setViewport({width:1280,height:900});
    await clickCompare('[name=clearBundleOtherVersionFilter]');
  }else{
    await clickCompare(compare3);
    await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('50 unchanged'),{},summary);
  }
  page.off('request',failManualOnce);await page.setRequestInterception(false);
  pickerReads.splice(1,1); // Remaining assertions use the successful read as their baseline.
  check('comparison reads the exact other pin and counts all keys without replacing the filtered view',pickerReads.length===2&&pickerReads[1]===`/api${expectedLinks[0]}`&&await page.$eval(summary,e=>['From v1 to v3','26 added','0 removed','1 changed','50 unchanged'].every(t=>e.textContent.includes(t)))&&await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),pub.id)&&await page.$eval('[name=bundleSearch]',e=>e.value==='key2')&&!(await page.content()).includes('Main version 3 published separately'));
  await page.$eval(summary,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-retained-compare-desktop.png',fullPage:false});
  check('manual comparison result stays after the retained choices where it was started',await page.evaluate(()=>{
    const rows=document.querySelector('[name=bundleVersionLinks]'),result=document.querySelector('[name=bundleComparisonStatus]');
    return document.querySelectorAll('[name=bundleComparisonStatus]').length===1&&!!(rows.compareDocumentPosition(result)&Node.DOCUMENT_POSITION_FOLLOWING);
  }));
  await page.$eval('[name=bundleVersionLinks]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-62));
  await page.screenshot({path:'/downloads/ota-manual-comparison-position-desktop.png',fullPage:false});
  const inspectPair='[name=bundleComparisonInspectPair]',inspectFrom='[name=inspectBundleComparisonFrom]',inspectTo='[name=inspectBundleComparisonTo]';
  const readInspectPair=async()=>page.$$eval(`${inspectFrom},${inspectTo}`,links=>links.map(e=>[e.textContent.trim(),e.getAttribute('href'),e.target,e.rel]));
  const inspectTimes=async()=>page.$$eval(`${inspectPair} time`,times=>times.map(e=>[e.getAttribute('datetime'),e.textContent.trim()]));
  const forwardTimes=await inspectTimes();
  check('each exact Inspect link carries the matching retained publication time',
    isDeepStrictEqual(forwardTimes.map(t=>t[0]),[pub.createdAt,thirdMain.createdAt])&&forwardTimes.every(t=>t[1].includes('GMT'))&&pickerReads.length===2);
  const inspectForward=await readInspectPair();
  const expectedFrom=`${P}/ota/1/en?branch=main&publicationId=${pub.id}`;
  check('manual comparison exposes both exact individual Inspect links without reading either',isDeepStrictEqual(inspectForward,[
    ['Inspect From v1 (new tab)',expectedFrom,'_blank','noopener'],['Inspect To v3 (new tab)',expectedLinks[0],'_blank','noopener']])&&pickerReads.length===2);
  if(inspectForward.length===2){
    await page.$eval(inspectPair,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-inspect-pair-desktop.png',fullPage:false});
    if(forwardTimes.length===2)await page.screenshot({path:'/downloads/ota-comparison-inspect-times-desktop.png',fullPage:false});
  }
  const pinDetails='[name=bundleComparisonPins]',pinRows=()=>page.$$eval(`${pinDetails} dl>div`,rows=>rows.map(row=>[row.querySelector('dt')?.textContent.trim(),row.querySelector('code')?.textContent.trim()]));
  const hasPinDetails=!!await page.$(pinDetails);
  check('ready OTA comparison offers exact pin details closed by default',hasPinDetails&&await page.$eval(pinDetails,e=>!e.open)&&pickerReads.length===2);
  if(hasPinDetails){
    await page.$eval(pinDetails,e=>e.querySelector('summary').click());
    check('expanded pin details name the exact From and To IDs without a request',
      isDeepStrictEqual(await pinRows(),[['From v1',pub.id],['To v3',thirdMain.id]])&&pickerReads.length===2);
    await page.$eval(pinDetails,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-pin-details-desktop.png',fullPage:false});
  }
  const versionFilter='[name=bundleOtherVersionFilter]',clearVersion='[name=clearBundleOtherVersionFilter]';
  await page.select(versionFilter,`${secondMain.id}:2`);await page.waitForSelector('[name=bundleOtherVersionMatch]');
  check('picker filter shows the selected exact pin and leaves the active v3 comparison and reads unchanged',
    await page.$$eval('[name=bundleVersionLinks] a',links=>links.map(e=>e.getAttribute('href')).join())===expectedLinks[1]&&
    await page.$eval(summary,e=>e.textContent.includes('From v1 to v3'))&&pickerReads.length===2);
  await page.$eval(versionFilter,e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-75));
  await page.screenshot({path:'/downloads/ota-retained-version-filter-desktop.png',fullPage:false});
  await clickCompare(clearVersion);await page.waitForFunction(()=>document.querySelectorAll('[name=bundleVersionLinks] a').length===2);
  const toggleKeys='[name=toggleBundleComparisonKeys]';
  const changeFilter='[name=bundleComparisonFilter]';
  const detailCount='[name=bundleComparisonKeyCount]';
  await clickCompare(toggleKeys);
  await page.waitForFunction(()=>document.querySelectorAll('.bundle-comparison-key').length===25);
  check('change list shows key names and types only, with 25 rows on the first page',await page.$eval(detailCount,e=>e.textContent.includes('27 of 27'))&&await page.$eval('.bundle-comparison-key',e=>e.querySelector('code').textContent==='key2'&&e.textContent.includes('Changed text'))&&!(await page.content()).includes('Comparison-only fixture text')&&pickerReads.length===2);
  await clickCompare('[name=nextBundleComparisonPage]');
  await page.waitForFunction(()=>document.querySelectorAll('.bundle-comparison-key').length===2);
  check('second comparison page retains remaining exact key names and makes no read',await page.$$eval('.bundle-comparison-key code',els=>els.map(e=>e.textContent).join(',')==='release.24,release.25')&&await page.$eval('[name=nextBundleComparisonPage]',e=>e.disabled)&&pickerReads.length===2);
  await page.$eval(detailCount,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-compare-keys-page-two-desktop.png',fullPage:false});
  const comparisonDownload='[name=downloadBundleComparisonKeys]';
  const comparisonNotice='[name=bundleComparisonExportNotice]';
  const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir});
  const reportFile=join(downloadDir,'ota-comparison-keys.json');
  const readReport=async(file=reportFile)=>{
    for(let n=0;n<100&&!existsSync(file);n++)await new Promise(resolve=>setTimeout(resolve,20));
    if(!existsSync(file))throw new Error('comparison download did not finish');
    const data=JSON.parse(readFileSync(file,'utf8'));rmSync(file);return data;
  };
  await clickCompare(comparisonDownload);const allReport=await readReport();await page.waitForSelector(comparisonNotice);
  const reportContext={schemaVersion:1,scope:'filtered-retained-ota-comparison-keys',projectId:project.id,branch:'main',locale:'en',
    from:{version:1,publicationId:pub.id},to:{version:3,publicationId:thirdMain.id},totalCounts:{added:26,removed:0,changed:1,unchanged:50}};
  const allChanges=[{key:'key2',kind:'changed'},...Array.from({length:26},(_,n)=>({key:`release.${String(n).padStart(2,'0')}`,kind:'added'}))];
  check('actual comparison file includes all 27 changes from page two, with exact pins and no translation values',isDeepStrictEqual(allReport,{...reportContext,changeType:'all',matchCount:27,changes:allChanges})&&pickerReads.length===2&&await page.$eval(comparisonNotice,e=>e.textContent.includes('27 keys')));
  const copyComparisonKeys='[name=copyBundleComparisonKeys]',copyKeysStatus='[name=bundleComparisonKeysCopyNotice]';
  const hasCopyComparisonKeys=!!await page.$(copyComparisonKeys);
  check('changed-key list offers a copy action for matching key names',hasCopyComparisonKeys);
  if(hasCopyComparisonKeys){
    await browser.defaultBrowserContext().overridePermissions(WEB,['clipboard-read','clipboard-sanitized-write']);await page.bringToFront();
    await clickCompare(copyComparisonKeys);
    await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('27 key names'),{},copyKeysStatus);
    check('copy from page two writes all 27 literal names only and makes no request',
      isDeepStrictEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),allChanges.map(row=>row.key))&&pickerReads.length===2&&
      await page.$eval('[name=bundleComparisonPageStatus]',e=>e.textContent.trim()==='Page 2 of 2'));
    await page.$eval(copyComparisonKeys,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-copy-keys-desktop.png',fullPage:false});
    check('copy replaces download feedback in one stable key actions status',!(await page.$(comparisonNotice))&&
      await page.$eval(copyKeysStatus,e=>e.parentElement.getAttribute('name')==='bundleComparisonKeyActionStatus'&&e.parentElement.getAttribute('role')==='status'));
    await page.screenshot({path:'/downloads/ota-comparison-copy-feedback-desktop.png',fullPage:false});
  }
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-compare-export-desktop.png',fullPage:false});
  const sortCompareKeys='[name=bundleComparisonKeyOrder]';
  const groupedSortExists=!!await page.$(sortCompareKeys);
  check('changed key list offers name and change-type order',groupedSortExists&&
    await page.$eval(sortCompareKeys,e=>e.value==='name'&&Array.from(e.options,o=>o.value).join()==='name,type'));
  if(groupedSortExists){
    await page.select(sortCompareKeys,'type');
    await page.waitForFunction(()=>document.querySelector('.bundle-comparison-key code')?.textContent==='release.00');
    check('grouped change types restart paging but leave the open search, counts and pins alone',
      await page.$$eval('.bundle-comparison-key code',es=>es.length===25&&es[24].textContent==='release.24')&&
      await page.$eval('[name=previousBundleComparisonPage]',e=>e.disabled)&&await page.$eval(detailCount,e=>e.textContent.startsWith('27 of 27'))&&
      await page.$eval('[name=bundleSearch]',e=>e.value==='key2')&&await page.$eval(summary,e=>e.textContent.includes('From v1 to v3'))&&pickerReads.length===2);
    const groupHeadings='[name=bundleComparisonGroupHeading]';
    check('grouped page one has only a heading for the type on that page',await page.$$eval(groupHeadings,els=>
      els.map(e=>e.textContent.trim()).join() === 'Added keys'&&els.every(e=>e.tagName==='H2')));
    await page.$eval(sortCompareKeys,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-group-labels-desktop.png',fullPage:false});
    await page.setViewport({width:390,height:844});await clickCompare('[name=nextBundleComparisonPage]');
    await page.waitForFunction(()=>document.querySelectorAll('.bundle-comparison-key').length===2);
    check('page two continues the added group before the changed key',await page.$$eval('.bundle-comparison-key',es=>
      es[0].textContent.includes('release.25')&&es[0].textContent.includes('Added')&&es[1].textContent.includes('key2')&&es[1].textContent.includes('Changed text'))&&
      await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    check('grouped page two marks the continued group and the start of the next group',await page.$$eval(groupHeadings,els=>
      els.map(e=>e.textContent.trim()).join('|') === 'Added keys (continued)|Changed keys'));
    await page.$eval(await page.$(groupHeadings)?groupHeadings:detailCount,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-group-labels-mobile.png',fullPage:false});
    const groupJump='[name=bundleComparisonGroupJump]';
    const hasGroupJumps=!!await page.$(groupJump);
    check('group page jumps name only available groups and their first pages',hasGroupJumps&&
      await page.$$eval(groupJump,els=>els.map(e=>e.textContent.trim()).join('|')==='Added: page 1|Changed: page 2'));
    if(hasGroupJumps){
      const jumpAdded=`${groupJump}[value=added]`,jumpChanged=`${groupJump}[value=changed]`;
      await page.setViewport({width:1280,height:900});await clickCompare(jumpAdded);
      await page.waitForFunction(()=>document.querySelector('.bundle-comparison-key code')?.textContent==='release.00');
      check('the added jump returns to the first group page without altering counts or fetching',
        await page.$eval(jumpAdded,e=>e.getAttribute('aria-current')==='page')&&pickerReads.length===2&&
        await page.$eval(detailCount,e=>e.textContent.startsWith('27 of 27')));
      await page.$eval(jumpAdded,e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:'/downloads/ota-comparison-group-jump-desktop.png',fullPage:false});
      await page.setViewport({width:390,height:844});await page.focus(jumpChanged);await page.keyboard.press('Enter');
      await page.waitForFunction(()=>document.querySelector('.bundle-comparison-key code')?.textContent==='release.25');
      check('the changed jump retains keyboard focus and moves to its exact page locally',
        await page.$eval(jumpChanged,e=>e===document.activeElement&&e.getAttribute('aria-current')==='page')&&
        await page.$eval('[name=bundleComparisonPageStatus]',e=>e.textContent.trim()==='Page 2 of 2'&&e.getAttribute('role')==='status')&&
        await page.$$eval(groupHeadings,es=>es.at(-1)?.textContent.trim()==='Changed keys')&&pickerReads.length===2);
      await page.$eval(jumpChanged,e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:'/downloads/ota-comparison-group-jump-mobile.png',fullPage:false});
      await page.select(changeFilter,'added');await page.waitForFunction(sel=>!document.querySelector(sel),{},groupJump);
      check('narrowing to one type hides redundant jumps without changing the grouped view',await page.$eval(sortCompareKeys,e=>e.value==='type')&&
        await page.$eval(detailCount,e=>e.textContent.startsWith('26 of 27'))&&pickerReads.length===2);
      await page.select(changeFilter,'all');
    }
    await clickCompare(comparisonDownload);const groupedReport=await readReport();
    check('visual order never changes exported name order or scope',isDeepStrictEqual(groupedReport,allReport)&&pickerReads.length===2);
    await clickCompare('[name=resetBundleComparisonKeyView]');
    await page.waitForFunction(()=>document.querySelector('.bundle-comparison-key code')?.textContent==='key2');
    check('reset restores default name order on page one',await page.$eval(sortCompareKeys,e=>e.value==='name')&&
      await page.$eval('[name=previousBundleComparisonPage]',e=>e.disabled)&&!(await page.$(groupHeadings))&&pickerReads.length===2);
  }
  await page.setViewport({width:390,height:844});
  await page.select(changeFilter,'removed');await page.waitForSelector('[name=emptyBundleComparisonFilter]');
  check('empty removed filter is specific and has no paging controls',await page.$eval(detailCount,e=>e.textContent.includes('0 of 27'))&&!(await page.$('[name=nextBundleComparisonPage]')));
  await page.evaluate(()=>ng.getComponent(document.querySelector('ol-ota-bundle')).downloadComparisonKeys());
  check('empty comparison filter disables download and drops stale feedback',await page.$eval(comparisonDownload,e=>e.disabled)&&!(await page.$(comparisonNotice))&&readdirSync(downloadDir).length===0);
  await page.select(changeFilter,'changed');await page.waitForFunction(()=>document.querySelectorAll('.bundle-comparison-key').length===1);
  check('mobile changed-text filter resets the page and does not change open-bundle search',await page.$eval(detailCount,e=>e.textContent.includes('1 of 27'))&&await page.$eval('.bundle-comparison-key code',e=>e.textContent==='key2')&&await page.$eval('[name=bundleSearch]',e=>e.value==='key2')&&pickerReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-compare-keys-filter-mobile.png',fullPage:false});
  await clickCompare(comparisonDownload);const changedReport=await readReport();
  check('actual filtered mobile file contains only the changed key with full comparison totals',isDeepStrictEqual(changedReport,{...reportContext,changeType:'changed',matchCount:1,changes:[{key:'key2',kind:'changed'}]})&&pickerReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-compare-export-mobile.png',fullPage:false});
  const compareQuery='[name=bundleComparisonQuery]';
  const setCompareQuery=async text=>page.$eval(compareQuery,(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},text);
  await page.setViewport({width:1280,height:900});await page.select(changeFilter,'added');await setCompareQuery('RELEASE.2');
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.startsWith('6 of 27'),{},detailCount);
  check('comparison key search matches case-insensitive literal names without affecting the open search',pickerReads.length===2&&await page.$$eval('.bundle-comparison-key code',es=>es.map(e=>e.textContent).join(',')==='release.20,release.21,release.22,release.23,release.24,release.25')&&await page.$eval('[name=bundleSearch]',e=>e.value==='key2'));
  await clickCompare(comparisonDownload);const searchedComparison=await readReport();
  check('actual search-scoped comparison file marks search but contains only the six matching names, not the query',isDeepStrictEqual(searchedComparison,{...reportContext,changeType:'added',keyNameSearch:true,matchCount:6,changes:allChanges.slice(-6)})&&pickerReads.length===2);
  if(hasCopyComparisonKeys){
    await page.setViewport({width:390,height:844});
    const oldCopyCleared=await page.$eval(copyKeysStatus,e=>!e.textContent.trim());
    await clickCompare(copyComparisonKeys);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('6 key names'),{},copyKeysStatus);
    check('mobile copy respects change type and search without copying the query, IDs or values',oldCopyCleared&&
      isDeepStrictEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),allChanges.slice(-6).map(row=>row.key))&&
      pickerReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.$eval(copyComparisonKeys,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-copy-keys-mobile.png',fullPage:false});
    await page.setViewport({width:1280,height:900});
  }
  await page.$eval(compareQuery,e=>e.scrollIntoView({block:'center'}));await page.evaluate(()=>scrollBy(0,65));await page.screenshot({path:'/downloads/ota-compare-key-search-desktop.png',fullPage:false});
  await page.setViewport({width:390,height:844});await setCompareQuery('Comparison-only fixture text');
  await page.waitForSelector('[name=emptyBundleComparisonFilter]');
  check('comparison cannot search translation values and disables empty download',await page.$eval('[name=emptyBundleComparisonFilter]',e=>e.textContent.includes('No key names match'))&&await page.$eval(comparisonDownload,e=>e.disabled)&&!(await page.$(comparisonNotice))&&pickerReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-compare-key-search-empty-mobile.png',fullPage:false});
  if(hasCopyComparisonKeys)check('no-match view disables copying and clears the previous copy status',
    await page.$eval(copyComparisonKeys,e=>e.getAttribute('aria-disabled')==='true')&&await page.$eval(copyKeysStatus,e=>!e.textContent.trim()));
  const resetCompareKeys='[name=resetBundleComparisonKeyView]';
  const resetKeyViewExists=!!await page.$(resetCompareKeys);
  check('an empty comparison key view offers a reset without disabling the open bundle',resetKeyViewExists&&
    await page.$eval(resetCompareKeys,e=>e.getAttribute('aria-disabled')!=='true')&&await page.$eval('[name=bundleSearch]',e=>e.value==='key2'));
  if(resetKeyViewExists){
    await page.$eval(resetCompareKeys,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-key-reset-before-mobile.png',fullPage:false});
    await page.focus(resetCompareKeys);await page.keyboard.press('Enter');
    await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.startsWith('27 of 27'),{},detailCount);
    check('reset clears both comparison key controls, restores page one and preserves the pinned comparison',
      await page.$eval(resetCompareKeys,e=>e===document.activeElement&&e.getAttribute('aria-disabled')==='true')&&
      await page.$eval(compareQuery,e=>e.value==='')&&await page.$eval(changeFilter,e=>e.value==='all')&&
      await page.$eval('.bundle-comparison-key code',e=>e.textContent==='key2')&&await page.$eval('[name=previousBundleComparisonPage]',e=>e.disabled)&&
      await page.$eval('[name=bundleSearch]',e=>e.value==='key2')&&await page.$eval(summary,e=>e.textContent.includes('From v1 to v3'))&&pickerReads.length===2);
    await page.setViewport({width:1280,height:900});await page.$eval(resetCompareKeys,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-key-reset-after-desktop.png',fullPage:false});
    await clickCompare(comparisonDownload);const resetReport=await readReport();
    check('after reset the download again includes all names and no search flag',isDeepStrictEqual(resetReport,allReport)&&pickerReads.length===2);
    await page.setViewport({width:390,height:844});await page.select(changeFilter,'added');await setCompareQuery('Comparison-only fixture text');
    await page.waitForSelector('[name=emptyBundleComparisonFilter]');
  }
  await clickCompare('[name=clearBundleComparisonQuery]');await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.startsWith('26 of 27'),{},detailCount);
  check('clear comparison query keeps its added category without any additional read',await page.$eval(changeFilter,e=>e.value==='added')&&pickerReads.length===2);
  const localeDisclosure='[name=bundleComparisonOtherLocales]',localeLink='[name=bundleComparisonLocaleLink]';
  const coveragePair='[name=bundleComparisonLocaleCoveragePair]',coverageActive='[name=bundleComparisonLocaleCoverageActive]';
  const fromOnlyLocale='[name=bundleComparisonFromOnlyLocales]',toOnlyLocale='[name=bundleComparisonToOnlyLocales]';
  const localeCoverageDownload='[name=downloadBundleComparisonLocaleCoverage]',localeCoverageNotice='[name=bundleComparisonLocaleCoverageNotice]';
  const localeFilter='[name=bundleComparisonLocaleFilter]',localeFilterEmpty='[name=bundleComparisonLocaleFilterEmpty]';
  const clearLocaleFilter='[name=clearBundleComparisonLocaleFilter]';
  const setLocaleFilter=async value=>page.$eval(localeFilter,(e,text)=>{e.value=text;e.dispatchEvent(new Event('input',{bubbles:true}));},value);
  const localeCoverageFile=join(downloadDir,'ota-comparison-locale-coverage.json');
  const expectedCoverage={schemaVersion:1,scope:'retained-ota-comparison-locale-coverage',projectId:project.id,branch:'main',
    from:{version:1,publicationId:pub.id},to:{version:3,publicationId:thirdMain.id},sharedLocales:['en','he'],fromOnlyLocales:[],toOnlyLocales:['fr']};
  const localeLinkExists=!!await page.$(localeDisclosure);
  check('ready comparison offers another locale only when both exact publications list it',localeLinkExists&&
    await page.$$eval(localeLink,es=>es.map(e=>e.textContent.trim()).join()==='he')&&pickerReads.length===2);
  if(localeLinkExists){
    await page.setViewport({width:1280,height:900});await page.$eval(localeDisclosure,d=>d.querySelector('summary').click());
    check('locale coverage identifies the exact displayed versions and the active shared locale',
      await page.$$eval(coveragePair,es=>es.length===1&&es[0].textContent.includes('From v1 to v3'))&&
      await page.$$eval(coverageActive,es=>es.length===1&&es[0].querySelector('code')?.textContent==='en')&&pickerReads.length===2);
    if(await page.$(coveragePair)){
      await page.$eval(localeDisclosure,e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-85));
      await page.screenshot({path:'/downloads/ota-locale-coverage-active-desktop.png',fullPage:false});
    }
    const alt=await page.$eval(localeLink,e=>({href:e.getAttribute('href'),target:e.target,rel:e.rel}));
    const heSource=`${P}/ota/1/he?branch=main&publicationId=${pub.id}`,heTarget=`${P}/ota/3/he?branch=main&publicationId=${thirdMain.id}`;
    check('other-locale link keeps exact pins, direction and flat mode without reading that locale',
      alt.href===`${heSource}&compareTo=${thirdMain.id}&compareMode=flat`&&alt.target==='_blank'&&alt.rel==='noopener'&&pickerReads.length===2);
    check('only the newer exact publication lists fr and no comparison link is offered for it',
      await page.$$eval(toOnlyLocale,es=>es.length===1&&es[0].textContent.includes('To (v3)')&&es[0].querySelector('code')?.textContent==='fr')&&
      !(await page.$(fromOnlyLocale))&&await page.$$eval(localeLink,es=>es.map(e=>e.textContent.trim()).join()==='he')&&pickerReads.length===2);
    const hasLocaleFilter=!!await page.$(localeFilter);
    check('locale coverage has a local code filter',hasLocaleFilter);
    if(hasLocaleFilter){
      await setLocaleFilter('missing-code');await page.waitForSelector(localeFilterEmpty,{visible:true});
      check('unmatched locale filter hides links and side-only entries without changing totals or reading',
        !(await page.$(`${localeLink},${toOnlyLocale},${fromOnlyLocale}`))&&pickerReads.length===2&&
        await page.$eval('[name=bundleComparisonLocaleCoverageCounts]',e=>e.textContent.includes('Listed for both: 2. From only: 0. To only: 1.')));
      const canClearLocaleFilter=!!await page.$(clearLocaleFilter);
      check('no-match locale coverage offers a dedicated clear control',canClearLocaleFilter);
      if(canClearLocaleFilter){
        await page.$eval(localeDisclosure,e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-85));
        await page.screenshot({path:'/downloads/ota-locale-coverage-clear-desktop.png',fullPage:false});
        await page.focus(localeFilter);await page.keyboard.press('Tab');
        const clearFocused=await page.$eval(clearLocaleFilter,e=>e===e.ownerDocument.activeElement);
        await page.keyboard.press('Enter');await page.waitForSelector(toOnlyLocale);
        check('keyboard clear restores the coverage lists and returns focus to the same filter',clearFocused&&
          await page.$eval(localeFilter,e=>e.value===''&&e===e.ownerDocument.activeElement)&&
          await page.$eval(clearLocaleFilter,e=>e.disabled)&&await page.$eval(localeFilterEmpty,e=>!e.textContent.trim()&&e.getAttribute('role')==='status')&&
          await page.$eval(localeLink,e=>e.textContent.trim()==='he')&&pickerReads.length===2);
      }
      await setLocaleFilter('F');await page.waitForSelector(toOnlyLocale);
      check('locale code filter ignores case and does not turn a one-sided locale into a link',!(await page.$(localeLink))&&
        await page.$eval(toOnlyLocale,e=>e.querySelector('code')?.textContent==='fr')&&pickerReads.length===2);
      await page.$eval(localeDisclosure,e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-85));
      await page.screenshot({path:'/downloads/ota-locale-coverage-filter-desktop.png',fullPage:false});
    }
    const hasLocaleCoverageDownload=!!await page.$(localeCoverageDownload);
    check('locale coverage offers a separate metadata-only download',hasLocaleCoverageDownload);
    if(hasLocaleCoverageDownload){
      await clickCompare(localeCoverageDownload);const coverage=await readReport(localeCoverageFile);await page.waitForSelector(localeCoverageNotice);
      check('real locale coverage JSON contains the exact forward pins and locale codes only',isDeepStrictEqual(coverage,expectedCoverage)&&pickerReads.length===2);
      await page.$eval(localeCoverageDownload,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-locale-coverage-download-desktop.png',fullPage:false});
    }
    if(hasLocaleFilter)await setLocaleFilter('');
    const hePage=await browser.newPage(),heReads=[];await hePage.setViewport({width:390,height:844});
    hePage.on('request',req=>{const {pathname,search}=new URL(req.url());if(pathname.startsWith(`/api${P}/ota`))heReads.push(pathname+search);});
    await hePage.goto(new URL(alt.href,WEB).href,{waitUntil:'networkidle0'});
    const waited=isDeepStrictEqual(heReads,[`/api${heSource}`])&&!(await hePage.$(summary));
    await hePage.$eval('[name=runLinkedBundleComparison]',e=>e.click());
    await hePage.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('From v1 to v3'),{},summary);
    check('running the other-locale link reads only verified Hebrew pins and leaves the English comparison alone',waited&&
      isDeepStrictEqual(heReads,[`/api${heSource}`,`/api${P}/ota`,`/api${heTarget}`])&&
      await hePage.$eval(summary,e=>['0 added','0 removed','0 changed','1 unchanged'].every(t=>e.textContent.includes(t)))&&
      await page.$eval('[name=bundleSearch]',e=>e.value==='key2')&&await page.$eval(summary,e=>e.textContent.includes('From v1 to v3'))&&pickerReads.length===2);
    await hePage.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await hePage.evaluate(()=>scrollBy(0,-55));
    await hePage.screenshot({path:'/downloads/ota-comparison-shared-locale-he-mobile.png',fullPage:false});
    await hePage.close();await page.bringToFront();
  }
  const reverse='[name=reverseBundleComparison]';
  await page.setViewport({width:1280,height:900});await clickCompare(reverse);
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('From v3 to v1'),{},summary);
  await page.waitForSelector('[name=emptyBundleComparisonFilter]');await page.select(changeFilter,'removed');
  await setCompareQuery('RELEASE.24');
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.startsWith('1 of 27'),{},detailCount);
  check('reverse swaps visible counts and labels but leaves the open pin, search and requests intact',
    await page.$eval(summary,e=>['0 added','26 removed','1 changed','50 unchanged'].every(t=>e.textContent.includes(t)))&&
    await page.$eval('.bundle-comparison-key',e=>e.querySelector('code').textContent==='release.24'&&e.textContent.includes('Removed'))&&
    await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),pub.id)&&await page.$eval('[name=bundleSearch]',e=>e.value==='key2')&&pickerReads.length===2);
  const reverseContext={...reportContext,from:reportContext.to,to:reportContext.from,totalCounts:{added:0,removed:26,changed:1,unchanged:50}};
  await clickCompare('[name=downloadBundleComparisonSummary]');const reverseTotals=await readReport(join(downloadDir,'ota-comparison-totals.json'));
  await clickCompare(comparisonDownload);const reverseNames=await readReport();
  check('both real downloads follow the swapped direction and counts, while the names file swaps the row kind',
    isDeepStrictEqual(reverseTotals,{...reverseContext,scope:'retained-ota-comparison-totals',comparisonMode:'flat'})&&
    isDeepStrictEqual(reverseNames,{...reverseContext,changeType:'removed',keyNameSearch:true,matchCount:1,changes:[{key:'release.24',kind:'removed'}]})&&pickerReads.length===2);
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-65));await page.screenshot({path:'/downloads/ota-comparison-reverse-desktop.png',fullPage:false});
  if(inspectForward.length===2){
    const inspectReverse=await readInspectPair();
    check('individual Inspect links follow the shown direction, not the open bundle',isDeepStrictEqual(inspectReverse,[
      ['Inspect From v3 (new tab)',expectedLinks[0],'_blank','noopener'],['Inspect To v1 (new tab)',expectedFrom,'_blank','noopener']])&&pickerReads.length===2);
    await page.setViewport({width:390,height:844});await page.$eval(inspectPair,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-inspect-pair-mobile.png',fullPage:false});
    if(forwardTimes.length===2){
      check('reversing moves both retained timestamps with their exact pins without fetching',
        isDeepStrictEqual(await inspectTimes(),[forwardTimes[1],forwardTimes[0]])&&pickerReads.length===2);
      await page.screenshot({path:'/downloads/ota-comparison-inspect-times-mobile.png',fullPage:false});
    }
    const individual=await browser.newPage(),individualReads=[];
    individual.on('request',req=>{const u=new URL(req.url());if(u.pathname.startsWith(`/api${P}/ota`))individualReads.push(u.pathname+u.search);});
    await individual.goto(new URL(inspectReverse[0][1],WEB).href,{waitUntil:'networkidle0'});await individual.waitForSelector('.bundle-row');
    check('opening the reversed From link reads only that pin and leaves the original comparison unchanged',
      isDeepStrictEqual(individualReads,[`/api${expectedLinks[0]}`])&&!(await individual.$('[name=runLinkedBundleComparison]'))&&
      await individual.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),thirdMain.id)&&
      await page.$eval(summary,e=>e.textContent.includes('From v3 to v1'))&&pickerReads.length===2);
    await individual.close();await page.bringToFront();await page.setViewport({width:1280,height:900});
  }
  if(hasPinDetails){
    await page.setViewport({width:390,height:844});
    check('reversing preserves the open pin disclosure and swaps labels and IDs',
      await page.$eval(pinDetails,e=>e.open)&&isDeepStrictEqual(await pinRows(),[['From v3',thirdMain.id],['To v1',pub.id]])&&
      pickerReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.$eval(pinDetails,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-pin-details-mobile.png',fullPage:false});
    await page.setViewport({width:1280,height:900});
  }
  const reversedLink=await page.$eval('[name=bundlePinnedComparisonLink]',e=>({href:e.getAttribute('href'),target:e.target}));
  const linkedParams=new URLSearchParams({branch:'main',publicationId:thirdMain.id,compareTo:pub.id,compareMode:'flat'});
  check('generated comparison link follows the reversed exact pins without query or filter',
    reversedLink.href===`${P}/ota/${thirdMain.version}/en?${linkedParams}`&&reversedLink.target==='_blank'&&pickerReads.length===2);
  if(localeLinkExists)check('other-locale link follows reversed direction and the same exact pins',await page.$eval(localeLink,(e,path)=>e.getAttribute('href')===path,
    `${P}/ota/3/he?branch=main&publicationId=${thirdMain.id}&compareTo=${pub.id}&compareMode=flat`)&&pickerReads.length===2);
  if(localeLinkExists){
    await page.setViewport({width:390,height:844});
    check('coverage labels reverse with the shown versions but retain the same active locale',
      await page.$$eval(coveragePair,es=>es.length===1&&es[0].textContent.includes('From v3 to v1'))&&
      await page.$$eval(coverageActive,es=>es.length===1&&es[0].querySelector('code')?.textContent==='en')&&pickerReads.length===2);
    if(await page.$(coveragePair)){
      await page.$eval(localeDisclosure,e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-62));
      await page.screenshot({path:'/downloads/ota-locale-coverage-active-mobile.png',fullPage:false});
    }
    check('reversing swaps which side lists fr without fetching another locale',
      await page.$$eval(fromOnlyLocale,es=>es.length===1&&es[0].textContent.includes('From (v3)')&&es[0].querySelector('code')?.textContent==='fr')&&
      !(await page.$(toOnlyLocale))&&pickerReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(await page.$(localeFilter)){
      await setLocaleFilter('HE');await page.waitForSelector(localeLink);
      check('reverse permits filtering to a shared link without changing direction or full counts',
        !(await page.$(fromOnlyLocale))&&await page.$eval(localeLink,e=>e.textContent.trim()==='he')&&pickerReads.length===2&&
        await page.$eval(coveragePair,e=>e.textContent.includes('From v3 to v1'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.$eval(localeDisclosure,e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-62));
      await page.screenshot({path:'/downloads/ota-locale-coverage-filter-mobile.png',fullPage:false});
    }
    if(await page.$(localeCoverageDownload)){
      const oldNoticeCleared=!(await page.$(localeCoverageNotice));
      await clickCompare(localeCoverageDownload);const coverage=await readReport(localeCoverageFile);await page.waitForSelector(localeCoverageNotice);
      check('reversed locale coverage JSON swaps the pins and the one-sided locale lists without another read',oldNoticeCleared&&
        isDeepStrictEqual(coverage,{...expectedCoverage,from:expectedCoverage.to,to:expectedCoverage.from,fromOnlyLocales:['fr'],toOnlyLocales:[]})&&pickerReads.length===2&&
        await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      await page.$eval(localeCoverageDownload,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-locale-coverage-download-mobile.png',fullPage:false});
      if(await page.$(clearLocaleFilter)){
        await clickCompare(clearLocaleFilter);await page.waitForSelector(fromOnlyLocale);
        check('mobile clear preserves reverse pins and the requested-download notice without another read',
          await page.$eval(localeFilter,e=>e.value==='')&&await page.$eval(coveragePair,e=>e.textContent.includes('From v3 to v1'))&&
          await page.$eval(localeCoverageNotice,e=>e.textContent.includes('Download requested'))&&pickerReads.length===2);
        await page.$eval(localeDisclosure,e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-62));
        await page.screenshot({path:'/downloads/ota-locale-coverage-clear-mobile.png',fullPage:false});
      }
    }
    await page.setViewport({width:1280,height:900});
  }
  const copyPinned='[name=copyBundlePinnedComparisonLink]',copyNotice='[name=bundleComparisonLinkCopyNotice]';
  const clipboardContext=browser.defaultBrowserContext();await clipboardContext.overridePermissions(WEB,['clipboard-read','clipboard-sanitized-write']);await page.bringToFront();
  await clickCompare(copyPinned);await page.waitForSelector(copyNotice);
  check('real clipboard receives the exact reversed link, with no name query and no additional reads',
    await page.evaluate(async()=>await navigator.clipboard.readText())===`${WEB}${reversedLink.href}`&&
    await page.$eval(copyNotice,e=>e.textContent.includes('browser accepted')&&e.textContent.includes('not sent or shared'))&&pickerReads.length===2);
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-58));await page.screenshot({path:'/downloads/ota-comparison-copy-link-desktop.png',fullPage:false});
  await page.setViewport({width:390,height:844});await clickCompare(reverse);
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('From v1 to v3'),{},summary);
  await page.waitForSelector('[name=emptyBundleComparisonFilter]');
  check('reversing back keeps filters, clears download status and restores original counts without a read',
    await page.$eval(summary,e=>['26 added','0 removed','1 changed','50 unchanged'].every(t=>e.textContent.includes(t)))&&
    await page.$eval(changeFilter,e=>e.value==='removed')&&await page.$eval(compareQuery,e=>e.value==='RELEASE.24')&&
    await page.$eval(comparisonDownload,e=>e.disabled)&&!(await page.$(comparisonNotice))&&pickerReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));await page.screenshot({path:'/downloads/ota-comparison-reverse-mobile.png',fullPage:false});
  check('reversing clears the prior clipboard status',!(await page.$(copyNotice)));
  await clickCompare(toggleKeys);
  await cdp.send('Browser.setPermission',{permission:{name:'clipboard-write',allowWithoutSanitization:true},setting:'denied',origin:WEB});
  await cdp.send('Browser.setPermission',{permission:{name:'clipboard-write',allowWithoutSanitization:false},setting:'denied',origin:WEB});
  await clickCompare(copyPinned);await page.waitForSelector(copyNotice);
  check('clipboard denial keeps the direct link and gives fixed mobile recovery without a read',
    await page.$eval(copyNotice,e=>e.textContent.includes('did not confirm')&&e.textContent.includes('copy its address'))&&
    await page.$eval('[name=bundlePinnedComparisonLink]',e=>e.href.includes('compareMode=flat'))&&
    pickerReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));await page.screenshot({path:'/downloads/ota-comparison-copy-link-denied-mobile.png',fullPage:false});
  if(hasCopyComparisonKeys){
    const reopenKeys=!(await page.$(copyComparisonKeys));if(reopenKeys)await clickCompare(toggleKeys);
    await page.waitForSelector(copyComparisonKeys);await clickCompare('[name=resetBundleComparisonKeyView]');
    const footer='[name=bundleComparisonKeyActionStatus]',actionStatus=await page.$(footer);
    await clickCompare(copyComparisonKeys);
    await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('did not confirm copying'),{},copyKeysStatus);
    await clickCompare(comparisonDownload);const recovered=await readReport();await page.waitForSelector(comparisonNotice);
    check('after clipboard denial, download replaces copy feedback and still returns the exact report',!!actionStatus&&
      await page.evaluate((el,sel)=>el===document.querySelector(sel)&&el.getAttribute('role')==='status',actionStatus,footer)&&
      await page.$eval(copyKeysStatus,e=>!e.textContent.trim())&&isDeepStrictEqual(recovered,allReport)&&pickerReads.length===2);
    await page.$eval(comparisonDownload,e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-comparison-download-feedback-mobile.png',fullPage:false});
    if(reopenKeys)await clickCompare(toggleKeys);
  }
  await prisma.otaPublication.delete({where:{id:secondMain.id}});
  await page.setViewport({width:390,height:844});await clickCompare(compare2);
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Could not compare with v2.'),{},summary);
  check('removed comparator never shows stale counts and preserves the open bundle on mobile',pickerReads.length===3&&pickerReads[2]===`/api${expectedLinks[1]}`&&!(await page.$(`.bundle-comparison-key,${reverse}`))&&await page.$eval(summary,e=>!e.querySelector('li')&&e.textContent.includes('The open bundle is unchanged.'))&&await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),pub.id)&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval(summary,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-retained-compare-mobile.png',fullPage:false});
  const clearManual='[name=clearBundleComparison]';
  await page.setViewport({width:1280,height:900});await page.focus(clearManual);await page.keyboard.press('Enter');
  await page.waitForFunction(sel=>!document.querySelector(sel),{},summary);await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  check('keyboard clear returns focus to the compared version control when visible',pickerReads.length===3&&
    await page.$eval(compare2,e=>e===e.ownerDocument.activeElement));
  await page.$eval('[name=bundleVersionLinks]',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/ota-manual-clear-focus-desktop.png',fullPage:false});
  await page.setViewport({width:390,height:844});await page.setRequestInterception(true);
  let releaseManual;const manualGate=new Promise(r=>releaseManual=r);
  const holdManual=async req=>{const url=new URL(req.url());if(url.pathname+url.search===manualTarget)await manualGate;return req.continue();};
  page.on('request',holdManual);
  await clickCompare(compare3);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Dismiss pending comparison'),{},clearManual);
  await page.select(versionFilter,`${secondMain.id}:2`);
  await page.waitForFunction(sel=>!document.querySelector(sel),{},compare3);
  await page.focus(clearManual);await page.keyboard.press('Enter');await page.waitForFunction(sel=>!document.querySelector(sel),{},summary);
  await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const fallbackFocused=await page.$eval(versionFilter,e=>e===e.ownerDocument.activeElement);
  await page.$eval(versionFilter,e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/ota-manual-clear-focus-mobile.png',fullPage:false});
  releaseManual();await page.waitForNetworkIdle({idleTime:250});page.off('request',holdManual);await page.setRequestInterception(false);
  check('dismissing a hidden manual target keeps focus in the filter and ignores its late result',fallbackFocused&&
    await page.$eval(versionFilter,e=>e===e.ownerDocument.activeElement)&&!(await page.$(summary))&&
    pickerReads.length===4&&pickerReads[3]===manualTarget&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  pickerReads.pop(); // The next assertion uses the pre-dismissal request baseline.
  await page.select(versionFilter,`${secondMain.id}:2`);await clickCompare('[name=loadBundleVersions]');
  await page.waitForSelector('[name=bundleOtherVersionMissing]');
  check('refresh does not substitute another pin when a selected version was pruned',
    pickerReads.length===4&&pickerReads[3]===`/api${P}/ota`&&await page.$eval(versionFilter,(e,id)=>e.value===`${id}:2`,secondMain.id)&&
    !(await page.$('[name=bundleVersionLinks]'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('[name=bundleOtherVersionMissing]',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/ota-retained-version-filter-pruned-mobile.png',fullPage:false});
  await clickCompare(clearVersion);await page.waitForSelector(`[name=bundleVersionLinks] a[href="${expectedLinks[0]}"]`);
  check('clearing the missing filter restores the remaining exact pin with no new read',pickerReads.length===4&&
    await page.$$eval('[name=bundleVersionLinks] a',links=>links.map(e=>e.getAttribute('href')).join())===expectedLinks[0]);
  await page.click(`[name=bundleVersionLinks] a[href="${expectedLinks[0]}"]`);await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('Main version 3 published separately'));
  check('opening another pin reads only that exact bundle and resets the picker',pickerReads.length===5&&pickerReads[4]===`/api${expectedLinks[0]}`&&!(await page.$('[name=bundleVersionLinks]'))&&await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),thirdMain.id));page.off('request',trackPicker);
  await navigateScope('en',new URLSearchParams({branch:'main',publicationId:pub.id}));await page.waitForFunction(()=>document.querySelector('.bundle-list')?.textContent.includes('Published 2'));
  pickerReads.length=0;page.on('request',trackPicker);await page.setViewport({width:1280,height:900});
  await page.goto(`${WEB}${reversedLink.href}`,{waitUntil:'networkidle0'});
  const runLinked='[name=runLinkedBundleComparison]';await page.waitForSelector(runLinked);
  check('opening the pinned link reads only its exact open bundle and waits before target reads',
    pickerReads.join()===`/api${expectedLinks[0]}`&&!(await page.$(summary)));
  const linkedProgress='[name=linkedBundleComparisonProgress]';
  await page.evaluate(sel=>{window.linkedProgressBeforeRun=document.querySelector(sel);},linkedProgress);
  await page.setRequestInterception(true);
  let releaseLinkedMetadata;const linkedMetadataGate=new Promise(r=>releaseLinkedMetadata=r);
  const holdLinkedMetadata=async req=>{if(new URL(req.url()).pathname===`/api${P}/ota`)await linkedMetadataGate;return req.continue();};
  page.on('request',holdLinkedMetadata);await page.focus(runLinked);await page.keyboard.press('Enter');
  await page.waitForFunction(sel=>{const button=document.querySelector(sel);return button?.disabled||button?.getAttribute('aria-disabled')==='true';},{},runLinked);
  await page.keyboard.press('Enter');await page.keyboard.press('Space');await page.$eval(runLinked,e=>e.click());
  check('keyboard focus stays on unavailable Run and repeated activation starts no new requests',
    await page.$eval(runLinked,e=>e===document.activeElement&&!e.disabled&&e.getAttribute('aria-disabled')==='true')&&
    isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`,`/api${P}/ota`]));
  check('linked comparison keeps an existing polite status while checking exact publications',await page.evaluate((status,run)=>{
    const el=document.querySelector(status),button=document.querySelector(run);
    return !!el&&el===window.linkedProgressBeforeRun&&el.getAttribute('role')==='status'&&el.getAttribute('aria-atomic')==='true'&&
      el.textContent.includes('Checking the exact publications')&&button.textContent.trim()==='Run linked comparison'&&
      document.querySelector('[name=bundleVersionsLoading]')?.hasAttribute('role')===false;
  },linkedProgress,runLinked));
  await page.setViewport({width:390,height:844});await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-keyboard-pending-mobile.png',fullPage:false});
  releaseLinkedMetadata();await page.waitForFunction(s=>document.querySelector(s)?.textContent.includes('From v3 to v1'),{},summary);
  page.off('request',holdLinkedMetadata);await page.setRequestInterception(false);await page.setViewport({width:1280,height:900});
  check('the same linked live region announces readiness without a second comparison status region',await page.evaluate((status,result)=>{
    const el=document.querySelector(status),panel=document.querySelector(result);
    return !!el&&el===window.linkedProgressBeforeRun&&el.textContent.includes('Comparison ready: v3 to v1.')&&!panel.hasAttribute('role');
  },linkedProgress,summary));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  const runRetainedFocus=await page.$eval(runLinked,e=>e===document.activeElement&&e.getAttribute('aria-disabled')!=='true');
  await page.screenshot({path:'/downloads/ota-linked-keyboard-ready-desktop.png',fullPage:false});
  await page.keyboard.press('Tab');
  check('after keyboard comparison the next tab reaches the result controls',runRetainedFocus&&await page.evaluate(()=>
    document.activeElement?.getAttribute('name')==='clearBundleComparison'));
  check('running the linked comparison reads metadata and only the exact target, restoring reverse totals',
    isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`,`/api${P}/ota`,`/api${P}/ota/1/en?branch=main&publicationId=${pub.id}`])&&
    await page.$eval(summary,e=>['0 added','26 removed','1 changed','50 unchanged'].every(t=>e.textContent.includes(t)))&&
    !(await page.$('.bundle-comparison-key')));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-60));await page.screenshot({path:'/downloads/ota-linked-comparison-desktop.png',fullPage:false});
  await page.screenshot({path:'/downloads/ota-linked-before-keyboard-clear-desktop.png',fullPage:false});
  await page.setViewport({width:390,height:844});
  check('linked result is shown once above other retained options and below the Run button on mobile',await page.evaluate(()=>{
    const run=document.querySelector('[name=runLinkedBundleComparison]'),result=document.querySelector('[name=bundleComparisonStatus]'),rows=document.querySelector('[name=bundleVersionLinks]');
    return document.querySelectorAll('[name=bundleComparisonStatus]').length===1&&!!(run.compareDocumentPosition(result)&Node.DOCUMENT_POSITION_FOLLOWING)&&
      !!(result.compareDocumentPosition(rows)&Node.DOCUMENT_POSITION_FOLLOWING)&&document.documentElement.scrollWidth<=innerWidth;
  }));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-comparison-position-mobile.png',fullPage:false});

  const linkedTarget=`/api${P}/ota/1/en?branch=main&publicationId=${pub.id}`;
  const clearLinked='[name=clearBundleComparison]';await page.focus(clearLinked);await page.keyboard.press('Enter');
  await page.waitForFunction(sel=>!document.querySelector(sel),{},summary);
  check('clearing a linked result by keyboard restores Run without reading or changing the open pin',
    await page.$eval(runLinked,e=>e===document.activeElement)&&
    isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`,`/api${P}/ota`,linkedTarget])&&
    await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),thirdMain.id)&&!!await page.$('[name=bundleVersionLinks]'));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-after-keyboard-clear-mobile.png',fullPage:false});
  await page.setViewport({width:1280,height:900});await page.setRequestInterception(true);
  let releaseDismissedTarget;const dismissedTargetGate=new Promise(r=>releaseDismissedTarget=r);
  const holdDismissedTarget=async req=>{const url=new URL(req.url());if(url.pathname+url.search===linkedTarget)await dismissedTargetGate;return req.continue();};
  page.on('request',holdDismissedTarget);pickerReads.length=0;
  await page.focus(runLinked);await page.keyboard.press('Enter');
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Dismiss pending comparison'),{},clearLinked);
  await page.keyboard.press('Tab');await page.keyboard.press('Enter');
  await page.waitForFunction(sel=>!document.querySelector(sel),{},summary);
  const focusWhileDismissed=await page.$eval(runLinked,e=>e===document.activeElement&&e.getAttribute('aria-disabled')==='true');
  releaseDismissedTarget();await page.waitForFunction(sel=>document.querySelector(sel)?.getAttribute('aria-disabled')!=='true',{},runLinked);
  check('dismissing a pending linked comparison returns focus and ignores the late result',focusWhileDismissed&&
    await page.$eval(runLinked,e=>e===document.activeElement)&&isDeepStrictEqual(pickerReads,[`/api${P}/ota`,linkedTarget])&&!(await page.$(summary)));
  page.off('request',holdDismissedTarget);
  let linkedTargetAttempts=0;
  const failLinkedOnce=req=>{
    const url=new URL(req.url());
    if(url.pathname+url.search!==linkedTarget||++linkedTargetAttempts!==1)return req.continue();
    return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-linked-target-error'})});
  };
  page.on('request',failLinkedOnce);pickerReads.length=0;
  await clickCompare(runLinked);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Could not compare with v1.'),{},summary);
  check('linked target failure points to Run and leaves only the pinned open bundle',
    isDeepStrictEqual(pickerReads,[`/api${P}/ota`,linkedTarget])&&await page.$eval(summary,e=>e.textContent.includes('Choose Run linked comparison to retry the same two publications.'))&&
    await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),thirdMain.id)&&!(await page.$('[name=downloadBundleComparisonSummary]'))&&
    !(await page.content()).includes('private-linked-target-error'));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-comparison-retry-desktop.png',fullPage:false});
  await page.setViewport({width:390,height:844});await clickCompare(runLinked);
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('From v3 to v1'),{},summary);
  check('linked retry rechecks metadata and rereads the same exact target without replacing the open bundle',
    linkedTargetAttempts===2&&isDeepStrictEqual(pickerReads,[`/api${P}/ota`,linkedTarget,`/api${P}/ota`,linkedTarget])&&
    await page.$eval(summary,e=>['0 added','26 removed','1 changed','50 unchanged'].every(t=>e.textContent.includes(t)))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-comparison-recovered-mobile.png',fullPage:false});
  page.off('request',failLinkedOnce);await page.setRequestInterception(false);

  // Simulate a retained publication created before plural payloads existed.
  await prisma.otaPublication.update({where:{id:pub.id},data:{pluralPayload:Prisma.DbNull}});
  const pluralLink=new URL(reversedLink.href,WEB);pluralLink.searchParams.set('compareMode','flat-and-plural');
  const flatAlternative='[name=linkedBundleFlatComparison]';pickerReads.length=0;
  await page.goto(pluralLink.href,{waitUntil:'networkidle0'});await clickCompare(runLinked);
  await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('did not capture plural forms'),{},summary);
  const flatHref=await page.$eval(summary,(e,sel)=>e.querySelector(sel)?.getAttribute('href')??null,flatAlternative);
  check('linked legacy target offers a separate flat link for exactly the same pins without automatic fallback',
    flatHref===reversedLink.href&&await page.$eval(flatAlternative,e=>e.target==='_blank'&&e.rel==='noopener')&&
    isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`,`/api${expectedLinks[0]}&includePluralForms=true`,`/api${P}/ota`,`${linkedTarget}&includePluralForms=true`])&&
    !(await page.$('[name=downloadBundleComparisonSummary]'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-legacy-plurals-mobile.png',fullPage:false});
  if(flatHref){
    pickerReads.length=0;await page.setViewport({width:1280,height:900});await page.goto(new URL(flatHref,WEB).href,{waitUntil:'networkidle0'});
    const noAutomaticCompare=isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`])&&!(await page.$(summary));
    await clickCompare(runLinked);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('From v3 to v1'),{},summary);
    check('separate flat mode waits for Run then compares the identical publications in flat mode',
      noAutomaticCompare&&isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`,`/api${P}/ota`,linkedTarget])&&
      await page.$eval(summary,e=>['0 added','26 removed','1 changed','50 unchanged','Plural forms are not compared.'].every(t=>e.textContent.includes(t))));
    await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
    await page.screenshot({path:'/downloads/ota-linked-legacy-flat-desktop.png',fullPage:false});
  }

  const sourceExpectedFlat=new URL(`${WEB}${P}/ota/1/en?${new URLSearchParams({branch:'main',publicationId:pub.id,compareTo:thirdMain.id,compareMode:'flat'})}`);
  const sourceLegacyLink=new URL(sourceExpectedFlat);sourceLegacyLink.searchParams.set('compareMode','flat-and-plural');
  const linkedNotice='[name=linkedBundleComparisonNotice]';
  pickerReads.length=0;await page.setViewport({width:1280,height:900});await page.goto(sourceLegacyLink.href,{waitUntil:'networkidle0'});
  await page.setRequestInterception(true);
  const failSourcePlural=req=>{
    const url=new URL(req.url());
    if(url.pathname+url.search!==`${linkedTarget}&includePluralForms=true`)return req.continue();
    return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-linked-source-error'})});
  };
  page.on('request',failSourcePlural);await clickCompare(runLinked);await page.waitForSelector(linkedNotice);
  check('failed plural read of the open publication does not offer a flat substitute or read the target',
    isDeepStrictEqual(pickerReads,[linkedTarget,`${linkedTarget}&includePluralForms=true`])&&
    !(await page.$(`${flatAlternative},${summary},[name=downloadBundleComparisonSummary]`))&&!(await page.content()).includes('private-linked-source-error'));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-source-plural-read-failed-desktop.png',fullPage:false});
  page.off('request',failSourcePlural);await page.setRequestInterception(false);
  pickerReads.length=0;await page.setViewport({width:390,height:844});await page.goto(sourceLegacyLink.href,{waitUntil:'networkidle0'});
  await clickCompare(runLinked);await page.waitForSelector(linkedNotice);
  const sourceAlternative=await page.$eval('[aria-label="Pinned comparison link"]',(e,sel)=>e.querySelector(sel)?.href??null,flatAlternative);
  check('confirmed legacy open publication offers flat mode for the original pins without reading the target',
    sourceAlternative===sourceExpectedFlat.href&&await page.$eval(flatAlternative,e=>e.target==='_blank'&&e.rel==='noopener')&&
    isDeepStrictEqual(pickerReads,[linkedTarget,`${linkedTarget}&includePluralForms=true`])&&
    !(await page.$(`${summary},[name=downloadBundleComparisonSummary]`))&&
    await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),pub.id)&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-legacy-source-mobile.png',fullPage:false});

  if(sourceAlternative){
    pickerReads.length=0;await page.setViewport({width:1280,height:900});await page.goto(sourceAlternative,{waitUntil:'networkidle0'});
    const waited=isDeepStrictEqual(pickerReads,[linkedTarget])&&!(await page.$(summary));
    await clickCompare(runLinked);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('From v1 to v3'),{},summary);
    check('flat alternative from the legacy source preserves direction and waits for Run',
      waited&&isDeepStrictEqual(pickerReads,[linkedTarget,`/api${P}/ota`,`/api${expectedLinks[0]}`])&&
      await page.$eval(summary,e=>['26 added','0 removed','1 changed','50 unchanged','Plural forms are not compared.'].every(t=>e.textContent.includes(t))));
    await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
    await page.screenshot({path:'/downloads/ota-linked-legacy-source-flat-desktop.png',fullPage:false});
  }

  await page.setViewport({width:1280,height:900});pickerReads.length=0;
  await page.goto(new URL(reversedLink.href,WEB).href,{waitUntil:'networkidle0'});
  await page.setRequestInterception(true);
  const failLinkedMetadata=req=>new URL(req.url()).pathname===`/api${P}/ota`
    ?req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-linked-metadata-error'})}):req.continue();
  page.on('request',failLinkedMetadata);await clickCompare(runLinked);await page.waitForSelector(linkedNotice);
  check('metadata read failure offers exact-pair retry and does not imply the target was pruned',
    await page.$eval(linkedNotice,e=>e.textContent.includes('Choose Run linked comparison to retry the same two publications.'))&&
    isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`,`/api${P}/ota`])&&
    !(await page.$(`${summary},[name=downloadBundleComparisonSummary],${flatAlternative}`))&&!(await page.content()).includes('private-linked-metadata-error'));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-metadata-retry-desktop.png',fullPage:false});
  page.off('request',failLinkedMetadata);await page.setRequestInterception(false);
  await clickCompare(runLinked);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('From v3 to v1'),{},summary);
  check('retry after metadata failure checks the same pins before reading the exact target',
    isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`,`/api${P}/ota`,`/api${P}/ota`,linkedTarget])&&!(await page.$(linkedNotice)));

  const badLink=new URL(reversedLink.href,WEB);badLink.searchParams.set('compareTo',secondMain.id);
  await page.setViewport({width:390,height:844});pickerReads.length=0;await page.goto(badLink.href,{waitUntil:'networkidle0'});await page.waitForSelector(runLinked);await clickCompare(runLinked);
  await page.waitForSelector('[name=linkedBundleComparisonNotice]');
  check('linked comparison with a pruned exact target stops at metadata and keeps the open bundle',
    isDeepStrictEqual(pickerReads,[`/api${expectedLinks[0]}`,`/api${P}/ota`])&&!(await page.$(`${summary},[name=downloadBundleComparisonSummary],${flatAlternative}`))&&
    await page.$eval(linkedNotice,e=>e.textContent.includes('The linked target is not in the retained list for this branch and locale.'))&&
    await page.$eval('[name=bundleIdentity]',(e,id)=>e.textContent.includes(id),thirdMain.id)&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('[aria-label="Pinned comparison link"]',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-55));
  await page.screenshot({path:'/downloads/ota-linked-metadata-target-missing-mobile.png',fullPage:false});
  page.off('request',trackPicker);
  await page.goto(`${WEB}${P}/ota/1/en?branch=main&publicationId=${pub.id}`,{waitUntil:'networkidle0'});
  const member=await call('/auth/signup',{email:'bundle-member@example.com',password:'pass1234',displayName:'Member'});await prisma.teamMember.create({data:{teamId:project.teamId,userId:member.user.id,role:'MEMBER'}});await page.evaluate(t=>localStorage.setItem('ol_token',t),member.accessToken);await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('.bundle-row');check('ordinary project member can inspect existing publication',await page.$$eval('.bundle-row',r=>r.length===50));
  const outsider=await call('/auth/signup',{email:'bundle-outsider@example.com',password:'pass1234',displayName:'Outsider'});const denied=await fetch(`${API}${P}/ota/1/en?branch=main`,{headers:{Authorization:`Bearer ${outsider.accessToken}`}});check('live bundle API rejects unrelated account with404',denied.status===404);
  const coverageProject=await call('/projects',{name:'Branch coverage demo',slug:'branch-coverage-demo',locales:['en','he']},token);
  const CP=`/projects/${coverageProject.id}`;
  await call(`${CP}/branches`,{name:'release'},token);
  await call(`${CP}/import/en?branch=release`,{entries:{'profile.title':'Published title','footer.empty':'','legacy.button':'Old label'}},token);
  const coveragePin=await call(`${CP}/ota/publish`,{branch:'release'},token);
  const extraNames=Array.from({length:25},(_,i)=>`added.${String(i+1).padStart(2,'0')}`);
  await call(`${CP}/import/he?branch=release`,{entries:Object.fromEntries(extraNames.map(name=>[name,'Synthetic Hebrew text']))},token);
  await call(`${CP}/keys`,{name:'profile.new',branch:'release'},token);
  await call(`${CP}/keys`,{name:'only.on.main'},token);
  const liveKeys=await call(`${CP}/keys?branch=release`,null,token);
  await call(`${CP}/keys/${liveKeys.find(k=>k.name==='legacy.button').id}`,null,token,'DELETE');
  await page.evaluate(t=>localStorage.setItem('ol_token',t),token);
  await page.setViewport({width:1280,height:900});
  const coverageUrl=`${WEB}${CP}/ota/${coveragePin.version}/en?branch=release&publicationId=${coveragePin.id}`;
  const coverageReads=[];
  const watchCoverage=req=>{const url=new URL(req.url());if(url.pathname.startsWith(`/api${CP}/`))coverageReads.push(`${req.method()} ${url.pathname}${url.search}`);};
  page.on('request',watchCoverage);await page.goto(coverageUrl,{waitUntil:'networkidle0'});await page.waitForSelector('.bundle-row');
  const coverageButton='[name=checkBundleKeyCoverage]',coverageCounts='[name=bundleKeyCoverageCounts]';
  const coverageDownload='[name=downloadBundleKeyCoverage]',coverageFeedback='[name=bundleKeyCoverageDownloadNotice]';
  const coverageFile=join(downloadDir,'ota-branch-key-coverage.json');
  check('branch coverage offers an explicit names-only check with no automatic key read',!!await page.$(coverageButton)&&!(await page.$(coverageDownload))&&!coverageReads.some(r=>r.includes('/keys')));
  if(await page.$(coverageButton)){
    const responseWait=page.waitForResponse(r=>new URL(r.url()).pathname===`/api${CP}/keys/names`);
    const initialCheckStart=await page.evaluate(()=>Date.now());
    await page.click(coverageButton);const namesResponse=await responseWait;await page.waitForSelector(coverageCounts);
    const checkedTime='[name=bundleKeyCoverageCheckedTime]';
    const initialCheckTime=await page.$(checkedTime)?await page.$eval(checkedTime,e=>e.getAttribute('datetime')):null;
    const initialCheckEnd=await page.evaluate(()=>Date.now());
    let extraCoverageReads=0;
    check('branch coverage labels the browser receipt time separately from publication time',!!initialCheckTime&&
      Date.parse(initialCheckTime)>=initialCheckStart&&Date.parse(initialCheckTime)<=initialCheckEnd&&
      await page.$eval(checkedTime,e=>e.textContent.includes('GMT')));
    check('branch coverage fetches literal names only from the exact branch',isDeepStrictEqual(await namesResponse.json(),[...extraNames,'footer.empty','profile.new','profile.title'])&&namesResponse.headers()['cache-control']==='private, no-store'&&coverageReads.filter(r=>r.includes('/keys')).join(',')===`GET /api${CP}/keys/names?branch=release`);
    check('live coverage distinguishes absent, removed and published-empty names',await page.$eval(coverageCounts,e=>e.textContent.includes('2 of 28')&&e.textContent.includes('26 keys are not listed'))&&await page.$eval('[name=bundleKeyCoverageRetired]',e=>e.textContent.includes('1 published key'))&&await page.$$eval('[name=bundleKeyCoverageMissing] li',(els,names)=>els.map(e=>e.textContent).join(',')===names.join(','),extraNames));
    const nextCoverage='[name=nextBundleKeyCoveragePage]',showRetired='[name=showBundleKeyCoverageRetired]';
    check('branch coverage can page through all missing names and show retired names',!!await page.$(nextCoverage)&&!!await page.$(showRetired));
    check('completed branch key coverage offers a separate local download',!!await page.$(coverageDownload));
    const coverageCopy='[name=copyBundleKeyCoverageNames]',coverageCopyFeedback='[name=bundleKeyCoverageCopyNotice]';
    const hasCoverageCopy=!!await page.$(coverageCopy);
    check('branch coverage offers a names-only clipboard action separate from the full report',hasCoverageCopy);
    if(hasCoverageCopy){await browser.defaultBrowserContext().overridePermissions(WEB,['clipboard-read','clipboard-sanitized-write']);await page.bringToFront();}
    let coverageReport;
    if(await page.$(nextCoverage)){
      await page.focus(nextCoverage);await page.keyboard.press('Enter');
      await page.waitForFunction(()=>document.querySelector('[name=bundleKeyCoveragePage]')?.textContent.includes('Page 2 of 2'));
      check('coverage page 2 keeps focus and shows only the final literal name',await page.$eval(nextCoverage,e=>e===document.activeElement&&e.getAttribute('aria-disabled')==='true')&&await page.$$eval('[name=bundleKeyCoverageMissing] li',els=>els.map(e=>e.textContent).join(',')==='profile.new' ));
      if(hasCoverageCopy){
        const requestCount=coverageReads.length;
        await clickCompare(coverageCopy);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('26 key names'),{},coverageCopyFeedback);
        check('coverage copy reads every matching name across pages and nothing else',isDeepStrictEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),[...extraNames,'profile.new'])&&coverageReads.length===requestCount);
        await page.$eval(coverageCopy,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-copy-desktop.png'});
      }
      if(await page.$(coverageDownload)){
        const requestCount=coverageReads.length;
        await clickCompare(coverageDownload);coverageReport=await readReport(coverageFile);
        await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('Download requested'),{},coverageFeedback);
        const expected={schemaVersion:1,scope:'retained-ota-current-branch-key-coverage',projectId:coverageProject.id,branch:'release',locale:'en',
          publication:{version:coveragePin.version,publicationId:coveragePin.id},...(initialCheckTime?{browserCheckedAt:initialCheckTime}:{}),counts:{current:28,present:2,missing:26,noLongerOnBranch:1},
          missingNames:[...extraNames,'profile.new'],noLongerOnBranchNames:['legacy.button']};
        check('branch coverage downloads both complete difference lists with exact context and no extra fetch',isDeepStrictEqual(coverageReport,expected)&&coverageReads.length===requestCount);
        await page.$eval('.bundle-key-coverage',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-report-desktop.png'});
      }
    }
    const nameSearch='[name=bundleKeyCoverageQuery]',nameMatches='[name=bundleKeyCoverageMatches]',clearNameSearch='[name=clearBundleKeyCoverageQuery]';
    const hasCoverageSearch=!!await page.$(nameSearch);
    check('branch coverage offers a distinct local search for differing key names',hasCoverageSearch);
    if(hasCoverageSearch){
      const requestCount=coverageReads.length;
      await page.type(nameSearch,'PROFILE.NEW');
      await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('1 of 26'),{},nameMatches);
      check('branch coverage search finds an off-page name without changing totals or reading again',
        await page.$$eval('[name=bundleKeyCoverageMissing] li',els=>els.map(e=>e.textContent).join(',')==='profile.new')&&
        !(await page.$(nextCoverage))&&coverageReads.length===requestCount&&await page.$eval(coverageCounts,e=>e.textContent.includes('2 of 28')));
      await page.$eval(nameSearch,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-search-desktop.png'});
    }
    await page.setViewport({width:390,height:844});const held=coverageReads.length;
    await page.type('[name=bundleSearch]','Old label');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===1);
    check('filtering the retained locale keeps coverage and pin unchanged on mobile',coverageReads.length===held&&await page.$eval(coverageCounts,e=>e.textContent.includes('2 of 28'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    if(await page.$(showRetired)){
      await page.click(showRetired);
      if(hasCoverageSearch){
        await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('No key names match'),{},nameMatches);
        check('branch coverage search stays local when switching to a list with no matches',!(await page.$('[name=bundleKeyCoverageRetiredNames]'))&&coverageReads.length===held&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
        await page.$eval(nameSearch,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-search-mobile.png'});
        if(hasCoverageCopy){
          const priorText=await page.evaluate(()=>navigator.clipboard.readText());
          await page.focus(coverageCopy);await page.keyboard.press('Enter');
          check('no matches disables coverage copy and leaves the clipboard untouched',await page.$eval(coverageCopy,e=>e.getAttribute('aria-disabled')==='true')&&await page.evaluate(()=>navigator.clipboard.readText())===priorText&&coverageReads.length===held);
        }
        await clickCompare(coverageDownload);const filteredReport=await readReport(coverageFile);
        check('coverage downloads remain complete with no names matching the local search',isDeepStrictEqual(filteredReport,coverageReport)&&coverageReads.length===held);
        await clickCompare(clearNameSearch);
        await page.waitForFunction(sel=>document.querySelector(sel)?.value==='',{},nameSearch);
        check('coverage clear restores the selected names and focuses the search field',await page.$eval(nameSearch,e=>e===document.activeElement)&&await page.$$eval('[name=bundleKeyCoverageRetiredNames] li',els=>els.map(e=>e.textContent).join(',')==='legacy.button')&&coverageReads.length===held);
      }
      await page.waitForSelector('[name=bundleKeyCoverageRetiredNames]');
      check('retired direction uses the loaded names only despite the search filter',await page.$$eval('[name=bundleKeyCoverageRetiredNames] li',els=>els.map(e=>e.textContent).join(',')==='legacy.button')&&!(await page.$(nextCoverage))&&coverageReads.length===held);
      if(hasCoverageCopy){
        await clickCompare(coverageCopy);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('1 key name'),{},coverageCopyFeedback);
        check('mobile coverage copy uses only the selected direction and replaces prior report feedback',isDeepStrictEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),['legacy.button'])&&!(await page.$eval(coverageFeedback,e=>e.textContent.trim()))&&coverageReads.length===held);
        await page.$eval(coverageCopy,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-copy-mobile.png'});
      }
      if(coverageReport){
        await clickCompare(coverageDownload);const mobileReport=await readReport(coverageFile);
        check('branch coverage download ignores local value search and direction',isDeepStrictEqual(mobileReport,coverageReport)&&coverageReads.length===held);
        await page.$eval('.bundle-key-coverage',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-report-mobile.png'});
      }
    }
    if(initialCheckTime){
      check('local filters and downloads do not change the last completed check time',await page.$eval(checkedTime,e=>e.getAttribute('datetime'))===initialCheckTime);
      await page.setViewport({width:1280,height:900});
      await page.$eval(checkedTime,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-checked-desktop.png'});
      await page.setViewport({width:390,height:844});
      await page.setRequestInterception(true);let finishRecheck;
      const heldRecheck=new Promise(resolve=>finishRecheck=resolve);
      const holdNames=async r=>{if(new URL(r.url()).pathname===`/api${CP}/keys/names`)await heldRecheck;return r.continue();};
      page.on('request',holdNames);await clickCompare(coverageButton);
      await page.waitForSelector('[name=bundleKeyCoverageLoading]');
      const cancelCoverage='[name=cancelBundleKeyCoverage]';
      const canCancelCoverage=!!await page.$(cancelCoverage);
      check('a pending branch coverage check offers a cancel action',canCancelCoverage);
      check('rechecking hides the prior timestamp and stale download until new names arrive',!(await page.$(checkedTime))&&!(await page.$(coverageDownload))&&await page.$eval(coverageButton,e=>e.getAttribute('aria-disabled')==='true'));
      finishRecheck();await page.waitForSelector(checkedTime);page.off('request',holdNames);await page.setRequestInterception(false);
      const newTime=await page.$eval(checkedTime,e=>e.getAttribute('datetime'));
      check('successful recheck updates the displayed time without rereading the retained bundle',Date.parse(newTime)>Date.parse(initialCheckTime)&&coverageReads.filter(r=>r.includes('/keys')).length===2&&coverageReads.filter(r=>r.includes('/ota/')).length===1);
      await page.$eval(checkedTime,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-rechecked-mobile.png'});
      if(canCancelCoverage){
        await page.setViewport({width:1280,height:900});
        await page.setRequestInterception(true);
        const keyNamesPath=`/api${CP}/keys/names`;
        const holdUntilCancel=req=>{if(new URL(req.url()).pathname!==keyNamesPath)return req.continue();};
        page.on('request',holdUntilCancel);
        const requested=page.waitForRequest(r=>new URL(r.url()).pathname===keyNamesPath);
        await clickCompare(coverageButton);await requested;extraCoverageReads++;
        await page.waitForSelector(cancelCoverage);
        await page.$eval(cancelCoverage,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-cancel-pending-desktop.png'});
        const aborted=page.waitForNetworkIdle({idleTime:100,timeout:5000});
        const failure=new Promise(resolve=>page.once('requestfailed',resolve));
        await page.setViewport({width:390,height:844});await clickCompare(cancelCoverage);
        const failedRead=await failure;await aborted;await page.waitForSelector('[name=bundleKeyCoverageCanceled]');
        check('cancel aborts the browser name request, restores focus, and preserves the retained bundle',
          new URL(failedRead.url()).pathname===keyNamesPath&&failedRead.failure()?.errorText==='net::ERR_ABORTED'&&
          await page.$eval(coverageButton,e=>e===document.activeElement&&e.getAttribute('aria-disabled')!=='true')&&
          !(await page.$(checkedTime))&&!(await page.$(coverageDownload))&&await page.$$eval('.bundle-row',els=>els.length===1));
        await page.$eval(coverageButton,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-branch-coverage-canceled-mobile.png'});
        page.off('request',holdUntilCancel);await page.setRequestInterception(false);
        await clickCompare(coverageButton);extraCoverageReads++;await page.waitForSelector(checkedTime);
        check('coverage can run again after cancel without reloading the retained bundle',!(await page.$('[name=bundleKeyCoverageCanceled]'))&&coverageReads.filter(r=>r.includes('/ota/')).length===1);
      }

    }
    const refreshed=page.waitForResponse(r=>new URL(r.url()).pathname===`/api${CP}/ota/${coveragePin.version}/en`);
    await page.click('[name=refreshBundle]');await refreshed;
    await page.waitForFunction(()=>!!document.querySelector('.bundle-row')&&!document.querySelector('[name=bundleKeyCoverageCounts]'));
    check('a pinned reread clears coverage without repeating the key-name read',!(await page.$(coverageCounts))&&!(await page.$(coverageDownload))&&!(await page.$(checkedTime))&&coverageReads.filter(r=>r.includes('/keys')).length===(initialCheckTime?2:1)+extraCoverageReads);
  }
  page.off('request',watchCoverage);
  const namesDenied=await fetch(`${API}${CP}/keys/names?branch=release`,{headers:{Authorization:`Bearer ${outsider.accessToken}`}});
  check('current key names require membership in the exact project',namesDenied.status===404);
  await page.evaluate(t=>localStorage.setItem('ol_token',t),member.accessToken);
  await page.goto(`${WEB}${P}/ota/1/en?branch=main&publicationId=${pub.id}`,{waitUntil:'networkidle0'});
  await prisma.otaPublication.delete({where:{id:pub.id}});
  await page.setViewport({width:390,height:844});await page.click('[name=loadBundleVersions]');await page.waitForSelector('[name=bundleVersionsMissing]');
  check('pruned current pin does not offer alternate URLs or replace already-loaded data',!(await page.$('[name=bundleVersionLinks], [name=samePublicationLocales]'))&&await page.$eval('.bundle-list',e=>e.textContent.includes('Published 2'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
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
  await prisma?.$disconnect();await pg.stop().catch(()=>{});rmSync(dataDir,{recursive:true,force:true});rmSync(downloadDir,{recursive:true,force:true});
}
// Some child shutdown callbacks can reset exitCode. Exit with the verified result.
process.exit(!completed||failures?1:0);
