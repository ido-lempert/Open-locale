import { ActivatedRoute, convertToParamMap } from '@angular/router';
import { BehaviorSubject } from 'rxjs';
import { ApiService } from '../api.service';
import { OtaBundleComponent } from './ota-bundle.component';
const make=(api:any)=>new OtaBundleComponent({} as ActivatedRoute,api as ApiService);
const deferred=()=>{let resolve!:(v:any)=>void,reject!:(e:Error)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const bundle=(translations:any={key:'value'})=>({project:'project',branch:'main',locale:'he',version:1,publishedAt:'2026-11-05T12:00:00Z',translations});
describe('retained OTA bundle inspection',()=>{
 it('requests captured scope and clears stale private bytes on read/error then retry',async()=>{const wait=deferred(),api={getOtaBundle:jest.fn().mockReturnValueOnce(wait.promise).mockResolvedValueOnce(bundle())},c=make(api);c.projectId='p';c.branch='feature/slash';c.version='3';c.locale='he';c.bundle.set(bundle());c.rows.set([['stale','private']]);const pending=c.reload();expect(c.bundle()).toBeNull();expect(c.rows()).toEqual([]);c.refresh();expect(api.getOtaBundle).toHaveBeenCalledTimes(1);wait.reject(new Error('private'));await pending;expect(c.error()).toBe(true);expect(c.loading()).toBe(false);await c.reload();expect(c.bundle()?.version).toBe(1);expect(api.getOtaBundle).toHaveBeenLastCalledWith('p','feature/slash','3','he',undefined);expect(c.error()).toBe(false);});
 for(const failure of [false,true])it(`old ${failure?'error':'success'} cannot enter newer repeated route scope`,async()=>{const old=deferred(),api={getOtaBundle:jest.fn().mockReturnValueOnce(old.promise).mockResolvedValueOnce(bundle({B:'B'})).mockResolvedValueOnce(bundle({A:'fresh'}))},c=make(api);c.visit('p','main','1','he');c.visit('p','feature','1','fr');c.visit('p','main','1','he');await Promise.resolve();failure?old.reject(new Error('private')):old.resolve(bundle({old:'private'}));for(let n=0;n<4;n++)await Promise.resolve();expect(c.rows()).toEqual([['A','fresh']]);expect(c.error()).toBe(false);expect(c.loading()).toBe(false);});
 it('paginates at50 with bounded indices preserving literal and empty values',async()=>{const entries=Object.fromEntries(Array.from({length:51},(_,n)=>['key'+n,n===0?'':'<img>'])),c=make({getOtaBundle:()=>Promise.resolve(bundle(entries))});await c.reload();expect(c.visibleRows()).toHaveLength(50);expect(c.visibleRows()[0]).toEqual(['key0','']);c.changePage(99);expect(c.page()).toBe(1);expect(c.visibleRows()).toEqual([['key50','<img>']]);c.changePage(-99);expect(c.page()).toBe(0);await c.reload();expect(c.page()).toBe(0);});
 it('destroy suppresses pending and future reads',async()=>{const wait=deferred(),api={getOtaBundle:jest.fn().mockReturnValue(wait.promise)},c=make(api);const pending=c.reload();c.ngOnDestroy();wait.resolve(bundle());await pending;await c.reload();c.visit('p','main','1','he');expect(c.bundle()).toBeNull();expect(c.rows()).toEqual([]);expect(api.getOtaBundle).toHaveBeenCalledTimes(1);});
});

describe('publication identity pin',()=>{it('passes captured publication identity on query-only change and rejects late old identity result',async()=>{const old=deferred(),api={getOtaBundle:jest.fn().mockReturnValueOnce(old.promise).mockResolvedValueOnce(bundle({new:'new'}))},c=make(api);c.visit('p','main','1','he','old-id');c.visit('p','main','1','he','new-id');await Promise.resolve();old.resolve(bundle({old:'old'}));for(let n=0;n<4;n++)await Promise.resolve();expect(api.getOtaBundle.mock.calls).toEqual([['p','main','1','he','old-id'],['p','main','1','he','new-id']]);expect(c.rows()).toEqual([['new','new']]);expect(c.publicationId).toBe('new-id');});});

describe('OTA bundle link scope',()=>{
 const settle=async()=>{for(let n=0;n<6;n++)await Promise.resolve();};
 const setupRoute=(api:any)=>{
   const params=new BehaviorSubject(convertToParamMap({id:'p',version:'1',locale:'he'}));
   const query=new BehaviorSubject(convertToParamMap({branch:'main',publicationId:'valid-pin'}));
   const c=new OtaBundleComponent({paramMap:params,queryParamMap:query} as unknown as ActivatedRoute,api as ApiService);
   c.ngOnInit();return {c,params,query};
 };
 it.each([{branch:['main','other'],publicationId:'valid-pin'},{branch:'main',publicationId:['valid-pin','valid-pin']}])(
   'rejects repeated branch or pin without picking the first value: %p',async(ambiguous)=>{
     const pending=deferred(),api={getOtaBundle:jest.fn().mockReturnValueOnce(pending.promise).mockResolvedValue(bundle({fresh:'value'}))};
     const {c,query}=setupRoute(api);await settle();
     expect(c.loading()).toBe(true);
     query.next(convertToParamMap(ambiguous));await settle();
     c.refresh();await c.setIncludePluralForms(true);
     pending.resolve(bundle({stale:'private text'}));await settle();
     expect(api.getOtaBundle).toHaveBeenCalledTimes(1);
     expect(c.bundle()).toBeNull();expect(c.rows()).toEqual([]);expect(c.loading()).toBe(false);expect(c.ambiguousLink()).toBe(true);
     query.next(convertToParamMap({branch:'main',publicationId:'fresh-pin'}));await settle();
     expect(api.getOtaBundle.mock.calls).toEqual([['p','main','1','he','valid-pin'],['p','main','1','he','fresh-pin']]);
     expect(c.rows()).toEqual([['fresh','value']]);expect(c.ambiguousLink()).toBe(false);c.ngOnDestroy();
   });
 const source='00000000-0000-4000-8000-000000000001',target='00000000-0000-4000-8000-000000000002';
 const meta=(id:string,version:number,branch='main',locales=['he'])=>({id,version,branch,locales,createdAt:'2026-11-05T12:00:00Z'});
 it.each(['flat','flat-and-plural'])('checks live retained scope and reads the exact linked target only on request in %s mode',async mode=>{
   const b=bundle(),plural={...b,pluralForms:{}};
   const api={getOtaBundle:jest.fn().mockImplementation(async(_p,_b,v,_l,_id,forms)=>({...forms?plural:b,version:Number(v)})),listOtaPublications:jest.fn().mockResolvedValue([meta(source,1),meta(target,2)])};
   const {c,query}=setupRoute(api);query.next(convertToParamMap({branch:'main',publicationId:source,compareTo:target,compareMode:mode}));await settle();
   expect(api.getOtaBundle.mock.calls).toEqual([['p','main','1','he',source]]);expect(api.listOtaPublications).not.toHaveBeenCalled();
   await c.runLinkedComparison();expect(c.comparison()).toMatchObject({status:'ready',fromPublicationId:source,toPublicationId:target});
   expect(api.listOtaPublications).toHaveBeenCalledTimes(1);
   expect(api.getOtaBundle.mock.calls.slice(1)).toEqual(mode==='flat'?[['p','main','2','he',target]]:[['p','main','1','he',source,true],['p','main','2','he',target,true]]);
   expect(c.linkedComparisonPending()).toBe(false);expect(c.comparisonFromLink()).toBe(true);
   await c.compareWith(target);expect(c.comparisonFromLink()).toBe(false);c.clearComparison();expect(c.comparisonFromLink()).toBe(false);c.ngOnDestroy();
 });
 it('offers only shared, valid additional locales from the exact compared publications',async()=>{
   const common=['he','pt-BR','bad/path'],old=meta(source,1,'main',[...common,'en','pt-BR']),newer=meta(target,2,'main',[...common,'de']);
   const api={getOtaBundle:jest.fn().mockImplementation(async(_p,_b,v)=>({...bundle(),version:Number(v)})),listOtaPublications:jest.fn().mockResolvedValue([old,newer])};
   const {c,query}=setupRoute(api);query.next(convertToParamMap({branch:'main',publicationId:source,compareTo:target,compareMode:'flat'}));await settle();
   expect(c.comparisonLocaleCoverage()).toBeNull();await c.runLinkedComparison();
   expect(c.comparisonLocaleCoverage()).toEqual({both:['he','pt-BR'],shared:['pt-BR'],fromOnly:['en'],toOnly:['de']});
   c.reverseComparison();expect(c.comparisonLocaleCoverage()).toEqual({both:['he','pt-BR'],shared:['pt-BR'],fromOnly:['de'],toOnly:['en']});expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
   c.hideOtherVersions();expect(c.comparisonLocaleCoverage()).toBeNull();c.ngOnDestroy();
 });
 it.each([meta(target,2,'feature'),meta(target,2,'main',['en']),meta('00000000-0000-4000-8000-000000000003',2)])('does not fall back to another branch, locale, or a replacement at the same version',async row=>{
   const api={getOtaBundle:jest.fn().mockResolvedValue(bundle()),listOtaPublications:jest.fn().mockResolvedValue([meta(source,1),row])};
   const {c,query}=setupRoute(api);query.next(convertToParamMap({branch:'main',publicationId:source,compareTo:target,compareMode:'flat'}));await settle();await c.runLinkedComparison();
   expect(api.getOtaBundle).toHaveBeenCalledTimes(1);expect(c.linkedComparisonNotice()).toContain('No comparison was made');expect(c.comparison()).toBeNull();c.ngOnDestroy();
 });
 it.each([
   {rows:[meta(target,2)],state:'missing',notice:'The open publication is not in the retained list'},
   {rows:[meta(source,1),meta(source,1),meta(target,2)],state:'error',notice:'Could not check the retained version list'},
 ])('separates missing source from invalid retained metadata ($state)',async ({rows,state,notice})=>{
   const api={getOtaBundle:jest.fn().mockResolvedValue(bundle()),listOtaPublications:jest.fn().mockResolvedValue(rows)};
   const {c,query}=setupRoute(api);query.next(convertToParamMap({branch:'main',publicationId:source,compareTo:target,compareMode:'flat'}));await settle();await c.runLinkedComparison();
   expect(c.versionListState()).toBe(state);expect(c.linkedComparisonNotice()).toContain(notice);
   expect(api.getOtaBundle).toHaveBeenCalledTimes(1);expect(c.bundle()).not.toBeNull();expect(c.comparison()).toBeNull();c.ngOnDestroy();
 });
 it.each([{compareTo:[target,target],compareMode:'flat'},{compareTo:target,compareMode:['flat','flat']},{compareTo:source,compareMode:'flat'},{compareTo:target,compareMode:'unknown'},{compareTo:target}])('ignores invalid linked comparison parameters while leaving base Inspect available: %p',async params=>{
   const api={getOtaBundle:jest.fn().mockResolvedValue(bundle()),listOtaPublications:jest.fn()};const {c,query}=setupRoute(api);
   query.next(convertToParamMap({branch:'main',publicationId:source,...params}));await settle();await c.runLinkedComparison();
   expect(c.linkedComparison()).toBe('invalid');expect(c.bundle()).not.toBeNull();expect(api.getOtaBundle).toHaveBeenCalledTimes(1);expect(api.listOtaPublications).not.toHaveBeenCalled();c.ngOnDestroy();
 });
 it('does not carry a pending linked comparison into a newer route',async()=>{
   const listing=deferred(),api={getOtaBundle:jest.fn().mockResolvedValue(bundle()),listOtaPublications:jest.fn().mockReturnValue(listing.promise)};
   const {c,query}=setupRoute(api);query.next(convertToParamMap({branch:'main',publicationId:source,compareTo:target,compareMode:'flat'}));await settle();
   const started=c.runLinkedComparison();await c.runLinkedComparison();expect(api.listOtaPublications).toHaveBeenCalledTimes(1);
   query.next(convertToParamMap({branch:'main',publicationId:source}));await settle();listing.resolve([meta(source,1),meta(target,2)]);await started;
   expect(c.linkedComparison()).toBeNull();expect(c.linkedComparisonPending()).toBe(false);expect(api.getOtaBundle).toHaveBeenCalledTimes(2);expect(c.comparison()).toBeNull();c.ngOnDestroy();
 });
 it('uses route path and query scope from the same navigation',async()=>{
   const api={getOtaBundle:jest.fn().mockResolvedValue(bundle())};const {c,params,query}=setupRoute(api);await settle();
   query.next(convertToParamMap({branch:'feature',publicationId:'new-pin'}));
   params.next(convertToParamMap({id:'p',version:'2',locale:'en'}));await settle();
   expect(api.getOtaBundle.mock.calls).toEqual([['p','main','1','he','valid-pin'],['p','feature','2','en','new-pin']]);c.ngOnDestroy();
 });
});

describe('local literal publication search',()=>{
 it('matches key or value ignoring case, preserving exact whitespace punctuation and HTML as text',()=>{const c=make({});c.rows.set([['Greeting','שלום'],['title','HELLO [world].*'],['empty',''],['markup','<img>']]);for(const [query,keys] of [['GREET',['Greeting']],['שלום',['Greeting']],['hello',['title']],['[world].*',['title']],['<img>',['markup']],[' HELLO',[]],['', ['Greeting','title','empty','markup']]] as [string,string[]][]){c.search(query);expect(c.filteredRows().map(r=>r[0])).toEqual(keys);}expect(c.rows()).toHaveLength(4);});
 it('uses canonical Unicode for key, value and loaded plural search without rewriting text',()=>{
   const api={getOtaBundle:jest.fn()},c=make(api),rows:[string,string][]=[['Cafe\u0301','plain'],['value','Ångström'],['plural','flat']];
   const forms={plural:{one:'',other:'E\u0301cole'}};
   c.rows.set(rows);c.bundle.set({...bundle(Object.fromEntries(rows)),pluralForms:forms});
   for(const [query,hit] of [['CAFÉ',rows[0]],['A\u030angstro\u0308m',rows[1]]] as const){
     c.search(query);expect(c.filteredRows()).toEqual([hit]);expect(c.query()).toBe(query);
   }
   c.search('cafe');expect(c.filteredRows()).toEqual([]);
   c.search('ÉCOLE');expect(c.filteredRows()).toEqual([]);
   c.includePluralForms.set(true);expect(c.filteredRows()).toEqual([rows[2]]);
   c.setValueFilter('empty');expect(c.filteredRows()).toEqual([]);
   expect(c.rows()).toBe(rows);expect(c.bundle()?.pluralForms).toBe(forms);expect(api.getOtaBundle).not.toHaveBeenCalled();
 });
 it('search resets pagination, clamps page count to filtered rows and does not fetch',()=>{const api={getOtaBundle:jest.fn()},c=make(api);c.rows.set(Array.from({length:101},(_,n)=>['key'+n,'value'+n]));c.changePage(2);expect(c.page()).toBe(2);c.search('value100');expect(c.page()).toBe(0);expect(c.pageCount()).toBe(1);expect(c.visibleRows()).toEqual([['key100','value100']]);c.changePage(10);expect(c.page()).toBe(0);c.search('no-match');expect(c.visibleRows()).toEqual([]);expect(c.pageCount()).toBe(1);c.search('');expect(c.visibleRows()).toHaveLength(50);expect(api.getOtaBundle).not.toHaveBeenCalled();});
 it('refresh preserves local query while route scope clears it and destruction suppresses search',async()=>{const c=make({getOtaBundle:()=>Promise.resolve(bundle({key:'value'}))});c.search('value');await c.reload();expect(c.query()).toBe('value');expect(c.filteredRows()).toEqual([['key','value']]);c.visit('new','feature','2','fr','pin');expect(c.query()).toBe('');c.search('x'.repeat(250));expect(c.query()).toHaveLength(200);c.ngOnDestroy();c.search('ignored');expect(c.query()).toHaveLength(200);});
});


describe('retained OTA publication-time fallback',()=>{
 const makeTime=()=>new OtaBundleComponent({} as any,{} as any,'en-US');
 for(const value of [undefined,null,'','  ','invalid','<img src=x>',42,{},[]])it(`bounds malformed publication time ${String(value)}`,()=>{const c=makeTime();expect(c.timeLabel(value)).toBe('Publication time unavailable');expect(c.validPublishedTime(value)).toBe(false);});
 it('preserves exact valid locale and timezone formatting',()=>{const c=makeTime(),{DatePipe}=require('@angular/common'),pipe=new DatePipe('en-US');for(const value of ['2026-12-12T23:59:59.123Z','2026-12-13T01:59:59.123+02:00']){expect(c.validPublishedTime(value)).toBe(true);expect(c.timeLabel(value)).toBe(`${pipe.transform(value,'medium')} ${pipe.transform(value,'z')}`);}});
});


describe('departed retained-bundle pagination',()=>{
 for(const delta of [-1,1,99,-99])it(`departed delta ${delta} preserves captured page and loaded bytes without reads`,()=>{const api={getOtaBundle:jest.fn()},c=make(api),rows:[string,string][]=Array.from({length:101},(_,n)=>['key'+n,'value'+n]);c.rows.set(rows);c.changePage(1);c.query.set('keep');c.downloadNotice.set('Keep notice');c.ngOnDestroy();c.changePage(delta);expect(c.page()).toBe(1);expect(c.rows()).toBe(rows);expect(c.query()).toBe('keep');expect(c.downloadNotice()).toBe('Keep notice');expect(api.getOtaBundle).not.toHaveBeenCalled();});
});


describe('opt-in retained plural forms',()=>{
 it('matches literal plural text only when loaded and keeps the value filter flat',()=>{
   const c=make({});c.bundle.set({...bundle({key:'base value',empty:''}),pluralForms:{key:{one:'',other:'Plural [ITEM]'}}});
   c.rows.set([['key','base value'],['empty','']]);c.search('[item]');
   expect(c.filteredRows()).toEqual([]);
   c.includePluralForms.set(true);
   expect(c.filteredRows()).toEqual([['key','base value']]);
   c.setValueFilter('empty');expect(c.filteredRows()).toEqual([]);
   c.setValueFilter('');c.search('.*');expect(c.filteredRows()).toEqual([]);
 });
 it('keeps pinned scope, validates forms and never exposes a partial malformed bundle', async()=>{
   const published=bundle({key:'base value'}),api={getOtaBundle:jest.fn()
     .mockResolvedValueOnce({...published,pluralForms:{key:{one:'',other:'many'}}})
     .mockResolvedValueOnce({...published,pluralForms:{otherKey:{other:'unrelated'}}})},c=make(api);
   c.projectId='project';c.branch='main';c.version='1';c.locale='he';c.publicationId='pin';
   await c.setIncludePluralForms(true);
   expect(api.getOtaBundle).toHaveBeenLastCalledWith('project','main','1','he','pin',true);
   expect(c.pluralEntries('key')).toEqual([['one',''],['other','many']]);
   await c.reload();
   expect(c.bundle()).toBeNull();expect(c.rows()).toEqual([]);expect(c.error()).toBe(true);
 });
});


describe('other retained versions from a loaded pinned bundle',()=>{
 const pin=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
 const pub=(id:number,version=id,branch='main',locales=['he'])=>({id:pin(id),version,branch,locales,translations:1,createdAt:'2026-11-05T12:00:00Z'});
 const loaded=async(api:any,pinId:string|undefined=pin(1))=>{
   api.getOtaBundle=jest.fn().mockResolvedValue(bundle());const c=make(api);
   c.visit('project','main','1','he',pinId);await Promise.resolve();return c;
 };
 it('only reads on request and projects exact branch and locale pins in descending version order',async()=>{
   const api={listOtaPublications:jest.fn().mockResolvedValue([pub(2),pub(1),pub(3,3,'other'),pub(4,4,'main',['en']),{...pub(5),payload:'PRIVATE'}])};
   const c=await loaded(api);expect(api.listOtaPublications).not.toHaveBeenCalled();
   c.search('key');await c.loadOtherVersions();expect(c.versionListState()).toBe('ready');
   expect(c.otherVersions()).toEqual([pub(5),pub(2)].map(({id,version,createdAt})=>({id,version,createdAt})));
   expect(c.query()).toBe('key');expect(c.rows()).toEqual([['key','value']]);expect(api.listOtaPublications).toHaveBeenCalledWith('project');
   expect((api as any).getOtaBundle).toHaveBeenCalledTimes(1);
 });
 it('keeps versions without the open locale separate and lists only deduplicated valid codes on this branch',async()=>{
   const v5=pub(5,5,'main',['zh-Hant','en','../en','en']),v2=pub(2,2,'main',['fr']);
   const api={listOtaPublications:jest.fn().mockResolvedValue([pub(1),v2,pub(3),pub(4,4,'other',['en']),v5,pub(6,6,'main',['/fr']),pub(7,7,'main',[])])};
   const c=await loaded(api);await c.loadOtherVersions();expect(c.otherVersions().map(row=>row.version)).toEqual([3]);
   expect(c.versionsWithoutCurrentLocale()).toEqual([v5,v2].map(({id,version,createdAt})=>({id,version,createdAt,locales:version===5?['en','zh-Hant']:['fr']})));
   await c.compareWith(v5.id);expect(c.comparison()).toBeNull();expect((api as any).getOtaBundle).toHaveBeenCalledTimes(1);
   c.hideOtherVersions();expect(c.versionsWithoutCurrentLocale()).toEqual([]);
 });
 it('clears alternate locale links on refresh and requires the open locale to be listed on the exact pin',async()=>{
   const wait=deferred();const v2=pub(2,2,'main',['fr']);
   const api={listOtaPublications:jest.fn().mockResolvedValueOnce([pub(1),v2]).mockReturnValueOnce(wait.promise)};
   const c=await loaded(api);await c.loadOtherVersions();expect(c.versionsWithoutCurrentLocale()).toHaveLength(1);
   const pending=c.loadOtherVersions();expect(c.versionsWithoutCurrentLocale()).toEqual([]);
   wait.resolve([pub(1,1,'main',['en']),v2]);await pending;expect(c.versionListState()).toBe('missing');
   expect(c.versionsWithoutCurrentLocale()).toEqual([]);
 });
 it('rejects duplicate metadata versions across locale groups and duplicate UUIDs regardless of case',async()=>{
   const alt={...pub(2),id:'00000000-0000-4000-8000-00000000000a'};
   const api={listOtaPublications:jest.fn().mockResolvedValueOnce([pub(1),alt,pub(3,2,'main',['en'])])
     .mockResolvedValueOnce([pub(1),alt,{...pub(3,3,'main',['en']),id:alt.id.toUpperCase()}])};
   const c=await loaded(api);
   for(let i=0;i<2;i++){await c.loadOtherVersions();expect(c.versionListState()).toBe('error');expect(c.versionsWithoutCurrentLocale()).toEqual([]);}
 });
 it('lists only valid sibling locales of the exact pin, even when there are no other versions',async()=>{
   const api={listOtaPublications:jest.fn().mockResolvedValueOnce([pub(1,1,'main',['he','zh-Hant','en','en','../wrong']),pub(2,2,'main',['fr']),pub(3,3,'feature',['he','de'])]).mockResolvedValueOnce([pub(2,1,'main',['he','fr'])])};
   const c=await loaded(api);expect(c.samePublicationLocales()).toEqual([]);
   await c.loadOtherVersions();expect(c.otherVersions()).toEqual([]);expect(c.samePublicationLocales()).toEqual(['en','zh-Hant']);
   expect((api as any).getOtaBundle).toHaveBeenCalledTimes(1);
   await c.loadOtherVersions();expect(c.versionListState()).toBe('missing');expect(c.samePublicationLocales()).toEqual([]);
 });
 it('filters sibling locale codes without changing the version selection and clears on hide',async()=>{
   const api={listOtaPublications:jest.fn().mockResolvedValue([pub(1,1,'main',['he','fr','en']),pub(2),pub(3)])};
   const c=await loaded(api);await c.loadOtherVersions();c.selectOtherVersion(c.versionChoiceValue(pub(2)));
   c.setSamePublicationLocaleFilter(' FR ');expect(c.samePublicationLocales()).toEqual(['en','fr']);
   expect(c.visibleSamePublicationLocales()).toEqual(['fr']);expect(c.visibleOtherVersions().map(row=>row.version)).toEqual([2]);
   c.setSamePublicationLocaleFilter('no-match');expect(c.visibleSamePublicationLocales()).toEqual([]);
   const input={focus:jest.fn()} as unknown as HTMLInputElement;c.clearSamePublicationLocaleFilter(input);
   expect(input.focus).toHaveBeenCalledTimes(1);expect(c.visibleSamePublicationLocales()).toEqual(['en','fr']);
   c.setSamePublicationLocaleFilter('FR');await c.loadOtherVersions();expect(c.visibleSamePublicationLocales()).toEqual(['fr']);
   c.hideOtherVersions();expect(c.visibleSamePublicationLocales()).toEqual([]);expect(c.samePublicationLocaleFilter()).toBe('');
 });
 it('does not substitute a recreated branch or same version with a different pin',async()=>{
   const api={listOtaPublications:jest.fn().mockResolvedValue([pub(2,1),pub(3,2)])},c=await loaded(api);
   await c.loadOtherVersions();expect(c.versionListState()).toBe('missing');expect(c.otherVersions()).toEqual([]);expect(c.rows()).toEqual([['key','value']]);
 });
 it('rejects invalid or ambiguous candidate identity and can retry to a legitimate empty state',async()=>{
   const api={listOtaPublications:jest.fn().mockResolvedValueOnce([pub(1),{...pub(2),id:'malformed'}]).mockResolvedValueOnce([pub(1),pub(2),pub(3,2)]).mockResolvedValueOnce([pub(1)])},c=await loaded(api);
   for(let i=0;i<2;i++){await c.loadOtherVersions();expect(c.versionListState()).toBe('error');expect(c.otherVersions()).toEqual([]);}
   await c.loadOtherVersions();expect(c.versionListState()).toBe('ready');expect(c.otherVersions()).toEqual([]);
 });
 it('ignores duplicate reads, discards a hidden response and does not open for unpinned views',async()=>{
   const wait=deferred(),api={listOtaPublications:jest.fn().mockReturnValueOnce(wait.promise)},c=await loaded(api);
   const pending=c.loadOtherVersions();await c.loadOtherVersions();expect(api.listOtaPublications).toHaveBeenCalledTimes(1);
   c.hideOtherVersions();wait.resolve([pub(1),pub(2)]);await pending;expect(c.versionListState()).toBe('idle');expect(c.otherVersions()).toEqual([]);
   c.visit('project','main','1','he');await Promise.resolve();await c.loadOtherVersions();expect(api.listOtaPublications).toHaveBeenCalledTimes(1);
 });
 it.each(['reload','navigate','depart'])('fences old metadata failure on %s',async action=>{
   const wait=deferred(),api={listOtaPublications:jest.fn().mockReturnValueOnce(wait.promise)},c=await loaded(api);
   const pending=c.loadOtherVersions();if(action==='reload')await c.reload();else if(action==='navigate')c.visit('other','main','1','he',pin(1));else c.ngOnDestroy();
   wait.reject(new Error('PRIVATE'));await pending;expect(c.versionListState()).toBe('idle');expect(c.otherVersions()).toEqual([]);
 });
});


describe('OTA inspect search scope',()=>{
 it('separates canonical key, flat, and opt-in plural matches without altering values',()=>{
   const c=make({}),rows:[string,string][]=[['Cafe\u0301',''],['flat','CAFÉ'],['plural','else'],['unsearchable',42 as unknown as string]];
   c.rows.set(rows);c.bundle.set({...bundle(Object.fromEntries(rows)),pluralForms:{plural:{other:'Cafe\u0301'}}});
   c.search('Café');expect(c.filteredRows()).toEqual([rows[0],rows[1]]);
   c.setSearchScope('keys');c.includePluralForms.set(true);expect(c.filteredRows()).toEqual([rows[0]]);
   c.setSearchScope('values');expect(c.filteredRows()).toEqual([rows[1],rows[2]]);
   c.setValueFilter('empty');expect(c.filteredRows()).toEqual([]);
   c.setValueFilter('');c.search('42');expect(c.filteredRows()).toEqual([]);
   c.setSearchScope('keys');expect(c.emptyLabel()).toBe('No published keys match this search.');
   c.setSearchScope('values');expect(c.emptyLabel()).toBe('No flat values or loaded plural forms match this search.');
   expect(c.rows()).toBe(rows);
 });
 it('scopes only nonempty queries, clamps paging, and treats scope-only state as resettable',()=>{
   const api={getOtaBundle:jest.fn()},c=make(api),rows:[string,string][]=Array.from({length:101},(_,i)=>['key'+i,'key '+i]);c.rows.set(rows);
   c.changePage(2);c.setSearchScope('values');expect(c.page()).toBe(0);expect(c.filteredRows()).toBe(rows);expect(c.hasLocalView()).toBe(true);
   c.changePage(2);c.setSearchScope(null);c.setSearchScope('values');expect(c.page()).toBe(2);
   c.search('key 100');expect(c.filteredRows()).toEqual([rows[100]]);c.search('');expect(c.searchScope()).toBe('values');
   c.resetLocalView();expect(c.searchScope()).toBe('all');expect(c.hasLocalView()).toBe(false);expect(api.getOtaBundle).not.toHaveBeenCalled();
   c.ngOnDestroy();c.setSearchScope('keys');expect(c.searchScope()).toBe('all');
 });
 it('preserves scope for refresh but clears it with local query and filter on a new publication',async()=>{
   const c=make({getOtaBundle:jest.fn().mockResolvedValue(bundle())});c.setSearchScope('values');c.search('value');await c.reload();
   expect(c.searchScope()).toBe('values');expect(c.filteredRows()).toEqual([['key','value']]);
   c.visit('new','main','2','he');expect(c.query()).toBe('');expect(c.searchScope()).toBe('all');
 });
});


describe('read-only retained publication comparison',()=>{
 const pin=(version:number)=>`00000000-0000-4000-8000-00000000000${version}`;
 const candidate=(version:number)=>({id:pin(version),version,locales:['he'],branch:'main',createdAt:'2026-11-05T12:00:00Z'});
 const setup=async(other:Promise<any>)=>{
   const base=bundle(Object.fromEntries([['__proto__','same'],['stable',''],['old','gone'],['changed','Café']]));
   const api={getOtaBundle:jest.fn().mockResolvedValueOnce(base).mockReturnValueOnce(other).mockResolvedValue(base),listOtaPublications:jest.fn().mockResolvedValue([candidate(1),candidate(2)])};
   const c=make(api);c.visit('project','main','1','he',pin(1));await Promise.resolve();await c.loadOtherVersions();return {c,api,base};
 };
 const linkHref=(from:number,to:number)=>new URL(`/projects/project/ota/${from}/he?branch=main&publicationId=${pin(from)}&compareTo=${pin(to)}&compareMode=flat`,location.origin).href;
 it('copies only the exact displayed link, not a stale direction, extra query or outside URL',async()=>{
   const {c,api}=await setup(Promise.resolve({...bundle(),version:2}));await c.compareWith(pin(2));c.reverseComparison();
   const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard'),write=jest.fn().mockResolvedValue(undefined);
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:write}});
   try{
     for(const bad of [linkHref(1,2),linkHref(2,1)+'&search=PRIVATE',linkHref(2,1)+'&compareMode=flat',linkHref(2,1).replace(location.origin,'https://example.invalid')]){
       await c.copyComparisonLink(bad);expect(c.comparisonLinkCopyNotice()).toContain('did not confirm');
     }
     expect(write).not.toHaveBeenCalled();await c.copyComparisonLink(linkHref(2,1));expect(write).toHaveBeenCalledTimes(1);
     expect(write).toHaveBeenCalledWith(linkHref(2,1));expect(c.comparisonLinkCopyNotice()).toContain('browser accepted');expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
     write.mockRejectedValue(new Error('PRIVATE'));await c.copyComparisonLink(linkHref(2,1));expect(c.comparisonLinkCopyNotice()).not.toContain('PRIVATE');
   }finally{clipboard?Object.defineProperty(navigator,'clipboard',clipboard):delete (navigator as any).clipboard;}
 });
 it('guards duplicate clipboard writes and discards stale completion feedback after reversing',async()=>{
   const {c}=await setup(Promise.resolve({...bundle(),version:2}));await c.compareWith(pin(2));
   const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard'),hold=deferred(),write=jest.fn().mockReturnValue(hold.promise);
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:write}});
   try{
     const pending=c.copyComparisonLink(linkHref(1,2));expect(c.comparisonLinkCopyPending()).toBe(true);c.reverseComparison();
     await c.copyComparisonLink(linkHref(2,1));expect(write).toHaveBeenCalledTimes(1);hold.resolve(undefined);await pending;
     expect(c.comparisonLinkCopyPending()).toBe(false);expect(c.comparisonLinkCopyNotice()).toBe('');
   }finally{clipboard?Object.defineProperty(navigator,'clipboard',clipboard):delete (navigator as any).clipboard;}
 });
 it('narrows the local loaded picker by pin without reading again or changing the active comparison',async()=>{
   const {c,api}=await setup(Promise.resolve({...bundle(),version:2}));
   api.listOtaPublications.mockResolvedValue([candidate(1),candidate(2),candidate(3)]);await c.loadOtherVersions();
   await c.compareWith(pin(2));const active=c.comparison();c.selectOtherVersion(`${pin(3)}:3`);
   expect(c.visibleOtherVersions().map(row=>row.id)).toEqual([pin(3)]);expect(c.comparison()).toBe(active);
   c.selectOtherVersion('3');expect(c.versionChoice()?.id).toBe(pin(3));
   expect(api.getOtaBundle).toHaveBeenCalledTimes(2);expect(api.listOtaPublications).toHaveBeenCalledTimes(2);
   c.selectOtherVersion('');expect(c.visibleOtherVersions().map(row=>row.id)).toEqual([pin(3),pin(2)]);
 });
 it('keeps a stale exact pin across refresh without selecting a replacement at the same version',async()=>{
   const {c,api}=await setup(Promise.resolve({...bundle(),version:2}));c.selectOtherVersion(`${pin(2)}:2`);
   api.listOtaPublications.mockResolvedValue([candidate(1),{...candidate(2),id:pin(3)}]);await c.loadOtherVersions();
   expect(c.versionChoice()?.id).toBe(pin(2));expect(c.versionChoiceMissing()).toBe(true);expect(c.visibleOtherVersions()).toEqual([]);
   api.listOtaPublications.mockResolvedValue([candidate(1),{...candidate(3),id:pin(2)}]);await c.loadOtherVersions();
   expect(c.versionChoiceMissing()).toBe(true);expect(c.visibleOtherVersions()).toEqual([]);
   c.selectOtherVersion('');expect(c.visibleOtherVersions().map(row=>row.version)).toEqual([3]);
   c.selectOtherVersion(`${pin(2)}:3`);c.hideOtherVersions();expect(c.versionChoice()).toBeNull();expect(api.getOtaBundle).toHaveBeenCalledTimes(1);
 });
 it('counts exact flat matches across all loaded keys with one scope-pinned read and no byte replacement',async()=>{
   const data=Object.fromEntries([['__proto__','same'],['stable',''],['changed','Cafe\u0301'],['new-a','new'],['new-b','']]);
   const {c,api,base}=await setup(Promise.resolve({...bundle(data),version:2}));
   await c.compareWith(pin(1));await c.compareWith(pin(3));expect(api.getOtaBundle).toHaveBeenCalledTimes(1);
   c.search('no match');c.setValueFilter('empty');await c.compareWith(pin(2));
   expect(api.getOtaBundle).toHaveBeenLastCalledWith('project','main','2','he',pin(2));
   expect(c.comparison()).toEqual({status:'ready',version:2,targetPublishedAt:base.publishedAt,fromPublicationId:pin(1),toPublicationId:pin(2),counts:{added:2,removed:1,changed:1,unchanged:2},changes:[
     {key:'changed',kind:'changed'},{key:'new-a',kind:'added'},{key:'new-b',kind:'added'},{key:'old',kind:'removed'},
   ]});
   expect(c.bundle()).toBe(base);expect(c.filteredRows()).toEqual([]);expect(c.query()).toBe('no match');
 });
 it('copies scoped names only, suppresses stale copy feedback and handles clipboard denial',async()=>{
   const {c,api}=await setup(Promise.resolve({...bundle({unique:'private translation'}),version:2}));
   await c.compareWith(pin(2));c.toggleComparisonDetails();c.searchComparisonKeys('unique');
   const clipboard=Object.getOwnPropertyDescriptor(navigator,'clipboard'),hold=deferred();
   const write=jest.fn().mockReturnValueOnce(hold.promise).mockRejectedValueOnce(new Error('private clipboard failure'));
   Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:write}});
   try{
     const pending=c.copyComparisonKeys();await c.copyComparisonKeys();expect(write).toHaveBeenCalledTimes(1);
     expect(write).toHaveBeenLastCalledWith(JSON.stringify(['unique']));
     c.searchComparisonKeys('absent');hold.resolve(undefined);await pending;
     expect(c.comparisonKeysCopyNotice()).toBe('');await c.copyComparisonKeys();expect(write).toHaveBeenCalledTimes(1);
     c.searchComparisonKeys('unique');await c.copyComparisonKeys();
     expect(c.comparisonKeysCopyNotice()).toBe('The browser did not confirm copying. Try downloading the comparison keys instead.');
     expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
   }finally{clipboard?Object.defineProperty(navigator,'clipboard',clipboard):delete (navigator as any).clipboard;}
 });
 it('paginates comparison key names and filters locally, independent of bundle rows',async()=>{
   const additions=Array.from({length:26},(_,i)=>[`new-${String(i).padStart(2,'0')}`,'NEVER SHOW THIS TEXT']);
   const {c,api}=await setup(Promise.resolve({...bundle(Object.fromEntries(additions)),version:2}));
   await c.compareWith(pin(2));expect(c.comparisonDetails()).toBe(false);expect(JSON.stringify(c.comparison())).not.toContain('NEVER SHOW');
   c.toggleComparisonDetails();const nameOrder=c.filteredComparisonKeys();c.moveComparisonPage(1);c.setComparisonKeyOrder('type');
   expect(c.comparisonPage()).toBe(0);expect(c.visibleComparisonKeys()[0]).toEqual({key:'new-00',kind:'added'});
   expect(c.visibleComparisonKeyGroups().map(g=>[g.kind,g.continued,g.keys.length])).toEqual([['added',false,25]]);
   expect(c.comparisonGroupJumps()).toEqual([{kind:'added',page:0},{kind:'removed',page:1}]);
   c.jumpToComparisonGroup('changed');expect(c.comparisonPage()).toBe(0);
   c.jumpToComparisonGroup('removed');expect(c.visibleComparisonKeyGroups().map(g=>[g.kind,g.continued,g.keys.length])).toEqual([['added',true,1],['removed',false,4]]);
   expect(c.filteredComparisonKeys()).toBe(nameOrder);c.reverseComparison();expect(c.comparisonKeyOrder()).toBe('type');
   expect(c.visibleComparisonKeys()[0]).toEqual({key:'__proto__',kind:'added'});c.reverseComparison();
   c.resetComparisonKeyView();expect(c.comparisonKeyOrder()).toBe('name');expect(c.visibleComparisonKeyGroups()).toEqual([]);
   c.setComparisonFilter('added');expect(c.visibleComparisonKeys()).toHaveLength(25);
   c.moveComparisonPage(1);c.moveComparisonPage(1);expect(c.visibleComparisonKeys()).toEqual([{key:'new-25',kind:'added'}]);
   c.setComparisonFilter('removed');expect(c.comparisonPage()).toBe(0);expect(c.filteredComparisonKeys().map(x=>x.key)).toEqual(['__proto__','changed','old','stable']);
   c.setComparisonFilter('changed');expect(c.filteredComparisonKeys()).toEqual([]);expect(c.comparisonPageCount()).toBe(1);
   c.setComparisonFilter('wrong');expect(c.comparisonFilter()).toBe('changed');expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
   c.clearComparison();expect(c.comparisonDetails()).toBe(false);expect(c.comparisonFilter()).toBe('all');expect(c.visibleComparisonKeys()).toEqual([]);
 });
 it('searches only literal key names, combines the type filter and resets result paging',async()=>{
   const after=Object.fromEntries([...Array.from({length:26},(_,i)=>[`name-${String(i).padStart(2,'0')}`,'Café']),['Cafe\u0301 [note]','secret']]);
   const {c,api}=await setup(Promise.resolve({...bundle(after),version:2}));
   await c.compareWith(pin(2));c.search('open bundle term');c.searchComparisonKeys('hidden query');expect(c.comparisonQuery()).toBe('');
   c.toggleComparisonDetails();c.moveComparisonPage(1);expect(c.comparisonPage()).toBe(1);
   c.searchComparisonKeys('CAFÉ [NOTE]');expect(c.comparisonPage()).toBe(0);expect(c.visibleComparisonKeys()).toEqual([{key:'Cafe\u0301 [note]',kind:'added'}]);
   c.searchComparisonKeys('CAFÉ');expect(c.filteredComparisonKeys()).toHaveLength(1);
   c.setComparisonFilter('removed');expect(c.filteredComparisonKeys()).toEqual([]);c.searchComparisonKeys('');expect(c.filteredComparisonKeys()).toHaveLength(4);
   c.setComparisonFilter('added');c.searchComparisonKeys('CAFE');expect(c.filteredComparisonKeys()).toEqual([]);c.searchComparisonKeys('name');expect(c.filteredComparisonKeys()).toHaveLength(26);
   c.searchComparisonKeys('x'.repeat(201));expect(c.comparisonQuery()).toHaveLength(200);expect(c.query()).toBe('open bundle term');
   const comparison=c.comparison();c.comparisonExportNotice.set('old scope');c.resetComparisonKeyView();
   expect(c.comparisonFilter()).toBe('all');expect(c.comparisonQuery()).toBe('');expect(c.query()).toBe('open bundle term');
   expect(c.comparison()).toBe(comparison);expect(c.comparisonExportNotice()).toBe('');expect(c.hasComparisonKeyView()).toBe(false);
   c.moveComparisonPage(1);expect(c.hasComparisonKeyView()).toBe(true);c.resetComparisonKeyView();expect(c.comparisonPage()).toBe(0);
   c.clearComparison();expect(c.comparisonQuery()).toBe('');expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
 });
 it('compares stored plural categories and exact text only with explicit opt-in',async()=>{
   const before=bundle({same:'S',plural:'P',addedForm:'A',removedForm:'R',flat:'F',both:'B',gone:'G'});
   const beforeForms={same:{one:'one',other:'same'},plural:{other:'Café'},removedForm:{other:''},both:{other:'old'},gone:{other:'gone'}};
   const after={...before,version:2,translations:{same:'S',plural:'P',addedForm:'A',removedForm:'R',flat:'F2',both:'B2',new:'N'},
     pluralForms:{same:{other:'same',one:'one'},plural:{other:'Cafe\u0301'},addedForm:{other:''},both:{other:'new'},new:{other:'new'}}};
   const {c,api}=await setup(Promise.resolve(after));c.bundle.set({...before,pluralForms:beforeForms});c.includePluralForms.set(true);
   await c.compareWith(pin(2));expect(c.filteredComparisonKeys()).toEqual([{key:'both',kind:'changed'},{key:'flat',kind:'changed'},{key:'gone',kind:'removed'},{key:'new',kind:'added'}]);
   expect(api.getOtaBundle).toHaveBeenLastCalledWith('project','main','2','he',pin(2));
   c.toggleComparisonDetails();c.setComparisonFilter('plural');expect(c.comparisonFilter()).toBe('all');
   c.setComparePluralForms(true);expect(c.comparison()).toBeNull();api.getOtaBundle.mockResolvedValueOnce(after);
   await c.compareWith(pin(2));expect(c.comparison()).toMatchObject({status:'ready',includePluralForms:true,counts:{added:1,removed:1,changed:5,unchanged:1},changedFieldsCounts:{flat:1,plural:3,both:1}});
   expect(c.filteredComparisonKeys()).toEqual([
     {key:'addedForm',kind:'changed',changedFields:'plural'},{key:'both',kind:'changed',changedFields:'both'},
     {key:'flat',kind:'changed',changedFields:'flat'},{key:'gone',kind:'removed'},{key:'new',kind:'added'},
     {key:'plural',kind:'changed',changedFields:'plural'},{key:'removedForm',kind:'changed',changedFields:'plural'},
   ]);
   expect(api.getOtaBundle).toHaveBeenLastCalledWith('project','main','2','he',pin(2),true);
   c.toggleComparisonDetails();
   c.setComparisonFilter('plural');expect(c.filteredComparisonKeys().map(x=>x.key)).toEqual(['addedForm','plural','removedForm']);
   c.searchComparisonKeys('form');expect(c.filteredComparisonKeys().map(x=>x.key)).toEqual(['addedForm','removedForm']);
   c.setComparisonFilter('both');expect(c.filteredComparisonKeys()).toEqual([]);c.searchComparisonKeys('');
   expect(c.filteredComparisonKeys().map(x=>x.key)).toEqual(['both']);
   c.setComparisonFilter('flat');expect(c.filteredComparisonKeys().map(x=>x.key)).toEqual(['flat']);
   c.reverseComparison();expect(c.filteredComparisonKeys()).toEqual([{key:'flat',kind:'changed',changedFields:'flat'}]);
   expect(c.comparisonView()).toMatchObject({from:{publicationId:pin(2)},to:{publicationId:pin(1)},counts:{added:1,removed:1,changed:5,unchanged:1}});
   expect(c.comparison()).toMatchObject({changedFieldsCounts:{flat:1,plural:3,both:1}});
   c.hideOtherVersions();expect(c.comparePluralForms()).toBe(false);expect(c.comparisonFilter()).toBe('all');
   expect(api.getOtaBundle).toHaveBeenCalledTimes(3);
 });
 it.each([null,undefined,{unrelated:{other:'not for this locale'}}])('gives no plural comparison for missing or invalid target forms: %p',async pluralForms=>{
   const {c,base}=await setup(Promise.resolve({...bundle(),version:2,pluralForms}));
   c.setComparePluralForms(true);expect(c.comparePluralForms()).toBe(false);
   c.bundle.set({...base,pluralForms:{}});c.includePluralForms.set(true);c.setComparePluralForms(true);
   await c.compareWith(pin(2));expect(c.comparison()).toEqual(pluralForms===null?{status:'no-plural',version:2,fromPublicationId:pin(1),toPublicationId:pin(2)}:{status:'error',version:2,fromPublicationId:pin(1),toPublicationId:pin(2),includePluralForms:true});expect(c.filteredComparisonKeys()).toEqual([]);
 });
 it('rejects non-text comparisons with no data in the result',async()=>{
   const {c}=await setup(Promise.resolve({...bundle({bad:4}),version:2}));await c.compareWith(pin(2));
   expect(c.comparison()).toEqual({status:'error',version:2,fromPublicationId:pin(1),toPublicationId:pin(2),includePluralForms:false});expect(c.bundle()).not.toBeNull();
 });
 it('retries only the failed exact plural-mode target and rejects a retry after clearing',async()=>{
   const pending=deferred(),{c,api,base}=await setup(pending.promise),status=document.createElement('div');
   const focus=jest.spyOn(status,'focus');
   c.bundle.set({...base,pluralForms:{}});c.includePluralForms.set(true);c.setComparePluralForms(true);
   const first=c.compareWith(pin(2));pending.reject(new Error('private'));await first;
   api.getOtaBundle.mockResolvedValueOnce({...base,version:2,pluralForms:{}});
   c.retryManualComparison(status);await Promise.resolve();
   expect(api.getOtaBundle.mock.calls.slice(1)).toEqual([['project','main','2','he',pin(2),true],['project','main','2','he',pin(2),true]]);
   expect(focus).toHaveBeenCalledTimes(1);expect(c.comparison()).toMatchObject({status:'ready',includePluralForms:true});
   c.clearComparison();c.retryManualComparison(status);expect(api.getOtaBundle).toHaveBeenCalledTimes(3);
 });
 it.each(['dismiss','hide','refresh-list','refresh-bundle','route','destroy'])('fences old comparison on %s',async when=>{
   const pending=deferred(),{c,api}=await setup(pending.promise);const wait=c.compareWith(pin(2));await c.compareWith(pin(2));expect(api.getOtaBundle).toHaveBeenCalledTimes(2);
   if(when==='dismiss')c.clearComparison();if(when==='hide')c.hideOtherVersions();if(when==='refresh-list')await c.loadOtherVersions();
   if(when==='refresh-bundle')await c.reload();if(when==='route')c.visit('different-project','main','1','he',pin(1));if(when==='destroy')c.ngOnDestroy();
   pending.resolve({...bundle({unexpected:'private'}),version:2});await wait;expect(c.comparison()).toBeNull();
 });
});
