import { convertToParamMap } from '@angular/router';
import { EditorComponent } from './editor.component';
const wait=()=>{let resolve!:(v:any)=>void,reject!:(e:Error)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const make=(api:any)=>new EditorComponent(api,{snapshot:{paramMap:{get:()=> 'p'}}} as any);
const project={name:'Current',baseLocale:'he',locales:[]};
const api=()=>({getProject:jest.fn().mockResolvedValue(project),listBranches:jest.fn().mockResolvedValue([{name:'main'}]),listGlossary:jest.fn().mockResolvedValue([]),listKeys:jest.fn().mockResolvedValue([])});
describe('editor project bootstrap',()=>{
 it('publishes project and branches together, then loads keys',async()=>{const branches=wait(),a=api();a.listBranches.mockReturnValue(branches.promise);const c=make(a),p=c.ngOnInit();await Promise.resolve();expect(c.project()).toBeNull();expect(c.projectLoading()).toBe(true);expect(a.listKeys).not.toHaveBeenCalled();branches.resolve([{name:'main'}]);await p;expect(c.project()).toBe(project);expect(c.ioLocale()).toBe('he');expect(c.projectLoading()).toBe(false);expect(c.projectError()).toBe(false);expect(a.listKeys).toHaveBeenCalledTimes(1);});
 for(const method of ['getProject','listBranches'] as const)it(`${method} failure has fixed state and explicit retry`,async()=>{const a=api();a[method].mockRejectedValueOnce(new Error('private detail'));const c=make(a);await c.ngOnInit();expect(c.project()).toBeNull();expect(c.projectError()).toBe(true);expect(c.projectLoading()).toBe(false);expect(c.error()).toBe('');expect(a.listKeys).not.toHaveBeenCalled();await c.loadProject();expect(c.project()).toBe(project);expect(c.projectError()).toBe(false);});
 it('older success cannot settle or replace newer pending bootstrap',async()=>{const old=wait(),fresh=wait(),a=api();a.getProject.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);const c=make(a),p=c.loadProject(),q=c.loadProject();old.resolve({...project,name:'Old'});await p;expect(c.project()).toBeNull();expect(c.projectLoading()).toBe(true);fresh.resolve(project);await q;expect(c.project()).toBe(project);expect(a.listKeys).toHaveBeenCalledTimes(1);});
 it('older failure cannot clear newer ready metadata',async()=>{const old=wait(),a=api();a.getProject.mockReturnValueOnce(old.promise);const c=make(a),p=c.loadProject();await c.loadProject();old.reject(new Error('private'));await p;expect(c.project()).toBe(project);expect(c.projectError()).toBe(false);expect(c.projectLoading()).toBe(false);});
 it('destroy suppresses pending metadata and future retry',async()=>{const old=wait(),a=api();a.getProject.mockReturnValue(old.promise);const c=make(a),p=c.loadProject();c.ngOnDestroy();old.reject(new Error('private'));await p;await c.loadProject();expect(c.projectError()).toBe(false);expect(c.project()).toBeNull();expect(a.getProject).toHaveBeenCalledTimes(1);});
 it('optional glossary failure does not block editor, late results do not cross retry or destroy',async()=>{const old=wait(),fresh=wait(),a=api();a.listGlossary.mockReturnValueOnce(old.promise).mockReturnValueOnce(fresh.promise);const c=make(a);await c.loadProject();await c.loadProject();old.resolve([{term:'stale'}]);await Promise.resolve();expect(c.glossary()).toEqual([]);c.ngOnDestroy();fresh.reject(new Error('private'));await Promise.resolve();await Promise.resolve();expect(c.projectError()).toBe(false);expect(c.glossary()).toEqual([]);});
});


describe('editor linked branch bootstrap',()=>{
 const makeLink=(a:any,branchId:string|string[])=>new EditorComponent(a,{snapshot:{paramMap:convertToParamMap({id:'p'}),queryParamMap:convertToParamMap({branchId})}} as any);
 const branches=[{id:'head',name:'main'},{id:'release-id',name:'release'}];
 it('loads the linked branch directly, never main first',async()=>{
   const a=api();a.listBranches.mockResolvedValue(branches);const c=makeLink(a,'release-id');await c.ngOnInit();
   expect(a.listKeys).toHaveBeenCalledTimes(1);expect(a.listKeys).toHaveBeenCalledWith('p',expect.objectContaining({branch:'release'}));
   expect(c.branch()).toBe('release');expect(c.project()).toBe(project);
 });
 it.each([['deleted'],[''],[['release-id','head']]])('does not load another branch for invalid identity %j',async(id)=>{
   const a=api();a.listBranches.mockResolvedValue(branches);const c=makeLink(a,id);await c.ngOnInit();
   expect(a.listKeys).not.toHaveBeenCalled();expect(c.project()).toBeNull();expect(c.projectLoading()).toBe(false);
 });
});

describe('linked QA key landing',()=>{
 it('uses only the exact key in the current linked grid and suppresses it during reads',async()=>{
   const a=api(),original={id:'exact',name:'release.only',translations:[]},neighbor={id:'neighbor',name:'release.only.more',translations:[]};
   a.listBranches.mockResolvedValue([{id:'branch-id',name:'release'},{id:'main-id',name:'main'}]);
   a.listKeys.mockResolvedValue([neighbor,original]);
   const c=new EditorComponent(a as any,{snapshot:{paramMap:convertToParamMap({id:'p'}),queryParamMap:convertToParamMap({branchId:'branch-id',qaKeyId:'exact'})}} as any);
   const pending=c.ngOnInit();expect(c.linkedQaKey()).toBeUndefined();await pending;
   expect(c.linkedQaKey()).toBe(original);
   const focus=jest.fn(),scrollIntoView=jest.fn(),otherFocus=jest.fn();
   const grid={rows:[{dataset:{linkedQaKey:'neighbor'},focus:otherFocus},{dataset:{linkedQaKey:'exact'},focus,scrollIntoView}]} as any;
   c.jumpToQaKey(grid);expect(focus).toHaveBeenCalledWith({preventScroll:true});expect(scrollIntoView).toHaveBeenCalledTimes(1);expect(otherFocus).not.toHaveBeenCalled();
   c.keysLoading.set(true);expect(c.linkedQaKey()).toBeUndefined();c.keysLoading.set(false);
   c.keys.set([neighbor] as any);expect(c.linkedQaScopeReady()).toBe(true);expect(c.linkedQaKey()).toBeUndefined();
   c.branch.set('main');expect(c.linkedQaScopeReady()).toBe(false);
 });
});
