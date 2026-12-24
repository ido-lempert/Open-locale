// Real local browser -> retained OTA locale bundle -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { isDeepStrictEqual } from 'node:util';
import { mkdtempSync, rmSync, readFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.OTA_BROWSER_TEST_PG_PORT ?? 55712), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, completed = false, api, web, browser, prisma;
const downloadDir=mkdtempSync(join(tmpdir(),'ol-ota-download-'));
process.exitCode = 1;
// Preserve failures even if incomplete startup cleanup leaves no live handles.
process.on('exit',()=>{if(!completed||failures)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-ota-download-browser-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('ota_download_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/ota_download_browser`;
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


  const entries=Object.fromEntries(Array.from({length:48},(_,i)=>[`key${i}`,i===0?'':i===1?'=Literal\n"עברית"<b>text</b>':`Retained ${i}`]));await call(`${P}/import/en`,{entries},token);
  const specialEntries=[['__proto__','Prototype retained'],['constructor','Constructor retained'],['toString','String retained']];
  for(const [name,value] of specialEntries){const key=await call(`${P}/keys`,{name},token);await call(`${P}/keys/${key.id}/translations`,{locale:'en',value},token,'PUT');}
  const pub=await call(`${P}/ota/publish`,{},token);await call(`${P}/import/en`,{entries:{key2:'NEWER_LIVE'}},token);const expected=await call(`${P}/ota/1/en?branch=main&publicationId=${pub.id}`,undefined,token),bundlePath=`${P}/ota/1/en?branch=main&publicationId=${pub.id}`;
  await page.goto(`${WEB}${bundlePath}`,{waitUntil:'networkidle0'});await page.waitForSelector('.bundle-row');const cdp=await page.createCDPSession();await cdp.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir});const file=join(downloadDir,'ota-locale-bundle.json'),readDownload=async(path=file)=>{for(let n=0;n<100&&!existsSync(path);n++)await new Promise(r=>setTimeout(r,20));if(!existsSync(path))throw new Error('download not finished');return JSON.parse(readFileSync(path,'utf8'));};
  // Put the control below the sticky header even after paging changes document height.
  const clickDownload=async(selector='[name=downloadBundle]')=>{
    await page.$eval(selector, e=>e.scrollIntoView({block:'center',behavior:'instant'}));
    await page.waitForFunction(sel=>{
      const e=document.querySelector(sel),r=e?.getBoundingClientRect();
      return r&&!e.disabled&&e.contains(document.elementFromPoint((r.left+r.right)/2,(r.top+r.bottom)/2));
    },{},selector);
    await page.click(selector);
  };
  let reads=0,writes=0,held,hold=false,fail=false,mismatched=false,wrongPin=false;await page.setRequestInterception(true);page.on('request',req=>{const u=new URL(req.url());if(u.pathname.startsWith('/api/')){if(req.method()==='GET')reads++;else writes++;if(u.pathname.includes('/ota/')){if(fail)return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'PRIVATE_API'})});if(mismatched)return req.respond({status:200,contentType:'application/json',headers:{'X-OpenLocale-Publication-Id':pub.id},body:JSON.stringify({...expected,locale:'he',translations:{'wrong.locale':'WRONG_LOCALE_TEXT'}})});if(wrongPin)return req.respond({status:200,contentType:'application/json',headers:{'X-OpenLocale-Publication-Id':'11111111-1111-4111-8111-111111111111'},body:JSON.stringify({...expected,translations:{'wrong.publication':'OTHER_PUBLICATION_TEXT'}})});if(hold){held=req;return;}}}req.continue();});
  await page.type('[name=bundleSearch]','__proto__');await page.waitForFunction(()=>!document.querySelector('[name=bundleLoading]'));
  check('actual stored prototype key is a literal searchable browser row',await page.$eval('[name=bundleMatches]',e=>e.textContent.includes('1 of 51'))&&await page.$$eval('.bundle-key',es=>es.length===1&&es[0].textContent==='__proto__')&&await page.$$eval('.bundle-value',es=>es.length===1&&es[0].textContent==='Prototype retained'));
  await clickDownload();const specialDownload=await readDownload();check('actual searched download preserves every prototype-named own key',Object.keys(specialDownload.bundle.translations).length===51&&specialEntries.every(([name,value])=>Object.hasOwn(specialDownload.bundle.translations,name)&&specialDownload.bundle.translations[name]===value)&&reads===0&&writes===0);rmSync(file);
  if(failures)throw new Error('Prototype-key fixture failed before pagination checks');
  await page.screenshot({path:'/downloads/ota-prototype-key-desktop.png',fullPage:true});
  await page.$eval('[name=bundleSearch]',e=>{e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));});await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===50);
  await page.click('[name=nextBundlePage]');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===1);await clickDownload();const paged=await readDownload();check('actual file includes all51 retained translations despite current last page with exact pinned scope',isDeepStrictEqual(paged,{schemaVersion:1,projectId:project.id,publicationId:pub.id,scope:'all-loaded-retained-locale-values',bundle:expected})&&Object.keys(paged.bundle.translations).length===51&&paged.bundle.translations.key2==='Retained 2');rmSync(file);
  await page.type('[name=bundleSearch]','key0');await page.waitForFunction(()=>document.querySelector('[name=bundleMatches]')?.textContent.includes('1 of 51'));await clickDownload();const searched=await readDownload();check('local search does not trim downloaded values or issue reads/writes, literal and empty values preserved',isDeepStrictEqual(searched,paged)&&searched.bundle.translations.key0===''&&searched.bundle.translations.key1===entries.key1&&reads===0&&writes===0&&await page.$eval('[name=bundleDownloadNotice]',e=>e.textContent.includes('does not confirm')));await page.screenshot({path:'/downloads/ota-bundle-download-desktop.png',fullPage:true});await page.setViewport({width:390,height:844});await page.screenshot({path:'/downloads/ota-bundle-download-mobile.png',fullPage:true});check('narrow private-content scope/notice/button fit viewport',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&await page.$eval('[name=bundleDownloadScope]',e=>e.textContent.includes('private translation content')));rmSync(file);
  const keyFile=join(downloadDir,'ota-matching-keys.json');
  const keyButton='[name=downloadBundleMatches]';
  const copyLoadedKeys='[name=copyBundleMatches]',copyLoadedStatus='[name=bundleLoadedKeysCopyNotice]';
  const searchKeys=async text=>page.$eval('[name=bundleSearch]',(el,value)=>{el.value=value;el.dispatchEvent(new Event('input',{bubbles:true}));},text);
  await page.setViewport({width:1280,height:900});await searchKeys('');await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===50);
  await page.$eval('[name=nextBundlePage]',e=>e.click());await page.waitForFunction(()=>document.querySelectorAll('.bundle-row').length===1);
  await clickDownload(keyButton);const keys=await readDownload(keyFile);
  await page.waitForFunction(()=>document.querySelector('[name=bundleKeyExportNotice]')&&!document.querySelector('[name=bundleDownloadNotice]'));
  const expectedKeys={schemaVersion:1,scope:'matching-retained-locale-keys',projectId:project.id,publicationId:pub.id,branch:'main',locale:'en',version:1,matchCount:51,loadedKeyCount:51,keys:Object.keys(expected.translations)};
  check('matching key download spans both pages, preserves literal names and omits value fields',isDeepStrictEqual(keys,expectedKeys)&&reads===0&&writes===0&&!existsSync(file)&&!(await page.$('[name=bundleDownloadNotice]')));rmSync(keyFile);
  const canCopyLoadedKeys=!!await page.$(copyLoadedKeys);
  check('loaded locale view offers names-only clipboard copy',canCopyLoadedKeys);
  if(canCopyLoadedKeys){
    await browser.defaultBrowserContext().overridePermissions(WEB,['clipboard-read','clipboard-sanitized-write']);await page.bringToFront();
    await clickDownload(copyLoadedKeys);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('51 key names'),{},copyLoadedStatus);
    check('clipboard copy from the last page preserves all literal matching key names, without reads or writes',
      isDeepStrictEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),expectedKeys.keys)&&reads===0&&writes===0&&
      await page.$$eval('.bundle-row',rows=>rows.length===1)&&!(await page.$('[name=bundleKeyExportNotice]')));
    await page.$eval(copyLoadedKeys,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-loaded-copy-keys-desktop.png',fullPage:false});
  }
  await page.$eval('.bundle-search-controls',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-matching-keys-desktop.png',fullPage:false});
  await page.setViewport({width:390,height:844});await page.select('[name=bundleSearchScope]','values');await searchKeys('Retained 46');
  await page.waitForFunction(()=>document.querySelector('[name=bundleMatches]')?.textContent.startsWith('1 of 51'));
  await clickDownload(keyButton);const filteredKeys=await readDownload(keyFile);
  check('values-only search exports one exact key but no searched value or query',isDeepStrictEqual(filteredKeys,{...expectedKeys,matchCount:1,keys:['key46']})&&reads===0&&writes===0&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));rmSync(keyFile);
  if(canCopyLoadedKeys){
    const formerNoticeCleared=await page.$eval(copyLoadedStatus,e=>!e.textContent.trim());
    await clickDownload(copyLoadedKeys);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('1 key name'),{},copyLoadedStatus);
    check('values-only search copies the one key name and not the searched value',formerNoticeCleared&&
      isDeepStrictEqual(JSON.parse(await page.evaluate(()=>navigator.clipboard.readText())),['key46'])&&reads===0&&writes===0&&
      await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.$eval(copyLoadedKeys,e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-loaded-copy-keys-mobile.png',fullPage:false});
  }
  await page.$eval('.bundle-key-export',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-matching-keys-mobile.png',fullPage:false});
  await searchKeys('PRIVATE NOT FOUND');await page.waitForSelector('[name=bundleEmpty]');
  await page.evaluate(()=>ng.getComponent(document.querySelector('ol-ota-bundle')).downloadMatchingKeys());
  check('zero matches disable download and clear a prior request notice without a file',await page.$eval(keyButton,e=>e.disabled)&&!(await page.$('[name=bundleKeyExportNotice]'))&&readdirSync(downloadDir).length===0);
  if(canCopyLoadedKeys)check('empty loaded search disables copy and discards prior feedback',
    await page.$eval(copyLoadedKeys,e=>e.getAttribute('aria-disabled')==='true')&&await page.$eval(copyLoadedStatus,e=>!e.textContent.trim()));
  await page.select('[name=bundleSearchScope]','all');await searchKeys('key0');
  hold=true;await page.$eval('[name=refreshBundle]',e=>e.click());await page.waitForFunction(()=>document.querySelector('[name=downloadBundle]')?.disabled&&!document.querySelector('[name=bundleDownloadNotice]'));for(let n=0;n<100&&!held;n++)await new Promise(r=>setTimeout(r,20));await page.evaluate(()=>ng.getComponent(document.querySelector('ol-ota-bundle')).download());check('pending read rejects captured export without stale file or notice',reads===1&&readdirSync(downloadDir).length===0);hold=false;await held.continue();held=null;await page.waitForFunction(()=>!document.querySelector('[name=bundleLoading]'));
  fail=true;await page.$eval('[name=refreshBundle]',e=>e.click());await page.waitForSelector('[role=alert]');await page.evaluate(()=>ng.getComponent(document.querySelector('ol-ota-bundle')).download());check('failed read refuses export without raw details or previous content',reads===2&&readdirSync(downloadDir).length===0&&await page.$eval('[name=downloadBundle]',e=>e.disabled)&&!(await page.content()).includes('PRIVATE_API'));
  fail=false;mismatched=true;
  await page.$eval('[name=refreshBundle]',e=>e.click());
  await page.waitForFunction(()=>!document.querySelector('[name=bundleLoading]'));
  check('successful transport carrying another locale does not reveal or export that bundle',
    !!await page.$('[role=alert]') && await page.$eval('[name=downloadBundle]', e => e.disabled) &&
    !(await page.content()).includes('WRONG_LOCALE_TEXT') && readdirSync(downloadDir).length===0);
  mismatched=false;wrongPin=true;
  await page.$eval('[name=refreshBundle]',e=>e.click());
  await page.waitForFunction(()=>!document.querySelector('[name=bundleLoading]'));
  check('a different publication with matching branch version and locale cannot be displayed or downloaded',
    !!await page.$('[role=alert]') && await page.$eval('[name=downloadBundle]', e => e.disabled) &&
    !(await page.content()).includes('OTHER_PUBLICATION_TEXT') && readdirSync(downloadDir).length===0);
  wrongPin=false;
  await page.evaluate(p=>{history.pushState({},'',p);dispatchEvent(new PopStateEvent('popstate'));},`${P}/ota/1/en?branch=main`);await page.waitForFunction(()=>!document.querySelector('[name=bundleLoading]')&&!document.querySelector('[name=downloadBundle]')?.disabled);await page.$eval('[name=downloadBundle]',e=>e.click());const legacy=await readDownload();check('query-only legacy scope exports explicit unpinned identity without old pin',legacy.publicationId===null&&legacy.projectId===project.id&&isDeepStrictEqual(legacy.bundle,expected)&&await page.$eval('[name=bundleIdentity]',e=>e.textContent.includes('Unpinned legacy link')));rmSync(file);
  await page.evaluate(()=>{URL.createObjectURL=()=>{throw new Error('PRIVATE_DOWNLOAD');};ng.getComponent(document.querySelector('ol-ota-bundle')).download();});await page.waitForFunction(()=>document.querySelector('[name=bundleDownloadNotice]')?.textContent.includes('could not be started'));check('local download failure gives fixed guidance',!(await page.content()).includes('PRIVATE_DOWNLOAD'));
  await page.evaluate(()=>{window.oldBundle=ng.getComponent(document.querySelector('ol-ota-bundle'));window.oldBundle.search('');window.oldBundle.changePage(1);window.departedPage=window.oldBundle.page();window.departedRows=window.oldBundle.rows();window.departedNotice=window.oldBundle.downloadNotice();window.afterDestroy=0;URL.createObjectURL=()=>{window.afterDestroy++;return 'blob:local';};history.pushState({},'','/projects');dispatchEvent(new PopStateEvent('popstate'));});await page.waitForFunction(()=>!document.querySelector('ol-ota-bundle'));await page.waitForNetworkIdle({idleTime:100});const departedReads=reads;await page.evaluate(()=>{window.oldBundle.download();window.oldBundle.changePage(-1);});check('departed pagination callbacks preserve captured page rows and feedback without reads',reads===departedReads&&await page.evaluate(()=>window.oldBundle.page()===window.departedPage&&window.departedPage===1&&window.oldBundle.rows()===window.departedRows&&window.oldBundle.downloadNotice()===window.departedNotice));check('departed captured handler cannot export and no mutation occurred',await page.evaluate(()=>window.afterDestroy===0)&&readdirSync(downloadDir).length===0&&writes===0);
  // A separate publication keeps the existing flat download assertions intact.
  const pluralProject = await call('/projects', {name:'Plural bundle fixture',slug:'plural-bundle-fixture',locales:['en','he']}, token);
  const pluralBase = `/projects/${pluralProject.id}`;
  const publishedPluralText = '{count} items at Cafe\u0301 (retained English)';
  const pluralKey = await call(`${pluralBase}/keys`, {name:'cart.items',isPlural:true}, token);
  await call(`${pluralBase}/keys/${pluralKey.id}/translations`, {locale:'en',value:'Items',pluralForms:{one:'',other:publishedPluralText}}, token, 'PUT');
  const otherLocaleText = 'פריטים שפורסמו';
  await call(`${pluralBase}/keys/${pluralKey.id}/translations`, {locale:'he',value:'פריטים',pluralForms:{one:'פריט',other:otherLocaleText}}, token, 'PUT');
  const pluralPub = await call(`${pluralBase}/ota/publish`, {}, token);
  const newPluralText='Unshown comparator text for the plural category';
  await call(`${pluralBase}/keys/${pluralKey.id}/translations`, {locale:'en',value:'Items',pluralForms:{one:'',other:newPluralText}}, token, 'PUT');
  const pluralSecond=await call(`${pluralBase}/ota/publish`,{},token);
  const legacyPlural=await call(`${pluralBase}/ota/publish`,{},token);
  await prisma.$executeRaw`UPDATE ota_publications SET plural_payload = NULL WHERE id = ${legacyPlural.id}::uuid`;
  const pluralPath = `${pluralBase}/ota/1/en?branch=main&publicationId=${pluralPub.id}`;
  await page.goto(`${WEB}${pluralPath}`, {waitUntil:'networkidle0'});
  await page.waitForSelector('.bundle-row');
  const pluralControl = await page.$('[name=includeBundlePluralForms]');
  check('retained bundle can opt in to published plural forms', !!pluralControl);
  if (pluralControl) {
    const priorReads = reads;
    await pluralControl.click();
    await page.waitForSelector('[name=bundlePluralForms]');
    check('real opt-in shows the captured forms without replacing the base value', reads === priorReads + 1 &&
      await page.$eval('.bundle-value', e => e.textContent.trim() === 'Items') &&
      await page.$eval('[name=bundlePluralForms]', e => e.textContent.includes('one') && e.textContent.includes('Empty form') && e.textContent.includes('{count} items')) &&
      !await page.$eval('main',(e,text)=>e.textContent.includes(text),otherLocaleText));
    await page.setViewport({width:1280,height:900});
    await page.screenshot({path:'/downloads/ota-locale-projection-plural-desktop.png',fullPage:true});
    await page.setViewport({width:390,height:844});
    await page.screenshot({path:'/downloads/ota-locale-projection-plural-mobile.png',fullPage:true});
    check('retained plural forms fit a narrow viewport', await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await clickDownload();
    const pluralFile = await readDownload();
    check('opt-in download retains the complete locale forms and pinned identity', pluralFile.publicationId === pluralPub.id &&
      pluralFile.bundle.translations['cart.items'] === 'Items' && pluralFile.bundle.pluralForms['cart.items'].one === '' && pluralFile.bundle.pluralForms['cart.items'].other === publishedPluralText);
    rmSync(file);
    const readsBeforeLocalSearch = reads;
    await page.type('[name=bundleSearch]', '{COUNT}');
    check('search finds literal text present only in a captured plural form without fetching', reads === readsBeforeLocalSearch &&
      await page.$eval('[name=bundleMatches]', e => e.textContent.includes('1 of 1') && e.textContent.includes('loaded plural forms')) &&
      await page.$eval('[name=bundlePluralForms]', e => e.textContent.includes('{count} items')));
    await page.select('[name=bundleSearchScope]','keys');
    await page.waitForSelector('[name=bundleEmpty]');
    check('keys-only excludes loaded plural text without a read', reads===readsBeforeLocalSearch && await page.$eval('[name=bundleEmpty]', e=>e.textContent==='No published keys match this search.'));
    await clickDownload();
    const scopedFile=await readDownload();
    check('scoped search with zero rows leaves the complete plural download unchanged',isDeepStrictEqual(scopedFile,pluralFile)&&reads===readsBeforeLocalSearch&&writes===0);
    rmSync(file);
    await page.select('[name=bundleSearchScope]','values');
    await page.waitForSelector('[name=bundlePluralForms]');
    check('values-only finds loaded plural text without a read',reads===readsBeforeLocalSearch&&await page.$eval('[name=bundleMatches]',e=>e.textContent.includes('1 of 1')&&e.textContent.includes('loaded plural forms')));
    await page.$eval('[name=bundleSearch]', e => e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/ota-search-published-form-mobile.png'});
    const setSearch=async query=>{
      await page.$eval('[name=bundleSearch]', (e,q)=>{e.value=q;e.dispatchEvent(new Event('input',{bubbles:true}));},query);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(resolve)));
    };
    await setSearch('CAFÉ');
    const matches=await page.$('[name=bundlePluralForms]');
    check('canonical plural search finds the unchanged published spelling locally', !!matches &&
      await page.$eval('[name=bundlePluralForms] dd:last-child', (e, original)=>e.textContent===original,publishedPluralText) &&
      await page.$eval('[name=bundleSearch]',e=>e.value==='CAFÉ') && reads===readsBeforeLocalSearch && writes===0);
    if(matches){
      await page.setViewport({width:1280,height:900});
      await page.$eval('[name=bundleSearch]',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:'/downloads/ota-canonical-plural-search.png'});
    }
    await setSearch('cafe');
    check('canonical plural search does not erase accents', !await page.$('[name=bundlePluralForms]') && reads===readsBeforeLocalSearch);
    await setSearch('{COUNT}');
    await page.click('[name=includeBundlePluralForms]');
    await page.waitForFunction(() => document.querySelector('[name=bundleMatches]')?.textContent.includes('0 of 1'));
    check('turning off forms keeps the query but no longer matches plural text',
      await page.$eval('[name=bundleSearch]', e => e.value === '{COUNT}') && !(await page.$('[name=bundlePluralForms]')));
    await page.click('[name=clearBundleSearch]');
    await page.click('[name=includeBundlePluralForms]');
    await page.waitForSelector('[name=bundlePluralForms]');
    const cmp2='[name=compareBundleVersion][value="2"]',cmp3='[name=compareBundleVersion][value="3"]';
    const optIn='[name=comparePublishedPluralForms]',comparison='[name=bundleComparisonStatus]';
    const targetReads=[];
    const watchComparison=req=>{const u=new URL(req.url());if(u.pathname.includes(`${pluralBase}/ota/`))targetReads.push(u.pathname+u.search);};
    page.on('request',watchComparison);
    await page.setViewport({width:1280,height:900});await clickDownload('[name=loadBundleVersions]');await page.waitForSelector(optIn);
    await clickDownload(cmp2);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('1 unchanged'),{},comparison);
    const compare2Path=`/api${pluralBase}/ota/2/en?branch=main&publicationId=${pluralSecond.id}`;
    check('comparison remains flat by default even when the open bundle has plural forms',targetReads.join()===compare2Path&&await page.$eval(optIn,e=>!e.checked));
    const summarySelector='[name=downloadBundleComparisonSummary]',summaryFile=join(downloadDir,'ota-comparison-totals.json');
    await page.setViewport({width:390,height:844});await clickDownload(summarySelector);
    const flatTotals=await readDownload(summaryFile);rmSync(summaryFile);
    await page.waitForSelector('[name=bundleComparisonSummaryNotice]');
    check('flat no-change comparison downloads exact counts and pins without key names or values',isDeepStrictEqual(flatTotals,{
      schemaVersion:1,scope:'retained-ota-comparison-totals',projectId:pluralProject.id,branch:'main',locale:'en',
      from:{version:1,publicationId:pluralPub.id},to:{version:2,publicationId:pluralSecond.id},comparisonMode:'flat',
      totalCounts:{added:0,removed:0,changed:0,unchanged:1},
    })&&targetReads.length===1&&!(await page.$('[name=toggleBundleComparisonKeys]'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-comparison-totals-mobile.png',fullPage:false});
    await page.setViewport({width:1280,height:900});
    await clickDownload(optIn);await page.waitForFunction(sel=>!document.querySelector(sel),{},comparison);
    check('enabling plural comparison clears flat counts without a read',targetReads.length===1&&!(await page.$(`${comparison},[name=bundleComparisonSummaryNotice]`)));
    await clickDownload(cmp2);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('1 changed'),{},comparison);
    check('plural-only change counts once using the exact scoped opt-in read',targetReads.length===2&&targetReads[1]===compare2Path+'&includePluralForms=true'&&await page.$eval(comparison,e=>e.textContent.includes('0 unchanged'))&&await page.$eval('[name=bundlePluralForms]',(e,v)=>e.textContent.includes(v),publishedPluralText)&&!(await page.content()).includes(newPluralText));
    const breakdown='[name=bundleComparisonFieldCounts]';
    await page.setViewport({width:390,height:844});
    check('mobile breakdown includes zero categories and one plural-only key without a read',
      isDeepStrictEqual(await page.$$eval(`${breakdown} li`,es=>es.map(e=>e.textContent.trim())),['0 flat text only','1 plural forms only','0 flat text and plural forms'])&&targetReads.length===2&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-comparison-breakdown-mobile.png',fullPage:false});
    await page.setViewport({width:1280,height:900});
    await clickDownload('[name=toggleBundleComparisonKeys]');await page.waitForSelector('.bundle-comparison-key');
    await clickDownload('[name=downloadBundleComparisonKeys]');const compareFile=join(downloadDir,'ota-comparison-keys.json');const report=await readDownload(compareFile);rmSync(compareFile);
    check('actual comparison JSON records plural scope without either translation value',report.comparisonMode==='flat-and-plural'&&isDeepStrictEqual(report.changes,[{key:'cart.items',kind:'changed',changedFields:'plural'}])&&report.from.publicationId===pluralPub.id&&report.to.publicationId===pluralSecond.id&&!JSON.stringify(report).includes(newPluralText)&&!JSON.stringify(report).includes(publishedPluralText)&&targetReads.length===2);
    await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.evaluate(()=>scrollBy(0,-100));await page.screenshot({path:'/downloads/ota-compare-plural-desktop.png',fullPage:false});
    await page.setViewport({width:390,height:844});await clickDownload(cmp3);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('v3 did not capture plural forms'),{},comparison);
    check('legacy target does not silently fall back to flat counts or export',targetReads.length===3&&targetReads[2]===`/api${pluralBase}/ota/3/en?branch=main&publicationId=${legacyPlural.id}&includePluralForms=true`&&!(await page.$('[name=toggleBundleComparisonKeys],[name=downloadBundleComparisonKeys],[name=downloadBundleComparisonSummary]'))&&await page.$eval(comparison,e=>!e.querySelector('ul'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-compare-plural-legacy-mobile.png',fullPage:false});
    const manualFlat='[name=manualBundleFlatComparison]',hasManualFlat=!!await page.$(manualFlat);
    check('manual legacy comparison offers a separate flat-only link for the exact pins',hasManualFlat);
    if(hasManualFlat){
      await page.setViewport({width:1280,height:900});await page.$eval(comparison,e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:'/downloads/ota-manual-flat-alternative-desktop.png',fullPage:false});
      const link=await page.$eval(manualFlat,e=>({path:e.getAttribute('href'),target:e.target,rel:e.rel}));
      const reviewedPath=`${pluralPath}&compareTo=${legacyPlural.id}&compareMode=flat`;
      const tab=await browser.newPage();const requests=[];await tab.setViewport({width:390,height:844});
      tab.on('request',req=>{const u=new URL(req.url());if(u.pathname.startsWith(`/api${pluralBase}/ota`))requests.push(u.pathname+u.search);});
      await tab.goto(new URL(link.path,WEB).href,{waitUntil:'networkidle0'});
      const run='[name=runLinkedBundleComparison]';await tab.waitForSelector(run);
      const waited=!(await tab.$(comparison))&&isDeepStrictEqual(requests,[`/api${pluralPath}`]);
      await tab.$eval(run,e=>e.click());await tab.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('1 unchanged'),{},comparison);
      check('new tab waits for Run before a same-pair flat comparison, leaving manual plural view alone',
        link.path===reviewedPath&&link.target==='_blank'&&link.rel==='noopener'&&waited&&
        isDeepStrictEqual(requests,[`/api${pluralPath}`,`/api${pluralBase}/ota`,`/api${pluralBase}/ota/3/en?branch=main&publicationId=${legacyPlural.id}`])&&
        await tab.$eval(comparison,e=>['From v1 to v3','0 added','0 removed','0 changed','1 unchanged'].every(t=>e.textContent.includes(t)))&&
        await page.$eval(comparison,e=>e.textContent.includes('did not capture plural forms'))&&await page.$eval(optIn,e=>e.checked)&&targetReads.length===3);
      await tab.$eval(comparison,e=>e.scrollIntoView({block:'center'}));await tab.screenshot({path:'/downloads/ota-manual-flat-alternative-mobile.png',fullPage:false});
      await tab.close();await page.bringToFront();await page.setViewport({width:390,height:844});
    }
    await clickDownload(optIn);await page.waitForFunction(sel=>!document.querySelector(sel),{},comparison);
    await clickDownload(cmp3);await page.waitForFunction(sel=>document.querySelector(sel)?.textContent.includes('1 unchanged'),{},comparison);
    check('explicitly turning off plural comparison allows flat comparison of the legacy target',targetReads.length===4&&targetReads[3]===`/api${pluralBase}/ota/3/en?branch=main&publicationId=${legacyPlural.id}`&&await page.$eval(optIn,e=>!e.checked));
    page.off('request',watchComparison);
    await prisma.$executeRaw`UPDATE ota_publications SET plural_payload = NULL WHERE id = ${pluralPub.id}::uuid`;
    await clickDownload('[name=refreshBundle]');
    await page.waitForFunction(() => document.querySelector('[name=bundlePluralScope]')?.textContent.includes('did not capture'));
    check('legacy publication explains that plural forms were not captured', !(await page.$('[name=bundlePluralForms]')) &&
      await page.$eval('.bundle-value', e => e.textContent.trim() === 'Items'));
  }
  const reasonProject=await call('/projects',{name:'Comparison change reasons',slug:'ota-comparison-reasons',locales:['en','he']},token);
  const R=`/projects/${reasonProject.id}`;
  const changes=[['text.both','New flat both','New plural both'],['text.flat','New flat only','Old plural'],['text.plural','Old flat','New plural only']];
  const keyIds=new Map();
  for(const [name] of changes){
    const key=await call(`${R}/keys`,{name,isPlural:true},token);keyIds.set(name,key.id);
    await call(`${R}/keys/${key.id}/translations`,{locale:'en',value:'Old flat',pluralForms:{other:'Old plural'}},token,'PUT');
  }
  const beforeReasons=await call(`${R}/ota/publish`,{},token);
  for(const [name,value,other] of changes)await call(`${R}/keys/${keyIds.get(name)}/translations`,{locale:'en',value,pluralForms:{other}},token,'PUT');
  const afterReasons=await call(`${R}/ota/publish`,{},token);
  await page.setViewport({width:1280,height:900});
  await page.goto(`${WEB}${R}/ota/1/en?branch=main&publicationId=${beforeReasons.id}`,{waitUntil:'networkidle0'});await page.waitForSelector('.bundle-row');
  await clickDownload('[name=includeBundlePluralForms]');await page.waitForSelector('[name=bundlePluralForms]');
  await clickDownload('[name=loadBundleVersions]');await page.waitForSelector('[name=comparePublishedPluralForms]');
  const compareSelector='[name=compareBundleVersion]';const opt='[name=comparePublishedPluralForms]';
  const optsBefore=reads;await clickDownload(opt);await clickDownload(compareSelector);
  await page.waitForFunction(()=>document.querySelector('[name=bundleComparisonStatus]')?.textContent.includes('3 changed'));
  await clickDownload('[name=toggleBundleComparisonKeys]');await page.waitForFunction(()=>document.querySelectorAll('.bundle-comparison-key').length===3);
  const capturedReasons=await page.$$eval('.bundle-comparison-key',els=>els.map(e=>[e.querySelector('code').textContent,e.querySelector('span').textContent]));
  check('plural comparison distinguishes flat, plural, and both per key without extra reads',isDeepStrictEqual(capturedReasons,[['text.both','Flat text and plural forms changed'],['text.flat','Only flat text changed'],['text.plural','Only plural forms changed']])&&reads===optsBefore+1);
  const reasonFile=join(downloadDir,'ota-comparison-keys.json');await clickDownload('[name=downloadBundleComparisonKeys]');
  const reasonReport=await readDownload(reasonFile);rmSync(reasonFile);
  check('real reason export contains all three reason codes without values',reasonReport.comparisonMode==='flat-and-plural'&&reasonReport.from.publicationId===beforeReasons.id&&reasonReport.to.publicationId===afterReasons.id&&isDeepStrictEqual(reasonReport.changes,[{key:'text.both',kind:'changed',changedFields:'both'},{key:'text.flat',kind:'changed',changedFields:'flat'},{key:'text.plural',kind:'changed',changedFields:'plural'}])&&!JSON.stringify(reasonReport).includes('New plural')&&reads===optsBefore+1);
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-comparison-reasons-desktop.png',fullPage:false});
  const reasonSelect='[name=bundleComparisonFilter]',reasonQuery='[name=bundleComparisonQuery]';
  await page.select(reasonSelect,'plural');
  await page.waitForFunction(()=>document.querySelector('[name=bundleComparisonKeyCount]')?.textContent.includes('1 of 3'));
  check('plural-only filter selects one exact row and leaves release totals and reads unchanged',
    await page.$eval('.bundle-comparison-key code',e=>e.textContent==='text.plural')&&
    await page.$eval('[name=bundleComparisonStatus]',e=>e.textContent.includes('3 changed'))&&reads===optsBefore+1);
  await clickDownload('[name=downloadBundleComparisonKeys]');const filteredReasons=await readDownload(reasonFile);rmSync(reasonFile);
  check('filtered download records its exact reason scope and both pins without exact values',
    filteredReasons.changeType==='changed'&&filteredReasons.changedFieldsFilter==='plural'&&filteredReasons.matchCount===1&&filteredReasons.totalCounts.changed===3&&
    isDeepStrictEqual(filteredReasons.totalChangedFields,{flat:1,plural:1,both:1})&&
    filteredReasons.from.publicationId===beforeReasons.id&&filteredReasons.to.publicationId===afterReasons.id&&
    isDeepStrictEqual(filteredReasons.changes,[{key:'text.plural',kind:'changed',changedFields:'plural'}])&&!JSON.stringify(filteredReasons).includes('New plural'));
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-comparison-filter-plural-desktop.png',fullPage:false});
  check('desktop breakdown stays fixed beside a one-key filter result',
    isDeepStrictEqual(await page.$$eval('[name=bundleComparisonFieldCounts] li',es=>es.map(e=>e.textContent.trim())),['1 flat text only','1 plural forms only','1 flat text and plural forms'])&&reads===optsBefore+1);
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-65));await page.screenshot({path:'/downloads/ota-comparison-breakdown-desktop.png',fullPage:false});
  await page.type(reasonQuery,'secret no match');await page.waitForSelector('[name=emptyBundleComparisonFilter]');
  const totalFile=join(downloadDir,'ota-comparison-totals.json');await clickDownload('[name=downloadBundleComparisonSummary]');
  const totals=await readDownload(totalFile);rmSync(totalFile);await page.waitForSelector('[name=bundleComparisonSummaryNotice]');
  check('plural-aware totals download contains full counts but neither key names nor an empty filter or query',isDeepStrictEqual(totals,{
    schemaVersion:1,scope:'retained-ota-comparison-totals',projectId:reasonProject.id,branch:'main',locale:'en',
    from:{version:1,publicationId:beforeReasons.id},to:{version:2,publicationId:afterReasons.id},comparisonMode:'flat-and-plural',
    totalCounts:{added:0,removed:0,changed:3,unchanged:0},totalChangedFields:{flat:1,plural:1,both:1},
  })&&reads===optsBefore+1&&!(await page.$('[name=bundleComparisonExportNotice]')));
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'start'}));await page.evaluate(()=>scrollBy(0,-65));await page.screenshot({path:'/downloads/ota-comparison-totals-desktop.png',fullPage:false});
  await clickDownload('[name=clearBundleComparisonQuery]');
  await page.setViewport({width:390,height:844});await page.select(reasonSelect,'both');await page.type(reasonQuery,'flat');
  await page.waitForSelector('[name=emptyBundleComparisonFilter]');
  check('mobile reason filter narrows key search and disables empty download without another read',
    await page.$eval('[name=downloadBundleComparisonKeys]',e=>e.disabled)&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&reads===optsBefore+1);
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-comparison-filter-empty-mobile.png',fullPage:false});
  await clickDownload('[name=clearBundleComparisonQuery]');
  await page.waitForFunction(()=>document.querySelector('.bundle-comparison-key code')?.textContent==='text.both');
  check('clear search keeps exact reason filter and restores its single match',await page.$eval(reasonSelect,e=>e.value==='both')&&reads===optsBefore+1);
  await clickDownload(opt);
  await page.waitForFunction(()=>!document.querySelector('[name=bundleComparisonStatus]'));
  await clickDownload(compareSelector);await page.waitForFunction(()=>document.querySelector('[name=bundleComparisonStatus]')?.textContent.includes('2 changed'));
  await clickDownload('[name=toggleBundleComparisonKeys]');await page.waitForFunction(()=>document.querySelectorAll('.bundle-comparison-key').length===2);
  check('flat comparison leaves the plural-only change out and keeps legacy labels',reads===optsBefore+2&&!(await page.$('[name=bundleComparisonFieldCounts]'))&&await page.$eval(reasonSelect,e=>e.value==='all'&&!e.querySelector('optgroup'))&&await page.$$eval('.bundle-comparison-key',es=>es.every(e=>e.querySelector('span').textContent==='Changed text'))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.$eval('.bundle-compare',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/ota-comparison-reasons-flat-mobile.png',fullPage:false});
  check('no OTA download runtime errors',!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d)));completed=true;process.exitCode=failures?1:0;
} catch(e){failures++;console.log(`FAIL suite aborted: ${e?.stack??e}`);process.exitCode=1;}
finally {
  await browser?.close();rmSync(downloadDir,{recursive:true,force:true});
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
