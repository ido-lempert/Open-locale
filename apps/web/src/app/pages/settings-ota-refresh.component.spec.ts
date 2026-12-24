import {SettingsComponent} from './settings.component';
const row=(id='old')=>({id,version:1,branch:'main',createdAt:'2026-01-01',locales:['en'],translations:1});
const deferred=()=>{let resolve!:(v:any)=>void,reject!:(e:Error)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b;});return {promise,resolve,reject};};
const make=(api:any={})=>{const c=new SettingsComponent(api,{snapshot:{paramMap:{get:()=> 'p'}}} as any,{} as any);c.otaPublishBranches.set([{id:'main',name:'main'} as any]);c.otaPubs.set([row()]);return c;};
describe('read-only OTA retained publication metadata refresh',()=>{
 it('reads metadata only preserving branch receipt other drafts and independent error',async()=>{const api={listOtaPublications:jest.fn().mockResolvedValue([row('new')]),publishOta:jest.fn(),listBranches:jest.fn()},c=make(api);c.otaBranch.set('draft-branch');c.otaNotice.set('Earlier receipt');c.name.set('Other name');c.newRuleName.set('Unsent rule');c.error.set('Independent error');await c.refreshOtaList();expect(api.listOtaPublications).toHaveBeenCalledWith('p');expect(c.otaPubs()[0].id).toBe('new');expect([c.otaBranch(),c.otaNotice(),c.name(),c.newRuleName(),c.error()]).toEqual(['draft-branch','Earlier receipt','Other name','Unsent rule','Independent error']);expect(c.otaListRefreshNotice()).toContain('does not verify');expect(api.publishOta).not.toHaveBeenCalled();expect(api.listBranches).not.toHaveBeenCalled();});
 it('bounded failure retains list then retry accepts empty preserving missing branch selection',async()=>{const api={listOtaPublications:jest.fn().mockRejectedValueOnce(new Error('PRIVATE')).mockResolvedValue([])},c=make(api);c.otaBranch.set('gone');await c.refreshOtaList();expect(c.otaPubs()[0].id).toBe('old');expect(c.otaListRefreshNotice()).toContain('could not be refreshed');expect(c.otaListRefreshNotice()).not.toContain('PRIVATE');await c.refreshOtaList();expect(c.otaPubs()).toEqual([]);expect(c.otaBranch()).toBe('gone');});
 it('pending duplicate refuses while previous list remains',async()=>{const d=deferred(),api={listOtaPublications:jest.fn().mockReturnValue(d.promise)},c=make(api),p=c.refreshOtaList();await c.refreshOtaList();expect(api.listOtaPublications).toHaveBeenCalledTimes(1);expect(c.otaPubs()[0].id).toBe('old');expect(c.otaListRefreshing()).toBe(true);d.resolve([]);await p;expect(c.otaListRefreshing()).toBe(false);});
 for(const state of ['busy','destroyed'])it('refuses captured refresh and publish handlers while '+state,async()=>{const api={listOtaPublications:jest.fn(),publishOta:jest.fn()},c=make(api);if(state==='busy')c.busy.set(true);else c.ngOnDestroy();await c.refreshOtaList();await c.publishOta();expect(api.listOtaPublications).not.toHaveBeenCalled();expect(api.publishOta).not.toHaveBeenCalled();});
 for(const fails of [false,true])it('actual later publish fences old refresh '+(fails?'failure':'success'),async()=>{const d=deferred(),api={listOtaPublications:jest.fn().mockReturnValueOnce(d.promise).mockResolvedValue([row('published')]),publishOta:jest.fn().mockResolvedValue(row('12345678-abcd-4321-8def-1234567890ab'))},c=make(api),p=c.refreshOtaList();await c.publishOta();fails?d.reject(new Error('PRIVATE')):d.resolve([row('stale')]);await p;expect(api.publishOta).toHaveBeenCalledTimes(1);expect(c.otaPubs()[0].id).toBe('published');expect(c.otaListRefreshNotice()).toBe('');expect(c.otaListRefreshing()).toBe(false);});
 for(const state of ['destroy','project'])it(state+' fences pending response',async()=>{const d=deferred(),c=make({listOtaPublications:()=>d.promise}),p=c.refreshOtaList();if(state==='destroy')c.ngOnDestroy();else c.projectId='other';d.resolve([row('stale')]);await p;expect(c.otaPubs()[0].id).toBe('old');expect(c.otaListRefreshNotice()).toBe('');});
});

