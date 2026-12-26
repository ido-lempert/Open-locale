import { TextDecoder as NodeTextDecoder } from 'node:util';
import { AndroidXmlExportKeyNameError, AndroidXmlExportPositionalError, ApiService, ArbReservedKeyExportError, ExportRepresentationError, ExportRequestError, Xliff20ExportKeyNameError } from './api.service';

describe('ARB export rejection identity', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    ['file', 'arb', 422, 'ARB_RESERVED_KEY', true],
    ['bundle', 'arb', 422, 'ARB_RESERVED_KEY', true],
    ['file', 'arb', 422, 'DIFFERENT', false],
    ['file', 'arb', 503, 'ARB_RESERVED_KEY', false],
    ['bundle', 'resx', 422, 'ARB_RESERVED_KEY', false],
  ] as const)('classifies %s %s only with the exact status and code', async (kind, format, status, code, recognized) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>({code,message:'private fixture message'})});
    const api = new ApiService();
    const request = kind === 'file' ? api.exportText('p','en',format) : api.exportBundle('p',format);
    if (recognized) await expect(request).rejects.toBeInstanceOf(ArbReservedKeyExportError);
    else await expect(request).rejects.not.toBeInstanceOf(ArbReservedKeyExportError);
    await expect(request).rejects.toBeInstanceOf(ExportRequestError);
    await expect(request).rejects.not.toThrow('private fixture message');
  });
});


describe('Android XML export key name rejection', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    ['file','android',422,'ANDROID_XML_EXPORT_KEY_NAME',true],
    ['bundle','android',422,'ANDROID_XML_EXPORT_KEY_NAME',true],
    ['file','android',422,'ARB_RESERVED_KEY',false],
    ['file','android',400,'ANDROID_XML_EXPORT_KEY_NAME',false],
    ['bundle','arb',422,'ANDROID_XML_EXPORT_KEY_NAME',false],
  ] as const)('requires matching %s %s status and code', async (kind,format,status,code,recognized) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>({code,message:'private fixture name'})});
    const api = new ApiService();
    const result = kind === 'file' ? api.exportText('p','en',format) : api.exportBundle('p',format);
    if (recognized) await expect(result).rejects.toBeInstanceOf(AndroidXmlExportKeyNameError);
    else await expect(result).rejects.not.toBeInstanceOf(AndroidXmlExportKeyNameError);
    await expect(result).rejects.toBeInstanceOf(ExportRequestError);
    await expect(result).rejects.not.toThrow('private fixture name');
  });
});

describe('Android XML positional export rejection', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    ['file','android',422,true], ['bundle','android',422,true],
    ['file','android',400,false], ['bundle','arb',422,false],
  ] as const)('requires matching %s %s status and code', async (kind,format,status,recognized) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>({code:'ANDROID_XML_EXPORT_POSITIONAL',message:'private fixture text'})});
    const api = new ApiService();
    const result = kind === 'file' ? api.exportText('p','en',format) : api.exportBundle('p',format);
    if (recognized) await expect(result).rejects.toBeInstanceOf(AndroidXmlExportPositionalError);
    else await expect(result).rejects.not.toBeInstanceOf(AndroidXmlExportPositionalError);
    await expect(result).rejects.not.toThrow('private fixture text');
  });
});

describe('XLIFF 2.0 key-name export rejection', () => {
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    ['file','2.0',422,'XLIFF_20_EXPORT_KEY_NAME',true],
    ['handoff','2.0',422,'XLIFF_20_EXPORT_KEY_NAME',true],
    ['file',undefined,422,'XLIFF_20_EXPORT_KEY_NAME',false],
    ['handoff',undefined,422,'XLIFF_20_EXPORT_KEY_NAME',false],
    ['file','2.0',400,'XLIFF_20_EXPORT_KEY_NAME',false],
    ['handoff','2.0',422,'DIFFERENT',false],
  ] as const)('uses a distinct error only for the exact %s request and response', async (kind,version,status,code,recognized) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>({code,message:'private fixture name'})});
    const api = new ApiService();
    const result = kind === 'file' ? api.exportText('p','he','xliff','main',undefined,version) : api.exportXliffHandoff('p','he','main',version);
    if (recognized) await expect(result).rejects.toBeInstanceOf(Xliff20ExportKeyNameError);
    else await expect(result).rejects.not.toBeInstanceOf(Xliff20ExportKeyNameError);
    await expect(result).rejects.toBeInstanceOf(ExportRequestError);
    await expect(result).rejects.not.toThrow('private fixture name');
  });
});

