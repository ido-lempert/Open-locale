#!/usr/bin/env node
// Open-locale CLI. Zero-dependency (node >=20): talks to the REST API v1 with
// an X-Api-Key token. Config lives in ./open-locale.json or env vars so the
// token never appears in shell history unless the user chooses env.
//
//   open-locale push <file> --locale he          upload translations (--dry-run previews)
//   open-locale push <file.zip>                  import a store-only bundle (one entry per locale)
//   open-locale pull --locale he [--format f] [-o file]   json|csv|android|ios|stringsdict|po|pot|xliff|properties|arb|yaml|resx
//   open-locale pull --all [--format f] -o <file.zip>     export every locale as one store-only zip
//   open-locale keys [--search term] [--branch <name>]  list keys
//   open-locale locales                          list project locale codes as JSON
//   open-locale ota-pull --locale he              download a verified OTA bundle
//   open-locale ota-list                        list retained OTA release metadata as JSON
//   open-locale tm-suggest --locale he --source <text>  look up saved memory as JSON
//   open-locale tmx --locale he [-o file]       export project-wide translation memory
//   open-locale imports [--limit N]              audit recent import runs
//
// Config: OPENLOCALE_URL (default http://localhost:3000), OPENLOCALE_TOKEN,
// OPENLOCALE_PROJECT; or { "url", "token", "project" } in open-locale.json.
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { basename } from 'node:path';
import { createHash } from 'node:crypto';
import { hasDuplicateJsonNames } from './json-object-names.mjs';