describe('loaded OTA publication pages',()=>{
 const retained=(count:number)=>Array.from({length:count},(_,i)=>({...row(`pin-${count-i}`),version:count-i}));
 it('pages in loaded order, keeps exact publication identities and performs no requests',()=>{
   const api={listOtaPublications:jest.fn(),publishOta:jest.fn(),getOtaBundle:jest.fn()},c=make(api),list=retained(21);
   c.otaPubs.set(list);c.otaBranch.set('unsent');c.otaNotice.set('receipt');
   expect(c.visibleOtaPublications()).toEqual(list.slice(0,10));
   expect(c.otaPublicationPageCount()).toBe(3);
   c.moveOtaPublicationPage(1);expect(c.visibleOtaPublications()).toEqual(list.slice(10,20));
   c.moveOtaPublicationPage(1);c.moveOtaPublicationPage(1);expect(c.visibleOtaPublications()).toEqual([list[20]]);
   c.ngOnDestroy();c.moveOtaPublicationPage(-1);expect(c.otaPublicationPage()).toBe(2);
   expect([c.otaBranch(),c.otaNotice()]).toEqual(['unsent','receipt']);
   expect(c.otaPubs()).toBe(list);
   for(const method of Object.values(api))expect(method).not.toHaveBeenCalled();
 });
 it('keeps the page on failed or same-sized refresh and clamps it when fewer pages remain',async()=>{
   const api={listOtaPublications:jest.fn().mockRejectedValueOnce(new Error()).mockResolvedValueOnce(retained(21)).mockResolvedValueOnce(retained(11)).mockResolvedValueOnce([])},c=make(api);
   c.otaPubs.set(retained(21));c.moveOtaPublicationPage(1);c.moveOtaPublicationPage(1);
   await c.refreshOtaList();expect(c.otaPublicationPage()).toBe(2);
   await c.refreshOtaList();expect(c.otaPublicationPage()).toBe(2);
   await c.refreshOtaList();expect(c.otaPublicationPage()).toBe(1);expect(c.visibleOtaPublications().map(p=>p.id)).toEqual(['pin-1']);
   await c.refreshOtaList();expect(c.otaPublicationPage()).toBe(0);expect(c.visibleOtaPublications()).toEqual([]);
 });
 it('returns to page one after publishing and loading its updated list',async()=>{
   const next=retained(12),api={listOtaPublications:jest.fn().mockResolvedValue(next),publishOta:jest.fn().mockResolvedValue({...next[0],id:'12345678-abcd-4321-8def-1234567890ab'})},c=make(api);
   c.otaPubs.set(retained(11));c.moveOtaPublicationPage(1);await c.publishOta();
   expect(c.otaPublicationPage()).toBe(0);expect(c.visibleOtaPublications()[0].id).toBe('pin-12');
 });
});

describe('loaded OTA publication branch filter',()=>{
 const on=(branch:string,id:string)=>({...row(id),branch});
 it('filters by exact loaded branch without touching the publish branch, receipt or requests',()=>{
   const api={listOtaPublications:jest.fn(),publishOta:jest.fn(),getOtaBundle:jest.fn()},c=make(api);
   const main=Array.from({length:11},(_,i)=>on('main',`main-${i}`)),feature=on('feature','pinned-feature'),other=on('feature-qa','pinned-qa');
   c.otaPubs.set([feature,other,...main]);c.otaBranch.set('draft-branch');c.otaNotice.set('Prior receipt');c.moveOtaPublicationPage(1);
   expect(c.otaPublicationFilterBranches()).toEqual(['feature','feature-qa','main']);
   c.setOtaPublicationFilter('feature');expect(c.otaPublicationPage()).toBe(0);expect(c.visibleOtaPublications()).toEqual([feature]);
   c.setOtaPublicationFilter('unknown');expect(c.otaPublicationFilter()).toBe('feature');
   c.setOtaPublicationFilter('');expect(c.visibleOtaPublications()).toEqual([feature,other,...main].slice(0,10));
   expect([c.otaBranch(),c.otaNotice()]).toEqual(['draft-branch','Prior receipt']);
   for(const method of Object.values(api))expect(method).not.toHaveBeenCalled();
 });
 it('keeps a filter when its last publication disappears and waits for an explicit clear',async()=>{
   const api={listOtaPublications:jest.fn().mockResolvedValue([row()])},c=make(api);
   c.otaPubs.set([on('feature','f'),row()]);c.setOtaPublicationFilter('feature');await c.refreshOtaList();
   expect(c.otaPublicationFilter()).toBe('feature');expect(c.otaPublicationFilterMissing()).toBe(true);
   expect(c.visibleOtaPublications()).toEqual([]);expect(c.otaPublicationPageCount()).toBe(1);
   c.setOtaPublicationFilter('');expect(c.visibleOtaPublications()).toEqual([row()]);
   expect(api.listOtaPublications).toHaveBeenCalledTimes(1);c.ngOnDestroy();c.setOtaPublicationFilter('main');expect(c.otaPublicationFilter()).toBe('');
 });
});

