import { AndroidXmlExportKeyNameError, AndroidXmlExportPositionalError, ApiService, ArbReservedKeyExportError, ExportRequestError } from './api.service';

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
