// Types for the core-workflow subset the SDK wraps. Not full API parity.
//
// Transport guarantees every caller gets, on every method below:
// - Requests are sent with redirect:'error'. A redirect response rejects;
//   it is never followed, so the API token and request body are never
//   forwarded to a redirect target, same origin or cross origin.
// - Query options are URL-encoded by the SDK. Null and undefined option
//   values are omitted; an explicitly empty string is sent verbatim.
export interface ClientOptions { url: string; token: string; fetchImpl?: typeof fetch; }
export declare class OpenLocaleError extends Error {
  status: number; path: string;
  constructor(status: number, message: string, path: string);
}
/** The selected XLIFF 2.0 download cannot preserve every saved key name. */
export declare class Xliff20ExportKeyNameError extends OpenLocaleError {
  readonly code: 'XLIFF_20_EXPORT_KEY_NAME';
  constructor(path: string);
}
export interface BranchOpts { branch?: string; }
export interface KeysListOptions extends BranchOpts {
  /** Filter by key name. */
  search?: string;
  tag?: string;
  /** Status of the saved translation in locale; requires locale. */
  status?: string;
  /** Locale for the saved status and value filters, not a projection of result rows. */
  locale?: string;
  /** Search saved base values in locale; requires locale. */
  valueSearch?: string;
  /** Defaults to contains; requires valueSearch when specified. */
  valueMatch?: 'contains' | 'exact';
}
export interface KeyCreateOptions extends BranchOpts { description?: string; isPlural?: boolean; }
export interface KeyComment {
  id: string; keyId: string; localeCode: string | null; body: string;
  authorId: string | null; parentId: string | null; createdAt: string;
  author: { displayName: string; email: string } | null;
  mentions: { commentId: string; userId: string; user: { id: string; displayName: string; email: string } }[];
}
export interface KeyCommentOptions { /** Includes key-wide comments as well as this locale. */ locale?: string; }
export interface AddKeyCommentOptions {
  /** Omit for a key-wide comment, including when replying. */
  locale?: string;
  /** Reply to an existing top-level comment on the same key. */
  parentId?: string;
}

export type ScreenshotMimeType = 'image/png' | 'image/jpeg' | 'image/gif' | 'image/webp';
export interface KeyScreenshot {
  id: string; filename: string; mimeType: ScreenshotMimeType; byteSize: number; createdAt: string;
  uploader: { displayName: string; email: string } | null;
}
export interface ScreenshotDownload { mimeType: ScreenshotMimeType; bytes: Uint8Array; }
export interface ScreenshotUploadOptions { filename: string; mimeType: ScreenshotMimeType; }
export type ScreenshotUpload = Omit<KeyScreenshot, 'uploader'>;



