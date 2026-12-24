// Real local browser -> settings read-only OTA publication metadata refresh -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.SETTINGS_METADATA_GUARD_TEST_PG_PORT ?? 56063), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, completed = false, api, web, browser, prisma;
process.exitCode = 1;
process.on('exit',()=>{if(!completed||failures)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-ota-refresh-browser-'));
const downloadDir = mkdtempSync(join(tmpdir(), 'ol-ota-metadata-download-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('ota_refresh_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/ota_refresh_browser`;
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


  await call(P+'/import/en',{entries:{title:'Fixture publication content',empty:'',subtitle:'More content'}},token);
  await call(P+'/import/he',{entries:{title:'כותרת',subtitle:'תיאור'}},token);
  const first=await call(P+'/ota/publish',{branch:'main'},token);
  await page.goto(`${WEB}${P}/settings`,{waitUntil:'networkidle0'});await page.waitForSelector('[name=otaBranch]');await page.waitForNetworkIdle({idleTime:200});
  const metadataPanel = await page.$$('section.panel');
  const inspectHref = `${P}/ota/1/he?branch=main&publicationId=${first.id}`;
  await page.waitForSelector(`a[href="${inspectHref}"]`);
  check('Settings loads both pinned locale links and five retained translation values without showing their content',
    metadataPanel.length>0 && await page.$eval(`a[href="${inspectHref}"]`,a=>{
      const row=a.closest('li');return row?.textContent.includes('en, he')&&row.textContent.includes('5 translations')&&
        row.textContent.includes('Inspect en')&&!row.textContent.includes('Fixture publication content');
    }));
  let reads=0,writes=0,bundleReads=0,holdNext=false,held,holdPublish=false,heldPublish;
  await page.setRequestInterception(true);page.on('request',r=>{const path=new URL(r.url()).pathname;if(path.startsWith('/api/')){if(r.method()==='GET'){reads++;if(path.startsWith(`/api${P}/ota/`))bundleReads++;if(path===`/api${P}/ota`&&holdNext){holdNext=false;held=r;return;}}else {writes++;if(path===`/api${P}/ota/publish`&&holdPublish){holdPublish=false;heldPublish=r;return;}}}r.continue();});
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const click=async name=>{await page.$eval(`[name=${name}]`,e=>e.scrollIntoView({block:'center'}));await settle();await page.click(`[name=${name}]`);await settle();};
  const field=async(name,value)=>{await page.$eval(`[name=${name}]`,(e,v)=>{e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));},value);await settle();};
  const start=async()=>{held=null;holdNext=true;await click('refreshSettingsOta');for(let n=0;n<150&&!held;n++)await new Promise(r=>setTimeout(r,20));if(!held)throw new Error('Publication metadata read not held');};
  const answer=async(body,status=200)=>{const r=held;held=null;await r.respond({status,contentType:'application/json',body:JSON.stringify(body)});await page.waitForFunction(()=>!ng.getComponent(document.querySelector('ol-settings')).otaListRefreshing());await settle();};
  await field('name','Other draft');await field('newRuleName','Unsent rule');await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));c.otaNotice.set('Earlier publish receipt');c.error.set('Independent error');window.originalBranches=JSON.stringify(c.branches());});
  const counts=[reads,writes];await start();await page.evaluate(()=>ng.getComponent(document.querySelector('ol-settings')).refreshOtaList());check('explicit metadata read once and duplicate button/handler refuse',reads===counts[0]+1&&writes===counts[1]&&await page.$eval('[name=refreshSettingsOta]',e=>e.disabled));
  await call(P+'/ota/publish',{branch:'main'},token);await answer(await call(P+'/ota',null,token));
  check('real newer publications preserve selected branch receipt all drafts and independent state',await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));return c.otaPubs().length===2&&c.otaPubs().some(p=>p.version===2)&&c.otaBranch()==='main'&&c.otaNotice()==='Earlier publish receipt'&&c.error()==='Independent error'&&c.name()==='Other draft'&&c.newRuleName()==='Unsent rule'&&JSON.stringify(c.branches())===window.originalBranches&&c.otaListRefreshNotice().includes('does not verify');}));
  const capture=async label=>{await page.setViewport({width:1280,height:900});await page.$eval('[name=refreshSettingsOta]',e=>e.scrollIntoView({block:'center'}));await settle();await page.screenshot({path:`/downloads/settings-ota-refresh-${label}-desktop.png`});await page.setViewport({width:390,height:844});await page.$eval('[name=refreshSettingsOta]',e=>scrollTo(0,scrollY+e.getBoundingClientRect().top-95));await settle();await page.screenshot({path:`/downloads/settings-ota-refresh-${label}-mobile.png`});check(label+' metadata status fits390px',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&await page.$eval('[name=settingsOtaListRefreshNotice]',e=>e.getBoundingClientRect().right<=innerWidth));await page.setViewport({width:1280,height:900});};await capture('projected-metadata');
  await start();await answer({message:'PRIVATE RAW ERROR'},503);check('503 retains previous publications branch receipt and bounded retry',await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));return c.otaPubs().length===2&&c.otaBranch()==='main'&&c.otaNotice()==='Earlier publish receipt'&&c.error()==='Independent error'&&c.otaListRefreshNotice().includes('could not be refreshed')&&!c.otaListRefreshNotice().includes('PRIVATE');}));await capture('failure');
  await start();await answer(await call(P+'/ota',null,token));check('explicit retry stays read-only without bundle fetch',writes===counts[1]&&bundleReads===0&&await page.$eval('[name=settingsOtaListRefreshNotice]',e=>e.textContent.includes('was refreshed')));
  for(const fail of [false,true]) {
    const old=await call(P+'/ota',null,token);await start();heldPublish=null;holdPublish=true;const priorWrites=writes;await click('publishSettingsOta');for(let n=0;n<150&&!heldPublish;n++)await new Promise(r=>setTimeout(r,20));if(!heldPublish)throw new Error('Explicit publish not held');
    await page.evaluate(()=>ng.getComponent(document.querySelector('ol-settings')).publishOta());check('actual pending publish refuses duplicate handler '+fail,writes===priorWrites+1&&await page.$eval('[name=publishSettingsOta]',e=>e.disabled));await heldPublish.continue();heldPublish=null;await page.waitForFunction(()=>!ng.getComponent(document.querySelector('ol-settings')).busy());await answer(fail?{message:'PRIVATE LATE ERROR'}:old,fail?503:200);
    const saved=await call(P+'/ota',null,token);check('late metadata '+(fail?'failure':'success')+' cannot replace actual newer publish or add feedback',await page.evaluate(saved=>{const c=ng.getComponent(document.querySelector('ol-settings'));return c.otaPubs().length===saved.length&&c.otaPubs()[0].id===saved[0].id&&c.otaNotice().includes('Published main v'+saved[0].version)&&c.otaListRefreshNotice()==='';},saved));
  }
  for(let n=0;n<7;n++)await call(P+'/ota/publish',{branch:'main'},token);
  const pageMetadata=await call(P+'/ota',null,token);
  await start();await answer(pageMetadata);
  const renderedPublications=()=>page.$$eval('[name=otaPublicationRows] li',rows=>rows.map(row=>Array.from(row.querySelectorAll('a[name=inspectOtaPublication]'),a=>a.getAttribute('href'))));
  const expectedLinks=(items)=>items.map(item=>item.locales.map(locale=>`${P}/ota/${item.version}/${locale}?branch=${item.branch}&publicationId=${item.id}`));
  check('first OTA page renders ten publications in loaded order with exact branch locale and pin links',pageMetadata.length===11&&
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(pageMetadata.slice(0,10)))&&
    await page.$eval('[name=previousOtaPublicationPage]',button=>button.disabled));
  const downloadClient=await page.createCDPSession();
  await downloadClient.send('Page.setDownloadBehavior',{behavior:'allow',downloadPath:downloadDir});
  const downloadFile=join(downloadDir,'ota-publication-metadata.json');
  const downloadMetadata=async()=>{
    await click('downloadOtaPublicationMetadata');
    for(let n=0;n<100&&!existsSync(downloadFile);n++)await new Promise(r=>setTimeout(r,20));
    if(!existsSync(downloadFile))throw new Error('Publication metadata download did not finish');
    const body=JSON.parse(readFileSync(downloadFile,'utf8'));rmSync(downloadFile);return body;
  };
  const expectedMetadata=(publications,branch=null,locale=null,version=null,order=null)=>({schemaVersion:1,projectId:project.id,scope:'loaded-ota-publication-metadata',
    filters:{branch,locale,...(version===null?{}:{version})},...(order===null?{}:{order}),publications:publications.map(({id,version,branch,createdAt,locales,translations})=>({id,branch,version,createdAt,locales,translations}))});
  const pageRequests=[reads,writes,bundleReads];
  await click('nextOtaPublicationPage');
  check('second OTA page renders the exact oldest publication and does not fetch or write',
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(pageMetadata.slice(10)))&&
    JSON.stringify([reads,writes,bundleReads])===JSON.stringify(pageRequests)&&
    await page.$eval('[name=nextOtaPublicationPage]',button=>button.disabled)&&
    await page.$eval('[name=otaPublicationPageStatus]',e=>e.textContent.includes('Page 2 of 2. Showing 1 of 11 loaded publications.')));
  const pageDownload=await downloadMetadata();
  check('an actual page-two JSON download contains all eleven loaded metadata rows, not bundle bytes',
    JSON.stringify(pageDownload)===JSON.stringify(expectedMetadata(pageMetadata))&&
    !JSON.stringify(pageDownload).includes('Fixture publication content')&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(pageRequests));
  for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
    await page.setViewport({width,height});await page.$eval('[name=downloadOtaPublicationMetadata]',e=>e.scrollIntoView({block:'center'}));await settle();
    check(`publication metadata download controls fit ${size}`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&
      await page.$eval('[name=otaPublicationDownloadNotice]',e=>e.getBoundingClientRect().right<=innerWidth));
    await page.screenshot({path:`/downloads/settings-ota-metadata-download-${size}.png`});
  }
  await page.setViewport({width:1280,height:900});
  for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
    await page.setViewport({width,height});await page.$eval('[name=otaPublicationPageStatus]',e=>e.scrollIntoView({block:'center'}));await settle();
    check(`OTA page controls and pinned links fit ${size}`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&
      await page.$eval('[name=otaPublicationRows]',e=>e.getBoundingClientRect().right<=innerWidth)&&
      await page.evaluate(()=>document.querySelector('[name=previousOtaPublicationPage]').getBoundingClientRect().top===
        document.querySelector('[name=nextOtaPublicationPage]').getBoundingClientRect().top));
    await page.screenshot({path:`/downloads/settings-ota-publication-page-two-${size}.png`});
  }
  await page.setViewport({width:1280,height:900});
  const orderField='[name=otaPublicationOrder]';
  await page.select(orderField,'oldest');await settle();
  const oldestLoaded=[...pageMetadata].sort((a,b)=>Date.parse(a.createdAt)-Date.parse(b.createdAt));
  check('oldest-first sorts the complete loaded list before paging and jumps from page two back to page one',
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(oldestLoaded.slice(0,10)))&&
    await page.$eval('[name=otaPublicationPageStatus]',e=>e.textContent.includes('Page 1 of 2'))&&
    !await page.$('[name=otaPublicationDownloadNotice]')&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(pageRequests));
  await page.select(orderField,'loaded');await settle();await click('nextOtaPublicationPage');
  await start();await answer({message:'PRIVATE RAW ERROR'},503);
  check('failed metadata refresh retains page two and exact pinned links',
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(pageMetadata.slice(10))));
  await prisma.otaPublication.deleteMany({where:{projectId:project.id,version:{gt:8}}});
  await start();await answer(await call(P+'/ota',null,token));
  check('shrinking the real retained list clamps to the last valid page without changing the prior receipt or drafts',
    (await renderedPublications()).length===8&&!await page.$('[name=otaPublicationPageStatus]')&&
    await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));return c.otaPublicationPage()===0&&c.otaBranch()==='main'&&c.otaNotice().includes('Published main v4')&&c.name()==='Other draft';}));
  const beforeLinks=[reads,writes,bundleReads];const afterCandidate=pageMetadata.find(pub=>pub.branch==='main'&&pub.version===2);
  const previousHrefs=['en','he'].map(locale=>`${P}/ota/1/${locale}?branch=main&publicationId=${first.id}&compareTo=${afterCandidate.id}&compareMode=flat`);
  await page.select('[name=otaPublicationVersionFilter]','2');await settle();
  const disclosure='[name=otaPredecessorComparisons] summary';
  await page.$eval(disclosure,e=>e.scrollIntoView({block:'center'}));await settle();await page.click(disclosure);await settle();
  check('Settings offers exact earlier pins for both locales even while the earlier publication is filtered out',
    await page.$$eval('[name=compareEarlierOtaPublication]',es=>es.map(e=>e.getAttribute('href')).join())===previousHrefs.join()&&
    (await renderedPublications()).length===1&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(beforeLinks)&&
    await page.$eval('[name=otaBranch]',e=>e.value==='main'));
  await page.$eval('[name=otaPublicationRows]',e=>e.scrollIntoView({block:'center'}));await page.evaluate(()=>scrollBy(0,-78));await settle();
  await page.screenshot({path:'/downloads/settings-ota-compare-earlier-desktop.png',fullPage:false});
  const openHref=`${WEB}${previousHrefs[1]}`;
  const resultTarget=browser.waitForTarget(t=>t.type()==='page'&&t.url()===openHref);
  await page.click(`[name=compareEarlierOtaPublication][href="${previousHrefs[1]}"]`);
  const comparePage=await (await resultTarget).page();await comparePage.setViewport({width:390,height:844});
  await comparePage.waitForSelector('[name=runLinkedBundleComparison]:not([aria-disabled=true])');
  check('earlier comparison opens in a second tab and leaves the Settings filter and draft intact',
    !await comparePage.$('[name=bundleComparisonStatus]')&&await page.$eval('[name=otaPublicationVersionFilter]',e=>e.value==='2')&&
    await page.$eval('[name=name]',e=>e.value==='Other draft')&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(beforeLinks));
  const compareReads=[];comparePage.on('request',req=>{const url=new URL(req.url());if(url.pathname.startsWith(`/api${P}/ota`))compareReads.push(url.pathname+url.search);});
  await comparePage.$eval('[name=runLinkedBundleComparison]',e=>e.scrollIntoView({block:'center'}));await comparePage.click('[name=runLinkedBundleComparison]');
  await comparePage.waitForFunction(()=>document.querySelector('[name=bundleComparisonStatus]')?.textContent.includes('From v1 to v2'));
  check('real linked Hebrew comparison checks metadata and the pinned target before showing full totals',
    JSON.stringify(compareReads)===JSON.stringify([`/api${P}/ota`,`/api${P}/ota/2/he?branch=main&publicationId=${afterCandidate.id}`])&&
    await comparePage.$eval('[name=bundleComparisonStatus]',e=>['0 added','0 removed','0 changed','2 unchanged','he'].every(t=>e.textContent.includes(t)))&&
    await comparePage.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await comparePage.$eval('[name=bundleComparisonStatus]',e=>e.scrollIntoView({block:'start'}));await comparePage.evaluate(()=>scrollBy(0,-72));
  await comparePage.screenshot({path:'/downloads/settings-ota-compare-earlier-mobile.png',fullPage:false});
  await comparePage.close();await page.bringToFront();await click('clearOtaPublicationVersionFilter');
  const filterBranch=await call(P+'/branches',{name:'campaign'},token);
  await call(P+'/branches',{name:'campaign-qa'},token);
  await call(P+'/import/en?branch=campaign',{entries:{campaign_title:'English campaign'}},token);
  await call(P+'/import/he?branch=campaign',{entries:{campaign_title:'כותרת הקמפיין'}},token);
  const campaignPublication=await call(P+'/ota/publish',{branch:'campaign'},token);
  await prisma.otaPublication.update({where:{id:campaignPublication.id},data:{createdAt:new Date(Date.parse(first.createdAt)-14*86_400_000)}});
  await call(P+'/import/he?branch=campaign-qa',{entries:{qa_campaign_title:'בדיקת הקמפיין'}},token);
  const qaPublication=await call(P+'/ota/publish',{branch:'campaign-qa'},token);
  await prisma.otaPublication.update({where:{id:qaPublication.id},data:{createdAt:new Date(Date.parse(first.createdAt)-4*86_400_000)}});
  const allBranches=await call(P+'/ota',null,token);
  await start();await answer(allBranches);
  const filterRequests=[reads,writes,bundleReads];
  await page.$eval('[name=otaPublicationFilter]',e=>e.scrollIntoView({block:'center'}));
  await page.select('[name=otaPublicationFilter]','campaign');await settle();
  check('OTA publication filtering is exact and keeps the publish branch and receipt without network activity',
    allBranches.find(pub=>pub.branch==='campaign')?.locales.join(',')==='en,he'&&
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(allBranches.filter(pub=>pub.branch==='campaign')))&&
    await page.$eval('[name=otaPublicationFilterCount]',e=>e.textContent.includes('1 of 10 loaded publications on campaign'))&&
    await page.$eval('[name=otaBranch]',e=>e.value==='main')&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(filterRequests));
  const localeRequests=[reads,writes,bundleReads];
  await page.select('[name=otaPublicationLocaleFilter]','en');await settle();
  check('matching locale and branch preserve both pinned locale inspection links and make no requests',
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(allBranches.filter(pub=>pub.branch==='campaign')))&&
    await page.$eval('[name=otaPublicationFilterCount]',e=>e.textContent.includes('1 of 10 loaded publications on campaign with locale en'))&&
    JSON.stringify([reads,writes,bundleReads])===JSON.stringify(localeRequests));
  const filteredDownload=await downloadMetadata();
  check('actual filtered JSON preserves the matched publication pin and locales, not translations or receipt',
    JSON.stringify(filteredDownload)===JSON.stringify(expectedMetadata(allBranches.filter(pub=>pub.branch==='campaign'),'campaign','en'))&&
    !JSON.stringify(filteredDownload).includes('English campaign')&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(localeRequests));
  const captureLocaleFilter=async label=>{
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('[name=otaPublicationLocaleFilter]',e=>e.scrollIntoView({block:'center'}));await settle();
      check(`${label} combined OTA filters fit ${size}`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&
        await page.$eval('[name=otaPublicationLocaleFilter]',e=>e.getBoundingClientRect().right<=innerWidth));
      await page.screenshot({path:`/downloads/settings-ota-locale-filter-${label}-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  };
  await captureLocaleFilter('match');
  const versionRequests=[reads,writes,bundleReads];
  const versionField='[name=otaPublicationVersionFilter]';
  await page.select('[name=otaPublicationFilter]','');await page.select('[name=otaPublicationLocaleFilter]','');
  await page.select(versionField,'1');await settle();
  const sameVersion=allBranches.filter(pub=>pub.version===1);
  check('exact OTA version can match several branches and keeps their own pinned links with no requests',sameVersion.length===3&&
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(sameVersion))&&
    await page.$eval('[name=otaPublicationFilterCount]',e=>e.textContent.includes('3 of 10 loaded publications at version v1'))&&
    JSON.stringify([reads,writes,bundleReads])===JSON.stringify(versionRequests));
  const orders=[['oldest','desktop',1280,900],['newest','mobile',390,844]];
  for(const [order,size,width,height] of orders){
    const matching=[...sameVersion].sort((a,b)=>(order==='oldest'?1:-1)*(Date.parse(a.createdAt)-Date.parse(b.createdAt)));
    await page.select(orderField,order);await settle();
    check(`${order} uses actual publication time across branches while keeping the pinned version rows`,
      matching[0].branch===(order==='oldest'?'campaign':'main')&&
      JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(matching))&&
      JSON.stringify([reads,writes,bundleReads])===JSON.stringify(versionRequests));
    if(order==='oldest'){
      const orderedDownload=await downloadMetadata();
      check('actual metadata JSON matches the visible oldest-first order, keeps version, and contains no content',
        JSON.stringify(orderedDownload)===JSON.stringify(expectedMetadata(matching,null,null,1,'oldest'))&&
        !JSON.stringify(orderedDownload).includes('English campaign')&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(versionRequests));
    }
    await page.setViewport({width,height});
    await page.$eval(orderField,e=>scrollTo(0,scrollY+e.getBoundingClientRect().top-(innerWidth>500?135:132)));await settle();
    check(`publication order selector and first pinned row fit ${size}`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
      ['[name=otaPublicationOrder]','[name=otaPublicationRows] li:first-child'].every(selector=>{
        const r=document.querySelector(selector).getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
      })));
    await page.screenshot({path:`/downloads/settings-ota-time-order-${size}.png`});
  }
  await page.setViewport({width:1280,height:900});await page.select(orderField,'loaded');await settle();
  await page.select('[name=otaPublicationFilter]','campaign');await page.select('[name=otaPublicationLocaleFilter]','en');await settle();
  const versionDownload=await downloadMetadata();
  check('actual JSON download includes the exact selected numeric version and only matching pinned metadata',
    JSON.stringify(versionDownload)===JSON.stringify(expectedMetadata(sameVersion.filter(pub=>pub.branch==='campaign'),'campaign','en',1))&&
    JSON.stringify([reads,writes,bundleReads])===JSON.stringify(versionRequests)&&
    await page.$eval('[name=otaBranch]',e=>e.value==='main'));
  await page.$eval('[name=otaPublicationFilterCount]',e=>e.scrollIntoView({block:'center'}));await settle();
  await page.screenshot({path:'/downloads/settings-ota-version-filter-match-desktop.png'});
  await page.select(versionField,'2');await settle();
  check('a version on another branch does not widen combined filters or enable download',
    await page.$eval('[name=otaPublicationVersionCombinationEmpty]',e=>e.textContent.includes('version v2'))&&
    !await page.$('[name=otaPublicationRows] a')&&await page.$eval('[name=downloadOtaPublicationMetadata]',e=>e.disabled)&&
    !await page.$('[name=otaPublicationDownloadNotice]')&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(versionRequests));
  await click('clearOtaPublicationVersionFilter');
  check('clearing only version leaves branch and locale selections and restores their pinned row',
    await page.$eval('[name=otaPublicationFilter]',e=>e.value==='campaign')&&await page.$eval('[name=otaPublicationLocaleFilter]',e=>e.value==='en')&&
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(sameVersion.filter(pub=>pub.branch==='campaign')))&&
    JSON.stringify([reads,writes,bundleReads])===JSON.stringify(versionRequests));

  await page.select('[name=otaPublicationFilter]','campaign-qa');await settle();
  check('a locale on another branch does not widen the selected branch or show unrelated links',
    await page.$eval('[name=otaPublicationCombinedFilterEmpty]',e=>e.textContent.includes('No loaded publications on campaign-qa include locale en'))&&
    !await page.$('[name=otaPublicationRows] a')&&await page.$eval('[name=downloadOtaPublicationMetadata]',e=>e.disabled)&&
    !await page.$('[name=otaPublicationDownloadNotice]')&&JSON.stringify([reads,writes,bundleReads])===JSON.stringify(localeRequests));
  await captureLocaleFilter('no-match');
  await click('clearOtaPublicationLocaleFilter');
  check('clearing locale preserves branch selection and restores its exact Hebrew pin without requests',
    await page.$eval('[name=otaPublicationFilter]',e=>e.value==='campaign-qa')&&
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(allBranches.filter(pub=>pub.branch==='campaign-qa')))&&
    JSON.stringify([reads,writes,bundleReads])===JSON.stringify(localeRequests));
  await page.select('[name=otaPublicationFilter]','campaign');await settle();
  const captureFilter=async label=>{
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('[name=otaPublicationFilter]',e=>e.scrollIntoView({block:'center'}));await settle();
      check(`${label} OTA branch filter fits ${size}`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&
        await page.$eval('[name=otaPublicationFilter]',e=>e.getBoundingClientRect().right<=innerWidth));
      await page.screenshot({path:`/downloads/settings-ota-branch-filter-${label}-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  };
  await captureFilter('active');
  await call(P+'/branches/'+filterBranch.id,null,token,'DELETE');
  await start();await answer(await call(P+'/ota',null,token));
  check('removing the filtered branch keeps the selected filter with no results rather than widening it',
    await page.$eval('[name=otaPublicationFilter]',e=>e.value==='campaign'&&e.selectedOptions[0].textContent.includes('no loaded publications'))&&
    await page.$eval('[name=otaPublicationFilterEmpty]',e=>e.textContent.includes('No loaded publications on campaign'))&&
    !await page.$('[name=otaPublicationRows] a'));
  await captureFilter('missing');
  const clearRequests=[reads,writes,bundleReads];await click('clearOtaPublicationFilter');
  check('clearing the OTA branch filter restores all nine exact pin rows locally without changing prior drafts',
    JSON.stringify(await renderedPublications())===JSON.stringify(expectedLinks(allBranches.filter(pub=>pub.branch!=='campaign')))&&
    JSON.stringify([reads,writes,bundleReads])===JSON.stringify(clearRequests)&&
    await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));return c.otaBranch()==='main'&&c.otaNotice().includes('Published main v4')&&c.name()==='Other draft';}));
  await page.select(versionField,'8');await settle();
  const toPrune=allBranches.find(pub=>pub.branch==='main'&&pub.version===8);
  if(!toPrune)throw new Error('Expected main v8 in fixture');
  await prisma.otaPublication.delete({where:{id:toPrune.id}});
  const afterVersionPrune=await call(P+'/ota',null,token);
  await start();await answer(afterVersionPrune);
  check('pruned version stays selected after the real retained list refresh and never widens to other publications',
    afterVersionPrune.length===8 && await page.$eval(versionField,e=>e.value==='8'&&e.selectedOptions[0].textContent.includes('no loaded publications'))&&
    await page.$eval('[name=otaPublicationVersionFilterEmpty]',e=>e.textContent.includes('No loaded publications at version v8'))&&
    await page.$eval('[name=downloadOtaPublicationMetadata]',e=>e.disabled)&&!await page.$('[name=otaPublicationRows] a'));
  await page.setViewport({width:390,height:844});
  await page.$eval(versionField,e=>scrollTo(0,scrollY+e.getBoundingClientRect().top-95));await settle();
  check('the missing version and its clear control fit mobile',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth&&
    ['[name=otaPublicationVersionFilter]','[name=clearOtaPublicationVersionFilter]','[name=otaPublicationVersionFilterEmpty]'].every(selector=>{
      const r=document.querySelector(selector).getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
    })));
  await page.screenshot({path:'/downloads/settings-ota-version-filter-missing-mobile.png'});
  await click('clearOtaPublicationVersionFilter');await page.setViewport({width:1280,height:900});
  await prisma.otaPublication.deleteMany({where:{projectId:project.id}});await page.evaluate(()=>ng.getComponent(document.querySelector('ol-settings')).otaBranch.set('missing-retained-choice'));await start();await answer(await call(P+'/ota',null,token));check('empty retained snapshot preserves missing selection earlier receipt and literal limits',await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));return c.otaPubs().length===0&&c.otaBranch()==='missing-retained-choice'&&c.otaNotice().includes('Published main v4')&&c.name()==='Other draft'&&c.newRuleName()==='Unsent rule';})&&await page.$eval('#settingsOtaListRefreshScope',e=>e.textContent.includes('not a complete release history')&&e.textContent.includes('no longer retained')));

  await call(P+'/ota/publish',{branch:'campaign-qa'},token);
  const receiptPredecessor=await call(P+'/ota/publish',{branch:'main'},token);
  await start();await answer(await call(P+'/ota',null,token));
  await page.select('[name=otaPublicationFilter]','campaign-qa');
  await page.evaluate(()=>ng.getComponent(document.querySelector('ol-settings')).otaBranch.set('main'));await settle();
  const beforeReceiptReads=[writes,bundleReads];await click('publishSettingsOta');
  await page.waitForFunction(()=>!ng.getComponent(document.querySelector('ol-settings')).busy());await settle();
  const newPublication=(await call(P+'/ota',null,token)).find(pub=>pub.branch==='main');
  const receiptLinks=()=>page.$$eval('[name=otaPublishReceiptLinks] a',links=>links.map(a=>a.getAttribute('href')));
  check('publish receipt links identify the exact main publication even when locally filtered out',newPublication?.locales.join(',')==='en,he'&&
    JSON.stringify(await receiptLinks())===JSON.stringify(expectedLinks([newPublication])[0])&&
    (await renderedPublications()).every(row=>row.every(link=>link.includes('branch=campaign-qa'))) &&
    writes===beforeReceiptReads[0]+1&&bundleReads===beforeReceiptReads[1]);
  const captureReceipt=async(size,width,height)=>{
    await page.setViewport({width,height});await page.$eval('[name=otaPublishReceipt]',e=>e.scrollIntoView({block:'center'}));await settle();
    check(`exact OTA publish receipt links fit ${size}`,await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&
      await page.$eval('[name=otaPublishReceipt]',e=>e.getBoundingClientRect().right<=innerWidth));
    await page.screenshot({path:`/downloads/settings-ota-publish-receipt-${size}.png`});
  };
  const receiptComparisons=()=>page.$$eval('[name=compareOtaPublishReceipt]',links=>links.map(a=>({href:a.getAttribute('href'),target:a.target,text:a.textContent.trim()})));
  const receiptComparisonExpected=newPublication.locales.map(locale=>({href:`${P}/ota/${receiptPredecessor.version}/${locale}?branch=main&publicationId=${receiptPredecessor.id}&compareTo=${newPublication.id}&compareMode=flat`,target:'_blank',text:`Compare published ${locale}: v${receiptPredecessor.version} to v${newPublication.version}`}));
  check('real publish receipt offers both exact comparisons even with its branch filtered out',
    JSON.stringify(await receiptComparisons())===JSON.stringify(receiptComparisonExpected)&&
    await page.$eval('[name=otaPublicationFilter]',e=>e.value==='campaign-qa')&&bundleReads===beforeReceiptReads[1]);
  await captureReceipt('desktop',1280,900);
  await page.screenshot({path:'/downloads/settings-ota-receipt-compare-desktop.png'});
  await prisma.otaPublication.deleteMany({where:{projectId:project.id}});await start();await answer(await call(P+'/ota',null,token));
  check('receipt retains exact links after pruning and does not imply availability or delivery',
    JSON.stringify(await receiptLinks())===JSON.stringify(expectedLinks([newPublication])[0])&&
    await page.$eval('[name=otaPublishReceipt]',e=>e.textContent.includes('may no longer be retained')&&e.textContent.includes('does not verify'))&&
    bundleReads===beforeReceiptReads[1]);
  check('pruning removes comparison links but keeps the exact inspect receipt and offers refresh',
    JSON.stringify(await receiptLinks())===JSON.stringify(expectedLinks([newPublication])[0])&&(await receiptComparisons()).length===0&&
    await page.$eval('[name=otaPublishReceiptComparisonUnavailable]',e=>e.textContent.includes('exact publication is not in the loaded list')));
  await captureReceipt('mobile',390,844);
  await page.setViewport({width:390,height:844});await page.$eval('[name=otaPublishReceipt]',e=>e.scrollIntoView({block:'center'}));await settle();await page.screenshot({path:'/downloads/settings-ota-receipt-compare-pruned-mobile.png'});await page.setViewport({width:1280,height:900});
  await start();await page.evaluate(()=>window.departedSettings=ng.getComponent(document.querySelector('ol-settings')));const departureRead=held;held=null;await page.click('a.back');await page.waitForSelector('ol-editor');await departureRead.respond({status:200,contentType:'application/json',body:'[]'}).catch(()=>{});await settle();check('actual route departure suppresses pending metadata feedback',await page.evaluate(()=>window.departedSettings.otaListRefreshNotice()===''&&!window.departedSettings.otaListRefreshing())&&!await page.$('[name=settingsOtaListRefreshNotice]'));
  check('no bundles fetched or effects providers tokens tasks webhooks deliveries rules remain',bundleReads===0&&await prisma.mtProvider.count()===0&&await prisma.apiToken.count()===0&&await prisma.task.count()===0&&await prisma.webhook.count()===0&&await prisma.webhookDelivery.count()===0&&await prisma.automationRule.count()===0&&await prisma.otaPublication.count()===0);check('no metadata runtime errors',!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d)));completed=true;process.exitCode=failures?1:0;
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
  await prisma?.$disconnect();await pg.stop().catch(()=>{});rmSync(dataDir,{recursive:true,force:true});rmSync(downloadDir,{recursive:true,force:true});
}
// Some child shutdown callbacks can reset exitCode. Exit with the verified result.
process.exit(!completed||failures?1:0);
