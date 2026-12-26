// Real local browser -> bundle import continuation -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.EDITOR_FILE_SCOPE_TEST_PG_PORT ?? 55624), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, completed = false, api, web, browser, prisma;
process.exitCode = 1;
process.on('exit',()=>{if(!completed||failures)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-export-scope-browser-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('export_scope_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/export_scope_browser`;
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


  await call(`${P}/import/en`,{entries:{alpha:'Saved server'}},token);await page.goto(`${WEB}${P}`,{waitUntil:'networkidle0'});await page.waitForSelector('[aria-label="alpha in en"]');
  await page.evaluate(()=>{window.__downloads=[];window.__blobs=new Map();const create=URL.createObjectURL;URL.createObjectURL=function(blob){const url=create.call(URL,blob);window.__blobs.set(url,blob);return url;};const original=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download){window.__downloads.push({filename:this.download,url:this.href,blob:window.__blobs.get(this.href)});return;}return original.call(this);};});
  let held,requests=0,fail=false;await page.setRequestInterception(true);page.on('request',req=>{const path=new URL(req.url()).pathname;if(req.method()==='GET'&&path.includes(`/api${P}/export/`)){requests++;if(fail)return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'PRIVATE_EXPORT_ERROR'})});held=req;return;}req.continue();});
  const waitHeld=async()=>{for(let n=0;n<100&&!held;n++)await new Promise(r=>setTimeout(r,20));if(!held)throw new Error('export GET not held');};
  await page.click('[name=exportFile]');await waitHeld();await page.waitForSelector('[name=exportPending]');check('all export controls disabled during one held request',await page.$eval('[name=exportFile]',e=>e.disabled)&&await page.$eval('[name=exportBundle]',e=>e.disabled)&&await page.$eval('[name=exportTmx]',e=>e.disabled));await page.screenshot({path:'/downloads/editor-export-pending.png',fullPage:false});await page.select('[name=ioLocale]','he');await held.continue();held=null;await page.waitForFunction(()=>!document.querySelector('[name=exportPending]'));check('late EN export after HE selection creates no download or stale feedback',requests===1&&await page.evaluate(()=>window.__downloads.length===0)&&!await page.$('[name=exportNotice]'));
  await page.select('[name=ioLocale]','en');await page.$eval('[aria-label="alpha in en"]',e=>{e.value='Unsaved draft';e.dispatchEvent(new Event('input',{bubbles:true}));});await page.click('[name=exportFile]');await waitHeld();const scope=new URL(held.url());await held.continue();held=null;await page.waitForSelector('[name=exportNotice]');check('explicit current export downloads captured EN filename despite local draft',scope.pathname.endsWith('/export/en')&&scope.searchParams.get('branch')==='main'&&await page.evaluate(()=>window.__downloads.length===1&&window.__downloads[0].filename==='sync-browser.en.json')&&await page.evaluate(async()=>JSON.parse(await window.__downloads[0].blob.text()).alpha==='Saved server')&&await page.$eval('[aria-label="alpha in en"]',e=>e.value==='Unsaved draft')&&await page.$eval('main',e=>e.innerText.includes('saved server values only')));await page.screenshot({path:'/downloads/editor-export-confirmed.png',fullPage:false});
  fail=true;await page.click('[name=exportFile]');await page.waitForSelector('[name=exportError]');check('export failure is fixed and does not start a download',await page.evaluate(()=>window.__downloads.length===1)&&!(await page.$eval('main',e=>e.innerText)).includes('PRIVATE_'));fail=false;await page.click('[name=exportFile]');await waitHeld();await page.waitForSelector('[name=exportPending]');await page.select('[name=ioFormat]','po');await held.continue();held=null;await page.waitForFunction(()=>!document.querySelector('[name=exportPending]'));await page.waitForFunction(()=>!document.querySelector('[name=exportError]')&&!document.querySelector('[name=exportNotice]'));check('format change discards pending old-format download',await page.evaluate(()=>window.__downloads.length===1)&&!await page.$('[name=exportError]')&&!await page.$('[name=exportNotice]'));
  page.removeAllListeners('request');
  await page.setRequestInterception(false);
  await call(`${P}/import/en`,{entries:{'forbidden.text':'Saved\u0001 text'}},token);
  const savedBeforeXml=JSON.stringify(await call(`${P}/export/en?flat=true`,null,token));
  await page.select('[name=ioFormat]','resx');
  for(const control of ['exportFile','exportBundle']) {
    const rejected=page.waitForResponse(r=>r.url().includes(control==='exportFile'?'/export/en/resx':'/export-bundle/resx'));
    await page.click(`[name=${control}]`);
    const response=await rejected;
    await page.waitForSelector('[name=exportError]');
    check(`real ${control} XML block suggests JSON without downloading or changing saved data`,response.status()===422&&
      await page.$eval('[name=exportError]',e=>e.textContent.includes('XML 1.0')&&e.textContent.includes('JSON')&&!e.textContent.includes('forbidden.text'))&&
      await page.evaluate(()=>window.__downloads.length===1)&&JSON.stringify(await call(`${P}/export/en?flat=true`,null,token))===savedBeforeXml);
  }
  for (const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]) {
    await page.setViewport({width,height});
    await page.$eval('[name=exportError]',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:`/downloads/editor-xml-export-block-${size}.png`});
    check(`XML export recovery hint fits ${size}`,await page.$eval('[name=exportError]',e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;}));
  }
  await page.select('[name=ioFormat]','json');
  await page.click('[name=exportFile]');
  await page.waitForSelector('[name=exportNotice]');
  check('changing to JSON clears the block and downloads the saved value unchanged',!await page.$('[name=exportError]')&&
    await page.evaluate(async()=>window.__downloads.length===2&&JSON.parse(await window.__downloads.at(-1).blob.text()).forbidden?.text==='Saved\u0001 text'));
  await call(`${P}/import/en`,{entries:{'ascii.browser':'café 🌍'}},token);
  await page.select('[name=ioFormat]','properties');
  await page.waitForSelector('[name=propertiesEncoding]',{timeout:3000});
  check('new Java properties exports default to UTF-8',await page.$eval('[name=propertiesEncoding]',el=>el.value==='utf8'));
  await page.select('[name=propertiesEncoding]','ascii');
  await page.setViewport({width:1280,height:900});
  await page.$eval('[name=propertiesEncoding]',el=>el.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-properties-ascii-desktop.png'});
  await page.setViewport({width:390,height:844});
  await page.$eval('[name=propertiesEncoding]',el=>el.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-properties-ascii-mobile.png'});
  check('Properties encoding and label fit the mobile viewport',await page.$eval('[name=propertiesEncoding]',el=>{
    const rect=el.closest('label').getBoundingClientRect();return rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight;
  }));
  await page.setViewport({width:1280,height:900});
  const asciiFileResponse = page.waitForResponse(r=>r.url().includes('/export/en/properties?'));
  await page.click('[name=exportFile]');
  const asciiFile = await asciiFileResponse;
  await page.waitForSelector('[name=exportNotice]');
  check('browser ASCII file contains Java escapes and only ASCII bytes',
    new URL(asciiFile.url()).searchParams.get('encoding')==='ascii'&&asciiFile.headers()['x-openlocale-properties-encoding']==='ascii'&&
    await page.evaluate(async()=>{const data=await window.__downloads.at(-1).blob.text();
      return /^[\x00-\x7f]+$/.test(data)&&data.includes('ascii.browser=caf\\u00e9 \\ud83c\\udf0d');}));
  const beforeZip = await page.evaluate(()=>window.__downloads.length);
  const asciiZipResponse = page.waitForResponse(r=>r.url().includes('/export-bundle/properties?'));
  await page.click('[name=exportBundle]');
  const asciiZip = await asciiZipResponse;
  await page.waitForFunction(n=>window.__downloads.length===n+1,{timeout:5000},beforeZip);
  const actualZip=await page.evaluate(async()=>Array.from(new Uint8Array(await window.__downloads.at(-1).blob.arrayBuffer())));
  // CDP can decode binary response bytes when asked for its body; compare the
  // download with a direct HTTP response from the built API instead.
  const zipQuery=new URL(asciiZip.url()).search;
  const expectedZip=await fetch(`${API}${P}/export-bundle/properties${zipQuery}`,{headers:{Authorization:`Bearer ${token}`}});
  check('browser ASCII ZIP matches exact server bytes and confirms the representation',
    new URL(asciiZip.url()).searchParams.get('encoding')==='ascii'&&asciiZip.headers()['x-openlocale-properties-encoding']==='ascii'&&
    expectedZip.status===200&&Buffer.from(await expectedZip.arrayBuffer()).equals(Buffer.from(actualZip)));
  const nDownloads=await page.evaluate(()=>window.__downloads.length);
  await page.setRequestInterception(true);
  page.on('request',req=>req.url().includes('/export-bundle/properties?')
    ? req.respond({status:200,contentType:'application/zip',body:Buffer.from(actualZip)}) : req.continue());
  await page.click('[name=exportBundle]');
  await page.waitForSelector('[name=exportError]');
  check('unconfirmed ASCII representation does not start a download',await page.evaluate(()=>window.__downloads.length)===nDownloads&&
    await page.$eval('[name=exportError]',el=>el.textContent.includes('UTF-8')));
  page.removeAllListeners('request');
  await page.setRequestInterception(false);
  await page.select('[name=ioFormat]','json');
  check('encoding control does not apply to other formats',!await page.$('[name=propertiesEncoding]'));
  await call(`${P}/import/en`,{entries:{'csv.browser':'+Sample label'}},token);
  await page.select('[name=ioFormat]','csv');
  await page.waitForSelector('[name=csvExportMode]',{timeout:3000});
  check('editor CSV defaults to spreadsheet-safe and does not show the raw warning',
    await page.$eval('[name=csvExportMode]',el=>el.value==='safe')&&!await page.$('[name=csvRawWarning]'));
  const safeCount=await page.evaluate(()=>window.__downloads.length);
  await page.click('[name=exportFile]');
  await page.waitForFunction(n=>window.__downloads.length===n+1,{timeout:5000},safeCount);
  check('ordinary browser CSV still adds the spreadsheet-safe prefix',await page.evaluate(async()=>
    (await window.__downloads.at(-1).blob.text()).includes("csv.browser,'+Sample label")));
  await page.select('[name=csvExportMode]','raw');
  for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]) {
    await page.setViewport({width,height});
    await page.$eval('[name=csvExportMode]',el=>el.scrollIntoView({block:'center'}));
    await page.screenshot({path:`/downloads/editor-raw-csv-${size}.png`});
    check(`raw CSV warning is above the fold at ${size}`,await page.$eval('[name=csvRawWarning]',el=>{
      const rect=el.getBoundingClientRect();
      return rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight&&el.textContent.includes('Do not open');
    }));
  }
  await page.setViewport({width:1280,height:900});
  const rawCount=await page.evaluate(()=>window.__downloads.length);
  const rawFileResponse=page.waitForResponse(r=>r.url().includes('/export/en/csv?')&&new URL(r.url()).searchParams.get('mode')==='raw');
  await page.click('[name=exportFile]');
  const rawFile=await rawFileResponse;
  await page.waitForFunction(n=>window.__downloads.length===n+1,{timeout:5000},rawCount);
  check('raw browser CSV preserves the exact value with a distinguishable filename and confirmed mode',
    rawFile.headers()['x-openlocale-csv-mode']==='raw'&&await page.evaluate(async()=>{
      const last=window.__downloads.at(-1);return last.filename==='sync-browser.en.raw.csv'&&(await last.blob.text()).includes('csv.browser,+Sample label');
    }));
  const rawZipCount=await page.evaluate(()=>window.__downloads.length);
  const rawZipResponse=page.waitForResponse(r=>r.url().includes('/export-bundle/csv?')&&new URL(r.url()).searchParams.get('mode')==='raw');
  await page.click('[name=exportBundle]');
  const rawZip=await rawZipResponse;
  await page.waitForFunction(n=>window.__downloads.length===n+1,{timeout:5000},rawZipCount);
  const storedRawZip=await page.evaluate(async()=>{const last=window.__downloads.at(-1);return {name:last.filename,bytes:Array.from(new Uint8Array(await last.blob.arrayBuffer()))};});
  const servedRawZip=await fetch(`${API}${P}/export-bundle/csv${new URL(rawZip.url()).search}`,{headers:{Authorization:`Bearer ${token}`}});
  check('browser raw ZIP matches the real API and uses a raw filename',rawZip.headers()['x-openlocale-csv-mode']==='raw'&&
    storedRawZip.name==='sync-browser-csv-raw.zip'&&servedRawZip.status===200&&Buffer.from(await servedRawZip.arrayBuffer()).equals(Buffer.from(storedRawZip.bytes)));
  const beforeUnconfirmed=await page.evaluate(()=>window.__downloads.length);
  await page.setRequestInterception(true);
  page.on('request',req=>req.url().includes('/export-bundle/csv?')
    ? req.respond({status:200,contentType:'application/zip',body:Buffer.from(storedRawZip.bytes)}) : req.continue());
  await page.click('[name=exportBundle]');
  await page.waitForSelector('[name=exportError]');
  check('raw CSV without server confirmation offers a safe fallback and starts no download',
    await page.evaluate(()=>window.__downloads.length)===beforeUnconfirmed&&await page.$eval('[name=exportError]',el=>el.textContent.includes('spreadsheet-safe')));
  page.removeAllListeners('request');
  await page.setRequestInterception(false);
  await page.select('[name=ioFormat]','json');
  await page.select('[name=ioFormat]','csv');
  check('returning to CSV after a format change resets the safety default',await page.$eval('[name=csvExportMode]',el=>el.value==='safe'));
  await call(`${P}/import/en`,{entries:{'forbidden.text':'Safe now','xliff.handoff':' \tBase text\n for translation  '}},token);
  await call(`${P}/import/he`,{entries:{'xliff.saved':'  Existing\r\n translation\t '}},token);
  await page.select('[name=ioFormat]','xliff');
  check('the XLIFF handoff is not offered for the base locale',!await page.$('[name=exportXliffHandoff]'));
  await page.select('[name=ioLocale]','he');
  const button='[name=exportXliffHandoff]';
  await page.waitForSelector(button,{timeout:5000});
  const xlfCount=await page.evaluate(()=>window.__downloads.length);
  const regularXlf=page.waitForResponse(r=>r.url().includes('/export/he/xliff?'));
  await page.click('[name=exportFile]');
  const regularResponse=await regularXlf;
  await page.waitForFunction(n=>window.__downloads.length===n+1,{timeout:5000},xlfCount);
  check('regular browser XLIFF still omits source-only entries and keeps its filename',
    !new URL(regularResponse.url()).searchParams.has('includeUntranslated') &&
    !regularResponse.headers()['x-openlocale-xliff-include-untranslated'] && await page.evaluate(async()=>{
      const last=window.__downloads.at(-1);return last.filename==='sync-browser.he.xlf'&&
        await last.blob.text().then(text=>!text.includes('id="xliff.handoff"') && /<file [^>]*xml:space="preserve"[^>]*>/.test(text));
    }));
  const captureXliffWhitespace=async(size,width,height,notice)=>{
    await page.setViewport({width,height});
    const guidance='[name=xliffWhitespaceGuidance]';
    await page.$eval(guidance,el=>el.scrollIntoView({block:'center'}));
    const fits=await page.$eval(guidance,(el,receiptText)=>{
      const receipt=document.querySelector('[name=exportNotice]');
      return el.textContent.includes('spaces, tabs, and line breaks') && receipt?.textContent.includes(receiptText) &&
        [el,receipt].every(node=>{const r=node.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;});
    },notice);
    check(`XLIFF whitespace guidance and download receipt fit ${size}`,fits);
    if(fits) await page.screenshot({path:`/downloads/editor-xliff-whitespace-${size}.png`});
  };
  await captureXliffWhitespace('desktop',1280,900,'exported for he on branch main');
  const ready=page.waitForResponse(r=>r.url().includes('/export/he/xliff?')&&new URL(r.url()).searchParams.get('includeUntranslated')==='true');
  await page.click(button);
  const handoff=await ready;
  await page.waitForFunction(n=>window.__downloads.length===n+2,{timeout:5000},xlfCount);
  check('browser handoff downloads the confirmed source-only XLIFF for the selected locale and branch',
    new URL(handoff.url()).searchParams.get('branch')==='main' && handoff.headers()['x-openlocale-xliff-include-untranslated']==='true' &&
    await page.evaluate(async()=>{
      const last=window.__downloads.at(-1),text=await last.blob.text();
      const doc=new DOMParser().parseFromString(text,'application/xml'),file=doc.querySelector('file');
      const unit=file?.querySelector('[id="xliff.handoff"]');
      return last.filename==='sync-browser.he.for-translation.xlf'&&file?.getAttributeNS('http://www.w3.org/XML/1998/namespace','space')==='preserve'&&
        unit?.querySelector('source')?.textContent===' \tBase text\n for translation  '&&!unit.querySelector('target')&&
        file?.querySelector('[id="xliff.saved"] target')?.textContent==='  Existing\r\n translation\t ';
    }));
  await captureXliffWhitespace('mobile',390,844,'exported for translation into he on branch main');
  for (const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]) {
    await page.setViewport({width,height});
    await page.$eval(button,el=>el.scrollIntoView({block:'center'}));
    check(`XLIFF handoff action and guidance fit ${size}`,await page.$eval(button,el=>{
      const hint=document.getElementById(el.getAttribute('aria-describedby'));
      return [el,hint].every(node=>{const r=node.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;});
    }));
  }
  await page.setRequestInterception(true);
  page.on('request',req=>req.url().includes('/export/he/xliff?')
    ? req.respond({status:200,contentType:'application/x-xliff+xml',body:'<xliff></xliff>'}) : req.continue());
  await page.click(button);
  await page.waitForFunction(n=>!document.querySelector('[name=exportPending]') &&
    (document.querySelector('[name=exportError]') || window.__downloads.length>n+2),{timeout:5000},xlfCount);
  check('an older API response without handoff confirmation cannot become a download',
    await page.evaluate(()=>document.querySelector('[name=exportError]')?.textContent.includes('did not confirm') &&
      window.__downloads.at(-1).filename==='sync-browser.he.for-translation.xlf')&&
    await page.evaluate(n=>window.__downloads.length===n+2,xlfCount));
  page.removeAllListeners('request');await page.setRequestInterception(false);
  await page.select('[name=xliffExportVersion]','2.0');
  const prior20 = await page.evaluate(()=>window.__downloads.length);
  await page.setRequestInterception(true);
  page.on('request',req=>req.url().includes('/export/he/xliff?') && new URL(req.url()).searchParams.get('version')==='2.0'
    ? req.respond({status:200,contentType:'application/x-xliff+xml',headers:{'X-OpenLocale-XLIFF-Include-Untranslated':'true'},body:'<xliff version="1.2"></xliff>'})
    : req.continue());
  for (const control of ['[name=exportFile]',button]) {
    await page.click(control);
    await page.waitForFunction(n=>!document.querySelector('[name=exportPending]') &&
      (document.querySelector('[name=exportError]') || window.__downloads.length>n),{timeout:5000},prior20);
    check(`XLIFF 2.0 ${control===button?'handoff':'file'} will not download a 1.2 response without a version receipt`,
      await page.evaluate(n=>window.__downloads.length===n && !document.querySelector('[name=exportNotice]') &&
        document.querySelector('[name=exportError]')?.textContent.includes('choose XLIFF 1.2'),prior20));
  }
  await page.setViewport({width:390,height:844});
  await page.$eval('[name=exportError]',e=>{e.scrollIntoView({block:'center'});window.scrollBy(0,-100);});
  check('the missing-version recovery hint fits the mobile viewport',await page.$eval('[name=exportError]',e=>{
    const r=e.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
  }));
  await page.screenshot({path:'/downloads/editor-xliff20-unconfirmed-mobile.png'});
  page.removeAllListeners('request');await page.setRequestInterception(false);
  await page.select('[name=xliffExportVersion]','1.2');
  check('changing the XLIFF version clears the prior version error',!await page.$('[name=exportError]'));
  await page.select('[name=xliffExportVersion]','2.0');
  await page.setViewport({width:1280,height:900});
  const ready20=page.waitForResponse(r=>r.url().includes('/export/he/xliff?')&&new URL(r.url()).searchParams.get('version')==='2.0');
  await page.click(button);
  const response20=await ready20;
  await page.waitForFunction(n=>window.__downloads.length===n+1,{timeout:5000},prior20);
  check('real XLIFF 2.0 handoff confirms both selections and downloads its source-only unit',
    response20.headers()['x-openlocale-xliff-version']==='2.0' && response20.headers()['x-openlocale-xliff-include-untranslated']==='true' &&
    await page.evaluate(async()=>{
      const text=await window.__downloads.at(-1).blob.text();
      const doc=new DOMParser().parseFromString(text,'application/xml');
      const unit=doc.querySelector('unit[id="xliff.handoff"]');
      return doc.documentElement.getAttribute('version')==='2.0' &&
        unit?.querySelector('source')?.textContent===' \tBase text\n for translation  ' && !unit.querySelector('target');
    }));
  await page.$eval('[name=exportNotice]',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-xliff20-confirmed-desktop.png'});
  await call(`${P}/import/en`,{entries:{'key with spaces':'Saved source'}},token);
  await call(`${P}/import/he`,{entries:{'key with spaces':'Saved text'}},token);
  const beforeNameError = await page.evaluate(()=>window.__downloads.length);
  for (const [control,size,width,height] of [['[name=exportFile]','desktop',1280,900],[button,'mobile',390,844]]) {
    await page.setViewport({width,height});
    await page.$eval(control,el=>el.scrollIntoView({block:'center'}));
    const blocked=page.waitForResponse(r=>r.url().includes('/export/he/xliff?')&&new URL(r.url()).searchParams.get('version')==='2.0');
    await page.click(control);
    const response=await blocked;
    await page.waitForFunction(()=>!document.querySelector('[name=exportPending]')&&document.querySelector('[name=exportError]'));
    await page.$eval('[name=exportError]',(e,mobile)=>{e.scrollIntoView({block:'center'});window.scrollBy(0,mobile?-235:-95);},size==='mobile');
    const fit=await page.$eval('[name=exportError]',e=>{
      const r=e.getBoundingClientRect();
      return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight&&
        e.textContent.includes('Select XLIFF 1.2 and run the same export')&&!e.textContent.includes('key with spaces');
    });
    check(`real XLIFF 2.0 key-name block explains safe recovery on ${size} without downloading`, response.status()===422&&fit&&
      await page.evaluate(n=>window.__downloads.length===n,beforeNameError));
    if(size==='mobile'&&fit)await page.screenshot({path:'/downloads/editor-xliff20-key-name-mobile.png'});
  }
  await page.setViewport({width:1280,height:900});
  await page.select('[name=xliffExportVersion]','1.2');
  check('choosing 1.2 clears the key-name warning without automatically retrying', !await page.$('[name=exportError]')&&
    await page.evaluate(n=>window.__downloads.length===n,beforeNameError));
  await page.$eval(button,el=>el.scrollIntoView({block:'center'}));
  await page.click(button);
  await page.waitForFunction(n=>window.__downloads.length===n+1,{timeout:5000},beforeNameError);
  check('an explicit retry as XLIFF 1.2 handoff preserves the saved key name',await page.evaluate(async()=>{
    const text=await window.__downloads.at(-1).blob.text();
    return text.includes('version="1.2"')&&text.includes('id="key with spaces"')&&
      document.querySelector('[name=exportNotice]')?.textContent.includes('XLIFF 1.2 exported for translation');
  }));
  await page.$eval('[name=exportNotice]',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-xliff12-key-name-retry-desktop.png'});
  await prisma.key.deleteMany({where:{projectId:project.id,name:'key with spaces'}});
  await call(`${P}/import/en`,{entries:{'@fixture-note':'Fixture text'}},token);
  const selectedBeforeArb = 'en';
  await page.select('[name=ioLocale]',selectedBeforeArb);
  await page.select('[name=ioFormat]','arb');
  const arbDownloadCount = await page.evaluate(()=>window.__downloads.length);
  for (const [control,size,width,height] of [['exportFile','desktop',1280,900],['exportBundle','mobile',390,844]]) {
    await page.setViewport({width,height});
    await page.$eval(`[name=${control}]`,el=>el.scrollIntoView({block:'center'}));
    const reply=page.waitForResponse(r=>r.url().includes(control==='exportFile'?'/export/en/arb':'/export-bundle/arb'));
    await page.click(`[name=${control}]`);
    const response=await reply;
    await page.waitForSelector('[name=exportError]');
    const correctHint=await page.$eval('[name=exportError]',el=> {
      el.scrollIntoView({block:'center'});
      const bounds=el.getBoundingClientRect();
      return el.textContent.includes('starting with @') && el.textContent.includes('JSON') &&
        el.textContent.includes('No file was downloaded') && !el.textContent.includes('@fixture-note') &&
        bounds.left>=0 && bounds.right<=innerWidth && bounds.top>=0 && bounds.bottom<=innerHeight;
    });
    check(`ARB ${control} explains the metadata naming conflict without a download (${size})`,
      response.status()===422 && correctHint && await page.evaluate(count=>window.__downloads.length===count,arbDownloadCount));
    await page.screenshot({path:`/downloads/editor-arb-export-block-${size}.png`});
  }
  await page.select('[name=ioFormat]','json');
  await page.click('[name=exportFile]');
  await page.waitForSelector('[name=exportNotice]');
  check('the JSON alternative exports the saved ARB-incompatible key unchanged', !await page.$('[name=exportError]') &&
    await page.evaluate(async count=>window.__downloads.length===count+1 &&
      JSON.parse(await window.__downloads.at(-1).blob.text())['@fixture-note']==='Fixture text',arbDownloadCount));
  await prisma.key.deleteMany({where:{projectId:project.id,name:'@fixture-note'}});
  const supportedAndroid=await fetch(`${API}${P}/export/en/android`,{headers:{Authorization:`Bearer ${token}`}});
  check('the Android fixture exports before the incompatible name is saved',supportedAndroid.ok && (await supportedAndroid.text()).includes('<string name="alpha">Saved server</string>'));
  const literalFormat='Customer %s has %d items';
  await call(`${P}/import/en`,{entries:{android_format_test:literalFormat}},token);
  await page.select('[name=ioFormat]','android');const positionalDownloads=await page.evaluate(()=>window.__downloads.length);
  for(const [control,size,width,height] of [['exportFile','desktop',1280,900],['exportBundle','mobile',390,844]]) {
    await page.setViewport({width,height});await page.$eval(`[name=${control}]`,e=>e.scrollIntoView({block:'center'}));
    const reply=page.waitForResponse(r=>r.url().includes(control==='exportFile'?'/export/en/android':'/export-bundle/android'));
    await page.click(`[name=${control}]`);const r=await reply;await page.waitForSelector('[name=exportError]');
    await page.$eval('[name=exportError]',e=>e.scrollIntoView({block:'center'}));
    const hint=await page.$eval('[name=exportError]',e=>{
      const b=e.getBoundingClientRect();return b.left>=0&&b.right<=innerWidth&&b.top>=0&&b.bottom<=innerHeight&&
        e.textContent.includes('Android requires positions')&&e.textContent.includes('%1$s and %2$d')&&
        e.textContent.includes('No file was downloaded')&&!e.textContent.includes('Customer');
    });
    check(`Android ${control} shows a bounded positional error with no download on ${size}`,r.status()===422&&hint&&
      await page.evaluate(n=>window.__downloads.length===n,positionalDownloads));
    if(hint)await page.screenshot({path:`/downloads/editor-android-positional-export-${size}.png`});
  }
  await page.setViewport({width:1280,height:900});await page.select('[name=ioFormat]','json');await page.click('[name=exportFile]');
  await page.waitForSelector('[name=exportNotice]');
  check('JSON recovery keeps the original string and does not rewrite the placeholder order',await page.evaluate(async({n,text})=>
    window.__downloads.length===n+1&&JSON.parse(await window.__downloads.at(-1).blob.text()).android_format_test===text,
    {n:positionalDownloads,text:literalFormat}));
  await prisma.key.deleteMany({where:{projectId:project.id,name:'android_format_test'}});
  const androidKey='9-android_legacy_key';
  await call(`${P}/import/en`,{entries:{[androidKey]:'Exact saved key and value'}},token);
  await page.select('[name=ioFormat]','android');
  const androidCount=await page.evaluate(()=>window.__downloads.length);
  for(const [control,size,width,height] of [['exportFile','desktop',1280,900],['exportBundle','mobile',390,844]]){
    await page.setViewport({width,height});
    const reply=page.waitForResponse(r=>r.url().includes(control==='exportFile'?'/export/en/android':'/export-bundle/android'));
    await page.click(`[name=${control}]`);
    const response=await reply;
    await page.waitForSelector('[name=exportError]');
    const correctHint=await page.$eval('[name=exportError]',el=>{
      el.scrollIntoView({block:'center'});
      const bounds=el.getBoundingClientRect();
      return el.textContent.includes('not valid Android resource names') && el.textContent.includes('Choose JSON') &&
        el.textContent.includes('No file was downloaded') && !el.textContent.includes('android_legacy_key') &&
        bounds.left>=0 && bounds.right<=innerWidth && bounds.top>=0 && bounds.bottom<=innerHeight;
    });
    check(`Android ${control} explains invalid resource names without a download (${size})`,response.status()===422 && correctHint &&
      await page.evaluate(count=>window.__downloads.length===count,androidCount));
    if(correctHint)await page.screenshot({path:`/downloads/editor-android-export-key-name-${size}.png`});
  }
  await page.select('[name=ioFormat]','json');
  await page.click('[name=exportFile]');
  await page.waitForSelector('[name=exportNotice]');
  check('JSON recovery preserves the Android-incompatible key literally',!await page.$('[name=exportError]') &&
    await page.evaluate(async (count,key)=>window.__downloads.length===count+1 &&
      JSON.parse(await window.__downloads.at(-1).blob.text())[key]==='Exact saved key and value',androidCount,androidKey));
  check('no export continuation runtime errors',!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d)));completed=true;process.exitCode=failures?1:0;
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
