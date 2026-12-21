import { ApiService, PotTemplateRejection } from './api.service';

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
