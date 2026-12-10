import type { MtDriver } from './mt.providers';

const ENDPOINT = 'https://api.deepl.com/v2/translate';
const MAX_TEXTS = 50;
const MAX_BODY_BYTES = 128 * 1024;
const DEFAULT_TIMEOUT_MS = 5_000;

/** One POST only. The transport must honor abort, reject redirects, and never log request or response data. */
export interface DeepLMtHttpClient {
  request(options: {
    url: typeof ENDPOINT;
    method: 'POST';
    headers: { Authorization: string; 'Content-Type': 'application/json' };
    body: string;
    redirect: 'error';
    signal: AbortSignal;
  }): Promise<{ status: number; body: unknown }>;
}

const ERROR_MESSAGES = {
  configuration: 'Invalid DeepL adapter configuration',
  request_limit: 'DeepL request exceeds the adapter limits',
  timeout: 'DeepL request timed out',
  transport: 'DeepL transport failed',
  unauthorized: 'DeepL authentication failed',
  rate_limited: 'DeepL rate limit reached',
  quota_exceeded: 'DeepL quota exceeded',
  unavailable: 'DeepL is unavailable',
  rejected: 'DeepL rejected the request',
  invalid_response: 'Invalid DeepL response',
} as const;

export class DeepLMtError extends Error {
  constructor(readonly code: keyof typeof ERROR_MESSAGES) {
    super(ERROR_MESSAGES[code]);
    this.name = 'DeepLMtError';
  }
}

function readTranslations(response: { status: number; body: unknown }, count: number): string[] {
  let status: number;
  try {
    status = response.status;
    if (!Number.isInteger(status) || status < 100 || status > 599) {
      throw new DeepLMtError('invalid_response');
    }
  } catch {
    throw new DeepLMtError('invalid_response');
  }
  if (status === 401 || status === 403) throw new DeepLMtError('unauthorized');
  if (status === 429 || status === 529) throw new DeepLMtError('rate_limited');
  if (status === 456) throw new DeepLMtError('quota_exceeded');
  if (status >= 500 && status < 600) throw new DeepLMtError('unavailable');
  if (status !== 200) throw new DeepLMtError('rejected');

  const result: string[] = [];
  try {
    const translations = (response.body as { translations?: unknown } | null)?.translations;
    if (Array.isArray(translations) && translations.length === count) {
      for (const entry of translations) {
        const text: unknown = entry?.text;
        if (typeof text !== 'string') break;
        result.push(text);
      }
    }
  } catch {
    throw new DeepLMtError('invalid_response');
  }
  if (result.length !== count) throw new DeepLMtError('invalid_response');
  return result;
}

/** Dormant DeepL Pro adapter. No default transport or registry entry.
 * A future caller must supply a separately managed key, never project config
 * (which is persisted and exposed), and DeepL-supported locale codes. For now
 * oversized batches fail before any request, rather than splitting or retrying.
 */
export function createDeepLMtDriver({
  http, apiKey, timeoutMs = DEFAULT_TIMEOUT_MS,
}: { http: DeepLMtHttpClient; apiKey: string; timeoutMs?: number }): MtDriver {
  if (typeof apiKey !== 'string' || !apiKey || /[^\x21-\x7e]/.test(apiKey)
    || !Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 2_147_483_647) {
    throw new DeepLMtError('configuration');
  }

  return {
    type: 'deepl',
    async translate(texts, sourceLocale, targetLocale) {
      if (!texts.length) return [];
      if (texts.length > MAX_TEXTS) throw new DeepLMtError('request_limit');
      const body = JSON.stringify({
        text: texts,
        source_lang: sourceLocale.toUpperCase(),
        target_lang: targetLocale.toUpperCase(),
      });
      if (Buffer.byteLength(body, 'utf8') > MAX_BODY_BYTES) throw new DeepLMtError('request_limit');

      const controller = new AbortController();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const deadline = new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          reject(new DeepLMtError('timeout'));
          controller.abort();
        }, timeoutMs);
      });
      const request = Promise.resolve().then(async () => {
        try {
          return await http.request({
            url: ENDPOINT,
            method: 'POST',
            headers: { Authorization: `DeepL-Auth-Key ${apiKey}`, 'Content-Type': 'application/json' },
            body,
            redirect: 'error',
            signal: controller.signal,
          });
        } catch {
          // HTTP client errors may contain the entire request, including its key.
          throw new DeepLMtError('transport');
        }
      });
      try {
        return readTranslations(await Promise.race([request, deadline]), texts.length);
      } finally {
        clearTimeout(timer);
      }
    },
  };
}
