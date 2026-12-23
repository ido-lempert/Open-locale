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
 it('reports fixed matching-key failure and clears it after scope changes',async()=>{
   const c=make();await c.reload();click.mockImplementation(()=>{throw new Error('PRIVATE');});c.downloadMatchingKeys();
   expect(c.keyExportNotice()).toBe('Matching keys could not be downloaded. Try again from this view.');
   expect(c.downloadNotice()).toBe('');expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:local');
   c.setSearchScope('keys');expect(c.keyExportNotice()).toBe('');
 });
});
