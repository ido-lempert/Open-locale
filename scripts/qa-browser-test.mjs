// Real local browser -> QA screen -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.REPORT_QA_BROWSER_TEST_PG_PORT ?? 55535), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, completed = false, api, web, browser, prisma;
process.exitCode = 1;
// Preserve startup/assertion failure when incomplete cleanup leaves no live handles.
process.on('exit',()=>{if(!completed||failures)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-qa-browser-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('qa_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/qa_browser`;
  prisma=new PrismaClient({datasources:{db:{url}}});
  execFileSync('node_modules/.bin/prisma',['migrate','deploy'],{env:{...process.env,DATABASE_URL:url},stdio:'pipe'});
  api=spawn(process.execPath,['dist/apps/api/main.js'],{env:{...process.env,DATABASE_URL:url,JWT_SECRET:'sync-browser-secret',NODE_ENV:'test',PORT:String(API_PORT)},stdio:'pipe'});
  await waitFor(`${API}/projects`);
  const call=async(path,body,token,method)=>{const r=await fetch(`${API}${path}`,{method:method??(body?'POST':'GET'),headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});if(!r.ok)throw new Error(`${path}: ${r.status}`);return r.json();};
  const owner=await call('/auth/signup',{email:'sync-owner@example.com',password:'pass1234',displayName:'Owner'});
  const token=owner.accessToken;
  const project=await call('/projects',{name:'Sync browser',slug:'sync-browser',locales:['en','he']},token);
  const P=`/projects/${project.id}`;
  await call(`${P}/import/en`,{entries:{title:'Local title',conflict:'Local edit',remote:'Old text',empty:''}},token);
  const plural=await call(`${P}/keys`,{name:'plural.categories',isPlural:true},token);
  await call(`${P}/keys/${plural.id}/translations`,{locale:'en',value:'items',pluralForms:{one:'{count} item',other:'{count} items'}},token,'PUT');
  await call(`${P}/keys/${plural.id}/translations`,{locale:'he',value:'items',pluralForms:{one:'item',other:'items'}},token,'PUT');
  const actualQa=await call(`${P}/qa`,null,token);
  check('actual plural QA emits separate same-type category findings',actualQa.issues.filter(i=>i.keyId===plural.id&&i.type==='placeholder_mismatch').length===2);
  web=spawn('node_modules/.bin/nx',['serve','web','--port',String(WEB_PORT)],{stdio:'pipe',detached:true});await waitFor(WEB);
  browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH??'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
  const diagnostics=[];const page=await browser.newPage();page.on('console',m=>diagnostics.push(m.text()));page.on('pageerror',e=>diagnostics.push(e.message));await page.setViewport({width:1280,height:900});
  await page.goto(`${WEB}/login`,{waitUntil:'networkidle0'});await page.evaluate(t=>localStorage.setItem('ol_token',t),token);

  await page.setViewport({width:480,height:900});
  let qaReads=0;const countQa=req=>{if(new URL(req.url()).pathname===`/api/projects/${project.id}/qa`)qaReads++;};page.on('request',countQa);await page.setRequestInterception(true);const failMetadata=async req=>{const path=new URL(req.url()).pathname;if(path===`/api/projects/${project.id}`)return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-project-detail'})});return req.continue();};page.on('request',failMetadata);
  await page.goto(`${WEB}/projects/${project.id}/qa`,{waitUntil:'networkidle0'});await page.waitForSelector('[name=qaCount]');
  await page.waitForSelector('[name=retryQaLocales]');const beforeLocaleRetry=await page.$eval('.qa-table',e=>e.textContent);
  check('failed locale discovery keeps actual findings without raw metadata error',!!await page.$('[name=qaLocalesError]')&&!(await page.content()).includes('private-project-detail')&&await page.$eval('[name=qaLocale]',e=>e.options.length===1&&e.getAttribute('aria-busy')==='false'));
  await page.screenshot({path:'/downloads/qa-locale-options-failure-full.png',fullPage:true});page.off('request',failMetadata);await page.setRequestInterception(false);
  let metadataHeld=false,releaseMetadata;const metadataGate=new Promise(r=>releaseMetadata=r);await page.setRequestInterception(true);const holdMetadata=async req=>{if(new URL(req.url()).pathname===`/api/projects/${project.id}`){metadataHeld=true;await metadataGate;}return req.continue();};page.on('request',holdMetadata);
  await page.click('[name=retryQaLocales]');for(let n=0;n<50&&!metadataHeld;n++)await new Promise(r=>setTimeout(r,20));if(!metadataHeld)throw new Error('metadata retry not held');await page.waitForSelector('[name=qaLocalesLoading]');await page.waitForFunction(()=>document.querySelector('[name=qaLocale]')?.getAttribute('aria-busy')==='true'&&!document.querySelector('[name=retryQaLocales]'));
  check('held locale retry announces independent loading without hiding or rerunning checks',qaReads===1&&!!await page.$('[name=qaLocalesLoading]')&&await page.$eval('[name=qaLocale]',e=>e.getAttribute('aria-busy')==='true')&&await page.$eval('main',e=>e.getAttribute('aria-busy')==='false')&&await page.$eval('.qa-table',(e,t)=>e.textContent===t,beforeLocaleRetry)&&!(await page.$('[name=qaLocalesError]'))&&!(await page.$('[name=retryQaLocales]')));
  await page.screenshot({path:'/downloads/qa-held-locale-options-full.png',fullPage:true});const metadataResponse=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/projects/${project.id}`);releaseMetadata();await metadataResponse;page.off('request',holdMetadata);await page.setRequestInterception(false);
  await page.waitForFunction(()=>document.querySelector('[name=qaLocale]')?.options.length===2&&document.querySelector('[name=qaLocale]')?.getAttribute('aria-busy')==='false');
  check('locale discovery retry restores options without rerunning or replacing checks',qaReads===1&&!(await page.$('[name=qaLocalesLoading]'))&&await page.$eval('.qa-table',(e,t)=>e.textContent===t,beforeLocaleRetry)&&!(await page.$('[name=qaLocalesError]'))&&!(await page.$('[name=retryQaLocales]'))&&await page.$eval('[name=qaLocale]',e=>e.value===''));
  page.off('request',countQa);
  check('actual QA fixtures render findings',await page.$eval('[name=qaCount]',e=>!e.textContent.startsWith('0 ')));
  const pluralRows=await page.$$eval('.qa-table tbody tr',rows=>rows.filter(r=>r.textContent.includes('plural.categories')).map(r=>r.textContent));
  check('both plural category findings render distinctly without duplicate tracking diagnostics',pluralRows.length===2&&pluralRows.some(t=>t.includes('category "one"'))&&pluralRows.some(t=>t.includes('category "other"'))&&!diagnostics.some(t=>/NG0955|duplicat.*track/i.test(t)));
  check('finding table fits narrow document and keeps separated columns',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth)&&await page.$eval('.qa-table',e=>getComputedStyle(e).borderCollapse==='collapse')&&await page.$eval('.qa-table td',e=>parseFloat(getComputedStyle(e).paddingLeft)>=8));
  await page.screenshot({path:'/downloads/qa-plural-findings-full.png',fullPage:true});await page.$eval('.table-scroll',e=>e.scrollLeft=e.scrollWidth);await page.screenshot({path:'/downloads/qa-plural-details-full.png',fullPage:true});
  await page.select('[name=qaLocale]','he');await page.waitForSelector('[name=qaCount]');
  await call(`${P}/keys/${plural.id}/translations`,{locale:'he',value:'items',pluralForms:{one:'{count} item',other:'{count} items'}},token,'PUT');
  let refreshHeld=false,refreshReads=0,releaseRefresh,metadataReads=0;const refreshGate=new Promise(r=>releaseRefresh=r);await page.setRequestInterception(true);
  const refreshHandler=async req=>{const path=new URL(req.url()).pathname;if(path===`/api/projects/${project.id}`)metadataReads++;if(path===`/api/projects/${project.id}/qa`){refreshReads++;refreshHeld=true;await refreshGate;}return req.continue();};page.on('request',refreshHandler);
  await page.click('[name=refreshQa]');for(let n=0;n<50&&!refreshHeld;n++)await new Promise(r=>setTimeout(r,20));if(!refreshHeld)throw new Error('QA refresh not held');await page.waitForSelector('[name=qaLoading]');
  check('explicit QA refresh clears old findings and disables repeat while pending',await page.$eval('[name=refreshQa]',e=>e.disabled)&&!(await page.$('.qa-table'))&&!(await page.$('[name=qaCount]'))&&await page.$eval('[name=qaLocale]',e=>e.value==='he'));
  await page.click('[name=refreshQa]');await new Promise(r=>setTimeout(r,150));check('held explicit QA refresh pointer repeat causes no second request or metadata read',refreshReads===1&&metadataReads===0&&await page.$eval('[name=refreshQa]',e=>e.disabled)&&!(await page.$('[name=qaCount]')));await page.screenshot({path:'/downloads/qa-refresh-repeat-pending-full.png',fullPage:true});
  const refreshedResponse=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/projects/${project.id}/qa`);releaseRefresh();const refreshed=await (await refreshedResponse).json();await page.waitForSelector('[name=qaCount]');page.off('request',refreshHandler);await page.setRequestInterception(false);
  check('real refresh reflects changed translations with selected locale and no metadata reload',refreshed.issues.length===3&&!(await page.$eval('.qa-table',e=>e.textContent.includes('plural.categories')))&&await page.$eval('[name=qaCount]',e=>e.textContent==='3 issues')&&await page.$eval('[name=qaLocale]',e=>e.value==='he')&&metadataReads===0&&await page.$eval('[name=refreshQa]',e=>!e.disabled));
  await page.screenshot({path:'/downloads/qa-refreshed-findings-full.png',fullPage:true});
  await page.select('[name=qaLocale]','');await page.waitForSelector('[name=qaCount]');
  let held=false,release;const gate=new Promise(r=>release=r);await page.setRequestInterception(true);
  const hold=async req=>{if(new URL(req.url()).pathname===`/api/projects/${project.id}/qa`&&new URL(req.url()).searchParams.get('locale')==='he'){held=true;await gate;}return req.continue();};page.on('request',hold);
  await page.select('[name=qaLocale]','he');for(let n=0;n<50&&!held;n++)await new Promise(r=>setTimeout(r,20));if(!held)throw new Error('QA locale not held');
  check('held locale clears old findings and announces loading instead of zero success',!!await page.$('[name=qaLoading]')&&!(await page.$('.qa-table'))&&!(await page.$('[name=qaCount]'))&&await page.$eval('main',e=>e.getAttribute('aria-busy')==='true'));
  const next=await call('/projects',{name:'QA next',slug:'qa-next',locales:['en','fr']},token);
  await page.evaluate(id=>{history.pushState({},'',`/projects/${id}/qa`);window.dispatchEvent(new PopStateEvent('popstate'));},next.id);await page.waitForSelector('[name=qaCount]');
  const late=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/projects/${project.id}/qa`&&new URL(r.url()).searchParams.get('locale')==='he');release();await late;await new Promise(r=>setTimeout(r,100));page.off('request',hold);await page.setRequestInterception(false);
  check('late old project findings cannot cross reused QA route',await page.$eval('[name=qaCount]',e=>e.textContent==='0 issues')&&await page.$eval('[name=qaLocale]',e=>e.value===''&&Array.from(e.options).some(o=>o.value==='fr')&&!Array.from(e.options).some(o=>o.value==='he'))&&await page.$eval('.back',(e,id)=>e.getAttribute('href')===`/projects/${id}`,next.id));
  await page.setRequestInterception(true);const fail=async req=>new URL(req.url()).pathname===`/api/projects/${next.id}/qa`?req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-qa-detail'})}):req.continue();page.on('request',fail);
  await page.select('[name=qaLocale]','fr');await page.waitForSelector('[name=retryQa]');
  check('failed QA hides findings and success count with fixed nonprivate guidance',!(await page.$('.qa-table'))&&!(await page.$('[name=qaCount]'))&&!(await page.content()).includes('private-qa-detail')&&await page.$eval('[role=alert]',e=>e.textContent.includes('No findings are shown'))&&await page.$eval('main',e=>e.getAttribute('aria-busy')==='false'));
  await page.screenshot({path:'/downloads/qa-failure-retry-full.png',fullPage:true});page.off('request',fail);await page.setRequestInterception(false);
  const retry=page.waitForResponse(r=>new URL(r.url()).pathname===`/api/projects/${next.id}/qa`&&new URL(r.url()).searchParams.get('locale')==='fr'&&r.status()===200);await page.click('[name=retryQa]');await retry;await page.waitForSelector('[name=qaCount]');
  check('real QA retry recovers selected locale without stale error',await page.$eval('[name=qaLocale]',e=>e.value==='fr')&&await page.$eval('[name=qaCount]',e=>e.textContent==='0 issues')&&!(await page.$('[role=alert]'))&&!(await page.$('[name=retryQa]')));
  check('QA recovery fits narrow viewport',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.screenshot({path:'/downloads/qa-recovered-full.png',fullPage:true});
  let staleMetadataHeld=false,releaseStaleMetadata;const staleMetadataGate=new Promise(r=>releaseStaleMetadata=r);await page.setRequestInterception(true);const staleMetadata=async req=>{if(req.method()==='GET'&&new URL(req.url()).pathname===`/api/projects/${project.id}`&&!staleMetadataHeld){staleMetadataHeld=true;await staleMetadataGate;return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-first-qa-visit-metadata'})});}return req.continue();};page.on('request',staleMetadata);const route=async id=>page.evaluate(id=>{history.pushState({},'',`/projects/${id}/qa`);window.dispatchEvent(new PopStateEvent('popstate'));},id);
  await route(project.id);await page.waitForSelector('[name=qaLocalesLoading]');for(let n=0;n<50&&!staleMetadataHeld;n++)await new Promise(r=>setTimeout(r,20));if(!staleMetadataHeld)throw new Error('first QA metadata visit not held');await route(next.id);await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('[name=qaLocale]')?.getAttribute('aria-busy')==='false');await route(project.id);await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('[name=qaLocale]')?.getAttribute('aria-busy')==='false'&&[...document.querySelector('[name=qaLocale]').options].some(o=>o.value==='he'));await page.select('[name=qaLocale]','he');await page.waitForSelector('[name=qaCount]');const currentQaTable=await page.$eval('.qa-table',e=>e.textContent),currentQaCount=await page.$eval('[name=qaCount]',e=>e.textContent);const staleMetadataResponse=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname===`/api/projects/${project.id}`);releaseStaleMetadata();const staleMetadataBody=await(await staleMetadataResponse).json();await new Promise(r=>setTimeout(r,200));
  check('late failed first-visit QA metadata cannot replace successful repeated-project locale options or findings',staleMetadataBody.message==='private-first-qa-visit-metadata'&&await page.$eval('[name=qaLocale]',e=>e.value==='he'&&[...e.options].some(o=>o.value==='he')&&e.getAttribute('aria-busy')==='false')&&await page.$eval('.qa-table',(e,text)=>e.textContent===text,currentQaTable)&&await page.$eval('[name=qaCount]',(e,text)=>e.textContent===text,currentQaCount)&&!(await page.$('[name=qaLocalesError]'))&&!(await page.$('[name=retryQaLocales]'))&&!(await page.$('[name=qaLocalesLoading]')));
  check('repeated QA metadata failure remains private and runtime clean at narrow viewport',!(await page.content()).includes('private-first-qa-visit-metadata')&&!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));page.off('request',staleMetadata);await page.setRequestInterception(false);await page.screenshot({path:'/downloads/qa-locales-repeat-visit-full.png',fullPage:true});
  let oldLocaleHeld=false,releaseOldLocale;const oldLocaleGate=new Promise(r=>releaseOldLocale=r);await page.setRequestInterception(true);const failOldLocale=async req=>{const u=new URL(req.url());if(req.method()==='GET'&&u.pathname===`/api/projects/${project.id}/qa`&&u.searchParams.get('locale')==='he'&&!oldLocaleHeld){oldLocaleHeld=true;await oldLocaleGate;return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'private-old-qa-locale'})});}return req.continue();};page.on('request',failOldLocale);await page.click('[name=refreshQa]');await page.waitForSelector('[name=qaLoading]');for(let n=0;n<50&&!oldLocaleHeld;n++)await new Promise(r=>setTimeout(r,20));if(!oldLocaleHeld)throw new Error('old selected QA refresh not held');await page.select('[name=qaLocale]','');await page.waitForSelector('[name=qaCount]');const latestLocaleTable=await page.$eval('.qa-table',e=>e.textContent),latestLocaleCount=await page.$eval('[name=qaCount]',e=>e.textContent);const oldLocaleResponse=page.waitForResponse(r=>r.request().method()==='GET'&&new URL(r.url()).pathname===`/api/projects/${project.id}/qa`&&new URL(r.url()).searchParams.get('locale')==='he');releaseOldLocale();const oldLocaleBody=await(await oldLocaleResponse).json();await new Promise(r=>setTimeout(r,200));
  check('late failed selected-locale QA refresh cannot replace newer all-locale success',oldLocaleBody.message==='private-old-qa-locale'&&await page.$eval('[name=qaLocale]',e=>e.value==='')&&await page.$eval('.qa-table',(e,text)=>e.textContent===text,latestLocaleTable)&&await page.$eval('[name=qaCount]',(e,text)=>e.textContent===text,latestLocaleCount)&&!(await page.$('[name=retryQa]'))&&!(await page.$('[name=qaLoading]'))&&await page.$eval('[name=refreshQa]',e=>!e.disabled));
  check('superseded failed QA locale request stays private without runtime error or document overflow',!(await page.content()).includes('private-old-qa-locale')&&!(await page.$('[role=alert]'))&&!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d))&&await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));page.off('request',failOldLocale);await page.setRequestInterception(false);await page.screenshot({path:'/downloads/qa-late-locale-failure-full.png',fullPage:true});
  await route(next.id);await page.waitForSelector('[name=qaEmpty]');check('all-locales empty QA retains unfiltered no-findings guidance',await page.$eval('[name=qaEmpty]',e=>e.textContent==='No QA issues found on branch main')&&await page.$eval('[name=qaLocale]',e=>e.value===''));await page.select('[name=qaLocale]','fr');await page.waitForSelector('[name=qaEmpty]');check('selected-locale empty QA names checked locale without implying all locales',await page.$eval('[name=qaEmpty]',e=>e.textContent==='No QA issues found for fr on branch main')&&await page.$eval('[name=qaLocale]',e=>e.value==='fr')&&await page.$eval('[name=qaCount]',e=>e.textContent==='0 issues')&&!(await page.$('[role=alert]')));await page.screenshot({path:'/downloads/qa-selected-locale-empty-full.png',fullPage:true});
  const htmlPath=`/projects/${next.id}`;
  await call(`${htmlPath}/import/en`,{entries:{'inline.formatting':'<b><em>Read the details</em></b>'}},token);
  await call(`${htmlPath}/import/fr`,{entries:{'inline.formatting':'<b><em>Lire les détails</b></em>'}},token);
  await page.click('[name=refreshQa]');
  await page.waitForFunction(()=>document.querySelector('.qa-table')?.textContent.includes('inline.formatting'));
  const inlineFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.some(row=>
    row.textContent.includes('inline.formatting')&&row.textContent.includes('HTML mismatch')&&row.textContent.includes('Close the innermost tag first')));
  check('QA displays crossed inline tags as an actionable HTML mismatch',inlineFinding);
  if (inlineFinding) {
    await page.setViewport({width:1280,height:900});
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-inline-nesting-finding.png'});
  }
  await call(`${htmlPath}/import/fr`,{entries:{'inline.formatting':'<b><em>Lire les détails</em></b>'}},token);
  await page.click('[name=refreshQa]');
  await page.waitForSelector('[name=qaEmpty]');
  check('fixing the closing-tag order clears the QA finding on refresh',await page.$eval('[name=qaCount]',e=>e.textContent==='0 issues'));
  await call(`${htmlPath}/import/en`,{entries:{'number.metadata.only':'<span title="reference 900">Hours: 12</span>',
    'number.changed':'<span title="reference 902">Hours: 24</span>'}},token);
  await call(`${htmlPath}/import/fr`,{entries:{'number.metadata.only':'<span title="reference 901">Heures : 12</span>',
    'number.changed':'<span title="reference 903">Heures : 25</span>'}},token);
  await page.click('[name=refreshQa]');
  await page.waitForFunction(()=>document.querySelector('.qa-table')?.textContent.includes('number.changed'));
  const visibleNumberFinding = await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 &&
    rows[0].textContent.includes('number.changed') && rows[0].textContent.includes('Number mismatch') &&
    rows[0].textContent.includes('en has [24], fr has [25]') && !rows[0].textContent.includes('902'));
  check('Number mismatch shows changed text without a finding for changed markup metadata',visibleNumberFinding);
  if (visibleNumberFinding) {
    await page.setViewport({width:1280,height:900});
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-visible-number-finding.png'});
  }
  const digitProject = await call('/projects',{name:'QA Arabic numerals',slug:'qa-arabic-numerals',locales:['en','ar']},token);
  const digitPath=`/projects/${digitProject.id}`;
  await call(`${digitPath}/import/en`,{entries:{'digit.same':'Ratio 12.5','digit.changed':'Ratio 24.75'}},token);
  await call(`${digitPath}/import/ar`,{entries:{'digit.same':'النسبة ١٢٫٥','digit.changed':'النسبة ٢٤٫٥'}},token);
  await route(digitProject.id);
  await page.waitForFunction(()=>document.querySelector('.qa-table')?.textContent.includes('digit.changed'));
  const arabicNumberFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 &&
    rows[0].textContent.includes('digit.changed') && rows[0].textContent.includes('Number mismatch') &&
    rows[0].textContent.includes('en has [24.75], ar has [24.5]'));
  check('QA displays only the real decimal change when Arabic digit shapes differ',arabicNumberFinding);
  if (arabicNumberFinding) {
    await page.setViewport({width:1280,height:900});
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-arabic-number-finding.png'});
  }
  await call(`${digitPath}/import/en`,{entries:{'sign.flipped':'Temperature: -4','sign.same':'Temperature: -5'}},token);
  await call(`${digitPath}/import/ar`,{entries:{'digit.changed':'النسبة ٢٤٫٧٥','sign.flipped':'الحرارة ٤','sign.same':'الحرارة −٥'}},token);
  await page.click('[name=refreshQa]');
  await page.waitForFunction(()=>document.querySelector('.qa-table')?.textContent.includes('sign.flipped'));
  const signFinding = await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 &&
    rows[0].textContent.includes('sign.flipped') && rows[0].textContent.includes('Number mismatch') &&
    rows[0].textContent.includes('en has [-4], ar has [4]'));
  check('QA displays a flipped negative sign without flagging an equivalent typographic minus',signFinding);
  if (signFinding) {
    await page.setViewport({width:1280,height:900});
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-negative-number-finding.png'});
  }
  await call(`${digitPath}/import/en`,{entries:{'printf.swapped':'Name %s, count %d','printf.numbered':'Name %1$s, count %2$d'}},token);
  await call(`${digitPath}/import/ar`,{entries:{'sign.flipped':'الحرارة −٤','printf.swapped':'Count %d, name %s',
    'printf.numbered':'Count %2$d, name %1$s'}},token);
  await page.click('[name=refreshQa]');
  await page.waitForFunction(()=>document.querySelector('.qa-table')?.textContent.includes('printf.swapped'));
  const orderFinding = await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 &&
    rows[0].textContent.includes('printf.swapped') && rows[0].textContent.includes('Placeholder mismatch') &&
    rows[0].textContent.includes('Keep their original order'));
  check('QA shows unsafe unnumbered placeholder reordering and does not flag the numbered form',orderFinding);
  if (orderFinding) {
    await page.setViewport({width:1280,height:900});
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-printf-argument-order.png'});
  }
  await call(`${digitPath}/import/en`,{entries:{'reference.changed':'Value -4','reference.same':'Ratio 12.5'}},token);
  await call(`${digitPath}/import/ar`,{entries:{'printf.swapped':'Name %s, count %d',
    'reference.changed':'Value &minus;&#x0665;','reference.same':'Ratio &#49;&#x32;&period;5'}},token);
  await page.click('[name=refreshQa]');
  await page.waitForFunction(()=>document.querySelector('.qa-table')?.textContent.includes('reference.changed'));
  const referenceFinding = await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 &&
    rows[0].textContent.includes('reference.changed') && rows[0].textContent.includes('Number mismatch') &&
    rows[0].textContent.includes('en has [-4], ar has [-5]'));
  check('QA shows the changed encoded value and does not flag an equivalent reference spelling',referenceFinding);
  if (referenceFinding) {
    await page.setViewport({width:1280,height:900});
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-html-reference-number.png'});
  }
  const wideProject = await call('/projects',{name:'QA fullwidth numbers',slug:'qa-fullwidth-numbers',locales:['en','ja']},token);
  const widePath=`/projects/${wideProject.id}`;
  await call(`${widePath}/import/en`,{entries:{'width.changed':'Value: -12.5','width.same':'Ratio: 24.75'}},token);
  await call(`${widePath}/import/ja`,{entries:{'width.changed':'値：－１２．６','width.same':'比率：２４．７５'}},token);
  const wideReport=await call(`${widePath}/qa`,undefined,token);
  await route(wideProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]') && document.querySelector('.qa-table')?.textContent.includes('width.changed'));
  const wideFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 &&
    rows[0].textContent.includes('width.changed') && rows[0].textContent.includes('Number mismatch') &&
    rows[0].textContent.includes('en has [-12.5], ja has [-12.6]'));
  check('QA reports the actual fullwidth numeric change without flagging a width-only difference',wideFinding &&
    wideReport.issues.length===1 && wideReport.issues[0].locale==='ja' && wideReport.issues[0].detail==='en has [-12.5], ja has [-12.6]');
  const wideSaved=await call(`${widePath}/export/ja?flat=true`,undefined,token);
  check('QA leaves the original fullwidth translation data unchanged',wideSaved['width.changed']==='値：－１２．６' && wideSaved['width.same']==='比率：２４．７５');
  if(wideFinding){
    await page.setViewport({width:1280,height:900});
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-fullwidth-number-finding.png'});
  }
  const bengaliProject = await call('/projects',{name:'QA Bengali decimal digits',slug:'qa-bengali-decimal-digits',locales:['en','bn']},token);
  const bengaliPath=`/projects/${bengaliProject.id}`;
  await call(`${bengaliPath}/import/en`,{entries:{'decimal.changed':'Ratio: -24.75','decimal.same':'Ratio: 12.5'}},token);
  await call(`${bengaliPath}/import/bn`,{entries:{'decimal.changed':'অনুপাত: −২৪.৫','decimal.same':'অনুপাত: ১২.৫'}},token);
  await route(bengaliProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]') && document.querySelector('.qa-table')?.textContent.includes('decimal.changed'));
  const bengaliFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 &&
    rows[0].textContent.includes('decimal.changed') && rows[0].textContent.includes('Number mismatch') &&
    rows[0].textContent.includes('en has [-24.75], bn has [-24.5]'));
  check('QA flags a changed Bengali decimal but not the same amount in a different script',bengaliFinding);
  if(bengaliFinding){
    await page.setViewport({width:1280,height:900});
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-bengali-decimal-finding.png'});
  }
  await call(`${digitPath}/import/en`,{entries:{'group.changed':'Amount: -2450.75','group.same':'Amount: 12345.50'}},token);
  await call(`${digitPath}/import/ar`,{entries:{'reference.changed':'Value -4','group.changed':'المبلغ: −٢٬٤٥٠٫٥٠','group.same':'المبلغ: ١٢٬٣٤٥٫٥٠'}},token);
  await route(digitProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]') && document.querySelector('.qa-table')?.textContent.includes('group.changed'));
  const groupedFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 &&
    rows[0].textContent.includes('group.changed') && rows[0].textContent.includes('Number mismatch') &&
    rows[0].textContent.includes('en has [-2450.75], ar has [-2450.50]'));
  check('QA compares Arabic grouped values as amounts and flags only the changed decimal',groupedFinding);
  if(groupedFinding){
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-arabic-grouped-finding.png'});
  }
  await call(`${digitPath}/import/en`,{entries:{'bidi.changed':'Temperature: -3','bidi.same':'Temperature: -4'}},token);
  await call(`${digitPath}/import/ar`,{entries:{'group.changed':'المبلغ: −٢٬٤٥٠٫٧٥',
    'bidi.changed':'الحرارة: −\u200f٢','bidi.same':'الحرارة: \u061c−\u200e٤'}},token);
  await page.click('[name=refreshQa]');
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]') && document.querySelector('.qa-table')?.textContent.includes('bidi.changed'));
  const bidiFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 && rows[0].textContent.includes('bidi.changed') &&
    rows[0].textContent.includes('Number mismatch') && rows[0].textContent.includes('en has [-3], ar has [-2]'));
  check('QA preserves minus signs around Arabic direction marks and reports only the changed amount',bidiFinding);
  if(bidiFinding){
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-arabic-direction-mark-finding.png'});
  }
  await call(`${digitPath}/import/en`,{entries:{'percent.dropped':'Discount: 24%','percent.same':'Discount: 12.5%'}},token);
  await call(`${digitPath}/import/ar`,{entries:{'bidi.changed':'الحرارة: −\u200f٣',
    'percent.dropped':'الخصم: ٢٤','percent.same':'الخصم: ١٢٫٥\u00a0٪'}},token);
  const percentResponse=page.waitForResponse(r=>new URL(r.url()).pathname===`/api${digitPath}/qa` && r.ok());
  await page.click('[name=refreshQa]');
  await percentResponse;
  await page.waitForFunction(()=>!document.querySelector('[name=qaLoading]')&&!!document.querySelector('[name=qaCount]'));
  const percentFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 && rows[0].textContent.includes('percent.dropped') &&
    rows[0].textContent.includes('Number mismatch') && rows[0].textContent.includes('en has [24%], ar has [24]'));
  check('QA reports a missing percent but accepts the spaced Arabic percent sign',percentFinding);
  if(percentFinding){
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-percent-sign-finding.png'});
  }
  const turkishProject=await call('/projects',{name:'QA Turkish percentages',slug:'qa-turkish-percentages',locales:['en','tr']},token);
  const turkishPath=`/projects/${turkishProject.id}`;
  await call(`${turkishPath}/import/en`,{entries:{'tr.percent.changed':'Discount: 24%','tr.percent.same':'Adjustment: -12.5%'}},token);
  await call(`${turkishPath}/import/tr`,{entries:{'tr.percent.changed':'İndirim: %25','tr.percent.same':'Düzeltme: -%12,5'}},token);
  await route(turkishProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]') && document.querySelector('.qa-table')?.textContent.includes('tr.percent.changed'));
  const turkishFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1 && rows[0].textContent.includes('tr.percent.changed') &&
    rows[0].textContent.includes('Number mismatch') && rows[0].textContent.includes('en has [24%], tr has [25%]'));
  check('QA compares Turkish prefix percentages and flags only the changed value',turkishFinding);
  if(turkishFinding){
    await page.$eval('.qa-table tbody tr',row=>row.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-turkish-percent-finding.png'});
  }
  const frenchProject=await call('/projects',{name:'QA French numbers',slug:'qa-french-numbers',locales:['en','fr']},token);
  const frenchPath=`/projects/${frenchProject.id}`;
  await call(`${frenchPath}/import/en`,{entries:{'fr.number.changed':'Adjustment: -1234.5%','fr.number.same':'Adjustment: -1234.5%',
    'fr.number.list':'Items: 10, 25'}},token);
  await call(`${frenchPath}/import/fr`,{entries:{'fr.number.changed':'Ajustement : −1\u202f234,6\u00a0%',
    'fr.number.same':'Ajustement : −1\u202f234,5\u00a0%','fr.number.list':'Articles : 10, 25'}},token);
  await route(frenchProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('.qa-table tbody'));
  const frenchFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1&&rows[0].textContent.includes('fr.number.changed')&&
    rows[0].textContent.includes('Number mismatch')&&rows[0].textContent.includes('en has [-1234.5%], fr has [-1234.6%]'));
  check('QA accepts localized French grouping and decimal punctuation but flags the changed percent',frenchFinding);
  if(frenchFinding)await page.screenshot({path:'/downloads/qa-french-number-finding.png'});
  const scientificProject=await call('/projects',{name:'QA scientific numbers',slug:'qa-scientific-numbers',locales:['en','fr']},token);
  const scientificPath=`/projects/${scientificProject.id}`;
  await call(`${scientificPath}/import/en`,{entries:{'exponent.changed':'Limit: 1e-3','exponent.same':'Limit: 1.2E+5'}},token);
  await call(`${scientificPath}/import/fr`,{entries:{'exponent.changed':'Limite : 1e3','exponent.same':'Limite : 1,2e5'}},token);
  await route(scientificProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('.qa-table tbody'));
  const scientificFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1&&rows[0].textContent.includes('exponent.changed')&&
    rows[0].textContent.includes('Number mismatch')&&rows[0].textContent.includes('en has [1e-3], fr has [1e3]'));
  check('QA flags the dropped sign in a scientific exponent and accepts equivalent localized notation',scientificFinding);
  if(scientificFinding)await page.screenshot({path:'/downloads/qa-scientific-exponent-finding.png'});
  const categoryFindings=actualQa.issues.filter(i=>i.keyId===plural.id&&i.type==='placeholder_mismatch');
  check('QA API identifies each plural category as structured data',categoryFindings.map(i=>i.pluralCategory).sort().join(',')==='one,other');
  await call(`${P}/keys/${plural.id}/translations`,{locale:'he',value:'items',pluralForms:{one:'item',other:'items'}},token,'PUT');
  await route(project.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('.qa-table')?.textContent.includes('plural.categories'));
  const pluralLinks=await page.$$('.qa-table .qa-key');
  let oneLink;
  for(const link of pluralLinks){
    if(await link.evaluate((a,id)=>{const q=new URL(a.href).searchParams;return q.get('qaKeyId')===id&&q.get('qaLocale')==='he'&&q.get('qaCategory')==='one';},plural.id))oneLink=link;
  }
  check('the one finding links to the specific plural form',!!oneLink);
  if(oneLink){
    await oneLink.click();await page.waitForSelector('[name=jumpToQaLinkedKey]');await page.waitForNetworkIdle({idleTime:100});
    const requests=[];const observeJump=req=>{if(new URL(req.url()).pathname.startsWith(`/api${P}/`))requests.push(req.method());};
    page.on('request',observeJump);
    await page.click('[name=jumpToQaLinkedKey]');
    const focus=await page.evaluate(()=>({category:document.activeElement?.getAttribute('data-linked-qa-category'),locale:document.activeElement?.closest('td')?.dataset.locale,tag:document.activeElement?.tagName}));
    check('jump focuses only the Hebrew one form without starting to edit or fetching',focus.category==='one'&&focus.locale==='he'&&focus.tag==='LABEL'&&requests.length===0);
    page.off('request',observeJump);await page.screenshot({path:'/downloads/qa-exact-plural-form-jump.png'});
    const invalid=new URL(page.url());invalid.searchParams.set('qaCategory','bogus');
    await page.goto(invalid.href,{waitUntil:'networkidle0'});
    check('unavailable plural category does not offer a different form',!!await page.$('[name=linkedQaCategoryUnavailable]')&&!await page.$('[name=jumpToQaLinkedKey]'));
  }
  const japanesePlural=await call(`${widePath}/keys`,{name:'plural.japanese',isPlural:true},token);
  await call(`${widePath}/keys/${japanesePlural.id}/translations`,{locale:'en',value:'{count} items',pluralForms:{one:'{count} item',other:'{count} items'}},token,'PUT');
  await call(`${widePath}/keys/${japanesePlural.id}/translations`,{locale:'ja',value:'項目',pluralForms:{other:'項目'}},token,'PUT');
  await call(`${widePath}/import/ja`,{entries:{'width.changed':'値：－１２．５'}},token);
  await route(wideProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('.qa-table')?.textContent.includes('plural.japanese'));
  const japaneseCategoryFinding=await page.$$eval('.qa-table tbody tr',rows=>rows.length===1&&rows[0].textContent.includes('plural.japanese')&&
    rows[0].textContent.includes('category "other"')&&rows[0].textContent.includes('Placeholder mismatch'));
  check('Japanese QA reports its real other issue without an impossible one form',japaneseCategoryFinding);
  if(japaneseCategoryFinding) await page.screenshot({path:'/downloads/qa-japanese-plural-category.png'});
  const sparseProject=await call('/projects',{name:'QA partial plural translation',slug:'qa-partial-plural',locales:['en','he']},token);
  const sparsePath=`/projects/${sparseProject.id}`;
  const sparsePlural=await call(`${sparsePath}/keys`,{name:'plural.partial',isPlural:true},token);
  await call(`${sparsePath}/keys/${sparsePlural.id}/translations`,{locale:'en',value:'{count} items',pluralForms:{one:'{count} item',other:'{count} items'}},token,'PUT');
  await call(`${sparsePath}/keys/${sparsePlural.id}/translations`,{locale:'he',value:'',pluralForms:{one:'item',other:''}},token,'PUT');
  await route(sparseProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('.qa-table')?.textContent.includes('plural.partial'));
  const sparseFindings=await page.$$eval('.qa-table tbody tr',rows=>rows.length===2&&rows.every(row=>row.textContent.includes('plural.partial'))&&
    rows.some(row=>row.textContent.includes('Placeholder mismatch')&&row.textContent.includes('category "one"'))&&
    rows.some(row=>row.textContent.includes('Untranslated')&&row.textContent.includes('category "other"')));
  check('QA reports both the missing other form and the mismatch in a saved one form',sparseFindings);
  if(sparseFindings)await page.screenshot({path:'/downloads/qa-partial-plural-findings.png'});
  const categoryFilter=await page.$('[name=qaPluralFilter]');
  check('QA offers a plural form filter for loaded category findings',!!categoryFilter);
  if(categoryFilter){
    let requests=0;const countFilter=req=>{if(new URL(req.url()).pathname.startsWith(`/api${sparsePath}/`))requests++;};
    await page.waitForNetworkIdle({idleTime:100});page.on('request',countFilter);
    await page.select('[name=qaPluralFilter]','other');
    await page.waitForFunction(()=>document.querySelector('[name=qaTypeCount]')?.textContent.startsWith('1 of 2'));
    check('category filter isolates the real other finding without a server read',requests===0&&await page.$eval('.qa-table tbody',e=>e.textContent.includes('category "other"')&&!e.textContent.includes('category "one"')));
    await page.screenshot({path:'/downloads/qa-filter-plural-other.png'});
    await page.select('[name=qaType]','placeholder_mismatch');
    await page.waitForFunction(()=>document.querySelector('[name=qaEmpty]')?.textContent.includes('plural form'));
    await page.click('[name=clearAllQaFilters]');
    await page.waitForFunction(()=>document.querySelector('[name=qaTypeCount]')?.textContent.startsWith('2 of 2'));
    check('plural form and issue type intersect, and clearing them keeps the loaded report',requests===0&&
      await page.$eval('[name=qaPluralFilter]',e=>e.value==='')&&await page.$eval('[name=qaType]',e=>e.value===''));
    page.off('request',countFilter);
  }
  const sourceProject=await call('/projects',{name:'QA partial plural source',slug:'qa-partial-source',locales:['en','he','ja']},token);
  const sourcePath=`/projects/${sourceProject.id}`;
  const sourceKey=await call(`${sourcePath}/keys`,{name:'plural.source_only',isPlural:true},token);
  await call(`${sourcePath}/keys/${sourceKey.id}/translations`,{locale:'en',value:'',pluralForms:{one:'One item',other:''}},token,'PUT');
  await route(sourceProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('.qa-table tbody'));
  const sourceFinding=await page.$$eval('.qa-table tbody tr',(rows,id)=>{
    if(rows.length!==1)return false;
    const [key,locale,issue,detail]=rows[0].cells;
    const href=key?.querySelector('a')?.href;
    const params=href?new URL(href).searchParams:null;
    return key?.textContent.trim()==='plural.source_only'&&locale?.textContent.trim()==='he'&&
      issue?.textContent.trim()==='Untranslated'&&detail?.textContent.includes('category "one"')&&
      params?.get('qaKeyId')===id&&params.get('qaCategory')==='one';
  },sourceKey.id);
  check('QA finds the missing applicable form when only the source one form is saved',sourceFinding);
  if(sourceFinding)await page.screenshot({path:'/downloads/qa-partial-plural-source.png'});
  const limitProject=await call('/projects',{name:'QA plural length limit',slug:'qa-plural-length-limit',locales:['en','ar']},token);
  const limitPath=`/projects/${limitProject.id}`;
  const limitKey=await call(`${limitPath}/keys`,{name:'plural.length_limit',isPlural:true,maxLength:8},token);
  await call(`${limitPath}/keys/${limitKey.id}/translations`,{locale:'en',value:'items',pluralForms:{one:'item',other:'items'}},token,'PUT');
  await call(`${limitPath}/keys/${limitKey.id}/translations`,{locale:'ar',value:'عناصر كثيرة',pluralForms:{one:'عنصر',two:'عنصران طويلان',other:'عناصر كثيرة'}},token,'PUT');
  await route(limitProject.id);
  await page.waitForFunction(()=>document.querySelector('[name=qaCount]')&&document.querySelector('.qa-table tbody'));
  const limits=await page.$$eval('.qa-table tbody tr',rows=>rows.map(row=>({
    label:row.cells[2]?.textContent.trim(),
    form:row.cells[0]?.querySelector('a')?.href?.split('?')[1],
    detail:row.cells[3]?.textContent,
  })).map(({form,...row})=>({...row,form:new URLSearchParams(form).get('qaCategory')})));
  const correctLimits=limits.length===2&&limits.every(row=>row.label==='Too long'&&row.detail.includes('maxLength 8'))&&
    limits.some(row=>row.form==='two')&&limits.some(row=>row.form==='other');
  check('QA length limit covers a saved Arabic two form without a matching source category and reports other once',correctLimits);
  if(correctLimits)await page.screenshot({path:'/downloads/qa-target-only-plural-length.png'});
  console.log(failures?'QA BROWSER CHECKS FAILED':'ALL QA BROWSER CHECKS PASSED');completed=true;process.exitCode=failures?1:0;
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
