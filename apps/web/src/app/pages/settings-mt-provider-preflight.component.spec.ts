import {SettingsComponent} from './settings.component';
const row={translated:1,skippedExisting:0,skippedNoSource:0};
const make=(api:any={})=>{const c=new SettingsComponent(api,{snapshot:{paramMap:{get:()=> 'p'}}} as any,{} as any);c.branches.set([{id:'main',name:'main'}] as any);c.project.set({baseLocale:'en',locales:[{code:'en'},{code:'he'}]} as any);c.mtLocale.set('he');c.mtProviders.set([{id:'provider',enabled:true},{id:'disabled',enabled:false}] as any);c.mtProviderId.set('provider');c.mtResult.set('Earlier');return {c,api};};
describe('Fill empty exact loaded enabled provider preflight',()=>{
 for(const raw of ['','gone','PROVIDER',' provider ','disabled','<img>','x'.repeat(100)])it('unavailable provider keeps full state without effects '+raw.slice(0,8),async()=>{const {c,api}=make({pretranslate:jest.fn()});c.mtProviderId.set(raw);c.error.set('Independent');c.name.set('Other');await c.runPretranslate();expect(c.validMtProvider()).toBe(false);expect(api.pretranslate).not.toHaveBeenCalled();expect([c.mtProviderId(),c.mtResult(),c.error(),c.name()]).toEqual([raw,'Earlier','Independent','Other']);expect(c.busy()).toBe(false);});
 it('empty loaded list keeps raw selection without fallback',async()=>{const {c,api}=make({pretranslate:jest.fn()});c.mtProviders.set([]);await c.runPretranslate();expect(api.pretranslate).not.toHaveBeenCalled();expect(c.mtProviderId()).toBe('provider');});
 it('explicit enabled choice sends exact request',async()=>{const {c,api}=make({pretranslate:jest.fn().mockResolvedValue(row)});c.mtProviderId.set('gone');await c.runPretranslate();c.mtProviderId.set('provider');await c.runPretranslate();expect(api.pretranslate).toHaveBeenCalledTimes(1);expect(api.pretranslate).toHaveBeenCalledWith('p','provider','he','main');expect(c.mtResult()).toContain('1 filled');});
 for(const state of ['busy','destroyed'])it(state+' still refuses enabled provider',async()=>{const {c,api}=make({pretranslate:jest.fn()});if(state==='busy')c.busy.set(true);else c.ngOnDestroy();await c.runPretranslate();expect(api.pretranslate).not.toHaveBeenCalled();});
 for(const choice of ['target','branch'])it('unavailable '+choice+' independently blocks enabled provider',async()=>{const {c,api}=make({pretranslate:jest.fn()});if(choice==='target')c.mtLocale.set('gone');else c.mtBranch.set('gone');await c.runPretranslate();expect(c.validMtProvider()).toBe(true);expect(api.pretranslate).not.toHaveBeenCalled();});
 it('describes glossary fills using the submitted provider even if the selection changes', async () => {
   let complete!: (result: typeof row) => void;
   const pretranslate = jest.fn(() => new Promise<typeof row>(resolve => { complete = resolve; }));
   const {c} = make({pretranslate});
   c.mtProviders.set([{id:'provider',type:'glossary',enabled:true},{id:'other',type:'pseudo',enabled:true}] as any);
   const run = c.runPretranslate();
   c.mtProviderId.set('other');
   complete(row);
   await run;
   expect(pretranslate).toHaveBeenCalledWith('p','provider','he','main');
   expect(c.mtResult()).toContain('source text was copied unchanged');
   expect(c.mtResult()).not.toContain('TEST DATA');
 });
});
