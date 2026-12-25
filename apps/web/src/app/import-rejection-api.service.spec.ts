import { AndroidXmlApostropheRejection, AndroidXmlCatalogRejection, AndroidXmlNamespaceRejection, AndroidXmlReferenceRejection, ApiService, ArbCatalogRejection, ArbLocaleRejection, CsvCatalogRejection, GettextCatalogRejection, GettextCharsetRejection, ImportTextRejection, IosStringsCatalogRejection, IosStringsdictCatalogRejection, JsonImportDepthRejection, JsonImportKeyCollision, PoPluralRejection, PotTemplateRejection, PropertiesCatalogRejection, ResxCatalogRejection, ResxWhitespaceModeRejection, XliffCatalogRejection, XliffEquivalenceModeRejection, XliffTargetLocaleMismatch, XliffWhitespaceModeRejection, XmlImportCharacterRejection, YamlCatalogRejection, YamlDirectiveRejection } from './api.service';

describe('POT import rejection identity', () => {
  const code = 'POT_TRANSLATIONS_NOT_ALLOWED';
  const text = 'fixture server message';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {pot:'fixture'}, code, true],
    [400, {pot:'fixture'}, 'different-code', false],
    [400, {po:'fixture'}, code, false],
    [500, {pot:'fixture'}, code, false],
  ])('requires the expected status, payload and code (HTTP %s)', async (status, payload, responseCode, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>({code:responseCode,message:text})});
    const result = new ApiService().importPayload('project','en',payload,'main',false);
    if (classified) await expect(result).rejects.toBeInstanceOf(PotTemplateRejection);
    else {
      await expect(result).rejects.not.toBeInstanceOf(PotTemplateRejection);
      await expect(result).rejects.toThrow(text);
    }
  });
});


describe('YAML catalog rejection identity', () => {
  const code = 'YAML_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {yaml:'fixture'}, {code}, true],
    [400, {yaml:'fixture'}, {message:code}, false],
    [400, {yaml:'fixture'}, {code:'POT_TRANSLATIONS_NOT_ALLOWED'}, false],
    [400, {pot:'fixture'}, {code}, false],
    [500, {yaml:'fixture'}, {code}, false],
  ])('requires the expected status, YAML payload and dedicated code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main',false);
    if (classified) await expect(result).rejects.toBeInstanceOf(YamlCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(YamlCatalogRejection);
  });
});


describe('YAML directive rejection identity', () => {
  const code = 'YAML_DIRECTIVE_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {yaml:'fixture'}, {code}, true],
    [400, {yaml:'fixture'}, {message:code}, false],
    [400, {yaml:'fixture'}, {code:'YAML_CATALOG_REJECTED'}, false],
    [400, {pot:'fixture'}, {code}, false],
    [500, {yaml:'fixture'}, {code}, false],
  ])('requires the expected status, YAML payload and dedicated code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main',false);
    if (classified) await expect(result).rejects.toBeInstanceOf(YamlDirectiveRejection);
    else await expect(result).rejects.not.toBeInstanceOf(YamlDirectiveRejection);
  });
});


describe('iOS .strings rejection identity', () => {
  const code = 'IOS_STRINGS_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {strings:'fixture'}, {code}, true],
    [400, {strings:'fixture'}, {message:code}, false],
    [400, {stringsdict:'fixture'}, {code}, false],
    [400, {strings:'fixture'}, {code:'YAML_CATALOG_REJECTED'}, false],
    [500, {strings:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(IosStringsCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(IosStringsCatalogRejection);
  });
});

describe('RESX catalog rejection identity', () => {
  const code = 'RESX_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {resx:'fixture'}, {code}, true],
    [400, {resx:'fixture'}, {message:code}, false],
    [400, {strings:'fixture'}, {code}, false],
    [400, {resx:'fixture'}, {code:'YAML_CATALOG_REJECTED'}, false],
    [500, {resx:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(ResxCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(ResxCatalogRejection);
  });
});

describe('XLIFF locale mismatch identity', () => {
  const code = 'XLIFF_TARGET_LOCALE_MISMATCH';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xliff:'fixture'}, {code}, true],
    [400, {xliff:'fixture'}, {message:code}, false],
    [400, {resx:'fixture'}, {code}, false],
    [400, {xliff:'fixture'}, {code:'RESX_CATALOG_REJECTED'}, false],
    [500, {xliff:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(XliffTargetLocaleMismatch);
    else await expect(result).rejects.not.toBeInstanceOf(XliffTargetLocaleMismatch);
  });
});

