import {SettingsComponent} from './settings.component';
const row={id:'old',branch:'main',version:1,locales:['en'],translations:1};
const make=(api:any={})=>{api.listOtaPublications??=jest.fn().mockResolvedValue([row]);const c=new SettingsComponent(api,{snapshot:{paramMap:{get:()=> 'p'}}} as any,{} as any);c.otaPublishBranches.set([{id:'main',name:'main'},{id:'release',name:'release'}] as any);c.otaPubs.set([row] as any);return {c,api};};
describe('OTA exact loaded publish branch preflight',()=>{
 for(const raw of ['','gone','MAIN',' main ','<img>','x'.repeat(100)])it('missing exact branch keeps full state without effects '+raw.slice(0,8),async()=>{const {c,api}=make({publishOta:jest.fn()});c.otaBranch.set(raw);c.otaNotice.set('Earlier');c.error.set('Independent');c.name.set('Other');c.otaListRefreshNotice.set('Earlier metadata');await c.publishOta();expect(c.otaBranchMissing()).toBe(true);expect(api.publishOta).not.toHaveBeenCalled();expect(api.listOtaPublications).not.toHaveBeenCalled();expect([c.otaBranch(),c.otaNotice(),c.error(),c.name(),c.otaListRefreshNotice()]).toEqual([raw,'Earlier','Independent','Other','Earlier metadata']);expect(c.otaPubs()).toEqual([row]);expect(c.busy()).toBe(false);});
 it('empty loaded list blocks main without fallback',async()=>{const {c,api}=make({publishOta:jest.fn()});c.otaPublishBranches.set([]);await c.publishOta();expect(api.publishOta).not.toHaveBeenCalled();expect(c.otaBranch()).toBe('main');});
 it('explicit loaded selection sends exact branch and refreshes metadata only',async()=>{const {c,api}=make({publishOta:jest.fn().mockResolvedValue({...row,id:'12345678-abcd-4321-8def-1234567890ab',branch:'release'})});c.otaBranch.set('gone');await c.publishOta();c.otaBranch.set('release');await c.publishOta();expect(api.publishOta).toHaveBeenCalledTimes(1);expect(api.publishOta).toHaveBeenCalledWith('p','release');expect(api.listOtaPublications).toHaveBeenCalledTimes(1);expect(c.otaNotice()).toContain('Published release');});
 it('valid request refusal keeps choice and saved list',async()=>{const {c,api}=make({publishOta:jest.fn().mockRejectedValue(new Error('Permission denied'))});await c.publishOta();expect(api.publishOta).toHaveBeenCalledWith('p','main');expect(c.error()).toBe('Permission denied');expect(c.otaPubs()).toEqual([row]);expect(api.listOtaPublications).not.toHaveBeenCalled();});
 for(const state of ['busy','destroyed'])it(state+' still refuses loaded choice',async()=>{const {c,api}=make({publishOta:jest.fn()});if(state==='busy')c.busy.set(true);else c.ngOnDestroy();await c.publishOta();expect(api.publishOta).not.toHaveBeenCalled();});
 it('choice removal keeps raw branch and independent pre-translation choices',()=>{const {c}=make();c.otaBranch.set('release');c.branches.set([{id:'release',name:'release'}] as any);c.otaPublishBranches.set([{id:'main',name:'main'}] as any);expect(c.otaBranchMissing()).toBe(true);expect(c.otaBranch()).toBe('release');expect(c.branches()[0].name).toBe('release');});
});

describe('OTA exact publish receipt links',()=>{
 const id='12345678-abcd-4321-8def-1234567890ab';
 const receipt={id,branch:'release',version:3,locales:['en','he'],translations:2,createdAt:'2026-12-23T09:00:00Z'};
 it('captures the submitted branch and publication pin independently of the list and branch draft',async()=>{
   let resolve!:(value:typeof receipt)=>void;
   const d=new Promise<typeof receipt>(r=>resolve=r),{c,api}=make({publishOta:jest.fn().mockReturnValue(d),listOtaPublications:jest.fn().mockRejectedValue(new Error('PRIVATE'))});
   c.otaBranch.set('release');const pending=c.publishOta();c.otaBranch.set('main');resolve(receipt);await pending;
   expect(c.otaPublishReceipt()).toEqual({projectId:'p',id,branch:'release',version:3,locales:['en','he']});
   expect(c.otaBranch()).toBe('main');expect(c.otaNotice()).toContain('Published release v3');expect(c.error()).toContain('publication list could not be refreshed');
   expect(c.error()).not.toContain('PRIVATE');expect(api.listOtaPublications).toHaveBeenCalledWith('p');
 });
 it.each([{branch:'main'},{id:''},{version:0},{locales:['en','en']},{locales:['en?wrong=value']}])('does not accept a mismatched or malformed receipt: %p',async patch=>{
   const {c,api}=make({publishOta:jest.fn().mockResolvedValue({...receipt,...patch})});c.otaBranch.set('release');await c.publishOta();
   expect(c.otaPublishReceipt()).toBeNull();expect(c.otaNotice()).toBe('');expect(c.error()).toContain('Could not confirm');
   expect(api.publishOta).toHaveBeenCalledTimes(1);expect(api.listOtaPublications).not.toHaveBeenCalled();
 });
 it('does not follow a publish response after departure',async()=>{
   let resolve!:(value:typeof receipt)=>void;
   const d=new Promise<typeof receipt>(r=>resolve=r),{c,api}=make({publishOta:jest.fn().mockReturnValue(d)});
   c.otaBranch.set('release');const pending=c.publishOta();c.ngOnDestroy();resolve(receipt);await pending;
   expect(c.otaPublishReceipt()).toBeNull();expect(api.listOtaPublications).not.toHaveBeenCalled();
 });
});
