import { validateSync } from 'class-validator';
import { CreateMtProviderDto } from './dto';
import { createDeepLMtDriver, DeepLMtError, type DeepLMtHttpClient } from './mt.deepl';
import { driverFor, supportedTypes } from './mt.providers';

const FAKE_KEY = 'mock-only-key-do-not-log';
const SOURCE = 'mock-only-source-do-not-log';

function fixture(timeoutMs?: number) {
  const request = jest.fn<ReturnType<DeepLMtHttpClient['request']>, Parameters<DeepLMtHttpClient['request']>>();
  const driver = createDeepLMtDriver({ http: { request }, apiKey: FAKE_KEY, timeoutMs });
  return { request, driver };
}

async function expectSafeError(result: Promise<unknown>, code: DeepLMtError['code']) {
  let error: unknown;
  try {
    await result;
  } catch (caught) {
    error = caught;
  }
  expect(error).toBeInstanceOf(DeepLMtError);
  expect(error).toMatchObject({ name: 'DeepLMtError', code });
  expect(error).not.toHaveProperty('cause');
  const safeToLog = `${(error as Error).stack}\n${JSON.stringify(error)}`;
  expect(safeToLog).not.toContain(FAKE_KEY);
  expect(safeToLog).not.toContain(SOURCE);
}

describe('dormant DeepL adapter contract', () => {
  it('maps a JSON request and returns ordered strings, ignoring response metadata', async () => {
    const { driver, request } = fixture();
    request.mockResolvedValue({
      status: 200,
      body: { translations: [{ text: 'Olá', detected_source_language: 'EN' }, { text: 'Guardar' }] },
    });
    expect(await driver.translate(['Hello', 'Save'], 'en', 'pt-BR', { apiKey: 'ignored-project-config' }))
      .toEqual(['Olá', 'Guardar']);
    expect(driver.score).toBeUndefined();
    expect(request).toHaveBeenCalledTimes(1);
    const [options] = request.mock.calls[0];
    expect(options).toEqual({
      url: 'https://api.deepl.com/v2/translate', method: 'POST', redirect: 'error', signal: expect.any(AbortSignal),
      headers: { Authorization: `DeepL-Auth-Key ${FAKE_KEY}`, 'Content-Type': 'application/json' },
      body: expect.any(String),
    });
    expect(JSON.parse(options.body)).toEqual({ text: ['Hello', 'Save'], source_lang: 'EN', target_lang: 'PT-BR' });
    expect(options.signal.aborted).toBe(false);
  });

  it('keeps the provider unavailable through both the registry and create DTO', () => {
    expect(supportedTypes()).toEqual(['pseudo', 'glossary']);
    expect(driverFor('deepl')).toBeNull();
    const dto = Object.assign(new CreateMtProviderDto(), { name: 'External', type: 'deepl' });
    expect(validateSync(dto)).toEqual([expect.objectContaining({ property: 'type' })]);
  });

  it('uses no transport for empty or over-limit input, counting UTF-8 bytes', async () => {
    const { driver, request } = fixture();
    await expect(driver.translate([], 'en', 'de', {})).resolves.toEqual([]);
    await expectSafeError(driver.translate(Array(51).fill('x'), 'en', 'de', {}), 'request_limit');
    await expectSafeError(driver.translate(['🚀'.repeat(33_000)], 'en', 'de', {}), 'request_limit');
    expect(request).not.toHaveBeenCalled();
  });

  it('accepts 50 texts and clears the timeout after success', async () => {
    jest.useFakeTimers();
    try {
      const { driver, request } = fixture();
      const translations = Array.from({ length: 50 }, (_, i) => ({ text: `Translation ${i}` }));
      request.mockResolvedValue({ status: 200, body: { translations } });
      await expect(driver.translate(Array(50).fill('x'), 'en', 'de', {}))
        .resolves.toEqual(translations.map(({ text }) => text));
      expect(request).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
      expect(request.mock.calls[0][0].signal.aborted).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it.each([
    [401, 'unauthorized'], [403, 'unauthorized'], [429, 'rate_limited'], [529, 'rate_limited'], [456, 'quota_exceeded'],
    [503, 'unavailable'], [302, 'rejected'], [400, 'rejected'],
  ] as const)('classifies HTTP %i without exposing upstream details or retrying', async (status, code) => {
    const { driver, request } = fixture();
    request.mockResolvedValue({ status, body: { message: `${FAKE_KEY} ${SOURCE}` } });
    await expectSafeError(driver.translate([SOURCE], 'en', 'de', {}), code);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it.each([
    null, { translations: [] }, { translations: [{ text: 42 }] },
    { translations: [{ text: 'Hallo' }, { text: 'Extra' }] }, { translations: Array(1) },
  ])('rejects a malformed or misaligned success response: %j', async (body) => {
    const { driver, request } = fixture();
    request.mockResolvedValue({ status: 200, body });
    await expectSafeError(driver.translate([SOURCE], 'en', 'de', {}), 'invalid_response');
  });

  it('drops the transport error, even if it embeds the complete authorized request', async () => {
    const { driver, request } = fixture();
    request.mockImplementation(async (options) => {
      throw new Error(JSON.stringify(options));
    });
    const diagnostics = [
      jest.spyOn(console, 'error').mockImplementation(() => {}),
      jest.spyOn(console, 'warn').mockImplementation(() => {}),
      jest.spyOn(console, 'log').mockImplementation(() => {}),
    ];
    try {
      await expectSafeError(driver.translate([SOURCE], 'en', 'de', {}), 'transport');
      for (const log of diagnostics) expect(log).not.toHaveBeenCalled();
    } finally {
      for (const log of diagnostics) log.mockRestore();
    }
  });

  it('times out, aborts, and ignores a late transport rejection even if abort is ignored', async () => {
    jest.useFakeTimers();
    try {
      const { driver, request } = fixture(20);
      let rejectLate!: (error: Error) => void;
      request.mockImplementation(() => new Promise((_, reject) => { rejectLate = reject; }));
      const check = expectSafeError(driver.translate([SOURCE], 'en', 'de', {}), 'timeout');
      await jest.advanceTimersByTimeAsync(19);
      const signal = request.mock.calls[0][0].signal;
      expect(signal.aborted).toBe(false);
      await jest.advanceTimersByTimeAsync(1);
      await check;
      expect(signal.aborted).toBe(true);
      expect(request).toHaveBeenCalledTimes(1);
      expect(jest.getTimerCount()).toBe(0);
      rejectLate(new Error(FAKE_KEY));
      await jest.advanceTimersByTimeAsync(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it('rejects unsafe credentials and invalid deadlines before contacting a transport', () => {
    const { request } = fixture();
    expect(() => createDeepLMtDriver({ http: { request }, apiKey: `${FAKE_KEY}\r\n` }))
      .toThrow(new DeepLMtError('configuration'));
    expect(() => createDeepLMtDriver({ http: { request }, apiKey: FAKE_KEY, timeoutMs: 0 }))
      .toThrow(new DeepLMtError('configuration'));
    expect(request).not.toHaveBeenCalled();
  });
});