describe('XLIFF catalog rejection identity', () => {
  const code = 'XLIFF_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xliff:'fixture'}, {code}, true],
    [400, {xliff:'fixture'}, {message:code}, false],
    [400, {resx:'fixture'}, {code}, false],
    [400, {xliff:'fixture'}, {code:'XLIFF_TARGET_LOCALE_MISMATCH'}, false],
    [500, {xliff:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(XliffCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(XliffCatalogRejection);
  });
});

describe('XLIFF whitespace mode rejection identity', () => {
  const code = 'XLIFF_WHITESPACE_MODE_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xliff:'fixture'}, {code}, true],
    [400, {xliff:'fixture'}, {message:code}, false],
    [400, {resx:'fixture'}, {code}, false],
    [400, {xliff:'fixture'}, {code:'XLIFF_CATALOG_REJECTED'}, false],
    [500, {xliff:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(XliffWhitespaceModeRejection);
    else await expect(result).rejects.not.toBeInstanceOf(XliffWhitespaceModeRejection);
  });
});

describe('XLIFF equivalence mode rejection identity', () => {
  const code = 'XLIFF_EQUIVALENCE_MODE_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xliff:'fixture'}, {code}, true],
    [400, {xliff:'fixture'}, {message:code}, false],
    [400, {resx:'fixture'}, {code}, false],
    [400, {xliff:'fixture'}, {code:'XLIFF_CATALOG_REJECTED'}, false],
    [500, {xliff:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(XliffEquivalenceModeRejection);
    else await expect(result).rejects.not.toBeInstanceOf(XliffEquivalenceModeRejection);
  });
});

describe('RESX whitespace mode rejection identity', () => {
  const code = 'RESX_WHITESPACE_MODE_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {resx:'fixture'}, {code}, true],
    [400, {resx:'fixture'}, {message:code}, false],
    [400, {xliff:'fixture'}, {code}, false],
    [400, {resx:'fixture'}, {code:'RESX_CATALOG_REJECTED'}, false],
    [500, {resx:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(ResxWhitespaceModeRejection);
    else await expect(result).rejects.not.toBeInstanceOf(ResxWhitespaceModeRejection);
  });
});

describe('iOS .stringsdict rejection identity', () => {
  const code = 'IOS_STRINGSDICT_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {stringsdict:'fixture'}, {code}, true],
    [400, {stringsdict:'fixture'}, {message:code}, false],
    [400, {strings:'fixture'}, {code}, false],
    [400, {stringsdict:'fixture'}, {code:'IOS_STRINGS_CATALOG_REJECTED'}, false],
    [500, {stringsdict:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(IosStringsdictCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(IosStringsdictCatalogRejection);
  });
});

describe('Android resource reference rejection identity', () => {
  const code = 'ANDROID_XML_REFERENCE_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xml:'fixture'}, {code}, true],
    [400, {xml:'fixture'}, {message:code}, false],
    [400, {xliff:'fixture'}, {code}, false],
    [400, {xml:'fixture'}, {code:'RESX_CATALOG_REJECTED'}, false],
    [500, {xml:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(AndroidXmlReferenceRejection);
    else await expect(result).rejects.not.toBeInstanceOf(AndroidXmlReferenceRejection);
  });
});

describe('Android XML apostrophe rejection identity', () => {
  const code = 'ANDROID_XML_APOSTROPHE_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xml:'fixture'}, {code}, true],
    [400, {xml:'fixture'}, {message:code}, false],
    [400, {xliff:'fixture'}, {code}, false],
    [400, {xml:'fixture'}, {code:'ANDROID_XML_REFERENCE_REJECTED'}, false],
    [500, {xml:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(AndroidXmlApostropheRejection);
    else await expect(result).rejects.not.toBeInstanceOf(AndroidXmlApostropheRejection);
  });
});

describe('Android XML default namespace rejection identity', () => {
  const code = 'ANDROID_XML_NAMESPACE_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xml:'fixture'}, {code}, true],
    [400, {xml:'fixture'}, {message:code}, false],
    [400, {xliff:'fixture'}, {code}, false],
    [400, {xml:'fixture'}, {code:'ANDROID_XML_REFERENCE_REJECTED'}, false],
    [500, {xml:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(AndroidXmlNamespaceRejection);
    else await expect(result).rejects.not.toBeInstanceOf(AndroidXmlNamespaceRejection);
  });
});

describe('Android XML catalog rejection identity', () => {
  const code = 'ANDROID_XML_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xml:'fixture'}, {code}, true],
    [400, {xml:'fixture'}, {message:code}, false],
    [400, {xliff:'fixture'}, {code}, false],
    [400, {xml:'fixture'}, {code:'ANDROID_XML_REFERENCE_REJECTED'}, false],
    [500, {xml:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(AndroidXmlCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(AndroidXmlCatalogRejection);
  });
});

describe('ARB locale rejection identity', () => {
  const code = 'ARB_LOCALE_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {arb:'fixture'}, {code}, true],
    [400, {arb:'fixture'}, {message:code}, false],
    [400, {yaml:'fixture'}, {code}, false],
    [400, {arb:'fixture'}, {code:'XLIFF_TARGET_LOCALE_MISMATCH'}, false],
    [500, {arb:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(ArbLocaleRejection);
    else await expect(result).rejects.not.toBeInstanceOf(ArbLocaleRejection);
  });
});

describe('ARB catalog rejection identity', () => {
  const code = 'ARB_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {arb:'fixture'}, {code}, true],
    [400, {arb:'fixture'}, {message:code}, false],
    [400, {yaml:'fixture'}, {code}, false],
    [400, {arb:'fixture'}, {code:'ARB_LOCALE_REJECTED'}, false],
    [500, {arb:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(ArbCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(ArbCatalogRejection);
  });
});

describe('CSV catalog rejection identity', () => {
  const code = 'CSV_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {csv:'fixture'}, {code}, true],
    [400, {csv:'fixture'}, {message:code}, false],
    [400, {yaml:'fixture'}, {code}, false],
    [400, {csv:'fixture'}, {code:'ARB_CATALOG_REJECTED'}, false],
    [500, {csv:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(CsvCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(CsvCatalogRejection);
  });
});

describe('Properties catalog rejection identity', () => {
  const code = 'PROPERTIES_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {properties:'fixture'}, {code}, true],
    [400, {properties:'fixture'}, {message:code}, false],
    [400, {yaml:'fixture'}, {code}, false],
    [400, {properties:'fixture'}, {code:'ARB_CATALOG_REJECTED'}, false],
    [500, {properties:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(PropertiesCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(PropertiesCatalogRejection);
  });
});

describe('Gettext charset rejection identity', () => {
  const code = 'GETTEXT_CHARSET_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {po:'fixture'}, {code}, true],
    [400, {pot:'fixture'}, {code}, true],
    [400, {po:'fixture'}, {message:code}, false],
    [400, {yaml:'fixture'}, {code}, false],
    [400, {pot:'fixture'}, {code:'POT_TRANSLATIONS_NOT_ALLOWED'}, false],
    [500, {po:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(GettextCharsetRejection);
    else await expect(result).rejects.not.toBeInstanceOf(GettextCharsetRejection);
  });
});

describe('Gettext catalog rejection identity', () => {
  const code = 'GETTEXT_CATALOG_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {po:'fixture'}, {code}, true],
    [400, {pot:'fixture'}, {code}, true],
    [400, {po:'fixture'}, {message:code}, false],
    [400, {yaml:'fixture'}, {code}, false],
    [400, {pot:'fixture'}, {code:'GETTEXT_CHARSET_REJECTED'}, false],
    [500, {po:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(GettextCatalogRejection);
    else await expect(result).rejects.not.toBeInstanceOf(GettextCatalogRejection);
  });
});

describe('PO plural rejection identity', () => {
  const code = 'PO_PLURAL_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {po:'fixture'}, {code}, true],
    [400, {pot:'fixture'}, {code}, false],
    [400, {po:'fixture'}, {message:code}, false],
    [400, {po:'fixture'}, {code:'GETTEXT_CATALOG_REJECTED'}, false],
    [500, {po:'fixture'}, {code}, false],
  ])('requires matching status, format and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(PoPluralRejection);
    else await expect(result).rejects.not.toBeInstanceOf(PoPluralRejection);
  });
});

describe('Import text rejection identity', () => {
  const code = 'IMPORT_TEXT_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {entries:{alpha:'fixture'}}, {code}, true],
    [400, {properties:'fixture'}, {code}, true],
    [400, {csv:'fixture'}, {code}, true],
    [400, {entries:null}, {code}, false],
    [400, {entries:['fixture']}, {code}, false],
    [400, {format:'fixture'}, {code}, false],
    [400, {csv:'fixture'}, {message:code}, false],
    [500, {entries:{alpha:'fixture'}}, {code}, false],
  ])('requires matching status, payload and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(ImportTextRejection);
    else await expect(result).rejects.not.toBeInstanceOf(ImportTextRejection);
  });
});