describe('loaded OTA publication locale filter',()=>{
 it('matches exact locales, intersects with branch, and keeps every locale and pin on the matching row',()=>{
   const api={listOtaPublications:jest.fn(),getOtaBundle:jest.fn(),publishOta:jest.fn()},c=make(api);
   const main={...row('main-pin'),locales:['en','he']},regional={...row('regional-pin'),branch:'campaign',locales:['en-US']};
   const campaign={...row('campaign-pin'),branch:'campaign',locales:['en','he']};
   c.otaPubs.set([campaign,regional,main]);c.otaBranch.set('untouched');c.otaNotice.set('Prior receipt');
   expect(c.otaPublicationFilterLocales()).toEqual(['en','he','en-US']);
   c.setOtaPublicationLocaleFilter('en');expect(c.visibleOtaPublications()).toEqual([campaign,main]);
   c.setOtaPublicationFilter('campaign');expect(c.visibleOtaPublications()).toEqual([campaign]);
   c.setOtaPublicationLocaleFilter('en-US');expect(c.visibleOtaPublications()).toEqual([regional]);
   c.setOtaPublicationFilter('main');expect(c.visibleOtaPublications()).toEqual([]);
   c.setOtaPublicationLocaleFilter('unknown');expect(c.otaPublicationLocaleFilter()).toBe('en-US');
   c.setOtaPublicationLocaleFilter('');expect(c.visibleOtaPublications()).toEqual([main]);
   expect([c.otaBranch(),c.otaNotice()]).toEqual(['untouched','Prior receipt']);for(const method of Object.values(api))expect(method).not.toHaveBeenCalled();
 });
 it('resets the page on explicit filter edits and retains a locale that disappears on refresh',async()=>{
   const loaded=Array.from({length:11},(_,i)=>({...row(`pub-${i}`),locales:['he','en']}));
   const api={listOtaPublications:jest.fn().mockResolvedValue([row()])},c=make(api);
   c.otaPubs.set(loaded);c.moveOtaPublicationPage(1);c.setOtaPublicationLocaleFilter('he');expect(c.otaPublicationPage()).toBe(0);
   await c.refreshOtaList();expect(c.otaPublicationLocaleFilterMissing()).toBe(true);expect(c.visibleOtaPublications()).toEqual([]);
   c.ngOnDestroy();c.setOtaPublicationLocaleFilter('');expect(c.otaPublicationLocaleFilter()).toBe('he');
 });
});


