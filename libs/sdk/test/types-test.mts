// Compile-only type contract for the SDK: OTA result narrowing, query option
// shapes and the request surface. Run:
//   tsc --noEmit --strict --skipLibCheck --lib es2022,dom \
//     --module nodenext --moduleResolution nodenext libs/sdk/test/types-test.mts
import {
  createClient,
  createMessageFormatter,
  formatMessage,
  formatPluralMessage,
  OpenLocaleError,
  Xliff20ExportKeyNameError,
  type BranchOpts,
  type ClientOptions,
  type ImportOptions,
  type ImportSummary,
  type ImportRun,
  type KeyComment,
  type KeyScreenshot,
  type ScreenshotDownload,
  type ScreenshotUpload,
  type BundleImportSummary,
  type TranslationMemorySuggestions,
  type KeysListOptions,
  type OtaBundle,
  type OtaOptions,
  type OtaPull,
  type OtaPublication,
  type RequestOptions,
} from '../src/index.js';

const client = createClient({ url: 'https://example.invalid', token: 'test-only' } satisfies ClientOptions);

async function publicationList(): Promise<void> {
  const publications: OtaPublication[] = await client.ota.listPublications('project');
  for (const publication of publications) {
    const count: number = publication.translations;
    void count;
    void client.ota.versionCached('project', publication.version, 'en', { branch: publication.branch, publicationId: publication.id });
    // @ts-expect-error publication entries are metadata, not bundle bodies.
    void publication.translations.greeting;
  }
  // @ts-expect-error this listing is project-wide.
  void client.ota.listPublications('project', { branch: 'preview' });
}

async function cachedPull(): Promise<void> {
  const result = await client.ota.latestCached('project', 'en', { publicationId: 'pub-1', includePluralForms: true });
  const other: string | undefined = result.bundle.pluralForms?.greeting?.other;
  const publicationId: string | null = result.publicationId;
  if (publicationId) void client.ota.versionCached('project', result.bundle.version, 'en', { publicationId });
  void other;
  // @ts-expect-error the SDK accepts a boolean and encodes the query value.
  client.ota.latest('project', 'en', { includePluralForms: 'true' });
  const revalidated: boolean = result.revalidated;
  const bundle: OtaBundle = result.bundle;
  void revalidated; void bundle;
  const pinned: OtaBundle = (await client.ota.versionCached('project', 1, 'en', { publicationId: 'pub-1' })).bundle;
  void pinned;
  // @ts-expect-error a version must be supplied as a number.
  client.ota.versionCached('project', '1', 'en');
  // @ts-expect-error numbered manual pulls also require a number.
  client.ota.version('project', '1', 'en');
  // @ts-expect-error the helper manages the validator itself.
  client.ota.latestCached('project', 'en', { etag: 'custom' });
}

function pluralFormatting(): void {
  const text: string = formatPluralMessage({ other: '{count} items' }, 'en', 2, { count: 2 });
  void text;
  // @ts-expect-error counts are numbers, not preformatted labels.
  formatPluralMessage({ other: 'items' }, 'en', 'two');
}

async function otaNarrowing(): Promise<void> {
  const result: OtaPull = await client.ota.latest('project', 'en');
  if (result.notModified) {
    const etag: string | null = result.etag;
    const sha: string | null = result.sha256;
    const publicationId: string | null = result.publicationId;
    void etag; void sha; void publicationId;
    // @ts-expect-error a 304 carries no bundle to read.
    result.bundle.version;
  } else {
    const bundle: OtaBundle = result.bundle;
    const value: string | undefined = bundle.translations['key'];
    const version: number = bundle.version;
    const branch: string = bundle.branch;
    // A fresh pull always verifies and returns a digest.
    const sha: string = result.sha256;
    void value; void version; void branch; void sha;
  }
}

// @ts-expect-error a fresh result without a bundle is not a valid OtaPull.
const noBundle: OtaPull = { notModified: false, etag: null, sha256: 'x', publicationId: null };
// @ts-expect-error a 304 result cannot carry a bundle.
const cachedBundle: OtaPull = { notModified: true, etag: null, sha256: null, publicationId: null, bundle: { version: 1, branch: 'main', translations: {} } };
void noBundle; void cachedBundle;