const fail = (msg, code = 1) => { console.error(`error: ${msg}`); process.exit(code); };
const branchQuery = () => { const b = opt('branch'); return b ? `?branch=${encodeURIComponent(b)}` : ''; };
// Server- and archive-supplied strings can carry control characters; render
// them as visible escapes instead of letting them forge lines or drive the
// terminal. Never applied to export payloads, only to status/audit lines.
const vis = (v) => String(v).replace(/[\u0000-\u001f\u007f-\u009f]/g, (c) => `\\x${c.charCodeAt(0).toString(16).padStart(2, '0')}`);
// Diagnostics must never leak credentials: a server error message or import
// diagnostic can echo the configured token back, or carry credential-shaped
// strings (Bearer/JWT values, key=value secrets, long hex or base64 tokens).
// scrub masks the exact configured token plus common credential shapes. It is
// applied to every server-supplied string on status/audit/diagnostic lines and
// never to export payloads, which stay byte-unchanged. The '[' exclusion in
// each value class keeps the patterns from re-matching their own output.
const sensitive = [];
const scrub = (v) => {
  let s = vis(v);
  for (const secret of sensitive) if (secret.length >= 8) s = s.split(secret).join('[redacted]');
  return s
    .replace(/(bearer\s+)[^\s"'\[]+/gi, '$1[redacted]')
    .replace(/((?:api[-_]?key|token|secret|password|passwd|pwd)\s*[:=]\s*["']?)[^\s"',}\]\[]+/gi, '$1[redacted]')
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, '[redacted]')
    .replace(/\b(?:sk|pk|ghp|gho|ghu|ghs|ghr|glpat|xox[baprs]|olk|npm|pypi)-[A-Za-z0-9_-]{8,}\b/g, '[redacted]')
    .replace(/\bAKIA[0-9A-Z]{16}\b/g, '[redacted]')
    .replace(/\b[0-9a-f]{32,}\b/gi, '[redacted]')
    .replace(/\b[A-Za-z0-9_-]{48,}\b/g, '[redacted]');
};
const queryString = (extra = {}) => {
  const params = new URLSearchParams();
  const b = opt('branch');
  if (b) params.set('branch', b);
  for (const [k, v] of Object.entries(extra)) if (v) params.set(k, v);
  const qs = params.toString();
  return qs ? `?${qs}` : '';
};
const args = process.argv.slice(2);
const cmd = args[0];
const opt = (name, dflt) => {
  const flags = name.length === 1 ? [`--${name}`, `-${name}`] : [`--${name}`];
  // The first argument to push is a file, even if its name matches a flag.
  const start = cmd === 'push' ? 2 : 1;
  const matches = [];
  for (let i = start; i < args.length; i++) if (flags.includes(args[i])) matches.push(i);
  if (matches.length === 0) return dflt;
  const i = matches[0];
  if (matches.length > 1) fail(`${args[i]} may only be specified once`);
  const value = args[i + 1];
  if (!value?.trim() || value.startsWith('--') || value === '-o') fail(`${args[i]} needs a value`);
  return value;
};

const commandFlags = {
  push: { values: ['--locale', '--branch', '--format'], switches: ['--dry-run', '--fail-on-skipped'] },
  pull: { values: ['--locale', '--branch', '--format', '--xliff-version', '-o', '--o'], switches: ['--all', '--no-clobber', '--flat', '--ascii', '--raw-csv', '--include-untranslated'] },
  keys: { values: ['--search', '--branch'], switches: [] },
  locales: { values: [], switches: [] },
  tmx: { values: ['--locale', '-o', '--o'], switches: ['--no-clobber'] },
  'tm-suggest': { values: ['--locale', '--source'], switches: [] },
  'ota-list': { values: [], switches: [] },
  'ota-pull': { values: ['--locale', '--branch', '--version', '--publication-id', '-o', '--o'],
    switches: ['--no-clobber', '--include-plural-forms'] },
  imports: { values: ['--limit', '--branch'], switches: [] },
  docs: { values: [], switches: [] },
};
function validateArguments() {
  if (!Object.hasOwn(commandFlags, cmd)) return;
  const { values, switches } = commandFlags[cmd];
  for (let i = cmd === 'push' ? 2 : 1; i < args.length; i++) {
    const flag = args[i];
    if (switches.includes(flag)) continue;
    if (values.includes(flag)) {
      opt(flag.replace(/^-+/, '')); // Enforce defined, unique values before any request.
      i++;
      continue;
    }
    fail('argument is not supported for this command; see open-locale --help');
  }
}

function pathSegment(value, label) {
  if (value === '.' || value === '..') fail(`${label} must not be a dot path segment`);
  try { return encodeURIComponent(value); }
  catch { fail(`${label} contains invalid text`); }
}

function config() {
  let file = {};
  if (existsSync('open-locale.json')) {
    try { file = JSON.parse(readFileSync('open-locale.json', 'utf8')); }
    catch { fail('open-locale.json is not valid JSON'); }
    if (!file || typeof file !== 'object' || Array.isArray(file)) fail('open-locale.json must contain an object');
  }
  const url = process.env.OPENLOCALE_URL ?? file.url ?? 'http://localhost:3000';
  const token = process.env.OPENLOCALE_TOKEN ?? file.token;
  const project = process.env.OPENLOCALE_PROJECT ?? file.project;
  if (!token) fail('no API token: set OPENLOCALE_TOKEN or "token" in open-locale.json (create one under project settings)');
  if (!project) fail('no project id: set OPENLOCALE_PROJECT or "project" in open-locale.json');
  if (typeof token !== 'string' || !token.trim()) fail('API token must be a nonempty string');
  if (typeof project !== 'string' || !project.trim()) fail('project id must be a nonempty string');
  const invalidUrl = () => fail('API URL must be an absolute HTTP or HTTPS URL without credentials, a query, or a fragment');
  if (typeof url !== 'string' || !/^https?:\/\//i.test(url) || /[?#]/.test(url)) invalidUrl();
  let parsed;
  try { parsed = new URL(url); } catch { invalidUrl(); }
  if (parsed.username || parsed.password || !['http:', 'https:'].includes(parsed.protocol)) invalidUrl();
  sensitive.push(token); // scrub() masks this exact value wherever a server echoes it
  return { url: parsed.href.replace(/\/$/, ''), token, project: pathSegment(project, 'project id') };
}

async function api(path, { method = 'GET', body, raw = false, zip = false, dryRun = false } = {}) {
  const { url, token } = config();
  const writes = method !== 'GET' && !dryRun;
  const advice = writes ? 'check whether the import applied before retrying' : 'check the server URL and connection';
  let res;
  try {
    res = await fetch(`${url}/api${path}`, {
      method,
      redirect: 'manual',
      headers: { 'Content-Type': zip ? 'application/zip' : 'application/json', 'X-Api-Key': token },
      body: zip ? body : body ? JSON.stringify(body) : undefined,
    });
  } catch {
    fail(`API request failed before a response; ${advice}`);
  }
  if ([301, 302, 303, 307, 308].includes(res.status)) {
    const check = writes ? `; ${advice}` : ' and try again';
    fail(`API returned a redirect; set the configured URL to the final Open-locale server URL${check}`);
  }
  if (res.status === 401) fail('authentication failed (401): check the API token');
  if (res.status === 403) fail('not permitted (403): the token lacks the needed scope or role');
  if (raw) return res;
  const json = await res.json().catch(() => null);
  if (!res.ok) fail(`API ${method} ${path} -> ${res.status}: ${scrub(json?.message ?? 'unknown error')}`);
  if (json === null || typeof json !== 'object') fail(`API returned an unreadable JSON response; ${advice}`);
  return json;
}

const FORMATS = new Set(['json', 'csv', 'android', 'ios', 'stringsdict', 'po', 'pot', 'xliff', 'properties', 'arb', 'yaml', 'resx']);
const PUSH_EXTS = [['.xml', 'xml'], ['.strings', 'strings'], ['.stringsdict', 'stringsdict'], ['.csv', 'csv'], ['.po', 'po'], ['.pot', 'pot'], ['.xlf', 'xliff'], ['.xliff', 'xliff'], ['.properties', 'properties'], ['.arb', 'arb'], ['.yaml', 'yaml'], ['.yml', 'yaml'], ['.resx', 'resx']];

function readTranslationFile(file) {
  try { return readFileSync(file); }
  catch { fail('translation file could not be read; check that it is accessible and try again'); }
}

const isCount = value => Number.isSafeInteger(value) && value >= 0;
const hasProtectedResources = format => format === 'xliff' || format === 'android' || format === 'xml';
const hasCounts = (row, format) => ['translationsUpserted', 'keysCreated', 'unchangedSkipped', 'failed']
  .every(key => isCount(row?.[key])) &&
  (format !== 'xliff' || row.untranslatedSkipped === undefined || isCount(row.untranslatedSkipped)) &&
  (!hasProtectedResources(format) || row.nonTranslatableSkipped === undefined || isCount(row.nonTranslatableSkipped));
const importSkipNote = (row, format, dryRun = false) => {
  if (!hasProtectedResources(format)) return '';
  return [[format === 'xliff' ? row.untranslatedSkipped : 0, 'without a target'], [row.nonTranslatableSkipped, 'marked do not translate']]
    .map(([count, label]) => count ? `, ${count} ${count === 1 ? 'unit' : 'units'} ${label} ${dryRun ? 'would be' : count === 1 ? 'was' : 'were'} skipped` : '')
    .join('');
};
const incompleteReceipt = () => fail('API returned an incomplete import receipt; check whether the import applied before retrying');

async function push() {
  const file = args[1];
  const locale = opt('locale');
  if (!file) fail('push needs an existing file: open-locale push <file> --locale he');
  let fileInfo;
  try { fileInfo = statSync(file, { throwIfNoEntry: false }); }
  catch { fail('translation file could not be read; check that it is accessible and try again'); }
  if (!fileInfo) fail('push needs an existing file: open-locale push <file> --locale he');
  if (!fileInfo.isFile()) fail('push needs a regular file, not a directory or device');
  const { project } = config();
  const bq = branchQuery();
  const expectedBranch = opt('branch', 'main');
  const pushFlags = args.slice(2);
  const failOnSkipped = pushFlags.includes('--fail-on-skipped');
  // A .zip file is a bundle import: one entry per locale, no --locale.
  if (file.toLowerCase().endsWith('.zip')) {
    if (locale) fail('bundle push imports every locale in the archive; drop --locale');
    const format = opt('format', 'json');
    if (!FORMATS.has(format)) fail(`unknown format ${format} (${[...FORMATS].join('|')})`);
    if (pushFlags.includes('--dry-run')) fail('dry-run is not supported for bundle push: the bundle import API has no preview mode');
    // Match the API request limit before reading or uploading the archive.
    if (fileInfo.size > 40 * 1024 * 1024) fail('bundle exceeds the 40 MiB upload limit; choose a smaller ZIP');
    console.error('note: bundle import accepts store-only zips from `pull --all` (compressed zips are rejected); each locale imports independently - skipped entries and failed locales are reported, not rolled back.');
    const result = await api(`/projects/${project}/import-bundle/${format}${bq}`, { method: 'POST', body: readTranslationFile(file), zip: true });
    if (result.format !== format || result.branch !== expectedBranch ||
        !Array.isArray(result.imported) || !result.imported.every(r => hasCounts(r, format) && typeof r.locale === 'string') ||
        !Array.isArray(result.skipped) || !result.skipped.every(r => typeof r?.name === 'string' && typeof r.reason === 'string') ||
        !Array.isArray(result.failedLocales) || !result.failedLocales.every(r => typeof r?.locale === 'string' && Number.isInteger(r.status))) {
      incompleteReceipt();
    }
    for (const r of result.imported) console.log(`${scrub(r.locale)}: ${r.translationsUpserted} upserted, ${r.keysCreated} key(s) created, ${r.unchangedSkipped} unchanged, ${r.failed} failed${importSkipNote(r, format)}`);
    const skipNote = failOnSkipped ? 'not imported' : 'not imported; exit stays 0 for skips alone';
    for (const x of result.skipped) console.error(`skipped entry ${scrub(x.name)} (${skipNote}): ${scrub(x.reason)}`);
    for (const x of result.failedLocales) console.error(`${scrub(x.locale)} failed (${x.status}): ${scrub(x.error)}`);
    if (failOnSkipped && result.skipped.length > 0) {
      const count = result.skipped.length;
      fail(`--fail-on-skipped: ${count} bundle ${count === 1 ? 'entry' : 'entries'} skipped; successful imports were not rolled back`);
    }
    if (result.failedLocales.length > 0 || result.imported.some((r) => r.failed > 0)) process.exit(1);
    return;
  }
  if (failOnSkipped) fail('--fail-on-skipped is only available for bundle push');
  if (opt('format')) fail('--format is only available for bundle push; single files use their extension');
  if (!locale) fail('push needs --locale <code>');
  const lower = file.toLowerCase();
  const hit = PUSH_EXTS.find(([ext]) => lower.endsWith(ext));
  const ext = hit ? hit[1] : 'json';
  const bytes = readTranslationFile(file);
  const utf16le = bytes[0] === 0xff && bytes[1] === 0xfe;
  const utf16be = bytes[0] === 0xfe && bytes[1] === 0xff;
  const bomUtf16FormatLabel = ext === 'strings' ? 'iOS strings' : ext === 'xliff' ? 'XLIFF' : ext === 'resx' ? 'RESX' : ext === 'xml' ? 'Android XML' : ext === 'stringsdict' ? 'iOS .stringsdict' : null;
  const encoding = bomUtf16FormatLabel && (utf16le || utf16be) ? (utf16le ? 'utf-16le' : 'utf-16be') : 'utf-8';
  let text;
  // Keep UTF-8 BOM handling per format. For supported UTF-16 imports, the BOM
  // determines byte order and is consumed by the decoder.
  try {
    text = new TextDecoder(encoding, { fatal: true, ignoreBOM: encoding === 'utf-8' }).decode(bytes);
    if (bomUtf16FormatLabel && text.includes('\0')) throw new Error('NUL in translation text');
  } catch {
    fail(bomUtf16FormatLabel
      ? `${bomUtf16FormatLabel} file is not valid UTF-8 or UTF-16 with a BOM; save it in either encoding and try again`
      : 'translation file is not valid UTF-8; save it as UTF-8 and try again');
  }
  let body;
  if (ext === 'json') {
    // JSON.parse diagnostics can quote the file contents. Don't put translations in CI logs.
    const source = text.replace(/^\uFEFF/, '');
    let entries;
    try { entries = JSON.parse(source); }
    catch { fail('translation file is not valid JSON; fix its syntax and try again'); }
    if (entries === null || typeof entries !== 'object' || Array.isArray(entries)) {
      fail('translation JSON must have an object at the top level');
    }
    if (hasDuplicateJsonNames(source)) {
      fail('translation JSON has duplicate object names; keep only one copy of each name in the same object');
    }
    body = { entries };
  } else {
    body = { [ext]: text };
  }
  const dryRun = pushFlags.includes('--dry-run');
  const result = await api(`/projects/${project}/import/${pathSegment(locale, 'locale')}${queryString(dryRun ? { dryRun: 'true' } : {})}`, { method: 'POST', body, dryRun });
  // A normal import receipt can look like a preview except for these fields.
  // Never tell the caller nothing was written based solely on the request flag.
  const matchingScope = result.locale === locale && result.branch === expectedBranch;
  if (dryRun && (!matchingScope || result.dryRun !== true || Object.hasOwn(result, 'importId'))) {
    fail('could not confirm an import preview; check current saved translations before retrying');
  }
  if (!matchingScope || !hasCounts(result, ext) || !['COMPLETED', 'PARTIAL', 'FAILED'].includes(result.status) ||
      (!dryRun && (result.dryRun === true || typeof result.importId !== 'string' || !result.importId.trim())) ||
      (dryRun && result.failures !== undefined && !Array.isArray(result.failures))) {
    if (dryRun) fail('API returned an incomplete import preview; check the server URL and connection');
    incompleteReceipt();
  }
  const hasFailures = result.failed > 0 || result.status === 'FAILED' || result.status === 'PARTIAL';
  if (hasFailures) process.exitCode = 1;
  if (dryRun) {
    console.log(`dry run ${result.status}: ${result.translationsUpserted} upserted, ${result.keysCreated} key(s) created, ` +
      `${result.unchangedSkipped} unchanged, ${result.failed} failed${importSkipNote(result, ext, true)} (preview only - nothing written; counts are a point-in-time snapshot)`);
    for (const f of result.failures ?? []) console.error(`would fail: ${scrub(f)}`);
    return;
  }
  console.log(`import ${result.status}: ${result.translationsUpserted} upserted, ${result.keysCreated} key(s) created, ` +
    `${result.unchangedSkipped} unchanged, ${result.failed} failed${importSkipNote(result, ext)} (run ${scrub(result.importId)})`);
  if (result.error) console.error(`warning: ${scrub(result.error)}`);
}

async function readSmallErrorCode(response) {
  const reader = response.body?.getReader();
  if (!reader) return undefined;
  const limit = 4096;
  const bytes = Buffer.alloc(limit);
  let count = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) return JSON.parse(bytes.subarray(0, count).toString('utf8'))?.code;
      if (value.byteLength > limit - count) {
        void reader.cancel().catch(() => {});
        return undefined;
      }
      bytes.set(value, count);
      count += value.byteLength;
    }
  } catch { return undefined; }
  finally { reader.releaseLock(); }
}

async function readExport(response) {
  try { return Buffer.from(await response.arrayBuffer()); }
  catch { fail('export download was incomplete; check the connection and try again'); }
}

// ZIP uses CRC-32 (IEEE), which catches accidental corruption. It does not
// authenticate an archive. This works on the CLI's minimum Node version (20).
const ZIP_CRC_TABLE = Uint32Array.from({ length: 256 }, (_, byte) => {
  let crc = byte;
  for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  return crc >>> 0;
});
function zipCrc32(bytes, start, end) {
  let crc = 0xffffffff;
  for (let offset = start; offset < end; offset++) {
    crc = (crc >>> 8) ^ ZIP_CRC_TABLE[(crc ^ bytes[offset]) & 0xff];
  }
  return (crc ^ 0xffffffff) >>> 0;
}

// Validate the store-only layout and CRCs before saving original bytes.
function requireAsciiProperties(bytes) {
  if (bytes.some(byte => byte > 0x7f)) fail('API did not return ASCII properties; check that the server supports --ascii');
}

function validateBundleDownload(bytes, asciiProperties = false) {
  const invalid = () => fail('API returned an invalid ZIP bundle; check the server URL and try again');
  const end = bytes.length - 22;
  if (end < 0 || bytes.length > 32 * 1024 * 1024 || bytes.readUInt32LE(end) !== 0x06054b50 ||
      bytes.readUInt32LE(end + 4) !== 0 || bytes.readUInt16LE(end + 20) !== 0) invalid();
  const count = bytes.readUInt16LE(end + 10);
  const directorySize = bytes.readUInt32LE(end + 12);
  const directoryOffset = bytes.readUInt32LE(end + 16);
  if (count > 256 || bytes.readUInt16LE(end + 8) !== count || directoryOffset + directorySize !== end) invalid();
  let central = directoryOffset;
  let local = 0;
  const names = new Set();
  const entries = [];
  for (let i = 0; i < count; i++) {
    if (central + 46 > end || local + 30 > directoryOffset || bytes.readUInt32LE(central) !== 0x02014b50 ||
        bytes.readUInt32LE(local) !== 0x04034b50 || bytes.readUInt32LE(central + 42) !== local) invalid();
    const flags = bytes.readUInt16LE(central + 8);
    const crc = bytes.readUInt32LE(central + 16);
    const size = bytes.readUInt32LE(central + 24);
    const nameLen = bytes.readUInt16LE(central + 28);
    const nextCentral = central + 46 + nameLen;
    const nextLocal = local + 30 + nameLen + size;
    if (!nameLen || nextCentral > end || nextLocal > directoryOffset ||
        (flags !== 0 && flags !== 0x0800) || bytes.readUInt16LE(local + 6) !== flags ||
        bytes.readUInt16LE(central + 10) !== 0 || bytes.readUInt16LE(local + 8) !== 0 ||
        bytes.readUInt16LE(central + 30) !== 0 || bytes.readUInt16LE(central + 32) !== 0 ||
        bytes.readUInt16LE(central + 34) !== 0 || bytes.readUInt16LE(local + 28) !== 0 ||
        bytes.readUInt16LE(local + 26) !== nameLen || bytes.readUInt32LE(local + 14) !== crc ||
        bytes.readUInt32LE(central + 20) !== size || bytes.readUInt32LE(local + 18) !== size ||
        bytes.readUInt32LE(local + 22) !== size) invalid();
    const name = bytes.subarray(central + 46, nextCentral);
    const text = name.toString('latin1');
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]*$/.test(text) || names.has(text) ||
        !name.equals(bytes.subarray(local + 30, local + 30 + nameLen))) invalid();
    entries.push({ start: local + 30 + nameLen, end: nextLocal, crc });
    names.add(text);
    central = nextCentral;
    local = nextLocal;
  }
  if (central !== end || local !== directoryOffset) invalid();
  for (const entry of entries) {
    if (zipCrc32(bytes, entry.start, entry.end) !== entry.crc) {
      fail('API returned a ZIP bundle with an invalid entry checksum; try downloading again');
    }
    if (asciiProperties) requireAsciiProperties(bytes.subarray(entry.start, entry.end));
  }
}

