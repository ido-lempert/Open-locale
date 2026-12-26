// Real local browser -> captured import scope -> built API + Postgres.
// No external provider requests. Requires nx build api.
import { execFileSync, spawn } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import puppeteer from 'puppeteer-core';
const PG_PORT = Number(process.env.EDITOR_FILE_SCOPE_TEST_PG_PORT ?? 55616), WEB_PORT = 4200, API_PORT = 3000;
const WEB = `http://127.0.0.1:${WEB_PORT}`;
const API = `http://127.0.0.1:${API_PORT}/api`;
let failures = 0, completed = false, api, web, browser, prisma;
process.exitCode = 1;
process.on('exit',()=>{if(!completed||failures)process.exitCode=1;});
const check = (name, ok) => console.log(`${ok ? 'PASS' : (failures++, 'FAIL')} ${name}`);
const waitFor = async (url) => { for (let n=0;n<120;n++) { if (await fetch(url).then(r=>r.status<500).catch(()=>false)) return; await new Promise(r=>setTimeout(r,500)); } throw new Error(`Not ready: ${url}`); };
const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-import-scope-browser-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
try {
  await pg.initialise();await pg.start();await pg.createDatabase('import_scope_browser');
  const url=`postgresql://postgres:postgres@localhost:${PG_PORT}/import_scope_browser`;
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


  await call(`${P}/import/en`,{entries:{alpha:'Original'}},token);await page.goto(`${WEB}${P}`,{waitUntil:'networkidle0'});await page.waitForSelector('[aria-label="alpha in en"]');
  await call(`${P}/import/en`,{arb:JSON.stringify({plural:'{count, plural, one {one original} other {many stable}}'})},token);
  await page.reload({waitUntil:'networkidle0'});await page.waitForSelector('[aria-label="alpha in en"]');
  const previewCases=[['pot','preview.pot','msgid "alpha"\nmsgstr ""\n\nmsgid "fresh.preview"\nmsgstr ""\n','would create 1 key, update 1 translation, 1 unchanged'],['arb','preview.arb',JSON.stringify({plural:'{count, plural, one {one edited} other {many stable}}'}),'would create 0 keys, update 1 translation, 0 unchanged']];
  for(const [format,filename,text,notice] of previewCases){
    await page.select('[name=ioFormat]',format);
    const before=JSON.stringify(await call(`${P}/keys`,null,token)),runs=(await call(`${P}/imports`,null,token)).length;
    await page.evaluate(({filename,text})=>{const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();data.items.add(new File([text],filename,{type:'text/plain'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));},{filename,text});
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.notice')?.textContent.includes('Preview only'));
    check(`${format} actual file preview shows corrected counters`,await page.$eval('.notice',(e,notice)=>e.textContent.includes(notice)&&e.textContent.includes('nothing imported'),notice));
    check(`${format} actual file preview leaves server keys forms and runs unchanged`,JSON.stringify(await call(`${P}/keys`,null,token))===before&&(await call(`${P}/imports`,null,token)).length===runs);
  }
  await page.screenshot({path:'/downloads/editor-plural-preview-desktop.png',fullPage:true});

  await page.select('[name=ioFormat]', 'yaml');
  const beforeYaml=JSON.stringify(await call(`${P}/keys`,null,token)),yamlRuns=(await call(`${P}/imports`,null,token)).length;
  await page.evaluate(()=>{
    const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
    data.items.add(new File(['--- # start\nen:\n  yaml.preview: >+\n    first line\n    wrapped text\n\n  alpha: |-\n    First paragraph\n\n    Second paragraph\n... # end\n'],'blocks.yaml',{type:'text/plain'}));
    input.files=data.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  await page.waitForFunction(()=>[...document.querySelectorAll('.notice,.error')].some(e=>e.textContent.includes('(YAML, en, branch main)')||e.classList.contains('error')));
  const yamlPreview=await page.$eval('.notice',e=>e.textContent.includes('Preview only - nothing imported: would create 1 key, update 2 translations, 0 unchanged (YAML, en, branch main)')).catch(()=>false);
  check('YAML literal and folded blocks preview two proposed changes without saving them',yamlPreview && JSON.stringify(await call(`${P}/keys`,null,token))===beforeYaml && (await call(`${P}/imports`,null,token)).length===yamlRuns);
  if(yamlPreview){
    await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/editor-folded-yaml-preview.png'});
  }
  const declaredYamlState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const beforeDeclaredYaml=await declaredYamlState();
  for (const [size,width,height,newKeys] of [['desktop',1280,900,0],['mobile',390,844,2]]){
    await page.setViewport({width,height});
    const declaredResponse=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`&&new URL(r.url()).searchParams.get('dryRun')==='true');
    const declaredYaml='%YAML 1.2 # catalog version\r\n---\r\nen:\r\n  alpha: false\r\n'+(newKeys?'  yaml.version-label: "  Exact  "\r\n  yaml.second-label: yes\r\n':'')+'...\r\n';
    await page.evaluate(text=>{
      const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
      data.items.add(new File([text],'versioned.yaml',{type:'text/plain'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    },declaredYaml);
    const receipt=await declaredResponse;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
    const declaredNotice=receipt.status()===201&&await page.$eval('.notice',(e,n)=>e.textContent.includes(`would create ${n} keys, update ${n+1} translation`)&&
      e.textContent.includes('0 unchanged')&&e.textContent.includes('nothing imported'),newKeys).catch(()=>false);
    check(`YAML 1.2 declaration previews plain strings without writing (${size})`,declaredNotice&&await declaredYamlState()===beforeDeclaredYaml);
    if(declaredNotice){await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:`/downloads/editor-yaml-versioned-${size}.png`});}
  }
  await page.setViewport({width:1280,height:900});

  const blankYamlBefore=await declaredYamlState();
  for(const [size,width,height,n] of [['desktop',1280,900,3],['mobile',390,844,4]]){
    await page.setViewport({width,height});
    const blankResponse=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`&&new URL(r.url()).searchParams.get('dryRun')==='true');
    const blankDoc=['en:','  alpha: |-','','      ','    # outside the translation',
      ...Array.from({length:n},(_,i)=>`  blank.block-${i}: >+\n\n      \n    # separate note`),''].join('\n');
    await page.evaluate(text=>{
      const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
      data.items.add(new File([text],'blank-blocks.yaml',{type:'text/plain'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    },blankDoc);
    const receipt=await blankResponse;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
    const blankNotice=receipt.status()===201&&await page.$eval('.notice',(e,n)=>e.textContent.includes(`would create ${n} keys, update ${n+1} translations, 0 unchanged`)&&
      e.textContent.includes('nothing imported'),n).catch(()=>false);
    check(`YAML blank-only blocks with outdented comments preview without writing (${size})`,blankNotice&&await declaredYamlState()===blankYamlBefore);
    if(blankNotice){await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:`/downloads/editor-yaml-blank-blocks-${size}.png`});}
  }
  await page.setViewport({width:1280,height:900});

  const beforeYamlSeparators = JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const yamlSeparatorsResponse = page.waitForResponse(res=>res.request().method()==='POST' && new URL(res.url()).pathname===`/api${P}/import/en` && new URL(res.url()).searchParams.get('dryRun')==='true');
  await page.evaluate(()=>{
    const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
    data.items.add(new File(['en:\t# target locale\n  alpha:\tUpdated title\t # translator note\n  home.button:\tStart now\n  home.caption: Ready   \t\n'],'tab-separated.yaml',{type:'text/plain'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const yamlSeparatorsReceipt = await yamlSeparatorsResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 2 keys, update 3 translations'));
  const yamlSeparatorsNotice = yamlSeparatorsReceipt.status()===201 && await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 2 keys, update 3 translations')&&e.textContent.includes('(YAML, en, branch main)')).catch(()=>false);
  check('YAML preview accepts tabs after colons and before comments, leaving project data unchanged', yamlSeparatorsNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===beforeYamlSeparators);
  if(yamlSeparatorsNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-yaml-tab-separator-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }

  const beforeYamlColon = JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const yamlColonResponse = page.waitForResponse(res=>res.request().method()==='POST' && new URL(res.url()).pathname===`/api${P}/import/en` && new URL(res.url()).searchParams.get('dryRun')==='true');
  await page.evaluate(()=>{
    const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
    data.items.add(new File(['en:\n  alpha: Updated title\n  button:save: Save changes\n'],'scoped-keys.yaml',{type:'text/plain'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const yamlColonReceipt = await yamlColonResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 1 key, update 2 translations'));
  const yamlColonNotice = yamlColonReceipt.status()===201 && await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 1 key, update 2 translations')&&e.textContent.includes('(YAML, en, branch main)')).catch(()=>false);
  check('YAML preview accepts a plain key with a literal colon, leaving project data unchanged', yamlColonNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===beforeYamlColon);
  if(yamlColonNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-yaml-colon-key-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }

  const alignedYamlBefore=await declaredYamlState();
  for(const [size,width,height,n] of [['desktop',1280,900,2],['mobile',390,844,3]]){
    await page.setViewport({width,height});
    const alignedResponse=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`&&new URL(r.url()).searchParams.get('dryRun')==='true');
    const alignedText='"en" :\n  "alpha" \t: Original\n'+Array.from({length:n},(_,i)=>`  'button:${i}' \t : "  Translation  "\n`).join('');
    await page.evaluate(text=>{
      const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
      data.items.add(new File([text],'aligned-labels.yaml',{type:'text/plain'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    },alignedText);
    const receipt=await alignedResponse;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
    const alignedNotice=receipt.status()===201&&await page.$eval('.notice',(e,n)=>e.textContent.includes(`would create ${n} keys, update ${n} translations, 1 unchanged`)&&
      e.textContent.includes('nothing imported'),n).catch(()=>false);
    check(`YAML preview accepts aligned separators on quoted keys without modifying the saved grid (${size})`,alignedNotice&&await declaredYamlState()===alignedYamlBefore);
    if(alignedNotice){await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:`/downloads/editor-yaml-aligned-quotes-${size}.png`});}
  }
  await page.setViewport({width:1280,height:900});

  const valueTypographyBefore=await declaredYamlState();
  for(const [size,width,height,n] of [['desktop',1280,900,1],['mobile',390,844,4]]){
    await page.setViewport({width,height});
    const typographyResponse=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`&&new URL(r.url()).searchParams.get('dryRun')==='true');
    const typographyDoc=['en:','  alpha: Original',...Array.from({length:n},(_,i)=>`  typographic.${i}: Time :${['\u00a0','\u202f','\u2003'][i%3]}noon # not stored`),''].join('\n');
    await page.evaluate(text=>{
      const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
      data.items.add(new File([text],'typography.yaml',{type:'text/plain'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
    },typographyDoc);
    const receipt=await typographyResponse;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
    const validNotice=receipt.status()===201&&await page.$eval('.notice',(e,n)=>e.textContent.includes(`would create ${n} key${n===1?'':'s'}, update ${n} translation${n===1?'':'s'}, 1 unchanged`)&&
      e.textContent.includes('nothing imported'),n).catch(()=>false);
    check(`YAML preview accepts colon punctuation followed by typographic spacing (${size})`,validNotice&&await declaredYamlState()===valueTypographyBefore);
    if(validNotice){await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:`/downloads/editor-yaml-value-typography-${size}.png`});}
  }
  await page.setViewport({width:1280,height:900});

  const beforeYamlSpaces = JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const yamlSpacesResponse = page.waitForResponse(res=>res.request().method()==='POST' && new URL(res.url()).pathname===`/api${P}/import/en` && new URL(res.url()).searchParams.get('dryRun')==='true');
  await page.evaluate(()=>{
    const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
    data.items.add(new File(['en:\n  \u00a0alpha: Leading space key\n  alpha: Updated existing title\n  alpha\u00a0: Trailing space key\n  \u2003wide: Wide-space key\n'],'unicode-keys.yaml',{type:'text/plain'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const yamlSpacesReceipt = await yamlSpacesResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 3 keys, update 4 translations'));
  const yamlSpacesNotice = yamlSpacesReceipt.status()===201 && await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 3 keys, update 4 translations')&&e.textContent.includes('(YAML, en, branch main)')).catch(()=>false);
  check('YAML preview keeps Unicode-space variants as separate keys and leaves project data unchanged', yamlSpacesNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===beforeYamlSpaces);
  if(yamlSpacesNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-yaml-unicode-keys-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }

  await page.select('[name=ioFormat]', 'ios');
  const beforeBare=JSON.stringify(await call(`${P}/keys`,null,token)),bareRuns=(await call(`${P}/imports`,null,token)).length;
  const waitBare=page.waitForResponse(res=>res.request().method()==='POST' && new URL(res.url()).pathname===`/api${P}/import/en` && new URL(res.url()).searchParams.get('dryRun')==='true');
  await page.evaluate(()=>{
    const input=document.querySelector('[name=previewFile]'), data=new DataTransfer();
    data.items.add(new File([String.raw`alpha = '\117riginal'; quick.link = https://example.invalid/help; 'quick.short';`],'Localizable.strings',{type:'text/plain'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const bareResponse=await waitBare;
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  const bareNotice=await page.$eval('.notice',e=>e.textContent.includes('would create 2 keys, update 2 translations, 1 unchanged (iOS strings, en, branch main)') && e.textContent.includes('nothing imported')).catch(()=>false);
  check('iOS .strings preview treats the octal-spelled saved value as unchanged', bareResponse.status()===201 && bareNotice &&
    JSON.stringify(await call(`${P}/keys`,null,token))===beforeBare && (await call(`${P}/imports`,null,token)).length===bareRuns);
  if(bareNotice){
    await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/editor-ios-octal-preview.png'});
  }
  await page.select('[name=ioFormat]','android');
  const beforeInvalid=JSON.stringify(await call(`${P}/keys`,null,token)),invalidRuns=(await call(`${P}/imports`,null,token)).length;
  await page.evaluate(()=>{const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();data.items.add(new File(['<resources><plurals name="invalid.preview"><item quantity="one">one only</item></plurals><string name="fresh.valid">valid</string></resources>'],'invalid.xml',{type:'text/xml'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));});
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.notice')?.textContent.includes('Preview only'));
  check('actual invalid XML preview shows partial counters and required-other guidance',await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 1 translation, 0 unchanged, 1 would fail:')&&e.textContent.includes('invalid.preview')&&e.textContent.includes('requires an "other" item')));
  check('actual invalid XML preview creates no valid or invalid key or import run',JSON.stringify(await call(`${P}/keys`,null,token))===beforeInvalid&&(await call(`${P}/imports`,null,token)).length===invalidRuns);

  for (const [format, filename, text, hint] of [
    ['android', 'wrapped.xml', '<resources><extension><string name="alpha">Wrong</string></extension></resources>', 'directly inside <resources>'],
    ['resx', 'wrapped.resx', '<root><data name="alpha"><comment><value>Wrong</value></comment></data></root>', 'directly inside <root>'],
  ]) {
    await page.select('[name=ioFormat]', format);
    const denied = page.waitForResponse(res => res.url().includes(`/api${P}/import/en`) && new URL(res.url()).searchParams.get('dryRun') === 'true');
    await page.evaluate(({filename,text})=>{const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();data.items.add(new File([text],filename,{type:'text/xml'}));input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));},{filename,text});
    const rejected = await denied;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    check(`${format} failed XML preview explains its structure without saving or echoing error data`, rejected.status() === 400 &&
      await page.$eval('.error',(e,hint)=>e.textContent.includes(hint)&&!e.textContent.includes('Wrong'),hint) &&
      JSON.stringify(await call(`${P}/keys`,null,token))===beforeInvalid && (await call(`${P}/imports`,null,token)).length===invalidRuns);
    for (const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]) {
      await page.setViewport({width,height});
      await page.$eval('.error',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-${format}-structure-${size}.png`});
      check(`${format} structure hint fits ${size}`,await page.$eval('.error',e=>{const r=e.getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight&&r.left>=0&&r.right<=innerWidth;}));
    }
    await page.setViewport({width:1280,height:900});
  }

  await page.select('[name=ioFormat]', 'xliff');
  const xliffBefore = JSON.stringify(await call(`${P}/keys`, null, token));
  const xliffRuns = (await call(`${P}/imports`, null, token)).length;
  const pickXliff = (text,picker='previewFile') => page.evaluate((text,picker) => {
    const input = document.querySelector(`[name=${picker}]`), data = new DataTransfer();
    data.items.add(new File([text], 'sample.xlf', { type: 'text/xml' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, text,picker);
  const deniedPreview = page.waitForResponse(res => res.url().includes(`/api${P}/import/en`) && new URL(res.url()).searchParams.get('dryRun') === 'true');
  await pickXliff('<xliff version="2.1"><file id="one"><unit id="alpha"><segment><source>Original</source><target>Replacement</target></segment></unit></file></xliff>');
  const rejected = await deniedPreview;
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.error')?.textContent.includes('plain-text XLIFF 1.2 or 2.0'));
  check('real XLIFF 2.1 preview gets fixed actionable guidance and does not change keys or import runs', rejected.status() === 400 &&
    (await rejected.json()).code === 'XLIFF_CATALOG_REJECTED' &&
    await page.$eval('.error', e => e.textContent.includes('No changes were made') && e.textContent.includes('unique unit IDs') && !e.textContent.includes('element(s) rejected')) &&
    JSON.stringify(await call(`${P}/keys`, null, token)) === xliffBefore && (await call(`${P}/imports`, null, token)).length === xliffRuns);
  await page.$eval('.error', e => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: '/downloads/editor-xliff-preview-error-desktop.png' });
  await page.setViewport({ width: 390, height: 844 });
  await page.$eval('.error', e => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: '/downloads/editor-xliff-preview-error-mobile.png' });
  await page.setViewport({ width: 1280, height: 900 });
  const accepted20 = page.waitForResponse(res => res.url().includes(`/api${P}/import/en`) && new URL(res.url()).searchParams.get('dryRun') === 'true');
  await pickXliff('<xliff version="2.0" srcLang="en" trgLang="en"><file id="one"><unit id="alpha"><segment><source>Original</source><target>Replacement 2.0</target></segment></unit></file></xliff>');
  const ok20 = await accepted20;
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.notice'));
  check('real XLIFF 2.0 preview is accepted and proposes one update', ok20.status() === 201 &&
    (await ok20.json()).translationsUpserted === 1 &&
    await page.$eval('.notice', e => e.textContent.includes('would create 0 keys, update 1 translation')));

  const versionOptions = await page.$eval('[name=xliffExportVersion]', e => [...e.options].map(o => o.value).join(',')).catch(() => '');
  const sent20 = page.waitForRequest(req => req.url().includes('/export/') && req.url().includes('version=2.0'));
  await page.select('[name=xliffExportVersion]', '2.0');
  await page.click('[name=exportFile]');
  await sent20;
  await page.waitForFunction(() => document.querySelector('[name=exportNotice]')?.textContent.includes('XLIFF 2.0 exported'));
  check('XLIFF version choice offers 1.2 and 2.0 and the export asks for 2.0', versionOptions === '1.2,2.0' &&
    await page.$eval('[name=exportFile]', e => e.textContent.includes('Export XLIFF 2.0')) &&
    await page.$eval('[name=exportNotice]', e => e.textContent.includes('XLIFF 2.0 exported')));
  for (const [size, width, height] of [['desktop', 1280, 900], ['mobile', 390, 844]]) {
    await page.setViewport({ width, height });
    await page.$eval('[name=xliffExportVersion]', e => e.scrollIntoView({ block: 'center' }));
    await page.screenshot({ path: `/downloads/editor-xliff-version-${size}.png` });
  }
  await page.setViewport({ width: 1280, height: 900 });
  await page.select('[name=xliffExportVersion]', '1.2');

  await pickXliff(`<xliff version="1.2"><file><body><trans-unit id="alpha"><source>Original</source><target state="translated">Replacement</target></trans-unit></body></file></xliff>`);
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.notice')?.textContent.includes('(XLIFF, en, branch main)'));
  check('corrected single-section 1.2 preview shows one proposed update without changing the stored text', await page.$eval('.notice', e =>
    e.textContent.includes('would create 0 keys, update 1 translation, 0 unchanged')) && !(await page.$('.error')) &&
    JSON.stringify(await call(`${P}/keys`, null, token)) === xliffBefore);

  const phaseXlf = '<xliff version="1.2"><file target-language="en"><header><phase-group><phase phase-name="local-review" process-name="review"/></phase-group></header><body>' +
    '<trans-unit id="alpha"><source>Original</source><target phase-name="local-review" state="final">Replacement</target></trans-unit>' +
    '<trans-unit id="phase.new-one"><source>Source</source><target phase-name="local-review">New one</target></trans-unit>' +
    '<trans-unit id="phase.new-two"><source>Source</source><target phase-name="local-review">New two</target></trans-unit></body></file></xliff>';
  const xlPhaseSnaps=(await call(`${P}/snapshots`,null,token)).length;
  await pickXliff(phaseXlf);
  await page.waitForFunction(() => !document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  const phasePreviewOk=await page.$eval('.notice',e=>e.textContent.includes('would create 2 keys, update 3 translations, 0 unchanged')&&e.textContent.includes('nothing imported')&&!e.textContent.includes('local-review')).catch(()=>false);
  check('XLIFF with a target phase annotation previews exact counts without writing or showing the phase metadata',phasePreviewOk&&
    JSON.stringify(await call(`${P}/keys`,null,token))===xliffBefore&&(await call(`${P}/imports`,null,token)).length===xliffRuns&&
    (await call(`${P}/snapshots`,null,token)).length===xlPhaseSnaps);
  if(phasePreviewOk){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-xliff-phase-preview-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }

  const equivXlf = mode => '<xliff version="1.2"><file target-language="en"><body>' +
    `<trans-unit id="equiv.browser"><source>Source</source><target equiv-trans="${mode}">Translation</target></trans-unit></body></file></xliff>`;
  const xlEquivState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(part=>call(`${P}/${part}`,null,token))));
  const xlEquivBefore=await xlEquivState();
  for(const [picker,width,height] of [['previewFile',1280,900],['importFile',390,844]]){
    await page.setViewport({width,height});
    const invalidEquiv=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`&&
      (new URL(r.url()).searchParams.get('dryRun')==='true')===(picker==='previewFile'));
    await pickXliff(equivXlf('unsupported-mode'),picker);
    const badEquiv=await invalidEquiv;
    await page.waitForFunction(() => !document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const equivRefused=badEquiv.status()===400&&(await badEquiv.json()).code==='XLIFF_EQUIVALENCE_MODE_REJECTED'&&
      await page.$eval('.error',e=>{
        e.scrollIntoView({block:'center'});const rect=e.getBoundingClientRect();
        return e.textContent.includes('No changes were made')&&e.textContent.includes('equiv-trans on the target to "yes" or "no", or remove it')&&
          !e.textContent.includes('unsupported-mode')&&rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight;
      })&&!await page.$('[name=retryKeys]')&&await xlEquivState()===xlEquivBefore;
    check(`XLIFF ${picker} explains how to fix unsupported target equivalence without writing`,equivRefused);
    if(equivRefused){await page.screenshot({path:`/downloads/editor-xliff-equiv-help-${picker==='previewFile'?'desktop':'mobile'}.png`});}
  }
  await pickXliff(equivXlf('&#110;o'));
  await page.waitForFunction(() => !document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  const correctedEquiv=await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 1 translation, 0 unchanged')&&e.textContent.includes('nothing imported')).catch(()=>false);
  check('corrected XLIFF equivalence metadata previews one proposed translation without a reload or write',correctedEquiv&&await xlEquivState()===xlEquivBefore);
  if(correctedEquiv){await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/editor-xliff-equiv-help-corrected-mobile.png'});}
  await page.setViewport({width:1280,height:900});

  const targetResourceXlf = n => '<xliff version="1.2"><file target-language="en"><body>' +
    Array.from({length:n},(_,i)=>`<trans-unit id="resource-label-${i}"><source>Source</source><target resname="alpha">New translation</target></trans-unit>`).join('')+
    '</body></file></xliff>';
  for(const [size,width,height,n] of [['desktop',1280,900,2],['mobile',390,844,3]]){
    await page.setViewport({width,height});
    await pickXliff(targetResourceXlf(n));
    await page.waitForFunction(() => !document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
    const targetResourcePreview=await page.$eval('.notice',(e,n)=>e.textContent.includes(`would create ${n} keys, update ${n} translations, 0 unchanged`)&&
      e.textContent.includes('nothing imported'),n).catch(()=>false);
    check(`XLIFF preview uses distinct unit IDs even when target resource labels name an existing key (${size})`,
      targetResourcePreview&&await xlEquivState()===xlEquivBefore);
    if(targetResourcePreview){await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:`/downloads/editor-xliff-target-resource-${size}.png`});}
  }
  await page.setViewport({width:1280,height:900});

  const multiXlf = '<xliff version="1.2"><file target-language="en"><body>' +
    '<trans-unit id="alpha"><source>Source</source><target>Replacement</target></trans-unit></body></file>' +
    '<file target-language="en"><body><trans-unit id="multi.browser"><source>Source</source><target>New translation</target></trans-unit></body></file></xliff>';
  await pickXliff(multiXlf);
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') &&
    document.querySelector('.notice')?.textContent.includes('would create 1 key, update 2 translations'));
  check('real browser previews updates from both same-locale XLIFF sections without writing',
    !await page.$('.error') && JSON.stringify(await call(`${P}/keys`, null, token)) === xliffBefore);
  for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]) {
    await page.setViewport({width,height});
    await page.$eval('.notice',el=>el.scrollIntoView({block:'center'}));
    await page.screenshot({path:`/downloads/editor-xliff-multifile-preview-${size}.png`});
  }
  await page.setViewport({width:1280,height:900});

  const groupedXlf = '<xliff version="1.2"><file><body><group id="menu" translate="no">' +
    '<trans-unit id="alpha"><source>Original</source><target>Do not overwrite</target></trans-unit>' +
    '<group translate="yes"><trans-unit id="group.browser"><source>Source</source><target>Grouped translation</target></trans-unit>' +
    '</group></group></body></file></xliff>';
  await pickXliff(groupedXlf);
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') &&
    document.querySelector('.notice')?.textContent.includes('1 unit marked do not translate would be skipped'));
  check('grouped XLIFF preview preserves existing keys and reports one proposed save plus one inherited protected unit',
    await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 1 translation, 0 unchanged')) &&
    JSON.stringify(await call(`${P}/keys`,null,token))===xliffBefore && (await call(`${P}/imports`,null,token)).length===xliffRuns);
  for (const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]) {
    await page.setViewport({width,height});
    await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:`/downloads/editor-xliff-group-preview-${size}.png`});
  }
  await page.setViewport({width:1280,height:900});

  const xlfSkipText = '<xliff version="1.2"><file><body><trans-unit id="alpha"><source>Only source</source></trans-unit>' +
    '<trans-unit id="xliff.protected" translate="no"><source>Source</source><target>Do not write</target></trans-unit>' +
    '<trans-unit id="xliff.saved"><source>Source</source><target>Applied translation</target></trans-unit></body></file></xliff>';
  const beforeSkipped = JSON.stringify(await call(`${P}/keys`,null,token));
  await pickXliff(xlfSkipText);
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.notice')?.textContent.includes('1 unit without a target would be skipped'));
  check('XLIFF preview explains the unit without a target without changing saved keys',
    await page.$eval('.notice',e=>e.textContent.includes('0 unchanged')&&e.textContent.includes('1 unit marked do not translate would be skipped')) && JSON.stringify(await call(`${P}/keys`,null,token)) === beforeSkipped);
  await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-xliff-protected-preview.png'});
  await page.setViewport({width:390,height:844});
  await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-xliff-protected-preview-mobile.png'});
  await page.setViewport({width:1280,height:900});
  await page.evaluate(text => {
    const input=document.querySelector('[name=importFile]'),data=new DataTransfer();
    data.items.add(new File([text],'skipped.xlf',{type:'text/xml'})); input.files=data.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  }, xlfSkipText);
  await page.waitForSelector('[aria-label="xliff.saved in en"]');
  const afterXliffSkip = await call(`${P}/export/en?flat=true`,null,token);
  check('XLIFF import receipt distinguishes a skipped unit from the saved translation',
    await page.$eval('.notice',e=>e.textContent.includes('1 unit without a target was skipped')&&e.textContent.includes('1 unit marked do not translate was skipped')&&!e.classList.contains('import-warning')) &&
    afterXliffSkip.alpha === 'Original' && afterXliffSkip['xliff.saved'] === 'Applied translation' && afterXliffSkip['xliff.protected'] === undefined);

  const encodedXliff = `<?xml version="1.0" encoding="UTF-16"?><xliff version="1.2"><file><body>` +
    `<trans-unit id="xliff.encoded"><source>Greeting</source><target>שלום 😀</target></trans-unit></body></file></xliff>`;
  const pickEncodedXml = (picker, little, filename, text, malformed = false) => page.evaluate(({picker, little, malformed, filename, text}) => {
    const bytes = malformed ? new Uint8Array([0xfe,0xff,0xd8,0x00]) : new Uint8Array(2 + text.length * 2);
    if (!malformed) {
      const view = new DataView(bytes.buffer);
      view.setUint16(0,0xfeff,little);
      for(let i=0;i<text.length;i++) view.setUint16(2+i*2,text.charCodeAt(i),little);
    }
    const input=document.querySelector(`[name=${picker}]`),data=new DataTransfer();
    data.items.add(new File([bytes],filename,{type:'text/xml'}));
    input.files=data.files; input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,little,malformed,filename,text});
  let xliffEncodingRequests = 0;
  const encodingObserver = req => {if (req.method()==='POST' && req.url().includes(`/api${P}/import/en`)) xliffEncodingRequests++;};
  page.on('request',encodingObserver);
  await pickEncodedXml('previewFile',false,'language.xlf',encodedXliff,true);
  await page.waitForFunction(() => document.querySelector('.error')?.textContent.includes('UTF-16 with a BOM'));
  check('malformed UTF-16 XLIFF gives local encoding guidance without an import request',
    await page.$eval('.error',e=>e.textContent.includes('Nothing was sent.')) && xliffEncodingRequests===0);
  await page.setViewport({width:390,height:844});
  await page.$eval('.error',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-xliff-encoding-error-mobile.png'});
  await page.setViewport({width:1280,height:900});
  await pickEncodedXml('previewFile',false,'language.xlf',encodedXliff);
  await page.waitForFunction(()=>document.querySelector('.notice')?.textContent.includes('would create 1 key, update 1 translation'));
  check('BOM-marked UTF-16 XLIFF preview is read-only', xliffEncodingRequests===1 &&
    (await call(`${P}/export/en?flat=true`,null,token))['xliff.encoded']===undefined);
  await pickEncodedXml('importFile',true,'language.xlf',encodedXliff);
  await page.waitForSelector('[aria-label="xliff.encoded in en"]');
  check('BOM-marked UTF-16 XLIFF imports exact Unicode through the real editor',xliffEncodingRequests===2 &&
    (await call(`${P}/export/en?flat=true`,null,token))['xliff.encoded']==='שלום 😀');
  page.off('request',encodingObserver);
  await page.$eval('[aria-label="xliff.encoded in en"]',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-xliff-utf16-import-desktop.png'});

  await page.select('[name=ioFormat]','resx');
  await page.select('[name=ioLocale]','he');
  const encodedResx = '<?xml version="1.0" encoding="utf-16"?><root><data name="resx.utf16" xml:space="preserve"><value>  שלום 😀  </value></data></root>';
  let resxRequests = 0;
  const resxObserver = req => {if (req.method()==='POST' && req.url().includes(`/api${P}/import/he`)) resxRequests++;};
  page.on('request',resxObserver);
  await pickEncodedXml('previewFile',true,'Resources.resx',encodedResx,true);
  await page.waitForFunction(()=>document.querySelector('.error')?.textContent.includes('RESX file is not valid UTF-8 or UTF-16 with a BOM'));
  check('malformed UTF-16 RESX explains encoding without sending an import request',resxRequests===0 &&
    await page.$eval('.error',e=>e.textContent.includes('Nothing was sent.')));
  await page.setViewport({width:390,height:844});
  await page.$eval('.error',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-resx-encoding-mobile.png'});
  await page.setViewport({width:1280,height:900});
  await pickEncodedXml('previewFile',true,'Resources.resx',encodedResx);
  await page.waitForFunction(()=>document.querySelector('.notice')?.textContent.includes('would create 1 key, update 1 translation'));
  check('UTF-16 RESX preview makes no writes to its selected locale',resxRequests===1 &&
    (await call(`${P}/export/he?flat=true`,null,token))['resx.utf16']===undefined);
  await pickEncodedXml('importFile',false,'Resources.resx',encodedResx);
  await page.waitForSelector('[aria-label="resx.utf16 in he"]');
  check('UTF-16 RESX writes to its selected locale with exact Unicode and spaces',resxRequests===2 &&
    (await call(`${P}/export/he?flat=true`,null,token))['resx.utf16']==='  שלום 😀  ' &&
    (await call(`${P}/export/en?flat=true`,null,token))['resx.utf16']===undefined);
  page.off('request',resxObserver);
  await page.$eval('[aria-label="resx.utf16 in he"]',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-resx-utf16-import-desktop.png'});
  await page.select('[name=ioLocale]','en');

  await page.select('[name=ioFormat]','android');
  await page.select('[name=ioLocale]','he');
  const encodedAndroid = '<?xml version="1.0" encoding="UTF-16"?><resources><string name="android_utf16">שלום 😀</string>' +
    '<plurals name="android_utf16_count"><item quantity="one">פריט 😀</item><item quantity="other">פריטים 😀</item></plurals></resources>';
  let androidRequests = 0;
  const androidObserver = req=>{if(req.method()==='POST' && req.url().includes(`/api${P}/import/he`)) androidRequests++;};
  page.on('request',androidObserver);
  await pickEncodedXml('previewFile',false,'strings.xml',encodedAndroid,true);
  await page.waitForFunction(()=>document.querySelector('.error')?.textContent.includes('Android XML file is not valid UTF-8 or UTF-16 with a BOM'));
  check('Android XML invalid UTF-16 stops locally with encoding guidance',androidRequests===0 &&
    await page.$eval('.error',e=>e.textContent.includes('Nothing was sent.')));
  await page.setViewport({width:390,height:844});
  await page.$eval('.error',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-android-encoding-mobile.png'});
  await page.setViewport({width:1280,height:900});
  await pickEncodedXml('previewFile',false,'strings.xml',encodedAndroid);
  await page.waitForFunction(()=>document.querySelector('.notice')?.textContent.includes('would create 2 keys, update 2 translations'));
  check('UTF-16 Android XML preview counts the string and plural without writing',androidRequests===1 &&
    !(await call(`${P}/keys`,null,token)).some(k=>k.name.startsWith('android_utf16')));
  await pickEncodedXml('importFile',true,'strings.xml',encodedAndroid);
  await page.waitForSelector('[aria-label="android_utf16 in he"]');
  const androidSaved = await call(`${P}/keys`,null,token);
  const androidTranslation = name => androidSaved.find(k=>k.name===name)?.translations.find(t=>t.localeCode==='he');
  check('UTF-16 Android XML import saves exact Unicode in base values and plural forms',androidRequests===2 &&
    androidTranslation('android_utf16')?.value==='שלום 😀' && androidTranslation('android_utf16_count')?.pluralForms?.one==='פריט 😀' &&
    androidTranslation('android_utf16_count')?.pluralForms?.other==='פריטים 😀');
  page.off('request',androidObserver);
  await page.$eval('[aria-label="android_utf16 in he"]',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-android-utf16-import-desktop.png'});
  const indentedAndroidBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const indentedAndroidResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await page.evaluate(()=>{
    const input=document.querySelector('[name=previewFile]'),data=new DataTransfer();
    data.items.add(new File(['<resources><string name="android_utf16">\n  "  שלום 😀  "\n</string>' +
      '<string name="android_indented">  "  Account settings  "  </string></resources>'],'strings.xml',{type:'application/xml'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  });
  const indentedAndroidReceipt=await indentedAndroidResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 1 key, update 2 translations'));
  const indentedAndroidNotice=indentedAndroidReceipt.status()===201 && await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 1 key, update 2 translations')&&e.textContent.includes('(Android XML, he, branch main)')).catch(()=>false);
  check('Android indented quoted values preview without changing stored data',indentedAndroidNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===indentedAndroidBefore);
  if(indentedAndroidNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-indented-quotes-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }

  const androidWrappedBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const androidWrappedResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',true,'strings.xml','<resources><string name="android_utf16">\n  שלום &#32; 😀  \n</string>' +
    '<plurals name="android_utf16_count"><item quantity="one">  פריט\t 😀  </item>' +
    '<item quantity="other">\n  פריטים   😀  \n</item></plurals></resources>');
  const androidWrappedReceipt=await androidWrappedResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('(Android XML, he, branch main)'));
  const androidWrappedNotice=androidWrappedReceipt.status()===201 && await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 0 keys, update 0 translations, 2 unchanged')).catch(()=>false);
  check('Android unquoted line wrapping previews two unchanged values without writes',androidWrappedNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===androidWrappedBefore);
  if(androidWrappedNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-unquoted-whitespace-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const androidSegmentsBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const androidSegmentsResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',true,'strings.xml','<resources><string name="android_utf16">  &quot;שלום&quot;   😀  </string>' +
    '<plurals name="android_utf16_count"><item quantity="one">פריט  "😀"</item>' +
    '<item quantity="other">"פריטים"   "😀"</item></plurals>' +
    '<string name="android_new_segment">New "  quoted  " resource</string></resources>');
  const androidSegmentsReceipt=await androidSegmentsResponse;
  const androidSegmentsBody=await androidSegmentsReceipt.json();
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 1 key, update 1 translation, 2 unchanged'));
  const androidSegmentsNotice=androidSegmentsReceipt.status()===201 && androidSegmentsBody.unchangedSkipped===2 &&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 1 key, update 1 translation, 2 unchanged')).catch(()=>false);
  check('Android quoted segments preview one new and two unchanged values without writes',androidSegmentsNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===androidSegmentsBefore);
  if(androidSegmentsNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-quote-segments-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const androidEscapesBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const androidEscapesResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',true,'strings.xml',String.raw`<resources><string name="android_utf16">שלום\ 😀\</string>` +
    String.raw`<string name="android_escape_one">\ Start</string><string name="android_escape_two">Ready\!</string></resources>`);
  const androidEscapesReceipt=await androidEscapesResponse;
  const androidEscapesBody=await androidEscapesReceipt.json();
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 2 keys, update 2 translations'));
  const androidEscapesNotice=androidEscapesReceipt.status()===201 && androidEscapesBody.unchangedSkipped===1 &&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 2 keys, update 2 translations, 1 unchanged')).catch(()=>false);
  check('Android literal escapes preview one unchanged and two new values without writes',androidEscapesNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===androidEscapesBefore);
  if(androidEscapesNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-literal-escapes-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const androidTypedBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const androidTypedResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',true,'strings.xml','<resources><item type="string" name="android_utf16">שלום 😀</item>' +
    '<item type="string" name="android_typed">New typed text</item><item type="string" name="android_typed_blank"/>' +
    '<item type="string" name="android_typed_private" translatable="false">Internal</item>' +
    '<item type="color" name="accent">#000000</item></resources>');
  const androidTypedReceipt=await androidTypedResponse;
  const androidTypedBody=await androidTypedReceipt.json();
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('unit marked do not translate would be skipped'));
  const androidTypedNotice=androidTypedReceipt.status()===201 && androidTypedBody.unchangedSkipped===1 && androidTypedBody.nonTranslatableSkipped===1 &&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 2 keys, update 2 translations, 1 unchanged')).catch(()=>false);
  check('Android typed string items preview new and unchanged translations, with a protected skip and no writes',androidTypedNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===androidTypedBefore);
  if(androidTypedNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-typed-strings-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const androidLintPrefixBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const androidLintPrefixResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',true,'strings.xml','<resources xmlns:_tooling="http://schemas.android.com/tools" ' +
    'xmlns:editor.lint="http://schemas.android.com/tools"><string name="android_utf16" _tooling:ignore="MissingTranslation">שלום 😀</string>' +
    '<item type="string" name="android_lint_preview" editor.lint:ignore="TypographyDashes">Ready</item></resources>');
  const androidLintPrefixReceipt=await androidLintPrefixResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 1 key, update 1 translation, 1 unchanged'));
  const androidLintPrefixNotice=androidLintPrefixReceipt.status()===201 &&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 1 key, update 1 translation, 1 unchanged')).catch(()=>false);
  check('Android tools prefixes with underscores and periods preview without changing saved translations',androidLintPrefixNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===androidLintPrefixBefore);
  if(androidLintPrefixNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-lint-prefix-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const localToolsBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const localToolsResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  const localToolsUri='http://schemas.android.com/tools';
  await pickEncodedXml('previewFile',true,'localized-labels.xml',`<resources><string name="android_utf16">שלום 😀</string>` +
    `<string name="android_local_label" xmlns:here="${localToolsUri}" here:ignore="Typos">Ready</string>` +
    `<plurals name="android_local_quantity" xmlns:group="${localToolsUri}"><item quantity="one" group:ignore="Typos">Photo</item>` +
    `<item quantity="other" xmlns:cell="${localToolsUri}" cell:ignore="Typos">Photos</item></plurals>` +
    `<item type="string" name="android_local_held_typed" translatable="false" xmlns:flag="${localToolsUri}" flag:ignore="Typos"/>` +
    `<string name="android_local_held_regular" translatable="false">Internal</string></resources>`);
  const localToolsReceipt=await localToolsResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('2 units marked do not translate would be skipped'));
  const localToolsNotice=localToolsReceipt.status()===201 &&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 2 keys, update 2 translations, 1 unchanged')&&
      e.textContent.includes('2 units marked do not translate would be skipped')).catch(()=>false);
  check('Android locally scoped lint annotations preview two new translations, one unchanged and two protected skips without writes',localToolsNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===localToolsBefore);
  if(localToolsNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-tools-local-scope-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const paddedXmlBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const paddedXmlResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',false,'char-references.xml','<resources>' +
    '<string name="android_utf16">שלום &#x00000000001F600;</string>' +
    '<string name="&#000000000097;ndroid_padding_caption">&#000000000000065; label</string>' +
    '<item type="&#000000000115;tring" name="android_padding_button">Start</item>' +
    '<plurals name="android_padding_count"><item quantity="&#x00000000006F;ther">Many</item></plurals></resources>');
  const paddedXmlReceipt=await paddedXmlResponse;
  const paddedXmlCounts='would create 3 keys, update 3 translations, 1 unchanged';
  await page.waitForFunction(text=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes(text),{},paddedXmlCounts);
  const paddedXmlNotice=paddedXmlReceipt.status()===201 &&
    await page.$eval('.notice',(e,text)=>e.textContent.includes('nothing imported')&&e.textContent.includes(text),paddedXmlCounts).catch(()=>false);
  check('Android UTF-16 XML preview resolves padded decimal and hexadecimal references without writes',paddedXmlNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===paddedXmlBefore);
  if(paddedXmlNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-xml-padded-references-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const androidQuantityBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const androidQuantityResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',true,'strings.xml','<resources><string name="android_utf16">שלום 😀</string>' +
    '<plurals name="android_quantity_preview"><item quantity=" &#9;o&#110;e ">פריט</item>' +
    '<item quantity="&#x6F;ther ">פריטים</item></plurals></resources>');
  const androidQuantityReceipt=await androidQuantityResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 1 key, update 1 translation, 1 unchanged'));
  const androidQuantityNotice=androidQuantityReceipt.status()===201 &&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 1 key, update 1 translation, 1 unchanged')).catch(()=>false);
  check('Android encoded plural quantities preview without changing saved translations',androidQuantityNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===androidQuantityBefore);
  if(androidQuantityNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-quantity-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const paddedTypesBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const paddedTypesResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',true,'strings.xml','<resources>' +
    '<item type=" &#9;str&#105;ng&#13; " name="android_padded_type"><![CDATA[Open & edit]]></item>' +
    '<item type=" string " name="android_padded_empty"/><item type=" string " name="android_padded_label">Ready</item>' +
    '<item type=" string " translatable="false" name="android_padded_internal">Internal</item></resources>');
  const paddedTypesReceipt=await paddedTypesResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 3 keys, update 3 translations'));
  const paddedTypesNotice=paddedTypesReceipt.status()===201 &&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 3 keys, update 3 translations')&&
      e.textContent.includes('1 unit marked do not translate would be skipped')).catch(()=>false);
  check('Android padded item types preview three new strings and one protected skip without writes',paddedTypesNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===paddedTypesBefore);
  if(paddedTypesNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-padded-type-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const flagsBefore=JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const flagsResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/he` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickEncodedXml('previewFile',true,'strings.xml','<resources>' +
    '<string name="android_utf16" translatable=" &#9;FALSE ">Do not overwrite</string>' +
    '<item type="string" name="android_flag_private" translatable=" False "/>' +
    '<plurals name="android_flag_count" translatable=" fals&#101; "><item quantity="other">Internal</item></plurals>' +
    '<string name="android_flag_protected" translatable=" False ">Hold</string>' +
    '<string name="android_flag_active" formatted=" &#9;TR&#85;E ">Ready</string></resources>');
  const flagsReceipt=await flagsResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('4 units marked do not translate would be skipped'));
  const flagsNotice=flagsReceipt.status()===201 &&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 1 key, update 1 translation, 0 unchanged')&&
      e.textContent.includes('4 units marked do not translate would be skipped')).catch(()=>false);
  check('Android boolean flags preview one new key and four protected skips without writes',flagsNotice &&
    JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))))===flagsBefore);
  if(flagsNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-android-boolean-flags-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }
  const androidProtectedText='<resources><string name="android_utf16" translatable="false" formatted="false">Keep original %s %d</string>' +
    '<item type="string" name="android_private_metric" translatable="false" formatted="false">100% off 20% off</item>' +
    '<plurals name="android_private_count" translatable="false"><item quantity="other">Not translated</item></plurals>' +
    '<string name="android_utf16_keep">Ready</string></resources>';
  const protectedState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(endpoint=>call(`${P}/${endpoint}`,null,token))));
  const protectedBefore=await protectedState();
  await pickEncodedXml('previewFile',true,'strings.xml',androidProtectedText);
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('3 units marked do not translate would be skipped'));
  const protectedPreview=await page.$eval('.notice',e=>e.textContent.includes('3 units marked do not translate would be skipped')&&
    e.textContent.includes('would create 1 key, update 1 translation, 0 unchanged')&&e.textContent.includes('nothing imported')&&
    !e.textContent.includes('Keep original')).catch(()=>false);
  check('Android preview counts both nonformatted protected strings and the protected plural without writes',protectedPreview &&
    await protectedState()===protectedBefore);
  if(protectedPreview){
    await page.setViewport({width:390,height:844});
    await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/editor-android-protected-format-preview-mobile.png'});
  }
  await page.setViewport({width:1280,height:900});
  await pickEncodedXml('importFile',true,'strings.xml',androidProtectedText);
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('3 units marked do not translate were skipped'));
  const afterProtectedAndroid=await call(`${P}/export/he?flat=true`,null,token);
  const protectedImported=await page.$eval('.notice',e=>e.textContent.includes('3 units marked do not translate were skipped')&&
    !e.textContent.includes('Keep original')).catch(()=>false);
  check('Android import keeps existing text, saves the writable sibling and never creates protected keys',protectedImported &&
    afterProtectedAndroid.android_utf16==='שלום 😀' && afterProtectedAndroid.android_utf16_keep==='Ready' &&
    !Object.hasOwn(afterProtectedAndroid,'android_private_count')&&!Object.hasOwn(afterProtectedAndroid,'android_private_metric'));
  if(protectedImported){
    await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/editor-android-protected-format-import-desktop.png'});
  }

  await page.select('[name=ioLocale]','en');

  await page.select('[name=ioFormat]','stringsdict');
  await page.select('[name=ioLocale]','he');
  const encodedStringsDict = '<?xml version="1.0" encoding="UTF-16"?><plist version="1.0"><dict><key>stringsdict.utf16</key><dict>' +
    '<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>one</key><string>פריט 😀</string>' +
    '<key>other</key><string>פריטים 😀</string></dict></dict></plist>';
  let sdRequests = 0;
  const sdObserver = req=>{if(req.method()==='POST' && req.url().includes(`/api${P}/import/he`)) sdRequests++;};
  page.on('request',sdObserver);
  await pickEncodedXml('previewFile',false,'Localizable.stringsdict',encodedStringsDict,true);
  await page.waitForFunction(()=>document.querySelector('.error')?.textContent.includes('iOS .stringsdict file is not valid UTF-8 or UTF-16 with a BOM'));
  check('malformed UTF-16 iOS stringsdict reports encoding locally without sending',sdRequests===0 &&
    await page.$eval('.error',e=>e.textContent.includes('Nothing was sent.')));
  await page.setViewport({width:390,height:844});
  await page.$eval('.error',e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-stringsdict-encoding-mobile.png'});
  await page.setViewport({width:1280,height:900});
  await pickEncodedXml('previewFile',false,'Localizable.stringsdict',encodedStringsDict);
  await page.waitForFunction(()=>document.querySelector('.notice')?.textContent.includes('would create 1 key, update 1 translation'));
  check('UTF-16 iOS stringsdict preview does not write plural data',sdRequests===1 &&
    !(await call(`${P}/keys`,null,token)).some(k=>k.name==='stringsdict.utf16'));
  await pickEncodedXml('importFile',true,'Localizable.stringsdict',encodedStringsDict);
  await page.waitForSelector('[aria-label="stringsdict.utf16 in he"]');
  const savedStringsDict = (await call(`${P}/keys`,null,token)).find(k=>k.name==='stringsdict.utf16');
  const sdTranslation = savedStringsDict?.translations.find(t=>t.localeCode==='he');
  check('UTF-16 iOS stringsdict import saves exact Unicode plural forms',sdRequests===2 && savedStringsDict?.isPlural===true &&
    sdTranslation?.pluralForms?.one==='פריט 😀' && sdTranslation?.pluralForms?.other==='פריטים 😀');
  page.off('request',sdObserver);
  await page.setViewport({width:1280,height:1120});
  await page.$eval('.notice',e=>{e.scrollIntoView({block:'start'});window.scrollBy(0,-90);});
  await page.screenshot({path:'/downloads/editor-stringsdict-utf16-import-desktop.png'});
  await page.setViewport({width:1280,height:900});
  await page.select('[name=ioLocale]','en');

  await page.select('[name=ioFormat]', 'ios');
  const iosValue = 'שלום 😀';
  const iosFile = async (picker, little) => page.evaluate(({picker, little, iosValue})=>{
    const text = `"utf16.saved" = "${iosValue}";`;
    const bytes = new Uint8Array(2 + text.length * 2), view = new DataView(bytes.buffer);
    view.setUint16(0, 0xfeff, little);
    for (let i=0;i<text.length;i++) view.setUint16(2+i*2, text.charCodeAt(i), little);
    const input=document.querySelector(`[name=${picker}]`), data=new DataTransfer();
    data.items.add(new File([bytes],'Localizable.strings',{type:'text/plain'}));
    input.files=data.files; input.dispatchEvent(new Event('change',{bubbles:true}));
  }, {picker,little,iosValue});
  const iosBefore = JSON.stringify(await call(`${P}/keys`,null,token));
  await iosFile('previewFile', false);
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.notice')?.textContent.includes('iOS strings'));
  check('UTF-16BE iOS preview shows one real proposed update and does not write',
    await page.$eval('.notice', e=> e.textContent.includes('would create 1 key, update 1 translation')) &&
    JSON.stringify(await call(`${P}/keys`,null,token)) === iosBefore);
  await page.$eval('.notice', e=>e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-ios-utf16-preview.png'});
  await iosFile('importFile', true);
  await page.waitForSelector('[aria-label="utf16.saved in en"]');
  const iosSaved = await call(`${P}/export/en?flat=true`,null,token);
  check('UTF-16LE iOS upload stores the original Unicode without replacement characters', iosSaved['utf16.saved'] === iosValue);

  await page.select('[name=ioFormat]','json');
  await page.evaluate(() => {
    const input = document.querySelector('[name=importFile]'), data = new DataTransfer();
    data.items.add(new File(['{"good.label":"Saved wording","bad.label":12}'], 'partial.json', { type: 'application/json' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.notice'));
  check('actual partial import receipt identifies the failed key and describes the applied work', await page.$eval('.notice', e =>
    e.classList.contains('import-warning') && e.getAttribute('role') === 'status' && e.textContent.includes('Import completed with 1 failed key') && e.textContent.includes('bad.label') && e.textContent.includes('1 translation updated')));
  const partialKeys = await call(`${P}/keys`, null, token);
  check('actual partial import persists only the valid key', partialKeys.some(k => k.name === 'good.label') && !partialKeys.some(k => k.name === 'bad.label'));
  await page.$eval('.notice', e => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({path:'/downloads/editor-partial-import.png'});
  let invalidPosts = 0;
  const countInvalid = req => { if (req.method() === 'POST' && new URL(req.url()).pathname.includes(`/api${P}/import/`)) invalidPosts++; };
  page.on('request', countInvalid);
  for (const picker of ['previewFile', 'importFile']) {
    await page.evaluate(picker => {
      const input = document.querySelector(`[name=${picker}]`), data = new DataTransfer();
      data.items.add(new File(['["array"]'], 'array.json', { type: 'application/json' }));
      input.files = data.files;
      input.dispatchEvent(new Event('change', { bubbles: true }));
    }, picker);
    await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.error'));
    check(`${picker} rejects a JSON array before any request and leaves the grid unlocked`, invalidPosts === 0 &&
      await page.$$eval('.error', nodes => nodes.some(e => e.textContent.includes('Translation JSON must have an object at the top level. Nothing was sent.'))) &&
      await page.$eval('[aria-label="alpha in en"]', e => !e.disabled));
  }
  await page.$$eval('.error', nodes => nodes.find(e => e.textContent.includes('Translation JSON'))?.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-json-root-error.png'});
  for (const [picker,width,size] of [['previewFile',1280,'desktop'],['importFile',390,'mobile']]) {
    await page.setViewport({width,height:900});
    await page.evaluate(picker => {
      const input = document.querySelector(`[name=${picker}]`), data = new DataTransfer();
      data.items.add(new File([String.raw`{"group":{"private-name":"private-value","private-nam\u0065":"different"}}`], 'duplicate.json', {type:'application/json'}));
      input.files = data.files;
      input.dispatchEvent(new Event('change', {bubbles:true}));
    }, picker);
    await page.waitForFunction(() => !document.querySelector('[name=importPending]') && (document.querySelector('.error') || document.querySelector('.notice')));
    const localError = await page.$$eval('.error', nodes => nodes.some(e => {
      if (!e.textContent.includes('duplicate names') || !e.textContent.includes('Nothing was sent.') || /private-(name|value)/.test(e.textContent)) return false;
      e.scrollIntoView({block:'center'});
      const box = e.getBoundingClientRect();
      return box.width > 0 && box.left >= 0 && box.right <= innerWidth;
    }));
    check(`${picker} rejects duplicate JSON locally and keeps the grid editable (${size})`, localError && invalidPosts === 0 &&
      await page.$eval('[aria-label="alpha in en"]', e => !e.disabled));
    await page.screenshot({path:`/downloads/editor-json-duplicate-${size}.png`});
  }
  await page.setViewport({width:1280,height:900});
  await page.evaluate(() => {
    const input = document.querySelector('[name=previewFile]'), data = new DataTransfer();
    data.items.add(new File(['{"broken":"', new Uint8Array([0xc3, 0x28]), '"}'], 'broken.json', { type: 'application/json' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') &&
    (document.querySelector('.error') || document.querySelector('.notice')));
  check('invalid UTF-8 preview sends nothing and leaves the grid editable', invalidPosts === 0 &&
    await page.$$eval('.error', nodes => nodes.some(e => e.textContent.includes('not valid UTF-8'))) &&
    await page.$eval('[aria-label="alpha in en"]', e => !e.disabled));
  await page.$$eval('.error', nodes => nodes.find(e => e.textContent.includes('not valid UTF-8'))?.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-invalid-utf8.png'});
  page.off('request', countInvalid);

  // Synthetic fault injection, not a real server response: a 200 with a
  // malformed receipt must never be rendered as an outcome.
  const keysBeforeMalformed = JSON.stringify(await call(`${P}/keys`, null, token));
  await page.select('[name=ioFormat]', 'json');
  await page.setRequestInterception(true);
  const malformed = req => {
    const url = new URL(req.url());
    if (req.method() === 'POST' && url.pathname.includes(`/api${P}/import/`) && url.searchParams.get('dryRun') === 'true') {
      req.respond({ status: 200, contentType: 'application/json', body: '{}' });
    } else req.continue();
  };
  page.on('request', malformed);
  await page.evaluate(() => {
    const input = document.querySelector('[name=previewFile]'), data = new DataTransfer();
    data.items.add(new File(['{"receipt.guard":"value"}'], 'receipt.json', { type: 'application/json' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.error')?.textContent.includes('Import preview unavailable'));
  check('malformed 200 preview receipt shows fixed unavailability, claims no outcome and leaves keys unchanged',
    await page.$eval('.error', e => e.textContent.includes('Check the file and connection')) &&
    !(await page.$('.notice')) && JSON.stringify(await call(`${P}/keys`, null, token)) === keysBeforeMalformed);
  await page.$eval('.error', e => e.scrollIntoView({ block: 'center' }));
  await page.screenshot({ path: '/downloads/editor-malformed-receipt.png' });
  page.off('request', malformed);
  await page.setRequestInterception(false);
  await page.evaluate(() => {
    const input = document.querySelector('[name=previewFile]'), data = new DataTransfer();
    data.items.add(new File(['{"receipt.guard":"value"}'], 'receipt.json', { type: 'application/json' }));
    input.files = data.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForFunction(() => !document.querySelector('[name=importPending]') && document.querySelector('.notice')?.textContent.includes('nothing imported'));
  check('genuine preview after the guard still shows real counters without changing keys', await page.$eval('.notice', e =>
    e.textContent.includes('would create 1 key, update 1 translation, 0 unchanged')) && !(await page.$('.error')) &&
    JSON.stringify(await call(`${P}/keys`, null, token)) === keysBeforeMalformed);
  let held,imports=0,reads=0;await page.setRequestInterception(true);const holdImport=req=>{const path=new URL(req.url()).pathname;if(req.method()==='POST'&&path.includes(`/api${P}/import/`)){imports++;held=req;return;}if(req.method()==='GET'&&path===`/api${P}/keys`)reads++;req.continue();};page.on('request',holdImport);
  const pick=async(delayed)=>page.evaluate(delayed=>{const input=document.querySelector('[name=importFile]');const data=new DataTransfer();const file=new File(['{"scoped":"value"}'],'scope.json',{type:'application/json'});if(delayed)file.arrayBuffer=()=>new Promise(resolve=>{window.releaseImportRead=()=>resolve(new TextEncoder().encode('{"scoped":"value"}').buffer);});data.items.add(file);input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));},delayed);
  await pick(true);await page.select('[name=ioLocale]','he');await page.evaluate(()=>window.releaseImportRead());await new Promise(r=>setTimeout(r,200));check('scope change while file bytes pending prevents any request',imports===0&&!(await page.$('.import-conflict')));
  await page.select('[name=ioFormat]','csv');await pick(false);await page.waitForSelector('.import-conflict');await page.select('[name=ioLocale]','en');check('scope change clears conflict before it can retarget a write',!(await page.$('.import-conflict'))&&imports===0);
  await page.select('[name=ioFormat]','json');await pick(false);for(let n=0;n<100&&!held;n++)await new Promise(r=>setTimeout(r,20));if(!held)throw new Error('import POST not held');await page.waitForSelector('[name=importPending]');check('pending import shows status and disables both single-file picks',await page.$eval('[name=importFile]',e=>e.disabled)&&await page.$eval('[name=previewFile]',e=>e.disabled));await page.screenshot({path:'/downloads/editor-import-pending.png',fullPage:false});const before=reads;await page.select('[name=ioLocale]','he');await held.continue();await page.waitForFunction(()=>!document.querySelector('[name=importPending]'));const exportedEn=await call(`${P}/export/en`,null,token),exportedHe=await call(`${P}/export/he`,null,token);check('sent import retains original locale and late completion never reloads changed scope',imports===1&&reads===before&&exportedEn.scoped==='value'&&!exportedHe.scoped&&!(await page.$('.notice'))&&await page.$eval('[name=ioLocale]',e=>e.value==='he'));await page.screenshot({path:'/downloads/editor-import-scope-kept.png',fullPage:false});
  // Inject a write-shaped response to a dry-run request without sending it to the API.
  held = null;
  const beforeContradiction = { imports, reads, keys: JSON.stringify(await call(`${P}/keys`,null,token)) };
  await page.evaluate(() => {
    const input = document.querySelector('[name=previewFile]'), data = new DataTransfer();
    data.items.add(new File(['{"receipt.contradiction":"fixture"}'], 'receipt.json', {type:'application/json'}));
    input.files = data.files;
    input.dispatchEvent(new Event('change', {bubbles:true}));
  });
  for (let n = 0; n < 100 && !held; n++) await new Promise(r => setTimeout(r,20));
  if (!held || new URL(held.url()).searchParams.get('dryRun') !== 'true') throw new Error('preview POST not held');
  await held.respond({status:200,contentType:'application/json',body:JSON.stringify({
    keysCreated:1,translationsUpserted:1,unchangedSkipped:0,failed:0,importId:'fixture-run',
  })});
  await page.waitForFunction(() => document.querySelector('.error')?.textContent.includes('Preview result could not be confirmed'));
  check('write-shaped preview receipt never claims no write, preserves grid and makes no follow-up request',
    !await page.$('.notice') && !!await page.$('[name=retryKeys]') &&
    imports === beforeContradiction.imports + 1 && reads === beforeContradiction.reads &&
    JSON.stringify(await call(`${P}/keys`,null,token)) === beforeContradiction.keys);
  await page.$eval('.error', e => e.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-preview-unconfirmed.png'});
  await page.click('[name=retryKeys]');
  await page.waitForFunction(() => !document.querySelector('[name=retryKeys]') && !document.querySelector('[name=importPending]'));
  const targetLocale = await page.$eval('[name=ioLocale]', e => e.value);
  held = null;
  const beforeFalseWrite = { imports, reads, keys: JSON.stringify(await call(`${P}/keys`,null,token)) };
  await pick(false);
  for (let n = 0; n < 100 && !held; n++) await new Promise(r => setTimeout(r,20));
  if (!held || new URL(held.url()).searchParams.has('dryRun')) throw new Error('write POST not held');
  // Fault injection: an upload got a dry-run receipt instead of a write receipt.
  await held.respond({status:200,contentType:'application/json',body:JSON.stringify({
    locale:targetLocale,keysCreated:1,translationsUpserted:1,unchangedSkipped:0,failed:0,dryRun:true,
  })});
  await page.waitForFunction(() => [...document.querySelectorAll('.error')].some(e => e.textContent.includes('Import result could not be confirmed')));
  check('preview receipt cannot confirm a write, preserves grid and makes no follow-up request',
    !await page.$('.notice') && !!await page.$('[name=retryKeys]') &&
    imports === beforeFalseWrite.imports + 1 && reads === beforeFalseWrite.reads &&
    JSON.stringify(await call(`${P}/keys`,null,token)) === beforeFalseWrite.keys);
  await page.$$eval('.error', nodes => nodes.find(e => e.textContent.includes('Import result could not be confirmed'))?.scrollIntoView({block:'center'}));
  await page.screenshot({path:'/downloads/editor-write-unconfirmed.png'});
  page.off('request',holdImport);
  await page.setRequestInterception(false);
  await page.reload({waitUntil:'networkidle0'});
  await page.waitForSelector('[aria-label="alpha in en"]');
  await page.select('[name=ioLocale]','en');
  await page.select('[name=ioFormat]','pot');
  const potBefore = {
    keys:JSON.stringify(await call(`${P}/keys`,null,token)),
    imports:JSON.stringify(await call(`${P}/imports`,null,token)),
    snapshots:JSON.stringify(await call(`${P}/snapshots`,null,token)),
  };
  const pickPot = (picker,text) => page.evaluate(({picker,text}) => {
    const input = document.querySelector(`[name=${picker}]`), data = new DataTransfer();
    data.items.add(new File([text], 'template.pot', {type:'text/plain'}));
    input.files = data.files;
    input.dispatchEvent(new Event('change', {bubbles:true}));
  }, {picker,text});
  for (const [picker,width,size] of [['previewFile',1280,'desktop'],['importFile',390,'mobile']]) {
    await page.setViewport({width,height:900});
    const waiting = page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickPot(picker,'msgid "alpha"\nmsgstr "private fixture translation"\n');
    const rejection = await waiting;
    await page.waitForFunction(()=> !document.querySelector('[name=importPending]') && document.querySelector('.error'));
    const message = await page.$$eval('.error',nodes=>nodes.some(e=> {
      if (!e.textContent.includes('Use PO for translated catalogs') || !e.textContent.includes('No changes were made') || e.textContent.includes('private fixture translation')) return false;
      e.scrollIntoView({block:'center'});
      const bounds=e.getBoundingClientRect();
      return bounds.width>0 && bounds.left>=0 && bounds.right<=innerWidth;
    }));
    check(`POT ${picker} gives fixed guidance after confirmed rejection (${size})`,
      rejection.status()===400 && message && !await page.$('[name=retryKeys]') &&
      await page.$eval('[aria-label="alpha in en"]',e=> !e.disabled && e.value==='Original'));
    await page.screenshot({path:`/downloads/editor-pot-template-error-${size}.png`});
  }
  check('POT template rejection leaves keys, imports and snapshots unchanged',
    JSON.stringify(await call(`${P}/keys`,null,token))===potBefore.keys &&
    JSON.stringify(await call(`${P}/imports`,null,token))===potBefore.imports &&
    JSON.stringify(await call(`${P}/snapshots`,null,token))===potBefore.snapshots);
  await pickPot('previewFile','msgid "alpha"\nmsgstr ""\n');
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]') && document.querySelector('.notice')?.textContent.includes('Preview only'));
  check('corrected blank POT can be previewed without reload', !await page.$('.error'));
  await page.select('[name=ioFormat]', 'yaml');
  const yamlState=async()=>JSON.stringify(await Promise.all(['keys','imports','snapshots'].map(path=>call(`${P}/${path}`,null,token))));
  const beforeYamlRejection=await yamlState();
  const pickYaml=(picker,text)=>page.evaluate(({picker,text})=>{
    const input=document.querySelector(`[name=${picker}]`), data=new DataTransfer();
    data.items.add(new File([text],'catalog.yaml',{type:'text/plain'}));
    input.files=data.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,text});
  for(const [picker,width,size] of [['previewFile',1280,'desktop'],['importFile',390,'mobile']]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickYaml(picker,'---\nen:\n  alpha: private fixture line\n...\n---\nen:\n  another: document\n');
    const rejection=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$$eval('.error',nodes=>nodes.some(e=>{
      if(!e.textContent.includes('No changes were made') || !e.textContent.includes('Use one document with unique keys') || e.textContent.includes('private fixture line'))return false;
      e.scrollIntoView({block:'center'});
      const bounds=e.getBoundingClientRect();
      return bounds.width>0 && bounds.left>=0 && bounds.right<=innerWidth;
    }));
    const guidance=await page.$eval('#yamlImportGuidance',e=>e.textContent.includes('join wrapped lines')).catch(()=>false);
    const code=(await rejection.json().catch(()=>null))?.code;
    check(`YAML ${picker} explains a confirmed rejection without changing the grid (${size})`, rejection.status()===400 && code==='YAML_CATALOG_REJECTED' && fixed && guidance && !await page.$('[name=retryKeys]') && await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled && e.value==='Original'));
    if(fixed)await page.screenshot({path:`/downloads/editor-yaml-catalog-rejection-${size}.png`});
  }
  check('YAML rejection leaves keys, import runs and snapshots unchanged', await yamlState()===beforeYamlRejection);
  // Recover at the same scope, without a forced reload or another write.
  await pickYaml('previewFile','en:\n  alpha: |-\n    corrected first line\n    corrected second line\n');
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  check('corrected literal YAML previews without reload', !await page.$('.error') && await page.$eval('.notice',e=>e.textContent.includes('update 1 translation') && e.textContent.includes('nothing imported')) && await yamlState()===beforeYamlRejection);
  for(const [picker,text,width,height,size] of [
    ['previewFile','%YAML 1.1 # private file fixture\n---\nen:\n  alpha: never preview\n',1280,900,'desktop'],
    ['importFile','%YAML 1.2 # private file fixture\nen:\n  alpha: never import\n',390,844,'mobile'],
  ]){
    await page.setViewport({width,height});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`&&
      (new URL(r.url()).searchParams.get('dryRun')==='true')===(picker==='previewFile'));
    await pickYaml(picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'});const bounds=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('one %YAML 1.2 line before a standalone --- line')&&
        !e.textContent.includes('private file fixture')&&bounds.left>=0&&bounds.right<=innerWidth&&bounds.top>=0&&bounds.bottom<=innerHeight;
    });
    const declaredRejected=response.status()===400&&(await response.json()).code==='YAML_DIRECTIVE_REJECTED'&&fixed&&
      !await page.$('[name=retryKeys]')&&await yamlState()===beforeYamlRejection;
    check(`YAML ${picker} gives fixed declaration guidance without changing stored data (${size})`,declaredRejected);
    if(declaredRejected)await page.screenshot({path:`/downloads/editor-yaml-directive-help-${size}.png`});
  }
  await pickYaml('previewFile','%YAML 1.2\n---\nen:\n  alpha: Corrected text\n  yaml.directive-help: Another string\n');
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  const recoveredDirective=await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 2 translations, 0 unchanged')&&e.textContent.includes('nothing imported')).catch(()=>false);
  check('corrected YAML declaration previews at the same editor scope without a reload or write',recoveredDirective&&await yamlState()===beforeYamlRejection);
  if(recoveredDirective){await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));await page.screenshot({path:'/downloads/editor-yaml-directive-help-corrected.png'});}
  await page.select('[name=ioFormat]','ios');
  const iosBeforeRejected=await yamlState();
  const pickIos=(picker,text)=>page.evaluate(({picker,text})=>{
    const input=document.querySelector(`[name=${picker}]`), data=new DataTransfer();
    data.items.add(new File([text],'Localizable.strings',{type:'text/plain'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,text});
  for(const [picker,text,width,size] of [
    ['previewFile','alpha = "private sample"',1280,'desktop'],
    ['importFile',`alpha = 'private sample'; "alpha" = duplicate;`,390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickIos(picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const message=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'});
      const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('semicolon')&&e.textContent.includes('unique key')&&
        !e.textContent.includes('private sample')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`iOS ${picker} explains confirmed rejection with no forced reload (${size})`,response.status()===400&&
      (await response.json()).code==='IOS_STRINGS_CATALOG_REJECTED'&&message&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===iosBeforeRejected);
    if(message)await page.screenshot({path:`/downloads/editor-ios-strings-rejection-${size}.png`});
  }
  await pickIos('previewFile',`alpha = 'Corrected sample';`);
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  check('corrected iOS .strings previews at the same scope without reload',!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===iosBeforeRejected);
  await page.select('[name=ioFormat]','resx');
  const beforeRejectedResx=await yamlState();
  const pickResx=(picker,text)=>page.evaluate(({picker,text})=>{
    const input=document.querySelector(`[name=${picker}]`),data=new DataTransfer();
    data.items.add(new File([text],'Resources.resx',{type:'application/xml'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,text});
  for(const [picker,text,width,size] of [
    ['previewFile','<root><data name="alpha"><value>private fixture</value></data>',1280,'desktop'],
    ['importFile','<root><data name="alpha"><value>private fixture</value><extra/></data></root>',390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickResx(picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('unique name')&&
        e.textContent.includes('one <value> and an optional plain <comment>')&&e.textContent.includes('Preview the corrected file')&&
        !e.textContent.includes('private fixture')&&box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight;
    });
    const loadedKey=await page.$('[aria-label="alpha in en"]');
    const rejected=await response.json();
    check(`RESX ${picker} explains confirmed rejection and preserves editor state (${size})`,response.status()===400&&
      rejected.code==='RESX_CATALOG_REJECTED'&&rejected.message.includes('one <value> and at most one plain <comment>')&&fixed&&!!loadedKey&&
      await loadedKey.evaluate(e=>!e.disabled&&e.value==='Original')&&!await page.$('[name=retryKeys]')&&await yamlState()===beforeRejectedResx);
    if(fixed)await page.screenshot({path:`/downloads/editor-resx-string-repair-${size}.png`});
  }
  const resxCanRetry=await page.$eval('[name=previewFile]',e=>!e.disabled) && !await page.$('[name=retryKeys]');
  if(resxCanRetry){
    await pickResx('previewFile','<root><data name="alpha"><value>Corrected resource</value><comment>Optional note</comment></data></root>');
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected RESX previews at the same scope without reloading',resxCanRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeRejectedResx);
  const resxWhitespaceFixture=(scope,mode)=>('<root><data name="alpha"><value>Original</value></data>'+
    '<data name="resx_whitespace_sibling"><value>  Private RESX fixture  </value></data></root>').replace(`<${scope}`,`<${scope} xml:space="${mode}"`);
  const beforeResxWhitespace=await yamlState();
  for(const [picker,scope,width,height,size] of [
    ['previewFile','root',1280,900,'desktop'], ['importFile','value',390,844,'mobile'],
  ]){
    await page.setViewport({width,height});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickResx(picker,resxWhitespaceFixture(scope,'private-mode'));
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.error')||document.querySelector('.notice')));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('xml:space')&&e.textContent.includes('"default" or "preserve"')&&
        !e.textContent.includes('private-mode')&&!e.textContent.includes('Private RESX fixture')&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
    }).catch(()=>false);
    check(`RESX ${picker} explains unsupported whitespace without echoing or writing text (${size})`,response.status()===400&&
      (await response.json()).code==='RESX_WHITESPACE_MODE_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&await yamlState()===beforeResxWhitespace);
    if(fixed&&size==='mobile') await page.screenshot({path:'/downloads/editor-resx-whitespace-reject-mobile.png'});
  }
  await page.setViewport({width:1280,height:900});
  await pickResx('previewFile',resxWhitespaceFixture('value','def&#97;ult'));
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.error')||document.querySelector('.notice')));
  const resxModeCorrected=await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 1 translation, 1 unchanged')&&
    e.textContent.includes('nothing imported')).catch(()=>false);
  check('corrected RESX whitespace mode previews normally without reloading or writing',resxModeCorrected&&await yamlState()===beforeResxWhitespace);
  if(resxModeCorrected){
    await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/editor-resx-whitespace-corrected-desktop.png'});
  }
  const beforeResxSchema=await yamlState();
  const resxSchemaResponse=page.waitForResponse(r=>r.request().method()==='POST' && new URL(r.url()).pathname===`/api${P}/import/en` && new URL(r.url()).searchParams.get('dryRun')==='true');
  await pickResx('previewFile','<root xmlns:xs="http://www.w3.org/2001/XMLSchema"><xs:schema><xs:element name="data"/></xs:schema>' +
    '<data name="alpha"><value>New heading</value></data><data name="schema.button"><value>Open</value></data></root>');
  const resxSchemaReceipt=await resxSchemaResponse;
  await page.waitForFunction(()=>document.querySelector('.error') || document.querySelector('.notice')?.textContent.includes('would create 1 key, update 2 translations'));
  const resxSchemaNotice=resxSchemaReceipt.status()===201 && await page.$eval('.notice',e=>e.textContent.includes('nothing imported')&&e.textContent.includes('would create 1 key, update 2 translations')&&e.textContent.includes('(RESX (.NET), en, branch main)')).catch(()=>false);
  check('RESX editor preview accepts an XML Schema prefix on the root without any changes',resxSchemaNotice && await yamlState()===beforeResxSchema);
  if(resxSchemaNotice){
    for(const [size,width,height] of [['desktop',1280,900],['mobile',390,844]]){
      await page.setViewport({width,height});await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
      await page.screenshot({path:`/downloads/editor-resx-schema-prefix-${size}.png`});
    }
    await page.setViewport({width:1280,height:900});
  }

  await page.select('[name=ioFormat]','xliff');
  const beforeMismatch=await yamlState();
  const xliffText=(fileLocale,targetLocale)=>`<xliff version="1.2"><file target-language="${fileLocale}"><body>`+
    `<trans-unit id="alpha"><source>Source</source><target xml:lang="${targetLocale}">Private fixture</target></trans-unit></body></file></xliff>`;
  const pickLocaleXliff=(picker,text)=>page.evaluate(({picker,text})=>{
    const input=document.querySelector(`[name=${picker}]`),data=new DataTransfer();
    data.items.add(new File([text],'Resources.xlf',{type:'application/xml'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,text});
  for(const [picker,text,width,size] of [
    ['previewFile',xliffText('he','he'),1280,'desktop'],
    ['importFile',xliffText('en','he'),390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickLocaleXliff(picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('selected import locale')&&
        e.textContent.includes('target-language')&&e.textContent.includes('xml:lang')&&
        !e.textContent.includes('Private fixture')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`XLIFF ${picker} explains confirmed locale mismatch without reloading (${size})`,response.status()===400&&
      (await response.json()).code==='XLIFF_TARGET_LOCALE_MISMATCH'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeMismatch);
    if(fixed)await page.screenshot({path:`/downloads/editor-xliff-locale-mismatch-${size}.png`});
  }
  const xliffRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(xliffRetry){
    await pickLocaleXliff('previewFile',xliffText('en','EN'));
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected XLIFF locale can be previewed without a reload',xliffRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeMismatch);
  const beforeXliffCatalog=await yamlState();
  const corrected20='<xliff xmlns="urn:oasis:names:tc:xliff:document:2.0" version="2.0" srcLang="en" trgLang="en">'+
    '<file id="one"><unit id="alpha"><segment><source>Source</source><target>Corrected value</target></segment></unit></file></xliff>';
  const multi20=corrected20.replace('</unit>','<segment><source>More</source><target>Private second segment</target></segment></unit>');
  const duplicateXlf='<xliff version="1.2"><file target-language="en"><body>'+Array.from({length:2},()=>
    '<trans-unit id="alpha"><source>Source</source><target>Private catalog value</target></trans-unit>').join('')+'</body></file></xliff>';
  for(const [picker,text,width,size] of [
    ['previewFile',multi20,1280,'desktop'],
    ['importFile',duplicateXlf,390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickLocaleXliff(picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('plain-text XLIFF 1.2 or 2.0')&&
        e.textContent.includes('unique unit IDs')&&e.textContent.includes('one <segment> per <unit>')&&
        e.textContent.includes('keep groups inside <body>')&&e.textContent.includes('Preview the corrected file')&&
        !e.textContent.includes('Private catalog value')&&!e.textContent.includes('Private second segment')&&
        box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight;
    });
    const rejected=await response.json();
    check(`XLIFF ${picker} gives confirmed catalog guidance without reloading (${size})`,response.status()===400&&
      rejected.code==='XLIFF_CATALOG_REJECTED'&&rejected.message.includes('one <segment> per <unit>')&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeXliffCatalog);
    if(fixed)await page.screenshot({path:`/downloads/editor-xliff-catalog-repair-${size}.png`});
  }
  const xliffCatalogRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(xliffCatalogRetry){
    await pickLocaleXliff('previewFile',corrected20);
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected XLIFF catalog can be previewed without a reload',xliffCatalogRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeXliffCatalog);
  const beforeXliffWhitespace=await yamlState();
  const xliffWhitespaceFixture=(scope, mode)=>(`<xliff version="1.2"><file target-language="en"><body>`+
    `<trans-unit id="alpha"><source>Source</source><target>  Original  </target></trans-unit>`+
    `<trans-unit id="xliff_whitespace_sibling"><source>Source</source><target>Private whitespace fixture</target></trans-unit></body></file></xliff>`)
    .replace(`<${scope}`,`<${scope} xml:space="${mode}"`);
  for(const [picker,scope,width,height,size] of [
    ['previewFile','file',1280,900,'desktop'], ['importFile','target',390,844,'mobile'],
  ]){
    await page.setViewport({width,height});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickLocaleXliff(picker,xliffWhitespaceFixture(scope,'private-mode'));
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.error')||document.querySelector('.notice')));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'});const r=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('xml:space')&&e.textContent.includes('"default" or "preserve"')&&
        !e.textContent.includes('private-mode')&&!e.textContent.includes('Private whitespace fixture')&&r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;
    }).catch(()=>false);
    check(`XLIFF ${picker} gives precise guidance without echoing or writing text (${size})`,response.status()===400&&
      (await response.json()).code==='XLIFF_WHITESPACE_MODE_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&await yamlState()===beforeXliffWhitespace);
    if(fixed&&size==='desktop') await page.screenshot({path:'/downloads/editor-xliff-whitespace-reject-desktop.png'});
  }
  await pickLocaleXliff('previewFile',xliffWhitespaceFixture('target','preserv&#101;'));
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.error')||document.querySelector('.notice')));
  const correctedWhitespace=await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 2 translations, 0 unchanged')&&
    e.textContent.includes('nothing imported')).catch(()=>false);
  check('corrected encoded XLIFF whitespace mode can be previewed without a reload or write',correctedWhitespace && await yamlState()===beforeXliffWhitespace);
  if(correctedWhitespace){
    await page.$eval('.notice',e=>e.scrollIntoView({block:'center'}));
    await page.screenshot({path:'/downloads/editor-xliff-whitespace-corrected-mobile.png'});
  }
  await page.select('[name=ioFormat]','stringsdict');
  const beforeSdCatalog=await yamlState();
  const sdEntry=name=>`<key>${name}</key><dict><key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string>`+
    '<key>other</key><string>Private plural fixture</string></dict>';
  const sdWrap=entries=>`<plist version="1.0"><dict>${entries}</dict></plist>`;
  for(const [picker,text,width,size] of [
    ['previewFile',sdWrap(sdEntry('new_plural')).replace('</plist>',''),1280,'desktop'],
    ['importFile',sdWrap(sdEntry('new_plural')+sdEntry('new&#95;plural')),390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickEncodedXml(picker,true,'Localizable.stringsdict',text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('XML plist')&&
        e.textContent.includes('unique keys')&&e.textContent.includes('one plural rule')&&
        !e.textContent.includes('Private plural fixture')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`stringsdict ${picker} explains a confirmed catalog rejection (${size})`,response.status()===400&&
      (await response.json()).code==='IOS_STRINGSDICT_CATALOG_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeSdCatalog);
    if(fixed)await page.screenshot({path:`/downloads/editor-stringsdict-catalog-rejection-${size}.png`});
  }
  const sdCatalogRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(sdCatalogRetry){
    await pickEncodedXml('previewFile',true,'Localizable.stringsdict',sdWrap(sdEntry('new_plural')));
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected stringsdict catalog can be previewed without a reload',sdCatalogRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('create 1 key')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeSdCatalog);
  await page.select('[name=ioFormat]','android');
  const beforeReference=await yamlState();
  const plainAndroid=(text)=>`<resources><string name="alpha">${text}</string></resources>`;
  for(const [picker,text,width,size] of [
    ['previewFile',plainAndroid('@string/private_reference'),1280,'desktop'],
    ['importFile','<resources><plurals name="test_reference"><item quantity="other">?attr/private_reference</item></plurals></resources>',390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickEncodedXml(picker,true,'strings.xml',text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('resource and theme references')&&
        e.textContent.includes('literal @ or ?')&&e.textContent.includes('backslash')&&!e.textContent.includes('private_reference')&&
        box.left>=0&&box.right<=innerWidth;
    });
    check(`Android ${picker} explains a confirmed reference rejection (${size})`,response.status()===400&&
      (await response.json()).code==='ANDROID_XML_REFERENCE_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeReference);
    if(fixed)await page.screenshot({path:`/downloads/editor-android-reference-rejection-${size}.png`});
  }
  const androidRefRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(androidRefRetry){
    await pickEncodedXml('previewFile',true,'strings.xml',plainAndroid(String.raw`\@string/literal`));
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected Android literal reference can be previewed without reloading',androidRefRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeReference);
  const beforeAndroidApostrophe=await yamlState();
  for(const [picker,text,width,size] of [
    ['previewFile',plainAndroid('Private fixture&apos;s text'),1280,'desktop'],
    ['importFile',`<resources><plurals name="hidden"><item quantity="other">Private fixture's plural</item></plurals></resources>`,390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickEncodedXml(picker,true,'strings.xml',text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'});const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('unescaped apostrophe')&&
        e.textContent.includes('backslash')&&e.textContent.includes('double quotes')&&!e.textContent.includes('Private fixture')&&
        box.left>=0&&box.right<=innerWidth;
    }).catch(()=>false);
    check(`Android ${picker} explains an unescaped apostrophe without changes (${size})`,response.status()===400&&
      (await response.json()).code==='ANDROID_XML_APOSTROPHE_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeAndroidApostrophe);
    if(fixed)await page.screenshot({path:`/downloads/editor-android-apostrophe-rejection-${size}.png`});
  }
  const androidApostropheRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(androidApostropheRetry){
    await pickEncodedXml('previewFile',true,'strings.xml',plainAndroid(String.raw`Corrected\&apos;s text`));
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected Android apostrophe can be previewed without reloading',androidApostropheRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeAndroidApostrophe);
  const androidTypedPluralBefore=await yamlState();
  for(const [picker,resource,width,size] of [
    ['previewFile','<item type="plurals" name="hidden">@plurals/private_label</item>',1280,'desktop'],
    ['importFile','<item type="plurals" name="hidden"><item quantity="other">Private styled text</item></item>',390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickEncodedXml(picker,true,'strings.xml',`<resources><string name="alpha">Do not replace</string>${resource}</resources>`);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'});const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('<plurals> directly inside <resources>')&&
        !e.textContent.includes('private_label')&&!e.textContent.includes('Private styled text')&&box.left>=0&&box.right<=innerWidth;
    }).catch(()=>false);
    check(`Android ${picker} rejects typed plurals without accepting sibling values (${size})`,response.status()===400&&
      (await response.json()).code==='ANDROID_XML_CATALOG_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===androidTypedPluralBefore);
    if(fixed)await page.screenshot({path:`/downloads/editor-android-typed-plural-${size}.png`});
  }
  const androidNamespaceBefore=await yamlState();
  for(const [picker,uri,width,size] of [
    ['previewFile','urn:private-namespace',1280,'desktop'],['importFile','urn&#58;private-namespace',390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickEncodedXml(picker,true,'strings.xml',`<resources xmlns="${uri}"><string name="alpha">Never written</string></resources>`);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'});const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('default namespace')&&e.textContent.includes('xmlns:tools')&&
        !e.textContent.includes('private-namespace')&&!e.textContent.includes('Never written')&&box.left>=0&&box.right<=innerWidth;
    }).catch(()=>false);
    check(`Android ${picker} explains an unsupported default namespace without writes (${size})`,response.status()===400&&
      (await response.json()).code==='ANDROID_XML_NAMESPACE_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===androidNamespaceBefore);
    if(fixed)await page.screenshot({path:`/downloads/editor-android-namespace-${size}.png`});
  }
  const androidNamespaceRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(androidNamespaceRetry){
    await pickEncodedXml('previewFile',true,'strings.xml','<resources xmlns="" xmlns:tools="http://schemas.android.com/tools">' +
      '<string name="alpha" tools:ignore="MissingTranslation">Original</string></resources>');
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected Android namespace can be previewed without reloading or changing state',androidNamespaceRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 0 translations, 1 unchanged')&&e.textContent.includes('nothing imported'))&&await yamlState()===androidNamespaceBefore);
  const beforeAndroidCatalog=await yamlState();
  for(const [picker,text,width,size] of [
    ['previewFile','<resources><string name="alpha">Private XML fixture</string>',1280,'desktop'],
    ['importFile','<resources><string name="alpha">Private XML fixture</string><string name="alpha">Duplicate</string></resources>',390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickEncodedXml(picker,true,'strings.xml',text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('unique resource names')&&
        e.textContent.includes('directly inside <resources>')&&!e.textContent.includes('Private XML fixture')&&
        box.left>=0&&box.right<=innerWidth;
    });
    check(`Android ${picker} explains a confirmed XML catalog rejection (${size})`,response.status()===400&&
      (await response.json()).code==='ANDROID_XML_CATALOG_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeAndroidCatalog);
    if(fixed)await page.screenshot({path:`/downloads/editor-android-catalog-rejection-${size}.png`});
  }
  const androidCatalogRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(androidCatalogRetry){
    await pickEncodedXml('previewFile',true,'strings.xml',plainAndroid('Corrected translation'));
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected Android XML catalog can be previewed without a reload',androidCatalogRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeAndroidCatalog);
  await page.select('[name=ioFormat]','arb');
  const beforeArbLocale=await yamlState();
  const pickLocaleArb=(picker,locale)=>page.evaluate(({picker,locale})=>{
    const input=document.querySelector(`[name=${picker}]`),data=new DataTransfer();
    data.items.add(new File([JSON.stringify({'@@locale':locale,alpha:'Private ARB fixture'})],'messages.arb',{type:'application/json'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,locale});
  for(const [picker,locale,width,size] of [
    ['previewFile','not valid',1280,'desktop'],['importFile','he',390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickLocaleArb(picker,locale);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('@@locale')&&
        e.textContent.includes('selected import locale')&&!e.textContent.includes('Private ARB fixture')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`ARB ${picker} explains a confirmed locale rejection (${size})`,response.status()===400&&
      (await response.json()).code==='ARB_LOCALE_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeArbLocale);
    if(fixed)await page.screenshot({path:`/downloads/editor-arb-locale-rejection-${size}.png`});
  }
  const arbLocaleRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(arbLocaleRetry){
    await pickLocaleArb('previewFile','en');
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected ARB locale can be previewed without a reload',arbLocaleRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeArbLocale);
  const beforeArbCatalog=await yamlState();
  const pickRawArb=(picker,text)=>page.evaluate(({picker,text})=>{
    const input=document.querySelector(`[name=${picker}]`),data=new DataTransfer();
    data.items.add(new File([text],'messages.arb',{type:'application/json'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,text});
  for(const [picker,text,width,size] of [
    ['previewFile','{"alpha":{"nested":"Private ARB text"}}',1280,'desktop'],
    ['importFile',String.raw`{"alpha":"Private ARB text","\u0061lpha":"Duplicate"}`,390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickRawArb(picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('JSON object')&&e.textContent.includes('unique names')&&
        !e.textContent.includes('Private ARB text')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`ARB ${picker} explains a confirmed catalog rejection (${size})`,response.status()===400&&
      (await response.json()).code==='ARB_CATALOG_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeArbCatalog);
    if(fixed)await page.screenshot({path:`/downloads/editor-arb-catalog-rejection-${size}.png`});
  }
  const arbCatalogRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(arbCatalogRetry){
    await pickRawArb('previewFile','{"alpha":"Corrected ARB text","@alpha":{"description":"Nested metadata is supported"}}');
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected ARB catalog can be previewed without a reload',arbCatalogRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeArbCatalog);
  await page.select('[name=ioFormat]','csv');
  const beforeCsvCatalog=await yamlState();
  const pickCsvCatalog=(picker,text)=>page.evaluate(({picker,text})=>{
    const input=document.querySelector(`[name=${picker}]`),data=new DataTransfer();
    data.items.add(new File([text],'messages.csv',{type:'text/csv'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,text});
  for(const [picker,text,width,size] of [
    ['previewFile','key,value\nalpha,"Private CSV text\n',1280,'desktop'],
    ['importFile','key,value\nalpha,Private CSV text\n"alpha",Duplicate\n',390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickCsvCatalog(picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('two columns')&&e.textContent.includes('unique keys')&&
        !e.textContent.includes('Private CSV text')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`CSV ${picker} explains a confirmed catalog rejection (${size})`,response.status()===400&&
      (await response.json()).code==='CSV_CATALOG_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeCsvCatalog);
    if(fixed)await page.screenshot({path:`/downloads/editor-csv-catalog-rejection-${size}.png`});
  }
  const csvCatalogRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(csvCatalogRetry){
    await pickCsvCatalog('previewFile','key,value\nalpha,"Corrected, CSV value"\n');
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected CSV catalog can be previewed without a reload',csvCatalogRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeCsvCatalog);
  await page.select('[name=ioFormat]','properties');
  const beforePropertiesCatalog=await yamlState();
  const pickPropertiesCatalog=(picker,text)=>page.evaluate(({picker,text})=>{
    const input=document.querySelector(`[name=${picker}]`),data=new DataTransfer();
    data.items.add(new File([text],'messages.properties',{type:'text/plain'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  },{picker,text});
  for(const [picker,text,width,size] of [
    ['previewFile',String.raw`alpha=Private Properties text \u12Z4`,1280,'desktop'],
    ['importFile',String.raw`alpha=Private Properties text
\u0061lpha=Duplicate`,390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickPropertiesCatalog(picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('four hex digits')&&e.textContent.includes('unique keys')&&
        !e.textContent.includes('Private Properties text')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`Properties ${picker} explains a confirmed catalog rejection (${size})`,response.status()===400&&
      (await response.json()).code==='PROPERTIES_CATALOG_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforePropertiesCatalog);
    if(fixed)await page.screenshot({path:`/downloads/editor-properties-catalog-rejection-${size}.png`});
  }
  const propertiesCatalogRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(propertiesCatalogRetry){
    await pickPropertiesCatalog('previewFile',String.raw`alpha=Corrected \u0061 value`);
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected Properties catalog can be previewed without a reload',propertiesCatalogRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforePropertiesCatalog);
  const beforeGettextCharset=await yamlState();
  const rawGettext=(charset,value)=>String.raw`msgid ""
msgstr ""
"Content-Type: text/plain; charset=${charset}\n"

msgid "alpha"
msgstr "${value}"
`;
  const pickTextCatalog=(format,picker,text)=>page.evaluate(({format,picker,text})=>{
    const input=document.querySelector(`[name=${picker}]`),data=new DataTransfer();
    data.items.add(new File([text],`messages.${format}`,{type:'text/plain'}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}));
  },{format,picker,text});
  for(const [format,picker,value,width,size] of [
    ['po','previewFile','Private gettext wording',1280,'desktop'],
    ['pot','importFile','',390,'mobile'],
  ]){
    await page.select('[name=ioFormat]',format);
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickTextCatalog(format,picker,rawGettext('ISO-8859-1',value));
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      return e.textContent.includes('No changes were made')&&e.textContent.includes('UTF-8')&&e.textContent.includes('charset=UTF-8')&&
        !e.textContent.includes('Private gettext wording')&&!e.textContent.includes('ISO-8859-1')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`Gettext ${format} ${picker} explains a confirmed charset rejection (${size})`,response.status()===400&&
      (await response.json()).code==='GETTEXT_CHARSET_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeGettextCharset);
    if(fixed)await page.screenshot({path:`/downloads/editor-gettext-charset-rejection-${size}.png`});
  }
  const gettextCharsetRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(gettextCharsetRetry){
    await page.select('[name=ioFormat]','po');
    await pickTextCatalog('po','previewFile',rawGettext('UTF-8','Corrected gettext wording'));
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected UTF-8 PO catalog can be previewed without a reload',gettextCharsetRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeGettextCharset);
  const beforeGettextCatalog=await yamlState();
  for(const [format,picker,text,width,size] of [
    ['po','previewFile','msgctxt "Private context"\nmsgid "alpha"\nmsgstr "Private wording"',1280,'desktop'],
    ['pot','importFile','msgid "alpha"\nmsgstr ""\n\nmsgid "al"\n"pha"\nmsgstr ""',390,'mobile'],
  ]){
    await page.select('[name=ioFormat]',format);
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickTextCatalog(format,picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',(e,format)=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      const copy=e.textContent;
      return copy.includes('No changes were made')&&copy.includes('unique msgid')&&copy.includes('msgctxt')&&
        copy.includes(format==='po'?'consecutive':'omit plural entries')&&
        !copy.includes('Private context')&&!copy.includes('Private wording')&&box.left>=0&&box.right<=innerWidth;
    },format);
    check(`Gettext ${format} ${picker} explains a confirmed catalog rejection (${size})`,response.status()===400&&
      (await response.json()).code==='GETTEXT_CATALOG_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeGettextCatalog);
    if(fixed)await page.screenshot({path:`/downloads/editor-gettext-catalog-rejection-${size}.png`});
  }
  const gettextCatalogRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(gettextCatalogRetry){
    await pickTextCatalog('pot','previewFile','msgid "alpha"\nmsgstr ""');
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected POT catalog can be previewed without a reload',gettextCatalogRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('nothing imported'))&&await yamlState()===beforeGettextCatalog);
  await page.select('[name=ioFormat]','po');
  const beforePoPlural=await yamlState();
  const poPluralHeader=String.raw`msgid ""
msgstr ""
"Plural-Forms: nplurals=2; plural=(n != 1);\n"

`;
  const poPluralStem='msgid "private.po.counters"\nmsgid_plural "Private plural label"\nmsgstr[0] "One item"\n';
  const poPluralOther='msgstr[1] "Many items"\n';
  for(const [picker,text,width,size] of [
    ['previewFile',poPluralStem+poPluralOther,1280,'desktop'],
    ['importFile',poPluralHeader+poPluralStem,390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickTextCatalog('po',picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      const copy=e.textContent;
      return copy.includes('No changes were made')&&copy.includes('Plural-Forms')&&copy.includes('nplurals')&&
        !copy.includes('private.po.counters')&&!copy.includes('Private plural label')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`PO ${picker} explains a confirmed plural rejection (${size})`,response.status()===400&&
      (await response.json()).code==='PO_PLURAL_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforePoPlural);
    if(fixed)await page.screenshot({path:`/downloads/editor-po-plural-rejection-${size}.png`});
  }
  const poPluralRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(poPluralRetry){
    await pickTextCatalog('po','previewFile',poPluralHeader+poPluralStem+poPluralOther);
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected PO plurals can be previewed without a reload',poPluralRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforePoPlural);
  const beforeImportText=await yamlState();
  for(const [format,picker,text,width,size] of [
    ['json','previewFile',String.raw`{"alpha":"Private import text\u0000"}`,1280,'desktop'],
    ['properties','importFile',String.raw`alpha=Private import text \uD800`,390,'mobile'],
  ]){
    await page.select('[name=ioFormat]',format);
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickTextCatalog(format,picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      const copy=e.textContent;
      return copy.includes('No changes were made')&&copy.includes('NUL')&&copy.includes('unpaired')&&
        !copy.includes('Private import text')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`${format} ${picker} explains a confirmed invalid-text rejection (${size})`,response.status()===400&&
      (await response.json()).code==='IMPORT_TEXT_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeImportText);
    if(fixed)await page.screenshot({path:`/downloads/editor-import-text-rejection-${size}.png`});
  }
  const importTextRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(importTextRetry){
    await pickTextCatalog('properties','previewFile',String.raw`alpha=Corrected \uD83D\uDE00`);
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected paired Unicode can be previewed without a reload',importTextRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeImportText);
  const beforeXmlChars=await yamlState();
  for(const [format,fileExt,picker,text,width,size] of [
    ['android','xml','previewFile','<resources><string name="alpha">Private XML text \u0001</string></resources>',1280,'desktop'],
    ['resx','resx','importFile','<root><data name="alpha"><value>Private XML text \ufffe</value></data></root>',390,'mobile'],
  ]){
    await page.select('[name=ioFormat]',format);
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickTextCatalog(fileExt,picker,text);
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      const copy=e.textContent;
      return copy.includes('No changes were made')&&copy.includes('XML 1.0')&&copy.includes('control characters')&&
        !copy.includes('Private XML text')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`${format} ${picker} explains a confirmed XML text rejection (${size})`,response.status()===400&&
      (await response.json()).code==='XML_IMPORT_CHARACTERS_REJECTED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeXmlChars);
    if(fixed)await page.screenshot({path:`/downloads/editor-xml-character-rejection-${size}.png`});
  }
  const xmlCharsRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(xmlCharsRetry){
    await pickTextCatalog('resx','previewFile','<root><data name="alpha"><value>Corrected XML 😀</value></data></root>');
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('corrected XML text can be previewed without a reload',xmlCharsRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeXmlChars);
  await page.select('[name=ioFormat]','json');
  const beforeJsonCollision=await yamlState();
  for(const [picker,payload,width,size] of [
    ['previewFile',{'private.label':'Private fixture',private:{label:'Other'},alpha:'Should not change'},1280,'desktop'],
    ['importFile',{private:{label:'Private fixture'},'private.label':'Other',alpha:'Should not change'},390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickTextCatalog('json',picker,JSON.stringify(payload));
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      const copy=e.textContent;
      return copy.includes('No changes were made')&&copy.includes('dotted')&&copy.includes('nested')&&
        !copy.includes('Private fixture')&&!copy.includes('private.label')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`JSON ${picker} explains a confirmed dotted-key collision (${size})`,response.status()===400&&
      (await response.json()).code==='JSON_IMPORT_KEY_COLLISION'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeJsonCollision);
    if(fixed)await page.screenshot({path:`/downloads/editor-json-key-collision-${size}.png`});
  }
  const jsonCollisionRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(jsonCollisionRetry){
    await pickTextCatalog('json','previewFile',JSON.stringify({private:{label:'Corrected JSON'},'private.sibling':'Distinct dotted key'}));
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('distinct nested and dotted JSON keys can be previewed without a reload',jsonCollisionRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('would create 2 keys, update 2 translations')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeJsonCollision);
  const beforeJsonDepth=await yamlState();
  const jsonAtDepth=(depth)=>{
    let nested={leaf:'Private depth fixture'};
    for(let i=0;i<depth;i++)nested={segment:nested};
    return {...nested,alpha:'Should not change'};
  };
  for(const [picker,depth,width,size] of [
    ['previewFile',101,1280,'desktop'],
    ['importFile',102,390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    const waiting=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
    await pickTextCatalog('json',picker,JSON.stringify(jsonAtDepth(depth)));
    const response=await waiting;
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&document.querySelector('.error'));
    const fixed=await page.$eval('.error',e=>{
      e.scrollIntoView({block:'center'}); const box=e.getBoundingClientRect();
      const copy=e.textContent;
      return copy.includes('No changes were made')&&copy.includes('100')&&copy.includes('dotted')&&
        !copy.includes('Private depth fixture')&&box.left>=0&&box.right<=innerWidth;
    });
    check(`JSON ${picker} explains a confirmed depth rejection (${size})`,response.status()===400&&
      (await response.json()).code==='JSON_IMPORT_DEPTH_EXCEEDED'&&fixed&&!await page.$('[name=retryKeys]')&&
      await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforeJsonDepth);
    if(fixed)await page.screenshot({path:`/downloads/editor-json-depth-rejection-${size}.png`});
  }
  const jsonDepthRetry=await page.$eval('[name=previewFile]',e=>!e.disabled)&&!await page.$('[name=retryKeys]');
  if(jsonDepthRetry){
    await pickTextCatalog('json','previewFile',JSON.stringify({[`${'segment.'.repeat(102)}leaf`]:'Flattened JSON'}));
    await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  }
  check('flattened JSON with a long dotted key can be previewed without a reload',jsonDepthRetry&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforeJsonDepth);
  const beforePreviewScope=await yamlState();
  const previewScopeUpload=JSON.stringify({'scoped.preview.locale':'Preview fixture'});
  for(const [field,value,width,size] of [
    ['locale','Private response locale',1280,'desktop'],['locale',undefined,390,'mobile'],
    ['branch','Private response branch',1280,'desktop'],['branch',undefined,390,'mobile'],
  ]){
    await page.setViewport({width,height:900});
    let previews=0,followUpReads=0;
    const mismatchedPreview=req=>{
      const url=new URL(req.url());
      if(req.method()==='POST'&&url.pathname===`/api${P}/import/en`&&url.searchParams.get('dryRun')==='true'){
        previews++;return req.respond({status:200,contentType:'application/json',body:JSON.stringify({dryRun:true,locale:'en',branch:'main',[field]:value,keysCreated:17,translationsUpserted:17,unchangedSkipped:0,failed:0})});
      }
      if(req.method()==='GET'&&url.pathname===`/api${P}/keys`)followUpReads++;
      return req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request',mismatchedPreview);
    try{
      await pickTextCatalog('json','previewFile',previewScopeUpload);
      await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.error')||document.querySelector('.notice')));
      const fixed=await page.$eval('.error',(e,field)=>{
        e.scrollIntoView({block:'center'});const box=e.getBoundingClientRect();
        return e.textContent.includes(`selected ${field}`)&&!e.textContent.includes('Private response')&&box.left>=0&&box.right<=innerWidth;
      },field).catch(()=>false);
      check(`preview response with ${value?'wrong':'missing'} ${field} hides counts (${size})`,fixed&&!(await page.$('.notice'))&&
        previews===1&&followUpReads===0&&!await page.$('[name=retryKeys]')&&
        await page.$eval('[aria-label="alpha in en"]',e=>!e.disabled&&e.value==='Original')&&await yamlState()===beforePreviewScope);
      if(fixed)await page.screenshot({path:`/downloads/editor-preview-${field}-guard-${size}.png`});
    }finally{
      page.off('request',mismatchedPreview);
      await page.setRequestInterception(false);
    }
  }
  const matchingScope=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
  await pickTextCatalog('json','previewFile',previewScopeUpload);
  const matchingScopeBody=await (await matchingScope).json();
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  check('genuine matching preview reports actual counts after a scope response mismatch',matchingScopeBody.locale==='en'&&matchingScopeBody.branch==='main'&&!await page.$('.error')&&
    await page.$eval('.notice',e=>e.textContent.includes('would create 1 key, update 1 translation')&&e.textContent.includes('nothing imported'))&&await yamlState()===beforePreviewScope);
  const beforeWriteScope=await yamlState();
  const writeScopeUpload=JSON.stringify({'scoped.write.branch':'Write fixture'});
  for(const [branch,width,size] of [['Private response branch',1280,'desktop'],[undefined,390,'mobile']]){
    await page.setViewport({width,height:900});
    let posts=0,reads=0;
    const wrongWriteScope=req=>{
      const url=new URL(req.url());
      if(req.method()==='POST'&&url.pathname===`/api${P}/import/en`&&!url.searchParams.has('dryRun')){
        posts++;return req.respond({status:200,contentType:'application/json',body:JSON.stringify({locale:'en',branch,importId:'synthetic-run',keysCreated:17,translationsUpserted:17,unchangedSkipped:0,failed:0})});
      }
      if(req.method()==='GET'&&url.pathname===`/api${P}/keys`)reads++;
      return req.continue();
    };
    await page.setRequestInterception(true);
    page.on('request',wrongWriteScope);
    try{
      await pickTextCatalog('json','importFile',writeScopeUpload);
      await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.error')||document.querySelector('.notice')));
      const fixed=await page.$$eval('.error',nodes=>{
        const e=nodes.find(node=>node.textContent.includes('Import result could not be confirmed'));
        if(!e)return false;
        e.scrollIntoView({block:'center'});const box=e.getBoundingClientRect();
        return !e.textContent.includes('Private response branch')&&box.left>=0&&box.right<=innerWidth;
      });
      const recoveryKept=fixed&&!(await page.$('.notice'))&&posts===1&&reads===0&&!!await page.$('[name=retryKeys]')&&
        await page.$eval('[aria-label="alpha in en"]',e=>e.value==='Original')&&await yamlState()===beforeWriteScope;
      if(fixed){
        await page.screenshot({path:`/downloads/editor-write-branch-guard-${size}.png`});
        await pickTextCatalog('json','importFile',writeScopeUpload);
        await page.waitForFunction(()=>[...document.querySelectorAll('.error')].some(e=>e.textContent.includes('Import unavailable')));
      }
      check(`write response with ${branch?'wrong':'missing'} branch requires an explicit key refresh (${size})`,recoveryKept&&posts===1&&reads===0);
    }finally{
      page.off('request',wrongWriteScope);
      await page.setRequestInterception(false);
    }
    if(await page.$('[name=retryKeys]')){
      await page.click('[name=retryKeys]');
      await page.waitForFunction(()=>!document.querySelector('[name=retryKeys]')&&!document.querySelector('[name=importFile]').disabled);
    }
  }
  const matchingWrite=page.waitForResponse(r=>r.request().method()==='POST'&&new URL(r.url()).pathname===`/api${P}/import/en`);
  await pickTextCatalog('json','importFile',writeScopeUpload);
  const matchingWriteBody=await (await matchingWrite).json();
  await page.waitForFunction(()=>!document.querySelector('[name=importPending]')&&(document.querySelector('.notice')||document.querySelector('.error')));
  check('new explicit import reports the matching real branch after recovery',matchingWriteBody.locale==='en'&&matchingWriteBody.branch==='main'&&
    !!matchingWriteBody.importId&&!await page.$('.error')&&await page.$eval('.notice',e=>e.textContent.includes('Imported 1 key, 1 translation'))&&
    (await call(`${P}/export/en?flat=true`,null,token))['scoped.write.branch']==='Write fixture');
  check('no import scope runtime errors',!diagnostics.some(d=>/TypeError|Cannot read properties|NG0955/.test(d)));completed=true;process.exitCode=failures?1:0;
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
