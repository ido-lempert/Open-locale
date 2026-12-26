import { TextEncoder } from 'node:util';
import { ResxCatalogRejection, XliffCatalogRejection } from '../api.service';
import { EditorComponent } from './editor.component';

const wait=()=>{let resolve!:(v:any)=>void,reject!:(e:Error)=>void;const promise=new Promise<any>((a,b)=>{resolve=a;reject=b;});return{promise,resolve,reject};};
const make=(api:any)=>new EditorComponent(api,{snapshot:{paramMap:{get:()=> 'p'}}} as any);
const event=(text:any,name='a.json')=>({target:{value:'file',files:[{name,arrayBuffer:()=>Promise.resolve(text).then(value => new TextEncoder().encode(value).buffer)}]}} as any);
const result={keysCreated:1,translationsUpserted:1,unchangedSkipped:0,failed:0,locale:'en',branch:'main'};
describe('single-file import captured scope',()=>{
 for(const change of ['branch','locale','format','reload','destroy'])it(`${change} during file read sends nothing`,async()=>{const held=wait(),api={importPayload:jest.fn(),listKeys:jest.fn().mockResolvedValue([])},c=make(api);const p=c.importFile(event(held.promise));if(change==='branch')await c.switchBranch('other');if(change==='locale')c.onIoLocalePick('he');if(change==='format')c.onFormatPick('csv');if(change==='reload')await c.reload();if(change==='destroy')c.ngOnDestroy();held.resolve('{}');await p;expect(api.importPayload).not.toHaveBeenCalled();expect(c.importConflict()).toBeNull();});
 it('newer file read wins and old read cannot import',async()=>{const held=wait(),api={importPayload:jest.fn().mockResolvedValue({...result,dryRun:true})},c=make(api);const old=c.previewFile(event(held.promise));await c.previewFile(event(Promise.resolve('{"new":"value"}')));held.resolve('{"old":"value"}');await old;expect(api.importPayload).toHaveBeenCalledTimes(1);expect(api.importPayload.mock.calls[0][2]).toEqual({entries:{new:'value'}});});
 it('conflict invalidated by locale change cannot retarget write',async()=>{const api={importPayload:jest.fn()},c=make(api);c.onFormatPick('csv');await c.importFile(event(Promise.resolve('{}')));expect(c.importConflict()).not.toBeNull();c.onIoLocalePick('he');await c.resolveImportConflict(true);expect(api.importPayload).not.toHaveBeenCalled();});
 it('conflict resolution sends captured scope once while pending',async()=>{const held=wait(),api={importPayload:jest.fn().mockReturnValue(held.promise),listKeys:jest.fn().mockResolvedValue([])},c=make(api);c.onFormatPick('csv');await c.importFile(event(Promise.resolve('{}')));const p=c.resolveImportConflict(true);await c.resolveImportConflict(true);await c.importFile(event(Promise.resolve('{}')));expect(api.importPayload).toHaveBeenCalledTimes(1);expect(api.importPayload).toHaveBeenCalledWith('p','en',{entries:{}},'main',false);held.resolve({...result,locale:'en',importId:'fixture-run'});await p;expect(api.listKeys).toHaveBeenCalled();expect(c.importPending()).toBe(false);});
 for(const failed of [false,true])it(`late ${failed?'error':'success'} after scope change never replaces feedback or reloads`,async()=>{const held=wait(),api={importPayload:jest.fn().mockReturnValue(held.promise),listKeys:jest.fn().mockResolvedValue([])},c=make(api);const p=c.importFile(event(Promise.resolve('{}')));await Promise.resolve();await Promise.resolve();expect(api.importPayload).toHaveBeenCalledTimes(1);c.onIoLocalePick('he');c.notice.set('new scope');failed?held.reject(new Error('PRIVATE')):held.resolve(result);await p;expect(api.listKeys).not.toHaveBeenCalled();expect(c.notice()).toBe('new scope');expect(c.error()).toBe('');expect(c.importPending()).toBe(false);});
 it('rejects duplicate decoded JSON names before preview or import and accepts a corrected file', async () => {
   const api = { importPayload: jest.fn().mockResolvedValue({...result, dryRun:true}) }, c = make(api);
   const duplicate = '\uFEFF'+String.raw`{"outer":{"private-name":"private-value","private-nam\u0065":"different"}}`;
   for (const pick of [c.previewFile.bind(c), c.importFile.bind(c)]) {
     await pick(event(duplicate));
     expect(api.importPayload).not.toHaveBeenCalled();
     expect(c.error()).toBe('Translation JSON has duplicate names. Keep only one copy of each name in the same object. Nothing was sent.');
     expect(c.importPending()).toBe(false);
     expect(c.importWritePending()).toBe(false);
     expect(c.keysError()).toBe(false);
   }
   const distinct = {a:{label:'literal {"label":"value"}'},b:{label:'separate'}};
   await c.previewFile(event(JSON.stringify(distinct)));
   expect(api.importPayload).toHaveBeenCalledWith('p','en',{entries:distinct},'main',true);
 });
 const bytePick=(bytes:Uint8Array,name:string)=>({target:{value:'file',files:[{name,arrayBuffer:()=>Promise.resolve(bytes.buffer)}]}} as any);
 function utf16(text:string, little:boolean) {
   const data = new Uint8Array(2 + text.length * 2), view = new DataView(data.buffer);
   view.setUint16(0, 0xfeff, little);
   for (let i=0;i<text.length;i++) view.setUint16(2+i*2,text.charCodeAt(i),little);
   return data;
 }
 it.each([true,false])('decodes BOM-marked UTF-16 .strings without replacement characters (little=%s)',async little=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,dryRun:true})},c=make(api);
   const text='"greeting" = "שלום 😀";';
   await c.previewFile(bytePick(utf16(text,little),'locale.strings'));
   expect(api.importPayload).toHaveBeenCalledWith('p','en',{strings:text},'main',true);
   expect(c.notice()).toContain('nothing imported');
 });
 it.each([true,false])('previews BOM-marked UTF-16 XLIFF with exact Unicode (little=%s)',async little=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,dryRun:true})},c=make(api);
   const text='<?xml version="1.0" encoding="UTF-16"?><xliff><file><body><trans-unit id="hello"><source>Hello</source><target>שלום 😀</target></trans-unit></body></file></xliff>';
   await c.previewFile(bytePick(utf16(text,little),little?'locale.xlf':'locale.xliff'));
   expect(api.importPayload).toHaveBeenCalledWith('p','en',{xliff:text},'main',true);
   expect(c.notice()).toContain('nothing imported');
 });
 it('rejects malformed or BOM-less UTF-16 XLIFF locally, without quoting file data',async()=>{
   const api={importPayload:jest.fn()},c=make(api);
   for (const data of [new Uint8Array([0xff,0xfe,0x00,0xd8]), new Uint8Array([0xfe,0xff,0x00]), utf16('<xliff>PRIVATE</xliff>',true).slice(2)]) {
     await c.previewFile(bytePick(data,'invalid.xlf'));
     expect(c.error()).toContain('UTF-16 with a BOM');
     expect(c.error()).toContain('Nothing was sent.');
     expect(c.error()).not.toContain('PRIVATE');
   }
   expect(api.importPayload).not.toHaveBeenCalled();
 });
 it.each([true,false])('previews BOM-marked UTF-16 RESX without losing Unicode (little=%s)',async little=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,dryRun:true})},c=make(api);
   const text='<?xml version="1.0" encoding="utf-16"?><root><data name="title"><value>שלום 😀</value></data></root>';
   await c.previewFile(bytePick(utf16(text,little),'resources.resx'));
   expect(api.importPayload).toHaveBeenCalledWith('p','en',{resx:text},'main',true);
   expect(c.notice()).toContain('nothing imported');
 });
 it('refuses malformed or BOM-less UTF-16 RESX before sending',async()=>{
   const api={importPayload:jest.fn()},c=make(api);
   for (const data of [new Uint8Array([0xff,0xfe,0x61]), utf16('<root>PRIVATE</root>',false).slice(2)]) {
     await c.previewFile(bytePick(data,'invalid.resx'));
     expect(c.error()).toContain('RESX file is not valid UTF-8 or UTF-16 with a BOM');
     expect(c.error()).toContain('Nothing was sent.');
     expect(c.error()).not.toContain('PRIVATE');
   }
   expect(api.importPayload).not.toHaveBeenCalled();
 });
 const androidUtf16 = '<?xml version="1.0" encoding="utf-16"?><resources><string name="title">שלום 😀</string></resources>';
 it.each([true,false])('previews BOM-marked UTF-16 Android XML (little=%s)',async little=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,dryRun:true})},c=make(api);
   await c.previewFile(bytePick(utf16(androidUtf16,little),'strings.xml'));
   expect(api.importPayload).toHaveBeenCalledWith('p','en',{xml:androidUtf16},'main',true);
   expect(c.notice()).toContain('nothing imported');
 });
 it.each([new Uint8Array([0xfe,0xff,0xd8,0x00]),utf16(androidUtf16,true).slice(2)])('refuses malformed or BOM-less UTF-16 Android XML locally',async data=>{
   const api={importPayload:jest.fn()},c=make(api);
   await c.previewFile(bytePick(data,'strings.xml'));
   expect(c.error()).toContain('Android XML file is not valid UTF-8 or UTF-16 with a BOM');
   expect(c.error()).toContain('Nothing was sent.');
   expect(api.importPayload).not.toHaveBeenCalled();
 });
 const stringsdictUtf16 = '<?xml version="1.0" encoding="UTF-16"?><plist version="1.0"><dict><key>count</key><dict>' +
   '<key>NSStringFormatSpecTypeKey</key><string>NSStringPluralRuleType</string><key>other</key><string>פריטים 😀</string></dict></dict></plist>';
 it.each([true,false])('previews BOM-marked UTF-16 iOS stringsdict (little=%s)',async little=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,dryRun:true})},c=make(api);
   await c.previewFile(bytePick(utf16(stringsdictUtf16,little),'Localizable.stringsdict'));
   expect(api.importPayload).toHaveBeenCalledWith('p','en',{stringsdict:stringsdictUtf16},'main',true);
   expect(c.notice()).toContain('nothing imported');
 });
 it('refuses malformed and BOM-less UTF-16 iOS stringsdict before sending',async()=>{
   const api={importPayload:jest.fn()},c=make(api);
   for (const data of [new Uint8Array([0xff,0xfe,0x00,0xd8]),utf16(stringsdictUtf16,false).slice(2)]) {
     await c.previewFile(bytePick(data,'Localizable.stringsdict'));
     expect(c.error()).toContain('iOS .stringsdict file is not valid UTF-8 or UTF-16 with a BOM');
     expect(c.error()).toContain('Nothing was sent.');
   }
   expect(api.importPayload).not.toHaveBeenCalled();
 });
 it('keeps UTF-16 format conflict explicit and rejects it under the wrong format',async()=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,dryRun:true})},c=make(api);
   const file=()=>bytePick(utf16('"hello" = "value";',true),'locale.strings');
   c.onFormatPick('json');
   await c.previewFile(file());
   expect(c.importConflict()).not.toBeNull();
   expect(api.importPayload).not.toHaveBeenCalled();
   await c.resolveImportConflict(false);
   expect(c.error()).toContain('not valid UTF-8');
   expect(api.importPayload).not.toHaveBeenCalled();
   await c.previewFile(file());
   await c.resolveImportConflict(true);
   expect(api.importPayload).toHaveBeenCalledTimes(1);
 });
 it('malformed UTF-16 bytes send nothing',async()=>{
   const api={importPayload:jest.fn()},c=make(api);
   await c.previewFile(bytePick(new Uint8Array([0xff,0xfe,0x00,0xd8]),'invalid.strings'));
   expect(c.error()).toContain('UTF-16 with a BOM');
   expect(api.importPayload).not.toHaveBeenCalled();
 });
 it('read failure fixed/no request',async()=>{const api={importPayload:jest.fn()},c=make(api);await c.importFile(event(Promise.reject(new Error('PRIVATE'))));expect(c.error()).toBe('File could not be read. Pick it again to try again.');expect(api.importPayload).not.toHaveBeenCalled();});
 it('a failed XLIFF preview gives fixed format guidance without printing server text',async()=>{
   const api={importPayload:jest.fn().mockRejectedValue(new Error('PRIVATE')),listKeys:jest.fn()}, c=make(api);
   c.onFormatPick('xliff');
   await c.previewFile(event(Promise.resolve('<xliff version="2.0"></xliff>'),'input.xlf'));
   expect(c.error()).toContain('plain-text XLIFF 1.2 or 2.0');
   expect(c.error()).toContain('one target locale');
   expect(c.error()).not.toContain('PRIVATE');
   expect(c.notice()).toBe('');
   expect(api.listKeys).not.toHaveBeenCalled();
 });
 it.each([
  ['android','input.xml','<resources/>','directly inside <resources>'],
  ['resx','input.resx','<root></root>','directly inside <root>'],
  ['xliff','input.xlf','<xliff></xliff>','Keep groups inside the body'],
 ] as const)('a failed %s XML preview explains supported structure without echoing server text',async(fmt,name,text,hint)=>{
   const api={importPayload:jest.fn().mockRejectedValue(new Error('PRIVATE')),listKeys:jest.fn()}, c=make(api);
   c.onFormatPick(fmt);
   await c.previewFile(event(Promise.resolve(text),name));
   expect(c.error()).toContain(hint);
   expect(c.error()).not.toContain('PRIVATE');
   expect(c.notice()).toBe('');
   expect(api.listKeys).not.toHaveBeenCalled();
 });
 it.each([true, false])('guides a corrected RESX file after a confirmed rejection (preview=%s)', async dryRun => {
   const rejection = new ResxCatalogRejection();
   rejection.message = 'PRIVATE_SERVER_DETAIL';
   const api = {importPayload: jest.fn().mockRejectedValue(rejection), listKeys: jest.fn()};
   const c = make(api);
   c.onFormatPick('resx');
   const choose = dryRun ? c.previewFile.bind(c) : c.importFile.bind(c);
   const text = '<root><data name="a"><value>Saved</value><unsupported/></data></root>';
   await choose(event(text, 'resources.resx'));
   expect(c.error()).toContain('No changes were made');
   expect(c.error()).toContain('one <value> and an optional plain <comment>');
   expect(c.error()).toContain('directly inside <root>');
   expect(c.error()).toContain('Preview the corrected file');
   expect(c.error()).not.toContain('PRIVATE_SERVER_DETAIL');
   expect(c.importPending()).toBe(false);
   expect(api.listKeys).not.toHaveBeenCalled();
 });
 it.each([true, false])('gives the distinct XLIFF 1.2 and 2.0 repair steps after a confirmed rejection (preview=%s)', async dryRun => {
   const rejection = new XliffCatalogRejection();
   rejection.message = 'PRIVATE_SERVER_DETAIL';
   const api = {importPayload: jest.fn().mockRejectedValue(rejection), listKeys: jest.fn()};
   const c = make(api);
   c.onFormatPick('xliff');
   const choose = dryRun ? c.previewFile.bind(c) : c.importFile.bind(c);
   await choose(event('<xliff version="2.0"></xliff>', 'locale.xlf'));
   expect(c.error()).toContain('No changes were made');
   expect(c.error()).toContain('For 2.0, use one <segment> per <unit>');
   expect(c.error()).toContain('For 1.2, keep groups inside <body>');
   expect(c.error()).toContain('Preview the corrected file');
   expect(c.error()).not.toContain('PRIVATE_SERVER_DETAIL');
   expect(c.importPending()).toBe(false);
   expect(api.listKeys).not.toHaveBeenCalled();
 });
 it('shows XLIFF units without targets separately from unchanged or failed translations',async()=>{
   const text='<xliff><trans-unit id="source.only"><source>Source</source></trans-unit></xliff>';
   const receipt={keysCreated:0,translationsUpserted:0,unchangedSkipped:0,failed:0,untranslatedSkipped:1,nonTranslatableSkipped:2,locale:'en',branch:'main'};
   const api={importPayload:jest.fn().mockResolvedValueOnce({...receipt,dryRun:true}).mockResolvedValueOnce({...receipt,importId:'fixture-run'}),listKeys:jest.fn().mockResolvedValue([])},c=make(api);
   c.onFormatPick('xliff');
   await c.previewFile(event(Promise.resolve(text),'fixture.xlf'));
   expect(c.notice()).toContain('1 unit without a target would be skipped');
   expect(c.notice()).toContain('2 units marked do not translate would be skipped');
   expect(c.notice()).toContain('0 unchanged');
   expect(api.listKeys).not.toHaveBeenCalled();
   await c.importFile(event(Promise.resolve(text),'fixture.xlf'));
   expect(c.notice()).toContain('1 unit without a target was skipped');
   expect(c.notice()).toContain('2 units marked do not translate were skipped');
   expect(c.importWarningNotice()).toBe('');
 });
 it('shows Android protected resource counts in previews and imports',async()=>{
   const receipt={...result,nonTranslatableSkipped:2,locale:'en'};
   const api={importPayload:jest.fn().mockResolvedValueOnce({...receipt,dryRun:true}).mockResolvedValueOnce({...receipt,importId:'android-run'}),listKeys:jest.fn().mockResolvedValue([])},c=make(api);
   c.onFormatPick('android');
   await c.previewFile(event(Promise.resolve('<resources/>'),'strings.xml'));
   expect(c.notice()).toContain('2 units marked do not translate would be skipped');
   await c.importFile(event(Promise.resolve('<resources/>'),'strings.xml'));
   expect(c.notice()).toContain('2 units marked do not translate were skipped');
 });
 it('keeps partial XLIFF feedback marked as a warning when it also reports skipped units',async()=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,failed:1,untranslatedSkipped:2,locale:'en',importId:'fixture-run'}),listKeys:jest.fn().mockResolvedValue([])},c=make(api);
   c.onFormatPick('xliff');
   await c.importFile(event(Promise.resolve('<xliff/>'),'fixture.xlf'));
   expect(c.notice()).toContain('1 failed key');
   expect(c.notice()).toContain('2 units without a target were skipped');
   expect(c.importWarningNotice()).toBe(c.notice());
 });
 it('malformed preview receipt never claims nothing was imported',async()=>{
   for(const bad of [{},{keysCreated:1},{keysCreated:0,translationsUpserted:0,unchangedSkipped:0,failed:'0'},{keysCreated:-1,translationsUpserted:0,unchangedSkipped:0,failed:0}]) {
     const api={importPayload:jest.fn().mockResolvedValue(bad),listKeys:jest.fn()}, c=make(api);
     await c.previewFile(event(Promise.resolve('{"a":"b"}')));
     expect(c.error()).toContain('Import preview unavailable');
     expect(c.notice()).toBe('');
     expect(c.notice()).not.toContain('nothing imported');
     expect(api.listKeys).not.toHaveBeenCalled();
   }
 });
 it.each([result, {...result,dryRun:false}, {...result,dryRun:true,importId:'fixture-run'}])('does not confirm a preview for a non-preview receipt: %j', async receipt => {
   const api={importPayload:jest.fn().mockResolvedValue(receipt),listKeys:jest.fn()},c=make(api);
   const cell=c.cell('k','en');
   cell.update(x=>({...x,value:'retained draft'}));
   await c.previewFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.notice()).toBe('');
   expect(c.error()).toContain('Preview result could not be confirmed');
   expect(c.keysError()).toBe(true);
   expect(cell().value).toBe('retained draft');
   await c.importFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.error()).toContain('Import unavailable');
   expect(api.listKeys).not.toHaveBeenCalled();
   expect(api.importPayload).toHaveBeenCalledTimes(1);
 });
 it.each([undefined,'he','private response text'])('does not confirm a preview with an unmatched locale: %s',async locale=>{
   const api={importPayload:jest.fn().mockResolvedValueOnce({...result,dryRun:true,locale}).mockResolvedValueOnce({...result,dryRun:true}),listKeys:jest.fn()},c=make(api);
   const cell=c.cell('k','en');
   cell.update(x=>({...x,value:'retained draft'}));
   await c.previewFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.notice()).toBe('');
   expect(c.error()).toContain('selected locale');
   expect(c.error()).not.toContain('private response text');
   expect(c.keysError()).toBe(false);
   expect(cell().value).toBe('retained draft');
   expect(api.importPayload).toHaveBeenCalledTimes(1);
   expect(api.listKeys).not.toHaveBeenCalled();
   await c.previewFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.notice()).toContain('nothing imported');
   expect(c.error()).toBe('');
   expect(api.importPayload).toHaveBeenCalledTimes(2);
   expect(api.listKeys).not.toHaveBeenCalled();
 });
 it.each([undefined,'other','private response text'])('does not confirm a preview with an unmatched branch: %s',async branch=>{
   const api={importPayload:jest.fn().mockResolvedValueOnce({...result,dryRun:true,branch}).mockResolvedValueOnce({...result,dryRun:true}),listKeys:jest.fn()},c=make(api);
   const cell=c.cell('k','en');
   cell.update(x=>({...x,value:'retained draft'}));
   await c.previewFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.notice()).toBe('');
   expect(c.error()).toContain('selected branch');
   expect(c.error()).not.toContain('private response text');
   expect(c.keysError()).toBe(false);
   expect(cell().value).toBe('retained draft');
   expect(api.importPayload).toHaveBeenCalledTimes(1);
   expect(api.listKeys).not.toHaveBeenCalled();
   await c.previewFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.notice()).toContain('nothing imported');
   expect(c.error()).toBe('');
   expect(api.importPayload).toHaveBeenCalledTimes(2);
   expect(api.listKeys).not.toHaveBeenCalled();
 });
 it('confirms an explicit dry-run receipt without read or write',async()=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,dryRun:true}),listKeys:jest.fn()}, c=make(api);
   await c.previewFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.notice()).toContain('nothing imported');
   expect(c.keysError()).toBe(false);
   expect(api.importPayload).toHaveBeenCalledWith('p','en',{entries:{a:'b'}},'main',true);
   expect(api.listKeys).not.toHaveBeenCalled();
 });
 it('malformed write receipt is unconfirmed, keeps drafts and never replays',async()=>{
   const api={importPayload:jest.fn().mockResolvedValue({keysCreated:1}),listKeys:jest.fn().mockResolvedValue([])}, c=make(api);
   await c.importFile(event(Promise.resolve('{"a":"b"}')));
   expect(api.importPayload).toHaveBeenCalledTimes(1);
   expect(c.error()).toContain('could not be confirmed');
   expect(c.notice()).toBe('');
   expect(api.listKeys).not.toHaveBeenCalled();
   expect(c.importPending()).toBe(false);
 });
 it.each([
   {...result,locale:'en',dryRun:true},
   {...result,locale:'en',importId:'fixture-run',dryRun:true},
   {...result,locale:'en',importId:' '},
   {...result,locale:'he',importId:'fixture-run'},
 ])('does not report a write from an unconfirmed receipt: %j',async receipt=>{
   const api={importPayload:jest.fn().mockResolvedValue(receipt),listKeys:jest.fn().mockResolvedValue([])},c=make(api);
   await c.importFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.error()).toContain('Import result could not be confirmed');
   expect(c.notice()).toBe('');
   expect(c.keysError()).toBe(true);
   expect(api.listKeys).not.toHaveBeenCalled();
   await c.importFile(event(Promise.resolve('{"a":"b"}')));
   expect(api.importPayload).toHaveBeenCalledTimes(1);
 });
 it.each([undefined,'other','private response branch'])('does not confirm a write with an unmatched branch: %s',async branch=>{
   const api={importPayload:jest.fn().mockResolvedValue({...result,branch,importId:'fixture-run'}),listKeys:jest.fn().mockResolvedValue([])},c=make(api);
   await c.importFile(event(Promise.resolve('{"a":"b"}')));
   expect(c.error()).toContain('Import result could not be confirmed');
   expect(c.error()).not.toContain('private response branch');
   expect(c.notice()).toBe('');
   expect(c.keysError()).toBe(true);
   expect(api.listKeys).not.toHaveBeenCalled();
   await c.importFile(event(Promise.resolve('{"a":"b"}')));
   expect(api.importPayload).toHaveBeenCalledTimes(1);
 });
 it('unknown write fixed/no automatic replay',async()=>{const api={importPayload:jest.fn().mockRejectedValue(new Error('PRIVATE'))},c=make(api);await c.importFile(event(Promise.resolve('{}')));expect(api.importPayload).toHaveBeenCalledTimes(1);expect(c.error()).toContain('could not be confirmed');expect(c.error()).not.toContain('PRIVATE');});
});