describe('loaded OTA publication version filter',()=>{
 it('matches exact versions across branches then intersects with branch and locale',()=>{
   const api={listOtaPublications:jest.fn(),publishOta:jest.fn(),getOtaBundle:jest.fn()},c=make(api);
   const main={...row('main-pin'),version:1,locales:['en','he']};
   const campaign={...row('campaign-pin'),version:1,branch:'campaign',locales:['he']};
   const ten=Array.from({length:10},(_,i)=>({...row(`main-${i+2}`),version:i+2}));
   const list=[main,campaign,...ten];c.otaPubs.set(list);c.moveOtaPublicationPage(1);c.otaPublicationDownloadNotice.set('Earlier download');
   c.otaBranch.set('draft');c.otaNotice.set('Earlier publish');
   expect(c.otaPublicationFilterVersions()).toEqual(Array.from({length:11},(_,i)=>String(11-i)));
   c.setOtaPublicationVersionFilter('1');expect(c.visibleOtaPublications()).toEqual([main,campaign]);
   expect(c.otaPublicationPage()).toBe(0);expect(c.otaPublicationDownloadNotice()).toBe('');
   for(const invalid of ['01','0','12','v1','1.0'])c.setOtaPublicationVersionFilter(invalid);
   expect(c.otaPublicationVersionFilter()).toBe('1');
   c.setOtaPublicationFilter('campaign');c.setOtaPublicationLocaleFilter('en');expect(c.visibleOtaPublications()).toEqual([]);
   c.setOtaPublicationLocaleFilter('he');expect(c.visibleOtaPublications()).toEqual([campaign]);
   expect([c.otaBranch(),c.otaNotice()]).toEqual(['draft','Earlier publish']);
   for(const method of Object.values(api))expect(method).not.toHaveBeenCalled();
 });
 it('keeps a pruned version selected and never widens from no match until explicitly cleared',async()=>{
   const api={listOtaPublications:jest.fn().mockResolvedValue([row()])},c=make(api);
   c.otaPubs.set([row(),{...row('pruned'),version:2}]);c.setOtaPublicationVersionFilter('2');
   await c.refreshOtaList();expect(c.otaPublicationVersionFilterMissing()).toBe(true);
   expect(c.otaPublicationVersionFilter()).toBe('2');expect(c.visibleOtaPublications()).toEqual([]);
   expect(c.canDownloadOtaPublicationMetadata()).toBe(false);
   c.setOtaPublicationVersionFilter('');expect(c.visibleOtaPublications()).toEqual([row()]);
   c.ngOnDestroy();c.setOtaPublicationVersionFilter('1');expect(c.otaPublicationVersionFilter()).toBe('');
 });
});


describe('loaded OTA publication order',()=>{
 it('orders matched rows by exact instant before paging without mutating the loaded order or pins',()=>{
   const api={listOtaPublications:jest.fn(),publishOta:jest.fn(),getOtaBundle:jest.fn()},c=make(api);
   const p=(id:string,createdAt:string)=>({...row(id),createdAt});
   const older=p('older','2026-12-02T08:00:00.000Z'), newest=p('newest','2026-12-20T09:00:00+02:00');
   const tied=p('tied','2026-12-20T07:00:00.000Z'), missing=p('missing','bad'), zoneless=p('zoneless','2026-12-29T10:00:00');
   const list=[missing,older,newest,tied,zoneless,...Array.from({length:6},(_,i)=>p(`missing-${i}`,''))];
   c.otaPubs.set(list);c.moveOtaPublicationPage(1);c.otaPublicationDownloadNotice.set('Prior download');
   c.setOtaPublicationOrder('newest');expect(c.otaPublicationPage()).toBe(0);expect(c.otaPublicationDownloadNotice()).toBe('');
   expect(c.visibleOtaPublications().slice(0,5)).toEqual([newest,tied,older,missing,zoneless]);
   c.setOtaPublicationOrder('oldest');expect(c.visibleOtaPublications().slice(0,5)).toEqual([older,newest,tied,missing,zoneless]);
   c.setOtaPublicationOrder('unexpected');expect(c.otaPublicationOrder()).toBe('oldest');
   expect(c.otaPubs()).toBe(list);expect(c.otaPublicationTimeLabel(zoneless.createdAt)).toBe('Time unavailable');
   c.setOtaPublicationOrder('loaded');expect(c.visibleOtaPublications()).toEqual(list.slice(0,10));
   for(const method of Object.values(api))expect(method).not.toHaveBeenCalled();
 });
 it('keeps old-to-new order across metadata refresh and changes only the first page when chosen',async()=>{
   const earlier={...row('earlier'),createdAt:'2026-12-02T00:00:00Z'},later={...row('later'),createdAt:'2026-12-03T00:00:00Z'};
   const c=make({listOtaPublications:jest.fn().mockResolvedValue([later,earlier])});
   c.setOtaPublicationOrder('oldest');c.otaBranch.set('draft');c.otaNotice.set('receipt');
   await c.refreshOtaList();expect(c.visibleOtaPublications()).toEqual([earlier,later]);
   expect([c.otaBranch(),c.otaNotice()]).toEqual(['draft','receipt']);c.ngOnDestroy();
   c.setOtaPublicationOrder('loaded');expect(c.otaPublicationOrder()).toBe('oldest');
 });
});


