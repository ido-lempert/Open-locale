import { convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { QaComponent } from './qa.component';
const wait=()=>{let resolve!:(v:any)=>void,reject!:(e:Error)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const make=(api:any)=>new QaComponent({} as any,api);
describe('QA branch scope',()=>{
 it('captures branch and locale and fences older branch result',async()=>{const h=wait(),api={runQa:jest.fn().mockReturnValueOnce(h.promise).mockResolvedValue({issues:[{key:'release'}]})},c=make(api);c.projectId='p';c.locale.set('he');const old=c.fetch();c.branch.set('release');await c.fetch();h.resolve({issues:[{key:'main'}]});await old;expect(api.runQa.mock.calls).toEqual([['p','he','main'],['p','he','release']]);expect(c.issues()[0].key).toBe('release');expect(c.emptyLabel()).toContain('branch release');});
 it('failed branch discovery leaves completed main checks and retry preserves selection/findings without QA read',async()=>{const api={getProject:async()=>({locales:[]}),listBranches:jest.fn().mockRejectedValueOnce(new Error('PRIVATE')).mockResolvedValue([{id:'b',name:'main'}]),runQa:jest.fn().mockResolvedValue({issues:[{key:'main'}]})},c=make(api);await c.loadProject('p');expect(c.branchesError()).toBe(true);expect(c.issues()[0].key).toBe('main');c.locale.set('he');await c.loadBranches();expect(c.branchesError()).toBe(false);expect(c.locale()).toBe('he');expect(api.runQa).toHaveBeenCalledTimes(1);});
 for(const state of ['project','destroy'])it(`${state} fences branch discovery and resets visit to main`,async()=>{const h=wait(),api={getProject:async()=>({locales:[]}),runQa:async()=>({issues:[]}),listBranches:jest.fn().mockReturnValueOnce(h.promise).mockResolvedValue([{id:'new',name:'main'}])},c=make(api);const p=c.loadProject('old');c.branch.set('release');state==='project'?await c.loadProject('new'):c.ngOnDestroy();h.resolve([{id:'old',name:'old'}]);await p;expect(c.branches().some(b=>b.id==='old')).toBe(false);if(state==='project')expect(c.branch()).toBe('main');});
});

describe('retained QA scope options',()=>{
 it('keeps exact branch and locale outside options without rerunning checks',()=>{const api={runQa:jest.fn()},c=make(api);c.branch.set('release');c.locale.set('he');c.branches.set([{name:'main'}] as any);c.targetLocales.set(['fr']);expect(c.branchMissing()).toBe(true);expect(c.localeMissing()).toBe(true);expect(c.branch()).toBe('release');expect(c.locale()).toBe('he');expect(api.runQa).not.toHaveBeenCalled();c.branches.set([{name:'release'}] as any);c.targetLocales.set(['he']);expect(c.branchMissing()).toBe(false);expect(c.localeMissing()).toBe(false);c.locale.set('');expect(c.localeMissing()).toBe(false);});
 it('option refresh restores both while retaining scope and loaded findings',async()=>{const api={listBranches:jest.fn().mockResolvedValue([{name:'release'}]),getProject:jest.fn().mockResolvedValue({baseLocale:'en',locales:[{code:'en'},{code:'he'}]}),runQa:jest.fn()},c=make(api);c.branch.set('release');c.locale.set('he');c.issues.set([{key:'retained'}] as any);await Promise.all([c.loadBranches(),c.loadLocales()]);expect(c.branchMissing()).toBe(false);expect(c.localeMissing()).toBe(false);expect(c.issues()[0].key).toBe('retained');expect(api.runQa).not.toHaveBeenCalled();});
 it('failed option reads keep missing selections and findings',async()=>{const api={listBranches:jest.fn().mockRejectedValue(new Error('PRIVATE')),getProject:jest.fn().mockRejectedValue(new Error('PRIVATE')),runQa:jest.fn()},c=make(api);c.branch.set('release');c.locale.set('he');c.issues.set([{key:'retained'}] as any);await Promise.all([c.loadBranches(),c.loadLocales()]);expect(c.branchMissing()).toBe(true);expect(c.localeMissing()).toBe(true);expect(c.issues()[0].key).toBe('retained');expect(api.runQa).not.toHaveBeenCalled();});
});


describe('QA linked branch',()=>{
  it('waits for branch identity before running checks and never reads main first',async()=>{
    const gate=wait(),api={listBranches:jest.fn().mockReturnValue(gate.promise),getProject:jest.fn().mockResolvedValue({locales:[]}),runQa:jest.fn().mockResolvedValue({issues:[]})};
    const c=make(api),run=(c as any).loadProject('p',['release-id']);
    await Promise.resolve();expect(api.runQa).not.toHaveBeenCalled();
    gate.resolve([{id:'main-id',name:'main'},{id:'release-id',name:'release'}]);await run;
    expect(c.branch()).toBe('release');expect(api.runQa.mock.calls).toEqual([['p',undefined,'release']]);
  });
  it('does not load a mixed scope when Angular emits query and project changes separately',()=>{
    jest.useFakeTimers();
    try {
      const params=new BehaviorSubject(convertToParamMap({id:'old'})),query=new BehaviorSubject(convertToParamMap({branchId:'old-branch'}));
      const c=new QaComponent({paramMap:params,queryParamMap:query} as any,{} as any);
      const load=jest.spyOn(c,'loadProject').mockResolvedValue();c.ngOnInit();jest.runOnlyPendingTimers();
      query.next(convertToParamMap({}));params.next(convertToParamMap({id:'new'}));jest.runOnlyPendingTimers();c.ngOnDestroy();
      expect(load.mock.calls).toEqual([['old',['old-branch']],['new',[]]]);
    } finally { jest.useRealTimers(); }
  });
  it.each([['missing'],[''],[['release-id','main-id']]])('does not run checks for a missing or ambiguous branch ID %j',async(id)=>{
    const api={listBranches:async()=>[{id:'release-id',name:'release'},{id:'main-id',name:'main'}],getProject:async()=>({locales:[]}),runQa:jest.fn().mockResolvedValue({issues:[]})};
    const c=make(api);await (c as any).loadProject('p',typeof id==='string'?[id]:id);
    expect(api.runQa).not.toHaveBeenCalled();expect(c.branch()).toBe('');expect(c.issues()).toEqual([]);
  });
});
