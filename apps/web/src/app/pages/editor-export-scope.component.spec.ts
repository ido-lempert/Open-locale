import { ExportRepresentationError, ExportRequestError, Xliff20ExportKeyNameError } from '../api.service';
import { EditorComponent } from './editor.component';
const wait=()=>{let resolve!:(v:any)=>void,reject!:(e:Error)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const make=(api:any)=>new EditorComponent(api,{snapshot:{paramMap:{get:()=> 'p'}}} as any);
describe('captured export continuation',()=>{
 let click:jest.SpyInstance,create:jest.Mock,revoke:jest.Mock;
 beforeEach(()=>{click=jest.spyOn(HTMLAnchorElement.prototype,'click').mockImplementation(()=>{});create=jest.fn().mockReturnValue('blob:test');revoke=jest.fn();URL.createObjectURL=create;URL.revokeObjectURL=revoke;});afterEach(()=>jest.restoreAllMocks());
 for(const kind of ['json','csv','text','bundle','tmx','legacy'])it(`${kind} saves captured filename and shared pending boundary`,async()=>{const held=wait(),api={exportJson:jest.fn().mockReturnValue(held.promise),exportCsv:jest.fn().mockReturnValue(held.promise),exportText:jest.fn().mockReturnValue(held.promise),exportBundle:jest.fn().mockReturnValue(held.promise),exportTmx:jest.fn().mockReturnValue(held.promise)},c=make(api);c.project.set({slug:'sample'} as any);c.ioFormat.set(kind==='csv'?'csv':kind==='text'?'po':'json');const method=kind==='bundle'?'exportBundleFile':kind==='tmx'?'exportTmxFile':kind==='legacy'?'exportJson':'exportFile';const p=c[method as 'exportFile']();await c.exportFile();expect(c.exportPending()).toBe(true);held.resolve(kind==='bundle'?new Blob(['zip']):kind==='json'||kind==='legacy'?{key:'Saved'}:'Saved');await p;expect(click).toHaveBeenCalledTimes(1);const a=click.mock.instances[0] as HTMLAnchorElement;expect(a.download).toBe(kind==='bundle'?'sample-json.zip':kind==='tmx'?'sample-en.tmx':`sample.en.${kind==='csv'?'csv':kind==='text'?'po':'json'}`);expect(revoke).toHaveBeenCalledWith('blob:test');expect(c.exportPending()).toBe(false);expect(c.exportNotice()).not.toBe('');expect(Object.values(api).reduce((n,f)=>n+f.mock.calls.length,0)).toBe(1);});
 for(const change of ['branch','locale','format','away-back','bootstrap','destroy'])for(const fail of [false,true])it(`${change} discards late ${fail?'error':'download'}`,async()=>{const held=wait(),api={exportJson:jest.fn().mockReturnValue(held.promise),listKeys:jest.fn().mockResolvedValue([])},c=make(api);const p=c.exportFile();if(change==='branch')await c.switchBranch('other');if(change==='locale')c.onIoLocalePick('he');if(change==='format')c.onFormatPick('csv');if(change==='away-back'){c.onIoLocalePick('he');c.onIoLocalePick('en');}if(change==='bootstrap')(c as any).projectGeneration++;if(change==='destroy')c.ngOnDestroy();fail?held.reject(new Error('PRIVATE')):held.resolve({key:'old'});await p;expect(create).not.toHaveBeenCalled();expect(click).not.toHaveBeenCalled();expect(c.exportError()).toBe(false);expect(c.exportNotice()).toBe('');});
 it('fixed failure leaves imports/local feedback intact and permits explicit retry',async()=>{const api={exportJson:jest.fn().mockRejectedValueOnce(new Error('PRIVATE')).mockResolvedValue({key:'Saved'})},c=make(api);c.notice.set('Import confirmed');c.error.set('Retained draft');await c.exportFile();expect(c.exportError()).toBe(true);expect(c.notice()).toBe('Import confirmed');expect(c.error()).toBe('Retained draft');await c.exportFile();expect(c.exportError()).toBe(false);expect(click).toHaveBeenCalledTimes(1);});
 it.each(['file','bundle','tmx'] as const)('current XML %s 422 offers a safe format alternative',async(kind)=>{
   const blocked=new ExportRequestError(422);
   blocked.message='PRIVATE';
   const fail=jest.fn().mockRejectedValue(blocked),c=make({exportText:fail,exportBundle:fail,exportTmx:fail});
   c.onFormatPick('resx'); c.notice.set('Import confirmed'); c.error.set('Retained draft');
   const method=kind==='file'?'exportFile':kind==='bundle'?'exportBundleFile':'exportTmxFile';
   await c[method]();
   expect(c.exportErrorMessage()).toContain('XML 1.0');
   expect(c.exportErrorMessage()).toContain(kind==='tmx'?'No file was downloaded.':'JSON');
   if(kind==='tmx')expect(c.exportErrorMessage()).not.toContain('JSON');
   expect(c.exportErrorMessage()).not.toContain('PRIVATE');
   expect(c.notice()).toBe('Import confirmed');expect(c.error()).toBe('Retained draft');
   expect(create).not.toHaveBeenCalled();expect(click).not.toHaveBeenCalled();
   c.onFormatPick('json');expect(c.exportErrorMessage()).toBe('');
 });
 it('download failure revokes object URL and releases pending',async()=>{const c=make({exportJson:jest.fn().mockResolvedValue({})});click.mockImplementation(()=>{throw new Error('PRIVATE');});await c.exportFile();expect(revoke).toHaveBeenCalledWith('blob:test');expect(c.exportError()).toBe(true);expect(c.exportPending()).toBe(false);});
 it('encoding change discards a late ASCII export and does not reuse it in another format',async()=>{
  const held=wait();
  const api={exportText:jest.fn().mockReturnValueOnce(held.promise).mockResolvedValue('unchanged'),exportBundle:jest.fn().mockResolvedValue(new Blob(['bundle']))};
  const c=make(api);
  c.onFormatPick('properties'); c.onPropertiesEncodingPick('ascii');
  const pending=c.exportFile();
  expect(api.exportText).toHaveBeenCalledWith('p','en','properties','main','ascii',undefined);
  c.onPropertiesEncodingPick('utf8'); held.resolve('late ASCII'); await pending;
  expect(click).not.toHaveBeenCalled(); expect(c.exportNotice()).toBe('');
  c.onPropertiesEncodingPick('ascii'); await c.exportBundleFile();
  expect(api.exportBundle).toHaveBeenCalledWith('p','properties','main','ascii');
  c.onFormatPick('po'); await c.exportFile();
  expect(api.exportText).toHaveBeenLastCalledWith('p','en','po','main',undefined,undefined);
 });
 it('changing CSV mode discards a pending raw download and changing formats resets safe mode',async()=>{
  const held=wait();
  const api={exportCsv:jest.fn().mockReturnValueOnce(held.promise).mockResolvedValue('safe output')};
  const c=make(api);
  c.onFormatPick('csv'); c.onCsvModePick('raw');
  const pending=c.exportFile();
  expect(api.exportCsv).toHaveBeenCalledWith('p','en','raw','main');
  c.onCsvModePick('safe'); held.resolve('late raw'); await pending;
  expect(click).not.toHaveBeenCalled(); expect(c.exportNotice()).toBe('');
  c.onCsvModePick('raw'); c.onFormatPick('json'); c.onFormatPick('csv');
  await c.exportFile();
  expect(api.exportCsv).toHaveBeenLastCalledWith('p','en',undefined,'main');
  expect(c.csvExportMode()).toBe('safe');
 });
 it('offers an explicit named XLIFF handoff only for a non-base locale',async()=>{
   const api={exportXliffHandoff:jest.fn().mockResolvedValue('<xliff/>'),exportText:jest.fn().mockResolvedValue('<xliff/>')};
   const c=make(api); c.project.set({slug:'test',baseLocale:'en'} as any); c.onFormatPick('xliff');
   const handoff=()=> (c as any).exportXliffHandoffFile();
   await handoff(); expect(api.exportXliffHandoff).not.toHaveBeenCalled();
   c.onIoLocalePick('fr'); await handoff();
   expect(api.exportXliffHandoff).toHaveBeenCalledWith('p','fr','main',undefined);
   expect((click.mock.instances[0] as HTMLAnchorElement).download).toBe('test.fr.for-translation.xlf');
   expect(c.exportNotice()).toContain('Source-only');
   await c.exportFile(); expect(api.exportText).toHaveBeenCalledWith('p','fr','xliff','main',undefined,undefined);
   c.onFormatPick('po'); await handoff(); expect(api.exportXliffHandoff).toHaveBeenCalledTimes(1);
 });
 it('sends the chosen XLIFF version on the file and handoff exports',async()=>{
   const api={exportXliffHandoff:jest.fn().mockResolvedValue('<xliff/>'),exportText:jest.fn().mockResolvedValue('<xliff/>')};
   const c=make(api); c.project.set({slug:'test',baseLocale:'en'} as any); c.onFormatPick('xliff'); c.onIoLocalePick('fr');
   expect(c.xliffVersion()).toBe('1.2'); expect(c.formatLabel()).toBe('XLIFF 1.2');
   c.xliffVersion.set('2.0');
   expect(c.formatLabel()).toBe('XLIFF 2.0');
   await c.exportFile(); expect(api.exportText).toHaveBeenLastCalledWith('p','fr','xliff','main',undefined,'2.0');
   expect(c.exportNotice()).toContain('XLIFF 2.0 exported');
   await c.exportXliffHandoffFile(); expect(api.exportXliffHandoff).toHaveBeenLastCalledWith('p','fr','main','2.0');
   c.onFormatPick('po'); expect(c.formatLabel()).toBe('PO (gettext)');
 });
 it('a 2.0 receipt error blocks the download and clears on choosing 1.2',async()=>{
   const c=make({exportText:jest.fn().mockRejectedValueOnce(new ExportRepresentationError('xliff-2.0')).mockResolvedValue('<xliff/>')});
   c.onFormatPick('xliff'); c.onXliffVersionPick('2.0'); await c.exportFile();
   expect(c.exportErrorMessage()).toContain('No file was downloaded. Try again or choose XLIFF 1.2.');
   expect(click).not.toHaveBeenCalled();
   c.onXliffVersionPick('1.2'); expect(c.exportErrorMessage()).toBe('');
   await c.exportFile(); expect(click).toHaveBeenCalledTimes(1);
 });
 it.each(['exportFile','exportXliffHandoffFile'] as const)('offers a manual 1.2 retry for a 2.0 key-name block in %s',async(method)=>{
   const blocked=new Xliff20ExportKeyNameError();blocked.message='PRIVATE';
   const api={exportText:jest.fn(),exportXliffHandoff:jest.fn()};
   const request=method==='exportFile'?api.exportText:api.exportXliffHandoff;
   request.mockRejectedValueOnce(blocked).mockResolvedValue('<xliff/>');
   const c=make(api);c.project.set({slug:'test',baseLocale:'en'} as any);c.onFormatPick('xliff');c.onIoLocalePick('he');
   c.onXliffVersionPick('2.0');await c[method]();
   expect(c.exportErrorMessage()).toContain('Select XLIFF 1.2 and run the same export');
   expect(c.exportErrorMessage()).not.toMatch(/PRIVATE|XML 1.0/);
   expect(click).not.toHaveBeenCalled();expect(request).toHaveBeenCalledTimes(1);
   c.onXliffVersionPick('1.2');expect(c.exportErrorMessage()).toBe('');
   await c[method]();expect(click).toHaveBeenCalledTimes(1);expect(request.mock.calls.at(-1)?.at(-1)).toBeUndefined();
 });
 it('changing the version away and back discards a pending export',async()=>{
   const held=wait(),c=make({exportText:jest.fn().mockReturnValue(held.promise)});
   c.onFormatPick('xliff'); c.onXliffVersionPick('2.0'); const pending=c.exportFile();
   c.onXliffVersionPick('1.2'); c.onXliffVersionPick('2.0'); held.resolve('<xliff/>'); await pending;
   expect(click).not.toHaveBeenCalled(); expect(c.exportNotice()).toBe('');
 });
 it('the 2.0 picker does not suppress the 1.2 ZIP or TMX downloads',async()=>{
   const c=make({exportBundle:jest.fn().mockResolvedValue(new Blob(['zip'])),exportTmx:jest.fn().mockResolvedValue('<tmx/>')});
   c.onFormatPick('xliff'); c.onXliffVersionPick('2.0'); await c.exportBundleFile();
   expect(c.exportNotice()).toContain('XLIFF 1.2'); await c.exportTmxFile();
   expect(c.exportNotice()).toContain('TMX 1.4'); expect(click).toHaveBeenCalledTimes(2);
 });
 it('a blocked XLIFF handoff offers regular XLIFF or base-locale JSON without downloading',async()=>{
   const c=make({exportXliffHandoff:jest.fn().mockRejectedValue(new ExportRequestError(422))});
   c.project.set({slug:'test',baseLocale:'en'} as any); c.onFormatPick('xliff'); c.onIoLocalePick('fr');
   await c.exportXliffHandoffFile();
   expect(c.exportErrorMessage()).toContain('regular XLIFF or export the base locale as JSON');
   expect(click).not.toHaveBeenCalled();
 });
 it('a late XLIFF handoff never downloads after a locale change',async()=>{
   const held=wait(),c=make({exportXliffHandoff:jest.fn().mockReturnValue(held.promise)});
   c.project.set({slug:'test',baseLocale:'en'} as any); c.onFormatPick('xliff'); c.onIoLocalePick('fr');
   const pending=(c as any).exportXliffHandoffFile();
   c.onIoLocalePick('he'); held.resolve('<xliff/>'); await pending;
   expect(click).not.toHaveBeenCalled(); expect(c.exportNotice()).toBe(''); expect(c.exportPending()).toBe(false);
 });
 it('CSV safety guidance and TMX project-wide scope remain explicit',async()=>{const c=make({exportCsv:jest.fn().mockResolvedValue('a'),exportTmx:jest.fn().mockResolvedValue('tm')});c.onFormatPick('csv');await c.exportFile();expect(c.exportNotice()).toContain('Spreadsheet-safe');await c.exportTmxFile();expect(c.exportNotice()).toContain('project-wide, export-only');});
});