const isObjectMap = value => value !== null && typeof value === 'object' && !Array.isArray(value);
// Mirror the exporter's nesting limit. A complete flat fallback is also a
// valid default response, even when some of its dotted names share a prefix.
const MAX_JSON_EXPORT_DEPTH = 100;
function isNestedTranslationMap(value, depth = 0) {
  return depth <= MAX_JSON_EXPORT_DEPTH && isObjectMap(value) && Object.values(value)
    .every(entry => typeof entry === 'string' || isNestedTranslationMap(entry, depth + 1));
}

function validateJsonExport(bytes, flat) {
  const invalid = () => fail('API returned an invalid JSON export; check the server URL and try again');
  let value;
  try { value = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { invalid(); }
  if (!isObjectMap(value)) invalid();
  if (flat && Object.values(value).some(entry => typeof entry !== 'string')) {
    fail('API returned an invalid JSON export: expected a flat map of strings');
  }
  if (!flat && !isNestedTranslationMap(value)) {
    fail('API returned an invalid JSON export: expected string values and at most 100 levels of objects');
  }
}

function writeExport(out, data, noClobber) {
  try { writeFileSync(out, data, { flag: noClobber ? 'wx' : 'w' }); }
  catch (error) {
    if (noClobber && error.code === 'EEXIST') fail('output file already exists; choose a new path to keep the existing file');
    fail('could not write the export; check the destination and try again');
  }
}

async function pull() {
  const locale = opt('locale');
  const format = opt('format', 'json');
  const out = opt('o');
  const all = args.includes('--all');
  const noClobber = args.includes('--no-clobber');
  const flat = args.includes('--flat');
  const ascii = args.includes('--ascii');
  const rawCsv = args.includes('--raw-csv');
  const includeUntranslated = args.includes('--include-untranslated');
  const xliffVersion = opt('xliff-version');
  if (xliffVersion !== undefined && (format !== 'xliff' || all)) fail('--xliff-version is only supported for single-locale XLIFF pull');
  if (xliffVersion !== undefined && xliffVersion !== '2.0') fail('--xliff-version must be 2.0; omit it for XLIFF 1.2');
  if (includeUntranslated && (format !== 'xliff' || all)) fail('--include-untranslated is only supported for single-locale XLIFF pull');
  if (rawCsv && format !== 'csv') fail('--raw-csv is only supported for CSV pull');
  if (ascii && format !== 'properties') fail('--ascii is only supported for properties pull');
  if (flat && format !== 'json') fail('--flat is only supported for JSON pull');
  if (flat && all) fail('JSON bundles already contain flat JSON; drop --flat');
  if (noClobber && !out) fail('--no-clobber needs -o <file>');
  if (noClobber && existsSync(out)) fail('output file already exists; choose a new path to keep the existing file');
  if (!FORMATS.has(format)) fail(`unknown format ${format} (${[...FORMATS].join('|')})`);
  const { project } = config();
  const branch = branchQuery();
  const option = [flat && 'flat=true', ascii && 'encoding=ascii', rawCsv && 'mode=raw',
    includeUntranslated && 'includeUntranslated=true', xliffVersion && 'version=2.0'].filter(Boolean).join('&');
  const scope = option ? `${branch}${branch ? '&' : '?'}${option}` : branch;
  const confirmRawCsv = res => {
    if (rawCsv && res.headers.get('X-OpenLocale-CSV-Mode') !== 'raw') {
      fail('API did not confirm raw CSV; check that the server supports --raw-csv');
    }
  };
  const exportLabel = rawCsv ? 'raw CSV (interchange only; do not open in a spreadsheet)' :
    xliffVersion ? `XLIFF 2.0${includeUntranslated ? ' for translation' : ''}` : includeUntranslated ? 'XLIFF for translation' : format;
  if (all) {
    if (locale) fail('pull --all exports every locale into one zip; drop --locale');
    if (!out) fail('pull --all needs -o <file.zip> (binary output)');
    const res = await api(`/projects/${project}/export-bundle/${format}${scope}`, { raw: true });
    if (!res.ok) fail(`export-bundle -> ${res.status}`);
    confirmRawCsv(res);
    const buf = await readExport(res);
    validateBundleDownload(buf, ascii);
    writeExport(out, buf, noClobber);
    console.log(`wrote ${out} (${buf.length} bytes, all locales, ${exportLabel}, store-only zip)`);
    return;
  }
  if (!locale) fail('pull needs --locale <code> (or --all for a bundle zip)');
  const suffix = format === 'json' ? '' : `/${format}`;
  const res = await api(`/projects/${project}/export/${pathSegment(locale, 'locale')}${suffix}${scope}`, { raw: true });
  if (!res.ok) {
    if (xliffVersion === '2.0' && res.status === 422 && await readSmallErrorCode(res) === 'XLIFF_20_EXPORT_KEY_NAME') {
      fail('XLIFF 2.0 cannot use some saved key names. No file was written. Rerun without --xliff-version 2.0 to use XLIFF 1.2 and keep the original names');
    }
    fail(`export -> ${res.status}`);
  }
  confirmRawCsv(res);
  if (xliffVersion && res.headers.get('X-OpenLocale-XLIFF-Version') !== xliffVersion) {
    fail('API did not confirm XLIFF 2.0; check that the server supports --xliff-version 2.0');
  }
  if (includeUntranslated && res.headers.get('X-OpenLocale-XLIFF-Include-Untranslated') !== 'true') {
    fail('API did not confirm the XLIFF export for translation; check that the server supports --include-untranslated');
  }
  if (xliffVersion || includeUntranslated) {
    const mime = res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
    if (mime !== 'application/x-xliff+xml') fail('API did not return the expected XLIFF text');
  }
  // Forward export bytes, including a BOM if present, without a UTF-8 decode/re-encode.
  const bytes = await readExport(res);
  if (xliffVersion || includeUntranslated) {
    try { new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { fail('XLIFF export is not valid UTF-8'); }
  }
  if (format === 'json') validateJsonExport(bytes, flat);
  if (ascii) requireAsciiProperties(bytes);
  if (out) { writeExport(out, bytes, noClobber); console.log(`wrote ${out} (${locale}, ${exportLabel})`); }
  else process.stdout.write(bytes);
}

const pluralCategories = new Set(['zero', 'one', 'two', 'few', 'many', 'other']);
const isOtaPluralPayload = payload => payload === null || (isObjectMap(payload) && Object.values(payload).every(forms =>
  isObjectMap(forms) && Object.hasOwn(forms, 'other') &&
  Object.entries(forms).every(([category, value]) => pluralCategories.has(category) && typeof value === 'string')));

async function otaPull() {
  const locale = opt('locale');
  const branch = opt('branch', 'main');
  const version = opt('version');
  const publicationId = opt('publication-id');
  const out = opt('o');
  const noClobber = args.includes('--no-clobber');
  const includePluralForms = args.includes('--include-plural-forms');
  if (!locale) fail('ota-pull needs --locale <code>');
  const validVersion = n => Number.isInteger(n) && n > 0 && n <= 2147483647;
  if (version !== undefined && (!/^[1-9][0-9]*$/.test(version) || !validVersion(Number(version)))) {
    fail('OTA version must be a positive 32-bit integer');
  }
  if (noClobber && !out) fail('--no-clobber needs -o <file>');
  if (noClobber && existsSync(out)) fail('output file already exists; choose a new path to keep the existing file');
  const { project } = config();
  const scope = queryString({ locale: version === undefined ? locale : undefined, publicationId,
    includePluralForms: includePluralForms ? 'true' : undefined });
  const path = version === undefined ? 'latest' : `${version}/${pathSegment(locale, 'locale')}`;
  const res = await api(`/projects/${project}/ota/${path}${scope}`, { raw: true });
  if (res.status !== 200) fail(`OTA bundle download -> ${res.status}`);
  const mimeType = res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mimeType !== 'application/json') fail('OTA bundle did not return JSON');
  if (publicationId !== undefined && res.headers.get('x-openlocale-publication-id') !== publicationId) {
    fail('OTA bundle did not confirm the requested publication ID');
  }
  const digest = res.headers.get('x-openlocale-bundle-sha256');
  if (!digest || !/^[0-9a-f]{64}$/.test(digest)) fail('OTA bundle did not include its SHA-256 digest');
  const bytes = await readExport(res);
  if (createHash('sha256').update(bytes).digest('hex') !== digest) fail('OTA bundle failed its SHA-256 integrity check');
  let bundle;
  try { bundle = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)); }
  catch { fail('OTA bundle contains invalid UTF-8 JSON'); }
  if (!bundle || !validVersion(bundle.version) || bundle.branch !== branch || bundle.locale !== locale ||
      (version !== undefined && bundle.version !== Number(version)) || !isObjectMap(bundle.translations) ||
      !Object.values(bundle.translations).every(value => typeof value === 'string')) {
    fail('OTA bundle did not match the requested scope or translation shape');
  }
  if ((includePluralForms || Object.hasOwn(bundle, 'pluralForms')) && !isOtaPluralPayload(bundle.pluralForms)) {
    fail('OTA bundle did not include valid plural forms');
  }
  if (out) {
    writeExport(out, bytes, noClobber);
    console.log(`wrote ${vis(out)} (${vis(locale)}, OTA version ${bundle.version}, branch ${vis(branch)})`);
  } else process.stdout.write(bytes);
}