function queryOptions(): void {
  const branch: BranchOpts = { branch: 'feature/x' };
  const keys: KeysListOptions = { ...branch, search: 'greeting' };
  const ota: OtaOptions = { ...branch, etag: '"v1"', publicationId: 'pub-1' };
  const imp: ImportOptions = { ...branch, dryRun: true };
  void keys; void ota; void imp;
  // @ts-expect-error the publication pin is a string, not a number.
  client.ota.latest('project', 'en', { publicationId: 4 });
  // @ts-expect-error dryRun is a boolean; the SDK owns its 'true' encoding.
  client.io.importEntries('project', 'en', {}, { dryRun: 'true' });
  client.keys.create('project', 'items', { branch: 'release', isPlural: true });
  client.translations.put('project', 'key', 'en', 'items', { pluralForms: { one: 'item', other: 'items' } });
  // @ts-expect-error the plural-key flag is boolean.
  client.keys.create('project', 'items', { isPlural: 'true' });
  // @ts-expect-error plural form values must be strings.
  client.translations.put('project', 'key', 'en', 'items', { pluralForms: { other: 2 } });
  client.translations.put('project', 'key', 'en', 'items', { expectedVersion: 0 });
  client.translations.put('project', 'key', 'en', 'items', { expectedVersion: 2, expectedRowId: 'row' });
  // @ts-expect-error row identity alone cannot guard a write.
  client.translations.put('project', 'key', 'en', 'items', { expectedRowId: 'row' });
  // @ts-expect-error unknown query options are rejected.
  client.keys.list('project', { branch: 'main', cursor: 'next' });
}