export type TranslationPutOptions = BranchOpts & {
  /** Locale-specific forms for a plural key, including `other`. Omit to preserve stored forms. */
  pluralForms?: Record<string, string>;
} & (
  /** Version zero is create-only; omit the version for the legacy unconditional write. */
  { expectedVersion?: number; expectedRowId?: never }
  /** Pair a previously loaded row identity with its positive version. */
  | { expectedVersion: number; expectedRowId: string }
);
export interface TranslationReviewGuard {
  /** Positive version of the previously loaded stored row. */
  expectedVersion: number;
  expectedRowId: string;
}
/** An existing stored translation, as returned by key reads and translation saves. */
export interface TranslationRow {
  keyId: string;
  projectId: string;
  localeCode: string;
  value: string;
  /** May be a project-defined status. */
  status: string;
  /** Use the version with the row ID from the same read for a guarded update. */
  version: number;
  rowId: string;
  pluralForms: Record<string, string> | null;
  mtScore: number | null;
  mtProvider: string | null;
  /** Serialized timestamp, not a Date instance. */
  updatedAt: string;
}
export interface TranslationHistoryEntry {
  id: string;
  keyId: string;
  localeCode: string;
  value: string;
  previousValue: string | null;
  status: string;
  changedById: string | null;
  changedBy: { displayName: string; email: string } | null;
  importId: string | null;
  /** Serialized timestamp, not a Date instance. */
  createdAt: string;
}
export interface ProjectKey {
  id: string;
  projectId: string;
  branchId: string;
  name: string;
  description: string;
  isPlural: boolean;
  maxLength: number | null;
  tags: string[];
  createdAt: string;
  updatedAt: string;
  revision: number;
  translations: TranslationRow[];
}
export interface ProjectKeyListRow extends ProjectKey {
  _count: { comments: number; screenshots: number };
}
export interface TranslationMemorySuggestion { sourceText: string; targetText: string; score: number; }
export interface TranslationMemorySuggestions { suggestions: TranslationMemorySuggestion[]; }
export interface ImportOptions extends BranchOpts { dryRun?: boolean; }
export type TextImportFormat = 'csv' | 'android' | 'ios' | 'stringsdict' | 'po' | 'pot' | 'xliff' | 'resx' | 'properties' | 'arb' | 'yaml';
export type BundleExportFormat = 'json' | TextImportFormat;
export interface TextExportOptions extends BranchOpts {
  /** CSV only. Defaults to spreadsheet-safe. Raw is for interchange, requires server confirmation and is not for spreadsheet use. */
  mode?: 'safe' | 'raw';
  /** Java properties only; ascii uses Java Unicode escapes, default utf8. */
  encoding?: 'utf8' | 'ascii';
  /** Single-locale XLIFF only. Include units with saved source text but no target row. Requires server confirmation when true. */
  includeUntranslated?: boolean;
  /** Single-locale XLIFF only. Omit for 1.2. Server must confirm the explicit 2.0 selection. */
  xliffVersion?: '2.0';
}
export interface BundleExportOptions extends Omit<TextExportOptions, 'includeUntranslated' | 'xliffVersion'> {
  includeUntranslated?: never;
  xliffVersion?: never;
}
export interface BundleImportOptions extends BranchOpts { /** ZIP imports write immediately and have no dry run. */ dryRun?: never; }
export interface BundleImportSummary {
  format: BundleExportFormat; branch: string; imported: ImportSummary[];
  skipped: { name: string; reason: string }[];
  failedLocales: { locale: string; status: number; error: string }[];
}
/** Escape hatch for endpoints without a named helper. `raw` returns the Response. */
export interface RequestOptions { method?: string; body?: unknown; raw?: boolean; }
export type ImportRunStatus = 'RUNNING' | 'COMPLETED' | 'PARTIAL' | 'FAILED';
export interface ImportSummary {
  locale: string; keysCreated: number; translationsUpserted: number;
  unchangedSkipped: number; failed: number; failures?: string[]; dryRun?: boolean;
  status?: Exclude<ImportRunStatus, 'RUNNING'>; error?: string; untranslatedSkipped?: number; nonTranslatableSkipped?: number;
  /** Persisted run ID; absent from a preview. */
  importId?: string;
}
export interface SingleFileImportSummary extends ImportSummary {
  /** The branch matched and confirmed by the API, including main by default. */
  branch: string;
}
export interface ImportRun {
  id: string; projectId: string; localeCode: string; actorId: string | null;
  status: ImportRunStatus; keysCreated: number; translationsUpserted: number;
  unchangedSkipped: number; failed: number; error: string | null;
  createdAt: string; updatedAt: string; actor: { displayName: string; email: string } | null;
}
/**
 * `etag` revalidates a previous pull: sent as If-None-Match, never as a
 * query parameter. `publicationId` pins an immutable publication; empty pins
 * are sent and rejected.
 */
export interface OtaOptions extends OtaCachedOptions { etag?: string; }
export interface OtaPublication {
  id: string;
  version: number;
  branch: string;
  /** Publication time as an ISO UTC string. */
  createdAt: string;
  locales: string[];
  /** Translation count, not bundle contents. */
  translations: number;
}
export interface OtaBundle {
  version: number;
  branch: string;
  translations: Record<string, string>;
  /** Opt-in published forms. Null means the older publication did not capture them. */
  pluralForms?: Record<string, Record<string, string>> | null;
}
/** Bundle pull options with SDK-managed revalidation. */
export interface OtaCachedOptions extends BranchOpts { publicationId?: string; includePluralForms?: boolean; }
/** Publication ID is null when the server does not expose it. */
export type OtaCachedPull = { revalidated: boolean; etag: string | null; sha256: string; publicationId: string | null; bundle: OtaBundle };
/**
 * Selected response ETag is null when absent. A 304 has no bundle: the SDK
 * confirms any requested publication ID but cannot verify body bytes on a 304.
 * It returns the response digest header so the caller can compare it against
 * the copy it holds. A fresh pull always carries a verified digest and bundle.
 * Publication ID comes from the response header, or is null when absent.
 */
export type OtaPull =
  | { notModified: true; etag: string | null; sha256: string | null; publicationId: string | null; bundle?: never }
  | { notModified: false; etag: string | null; sha256: string; publicationId: string | null; bundle: OtaBundle };
