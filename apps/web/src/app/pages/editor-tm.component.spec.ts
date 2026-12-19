import { EditorComponent } from './editor.component';
const key={id:'A'} as any;
const wait=()=>{let resolve!:(v:any)=>void,reject!:(e:Error)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const result=(text:string)=>({suggestions:[{targetText:text,score:1}]});
const make=(api:any)=>{const c=new EditorComponent(api,{snapshot:{paramMap:{get:()=> 'p'}}} as any);c.project.set({baseLocale:'en',locales:[{code:'en'},{code:'he'}]} as any);c.edit(key,'en','Source');return c;};
describe('fresh translation memory selection',()=>{
 for(const failed of [false,true])it(`same cell old ${failed?'error':'success'} cannot replace current read`,async()=>{const old=wait(),fresh=wait(),c=make({suggestTm:jest.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise)});const a=c.onCellFocus(key,'he'),b=c.onCellFocus(key,'he');failed?old.reject(new Error('private')):old.resolve(result('old'));await a;expect(c.tmLoading()).toBe(true);expect(c.tmError()).toBe(false);expect(c.suggestions()).toEqual([]);fresh.resolve(result('new'));await b;expect(c.suggestions()[0].targetText).toBe('new');});
 it('pending read cleared by target or source edit',async()=>{for(const locale of ['he','en']){const old=wait(),c=make({suggestTm:()=>old.promise});const p=c.onCellFocus(key,'he');c.edit(key,locale,'Typed');old.resolve(result('old'));await p;expect(c.suggestions()).toEqual([]);expect(c.suggestFor()).toBeNull();}});
 it('failure retry is fixed and clears old options immediately',async()=>{const api={suggestTm:jest.fn().mockResolvedValueOnce(result('first')).mockRejectedValueOnce(new Error('private')).mockResolvedValueOnce(result('fresh'))},c=make(api);await c.onCellFocus(key,'he');const p=c.onCellFocus(key,'he');expect(c.suggestions()).toEqual([]);await p;expect(c.tmError()).toBe(true);expect(c.error()).toBe('');await c.onCellFocus(key,'he');expect(c.tmError()).toBe(false);expect(c.suggestions()[0].targetText).toBe('fresh');});
 it('only currently offered option applies to unchanged empty target',async()=>{const c=make({suggestTm:async()=>result('pick')});c.save=jest.fn().mockResolvedValue(undefined);await c.onCellFocus(key,'he');await c.applySuggestion(key,'he','not offered');expect(c.save).not.toHaveBeenCalled();await c.applySuggestion(key,'he','pick');expect(c.cell('A','he')().value).toBe('pick');expect(c.save).toHaveBeenCalledTimes(1);expect(c.suggestFor()).toBeNull();});
 it('direct state changes cannot allow stale apply',async()=>{for(const locale of ['en','he']){const c=make({suggestTm:async()=>result('pick')});c.save=jest.fn();await c.onCellFocus(key,'he');c.cell('A',locale).update(x=>({...x,value:'changed'}));await c.applySuggestion(key,'he','pick');expect(c.save).not.toHaveBeenCalled();}});
 it('sends and fences the exact source including surrounding whitespace',async()=>{
   const api={suggestTm:jest.fn().mockResolvedValue(result('pick'))},c=make(api);
   c.edit(key,'en','  Source  ');
   await c.onCellFocus(key,'he');
   expect(api.suggestTm).toHaveBeenCalledWith('p','he','  Source  ');
   c.cell('A','en').update(x=>({...x,value:'Source'}));
   c.save=jest.fn();await c.applySuggestion(key,'he','pick');
   expect(c.save).not.toHaveBeenCalled();
   c.edit(key,'en','  ');
   await c.onCellFocus(key,'he');
   expect(api.suggestTm).toHaveBeenCalledTimes(1);
 });
 it('reload and destroy invalidate pending memory read',async()=>{const old=wait(),api={suggestTm:()=>old.promise,listKeys:async()=>[]},c=make(api);const p=c.onCellFocus(key,'he');await c.reload();c.ngOnDestroy();old.resolve(result('private'));await p;expect(c.suggestions()).toEqual([]);expect(c.suggestFor()).toBeNull();});
});