async function otaList() {
  const { project } = config();
  const res = await api(`/projects/${project}/ota`, { raw: true });
  if (!res.ok) fail(`OTA list -> ${res.status}`);
  const result = await res.json().catch(() => null);
  const nonblank = value => typeof value === 'string' && !!value.trim();
  const timestamp = value => {
    if (typeof value !== 'string') return false;
    const date = new Date(value);
    return Number.isFinite(date.getTime()) && date.toISOString() === value;
  };
  if (!Array.isArray(result) || !result.every(row => row && nonblank(row.id) && nonblank(row.branch) &&
      Number.isInteger(row.version) && row.version >= 1 && row.version <= 2147483647 && timestamp(row.createdAt) &&
      Array.isArray(row.locales) && row.locales.every(nonblank) && isCount(row.translations))) {
    fail('API returned invalid OTA publication metadata');
  }
  const publications = result.map(({id, version, branch, createdAt, locales, translations}) =>
    ({id, version, branch, createdAt, locales, translations}));
  console.log(JSON.stringify(publications, null, 2));
}

async function tmSuggest() {
  const locale = opt('locale');
  const source = opt('source');
  if (!locale) fail('tm-suggest needs --locale <target code>');
  if (!source) fail('tm-suggest needs --source <text>');
  const { project } = config();
  const query = new URLSearchParams({ locale, source });
  const res = await api(`/projects/${project}/tm/suggest?${query}`, { raw: true });
  // Do not quote source text or an untrusted response body in diagnostics.
  if (!res.ok) fail(`TM suggestions -> ${res.status}`);
  const result = await res.json().catch(() => null);
  if (!Array.isArray(result?.suggestions) || result.suggestions.length > 5 || !result.suggestions.every(row => row &&
      typeof row.sourceText === 'string' && row.sourceText.length > 0 &&
      typeof row.targetText === 'string' && row.targetText.length > 0 &&
      Number.isFinite(row.score) && row.score >= 0 && row.score <= 1)) {
    fail('API returned invalid memory suggestions');
  }
  const suggestions = result.suggestions.map(({ sourceText, targetText, score }) => ({ sourceText, targetText, score }));
  console.log(JSON.stringify({ suggestions }, null, 2));
}

