// Open-locale SDK. Zero-dependency (node >=20, or any fetch-capable runtime).
// Thin wrapper over the REST API v1 covering the core translation workflow:
// projects, keys, translations, import/export, and OTA bundle pulls with
// integrity verification. It is NOT full API parity -
// unlisted endpoints are reachable via client.request(path, options).
//
//   import { createClient } from '@open-locale/sdk';
//   const ol = createClient({ url: 'http://localhost:3000', token: process.env.OPENLOCALE_TOKEN });
//   const projects = await ol.projects.list();

import { isPluralFormMap } from './render.mjs';
export { createMessageFormatter, formatMessage, formatPluralMessage } from './render.mjs';

export class OpenLocaleError extends Error {
  constructor(status, message, path) {
    super(message);
    this.name = 'OpenLocaleError';
    this.status = status;
    this.path = path;
  }
}

export class Xliff20ExportKeyNameError extends OpenLocaleError {
  constructor(path) {
    super(422, 'XLIFF 2.0 cannot use some saved key names. Omit xliffVersion to use XLIFF 1.2 and keep the original names.', path);
    this.name = 'Xliff20ExportKeyNameError';
    this.code = 'XLIFF_20_EXPORT_KEY_NAME';
  }
}

async function readSmallErrorCode(response) {
  const reader = response.body?.getReader();
  if (!reader) return undefined;
  const bytes = new Uint8Array(4096);
  let length = 0;
  try {
    for (;;) {
      const {done, value} = await reader.read();
      if (done) return JSON.parse(new TextDecoder('utf-8', {fatal: true}).decode(bytes.subarray(0, length)))?.code;
      if (value.byteLength > bytes.byteLength - length) {
        void reader.cancel().catch(() => {});
        return undefined;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
  } catch { return undefined; }
  finally { reader.releaseLock(); }
}

// SHA-256 covers the response bytes before UTF-8 decoding can strip a BOM or
// replace malformed sequences. WebCrypto works in browsers and Node >=20;
// node:crypto is the fallback when subtle is unavailable.
async function sha256Hex(data) {
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', data);
    return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  const { createHash } = await import('node:crypto');
  return createHash('sha256').update(data).digest('hex');
}

// Encoding alone leaves dot-only path components intact. URL parsers resolve
// those before sending, so named helpers reject them instead of changing scope.
function pathComponent(value) {
  const text = String(value);
  if (text === '' || text === '.' || text === '..') {
    throw new OpenLocaleError(0, 'Path component cannot be empty or a dot segment', '');
  }
  return encodeURIComponent(text);
}

const TEXT_IMPORT_FIELDS = Object.freeze({
  csv: 'csv', android: 'xml', ios: 'strings', stringsdict: 'stringsdict', po: 'po', pot: 'pot',
  xliff: 'xliff', resx: 'resx', properties: 'properties', arb: 'arb', yaml: 'yaml',
});

// The server emits a single-disk archive with no trailing ZIP comment.
// This checks only its envelope, not individual entries or CRCs.
function hasBundleEnvelope(bytes) {
  const end = bytes.byteLength - 22;
  if (end < 0) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const u32 = offset => view.getUint32(offset, true);
  const u16 = offset => view.getUint16(offset, true);
  if (u32(end) !== 0x06054b50 || u32(end + 4) !== 0 || u16(end + 20) !== 0) return false;
  const count = u16(end + 10);
  const directorySize = u32(end + 12);
  const directoryOffset = u32(end + 16);
  if (u16(end + 8) !== count || directoryOffset + directorySize !== end) return false;
  if (count === 0) return end === 0;
  return directoryOffset >= 30 && directorySize >= 46 * count &&
    u32(0) === 0x04034b50 && u32(directoryOffset) === 0x02014b50;
}

const SCREENSHOT_MAX_BYTES = 2 * 1024 * 1024;
const SCREENSHOT_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const isByteArray = value => ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === '[object Uint8Array]';

// Consistent with the API's cheap format checks; does not decode the image.
function hasScreenshotEnvelope(bytes, mimeType) {
  const at = (offset, ...signature) => offset >= 0 && signature.every((byte, i) => bytes[offset + i] === byte);
  const end = bytes.length;
  if (mimeType === 'image/png') {
    return end >= 20 && at(0, 137, 80, 78, 71, 13, 10, 26, 10) && at(end - 8, 73, 69, 78, 68);
  }
  if (mimeType === 'image/jpeg') return end >= 5 && at(0, 255, 216, 255) && at(end - 2, 255, 217);
  if (mimeType === 'image/gif') return end >= 14 && at(0, 71, 73, 70, 56) && (bytes[4] === 55 || bytes[4] === 57) && bytes[5] === 97 && bytes[end - 1] === 59;
  if (mimeType === 'image/webp') return end >= 12 && at(0, 82, 73, 70, 70) && at(8, 87, 69, 66, 80) &&
    new DataView(bytes.buffer, bytes.byteOffset, end).getUint32(4, true) + 8 === end;
  return false;
}

const IMPORT_COUNTERS = ['keysCreated', 'translationsUpserted', 'unchangedSkipped', 'failed'];
const IMPORT_TERMINAL_STATES = new Set(['COMPLETED', 'PARTIAL', 'FAILED']);
const BUNDLE_IMPORT_UNCONFIRMED = 'Bundle import outcome could not be confirmed. Check import history before retrying.';
const nonemptyString = value => typeof value === 'string' && !!value.trim();

function isImportSummary(receipt) {
  return receipt && nonemptyString(receipt.locale) && IMPORT_TERMINAL_STATES.has(receipt.status) &&
    IMPORT_COUNTERS.every(field => Number.isSafeInteger(receipt[field]) && receipt[field] >= 0);
}

function isBundleImportReceipt(receipt, format, branch) {
  return receipt?.format === format && receipt.branch === branch &&
    Array.isArray(receipt.imported) && receipt.imported.every(row => isImportSummary(row) && nonemptyString(row.importId)) &&
    Array.isArray(receipt.skipped) && receipt.skipped.every(row => row && nonemptyString(row.name) && nonemptyString(row.reason)) &&
    Array.isArray(receipt.failedLocales) && receipt.failedLocales.every(row => row && nonemptyString(row.locale) &&
      Number.isInteger(row.status) && row.status >= 400 && row.status <= 599 && nonemptyString(row.error));
}

function checkCsvExportMode(format, mode, path) {
  if (mode !== undefined && (format !== 'csv' || (mode !== 'raw' && mode !== 'safe'))) {
    throw new OpenLocaleError(0, 'An export mode of safe or raw is only supported for CSV', path);
  }
}

function checkPropertiesEncoding(format, encoding, path) {
  if (encoding !== undefined && (format !== 'properties' || (encoding !== 'utf8' && encoding !== 'ascii'))) {
    throw new OpenLocaleError(0, 'An export encoding of utf8 or ascii is only supported for Java properties', path);
  }
}

function confirmCsvMode(response, mode, path) {
  if (mode === 'raw' && response.headers.get('X-OpenLocale-CSV-Mode') !== 'raw') {
    throw new OpenLocaleError(response.status, 'Export did not confirm raw CSV', path);
  }
}

function confirmPropertiesEncoding(response, encoding, path) {
  if (encoding === 'ascii' && response.headers.get('X-OpenLocale-Properties-Encoding') !== 'ascii') {
    throw new OpenLocaleError(response.status, 'Export did not confirm ASCII properties', path);
  }
}

export function createClient({ url, token, fetchImpl } = {}) {
  if (!url) throw new OpenLocaleError(0, 'createClient: url is required', '');
  if (!token) throw new OpenLocaleError(0, 'createClient: token is required', '');
  const base = `${url.replace(/\/$/, '')}/api`;
  const doFetch = fetchImpl ?? fetch;

  const send = (path, method, contentType, body) => doFetch(`${base}${path}`, {
    method, redirect: 'error', headers: { ...(contentType ? { 'Content-Type': contentType } : {}), 'X-Api-Key': token }, body,
  });
  async function readJsonResponse(res, path) {
    const json = await res.json().catch(() => null);
    if (!res.ok) {
      const message = json?.message ?? `HTTP ${res.status}`;
      throw new OpenLocaleError(res.status, Array.isArray(message) ? message.join('; ') : String(message), path);
    }
    return json;
  }
  async function request(path, { method = 'GET', body, raw = false } = {}) {
    const res = await send(path, method, 'application/json', body === undefined ? undefined : JSON.stringify(body));
    return raw ? res : readJsonResponse(res, path);
  }

  async function requestDownload(path, explicitXliff20 = false) {
    const res = await request(path, { raw: true });
    if (!res.ok) {
      if (explicitXliff20 && res.status === 422) {
        if (await readSmallErrorCode(res) === 'XLIFF_20_EXPORT_KEY_NAME') throw new Xliff20ExportKeyNameError(path);
        throw new OpenLocaleError(res.status, `HTTP ${res.status}`, path);
      }
      const json = await res.json().catch(() => null);
      const message = json?.message ?? `HTTP ${res.status}`;
      throw new OpenLocaleError(res.status, Array.isArray(message) ? message.join('; ') : String(message), path);
    }
    return res;
  }
  const requestText = async path => (await requestDownload(path)).text();

  async function requestTmx(path) {
    const res = await requestDownload(path);
    const mimeType = res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
    if (mimeType !== 'application/x-tmx+xml') {
      throw new OpenLocaleError(res.status, 'TMX export did not return the expected media type', path);
    }
    let text;
    try {
      text = new TextDecoder('utf-8', { fatal: true }).decode(await res.arrayBuffer());
    } catch {
      throw new OpenLocaleError(res.status, 'TMX export is not complete UTF-8 text', path);
    }
    // This checks the exported document envelope, not TMX schema validity.
    // Do not parse or reserialize the caller's segments.
    if (!/^[ \t\r\n]*(?:<\?xml[ \t\r\n][^<>]*?\?>[ \t\r\n]*)?<tmx[ \t\r\n]+version=(["'])1\.4\1[ \t\r\n]*>/.test(text) ||
        !/<\/tmx[ \t\r\n]*>[ \t\r\n]*$/.test(text)) {
      throw new OpenLocaleError(res.status, 'TMX export did not return a complete TMX 1.4 envelope', path);
    }
    return text;
  }

  // OTA pulls verify the bundle before handing it to the caller: the
  // X-OpenLocale-Bundle-SHA256 header must be present and match the exact
  // bytes received, or the promise rejects - a corrupted or tampered bundle
  // is NEVER returned as data. Pass the etag from a previous pull for
  // conditional revalidation; a 304 resolves to { notModified: true, sha256 }.
  // A 304 can confirm a pinned publication ID, but has no body bytes to
  // verify. It returns the selected response ETag (null if absent),
  // never the request expression. It returns the digest header so the CALLER can compare it
  // against the digest of the copy it holds.
  // Scope of the check: the digest proves the body matches the header the
  // server sent. It detects corruption and body-only tampering. It is NOT an
  // authenticity signature: an attacker able to replace both body and header
  // (or a compromised server) defeats it. Authenticity comes from TLS plus
  // the read-scope token, not from this digest.
  const validOtaVersion = value => Number.isInteger(value) && value >= 1 && value <= 2147483647;
  const validOtaTimestamp = value => {
    if (typeof value !== 'string') return false;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString() === value;
  };

  async function listOtaPublications(projectId) {
    const path = `/projects/${pathComponent(projectId)}/ota`;
    const res = await send(path, 'GET');
    const rows = await readJsonResponse(res, path);
    if (!Array.isArray(rows) || !rows.every(row => row &&
        nonemptyString(row.id) && validOtaVersion(row.version) && nonemptyString(row.branch) &&
        validOtaTimestamp(row.createdAt) && Array.isArray(row.locales) && row.locales.every(nonemptyString) &&
        Number.isSafeInteger(row.translations) && row.translations >= 0)) {
      throw new OpenLocaleError(res.status, 'OTA response has invalid publication metadata', path);
    }
    return rows.map(({id, version, branch, createdAt, locales, translations}) =>
      ({id, version, branch, createdAt, locales, translations}));
  }


  async function otaPull(path, etag, scope, onVerified) {
    const res = await doFetch(`${base}${path}`, {
      redirect: 'error',
      headers: { 'X-Api-Key': token, ...(etag ? { 'If-None-Match': etag } : {}) },
      // Both OTA modes own their validators. Do not let the browser's HTTP
      // cache bypass the server or replace a conditional 304 with a body.
      cache: 'no-store',
    });
    const sha256 = res.headers.get('x-openlocale-bundle-sha256');
    const publicationId = res.headers.get('x-openlocale-publication-id') || null;
    const confirmPublication = () => {
      if (scope.publicationId != null && publicationId !== scope.publicationId) {
        throw new OpenLocaleError(res.status, 'OTA response did not confirm the requested publication', path);
      }
    };
    if (res.status === 304) {
      confirmPublication();
      return { notModified: true, etag: res.headers.get('etag'), sha256, publicationId };
    }
    const bytes = new Uint8Array(await res.arrayBuffer());
    if (!res.ok) {
      const text = new TextDecoder().decode(bytes);
      let json = null;
      try { json = JSON.parse(text); } catch { /* non-JSON error body */ }
      const message = json?.message ?? `HTTP ${res.status}`;
      throw new OpenLocaleError(res.status, Array.isArray(message) ? message.join('; ') : String(message), path);
    }
    if (!sha256 || !/^[0-9a-f]{64}$/.test(sha256)) {
      throw new OpenLocaleError(res.status, 'OTA bundle missing its integrity digest', path);
    }
    if ((await sha256Hex(bytes)) !== sha256) {
      throw new OpenLocaleError(res.status, 'OTA bundle integrity check failed: digest mismatch', path);
    }
    confirmPublication();
    let text;
    try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch {
      throw new OpenLocaleError(res.status, 'OTA bundle is not valid UTF-8', path);
    }
    let bundle;
    try { bundle = JSON.parse(text); } catch {
      throw new OpenLocaleError(res.status, 'OTA bundle is not valid JSON', path);
    }
    if (!bundle || typeof bundle !== 'object' || Array.isArray(bundle) ||
        !validOtaVersion(bundle.version) ||
        typeof bundle.branch !== 'string' || !bundle.translations ||
        typeof bundle.translations !== 'object' || Array.isArray(bundle.translations) ||
        !Object.values(bundle.translations).every(value => typeof value === 'string')) {
      throw new OpenLocaleError(res.status, 'OTA bundle has invalid required fields', path);
    }
    if (scope.includePluralForms === true || Object.hasOwn(bundle, 'pluralForms')) {
      const forms = bundle.pluralForms;
      if (forms !== null && (!forms || typeof forms !== 'object' || Array.isArray(forms) ||
          !Object.values(forms).every(isPluralFormMap))) {
        throw new OpenLocaleError(res.status, 'OTA bundle has invalid plural forms', path);
      }
    }
    if (bundle.branch !== (scope.branch || 'main') ||
        (Object.hasOwn(bundle, 'locale') && bundle.locale !== scope.locale) || (scope.version !== undefined && bundle.version !== scope.version)) {
      throw new OpenLocaleError(res.status, 'OTA bundle does not match requested scope', path);
    }
    onVerified?.(text);
    return { notModified: false, etag: res.headers.get('etag'), sha256, publicationId, bundle };
  }

  const branchQuery = (branch, extra = {}) => {
    const params = new URLSearchParams();
    if (branch) params.set('branch', branch);
    for (const [k, v] of Object.entries(extra)) if (v != null) params.set(k, String(v));
    const qs = params.toString();
    return qs ? `?${qs}` : '';
  };

  async function singleLocaleImport(path, locale, payload, branch, dryRun, label) {
    if (!nonemptyString(locale)) throw new OpenLocaleError(0, `${label} import requires a locale`, path);
    if (dryRun !== undefined && typeof dryRun !== 'boolean') throw new OpenLocaleError(0, 'dryRun must be a boolean', path);
    if (branch !== undefined && !nonemptyString(branch)) {
      throw new OpenLocaleError(0, `${label} import branch must be a non-empty string when specified`, path);
    }
    let body;
    try { body = JSON.stringify(payload); }
    catch { throw new OpenLocaleError(0, `${label} import payload must be JSON serializable`, path); }
    const preview = dryRun === true;
    const scopedPath = `${path}${branchQuery(branch, { dryRun: preview ? 'true' : null })}`;
    const unconfirmed = preview ? `${label} import preview could not be confirmed. No preview counts are available.`
      : `${label} import outcome could not be confirmed. Check import history before retrying.`;
    let res;
    try { res = await send(scopedPath, 'POST', 'application/json', body); }
    catch { throw new OpenLocaleError(0, unconfirmed, scopedPath); }
    const receipt = await readJsonResponse(res, scopedPath);
    const validMode = preview ? receipt?.dryRun === true && receipt.importId === undefined
      : (receipt?.dryRun === undefined || receipt.dryRun === false) && nonemptyString(receipt?.importId);
    const expectedBranch = branch ?? 'main';
    if (!isImportSummary(receipt) || receipt.locale !== locale || receipt.branch !== expectedBranch || !validMode) {
      throw new OpenLocaleError(res.status, unconfirmed, scopedPath);
    }
    return receipt;
  }

  const recentBundles = new Map();
  const pendingBundles = new Map();
  const rememberBundle = (path, entry) => {
    recentBundles.delete(path);
    recentBundles.set(path, entry);
    if (recentBundles.size > 8) recentBundles.delete(recentBundles.keys().next().value);
  };
  const pluralOption = value => {
    if (value !== undefined && typeof value !== 'boolean') {
      throw new OpenLocaleError(0, 'includePluralForms must be a boolean', '');
    }
    return value;
  };
  const latestPath = (projectId, locale, branch, publicationId, includePluralForms) =>
    `/projects/${pathComponent(projectId)}/ota/latest${branchQuery(branch, { locale, publicationId, includePluralForms: pluralOption(includePluralForms) })}`;
  const versionPath = (projectId, version, locale, branch, publicationId, includePluralForms) => {
    const path = `/projects/${pathComponent(projectId)}/ota`;
    if (!validOtaVersion(version)) {
      throw new OpenLocaleError(0, 'OTA version must be a positive 32-bit integer', path);
    }
    return `${path}/${version}/${pathComponent(locale)}${branchQuery(branch, { publicationId, includePluralForms: pluralOption(includePluralForms) })}`;
  };

  async function readCachedBundle(path, scope) {
    const previous = recentBundles.get(path);
    let text;
    const fetchVerified = etag => otaPull(path, etag, scope, verifiedText => { text = verifiedText; });
    try {
      let result = await fetchVerified(previous?.etag);
      if (result.notModified && previous && result.etag === previous.etag && result.sha256 === previous.sha256 && result.publicationId === previous.publicationId) {
        rememberBundle(path, previous);
        return { ...previous, revalidated: true };
      }
      if (result.notModified && previous) result = await fetchVerified(undefined);
      if (result.notModified) throw new OpenLocaleError(304, 'OTA cached bundle could not be confirmed', path);
      recentBundles.delete(path);
      const entry = { etag: result.etag, sha256: result.sha256, publicationId: result.publicationId, text };
      // Retain a small set of validated snapshots, not arbitrary validators or
      // large bodies. The next call still revalidates access with the server.
      if (text.length <= 1_000_000 && /^(?:W\/)?"[!#-~]+"$/.test(entry.etag ?? '')) {
        rememberBundle(path, entry);
      }
      return { ...entry, revalidated: false };
    } catch (error) {
      recentBundles.delete(path);
      throw error;
    }
  }

  async function cachedPull(path, scope) {
    let pending = pendingBundles.get(path);
    if (!pending) {
      pending = readCachedBundle(path, scope).finally(() => pendingBundles.delete(path));
      pendingBundles.set(path, pending);
    }
    const { text, ...result } = await pending;
    // Each caller gets a new parsed object, even when it shared an HTTP request.
    return { ...result, bundle: JSON.parse(text) };
  }

  return {
    request,
    projects: {
      list: () => request('/projects'),
      get: (projectId) => request(`/projects/${pathComponent(projectId)}`),
    },
    keys: {
      list: (projectId, { search, branch, tag, status, locale, valueSearch, valueMatch } = {}) => {
        const path = `/projects/${pathComponent(projectId)}/keys`;
        // The API ignores an empty filter or a status without a locale. Do
        // not silently broaden a request that supplied those constraints.
        if ((tag !== undefined && (typeof tag !== 'string' || !tag.trim())) ||
            (status !== undefined && (typeof status !== 'string' || !status.trim())) ||
            (valueSearch !== undefined && (typeof valueSearch !== 'string' || valueSearch.length === 0))) {
          throw new OpenLocaleError(0, 'tag, status and valueSearch must be non-empty strings when specified', path);
        }
        if ((status !== undefined || valueSearch !== undefined) && (typeof locale !== 'string' || !locale.trim())) {
          throw new OpenLocaleError(0, 'status and valueSearch filters require a locale', path);
        }
        if (valueMatch !== undefined && (valueSearch === undefined || (valueMatch !== 'contains' && valueMatch !== 'exact'))) {
          throw new OpenLocaleError(0, 'valueMatch must be contains or exact and requires valueSearch', path);
        }
        return request(`${path}${branchQuery(branch, { search, tag, status, locale, valueSearch, valueMatch })}`);
      },
      /** Read comments for a key, optionally limited to one locale plus key-wide comments. */
      listComments: async (projectId, keyId, { locale } = {}) => {
        const path = `/projects/${pathComponent(projectId)}/keys/${pathComponent(keyId)}/comments`;
        if (locale !== undefined && !nonemptyString(locale)) {
          throw new OpenLocaleError(0, 'Comment locale must be a non-empty string when specified', path);
        }
        return request(`${path}${branchQuery(undefined, { locale })}`);
      },
      /** Add a key-wide or locale-specific comment, or reply to a top-level comment. */
      addComment: async (projectId, keyId, body, options = {}) => {
        const path = `/projects/${pathComponent(projectId)}/keys/${pathComponent(keyId)}/comments`;
        if (Object.hasOwn(options, 'branch')) throw new OpenLocaleError(0, 'The key ID determines the comment branch', path);
        const { locale, parentId } = options;
        if (!nonemptyString(body) || body.length > 4000 || [...body].length > 2000) {
          throw new OpenLocaleError(0, 'Comment body must be non-blank and at most 2000 characters', path);
        }
        if (locale !== undefined && !nonemptyString(locale)) throw new OpenLocaleError(0, 'Comment locale must be non-empty when specified', path);
        if (parentId !== undefined && !nonemptyString(parentId)) throw new OpenLocaleError(0, 'Parent comment ID must be non-empty when specified', path);
        const unconfirmed = 'Comment outcome could not be confirmed. Check the key comments before retrying.';
        let res;
        try { res = await send(path, 'POST', 'application/json', JSON.stringify({ body, locale, parentId })); }
        catch { throw new OpenLocaleError(0, unconfirmed, path); }
        const comment = await readJsonResponse(res, path);
        if (!nonemptyString(comment?.id) || comment.keyId !== keyId || comment.body !== body ||
            comment.localeCode !== (locale ?? null) || comment.parentId !== (parentId ?? null)) {
          throw new OpenLocaleError(res.status, unconfirmed, path);
        }
        return comment;
      },
      /** Read screenshot metadata without retrieving image bytes. */
      listScreenshots: (projectId, keyId) =>
        request(`/projects/${pathComponent(projectId)}/keys/${pathComponent(keyId)}/screenshots`),
      /** Attach one in-memory image to a known key without decoding it. */
      uploadScreenshot: async (projectId, keyId, bytes, options = {}) => {
        const path = `/projects/${pathComponent(projectId)}/keys/${pathComponent(keyId)}/screenshots`;
        if (Object.hasOwn(options, 'branch')) throw new OpenLocaleError(0, 'The key ID determines the screenshot branch', path);
        const { filename, mimeType } = options;
        if (typeof filename !== 'string' || !/^[A-Za-z0-9][A-Za-z0-9._ -]{0,119}$/.test(filename)) {
          throw new OpenLocaleError(0, 'Screenshot filename must be a simple basename of up to 120 characters', path);
        }
        if (!SCREENSHOT_TYPES.has(mimeType) || !isByteArray(bytes) || bytes.byteLength > SCREENSHOT_MAX_BYTES ||
            !hasScreenshotEnvelope(bytes, mimeType)) {
          throw new OpenLocaleError(0, 'Screenshot must be PNG, JPEG, GIF or WebP bytes, 2 MiB or smaller', path);
        }
        const form = new FormData();
        form.append('file', new Blob([bytes], { type: mimeType }), filename);
        const unconfirmed = 'Screenshot upload outcome could not be confirmed. Check the key screenshots before retrying.';
        let res;
        try { res = await send(path, 'POST', undefined, form); }
        catch { throw new OpenLocaleError(0, unconfirmed, path); }
        const screenshot = await readJsonResponse(res, path);
        if (!nonemptyString(screenshot?.id) || screenshot.filename !== filename || screenshot.mimeType !== mimeType ||
            screenshot.byteSize !== bytes.byteLength || !nonemptyString(screenshot.createdAt)) {
          throw new OpenLocaleError(res.status, unconfirmed, path);
        }
        return screenshot;
      },
      /** Download one screenshot as image bytes. Does not render or decode it. */
      downloadScreenshot: async (projectId, keyId, screenshotId) => {
        const path = `/projects/${pathComponent(projectId)}/keys/${pathComponent(keyId)}/screenshots/${pathComponent(screenshotId)}`;
        const res = await requestDownload(path);
        const mimeType = res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
        if (!SCREENSHOT_TYPES.has(mimeType)) throw new OpenLocaleError(res.status, 'Screenshot endpoint did not return a supported image type', path);
        const header = res.headers.get('content-length');
        const length = header === null ? undefined : Number(header);
        if (length !== undefined && (!Number.isSafeInteger(length) || length <= 0 || length > SCREENSHOT_MAX_BYTES)) {
          throw new OpenLocaleError(res.status, 'Screenshot response has an invalid length', path);
        }
        let bytes;
        try { bytes = new Uint8Array(await res.arrayBuffer()); }
        catch { throw new OpenLocaleError(res.status, 'Screenshot download did not complete', path); }
        if (bytes.length > SCREENSHOT_MAX_BYTES || (length !== undefined && bytes.length !== length) || !hasScreenshotEnvelope(bytes, mimeType)) {
          throw new OpenLocaleError(res.status, 'Screenshot response does not match the declared image type or length', path);
        }
        return { mimeType, bytes };
      },
      create: (projectId, name, { description, branch, isPlural } = {}) =>
        request(`/projects/${pathComponent(projectId)}/keys${branchQuery(branch)}`, { method: 'POST', body: { name, description, branch, isPlural } }),
    },
    translations: {
      /** Flat map of key -> value for a locale. */
      get: (projectId, locale, { branch } = {}) =>
        request(`/projects/${pathComponent(projectId)}/export/${pathComponent(locale)}${branchQuery(branch, { flat: 'true' })}`),
      put: (projectId, keyId, locale, value, { branch, pluralForms, expectedVersion, expectedRowId } = {}) => {
        const path = `/projects/${pathComponent(projectId)}/keys/${pathComponent(keyId)}/translations${branchQuery(branch)}`;
        // An invalid precondition must not silently become an unconditional write.
        if (expectedVersion !== undefined && (!Number.isSafeInteger(expectedVersion) || expectedVersion < 0)) {
          throw new OpenLocaleError(0, 'expectedVersion must be a non-negative safe integer', path);
        }
        if (expectedRowId !== undefined && (typeof expectedRowId !== 'string' || !expectedRowId.trim() || !(expectedVersion > 0))) {
          throw new OpenLocaleError(0, 'expectedRowId requires a non-empty ID and a positive expectedVersion', path);
        }
        return request(path, { method: 'PUT', body: { locale, value, pluralForms, expectedVersion, expectedRowId } });
      },
      /** Up to 50 recent saved history entries for one key and locale. */
      history: (projectId, keyId, locale) =>
        request(`/projects/${pathComponent(projectId)}/keys/${pathComponent(keyId)}/translations/${pathComponent(locale)}/history`),
      /** Review only the stored row the caller read, not a newer edit. */
      setStatus: (projectId, keyId, locale, status, { expectedVersion, expectedRowId } = {}) => {
        const path = `/projects/${pathComponent(projectId)}/keys/${pathComponent(keyId)}/translations/${pathComponent(locale)}/status`;
        if (!Number.isSafeInteger(expectedVersion) || expectedVersion < 1 || typeof expectedRowId !== 'string' || !expectedRowId.trim()) {
          throw new OpenLocaleError(0, 'Review requires a positive expectedVersion and a non-empty expectedRowId', path);
        }
        return request(path, { method: 'PATCH', body: { status, expectedVersion, expectedRowId } });
      },
    },
    ota: {
      /** Read retained publication metadata for the project, across branches. */
      listPublications: listOtaPublications,
      /** Latest published bundle for a locale. */
      latest: (projectId, locale, { branch, etag, publicationId, includePluralForms } = {}) =>
        otaPull(latestPath(projectId, locale, branch, publicationId, includePluralForms), etag, { branch, locale, publicationId, includePluralForms }),
      latestCached: async (projectId, locale, { branch, publicationId, includePluralForms } = {}) =>
        cachedPull(latestPath(projectId, locale, branch, publicationId, includePluralForms), { branch, locale, publicationId, includePluralForms }),
      /** A specific immutable version. */
      version: async (projectId, version, locale, { branch, etag, publicationId, includePluralForms } = {}) =>
        otaPull(versionPath(projectId, version, locale, branch, publicationId, includePluralForms), etag, { branch, version, locale, publicationId, includePluralForms }),
      versionCached: async (projectId, version, locale, { branch, publicationId, includePluralForms } = {}) =>
        cachedPull(versionPath(projectId, version, locale, branch, publicationId, includePluralForms), { branch, version, locale, publicationId, includePluralForms }),
    },
    tm: {
      /** Project-wide saved translation memory for a target locale. */
      suggest: async (projectId, locale, source) => {
        const path = `/projects/${pathComponent(projectId)}/tm/suggest`;
        if (typeof locale !== 'string' || !locale.trim() || typeof source !== 'string') {
          throw new OpenLocaleError(0, 'Memory suggestions require a target locale and source text', path);
        }
        const scopedPath = `${path}${branchQuery(undefined, { locale, source })}`;
        const res = await send(scopedPath, 'GET');
        const result = await readJsonResponse(res, scopedPath);
        if (!Array.isArray(result?.suggestions) || result.suggestions.length > 5 || !result.suggestions.every(row => row &&
            typeof row.sourceText === 'string' && row.sourceText.length > 0 &&
            typeof row.targetText === 'string' && row.targetText.length > 0 &&
            Number.isFinite(row.score) && row.score >= 0 && row.score <= 1)) {
          throw new OpenLocaleError(res.status, 'Memory suggestion response is invalid', path);
        }
        return { suggestions: result.suggestions.map(({ sourceText, targetText, score }) => ({ sourceText, targetText, score })) };
      },
      exportTmx: (projectId, locale) => requestTmx(`/projects/${pathComponent(projectId)}/tm/${pathComponent(locale)}/tmx`),
    },
    io: {
      /** Up to 50 recent project-wide import runs, newest first. Previews do not create runs. */
      listImportRuns: projectId => request(`/projects/${pathComponent(projectId)}/imports`),
      /** Import a JSON object into a locale. Set dryRun to preview without writing. */
      importEntries: async (projectId, locale, entries, { branch, dryRun } = {}) => {
        const path = `/projects/${pathComponent(projectId)}/import/${pathComponent(locale)}`;
        if (!entries || typeof entries !== 'object' || Array.isArray(entries)) {
          throw new OpenLocaleError(0, 'JSON import entries must be an object', path);
        }
        return singleLocaleImport(path, locale, { entries }, branch, dryRun, 'JSON');
      },
      /** Import decoded file text using the same branch and dry-run behavior as importEntries. */
      importText: async (projectId, locale, format, text, { branch, dryRun } = {}) => {
        const path = `/projects/${pathComponent(projectId)}/import/${pathComponent(locale)}`;
        if (typeof format !== 'string' || !Object.hasOwn(TEXT_IMPORT_FIELDS, format)) {
          throw new OpenLocaleError(0, 'Unsupported text import format; use importEntries for JSON', path);
        }
        if (typeof text !== 'string') throw new OpenLocaleError(0, 'Import text must be a string', path);
        return singleLocaleImport(path, locale, { [TEXT_IMPORT_FIELDS[format]]: text }, branch, dryRun, 'Text');
      },
      /** Import an existing store-only ZIP by locale filename. This writes; there is no ZIP preview. */
      importBundle: async (projectId, format, archive, options = {}) => {
        const path = `/projects/${pathComponent(projectId)}/import-bundle/${pathComponent(format)}`;
        if (Object.hasOwn(options, 'dryRun')) throw new OpenLocaleError(0, 'Bundle imports do not support dryRun', path);
        const { branch } = options;
        if (branch !== undefined && (typeof branch !== 'string' || !branch.trim())) {
          throw new OpenLocaleError(0, 'Bundle import branch must be a non-empty string when specified', path);
        }
        if (typeof format !== 'string' || (format !== 'json' && !Object.hasOwn(TEXT_IMPORT_FIELDS, format))) {
          throw new OpenLocaleError(0, 'Unsupported bundle import format', path);
        }
        if (!isByteArray(archive) ||
            archive.byteLength > 32 * 1024 * 1024 || !hasBundleEnvelope(archive)) {
          throw new OpenLocaleError(0, 'Bundle import requires a ZIP byte array within the 32 MiB archive limit', path);
        }
        const scopedPath = `${path}${branchQuery(branch)}`;
        let res;
        try { res = await send(scopedPath, 'POST', 'application/zip', archive); }
        catch { throw new OpenLocaleError(0, BUNDLE_IMPORT_UNCONFIRMED, scopedPath); }
        const receipt = await readJsonResponse(res, scopedPath);
        if (!isBundleImportReceipt(receipt, format, branch ?? 'main')) {
          throw new OpenLocaleError(res.status, BUNDLE_IMPORT_UNCONFIRMED, scopedPath);
        }
        return receipt;
      },
      /** Download an all-locale store-only ZIP as bytes, without extracting entries. */
      exportBundle: async (projectId, format, { branch, mode, encoding, includeUntranslated, xliffVersion } = {}) => {
        const path = `/projects/${pathComponent(projectId)}/export-bundle/${pathComponent(format)}`;
        if (includeUntranslated !== undefined) throw new OpenLocaleError(0, 'includeUntranslated is only supported for a single-locale XLIFF export', path);
        if (xliffVersion !== undefined) throw new OpenLocaleError(0, 'xliffVersion is only supported for a single-locale XLIFF export', path);
        if (typeof format !== 'string' || (format !== 'json' && !Object.hasOwn(TEXT_IMPORT_FIELDS, format))) {
          throw new OpenLocaleError(0, 'Unsupported bundle export format', path);
        }
        checkCsvExportMode(format, mode, path);
        checkPropertiesEncoding(format, encoding, path);
        const res = await requestDownload(`${path}${branchQuery(branch, { mode, encoding })}`);
        confirmPropertiesEncoding(res, encoding, path);
        confirmCsvMode(res, mode, path);
        const contentType = res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
        if (contentType !== 'application/zip') throw new OpenLocaleError(res.status, 'Bundle export did not return a ZIP response', path);
        let bytes;
        try { bytes = new Uint8Array(await res.arrayBuffer()); }
        catch { throw new OpenLocaleError(res.status, 'Incomplete bundle export download', path); }
        if (!hasBundleEnvelope(bytes)) throw new OpenLocaleError(res.status, 'Bundle export returned an invalid ZIP envelope', path);
        return bytes;
      },
      /** Export a locale in any supported interchange format. */
      exportText: async (projectId, locale, format, { branch, mode, encoding, includeUntranslated, xliffVersion } = {}) => {
        const path = `/projects/${pathComponent(projectId)}/export/${pathComponent(locale)}/${pathComponent(format)}`;
        checkCsvExportMode(format, mode, path);
        checkPropertiesEncoding(format, encoding, path);
        if (includeUntranslated !== undefined && (format !== 'xliff' || typeof includeUntranslated !== 'boolean')) {
          throw new OpenLocaleError(0, 'includeUntranslated must be a boolean and is only supported for single-locale XLIFF', path);
        }
        if (xliffVersion !== undefined && (format !== 'xliff' || xliffVersion !== '2.0')) {
          throw new OpenLocaleError(0, "xliffVersion must be '2.0' and is only supported for single-locale XLIFF", path);
        }
        const download = `${path}${branchQuery(branch, { mode, encoding, includeUntranslated, version: xliffVersion })}`;
        if (!includeUntranslated && !xliffVersion && encoding !== 'ascii' && mode !== 'raw') return requestText(download);
        const res = await requestDownload(download, xliffVersion === '2.0');
        if (includeUntranslated || xliffVersion) {
          if (xliffVersion && res.headers.get('X-OpenLocale-XLIFF-Version') !== xliffVersion) {
            throw new OpenLocaleError(res.status, 'Export did not confirm XLIFF 2.0', path);
          }
          if (includeUntranslated && res.headers.get('X-OpenLocale-XLIFF-Include-Untranslated') !== 'true') {
            throw new OpenLocaleError(res.status, 'Export did not confirm the XLIFF export for translation', path);
          }
          const mime = res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
          if (mime !== 'application/x-xliff+xml') throw new OpenLocaleError(res.status, 'Export did not return the expected XLIFF text', path);
          try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await res.arrayBuffer()); }
          catch { throw new OpenLocaleError(res.status, 'XLIFF export is not complete UTF-8 text', path); }
        }
        if (mode === 'raw') {
          confirmCsvMode(res, mode, path);
          const contentType = res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
          if (contentType !== 'text/csv') throw new OpenLocaleError(res.status, 'Raw export did not return the expected CSV text', path);
          try { return new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(await res.arrayBuffer()); }
          catch { throw new OpenLocaleError(res.status, 'Raw CSV export is not complete UTF-8 text', path); }
        }
        confirmPropertiesEncoding(res, encoding, path);
        let bytes;
        try { bytes = new Uint8Array(await res.arrayBuffer()); }
        catch { throw new OpenLocaleError(res.status, 'Incomplete ASCII properties download', path); }
        if (bytes.some(byte => byte > 0x7f)) throw new OpenLocaleError(res.status, 'Export returned non-ASCII properties bytes', path);
        return new TextDecoder().decode(bytes);
      },
    },
  };
}
