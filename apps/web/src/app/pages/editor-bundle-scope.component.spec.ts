import { EditorComponent } from './editor.component';
const wait=()=>{let resolve!:(v:any)=>void,reject!:(e:Error)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const make=(api:any)=>new EditorComponent(api,{snapshot:{paramMap:{get:()=> 'p'}}} as any);
const file={} as File;const pick=()=>({target:{value:'file',files:[file]}} as any);
const result={branch:'main',imported:[{locale:'en',keysCreated:1,translationsUpserted:1,unchangedSkipped:0}],skipped:[{name:'x',reason:'unsupported'}],failedLocales:[{locale:'he',error:'invalid'}]};
const key={id:'k'} as any;
describe('bundle import continuation',()=>{
 it('rejects archives above the API request size limit before upload',async()=>{
   const api={importBundle:jest.fn()},c=make(api);
   await c.bundleFile({target:{value:'file',files:[{size:40*1024*1024+1}]}} as any);
   expect(api.importBundle).not.toHaveBeenCalled();
   expect(c.error()).toContain('Nothing was sent');
   expect(c.keysError()).toBe(false);
 });
 for(const state of ['dirty','plural','saving','unknown','loading','error','bulk','deleting','import'])it(`${state} blocks bundle write`,async()=>{const api={importBundle:jest.fn()},c=make(api),cell=c.cell('k','en');if(state==='dirty')cell.update(x=>({...x,value:'draft'}));if(state==='plural')cell.update(x=>({...x,forms:{one:'draft'}}));if(state==='saving')cell.update(x=>({...x,status:'saving'}));if(state==='unknown')cell.update(x=>({...x,needsReload:true}));if(state==='loading')c.keysLoading.set(true);if(state==='error')c.keysError.set(true);if(state==='bulk')c.bulkReviewPending.set(true);if(state==='deleting')c.keyDeleting.set(['k']);if(state==='import')c.importPending.set(true);await c.bundleFile(pick());expect(api.importBundle).not.toHaveBeenCalled();});
 it('one pending captured write, typed draft retained and partial semantics kept',async()=>{const held=wait(),api={importBundle:jest.fn().mockReturnValue(held.promise),listKeys:jest.fn()},c=make(api);const p=c.bundleFile(pick());await c.bundleFile(pick());expect(api.importBundle).toHaveBeenCalledTimes(1);expect(api.importBundle).toHaveBeenCalledWith('p','json',file,'main');c.edit(key,'en','new draft');held.resolve(result);await p;expect(c.cell('k','en')().value).toBe('new draft');expect(api.listKeys).not.toHaveBeenCalled();expect(c.keysError()).toBe(true);expect(c.notice()).toContain('he failed (invalid)');expect(c.notice()).toContain('not rolled back');expect(c.notice()).toContain('Local values were kept');expect(c.importWritePending()).toBe(false);expect(c.importPending()).toBe(false);});
 for(const change of ['branch','format','locale','reload','destroy'])for(const failed of [false,true])it(`${change} suppresses old ${failed?'failure':'success'}`,async()=>{const held=wait(),api={importBundle:jest.fn().mockReturnValue(held.promise),listKeys:jest.fn().mockResolvedValue([])},c=make(api);const p=c.bundleFile(pick());if(change==='branch')await c.switchBranch('other');if(change==='format')c.onFormatPick('po');if(change==='locale')c.onIoLocalePick('he');if(change==='reload')await c.reload();if(change==='destroy')c.ngOnDestroy();const reads=api.listKeys.mock.calls.length;failed?held.reject(new Error('PRIVATE')):held.resolve(result);await p;expect(api.listKeys).toHaveBeenCalledTimes(reads);expect(c.notice()).toBe('');expect(c.error()).toBe('');});
 it('unknown result fixed and blocks blind replay',async()=>{const api={importBundle:jest.fn().mockRejectedValue(new Error('PRIVATE'))},c=make(api);await c.bundleFile(pick());expect(c.keysError()).toBe(true);expect(c.error()).toContain('Some locales may have changed');expect(c.error()).not.toContain('PRIVATE');await c.bundleFile(pick());expect(api.importBundle).toHaveBeenCalledTimes(1);});
});
