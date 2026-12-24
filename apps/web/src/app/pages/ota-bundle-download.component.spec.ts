import { OtaBundleComponent } from './ota-bundle.component';
const bundle:any={project:'Slug',branch:'release',locale:'he',version:3,publishedAt:'2026-11-07T00:00:00Z',translations:{key:'=Literal\n"עברית"<b>text</b>',empty:''},secret:'PRIVATE'};
const make=(api:any={getOtaBundle:async()=>bundle})=>new OtaBundleComponent({} as any,api);
describe('loaded retained OTA bundle download',()=>{
 let create:any,revoke:any,click:any,blob:Blob;
 beforeEach(()=>{create=Object.getOwnPropertyDescriptor(URL,'createObjectURL');revoke=Object.getOwnPropertyDescriptor(URL,'revokeObjectURL');Object.defineProperty(URL,'createObjectURL',{configurable:true,value:jest.fn((b:Blob)=>{blob=b;return 'blob:local';})});Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:jest.fn()});click=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});});
 afterEach(()=>{click.mockRestore();create?Object.defineProperty(URL,'createObjectURL',create):delete (URL as any).createObjectURL;revoke?Object.defineProperty(URL,'revokeObjectURL',revoke):delete (URL as any).revokeObjectURL;});
 it('exports all values regardless of search/page and whitelist/pin context with literal JSON',async()=>{const c=make();c.projectId='p';c.publicationId='pin';await c.reload();c.search('missing');c.page.set(99);c.download();const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});const {secret,...safe}=bundle;expect(JSON.parse(text)).toEqual({schemaVersion:1,projectId:'p',publicationId:'pin',scope:'all-loaded-retained-locale-values',bundle:safe});expect(text).not.toContain('PRIVATE');expect(click).toHaveBeenCalledTimes(1);expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');expect(c.downloadNotice()).toContain('does not confirm');});
 it('legacy unpinned context stays explicitly null',async()=>{const c=make();await c.reload();c.download();const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});expect(JSON.parse(text).publicationId).toBeNull();});
 for(const state of ['initial','pending','error','destroyed'])it(`${state} rejects captured download handler`,async()=>{const c=make();if(state!=='initial')await c.reload();if(state==='pending')c.loading.set(true);if(state==='error')c.error.set(true);if(state==='destroyed')c.ngOnDestroy();c.download();expect(URL.createObjectURL).not.toHaveBeenCalled();expect(click).not.toHaveBeenCalled();});
 it('successful empty read exports empty current scope and reread clears feedback/readiness',async()=>{let resolve!:(v:any)=>void;const c=make({getOtaBundle:jest.fn().mockResolvedValueOnce({...bundle,translations:{}}).mockImplementationOnce(()=>new Promise(r=>resolve=r))});await c.reload();expect(c.bundle()).not.toBeNull();c.download();expect(click).toHaveBeenCalledTimes(1);const pending=c.reload();expect(c.bundle()).toBeNull();expect(c.downloadNotice()).toBe('');c.download();expect(click).toHaveBeenCalledTimes(1);resolve({...bundle,translations:{}});await pending;expect(c.bundle()).not.toBeNull();});
 it('download failure is bounded and temporary URL released after click failure',async()=>{const c=make();await c.reload();click.mockImplementation(()=>{throw new Error('PRIVATE');});c.download();expect(c.downloadNotice()).toBe('Download could not be started. Try again from the current locale bundle.');expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');});

 it('exports exact matching names over all pages with no values, forms or raw search text',async()=>{
   const translations=Object.fromEntries([...Array.from({length:51},(_,i)=>['name'+i,'PRIVATE SEARCH PHRASE']),['unmatched','KEEP PRIVATE'],['__proto__','PRIVATE SEARCH PHRASE']]);
   const getOtaBundle=jest.fn().mockResolvedValue({...bundle,translations,pluralForms:{name0:{other:'PRIVATE PLURAL'}}});
   const c=make({getOtaBundle});c.projectId='p';c.publicationId='sample-pin';await c.setIncludePluralForms(true);
   c.setSearchScope('values');c.search('PRIVATE SEARCH PHRASE');c.changePage(1);expect(c.visibleRows()).toHaveLength(2);
   c.downloadMatchingKeys();const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
   expect(JSON.parse(text)).toEqual({schemaVersion:1,scope:'matching-retained-locale-keys',projectId:'p',publicationId:'sample-pin',
     branch:bundle.branch,locale:bundle.locale,version:bundle.version,matchCount:52,loadedKeyCount:53,keys:[...Array.from({length:51},(_,i)=>'name'+i),'__proto__']});
   expect(text).not.toContain('PRIVATE');expect(c.keyExportNotice()).toContain('52 matching keys');expect(getOtaBundle).toHaveBeenCalledTimes(1);
   c.changePage(-1);expect(c.keyExportNotice()).toContain('52 matching keys');c.setValueFilter('empty');expect(c.keyExportNotice()).toBe('');
 });
 it.each(['initial','loading','error','departed','ambiguous','no-matches'])('rejects captured matching-key handler when %s',async state=>{
   const c=make();if(state!=='initial')await c.reload();
   if(state==='loading')c.loading.set(true);if(state==='error')c.error.set(true);if(state==='departed')c.ngOnDestroy();
   if(state==='ambiguous')c.ambiguousLink.set(true);if(state==='no-matches')c.search('definitely no matching key');
   c.downloadMatchingKeys();expect(click).not.toHaveBeenCalled();expect(URL.createObjectURL).not.toHaveBeenCalled();
 });
 it('copies matching literal keys and does not report an old clipboard operation after a reread',async()=>{
   const translations=Object.fromEntries([['__proto__','private value'],['empty','']]);
   const api={getOtaBundle:jest.fn().mockResolvedValue({...bundle,translations})};
   const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
   let finish!:()=>void;const hold=new Promise<void>(resolve=>finish=resolve);
   const write=jest.fn().mockReturnValueOnce(hold).mockRejectedValueOnce(new Error('private clipboard failure'));
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:write}});
   try{
     const c=make(api);await c.reload();c.setSearchScope('values');c.search('private value');
     const pending=c.copyLoadedMatchingKeys();await c.copyLoadedMatchingKeys();
     expect(write).toHaveBeenCalledTimes(1);expect(write).toHaveBeenCalledWith(JSON.stringify(['__proto__']));
     await c.reload();finish();await pending;expect(c.loadedKeysCopyNotice()).toBe('');
     await c.copyLoadedMatchingKeys();expect(c.loadedKeysCopyNotice()).toBe('The browser did not confirm copying. Try downloading the matching keys instead.');
     c.setValueFilter('empty');await c.copyLoadedMatchingKeys();expect(write).toHaveBeenCalledTimes(2);
     expect(c.loadedKeysCopyNotice()).toBe('');expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
   }finally{clipboard?Object.defineProperty(navigator,'clipboard',clipboard):delete (navigator as any).clipboard;}
 });
 it('reports fixed matching-key failure and clears it after scope changes',async()=>{
   const c=make();await c.reload();click.mockImplementation(()=>{throw new Error('PRIVATE');});c.downloadMatchingKeys();
   expect(c.keyExportNotice()).toBe('Matching keys could not be downloaded. Try again from this view.');
   expect(c.downloadNotice()).toBe('');expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');
   c.setSearchScope('keys');expect(c.keyExportNotice()).toBe('');
 });

 describe('current key coverage',()=>{
   it('counts current keys with and without a value in the loaded publication',async()=>{
     const listKeyNames=jest.fn().mockResolvedValue(['key','empty','brand-new']);
     const c=make({getOtaBundle:jest.fn().mockResolvedValue({...bundle,translations:{key:'a',empty:'',gone:'x'}}),listKeyNames});
     c.projectId='p';c.branch='release';await c.reload();await c.checkKeyCoverage();
     expect(listKeyNames).toHaveBeenCalledWith('p','release',expect.any(AbortSignal));
     expect(c.keyCoverageState()).toBe('ready');
     expect(c.keyCoverage()).toEqual({current:3,covered:2,missing:['brand-new'],retired:['gone'],browserCheckedAt:expect.any(String)});
   });
   it('pages through both directional name lists locally and resets on recheck',async()=>{
     const missing=Array.from({length:26},(_,i)=>`key-${i}`);
     const retired=Array.from({length:28},(_,i)=>`retired-${i}`);
     const listKeyNames=jest.fn().mockResolvedValueOnce(['common',...missing]).mockResolvedValueOnce(['common']);
     const getOtaBundle=jest.fn().mockResolvedValue({...bundle,translations:Object.fromEntries(['common',...retired].map(key=>[key,'']))});
     const c=make({getOtaBundle,listKeyNames});await c.reload();await c.checkKeyCoverage();
     expect(c.keyCoverageSide()).toBe('missing');expect(c.visibleKeyCoverageNames()).toEqual(missing.slice(0,25));
     c.moveKeyCoveragePage(1);c.moveKeyCoveragePage(1);expect(c.visibleKeyCoverageNames()).toEqual(missing.slice(25));
     c.selectKeyCoverageSide('retired');expect(c.keyCoveragePage()).toBe(0);
     c.moveKeyCoveragePage(1);expect(c.visibleKeyCoverageNames()).toEqual(retired.slice(25));
     c.search('nothing matches');expect(c.visibleKeyCoverageNames()).toEqual(retired.slice(25));
     expect(listKeyNames).toHaveBeenCalledTimes(1);expect(getOtaBundle).toHaveBeenCalledTimes(1);
     await c.checkKeyCoverage();expect(c.keyCoveragePage()).toBe(0);expect(c.keyCoverageSide()).toBe('retired');
     c.selectKeyCoverageSide('missing');expect(c.keyCoverageSide()).toBe('retired');
     await c.reload();expect(c.visibleKeyCoverageNames()).toEqual([]);expect(c.keyCoveragePage()).toBe(0);
   });
   it('filters both coverage directions literally without changing the checked result',async()=>{
     const additional=Array.from({length:25},(_,i)=>`other${i}`);
     const listKeyNames=jest.fn().mockResolvedValue([...additional,'Cafe\u0301.*','literal']);
     const c=make({getOtaBundle:jest.fn().mockResolvedValue({...bundle,translations:{'CAFÉ-removed':'old','literal':'a'}}),listKeyNames});
     await c.reload();await c.checkKeyCoverage();c.moveKeyCoveragePage(1);
     c.searchKeyCoverage('CAFÉ');expect(c.keyCoveragePage()).toBe(0);expect(c.visibleKeyCoverageNames()).toEqual(['Cafe\u0301.*']);
     c.selectKeyCoverageSide('retired');expect(c.visibleKeyCoverageNames()).toEqual(['CAFÉ-removed']);
     c.searchKeyCoverage('cafe');expect(c.visibleKeyCoverageNames()).toEqual([]);
     c.selectKeyCoverageSide('missing');c.searchKeyCoverage('.*');expect(c.visibleKeyCoverageNames()).toEqual(['Cafe\u0301.*']);
     const input={focus:jest.fn()} as unknown as HTMLInputElement;c.clearKeyCoverageSearch(input);
     expect(input.focus).toHaveBeenCalledTimes(1);expect(c.keyCoveragePageCount()).toBe(2);expect(c.keyCoverage()?.missing).toHaveLength(26);
     c.searchKeyCoverage('literal');expect(listKeyNames).toHaveBeenCalledTimes(1);
     await c.checkKeyCoverage();expect(c.keyCoverageQuery()).toBe('');expect(c.keyCoveragePage()).toBe(0);
   });
   it('downloads the exact coverage context and complete name lists regardless of filters or direction',async()=>{
     const missing=Array.from({length:26},(_,i)=>`missing-${i}`);
     const translations=Object.fromEntries([['confirmed','PRIVATE'],['__proto__','PRIVATE'],['retired','PRIVATE']]);
     const listKeyNames=jest.fn().mockResolvedValue(['confirmed',...missing]);
     const getOtaBundle=jest.fn().mockResolvedValue({...bundle,translations});
     const c=make({getOtaBundle,listKeyNames});c.projectId='p';c.publicationId='pin';await c.reload();
     c.downloadKeyCoverage();expect(click).not.toHaveBeenCalled();
     await c.checkKeyCoverage();c.moveKeyCoveragePage(1);c.selectKeyCoverageSide('retired');c.search('PRIVATE SEARCH');
     c.downloadKeyCoverage();expect(click).toHaveBeenCalledTimes(1);
     const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
     expect(JSON.parse(text)).toEqual({schemaVersion:1,scope:'retained-ota-current-branch-key-coverage',projectId:'p',branch:bundle.branch,locale:bundle.locale,
       publication:{version:bundle.version,publicationId:'pin'},browserCheckedAt:c.keyCoverage()?.browserCheckedAt,counts:{current:27,present:1,missing:26,noLongerOnBranch:2},missingNames:missing,noLongerOnBranchNames:['__proto__','retired']});
     expect(text).not.toContain('PRIVATE');expect(listKeyNames).toHaveBeenCalledTimes(1);expect(getOtaBundle).toHaveBeenCalledTimes(1);
     expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');expect(c.keyCoverageDownloadNotice()).toContain('Download requested');
     await c.reload();c.downloadKeyCoverage();expect(click).toHaveBeenCalledTimes(1);expect(c.keyCoverageDownloadNotice()).toBe('');
   });
   it('allows a zero-difference report and bounds download failures',async()=>{
     const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle),listKeyNames:jest.fn().mockResolvedValue(['key','empty'])});
     await c.reload();await c.checkKeyCoverage();c.downloadKeyCoverage();
     const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
     expect(JSON.parse(text)).toMatchObject({publication:{publicationId:null},missingNames:[],noLongerOnBranchNames:[]});
     click.mockImplementation(()=>{throw new Error('PRIVATE');});c.downloadKeyCoverage();
     expect(c.keyCoverageDownloadNotice()).toBe('Key coverage could not be downloaded. Try again from this view.');
     await c.checkKeyCoverage();expect(c.keyCoverageDownloadNotice()).toBe('');
   });
   it('copies only matching coverage names and suppresses old clipboard feedback',async()=>{
     const translations=Object.fromEntries([['key','RETAINED TEXT'],['__proto__','PRIVATE TRANSLATION']]);
     const listKeyNames=jest.fn().mockResolvedValue(['key','new']);
     const c=make({getOtaBundle:jest.fn().mockResolvedValue({...bundle,translations}),listKeyNames});await c.reload();await c.checkKeyCoverage();
     const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard');
     let resolve!:()=>void;const held=new Promise<void>(r=>resolve=r);
     const writeText=jest.fn().mockReturnValueOnce(held).mockRejectedValueOnce(new Error('PRIVATE FAILURE')).mockResolvedValue(undefined);
     Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText}});
     try{
       const first=c.copyKeyCoverageNames();await c.copyKeyCoverageNames();
       expect(writeText).toHaveBeenCalledTimes(1);expect(writeText).toHaveBeenCalledWith('["new"]');
       c.selectKeyCoverageSide('retired');resolve();await first;expect(c.keyCoverageCopyNotice()).toBe('');
       await c.copyKeyCoverageNames();expect(writeText).toHaveBeenLastCalledWith('["__proto__"]');
       expect(c.keyCoverageCopyNotice()).toMatch(/did not confirm copying/);expect(c.keyCoverageCopyNotice()).not.toContain('PRIVATE');
       c.downloadKeyCoverage();expect(c.keyCoverageCopyNotice()).toBe('');expect(c.keyCoverageDownloadNotice()).toContain('Download requested');
       c.searchKeyCoverage('no match');await c.copyKeyCoverageNames();expect(writeText).toHaveBeenCalledTimes(2);
       c.searchKeyCoverage('proto');await c.copyKeyCoverageNames();expect(writeText).toHaveBeenCalledTimes(3);
       expect(c.keyCoverageCopyNotice()).toContain('1 key name');expect(c.keyCoverageDownloadNotice()).toBe('');
       await c.reload();await c.copyKeyCoverageNames();expect(writeText).toHaveBeenCalledTimes(3);expect(c.keyCoverageCopyNotice()).toBe('');
     }finally{clipboard?Object.defineProperty(navigator,'clipboard',clipboard):delete (navigator as any).clipboard;}
   });
   it('timestamps only current results with the browser time when the name read completes',async()=>{
     jest.useFakeTimers();
     try{
       let resolve!:(names:string[])=>void;
       const listKeyNames=jest.fn().mockResolvedValueOnce(['key']).mockImplementationOnce(()=>new Promise(r=>resolve=r));
       const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle),listKeyNames});await c.reload();
       jest.setSystemTime(new Date('2026-12-24T17:00:00Z'));await c.checkKeyCoverage();
       expect(c.keyCoverage()?.browserCheckedAt).toBe('2026-12-24T17:00:00.000Z');
       const retry=c.checkKeyCoverage();expect(c.keyCoverage()).toBeNull();
       jest.setSystemTime(new Date('2026-12-24T17:01:00Z'));resolve(['key']);await retry;
       expect(c.keyCoverage()?.browserCheckedAt).toBe('2026-12-24T17:01:00.000Z');
       await c.reload();expect(c.keyCoverage()).toBeNull();
     }finally{jest.useRealTimers();}
   });
   it('reports a fixed read failure, keeps the bundle and retries',async()=>{
     const listKeyNames=jest.fn().mockRejectedValueOnce(new Error('PRIVATE')).mockResolvedValueOnce(['key']);
     const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle),listKeyNames});await c.reload();await c.checkKeyCoverage();
     expect(c.keyCoverageState()).toBe('error');expect(c.keyCoverage()).toBeNull();expect(c.bundle()).not.toBeNull();
     await c.checkKeyCoverage();
     expect(c.keyCoverageState()).toBe('ready');expect(c.keyCoverage()).toEqual({current:1,covered:1,missing:[],retired:['empty'],browserCheckedAt:expect.any(String)});
   });
   it('drops a coverage result that arrives after a reread',async()=>{
     let finish!:()=>void;const hold=new Promise<void>(resolve=>finish=resolve);
     const listKeyNames=jest.fn().mockImplementationOnce(async()=>{await hold;return ['key'];});
     const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle),listKeyNames});await c.reload();
     const pending=c.checkKeyCoverage();await c.reload();expect(listKeyNames.mock.calls[0][2].aborted).toBe(true);finish();await pending;
     expect(c.keyCoverageState()).toBe('idle');expect(c.keyCoverage()).toBeNull();
   });
   it('keeps coverage counts through a local search and page change',async()=>{
     const listKeyNames=jest.fn().mockResolvedValue(['key','other']);
     const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle),listKeyNames});await c.reload();await c.checkKeyCoverage();
     c.search('key');c.changePage(1);
     expect(c.keyCoverageState()).toBe('ready');expect(c.keyCoverage()?.covered).toBe(1);expect(listKeyNames).toHaveBeenCalledTimes(1);
   });
   it.each(['initial','loading','error','departed','ambiguous'])('rejects the coverage check when %s',async state=>{
     const listKeyNames=jest.fn().mockResolvedValue(['key']);
     const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle),listKeyNames});
     if(state!=='initial')await c.reload();
     if(state==='loading')c.loading.set(true);if(state==='error')c.error.set(true);if(state==='departed')c.ngOnDestroy();
     if(state==='ambiguous')c.ambiguousLink.set(true);
     await c.checkKeyCoverage();
     expect(listKeyNames).not.toHaveBeenCalled();expect(c.keyCoverageState()).toBe('idle');expect(c.keyCoverage()).toBeNull();
   });
   it('cancels the browser read, restores focus and ignores an old task even after a successful retry',async()=>{
     let resolve!:(names:string[])=>void;
     const listKeyNames=jest.fn().mockImplementationOnce(()=>new Promise(r=>resolve=r)).mockResolvedValueOnce(['key','empty']);
     const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle),listKeyNames});await c.reload();
     const waiting=c.checkKeyCoverage();const oldSignal=listKeyNames.mock.calls[0][2] as AbortSignal;
     const button={focus:jest.fn()} as unknown as HTMLButtonElement;
     c.cancelKeyCoverage(button);expect(oldSignal.aborted).toBe(true);expect(button.focus).toHaveBeenCalledTimes(1);
     expect(c.keyCoverageState()).toBe('canceled');expect(c.keyCoverage()).toBeNull();expect(c.bundle()).not.toBeNull();
     await c.checkKeyCoverage();expect(c.keyCoverageState()).toBe('ready');expect(listKeyNames.mock.calls[1][2].aborted).toBe(false);
     resolve(['old response']);await waiting;expect(c.keyCoverage()?.covered).toBe(2);
   });
   it('guards a duplicate check while the first read is pending',async()=>{
     const listKeyNames=jest.fn().mockImplementation(()=>new Promise(()=>{}));
     const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle),listKeyNames});await c.reload();
     void c.checkKeyCoverage();await c.checkKeyCoverage();
     expect(listKeyNames).toHaveBeenCalledTimes(1);expect(c.keyCoverageState()).toBe('loading');
   });
 });

 const beforePin='00000000-0000-4000-8000-000000000001',afterPin='00000000-0000-4000-8000-000000000002';
 const compareSetup=async()=>{
   const before={...bundle,translations:{stable:'KEEP PRIVATE',old:'PRIVATE OLD'}},names=Array.from({length:26},(_,i)=>`name-${String(i).padStart(2,'0')}`);
   const after={...before,version:4,translations:{stable:'KEEP PRIVATE',...Object.fromEntries(names.map(name=>[name,'PRIVATE NEW']))}};
   const metadata=(id:string,version:number)=>({id,version,branch:before.branch,locales:[before.locale],createdAt:before.publishedAt});
   const api={getOtaBundle:jest.fn().mockResolvedValueOnce(before).mockResolvedValueOnce(after),listOtaPublications:jest.fn().mockResolvedValue([metadata(beforePin,3),metadata(afterPin,4)])};
   const c=make(api);c.visit('p',before.branch,'3',before.locale,beforePin);await Promise.resolve();await c.loadOtherVersions();await c.compareWith(afterPin);
   return {c,names,api};
 };
 it('downloads the complete exact publication locale inventory, independent of local filters',async()=>{
   const getOtaBundle=jest.fn().mockResolvedValue(bundle);
   const listOtaPublications=jest.fn().mockResolvedValueOnce([{id:beforePin,version:bundle.version,branch:bundle.branch,locales:['he','en','he','../excluded'],translations:21,createdAt:bundle.publishedAt}])
     .mockResolvedValueOnce([{id:beforePin,version:bundle.version,branch:bundle.branch,locales:['he'],createdAt:bundle.publishedAt}]);
   const c=make({getOtaBundle,listOtaPublications});c.visit('p',bundle.branch,String(bundle.version),bundle.locale,beforePin);await Promise.resolve();
   c.downloadPublicationLocaleInventory();expect(click).not.toHaveBeenCalled();
   await c.loadOtherVersions();c.setSamePublicationLocaleFilter('no matches');c.search('PRIVATE QUERY');c.downloadPublicationLocaleInventory();
   const read=()=>new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
   expect(JSON.parse(await read())).toEqual({schemaVersion:1,scope:'retained-ota-publication-locale-inventory',projectId:'p',branch:bundle.branch,
     version:bundle.version,publicationId:beforePin,activeLocale:bundle.locale,localeCount:2,locales:['en','he']});
   expect(c.publicationLocaleInventoryNotice()).toContain('Download requested');expect(listOtaPublications).toHaveBeenCalledTimes(1);expect(getOtaBundle).toHaveBeenCalledTimes(1);
   await c.loadOtherVersions();expect(c.publicationLocaleInventoryNotice()).toBe('');c.downloadPublicationLocaleInventory();
   expect(JSON.parse(await read())).toMatchObject({localeCount:1,locales:['he']});
   c.hideOtherVersions();c.downloadPublicationLocaleInventory();expect(click).toHaveBeenCalledTimes(2);
 });
 it('exports totals and exact pins without key names, values, filters or search, even before showing keys',async()=>{
   const {c,api}=await compareSetup();c.downloadComparisonSummary();expect(c.comparisonDetails()).toBe(false);
   const read=()=>new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
   const before=await read();
   expect(JSON.parse(before)).toEqual({schemaVersion:1,scope:'retained-ota-comparison-totals',projectId:'p',branch:'release',locale:'he',
     from:{version:3,publicationId:beforePin},to:{version:4,publicationId:afterPin},comparisonMode:'flat',totalCounts:{added:26,removed:1,changed:0,unchanged:1}});
   c.toggleComparisonDetails();c.setComparisonFilter('added');c.searchComparisonKeys('PRIVATE SEARCH');expect(c.filteredComparisonKeys()).toHaveLength(0);
   c.downloadComparisonSummary();expect(await read()).toBe(before);expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
   expect(c.comparisonSummaryNotice()).toContain('does not confirm');
 });
 it('reverses direction locally and exports swapped pins, counts and kinds without replacing the open bundle',async()=>{
   const {c,names,api}=await compareSetup(),open=c.bundle();c.toggleComparisonDetails();c.setComparisonFilter('added');c.moveComparisonPage(1);
   c.downloadComparisonSummary();expect(c.comparisonSummaryNotice()).not.toBe('');c.reverseComparison();
   expect(c.comparisonSummaryNotice()).toBe('');expect(c.comparisonPage()).toBe(0);expect(c.comparisonFilter()).toBe('added');
   expect(c.filteredComparisonKeys()).toEqual([{key:'old',kind:'added'}]);
   const read=()=>new Promise<any>(r=>{const f=new FileReader();f.onload=()=>r(JSON.parse(String(f.result)));f.readAsText(blob);});
   const pins={from:{version:4,publicationId:afterPin},to:{version:3,publicationId:beforePin}};
   const totalCounts={added:1,removed:26,changed:0,unchanged:1};
   c.downloadComparisonSummary();expect(await read()).toMatchObject({...pins,totalCounts});
   c.setComparisonFilter('removed');c.downloadComparisonKeys();expect(await read()).toMatchObject({...pins,totalCounts,changeType:'removed',matchCount:26,changes:names.map(key=>({key,kind:'removed'}))});
   c.reverseComparison();expect(c.filteredComparisonKeys()).toEqual([{key:'old',kind:'removed'}]);expect(c.bundle()).toBe(open);
   expect(c.publicationId).toBe(beforePin);expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
   c.hideOtherVersions();c.reverseComparison();expect(c.comparisonView()).toBeNull();
 });
 it('rejects comparison totals after pin change and reports only fixed download failure text',async()=>{
   const {c}=await compareSetup();c.publicationId=afterPin;c.downloadComparisonSummary();expect(click).not.toHaveBeenCalled();
   c.publicationId=beforePin;click.mockImplementation(()=>{throw new Error('PRIVATE');});c.downloadComparisonSummary();
   expect(c.comparisonSummaryNotice()).toBe('Comparison totals could not be downloaded. Try again from this view.');
   expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');c.hideOtherVersions();c.downloadComparisonSummary();
   expect(c.comparisonSummaryNotice()).toBe('');expect(click).toHaveBeenCalledTimes(1);
 });
 it('exports all comparison matches across pages, both pins, and no translation data',async()=>{
   const {c,names,api}=await compareSetup();c.downloadComparisonKeys();expect(click).not.toHaveBeenCalled();
   c.toggleComparisonDetails();c.setComparisonFilter('added');c.moveComparisonPage(1);expect(c.visibleComparisonKeys()).toHaveLength(1);
   c.downloadComparisonKeys();const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
   expect(JSON.parse(text)).toEqual({schemaVersion:1,scope:'filtered-retained-ota-comparison-keys',projectId:'p',branch:'release',locale:'he',
     from:{version:3,publicationId:beforePin},to:{version:4,publicationId:afterPin},changeType:'added',
     totalCounts:{added:26,removed:1,changed:0,unchanged:1},matchCount:26,changes:names.map(key=>({key,kind:'added'}))});
   expect(text).not.toContain('PRIVATE');expect(c.comparisonExportNotice()).toContain('26 keys with changes');expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
   c.setComparisonFilter('changed');expect(c.comparisonExportNotice()).toBe('');c.downloadComparisonKeys();expect(click).toHaveBeenCalledTimes(1);
 });
 it('exports only names matching the key query and marks the search without saving the query',async()=>{
   const {c}=await compareSetup();c.toggleComparisonDetails();c.searchComparisonKeys('NAME-25');c.downloadComparisonKeys();
   const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
   expect(JSON.parse(text)).toMatchObject({changeType:'all',keyNameSearch:true,matchCount:1,changes:[{key:'name-25',kind:'added'}]});
   expect(text).not.toContain('NAME-25');expect(c.comparisonExportNotice()).toContain('1 key');
   c.searchComparisonKeys('PRIVATE NEW');expect(c.comparisonExportNotice()).toBe('');c.downloadComparisonKeys();expect(click).toHaveBeenCalledTimes(1);
 });
 it('rejects comparison output after scope replacement and suppresses raw export errors',async()=>{
   const {c}=await compareSetup();c.toggleComparisonDetails();click.mockImplementation(()=>{throw new Error('PRIVATE');});c.downloadComparisonKeys();
   expect(c.comparisonExportNotice()).toBe('Comparison keys could not be downloaded. Try again from this view.');
   expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');c.hideOtherVersions();c.downloadComparisonKeys();
   expect(c.comparisonExportNotice()).toBe('');expect(click).toHaveBeenCalledTimes(1);
 });
});