describe('links to an earlier retained OTA release',()=>{
 const valid=(id:number,version:number,branch:string,locales:string[])=>({...row(`00000000-0000-4000-8000-${String(id).padStart(12,'0')}`),version,branch,locales});
 it('uses the nearest lower version for each exact locale and branch even if the earlier rows are filtered out',()=>{
   const c=make(),earliest=valid(1,2,'main',['en','he']),he=valid(2,4,'main',['he']),other=valid(3,5,'other',['en','fr']),current=valid(4,6,'main',['en','he','fr']);
   const loaded=[he,other,current,earliest];c.otaPubs.set(loaded);c.setOtaPublicationVersionFilter('6');c.setOtaPublicationLocaleFilter('fr');
   expect(c.visibleOtaPublications()).toEqual([current]);
   expect(c.otaPredecessorLinks().get(current)).toEqual([{locale:'en',before:earliest},{locale:'he',before:he}]);
   expect(c.otaPredecessorLinks().get(other)).toBeUndefined();expect(c.otaPubs()).toEqual(loaded);
   c.otaPubs.set([other,current,earliest]);expect(c.otaPredecessorLinks().get(current)).toEqual([{locale:'en',before:earliest},{locale:'he',before:earliest}]);
 });
 it('does not create comparison links for ambiguous or malformed branch metadata',()=>{
   const c=make(),first=valid(1,1,'main',['en']),second=valid(2,2,'main',['en']),other=valid(3,1,'other',['en']),other2=valid(4,2,'other',['en']);
   for(const suspect of [valid(5,2,'main',['en']),{...valid(5,3,'main',['en']),id:second.id},{...valid(5,3,'main',['en']),id:'invalid'},valid(5,2.5,'main',['en'])]){
     c.otaPubs.set([first,second,suspect,other,other2]);expect(c.otaPredecessorLinks().get(second)).toBeUndefined();
     expect(c.otaPredecessorLinks().get(other2)).toEqual([{locale:'en',before:other}]);
   }
 });
});


describe('OTA publish receipt comparison links',()=>{
 const pub=(id:number,version:number,branch='main',locales=['en'])=>({...row(`00000000-0000-4000-8000-${String(id).padStart(12,'0')}`),version,branch,locales});
 it('requires the exact receipt pin, branch and version even if another release is present at that version',()=>{
   const c=make(),older=pub(1,1),receipt=pub(2,2),replacement=pub(3,2),other=pub(4,2,'other');
   c.otaPublishReceipt.set({...receipt,projectId:'p'});
   c.otaPubs.set([older,other,replacement]);expect(c.otaReceiptComparison()).toEqual({state:'not-listed'});
   c.otaPubs.set([older,{...receipt,version:3}]);expect(c.otaReceiptComparison()).toEqual({state:'not-listed'});
   c.otaPubs.set([older,{...receipt,branch:'other'}]);expect(c.otaReceiptComparison()).toEqual({state:'not-listed'});
   c.otaPubs.set([older,other,receipt]);c.setOtaPublicationFilter('other');expect(c.otaReceiptComparison()).toEqual({state:'ready',links:[{locale:'en',before:older}]});
   c.otaPubs.set([receipt,other]);expect(c.otaReceiptComparison()).toEqual({state:'no-earlier'});
   expect(c.otaPublishReceipt()).toMatchObject({id:receipt.id,version:2});
 });
 it('preserves a receipt after list failure and offers only its matching locales after recovery',async()=>{
   const older=pub(1,1,'main',['en','he']),receipt=pub(2,2),loaded={...receipt,locales:['en','he']};
   const api={publishOta:jest.fn().mockResolvedValue(receipt),listOtaPublications:jest.fn().mockRejectedValueOnce(new Error()).mockResolvedValue([loaded,older])};
   const c=make(api);c.otaPubs.set([older]);await c.publishOta();expect(c.otaPublishReceipt()?.id).toBe(receipt.id);
   expect(c.otaReceiptComparison()).toEqual({state:'not-listed'});await c.refreshOtaList();
   expect(c.otaReceiptComparison()).toEqual({state:'ready',links:[{locale:'en',before:older}]});expect(api.publishOta).toHaveBeenCalledTimes(1);
 });
});