describe('XLIFF 2.0 browser export confirmation', () => {
  const originalFetch = globalThis.fetch;
  const originalDecoder = globalThis.TextDecoder;
  const text = '\uFEFF<xliff version="2.0">Olá</xliff>';
  const version = 'X-OpenLocale-XLIFF-Version';
  const handoff = 'X-OpenLocale-XLIFF-Include-Untranslated';
  const valid = {[version]: '2.0', [handoff]: 'true', 'content-type': 'application/x-xliff+xml; charset=utf-8'};
  beforeEach(() => { Object.assign(globalThis, {TextDecoder: NodeTextDecoder}); });
  afterEach(() => { globalThis.fetch = originalFetch; Object.assign(globalThis, {TextDecoder: originalDecoder}); });
  function fixture(headers: Record<string,string>, bytes = Uint8Array.from(Buffer.from(text))) {
    const arrayBuffer = jest.fn().mockResolvedValue(bytes.buffer);
    globalThis.fetch = jest.fn().mockResolvedValue({ok:true, headers:{get: (key: string) => headers[key] ?? null},
      text: async () => text, arrayBuffer});
    return {api: new ApiService(), arrayBuffer};
  }
  it('requests the named branch version and uses both receipts for the handoff', async () => {
    const {api} = fixture(valid);
    await expect(api.exportText('p','he','xliff','release/one',undefined,'2.0')).resolves.toBe(text);
    expect(globalThis.fetch).toHaveBeenLastCalledWith('/api/projects/p/export/he/xliff?branch=release%2Fone&version=2.0', expect.anything());
    await expect(api.exportXliffHandoff('p','he','release/one','2.0')).resolves.toBe(text);
    expect(globalThis.fetch).toHaveBeenLastCalledWith('/api/projects/p/export/he/xliff?includeUntranslated=true&branch=release%2Fone&version=2.0', expect.anything());
  });
  it('blocks a response without a version receipt before reading the body', async () => {
    const {api,arrayBuffer} = fixture({[handoff]:'true','content-type':'application/x-xliff+xml'});
    await expect(api.exportText('p','he','xliff','main',undefined,'2.0')).rejects.toMatchObject({representation:'xliff-2.0'});
    await expect(api.exportXliffHandoff('p','he','main','2.0')).rejects.toMatchObject({representation:'xliff-2.0'});
    expect(arrayBuffer).not.toHaveBeenCalled();
    await expect(api.exportXliffHandoff('p','he','main')).resolves.toBe(text);
  });
  it('requires the handoff receipt independently of the 2.0 confirmation', async () => {
    const {api} = fixture({[version]:'2.0','content-type':'application/x-xliff+xml'});
    await expect(api.exportXliffHandoff('p','he','main','2.0')).rejects.toMatchObject({representation:'xliff-handoff'});
  });
  it('refuses mismatched versions, incorrect MIME and malformed UTF-8 for an explicit 2.0 request', async () => {
    for (const [headers, bytes] of [
      [{...valid,[version]:'1.2'}, undefined],
      [{...valid,'content-type':'text/html'}, undefined],
      [valid, Uint8Array.from([0xff])],
    ] as const) {
      const {api} = fixture(headers, bytes);
      await expect(api.exportText('p','he','xliff','main',undefined,'2.0')).rejects.toBeInstanceOf(ExportRepresentationError);
    }
  });
});
