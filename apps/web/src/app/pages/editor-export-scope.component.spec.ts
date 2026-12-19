import { ExportRequestError } from '../api.service';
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
 it('CSV safety guidance and TMX project-wide scope remain explicit',async()=>{const c=make({exportCsv:jest.fn().mockResolvedValue('a'),exportTmx:jest.fn().mockResolvedValue('tm')});c.onFormatPick('csv');await c.exportFile();expect(c.exportNotice()).toContain('Spreadsheet-safe');await c.exportTmxFile();expect(c.exportNotice()).toContain('project-wide, export-only');});
});
