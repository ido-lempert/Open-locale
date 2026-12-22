// Real local browser -> QA screen -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.REPORT_QA_BROWSER_TEST_PG_PORT ?? 55679), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, completed = false, api, web, browser, prisma;
process.exitCode = 1;
// Preserve startup/assertion failure when incomplete cleanup leaves no live handles.
process.on('exit',()=>{if(!completed||failures)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-task-receipt-browser-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('task_receipt_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/task_receipt_browser`;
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
  await call(`${P}/tasks`,{title:'Actual task recovery'},token);
  web=spawn('node_modules/.bin/nx',['serve','web','--port',String(WEB_PORT)],{stdio:'pipe',detached:true});await waitFor(WEB);
  browser=await puppeteer.launch({executablePath:process.env.PUPPETEER_EXECUTABLE_PATH??'/usr/bin/google-chrome',args:['--no-sandbox','--disable-dev-shm-usage']});
  const diagnostics=[];const page=await browser.newPage();page.on('console',m=>diagnostics.push(m.text()));page.on('pageerror',e=>diagnostics.push(e.message));await page.setViewport({width:1280,height:900});
  await page.goto(`${WEB}/login`,{waitUntil:'networkidle0'});await page.evaluate(t=>localStorage.setItem('ol_token',t),token);

  const releaseBranch=await call(`${P}/branches`,{name:'release'},token);const releaseKey=await call(`${P}/keys`,{name:'release.only',branch:'release'},token);await call(`${P}/keys/${releaseKey.id}/translations`,{locale:'en',value:'Release base'},token,'PUT');let qaReads=0,branchReads=0,failBranches=true,hideOptions=false,held=[];await page.setRequestInterception(true);page.on('request',req=>{const u=new URL(req.url());if(req.method()==='GET'&&u.pathname===`/api${P}/branches`){branchReads++;if(hideOptions)return req.respond({status:200,contentType:'application/json',body:'[]'});if(failBranches)return req.respond({status:503,contentType:'application/json',body:JSON.stringify({message:'PRIVATE'})});}if(hideOptions&&u.pathname===`/api${P}`)return req.respond({status:200,contentType:'application/json',body:JSON.stringify({baseLocale:'en',locales:[{code:'en'}]})});if(u.pathname===`/api${P}/qa`){qaReads++;if(u.searchParams.get('branch')==='release'){held.push(req);return;}}req.continue();});await page.goto(`${WEB}${P}/qa`,{waitUntil:'networkidle0'});await page.waitForSelector('[name=qaCount]');await page.waitForSelector('[name=retryQaBranches]');check('branch discovery failure keeps real main QA findings with independent fixed guidance',qaReads===1&&branchReads===1&&await page.$eval('.qa-table',e=>e.textContent.includes('title')&&!e.textContent.includes('release.only'))&&!(await page.content()).includes('PRIVATE'));failBranches=false;await page.click('[name=retryQaBranches]');await page.waitForFunction(()=>document.querySelector('[name=qaBranch]').options.length===2);check('branch discovery retry restores choices without rerunning findings',qaReads===1&&branchReads===2&&!await page.$('[name=qaBranchesError]'));
  await page.select('[name=qaBranch]','release');await page.waitForSelector('[name=qaLoading]');for(let n=0;n<100&&!held.length;n++)await new Promise(r=>setTimeout(r,20));check('branch switch clears stale main findings while real release read pending',qaReads===2&&!await page.$('.qa-table')&&await page.$eval('[name=qaBranchScope]',e=>e.textContent.includes('release')));await page.select('[name=qaBranch]','main');await page.waitForSelector('[name=qaCount]');await held.shift().continue();await new Promise(r=>setTimeout(r,100));check('late actual release findings cannot overwrite current main selection',qaReads===3&&await page.$eval('.qa-table',e=>e.textContent.includes('title')&&!e.textContent.includes('release.only'))&&await page.$eval('[name=qaBranch]',e=>e.value==='main'));
  await page.select('[name=qaBranch]','release');await page.waitForSelector('[name=qaLoading]');for(let n=0;n<100&&!held.length;n++)await new Promise(r=>setTimeout(r,20));await held.shift().continue();await page.waitForSelector('[name=qaCount]');check('real release findings are scoped separately from main',qaReads===4&&await page.$eval('.qa-table',e=>e.textContent.includes('release.only')&&!e.textContent.includes('title')));await page.select('[name=qaLocale]','he');await page.waitForSelector('[name=qaLoading]');for(let n=0;n<100&&!held.length;n++)await new Promise(r=>setTimeout(r,20));const scoped=held.shift();check('selected locale request retains selected branch',new URL(scoped.url()).searchParams.get('locale')==='he'&&new URL(scoped.url()).searchParams.get('branch')==='release');await scoped.continue();await page.waitForSelector('[name=qaCount]');await page.screenshot({path:'/downloads/qa-branch-scope.png',fullPage:true});
  const beforeOptions=qaReads;hideOptions=true;await page.evaluate(()=>Promise.all([ng.getComponent(document.querySelector('ol-qa')).loadBranches(),ng.getComponent(document.querySelector('ol-qa')).loadLocales()]));await page.waitForSelector('[name=qaRetainedScope]');
  check('omitted QA branch and locale retain exact native scope without rerun',qaReads===beforeOptions&&await page.$eval('[name=qaBranch]',e=>e.value==='release')&&await page.$eval('[name=qaLocale]',e=>e.value==='he')&&await page.$eval('[name=qaRetainedScope]',e=>e.textContent.includes('release')&&e.textContent.includes('he')&&e.textContent.includes('not verified'))&&await page.$eval('.qa-table',e=>e.textContent.includes('release.only')));
  await page.$eval('[name=qaRetainedScope]',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/qa-retained-scope-desktop.png'});await page.setViewport({width:390,height:844});await page.$eval('[name=qaRetainedScope]',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/qa-retained-scope-mobile.png'});check('QA retained scope controls fit390px',await page.$eval('[name=qaBranch]',e=>e.getBoundingClientRect().right<=innerWidth)&&await page.$eval('[name=qaLocale]',e=>e.getBoundingClientRect().right<=innerWidth));await page.setViewport({width:1280,height:900});hideOptions=false;
  await page.click('[name=refreshQaBranches]');await page.waitForFunction(()=>!document.querySelector('[name=refreshQaBranches]'));await page.click('[name=refreshQaLocales]');await page.waitForFunction(()=>!document.querySelector('[name=qaRetainedScope]'));
  check('independent option recovery keeps branch locale findings without checks',qaReads===beforeOptions&&await page.$eval('[name=qaBranch]',e=>e.value==='release')&&await page.$eval('[name=qaLocale]',e=>e.value==='he')&&await page.$eval('.qa-table',e=>e.textContent.includes('release.only')));
  await call(`${P}/import/en`,{entries:{'main.after.branch':'Main only'}},token);
  const editorReads=[];
  const countEditorReads=req=>{const u=new URL(req.url());if(req.method()==='GET'&&u.pathname===`/api${P}/keys`)editorReads.push(u.searchParams.get('branch'));};
  page.on('request',countEditorReads);
  const openEditor=await page.$('[name=openQaBranchInEditor]');
  check('QA offers to open the exact loaded branch in Editor',!!openEditor &&
    await openEditor.evaluate((a,id)=>new URL(a.href).searchParams.get('branchId')===id,releaseBranch.id));
  if(openEditor){
    await openEditor.click();
    await page.waitForSelector('[aria-label="release.only in en"]');
    check('QA link loads release directly and never reads main keys',editorReads.length===1 && editorReads[0]==='release' &&
      await page.$eval('[name=branch]',e=>e.value==='release') && !await page.$('[aria-label="main.after.branch in en"]'));
    await page.$eval('[aria-label="release.only in en"]',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/qa-branch-editor-landing.png'});
    const qaLink=await page.$('a.qa-link');
    const correctReturn=await qaLink.evaluate((a,id)=>new URL(a.href).searchParams.get('branchId')===id,releaseBranch.id);
    const beforeReturn=qaReads;
    await qaLink.click();
    await page.waitForSelector('ol-qa');
    for(let n=0;n<120&&qaReads===beforeReturn;n++)await new Promise(r=>setTimeout(r,25));
    const heldReturn=held.shift();if(heldReturn)await heldReturn.continue();
    await page.waitForSelector('[name=qaCount]');
    const correctScope=await page.$eval('[name=qaBranch]',e=>e.value==='release')&&await page.$eval('.qa-table',e=>e.textContent.includes('release.only'));
    check('returning from Editor to QA checks release only and never falls back to main',correctReturn&&qaReads===beforeReturn+1&&!!heldReturn&&correctScope);
    if(correctScope) await page.screenshot({path:'/downloads/editor-qa-branch-return.png'});
    const finding=await page.$('.qa-table .qa-key');
    check('QA finding links to its exact key ID and branch ID',!!finding && await finding.evaluate((a,ids)=>{
      const params=new URL(a.href).searchParams;return params.get('branchId')===ids.branch&&params.get('qaKeyId')===ids.key&&params.get('qaLocale')==='he';
    },{branch:releaseBranch.id,key:releaseKey.id}));
    if(finding){
      const beforeFinding=editorReads.length;
      await finding.click();
      await page.waitForSelector('[name=jumpToQaLinkedKey]');
      await page.waitForNetworkIdle({idleTime:100});
      const apis=[];
      const countJump=req=>{if(new URL(req.url()).pathname.startsWith(`/api${P}/`))apis.push(req.method());};
      page.on('request',countJump);
      const buttonLabel=await page.$eval('[name=jumpToQaLinkedKey]',e=>e.textContent);
      await page.click('[name=jumpToQaLinkedKey]');
      const focused=await page.evaluate(()=>({locale:document.activeElement?.getAttribute('data-locale'),key:document.activeElement?.closest('tr')?.getAttribute('data-linked-qa-key')}));
      check('jump focuses the finding locale cell without editing or issuing requests',focused.key===releaseKey.id&&focused.locale==='he'&&
        buttonLabel.includes('he')&&editorReads.length===beforeFinding+1&&editorReads.at(-1)==='release'&&apis.length===0);
      page.off('request',countJump);
      await page.screenshot({path:'/downloads/qa-exact-locale-editor-jump.png'});
    }
  }
  const beforeMissing=editorReads.length;
  await page.goto(`${WEB}${P}?branchId=deleted-branch-fixture`,{waitUntil:'networkidle0'});
  check('missing linked branch refuses to open main or show an editable grid',editorReads.length===beforeMissing &&
    !!await page.$('[name=editorLinkedBranchUnavailable]') && !await page.$('[name=branch]'));
  await page.goto(`${WEB}${P}?branchId=${releaseBranch.id}&qaKeyId=11111111-1111-4111-8111-111111111111`,{waitUntil:'networkidle0'});
  check('an unavailable linked key never selects a different row',!!await page.$('[name=linkedQaKeyUnavailable]')&&
    !await page.$('[name=jumpToQaLinkedKey]')&&await page.$eval('[name=branch]',e=>e.value==='release') && !await page.$('[data-linked-qa-key]'));
  await page.goto(`${WEB}${P}?branchId=${releaseBranch.id}&qaKeyId=${releaseKey.id}&qaLocale=fr`,{waitUntil:'networkidle0'});
  check('an unavailable linked locale does not select or offer another cell',!!await page.$('[name=linkedQaLocaleUnavailable]')&&
    !await page.$('[name=jumpToQaLinkedKey]')&&await page.$eval('[name=branch]',e=>e.value==='release'));
  const beforeMissingQa=qaReads;
  await page.goto(`${WEB}${P}/qa?branchId=deleted-branch-fixture`,{waitUntil:'networkidle0'});
  check('missing linked QA branch does not trigger a fallback check',qaReads===beforeMissingQa&&
    !!await page.$('[name=qaLinkedBranchUnavailable]')&&!await page.$('.qa-table'));
  await page.select('[name=qaBranch]','main');
  await page.waitForSelector('[name=qaCount]');
  check('explicit branch selection after an unavailable link runs only the chosen check',qaReads===beforeMissingQa+1 &&
    !await page.$('[name=qaLinkedBranchUnavailable]') && await page.$eval('[name=qaBranch]',e=>e.value==='main'));
  page.off('request',countEditorReads);
  check('no QA branch runtime errors',!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d)));completed=true;process.exitCode=failures?1:0;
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
