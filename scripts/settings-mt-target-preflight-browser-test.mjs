// Real local browser -> settings Fill empty exact loaded branch preflight -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.SETTINGS_MT_PREFLIGHT_TEST_PG_PORT ?? 56098), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, api, web, browser, prisma;
process.exitCode = 1;
let completed=false;
process.on('exit',()=>{if(!completed)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-mt-target-preflight-browser-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('mt_target_preflight_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/mt_target_preflight_browser`;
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


  const provider=await call(P+'/mt/providers',{name:'Offline fixture only',type:'pseudo'},token);
  const key=await call(P+'/keys',{name:'hello'},token);
  await call(P+'/keys/'+key.id+'/translations',{locale:'en',value:'Hello {name}'},token,'PUT');
  await call(P+'/locales',{code:'fr'},token);
  await page.goto(`${WEB}${P}/settings`,{waitUntil:'networkidle0'});await page.waitForSelector('[name=mtLocale]');await page.waitForNetworkIdle({idleTime:200});
  let reads=0,writes=0,held,refuse=false;const payloads=[];
  await page.setRequestInterception(true);page.on('request',r=>{const path=new URL(r.url()).pathname;if(path.startsWith('/api/')){if(r.method()==='GET')reads++;else{writes++;if(path===`/api${P}/mt/pretranslate`){payloads.push(JSON.parse(r.postData()));if(payloads.at(-1).locale!=='fr')return r.respond({status:404,contentType:'application/json',body:JSON.stringify({message:'Target unavailable'})});if(refuse)return r.respond({status:403,contentType:'application/json',body:JSON.stringify({message:'Permission denied'})});held=r;return;}}}r.continue();});
  const settle=()=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const direct=()=>page.evaluate(()=>ng.getComponent(document.querySelector('ol-settings')).runPretranslate());
  await page.select('[name=mtLocale]','he');await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));c.mtResult.set('Earlier result');c.error.set('Independent error');c.name.set('Other draft');});
  await call(P+'/locales/he',null,token,'DELETE');await page.$eval('[name=refreshSettingsLocales]',e=>e.click());await page.waitForFunction(()=>!ng.getComponent(document.querySelector('ol-settings')).localeListRefreshing());await settle();const before=reads;
  check('actually removed target kept exact with disabled Fill empty and linked rules',await page.$eval('[name=mtLocale]',e=>e.value==='he'&&e.getAttribute('aria-invalid')==='true'&&e.getAttribute('aria-describedby')==='settingsMtLocaleRules')&&await page.$eval('[name=runSettingsPretranslate]',e=>e.disabled));
  await page.focus('[name=mtLocale]');await page.keyboard.press('Enter');await direct();await settle();
  check('missing Enter and captured handler zero effects preserve prior state',writes===0&&reads===before&&await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));return c.mtLocale()==='he'&&c.mtResult()==='Earlier result'&&c.error()==='Independent error'&&c.name()==='Other draft';}));
  const capture=async label=>{await page.keyboard.press('Escape');await page.$eval('[name=mtLocale]',e=>e.blur());for(const [size,width,height]of [['desktop',1280,900],['mobile',390,844]]){await page.setViewport({width,height});await page.$eval(label==='missing'?'[name=settingsMtLocaleMissing]':'[name=mtLocale]',e=>scrollTo(0,scrollY+e.getBoundingClientRect().top-85));await settle();await page.screenshot({path:`/downloads/settings-mt-target-preflight-${label}-${size}.png`});check(label+' '+size+' fits viewport',await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));}await page.setViewport({width:1280,height:900});};await capture('missing');
  for(const raw of ['', 'HE',' he ','en','<img>','x'.repeat(100)]){await page.evaluate(v=>ng.getComponent(document.querySelector('ol-settings')).mtLocale.set(v),raw);await settle();await direct();check('exact unavailable target kept without request '+raw.slice(0,8),writes===0&&reads===before&&await page.evaluate(v=>ng.getComponent(document.querySelector('ol-settings')).mtLocale()===v,raw));}
  await page.select('[name=mtLocale]','fr');await page.$eval('[name=runSettingsPretranslate]',e=>e.form.requestSubmit());for(let n=0;n<150&&!held;n++)await new Promise(r=>setTimeout(r,20));if(!held)throw new Error('Fill not held');await direct();check('explicit valid loaded choice sends exact target once',writes===1&&payloads[0].branch==='main'&&payloads[0].providerId===provider.id&&payloads[0].locale==='fr'&&await page.$eval('[name=runSettingsPretranslate]',e=>e.disabled));await held.continue();held=null;await page.waitForFunction(()=>!ng.getComponent(document.querySelector('ol-settings')).busy());await settle();const keys=await call(P+'/keys?branch=main',null,token);const target=keys.find(k=>k.id===key.id).translations.find(t=>t.localeCode==='fr');
  check('real pseudo fill persisted unverified preserving source and unrelated draft',target?.value.includes('{name}')&&target.status==='UNVERIFIED'&&keys[0].translations.find(t=>t.localeCode==='en').value==='Hello {name}'&&await page.evaluate(()=>{const c=ng.getComponent(document.querySelector('ol-settings'));return c.mtResult().includes('1 filled')&&c.mtResult().includes('TEST DATA')&&c.name()==='Other draft';}));await capture('filled');
  const after=reads;refuse=true;await page.$eval('[name=runSettingsPretranslate]',e=>e.form.requestSubmit());await page.waitForFunction(()=>ng.getComponent(document.querySelector('ol-settings')).error()==='Permission denied');check('valid server refusal leaves existing target without refresh',await prisma.translation.count()===2&&reads===after);
  await page.evaluate(()=>ng.getComponent(document.querySelector('ol-settings')).project.update(p=>({...p,locales:[{code:p.baseLocale}]})));await settle();const emptyWrites=writes;await direct();check('empty loaded choices never fallback to base',writes===emptyWrites&&await page.$eval('[name=runSettingsPretranslate]',e=>e.disabled)&&await page.$eval('[name=mtLocale]',e=>e.value==='fr'));
  check('only expected source and pseudo target; no publications tokens tasks webhooks deliveries or rules',await prisma.translation.count()===2&&await prisma.otaPublication.count()===0&&await prisma.apiToken.count()===0&&await prisma.task.count()===0&&await prisma.webhook.count()===0&&await prisma.webhookDelivery.count()===0&&await prisma.automationRule.count()===0);
  page.removeAllListeners("request");
  await page.setRequestInterception(false);
  const glossaryProject=await call('/projects',{name:'Glossary test project',slug:'glossary-test',locales:['en','fr']},token);
  const G=`/projects/${glossaryProject.id}`;
  const glossary={fr:{Save:'Enregistrer'}};
  const glossaryProvider=await call(G+'/mt/providers',{name:'Offline glossary',type:'glossary',config:{glossary}},token);
  const fixture=[];
  for (const [name,value] of [['save','  SAVE '],['cancel','Cancel']]) {
    const k=await call(G+'/keys',{name},token);fixture.push(k);
    await call(G+'/keys/'+k.id+'/translations',{locale:'en',value},token,'PUT');
  }
  await page.goto(`${WEB}${G}/settings`,{waitUntil:'networkidle0'});
  await page.waitForFunction(()=>document.querySelector('[name=mtProviderId]')?.value.length>0);
  await page.select('[name=mtLocale]','fr');
  check('loaded copy config predates server change',await page.evaluate(()=>ng.getComponent(document.querySelector('ol-settings')).mtProviders()[0].config?.skipUnmatched===undefined));
  await call(G+'/mt/providers/'+glossaryProvider.id,{config:{skipUnmatched:true,glossary}},token,'PATCH');
  await page.click('[name=runSettingsPretranslate]');
  const receipt='[name=settingsMtResult]';
  await page.waitForSelector(receipt);
  check('glossary receipt reflects the completed server policy, not loaded settings',await page.$eval(receipt,e=>e.textContent.includes('1 filled')&&e.textContent.includes('Glossary misses left unchanged: 1.')&&!e.textContent.includes('copied unchanged')));
  const glossaryTargets=await prisma.translation.findMany({where:{keyId:{in:fixture.map(k=>k.id)},localeCode:'fr'}});
  check('browser glossary fill creates only the configured target',glossaryTargets.length===1&&glossaryTargets[0].keyId===fixture[0].id&&glossaryTargets[0].value==='Enregistrer'&&glossaryTargets[0].status==='UNVERIFIED');
  for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]) {
    await page.setViewport({width,height});
    await page.$eval(size==='mobile'?receipt:'[name=mtProviderId]',(e,mobile)=>scrollTo(0,scrollY+e.getBoundingClientRect().top-(mobile?innerHeight*.55:120)),size==='mobile');await settle();
    await page.screenshot({path:`/downloads/settings-glossary-skip-${size}.png`});
    check('glossary skip receipt '+size+' fits viewport',await page.evaluate(sel=>{const r=document.querySelector(sel).getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;},receipt));
  }
  check('no Fill empty preflight runtime errors',!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d)));process.exitCode=failures?1:0;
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
completed=failures===0;
process.exit(failures?1:0);
