import { SettingsComponent } from './settings.component';

const row=(index:number, branch='main', locales=['en','he'])=>({id:`publication-${index}`,branch,version:index,
  locales,translations:5,createdAt:'2026-12-23T10:00:00.000Z'});
const make=()=>{
  const api={listOtaPublications:jest.fn(),publishOta:jest.fn(),getOtaBundle:jest.fn()};
  const c=new SettingsComponent(api as any,{snapshot:{paramMap:{get:()=> 'p'}}} as any,{} as any);
  return {c,api};
};
describe('download loaded OTA publication metadata',()=>{
 let create:PropertyDescriptor|undefined,revoke:PropertyDescriptor|undefined,click:jest.SpyInstance,blob:Blob;
 beforeEach(()=>{
   create=Object.getOwnPropertyDescriptor(URL,'createObjectURL');revoke=Object.getOwnPropertyDescriptor(URL,'revokeObjectURL');
   Object.defineProperty(URL,'createObjectURL',{configurable:true,value:jest.fn((b:Blob)=>{blob=b;return 'blob:metadata';})});
   Object.defineProperty(URL,'revokeObjectURL',{configurable:true,value:jest.fn()});
   click=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});
 });
 afterEach(()=>{click.mockRestore();create?Object.defineProperty(URL,'createObjectURL',create):delete (URL as any).createObjectURL;revoke?Object.defineProperty(URL,'revokeObjectURL',revoke):delete (URL as any).revokeObjectURL;});
 it('downloads exact filtered metadata from every local page and drops unexpected fields',async()=>{
   const {c,api}=make(), expected=Array.from({length:11},(_,i)=>row(i+1));
   c.otaPubs.set([...expected.map(pub=>({...pub,payload:{token:'PRIVATE'}})),row(12,'main',['he']),row(13,'feature')]);
   c.setOtaPublicationFilter('main');c.setOtaPublicationLocaleFilter('en');c.moveOtaPublicationPage(1);c.downloadOtaPublicationMetadata();
   const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
   expect(JSON.parse(text)).toEqual({schemaVersion:1,projectId:'p',scope:'loaded-ota-publication-metadata',filters:{branch:'main',locale:'en'},publications:expected});
   expect(text).not.toContain('PRIVATE');expect(click).toHaveBeenCalledTimes(1);expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:metadata');
   expect(c.otaPublicationPage()).toBe(1);for(const method of Object.values(api))expect(method).not.toHaveBeenCalled();
 });
 it('includes the selected numeric version and only matching rows without expanding the branch or locale',async()=>{
   const {c}=make(), hit=row(2,'feature',['en','he']);
   c.otaPubs.set([row(2),hit,row(3,'feature'),row(1,'feature')]);
   c.setOtaPublicationVersionFilter('2');c.setOtaPublicationFilter('feature');c.setOtaPublicationLocaleFilter('he');
   c.downloadOtaPublicationMetadata();
   const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
   expect(JSON.parse(text)).toEqual({schemaVersion:1,projectId:'p',scope:'loaded-ota-publication-metadata',
     filters:{branch:'feature',locale:'he',version:2},publications:[hit]});
 });
 it('downloads filtered metadata in the selected time order and adds only its selected order',async()=>{
   const {c}=make(), late={...row(1,'feature'),createdAt:'2026-12-21T00:00:00Z'},early={...row(2,'feature'),createdAt:'2026-12-01T00:00:00Z'};
   c.otaPubs.set([late,row(100),early]);c.setOtaPublicationFilter('feature');c.setOtaPublicationOrder('oldest');c.downloadOtaPublicationMetadata();
   const text=await new Promise<string>(r=>{const f=new FileReader();f.onload=()=>r(String(f.result));f.readAsText(blob);});
   expect(JSON.parse(text)).toEqual({schemaVersion:1,projectId:'p',scope:'loaded-ota-publication-metadata',
     filters:{branch:'feature',locale:null},order:'oldest',publications:[early,late]});
 });
 it.each(['empty','refreshing','busy','departed','no matches','bad metadata'])('does not start a download for %s',state=>{
   const {c}=make();if(state!=='empty')c.otaPubs.set([row(1)]);
   if(state==='refreshing')c.otaListRefreshing.set(true);
   if(state==='busy')c.busy.set(true);
   if(state==='departed')c.ngOnDestroy();
   if(state==='no matches'){c.setOtaPublicationFilter('main');c.otaPubs.set([row(2,'feature')]);}
   if(state==='bad metadata')c.otaPubs.set([{...row(1),translations:{private:'data'}} as any]);
   c.downloadOtaPublicationMetadata();expect(URL.createObjectURL).not.toHaveBeenCalled();expect(click).not.toHaveBeenCalled();
 });
 it('uses bounded download failure text and revokes temporary URLs even after a click error',()=>{
   const {c}=make();c.otaPubs.set([row(1)]);click.mockImplementation(()=>{throw new Error('PRIVATE');});
   c.downloadOtaPublicationMetadata();expect(c.otaPublicationDownloadNotice()).toContain('could not be started');
   expect(c.otaPublicationDownloadNotice()).not.toContain('PRIVATE');expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:metadata');
   c.setOtaPublicationFilter('main');expect(c.otaPublicationDownloadNotice()).toBe('');
 });
});