function requestSurface(): void {
  const raw: RequestOptions = { method: 'POST', body: { entries: {} }, raw: true };
  void raw;
  // @ts-expect-error raw is a boolean flag.
  const bad: RequestOptions = { raw: 'yes' };
  void bad;
  const comments: Promise<KeyComment[]> = client.keys.listComments('project', 'key', {locale:'he'});
  void comments.then(rows => rows[0]?.parentId);
  const reply: Promise<KeyComment> = client.keys.addComment('project', 'key', 'A review note', {locale:'he', parentId:'comment'});
  void reply;
  // @ts-expect-error a given key ID, not a branch option, scopes a comment
  client.keys.addComment('project', 'key', 'Review note', {branch:'other'});
  const shots: Promise<KeyScreenshot[]> = client.keys.listScreenshots('project', 'key');
  const picture: Promise<ScreenshotDownload> = client.keys.downloadScreenshot('project', 'key', 'shot');
  void shots;
  void picture.then(file => file.bytes[0]);
  const attached: Promise<ScreenshotUpload> = client.keys.uploadScreenshot('project','key',new Uint8Array(), {filename:'context.png',mimeType:'image/png'});
  void attached;
  // @ts-expect-error unsupported screenshot media type
  client.keys.uploadScreenshot('project','key',new Uint8Array(), {filename:'page.html',mimeType:'text/html'});
  // @ts-expect-error the key selects its branch; comment reads do not take branch options
  client.keys.listComments('project', 'key', {branch:'preview'});
  const summary: Promise<ImportSummary> = client.io.importEntries('project', 'en', { key: 'value' });
  void summary;
  const runs: Promise<ImportRun[]> = client.io.listImportRuns('project');
  void runs.then(rows => rows[0]?.actor?.displayName);
  void summary.then(row => row.importId?.toUpperCase());
  // @ts-expect-error audit history is project-wide, not a branch option
  client.io.listImportRuns('project', { branch: 'preview' });
  const filters: KeysListOptions = {branch:'preview', locale:'he', tag:'release', status:'REVIEWED', valueSearch:'שלום', valueMatch:'exact'};
  void client.keys.list('project', filters);
  // @ts-expect-error the saved-value search mode is contains or exact
  client.keys.list('project', { valueMatch: 'fuzzy' });
  const preview: Promise<ImportSummary> = client.io.importText('project', 'en', 'xliff', '<xliff></xliff>', { branch: 'preview', dryRun: true });
  void preview;
  void client.io.importEntries('project', 'en', {}).then(row => row.branch.toUpperCase());
  void client.io.importText('project', 'en', 'csv', 'key,value', {dryRun:true}).then(row => row.branch.toUpperCase());
  void client.io.importBundle('project', 'json', new Uint8Array()).then(row => {
    void row.branch;
    // @ts-expect-error ZIP receipts name the branch once, not per locale.
    void row.imported[0].branch;
  });
  // @ts-expect-error JSON imports go through importEntries
  client.io.importText('project', 'en', 'json', '{}');
  // @ts-expect-error use a boolean for preview
  client.io.importText('project', 'en', 'csv', 'key,value', { dryRun: 'true' });
  const suggestions: Promise<TranslationMemorySuggestions> = client.tm.suggest('project', 'he', 'Welcome');
  const tmx: Promise<string> = client.tm.exportTmx('project', 'he');
  void suggestions;
  void tmx;
  // @ts-expect-error memory suggestions require source text
  client.tm.suggest('project', 'he', 42);
  const bundle: Promise<Uint8Array> = client.io.exportBundle('project', 'csv', {branch:'preview', mode:'safe'});
  void bundle;
  const importedBundle: Promise<BundleImportSummary> = client.io.importBundle('project', 'csv', new Uint8Array(), {branch:'preview'});
  void importedBundle;
  // @ts-expect-error ZIP imports cannot be previewed
  client.io.importBundle('project', 'csv', new Uint8Array(), {dryRun:true});

  // @ts-expect-error the SDK accepts only supported bundle formats
  client.io.exportBundle('project', 'zip');
  const text: Promise<string> = client.io.exportText('project', 'en', 'po');
  void text;
  const rawCsv: Promise<string> = client.io.exportText('project', 'he', 'csv', {branch:'preview', mode:'raw'});
  void rawCsv;
  const asciiProperties: Promise<string> = client.io.exportText('project', 'he', 'properties', {encoding:'ascii'});
  const asciiPropertiesBundle: Promise<Uint8Array> = client.io.exportBundle('project', 'properties', {encoding:'ascii'});
  void asciiProperties; void asciiPropertiesBundle;
  const xliffHandoff: Promise<string> = client.io.exportText('project', 'he', 'xliff', {branch:'preview', includeUntranslated:true});
  void xliffHandoff;
  const xliff20: Promise<string> = client.io.exportText('project', 'he', 'xliff', {xliffVersion:'2.0', includeUntranslated:true});
  void xliff20;
  // @ts-expect-error omit xliffVersion for the default 1.2 export
  client.io.exportText('project', 'he', 'xliff', {xliffVersion:'1.2'});
  // @ts-expect-error ZIP downloads have no XLIFF version option
  client.io.exportBundle('project', 'xliff', {xliffVersion:'2.0'});
  // @ts-expect-error the handoff option must be boolean
  client.io.exportText('project', 'he', 'xliff', {includeUntranslated:'true'});
  // @ts-expect-error ZIP downloads have no untranslated option
  client.io.exportBundle('project', 'xliff', {includeUntranslated:true});
  // @ts-expect-error Java properties encoding can only be utf8 or ascii
  client.io.exportText('project', 'he', 'properties', {encoding:'latin1'});
  // @ts-expect-error CSV export mode is safe or raw
  client.io.exportText('project', 'he', 'csv', { mode:'plain' });
}

function errorShape(error: OpenLocaleError): void {
  const status: number = error.status;
  const path: string = error.path;
  void status; void path;
  // @ts-expect-error status is numeric, not the HTTP reason phrase.
  const phrase: string = error.status;
  void phrase;
}

function messageFormatting(): void {
  const formatter = createMessageFormatter({ greeting: 'Hello {name}' });
  const rendered: string = formatter.format('greeting', { name: 'Ronen', count: 2 });
  const names: string[] = formatter.parameterNames('greeting');
  const direct: string = formatMessage({ greeting: 'Hello {name}' }, 'greeting', { name: 'Ronen' });
  void rendered; void names; void direct;
  // @ts-expect-error parameter values stay string/number/boolean, never objects.
  formatter.format('greeting', { name: {} });
  // @ts-expect-error a message map cannot contain non-string values.
  createMessageFormatter({ greeting: 1 });
  // @ts-expect-error the formatter requires its message map.
  formatMessage();
}

void otaNarrowing; void queryOptions; void requestSurface; void errorShape; void messageFormatting;

function narrowXliffKeyName(error: unknown): string | null {
  if (!(error instanceof Xliff20ExportKeyNameError)) return null;
  const knownCode: 'XLIFF_20_EXPORT_KEY_NAME' = error.code;
  const base: OpenLocaleError = error;
  return base.path + knownCode;
}
void narrowXliffKeyName;