describe('XML import character rejection identity', () => {
  const code = 'XML_IMPORT_CHARACTERS_REJECTED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {xml:'fixture'}, {code}, true],
    [400, {resx:'fixture'}, {code}, true],
    [400, {xliff:'fixture'}, {code}, true],
    [400, {stringsdict:'fixture'}, {code}, true],
    [400, {strings:'fixture'}, {code}, false],
    [400, {xml:'fixture'}, {code:'IMPORT_TEXT_REJECTED'}, false],
    [400, {xml:'fixture'}, {message:code}, false],
    [500, {xml:'fixture'}, {code}, false],
  ])('requires matching status, XML payload and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(XmlImportCharacterRejection);
    else await expect(result).rejects.not.toBeInstanceOf(XmlImportCharacterRejection);
  });
});

describe('JSON key collision identity', () => {
  const code = 'JSON_IMPORT_KEY_COLLISION';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {entries:{alpha:'fixture'}}, {code}, true],
    [400, {yaml:'fixture'}, {code}, false],
    [400, {entries:null}, {code}, false],
    [400, {entries:['fixture']}, {code}, false],
    [400, {entries:{alpha:'fixture'}}, {message:code}, false],
    [500, {entries:{alpha:'fixture'}}, {code}, false],
  ])('requires matching status, JSON object payload and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(JsonImportKeyCollision);
    else await expect(result).rejects.not.toBeInstanceOf(JsonImportKeyCollision);
  });
});

describe('JSON import depth identity', () => {
  const code = 'JSON_IMPORT_DEPTH_EXCEEDED';
  const originalFetch = globalThis.fetch;
  afterEach(() => { globalThis.fetch = originalFetch; });
  it.each([
    [400, {entries:{alpha:'fixture'}}, {code}, true],
    [400, {yaml:'fixture'}, {code}, false],
    [400, {entries:null}, {code}, false],
    [400, {entries:['fixture']}, {code}, false],
    [400, {entries:{alpha:'fixture'}}, {code:'JSON_IMPORT_KEY_COLLISION'}, false],
    [500, {entries:{alpha:'fixture'}}, {code}, false],
  ])('requires matching status, JSON object payload and error code (HTTP %s)', async (status, payload, body, classified) => {
    globalThis.fetch = jest.fn().mockResolvedValue({ok:false,status,json:async()=>body});
    const result = new ApiService().importPayload('project','en',payload,'main');
    if (classified) await expect(result).rejects.toBeInstanceOf(JsonImportDepthRejection);
    else await expect(result).rejects.not.toBeInstanceOf(JsonImportDepthRejection);
  });
});