export interface OpenLocaleClient {
  request: (path: string, opts?: RequestOptions) => Promise<any>;
  projects: {
    list: () => Promise<any[]>;
    get: (projectId: string) => Promise<any>;
  };
  keys: {
    list: (projectId: string, opts?: KeysListOptions) => Promise<ProjectKeyListRow[]>;
    /** Up to 200 comments in creation order, including any one-level replies. */
    listComments: (projectId: string, keyId: string, opts?: KeyCommentOptions) => Promise<KeyComment[]>;
    addComment: (projectId: string, keyId: string, body: string, opts?: AddKeyCommentOptions) => Promise<KeyComment>;
    /** Read the screenshot list without fetching any image bodies. */
    listScreenshots: (projectId: string, keyId: string) => Promise<KeyScreenshot[]>;
    /** Attach one image of up to 2 MiB to the key. */
    uploadScreenshot: (projectId: string, keyId: string, bytes: Uint8Array, opts: ScreenshotUploadOptions) => Promise<ScreenshotUpload>;
    /** Download the original image bytes and media type. */
    downloadScreenshot: (projectId: string, keyId: string, screenshotId: string) => Promise<ScreenshotDownload>;
    create: (projectId: string, name: string, opts?: KeyCreateOptions) => Promise<ProjectKey>;
  };
  translations: {
    get: (projectId: string, locale: string, opts?: BranchOpts) => Promise<Record<string, string>>;
    put: (projectId: string, keyId: string, locale: string, value: string, opts?: TranslationPutOptions) => Promise<TranslationRow>;
    /** Up to 50 saved history entries; not a full audit or a source of row-version guards. */
    history: (projectId: string, keyId: string, locale: string) => Promise<TranslationHistoryEntry[]>;
    setStatus: (projectId: string, keyId: string, locale: string, status: string, guard: TranslationReviewGuard) => Promise<TranslationRow>;
  };
  ota: {
    /** Read retained, project-wide publication metadata. This does not download bundles. */
    listPublications: (projectId: string) => Promise<OtaPublication[]>;
    latest: (projectId: string, locale: string, opts?: OtaOptions) => Promise<OtaPull>;
    /** Revalidate the latest bundle before use. Bounded in-memory cache per client; never falls back on errors. */
    latestCached: (projectId: string, locale: string, opts?: OtaCachedOptions) => Promise<OtaCachedPull>;
    /** Version must be a positive 32-bit integer. */
    version: (projectId: string, version: number, locale: string, opts?: OtaOptions) => Promise<OtaPull>;
    /** Revalidate a positive 32-bit version. Optionally pin a publication ID to distinguish a recreated branch. */
    versionCached: (projectId: string, version: number, locale: string, opts?: OtaCachedOptions) => Promise<OtaCachedPull>;
  };
  tm: {
    /** Up to five matches from project-wide saved memory for the target locale. */
    suggest: (projectId: string, locale: string, source: string) => Promise<TranslationMemorySuggestions>;
    /** Download project-wide memory as UTF-8 TMX 1.4 text. Rejects a missing or invalid download envelope. */
    exportTmx: (projectId: string, locale: string) => Promise<string>;
  };
  io: {
    /** Up to 50 recent project-wide import runs, newest first. Previews do not create runs. */
    listImportRuns: (projectId: string) => Promise<ImportRun[]>;
    importEntries: (projectId: string, locale: string, entries: Record<string, unknown>, opts?: ImportOptions) => Promise<SingleFileImportSummary>;
    /** Import already-decoded file text. Use importEntries for JSON. */
    importText: (projectId: string, locale: string, format: TextImportFormat, text: string, opts?: ImportOptions) => Promise<SingleFileImportSummary>;
    /** Import a ZIP by locale filename. Reports outcomes per locale; does not offer a preview. */
    importBundle: (projectId: string, format: BundleExportFormat, archive: Uint8Array, opts?: BundleImportOptions) => Promise<BundleImportSummary>;
    /** Download all locales in a store-only ZIP. Checks the archive envelope, not entry CRCs. */
    exportBundle: (projectId: string, format: BundleExportFormat, opts?: BundleExportOptions) => Promise<Uint8Array>;
    exportText: (projectId: string, locale: string, format: string, opts?: TextExportOptions) => Promise<string>;
  };
}
export interface MessageFormatter {
  /** Render one message with explicit values. Throws OpenLocaleError on an unknown key, missing/unused/mistyped parameter or unsupported message syntax. */
  format: (key: string, params?: Record<string, string | number | boolean>) => string;
  /** Sorted recognized ICU/simple parameter names for a message; printf tokens are positional and not listed. */
  parameterNames: (key: string) => string[];
}
/**
 * Deliberate local renderer for flat key->string maps such as the result of
 * translations.get() or a verified OTA bundle's translations field. This is
 * NOT ICU MessageFormat: only ICU/simple `{name}` placeholders and printf
 * `%s`/`%d`/`%i`/`%f` tokens (with optional `%1$s` position) are resolved.
 * `%%` emits a literal percent and consumes no parameter.
 * `%d`, `%i` and `%f` require a finite number or a nonblank numeric string.
 * Named and numbered tokens reserve their arguments. Bare printf tokens use
 * the remaining arguments in Object.keys(params) order.
 * Full ICU select/plural syntax is rejected, never evaluated.
 */
export declare function createMessageFormatter(translations: Record<string, string>): MessageFormatter;
export declare function formatMessage(translations: Record<string, string>, key: string, params?: Record<string, string | number | boolean>): string;
/** Select a stored cardinal plural form for a locale and interpolate it.
 * An absent category uses `other`; an explicitly empty form is kept.
 * The count selects the form but is not injected as a placeholder.
 */
export declare function formatPluralMessage(
  forms: Readonly<Record<string, string>>, locale: string, count: number, params?: Record<string, string | number | boolean>,
): string;
export declare function createClient(opts: ClientOptions): OpenLocaleClient;