async function tmx() {
  const locale = opt('locale');
  const out = opt('o');
  const noClobber = args.includes('--no-clobber');
  if (!locale) fail('tmx needs --locale <target code>');
  if (noClobber && !out) fail('--no-clobber needs -o <file>');
  if (noClobber && existsSync(out)) fail('output file already exists; choose a new path to keep the existing file');
  const { project } = config();
  const res = await api(`/projects/${project}/tm/${pathSegment(locale, 'locale')}/tmx`, { raw: true });
  if (res.status === 422) fail('TMX export blocked: saved memory contains characters not allowed in XML 1.0');
  if (!res.ok) fail(`TMX export -> ${res.status}`);
  const invalid = () => fail('API returned an invalid TMX download; check the server URL and try again');
  const mimeType = res.headers.get('content-type')?.split(';', 1)[0]?.trim().toLowerCase();
  if (mimeType !== 'application/x-tmx+xml') invalid();
  const bytes = await readExport(res);
  let text;
  try { text = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
  catch { invalid(); }
  // Check only the envelope, then write the unchanged response bytes.
  if (!/^[ \t\r\n]*(?:<\?xml[ \t\r\n][^<>]*?\?>[ \t\r\n]*)?<tmx[ \t\r\n]+version=(["'])1\.4\1[ \t\r\n]*>/.test(text) ||
      !/<\/tmx[ \t\r\n]*>[ \t\r\n]*$/.test(text)) invalid();
  if (out) {
    writeExport(out, bytes, noClobber);
    console.log(`wrote ${vis(out)} (${vis(locale)}, project-wide TMX)`);
  } else process.stdout.write(bytes);
}

async function locales() {
  const { project } = config();
  const res = await api(`/projects/${project}`, { raw: true });
  if (res.status !== 200) fail(`Project locales -> ${res.status}`);
  const metadata = await res.json().catch(() => null);
  const validCode = code => typeof code === 'string' && !!code.trim() && !/[\u0000-\u001f\u007f-\u009f]/.test(code);
  const invalid = () => fail('API returned invalid project locale metadata');
  const requestedId = decodeURIComponent(project);
  const uuidShape = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
  // PostgreSQL serializes UUIDs in lowercase even when supplied in uppercase.
  const matchesProject = metadata?.id === requestedId || (uuidShape.test(requestedId) &&
    typeof metadata?.id === 'string' && metadata.id.toLowerCase() === requestedId.toLowerCase());
  if (!matchesProject || !validCode(metadata.baseLocale) ||
      !Array.isArray(metadata.locales) || !metadata.locales.every(row => validCode(row?.code))) invalid();
  const codes = metadata.locales.map(row => row.code);
  if (new Set(codes).size !== codes.length || !codes.includes(metadata.baseLocale)) invalid();
  console.log(JSON.stringify({baseLocale:metadata.baseLocale,locales:codes.sort()},null,2));
}

async function keys() {
  const search = opt('search');
  const { project } = config();
  const params = new URLSearchParams();
  if (search) params.set('search', search);
  const br = opt('branch');
  if (br) params.set('branch', br);
  const ps = params.toString();
  const q = ps ? `?${ps}` : '';
  const list = await api(`/projects/${project}/keys${q}`);
  if (!Array.isArray(list) || !list.every(k => typeof k?.name === 'string' &&
      (k.description == null || typeof k.description === 'string'))) {
    fail('API returned an incomplete key list; check the server URL and connection');
  }
  for (const k of list) console.log(`${vis(k.name)}${k.description ? `\t${vis(k.description)}` : ''}`);
  console.error(`${list.length} key(s)`);
}

async function imports() {
  if (opt('branch')) fail('import runs are not branch-scoped; drop --branch');
  const { project } = config();
  const limit = Number(opt('limit', '50'));
  if (!Number.isInteger(limit) || limit < 1) fail('--limit must be a positive integer');
  const runs = await api(`/projects/${project}/imports`);
  const shown = Array.isArray(runs) ? runs.slice(0, limit) : null;
  if (!shown || !shown.every(r => hasCounts(r) &&
    ['id', 'createdAt', 'localeCode', 'status'].every(key => typeof r[key] === 'string' && r[key].trim()))) {
    fail('API returned an incomplete import run list; check the server URL and connection');
  }
  for (const r of shown) {
    // actorId is set for JWT and token imports alike; null means the actor
    // user row no longer exists (SetNull on delete), never "token origin".
    console.log(`${vis(r.createdAt)}  ${vis(r.localeCode)}  ${vis(r.status)}  ${r.translationsUpserted} upserted, ${r.keysCreated} key(s) created, ` +
      `${r.unchangedSkipped} unchanged, ${r.failed} failed  ${vis(r.actor?.email ?? 'unknown actor')}  ${scrub(r.id)}${r.error ? `  - ${scrub(r.error)}` : ''}`);
  }
  console.error(`${Math.min(limit, runs.length)} of ${runs.length} import run(s) (newest first)`);
}

const usage = `open-locale <command>
  push <file> --locale <code>            import a translations file (json/xml/strings/stringsdict/csv/po/pot/xlf/properties/arb/yaml/resx)
  push <file> --locale <c> --dry-run     preview counts without writing (not available for bundle zip)
  push <file.zip> [--format f] [--fail-on-skipped]
                                         import a store-only zip from pull --all (compressed zips are rejected;
                                         no rollback across locales)
                                         --fail-on-skipped exits 1 if any bundle entry is skipped
  pull --locale <code> [--format f] [-o file]   export translations (json|csv|android|ios|stringsdict|po|pot|xliff|properties|arb|yaml|resx)
  pull --all [--format f] -o <file.zip>  export every locale as one store-only zip
  pull --locale <code> --flat           export single-locale JSON with literal dotted keys
  pull --format properties --ascii     escape Unicode for Java (single locale or --all)
  pull --format xliff --locale <code> --include-untranslated  include saved source text for keys with no target
  pull --format xliff --locale <code> --xliff-version 2.0     request XLIFF 2.0 (default 1.2)
  pull --format csv --raw-csv          lossless interchange CSV; do not open in a spreadsheet
  pull with -o and --no-clobber         refuse to overwrite an existing file
  ota-list                               list retained OTA publications as JSON
  ota-pull --locale <code> [--version N] [--publication-id ID] [-o file] [--no-clobber]
                                         download verified OTA JSON (latest by default)
  ota-pull --include-plural-forms        include captured plural categories
  tm-suggest --locale <target> --source <text>  look up project-wide saved memory as JSON
  tmx --locale <target> [-o file] [--no-clobber]  export project-wide translation memory (TMX 1.4)
  keys [--search term]                   list keys
  locales                                list project locale codes and base locale as JSON
  imports [--limit N]                    list recent import runs (newest first, API caps at 50)
  docs                                   print the OpenAPI docs URL
options: push/pull/keys/ota-pull accept [--branch name] to scope the read or write to a
  branch (default: main); imports, locales, ota-list, tm-suggest and tmx are not branch-scoped
exit codes: 0 = success (bundle entries with no matching locale are skipped and listed
  on stderr; skips alone keep exit 0 unless --fail-on-skipped is set);
  1 = any failed key or locale (or skipped bundle entry with --fail-on-skipped), details on stderr`;
if (!cmd || cmd === 'help' || cmd === '--help') { console.log(usage); process.exit(cmd ? 0 : 1); }
validateArguments();
if (cmd === 'docs') { const { url } = config(); console.log(`${url}/api/openapi.json`); process.exit(0); }
if (cmd === 'push') await push();
else if (cmd === 'pull') await pull();
else if (cmd === 'keys') await keys();
else if (cmd === 'locales') await locales();
else if (cmd === 'tmx') await tmx();
else if (cmd === 'ota-list') await otaList();
else if (cmd === 'ota-pull') await otaPull();
else if (cmd === 'tm-suggest') await tmSuggest();
else if (cmd === 'imports') await imports();
else fail(`unknown command: ${cmd}\n${usage}`);
