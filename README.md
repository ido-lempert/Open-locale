# Open-locale

Open-source localization management platform: a self-hosted alternative to Lokalise.
Nx monorepo with an Angular web app, a NestJS API and PostgreSQL.

> Status: early development. See [docs/PLAN.md](docs/PLAN.md) for the capability map
> and the prioritized phase plan. Not yet licensed - see "License" below.

Existing task details support explicit due-date changes and clearing. The editor
labels UTC calendar dates, preserves untouched stored timestamps, and never retries
an uncertain write. Task rows also show explicitly labeled UTC dates in every
browser timezone, with the full stored timestamp in the time element. See [review0670](docs/reviews/0670-task-due-date-edit.md).

New-task due dates also validate real calendar days before sending. Invalid
dates keep the local form without starting a request or an unknown-outcome pause.
See [review0672](docs/reviews/0672-task-create-date.md).

The task-details and new-task validation browser harnesses fail closed if database
startup aborts before cleanup finishes. Run `npm run test:tasks-details-harness`
to verify both real occupied-port failure paths. See [review0673](docs/reviews/0673-task-details-harness.md).

Activity supports literal local search across loaded actor/action/key/locale
metadata without extra requests. Server filters, pagination and full loaded
metadata download remain separate. See [review0675](docs/reviews/0675-activity-local-search.md).

Activity actor filters retain selected IDs outside the loaded member options,
with an explicit fallback and option refresh, rather than appearing unfiltered.
See [review0676](docs/reviews/0676-activity-retained-actor.md).

Reports keep the selected branch visible when loaded branch options omit it,
with a scope notice and independent option refresh. See
[review0677](docs/reviews/0677-reports-retained-branch.md).

QA keeps selected branch and locale visible outside loaded options, with exact
scope notices and independent option refreshes that do not rerun checks. See
[review0678](docs/reviews/0678-qa-retained-scope.md).

Tasks offer optional local earliest-deadline ordering, using full stored timestamps
with undated rows last and stable ties. Loaded server order remains the default;
dependencies and downloads are unchanged. See [review0679](docs/reviews/0679-task-due-order.md).

All task browser entry points now retain nonzero failure status on incomplete
database startup cleanup. The occupied-port harness discovers task browser scripts
from the package scripts and checks18 entry points. Use `TASK_HARNESS_FILTER`
(regex) for bounded groups; an empty match fails. See [review0680](docs/reviews/0680-task-browser-harness.md).

Snapshot browser startup checks now retain failure status on incomplete database
cleanup. `npm run test:snapshots-harness` checks all10 snapshot browser entries;
`SNAPSHOT_HARNESS_FILTER` accepts a regex for bounded groups and rejects empty
matches. See [review0681](docs/reviews/0681-snapshot-browser-harness.md).

Snapshots offer optional local oldest/newest capture ordering, with full timestamp
precision, stable ties and unavailable times last. Default loaded order and complete
inventory downloads are unchanged. See [review0682](docs/reviews/0682-snapshot-capture-order.md).

Glossary browser startup checks now retain failure status on incomplete database
cleanup. `npm run test:glossary-harness` checks all16 glossary browser entries;
`GLOSSARY_HARNESS_FILTER` accepts a regex for bounded groups and rejects empty
matches. See [review0683](docs/reviews/0683-glossary-browser-harness.md).

Activity rows keep rendering if a recorded timestamp is empty or malformed,
showing a fixed unavailable label without exposing raw metadata. Valid times retain
the existing locale display. See [review0684](docs/reviews/0684-activity-time-fallback.md).

Task rows show a fixed unavailable label for malformed loaded due dates without
interrupting the list or emitting an invalid datetime attribute. Valid dates keep
UTC labels and full timestamps; absent dates stay absent. See [review0685](docs/reviews/0685-task-date-fallback.md).

Diagnostic preview history keeps rendering when a recorded timestamp is malformed
or empty, using a fixed unavailable label while valid times retain locale display.
No record is changed or applied. See [review0686](docs/reviews/0686-sync-history-time-fallback.md).

Linked identity rows retain their metadata and unlink protections when a recorded
link time is malformed or empty, showing a fixed unavailable label. Valid locale
display is unchanged. See [review0687](docs/reviews/0687-identity-time-fallback.md).

Activity, diagnostic-history and identity browser startup checks retain failure
status across incomplete database cleanup. `npm run test:read-account-harness`
covers14 entries; `READ_ACCOUNT_HARNESS_FILTER` narrows by regex and rejects empty
matches. See [review0688](docs/reviews/0688-read-account-browser-harness.md).

Reports and QA browser startup checks now retain failure status across incomplete
database cleanup. `npm run test:report-qa-harness` covers all nine entries;
`REPORT_QA_HARNESS_FILTER` narrows by regex and rejects empty matches.
See [review0689](docs/reviews/0689-report-qa-browser-harness.md).

### Loaded activity time ordering
Activity can show loaded order, newest recorded first or oldest recorded first.
Local metadata search combines with this view; full instants, stable ties and
unavailable-last ordering leave server filters, pagination and JSON source order
unchanged. See [review0690](docs/reviews/0690-activity-time-order.md).

### Bounded identity unlink feedback
Unconfirmed identity unlink results show fixed cautious recovery text instead of
raw API/network errors. Password clearing and verified successful sign-out remain
unchanged. See [review0691](docs/reviews/0691-identity-unlink-error.md).

### Bounded identity-link handoff feedback
OIDC/SAML start faults use fixed recovery text instead of raw exception messages.
Typed passwords and failed same-tab handoff state clear. No automatic replay or
provider acceptance claim. See [review0692](docs/reviews/0692-identity-link-error.md).

### Bounded single sign-on callback faults
OIDC/SAML redemption faults use fixed cautious restart/link guidance. Known local
validation messages stay specific; arbitrary API/transport text is not rendered.
See [review0693](docs/reviews/0693-callback-error.md).

### Bounded provider sign-in start feedback
OIDC/SAML login-start faults show fixed provider-specific reload guidance, not
arbitrary API/network messages. Local password/signup diagnostics and same-tab
state behavior unchanged. See [review0694](docs/reviews/0694-login-start-error.md).

### Fail-closed older authentication browser checks
Five login/callback/OIDC/SAML browser suites preserve failed startup status across
incomplete cleanup. Run `npm run test:auth-browser-harness` for real occupied-port
checks. See [review0695](docs/reviews/0695-auth-browser-harness.md).

### Fail-closed project browser verification
Nine project list/create/draft browser checks preserve failed startup status
across incomplete cleanup. `npm run test:project-browser-harness` runs actual
occupied-port probes. See [review0696](docs/reviews/0696-project-browser-harness.md).

### Loaded diagnostic recorded-time order
Diagnostic preview history offers loaded/newest/oldest order combined with search
and recorded attention. Source/download order and read-only scope unchanged.
See [review0697](docs/reviews/0697-sync-history-order.md).

### Fail-closed full identity-link browser checks
OIDC/SAML link browser suites retain startup failure across incomplete cleanup.
`npm run test:link-browser-harness` checks actual occupied ports.
See [review0698](docs/reviews/0698-link-browser-harness.md).

### Retained OTA publication-time fallback
Malformed/empty publication timestamps show an unavailable label without breaking
retained translations. Invalid datetime attributes are omitted; original JSON
metadata stays unchanged. See [review0699](docs/reviews/0699-ota-time-fallback.md).

### Fail-closed retained OTA browser verification
Three older retained-OTA browser scripts preserve failed startup exits.
`npm run test:ota-browser-harness` checks four real occupied-port paths, including
the existing timestamp guard. See [review0700](docs/reviews/0700-ota-browser-harness.md).

### Webhook journal recorded-time fallback
Invalid/empty recorded timestamps show an unavailable label without breaking
success/failure rows. Invalid datetime attributes omitted, raw download unchanged.
See [review0701](docs/reviews/0701-webhook-time-fallback.md).

## Stack

- **Web** - Angular (standalone, zoneless), `apps/web`
- **API** - NestJS + Prisma, `apps/api`
- **DB** - PostgreSQL 16
- **Monorepo** - Nx 24, npm workspaces

## Run with Docker

Prerequisites: Docker and Docker Compose.

```bash
cp .env.example .env   # adjust secrets
docker compose up --build
```

- Web: http://localhost:4200
- API: http://localhost:3000/api

Compose now refuses to start without the required secrets in `.env`. See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

The Docker configuration is prepared but not yet executed end to end; database-backed
checks in CI run against a real PostgreSQL started by the test harness.

## Develop locally (no Docker)

Prerequisites: Node.js 22 (see .nvmrc / package.json engines). PostgreSQL is started
for you; no separate database install is needed.

```bash
npm install
npm run dev:api    # boots a temporary PostgreSQL + migrations, serves API on :3000
npx nx serve web   # starts web on :4200, proxies /api to :3000
```

`npm run dev:api` uses [embedded-postgres](https://www.npmjs.com/package/embedded-postgres);
the database is temporary and deleted when the process stops. To run against your own
PostgreSQL instead, set DATABASE_URL (and JWT_SECRET) and use `npx nx serve api`.

The API binds to 127.0.0.1 by default outside production; the embedded PostgreSQL is
loopback-only too. To expose the API beyond localhost, set HOST explicitly together
with a real JWT_SECRET - the process refuses to bind a non-loopback address while
running on the built-in development secret.

## SDK

`libs/sdk` (`@open-locale/sdk`) is a zero-dependency ESM client for the REST
API v1 covering the core translation workflow - projects, keys, translations,
import/export with branch scoping, and OTA bundle pulls (latest or pinned
version, ETag revalidation, sha256 integrity verified before any bundle is
handed to the caller; on a 304 the digest header is returned for the caller
to compare against its own cached copy - the SDK never sees cached bytes).
The digest proves the body matches the header the server sent; it is not an
authenticity signature and does not protect against an attacker who can
replace both - that is what TLS and the read-scope token are for. It is not full API parity; other endpoints
are reachable through its low-level `request` escape hatch. Private to the
repo (not published). See docs/reviews/0062-sdk.md.

```js
import { createClient } from './libs/sdk/src/index.mjs';
const ol = createClient({ url: 'http://localhost:3000', token: process.env.OPENLOCALE_TOKEN });
const en = await ol.translations.get(projectId, 'en');
```

For Java `.properties`, pass `{ encoding: 'ascii' }` to `io.exportText` or
`io.exportBundle` to request Java Unicode escapes. The SDK requires the server's
ASCII response header before accepting either download. UTF-8 remains the default.

The SDK also ships a deliberate local renderer for flat maps such as `en`
above: `createMessageFormatter` resolves ICU/simple `{name}` placeholders and
printf `%s`/`%d`/`%i`/`%f` tokens (with optional `%1$s` position), treats `%%`
as a literal percent, and requires every parameter explicitly. `%d`, `%i` and
`%f` accept finite numbers or nonblank numeric strings, not booleans or blank
input. Named and numbered tokens reserve their arguments; bare printf tokens
consume the remaining arguments in `Object.keys(params)` order. The renderer
rejects full ICU select/plural syntax. Substituted values are returned as
literal text, not parsed as new placeholders. Use a text sink when rendering
the result on a web page.
See [review1009](docs/reviews/1009-sdk-literal-message-values.md).

Use `formatPluralMessage(row.pluralForms, row.localeCode, count, params)`
when you have the stored forms for a plural key. It selects a cardinal form
using the locale's plural rules, falls back to `other` for a missing form,
and keeps an explicitly empty form. If a chosen form uses `{count}`, pass
`{ count }` explicitly; selecting a form does not fill its placeholders.

To write plurals, create a key with `isPlural: true` and save locale-specific
forms against the returned key ID. Set `branch` when creating the key; the
subsequent save targets that key ID. The server validates which categories
are available and requires `other` when forms are supplied. Leaving out
`pluralForms` preserves stored forms. Flat JSON and OTA reads still carry
only the base value, not the forms.

```js
const itemKey = await ol.keys.create(projectId, 'cart.items', { branch: 'main', isPlural: true });
await ol.translations.put(projectId, itemKey.id, 'en', 'Items', {
  pluralForms: { one: 'Item', other: 'Items' },
});
```

For create-only writes, pass `expectedVersion: 0`. To update an existing
translation without overwriting a newer edit or a replacement row, pass the
`expectedVersion` and `expectedRowId` from the same previously loaded
translation (its `version` and `rowId`). A conflict returns HTTP 409; re-read
and review before trying again. Version alone does not detect a replaced row
at the same version. Omitting both keeps the existing unconditional behavior. TypeScript
callers get the stored `TranslationRow` shape from `keys.list` and
`translations.put`, including the version, row ID and nullable plural forms.
The declarations do not decode or validate the server response at runtime.

To change only the review status, use
`ol.translations.setStatus(projectId, keyId, locale, 'REVIEWED', guard)`.
The guard must carry both the version and row ID from the translation you
reviewed. The server validates the status. A conflict leaves the current row
unchanged; re-read it before reviewing again.

`ol.translations.history(projectId, keyId, locale)` reads up to 50 recent
history entries for that key and locale. It can include older text and the
editor's name and email; handle it as project data. It is not a full audit
export and does not return the current version and row ID for a guarded save.

## CLI

The `open-locale` CLI uploads and downloads translation files from the terminal.
It is zero-dependency (Node 20+) and talks to the REST API with a personal API
token (create one in project settings). The CLI is not published to npm; from a
repo checkout, `npm install` links the workspace bin locally, so
`npx open-locale <command>` works from the repo root.

Config comes from `./open-locale.json` or environment variables
(`OPENLOCALE_URL`, `OPENLOCALE_TOKEN`, `OPENLOCALE_PROJECT` override the file):

```json
{ "url": "http://localhost:3000", "token": "<api token>", "project": "<project id>" }
```

```bash
open-locale push <file> --locale he             # import one locale (format from the file extension)
open-locale push <file> --locale he --dry-run   # preview counts, writes nothing
open-locale push <file.zip> [--format f] [--fail-on-skipped] # import a bundle (one entry per locale)
open-locale pull --locale he [--format f] [-o file]   # export one locale
open-locale pull --all [--format f] -o bundle.zip     # export every locale as one zip
open-locale keys [--search term]                # list keys
open-locale locales                             # list project locale codes and base locale as JSON
open-locale ota-list                            # list retained release metadata as JSON
open-locale ota-pull --locale he --version 1 --publication-id <id> -o ota.json --no-clobber
open-locale tm-suggest --locale he --source 'Welcome back'  # read saved suggestions as JSON
open-locale tmx --locale he -o memory.tmx --no-clobber  # export project-wide translation memory
open-locale imports [--limit N]                 # audit recent import runs (newest first)
open-locale docs                                # print the OpenAPI docs URL
```

Formats: json, csv, android, ios, stringsdict, po, pot, xliff, properties, arb, yaml, resx.
The editor rejects duplicate names in a single JSON file before preview or
import, including equivalent escaped names. Names may repeat across separate objects.
ARB imports reject duplicate top-level names, including JSON-escaped names
that decode to the same text. An optional `@@locale` must match the chosen
import locale (or the locale selected by a ZIP entry filename). Case and
underscore versus dash do not affect that comparison. If a single-file ARB
request is rejected for an invalid or mismatched locale, the editor points to
`@@locale` and lets you preview a correction without reloading. A confirmed
ARB catalog rejection instead points to unique names and string translations.
ARB file and ZIP exports reject translation names starting with `@` rather
than exporting them as metadata. Rename those keys or use JSON to keep them as-is.
Java `.properties`, ARB, and YAML imports accept one leading UTF-8 BOM. A literal U+FEFF in
a key or value can be written as `\uFEFF`.
YAML accepts spaces or tabs before a quoted key's colon, between a key's colon
and its value, and before a trailing comment. Use spaces for indentation. Comments and trailing padding
on plain values are not stored. Quoted values preserve interior whitespace and
literal `#`. [Review1330](docs/reviews/1330-yaml-tab-separators.md).
XLIFF 2.0 documents import through a strict subset: `file` with an id, one
`unit` per key, exactly one `segment` per unit and plain source and target text.
Export stays XLIFF 1.2 unless `version=2.0` is passed, which writes the same
file/unit/segment shape the 2.0 reader accepts. XLIFF imports keep empty inline placeholders `<x id="1"/>`, `<ph id="1"/>` and
isolated `<it id="1"/>` tags plus balanced `<g id="1">...</g>` wrappers (with an
optional `ctype`, and `pos` on an isolated tag) as
translation text and export them as markup again; a group tag that is not
balanced inside its own value, and any other inline construct, still rejects
the unit. A colon followed by nonbreaking, narrow nonbreaking, or other typographic
spaces remains text inside a plain YAML value, unlike a colon followed by a
normal space or tab. A plain YAML key can contain a colon without a following space, for example
`dialog:open: Open dialog`. The final colon and space separate the value. Quote
keys that contain `: ` or ` #`. A colon in a trailing comment does not start a
translation entry. [Review1331](docs/reviews/1331-yaml-plain-key-colons.md).
A nonbreaking space or em space in a plain YAML key stays part of its name,
including at the start or end. Only ordinary spaces indent mappings.
[Review1333](docs/reviews/1333-yaml-unicode-key-whitespace.md).
Double-quoted YAML also accepts the standard named escapes and `\x`, `\u`,
and `\U` Unicode escapes. YAML exports escape controls and line separators
that other YAML readers might reject or normalize.
Empty YAML catalogs export with an explicit empty map (for example, `en: {}`).
Importing an empty catalog adds no translations and does not remove saved values.
YAML file and ZIP exports quote locale roots such as `"no"` so YAML 1.1
readers keep the Norwegian locale as text rather than reading it as `false`.
[Review1332](docs/reviews/1332-yaml-locale-root-quoting.md).
When one YAML key is a dotted prefix of another, the export keeps the full
catalog as a flat map. The exporter checks sorted neighbors instead of
comparing every pair of keys. [Review1329](docs/reviews/1329-yaml-export-prefix-scan.md).
PO and POT entries do not need blank lines between them. Quoted fragments can
span several lines or share one line. Each fragment needs a closing quote. PO
imports and exports preserve the named gettext escapes `\a`, `\b`, `\f`,
and `\v` for bell, backspace, form feed, and vertical tab. A missing singular
`msgstr` is not treated as an explicitly empty translation. Duplicate live
message IDs reject instead of replacing one entry with another. The PO and
POT export headers declare UTF-8, even for catalogs with no plural entries.
POT import and preview reject non-empty translation values outside the metadata
header. Use PO for a translated catalog; blank POT entries preserve existing translations.
Save imported catalogs as UTF-8 and update any other charset in the header.
For a confirmed PO or POT charset rejection, the editor explains the fix and
lets you preview a corrected file without reloading.
[Review1315](docs/reviews/1315-gettext-charset-guidance.md).
For confirmed catalog structure rejections, the editor gives separate PO and
POT guidance. [Review1316](docs/reviews/1316-gettext-catalog-guidance.md).
For confirmed PO plural mapping rejections, check the `Plural-Forms` header and
match each entry's `msgstr` slot count to `nplurals`.
[Review1317](docs/reviews/1317-po-plural-guidance.md).
ASCII declarations are accepted for ASCII-only files, and the standard
`CHARSET` placeholder is treated as unspecified. Each format
is a subset: constructs outside the subset are rejected with an error rather
than approximated. RESX accepts CDATA in direct string `<value>` and
`<comment>` fields. A comment is metadata, not a translation, and is not
stored. XLIFF 1.2 accepts CDATA in direct `<source>` and `<target>` text. Android XML accepts
it in direct `<string>` values and plural `<item>` values. Exports write
equivalent escaped XML rather than recreating CDATA. A literal `]]>` in XML
text must be written as `]]&gt;`; a bare closing token outside CDATA rejects
the import. XLIFF 1.2 imports skip units
marked `translate="no"` without changing saved values; previews and receipts count
those separately from units with no target. A single XLIFF 1.2 import can
contain multiple direct `<file>` sections when they target the same locale and
unit IDs are unique across the document. Import still targets one locale at a time.
Plain XLIFF groups inside `<body>` can set a default `translate` value for
child groups and units. Groups can carry `datatype`, `restype`, `resname`,
and `xml:space="default"` or `"preserve"`. These are metadata: imports use
unit IDs for keys and keep the text's spacing. Group metadata is not kept on
export. Plain-text notes inside a translation unit or
before a group's child units or groups are accepted, including notes written
as CDATA. Import uses only the translation text. Notes are not stored or
included in later exports. The editor and CLI accept
UTF-8 and BOM-marked UTF-16 XLIFF files in either byte order. Store-only XLIFF
ZIP imports accept the same encodings for `.xlf` locale entries. RESX `.resx` files accept the same
encodings in the editor, CLI and store-only locale ZIPs. Android XML `.xml`
imports accept the same encodings for supported strings and plurals. Exports
for these formats still use UTF-8.
`push`, `pull` and `keys` accept `--branch <name>` to scope
the read or write to a branch instead of main; import runs are not
branch-scoped. `tmx` uses a target locale and is also project-wide. Omit `-o`
to write the TMX bytes to stdout. `--no-clobber` requires `-o` and protects an
existing file. The command is read-only and never publishes or imports memory.
`tm-suggest` uses the original source text, including surrounding spaces. It
returns up to five project-wide saved pairs, exact first, with source
similarity scores rather than translation quality scores. `ota-list` also works
with a read token and lists retained releases across branches: IDs, versions,
locales, timestamps and translation counts, without downloading bundles.
`locales` uses a read token to return `baseLocale` and a sorted `locales`
array of code strings. It lists configured project locales, not the branches
or the locales this token can edit. Use an exact code for `pull` or `push`. A
single-locale export returns 404 if the locale is not configured, rather
than exporting an empty file. Configured locales with no translations still
export successfully.
`ota-pull` downloads the latest release unless you specify `--version`. Use
`--branch` for a non-main branch, and pass `--publication-id` from `ota-list`
to pin the exact release even when a branch has reused a version number. The
CLI checks the response scope, shape and SHA-256 before writing the original
JSON bytes to stdout or `-o`. The digest is an integrity check, not a signature.
The default response is flat. Add `--include-plural-forms` to request the
release's captured plural categories. `pluralForms: {}` means this locale has
no captured entries; `pluralForms: null` means an older release did not capture
plural data. The CLI leaves that distinction intact.

CSV defaults to spreadsheet-safe. Use `pull --locale he --format csv --raw-csv`
for lossless interchange, or `pull --all --format csv --raw-csv -o locales.zip`
for all locales. Do not open raw CSV in a spreadsheet: cells can be interpreted
as formulas. The CLI requires the server to confirm the raw representation.
In the editor, select CSV and choose Raw under CSV export mode for a file or ZIP.
Raw downloads are labeled in the filename, and the editor returns to
spreadsheet-safe when you switch formats.

Before saving a bundle, `pull --all` checks the store-only ZIP structure and
recalculates every entry CRC-32 to catch corrupt bytes. A CRC-32 is not a
signature. The download does not validate translation content; bundle import
checks that separately.

Bundle zips are store-only, as written by `pull --all`; compressed zips are
rejected before any write. The CLI rejects files over the API’s 40 MiB request
limit before upload. The server still validates archive contents and applies
its separate 32 MiB archive budget. A bundle import runs per locale independently:
entries with no matching locale are skipped, failed locales are reported, and
nothing is rolled back across locales. The CLI reports per-locale results only
when the API receipt confirms the requested ZIP format and branch (`main` by
default). If it cannot confirm the receipt, the CLI exits 1 and does not retry.
Check recent import history before uploading again. Exit codes: 0 on success (skipped bundle
entries keep exit 0 and are listed on stderr), 1 on any failed key or locale.
For CI, add `--fail-on-skipped` to also exit 1 if any bundle entry is skipped,
for example because the entry uses the wrong extension or its locale is missing
from the target. This changes the exit code only; successful imports still apply.
`--dry-run` prints the same counters as a point-in-time preview without
writing; it is not available for bundle zips. A single-file preview or import
with any failed key exits 1, including a `PARTIAL` result. In an actual import,
valid keys still apply. Preview never writes. Single-file JSON uploads and JSON bundle entries accept one initial UTF-8
byte-order mark without changing translation text. The JSON
root must be an object; the CLI rejects arrays and scalar values before upload.
The CLI rejects unrecognized options instead of silently ignoring them.
For a single `.properties` file, use
`open-locale pull --locale he --format properties --ascii` to escape Unicode
for Java readers that load bytes as ISO-8859-1. To apply the same encoding to
every locale in a ZIP, use `pull --all --format properties --ascii -o locales.zip`.
Both use UTF-8 by default without `--ascii`. In the editor, choose Java
properties and set Properties export encoding before downloading a file or ZIP.
Set `OPENLOCALE_URL` or the config file `url` to the final server URL; the CLI
does not follow API redirects.
Use `open-locale pull --locale he --flat` for a single-locale JSON object
with literal dotted keys, such as `{"home.title":"Title"}`. It works with
`--branch` and `-o`. Without `--flat`, single-locale JSON keeps the API's normal
nested export behavior. The CLI checks that JSON exports have string values
and are no deeper than the server limit before writing the original bytes.
JSON bundles already contain flat JSON, so leave
`--flat` off when using `--all`. The flag is not available for other formats.

Single-file `push` reports counts only if the API receipt confirms the mode,
locale and branch (`main` if omitted). Use an API version that includes `branch`
on single-file receipts. If a preview cannot be confirmed, check current saved
translations. If a write cannot be confirmed, use `open-locale imports` to check
recent runs before trying again. The CLI exits nonzero and does not retry in
either case.
For single-locale JSON pulls, the CLI rejects invalid UTF-8, malformed JSON or
non-object responses before writing a file or stdout. With `--flat`, it also
requires string values. Valid response bytes are forwarded unchanged.

Use `pull -o <file> --no-clobber` to keep existing local files. This works for
single-locale files and ZIP bundles. Without the flag, exports can overwrite
the destination as before.
Single-file uploads must be valid UTF-8. iOS `.strings` and XML `.stringsdict`,
XLIFF `.xlf`/`.xliff`, RESX `.resx`, and Android XML `.xml` can also use
BOM-marked UTF-16 in either byte order. The CLI rejects malformed bytes before preview or import rather than
replacing characters.
For single-file JSON, duplicate names in the same object are rejected locally
before preview or upload, even when the two names use different escape spellings.

## Tests

Every database-backed suite starts its own real PostgreSQL automatically; no Docker
required. Each suite exits non-zero if any check fails.

```bash
bash scripts/sweep.sh                       # selected integration and browser suites,
                                            # docs checks, unit tests and production builds
npx nx test api && npx nx test web          # unit tests only
node scripts/e2e-visual.mjs                 # full UI pass in headless Chrome
npm run test:cli                            # live API/PostgreSQL CLI integration
npm run test:cli-contract                   # CLI subprocess tests with local HTTP fixtures
npx nx build api && node scripts/production-startup-test.mjs  # production secret guards
```

The sweep fails on a non-zero exit. Its integration and browser loop also
requires each leg to print at least one `PASS` line and no `FAIL` lines.
The CLI subprocess suite runs separately with Node test output.

## Development process

Every development goes through five clean review passes before commit:
developer, product manager, designer, security researcher, QA/integration.
Findings are fixed and the passes re-run; only then is a commit made.
See docs/PLAN.md.

## License

Not yet chosen. MIT is the current recommendation; a LICENSE file lands with that decision.


### SAML server configuration (local SP groundwork)

Set `SAML_ENTRY_POINT`, `SAML_IDP_CERT`, and `SAML_IDP_ENTITY_ID` together.
The IdP entity ID is required: a pinned certificate does not replace issuer
validation. The API refuses SAML operations when the issuer is missing.
`SAML_SP_ENTITY_ID` defaults to `open-locale`; `SAML_ACS_URL` defaults to
`http://127.0.0.1:3000/api/auth/saml/acs`.

Request signing is optional, but `SAML_SP_PRIVATE_KEY` and
`SAML_SP_SIGNING_CERT` must be configured together. Before generating a
request or metadata the SP requires a parseable RSA key and matching public
certificate. Use secret environment configuration for the private key, not
source control. The read-only settings status is not a cryptographic
configuration health check. Local mock tests are not external-IdP acceptance.
Set `SAML_BROWSER_RETURN_URL` to the web app's fixed
`/auth/saml/callback` URL to enable the browser sign-in button. HTTPS is
required except on loopback. The IdP still posts to the configured ACS.
Browser flows redirect with a short-lived one-use ticket in the fragment,
not a session JWT. Redemption also requires the same-tab verifier. Existing
API-only ACS calls still return JSON. Browser flow state, tickets and replay
cache are process-local; restart loses pending sign-ins and multi-instance
routing is not supported by these stores.

### Repository target reads (not sync)

Target configuration does not connect a repository. A deployment operator can
provide a separately authorized read credential in `GITHUB_READ_TOKEN`, scoped
by exact `GITHUB_READ_OWNER` and `GITHUB_READ_REPO`. No fallback credential is
used. Keep the token in deployment secrets, never repository files or browser
forms. Use read-only Contents access to that one repository. Installing an app,
creating a token or expanding access is a separate operator decision.

Session admins can POST `expectedRevision` to a target's `/read` endpoint. The
server reads bounded flat-string JSON from the fixed GitHub API, verifies its
blob SHA, and rechecks admin access and target revision before returning bytes
with `Cache-Control: no-store`. This does not accept a baseline, import or push,
store file bytes, or run sync. Missing matching access returns503; upstream or
unsupported JSON returns502. The target configuration UI can display a read-only file snapshot, never an
accepted baseline or sync result. The internal loopback fixture
override is ignored in production.

### Explicit remote baseline acceptance

Session admins can read a target's `/baseline` or explicitly accept reviewed
remote bytes by POSTing `expectedRevision`, `expectedRemoteSha`,
`expectedContentDigest` and `expectedBaselineVersion` (0 for the first snapshot).
The server freshly reads the file, rejects changes since review, and stores one
current versioned snapshot with its actor. Replacing target coordinates deletes
the accepted baseline. Target/project/branch removal cascades its baseline.

Acceptance means only that an admin selected these verified remote bytes as a
comparison baseline. It does not claim local translations match them, run an
import, change a repository file, or grant permission to apply a future plan.
The target UI can load the current baseline and explicitly confirm acceptance of
a displayed verified snapshot. Stored bytes are admin-only and no-store.

### Accepted-baseline repository preview

Session admins can POST `expectedRevision` to a target's `/preview` endpoint.
This compares its accepted baseline, stored local branch/locale translations and
a freshly verified repository read. It does not accept caller file values.
Its fingerprint binds target coordinates/revision, baseline version/content and
local row generations. Missing or changed baseline/target fails closed. Preview
does not advance the baseline, import, push, save a sync record or authorize an
apply. Conflicts and deletions remain manual. The target screen compares these
three sources, shows missing versus empty values and manual-review rows, and pages
comparisons in groups of 50. This screen has no apply, import or push action.
Refreshing the comparison rereads the remote file.

### Repository comparison draft resolution

Session admins can POST `expectedRevision`, the reviewed `expectedFingerprint`
and explicit `choices` (`base`, `local`, `remote`) for every differing key to
`/api/projects/:projectId/sync/repository-targets/:targetId/resolve-preview`.
The server recomputes the accepted baseline, current stored local scope and fresh
verified remote bytes. Changed target/baseline/local row generation/remote bytes
return409; missing/extra/invalid choices return400. A selected missing value
omits that key from draft JSON only. Response includes exact JSON, SHA256 digest,
counts and comparison provenance, with `canApply=false`. No local import,
repository write, baseline advance or sync/diagnostic record. The target screen offers explicit selections for every differing key, draft
JSON/digest review and exact-byte download. Selections survive comparison pages;
changed selections discard the previous draft. A failed preparation requires a
fresh comparison. Neither preview nor draft preparation applies changes.

Repository draft responses also include `localChangePlan`: deterministic per-key
`set-value` or `remove-locale-value` changes from current local values to the
selected draft, with expected/next values and set/removal/unchanged counts. The
plan binds the reviewed fingerprint and exact draft digest. A removal is only a
locale value, never a project key or another locale. This is materialized review
data, not executable permission; no plan is persisted or applied. The draft UI
shows these local changes, current/draft values, explicit locale-only removal
scope, no-op state and independent 50-row pages.

Repository comparisons and draft local plans carry local preconditions from the
same repeatable-read snapshot: exact project/branch/locale, key identity/name,
key update generation/length limit and translation row identity/version/value
(or explicit missing translation). The complete local key set must match before
any future execution, including unchanged keys. Remote-only draft keys do not get
invented database identities. Key metadata changes invalidate reviewed fingerprints.
These are snapshot evidence only, not locks, reservations or apply permission.

An internal `lockLocalPreconditions` transaction helper validates that evidence
against locked existing key/translation rows under Serializable isolation. It
rejects changed scope, exact key set, key metadata, row identity/version/value,
newly created formerly absent translations and plural data. This helper has no
HTTP route or apply caller and does no writes. It does not reserve absent rows;
any eventual execution must authorize again, validate target/baseline and make
writes in the same Serializable transaction, handling serialization conflicts.

An isolated `writeExistingLocalValues` helper exercises same-transaction existing-
key locale sets/removals after locked precondition validation. It validates the
batch, resets review/MT for sets, increments version, and writes history/activity
atomically. Removal archives the exact row and full ordered history in a durable
project-owned deletion audit before deleting only that locale row. Audit survives
translation recreation and key deletion; project deletion removes it. History is
bounded1000 rows/512KiB; over-bound removal fails atomically, never truncates audit.
Unknown keys, duplicates, no-op and length violations are refused. This helper has
no production caller/public apply route, TM updates, webhook/automation delivery
or target/baseline authorization. Those remain integration work before execution.

Internal `lockRepositoryWriteScope` guards a Serializable transaction with locked
current project/admin membership, target revision/branch/locale and accepted
baseline version/SHA/digest. Revocation/baseline replacement waits until that
transaction ends; stale/new requests fail. This is a transaction guard only, not
an HTTP apply route, source of consent or complete execution service. The future
caller still needs session authorization, fresh reviewed remote/draft checks,
local preconditions, same-transaction writes and post-commit delivery handling.

Internal `repositoryLocalTransaction` composes reviewed draft byte/digest/fingerprint
binding, scope consistency, current locked admin/target/baseline guard and local
snapshot/write helper in one Serializable transaction. Operations are re-derived
from draft bytes, never supplied changes. Only existing keys supported, and a
successful write makes replayed local preconditions stale. It has no public caller
or fresh remote reader, TM update, webhook/automation delivery or sync-success
record. Transactional groundwork only, not complete sync/apply integration.

Existing normal save/import and isolated locale writer now share the same
transactional TM helper. Nonempty target saves remember the current nonempty base
source; base-locale/empty saves do not create or overwrite pairs. Locale removal
preserves historical TM, matching existing editing semantics. TM commits/rolls
back with locale value/history/activity. Webhook/automation delivery and the fresh
source/public execution composition are still outstanding integration work.

Internal reviewed repository transactions also persist one pending local-effect
intent per changed locale value in the same transaction, including operation,
exact set value (empty distinct from removal), actor/key/branch/target lineage and
reviewed digest/fingerprint. Rollback or failed intent storage rolls back local
writes too; no-op and stale replay enqueue nothing. These are private pending
facts, not delivery receipts or execution grants. There is no dispatcher, retry/
retention policy or public apply caller yet, and no webhook/automation is sent by
this code. Key/target deletion preserves lineage; project deletion removes payloads.

Internal intent queue bookkeeping now supports one-row SKIP LOCKED claims,
60-second token-fenced leases, at most three attempts and 30-seconds-per-attempt
retry backoff. Expired final attempts retire without returning work. Database time
controls eligibility and settlement; expired/wrong tokens cannot finish/requeue.
This is at-least-once groundwork, not exactly-once delivery: a crashed lease may
have performed an effect. No worker/dispatcher is enabled. A future handler must
check current routing/authority and use the intent ID for downstream deduplication.
Terminal bookkeeping is not a delivery receipt; terminal retention is still open.

New intent rows bind target revision and resulting translation row/version. An
internal Serializable eligibility guard locks and checks current actor admin,
project/target/key/branch/locale lineage, exact resulting value generation (or
continued absence for removal) and live lease token, rechecking expiry after lock
waits. Old intents without revision evidence fail closed. This is a point-in-time
internal guard, not a dispatcher or permanent grant; no network runs under locks.
A later change can still invalidate dispatch, and handler routing/deduplication,
terminal retention and public execution composition remain code work.

Internal terminal-intent cleanup retains seven days of completed/dead bookkeeping,
pruning at most100 old rows per call with SKIP LOCKED. Pending/leased intents are
never age-pruned, even when expired/exhausted. No payload is returned by cleanup.
This is an internal helper, not a scheduled cleanup or dispatcher; callers still
need to run it. Pending backlog limits, actual dispatch and public execution remain.

Reviewed local transactions reject new work before locale mutation when a project's
pending/leased backlog plus proposed changes exceeds10,000 intents or8MiB of key
names plus set-value UTF8 bytes. Expired/exhausted leased rows still count; terminal
rows do not. Serializable project locking prevents concurrent final-slot producers
from exceeding admission limits. No-op drafts remain usable. This is a pending
payload admission bound, not total database/storage accounting or enabled dispatch.

An internal single-step effect runner composes claim, Serializable current-context
validation, handler call after transaction/locks release, and token-fenced settlement.
No timer/startup worker or production webhook/automation handler is connected.
Ineligible contexts never reach a handler; handler failures use bounded retry,
and expired leases report stale rather than completed. Handlers must be bounded,
recheck current routing/authority, and deduplicate by intent ID. Crash/timeout after
an effect can cause retry; queue completed is bookkeeping, not delivery receipt.

An internal repository webhook adapter now revalidates current intent eligibility
immediately before the existing signed/DNS-pinned webhook pipeline. Receiver
payloads include effectId for downstream deduplication. Sets emit translation.updated;
removals emit translation.removed with null value (API subscription supported, no
new settings checkbox yet). Delivery returns aggregate matched/succeeded/failed;
failed receivers make the adapter throw for bounded queue retry. Other successful
receivers may receive repeats: this is at-least-once, not exactly-once. Existing
normal save/import delivery semantics stay fire-and-forget. No worker/startup timer,
automation handler or public repository apply is connected in this stage.

The explicit internal runRepositoryWebhookStep now joins one queue claim to current
eligibility, signed/pinned webhook delivery and fenced settlement. Real receiver
tests cover completed no-redelivery, exhausted failure/backoff and due retry with
stable effectId. No timer/startup worker/public route is connected. This helper is
webhook-channel-only; it does not execute automations or mark overall sync complete.
Before a production combined worker, per-channel completion needs separate state.

Repository delivery now rechecks current intent eligibility immediately before
each socket attempt, after DNS and after retry backoff. Target changes or expired
leases between receiver attempts suppress later sockets and journal only attempts
actually made. Guard transactions end before transport; this reduces stale retry
windows but cannot eliminate changes after the check. Normal non-repository callers
omit the optional attempt guard. No worker/public route is enabled.

The webhook pipeline now re-reads each captured subscription before every socket.
Disabled/deleted/unsubscribed hooks, destination edits and signing-secret changes
abort the captured delivery rather than sending to old or newly edited routing.
This also applies to normal callers. No lock is held during transport, so changes
immediately after the check remain a race; no stronger revocation guarantee is made.

Internal webhook steps persist webhookHandledAt independently of the queue state,
fenced by live lease token. A requeued intent with this checkpoint skips webhook
redelivery; failed receivers never checkpoint. This records handler completion,
including zero subscribers, not a receiver receipt or automation/sync completion.
A crash after a socket but before checkpoint still causes at-least-once retry.
No combined worker/public route is enabled; automation needs its own state.

Authenticated webhook updates increment a configuration revision. Captured delivery
checks that generation before each socket, so disable/restore and URL-edit/restore
ABA during backoff also abort the old retry even when final fields match. Direct
out-of-band database edits must maintain revision themselves; field comparisons
still catch non-restored changes. No exactly-once or post-check revocation guarantee.

Automation fire now returns matched/succeeded/failed/skipped bookkeeping while
normal callers remain fire-and-forget. Rule failures and caught per-locale MT errors
cannot count as success; notify receiver failure aggregate becomes failed run.
This does not add repository automation execution or exactly-once semantics. No
rules/zero subscribers are not delivery receipts. Activity write failure also fails
the rule summary even if a prior effect happened, so retries need deduplication.

An internal repository automation adapter revalidates intent before using the
existing translation.value trigger and awaited outcome summary. Existing main/base
bounds and creator permission checks apply. Empty set follows normal value-write
semantics; removal does not invent a value trigger. Failed rule summary throws,
but partial effects may already exist, so per-rule deduplication remains necessary
before production retries. No channel checkpoint/combined worker/public apply added.

Repository automation rechecks current intent before each rule, including after
a previous rule commits. Target change or lease expiry stops remaining rules;
already completed effects remain. This is not per-rule retry deduplication or
elimination of the race after a check. Normal automation callers need no guard.

Captured automation rules are re-read before execution; disabled/deleted/updated
rules abort remaining runs. Authenticated updates increment a revision, rejecting
edit/restore ABA even when visible configuration returns to its earlier value.
This point-in-time check does not fence edits after the check or deduplicate retries.

Automation notify carries current repository intent and captured rule guards to
each actual webhook socket attempt, after DNS and retry backoff. A target/lease/
rule change after a failed attempt suppresses another socket. Checks still have
a post-check race and do not supply per-rule retry deduplication.

Automation pretranslate rechecks current repository intent/captured rule before
each target locale. Revocation stops remaining locales, preserving prior committed
fills. This is not a check inside the MT write transaction or a rollback of earlier
locales, and does not provide per-rule retry deduplication.

Repository automation also supplies an optional MT pre-write guard after provider
computation and before opening its write transaction. Stale context discards computed
results without translation/history/MT activity writes. A post-check race remains.

An explicitly invoked internal automation-channel step persists an independent
lease-token/deadline-fenced handled timestamp. Checkpointed requeues skip automation
replay; failed runs cannot checkpoint. Crash before checkpoint can still duplicate
effects. This is not webhook/overall sync completion or an enabled combined worker.

An explicit internal combined step runs webhook then automation under one lease,
with independent channel checkpoints. If automation fails after webhook handling,
a due retry skips that webhook channel. No timer/public apply is enabled; this
bookkeeping does not make partial rules replay-safe or establish sync acceptance.

Successful repository automation rules have intent-scoped, live-lease-fenced
checkpoints. A partial retry skips previously checkpointed rule IDs even after
a rule edit or task closure. Crash between effect/activity and checkpoint can
still duplicate effects; this is not atomic exactly-once execution.

Rule checkpoint writers lock the intent before checking the live token/deadline,
so a blocked writer cannot record success after reclaim or expiry. Ledger rows
cascade with their intent. Effects before checkpoints still have a crash gap.

Both channel checkpoints share a lock-before-clock helper. Blocked writers recheck
current token/deadline after contention; existing timestamps cannot be overwritten.
This does not change the effect-before-checkpoint crash gap.

First repository automation dispatch freezes eligible rule IDs under the intent
lock. Later-created rules cannot join that intent on retry. Current enabled/revision
checks remain; failed selected rules may use current configuration on a later retry.

Repository rule selections are bounded to1000 unique UUIDs. Malformed/oversized
stored manifests fail closed; an empty frozen selection never widens to all rules.
Selection reads stop at1001 rows and reject overflow before persisting a manifest.

Repository effect processing can be opted in with
`REPOSITORY_EFFECT_WORKER_ENABLED=true` (default OFF). It handles one intent per
5-second tick without overlapping local ticks;leases coordinate processes. Shutdown
stops new ticks and awaits in-flight work on SIGTERM/SIGINT before disconnecting
the database. Container termination grace must allow the drain; forced kill may
interrupt work. It does not expose public apply or write
remote repositories. Crash gaps still permit duplicate effects.

Internal fresh-source local execution now recomputes repository preview/resolution,
checks the reviewed fingerprint and exact draft digest, and runs the existing
Serializable local write plus history/TM/intents. The internal service is also exposed by the reviewed local-only endpoint below. Only
existing-key locale set/removal is supported; remote-only new keys fail closed.
It does not advance the accepted baseline, write remote files, or accept a sync.
Remote bytes are fresh at read time, not locked against later repository changes.

`POST /api/projects/{projectId}/sync/repository-targets/{targetId}/apply-local`
now exposes that local-only write to signed-in project admins. Send the reviewed
`expectedRevision`, `expectedFingerprint`, `choices`, and `expectedDraftDigest` from
resolve-preview. The service rereads all sources and commits atomically or rejects.
The web screen offers a separate reviewed local-apply confirmation. This endpoint does not enable the default-off
effect worker, push repository files, advance the baseline or accept a sync.

The repository target screen can now apply a reviewed existing-key local draft.
Prepare the exact JSON first, then review a separate confirmation with project,
branch, locale, set/removal counts and digest. Cancel leaves local values unchanged.
Success or failure clears stale review and requires a fresh comparison. A lost
response may hide an already committed write, so the UI never offers blind retry.
Configured downstream effects may run later if the deployment worker is enabled.

Local apply reports expected denials without a generic server error: unsupported
operations or local limits return 400; changed locked scope, a full effect backlog
or a serialization conflict return 409 and require a fresh review. Unexpected
storage faults remain 500 and roll back the transaction. No automatic retry.

The local apply conflict path is tested against an actual PostgreSQL concurrent
update after the Serializable snapshot. Raw locking SQL can report Prisma P2010
with SQLSTATE 40001; that exact case returns 409 without retry, like P2034.

Local apply sets a transaction-local PostgreSQL lock timeout of two seconds per
lock wait. Actual project-row and translation-row contention return a safe 409
without retry or partial write. This bounds each lock wait, not the entire request
or all cumulative waits; other unexpected transaction failures remain 500.

Terminal repository-effect retention can be opted in separately with
`REPOSITORY_EFFECT_RETENTION_ENABLED=true` (default OFF). It deletes at most 100
completed/dead intents older than seven days per minute per process, including
their rule checkpoints. It never age-prunes pending/leased work. Retention alone
does not dispatch effects. It shares the worker's non-overlap and shutdown drain.

Retention uses a terminal-only partial PostgreSQL index on `(finishedAt,id)` and
one database wall-clock cutoff per sweep. The planner chooses its own path; this
does not impose a total runtime bound. The index migration is a normal transactional
CREATE INDEX, not concurrent: plan a maintenance window for a large existing table
because writes can wait while it builds. Prisma schema cannot encode this partial
predicate; preserve the SQL migration in deployment history.

Session project admins can read
`GET /api/projects/{projectId}/sync/repository-targets/{targetId}/effects-summary`.
This no-store endpoint returns pending/leased/completed/dead counts, expired lease
count, oldest pending timestamp and database as-of time. It includes all historical
revisions of that target, not only its current coordinates. Seven-day terminal
retention can remove older completed/dead counts. It returns no translation payload,
actor, lease token or raw error and never dispatches or retries work. Counts are
handler bookkeeping, not delivery receipts or accepted synchronization; it does
not infer worker enablement. The target screen offers a manual Load effect summary action. It does not poll,
retry or dispatch work. Refresh clears prior counts while loading and on failure;
project navigation drops late responses. The displayed snapshot is not live.

Repository effect eligibility validation also sets a transaction-local two-second
lock timeout before locking intent/project/member/target/key/translation scope.
Contention aborts validation without invoking the handler; the runner uses its
existing bounded retry bookkeeping. This applies to handler revalidation too,
including checks before webhook socket attempts. It bounds each lock wait, not
claim, settlement, transport, cumulative validation time or the full worker tick.
No lease renewal or exactly-once delivery promise is added.

Rule and channel checkpoint writers also set a transaction-local two-second lock
wait timeout before locking the intent. A timeout never stores checkpoint success.
Effects may already have happened before that checkpoint failed, so retries can
still duplicate uncheckpointed work. This bounds each checkpoint lock wait, not
all worker database work, delivery, settlement or shutdown drain.

Effect settlement explicitly locks the intent before evaluating the current lease
token and database deadline, with a transaction-local two-second per-lock timeout.
A token change or expiry while waiting cannot record success; lock timeout leaves
lease state untouched for later recovery. This does not bound the full runner or
close the effect-before-settlement crash gap.

Due retention is attempted even if that tick's effect step throws. Both opt-ins
remain independent,share non-overlap/drain,and keep the one-minute per-process
cleanup attempt cadence. A long-running effect still defers cleanup; this is not
a real-time deadline or a promise that a failed database can complete cleanup.

Manual effect summary also shows aggregate webhook/automation/both channel
checkpoint counts across every queue state. A pending retry can already have a
handled webhook channel. These timestamps mean handler bookkeeping, not receiver
receipts or successful sync. Retention can remove these counts with terminal rows.

If shutdown starts while an effect is in flight, the worker drains that effect
but does not start a new due cleanup afterward. Cleanup already in flight is
still awaited. This does not add a hard shutdown deadline or cancel a transport.

New local removal intents bind a durable project/key/locale deletion generation to
that transaction's deletion audit UUID. A recreate-then-remove cycle replaces the
marker, so an older intent cannot become eligible merely because the value is
absent again. Legacy removal intents without this marker fail closed. Marker and
intent roll back with the deletion audit; project deletion cascades markers. No
new remote write or exactly-once delivery guarantee is added.

Session project admins can read `GET /api/projects/{projectId}/sync/deletion-audits`
for pages of up to 50 deletion audit metadata rows, ordered newest timestamp/ID first.
Pass returned `nextCursor` as `?cursor=...` for older rows; null ends the list.
Keyset cursors remain valid after boundary-row deletion and newer inserts, but are
not frozen snapshots: concurrent older inserts/deletions can change later pages.
It includes audit/key IDs, key name, locale, actor ID and timestamp only, never the
stored translation/history snapshot. Metadata survives key deletion. This no-store
read does not restore/delete anything or grant restore permission. Repository targets screen manually loads project-wide metadata pages with explicit
older-page navigation,empty/error states,and navigation stale-response clearing.
Loading is announced;successful page replacement returns keyboard focus and viewport
to the audit heading. Failed or obsolete requests never move focus.

Audit metadata pages use a project/timestamp/UUID ordered index. PostgreSQL chooses
its query plan; the index does not impose a total runtime bound. The migration uses
transactional CREATE INDEX then drops the redundant project/timestamp prefix index.
Plan a maintenance window for a large existing audit table: writes can wait while
the index builds. Existing audit metadata and stored snapshots are not rewritten.

Internal deletion recovery diagnostic validates bounded flat snapshot scope,current
key/name/length/locale,current absence and exact removal generation. It returns a
value digest,never archived bytes or execution authority. No HTTP recovery endpoint,
restore writer or history replay exists;future execution must re-authorize/revalidate.

Internal recovery lock guard requires Serializable isolation,current team admin and
locked project/audit/key/locale/removal-generation/current-row revalidation against
the reviewed value digest. Per-lock timeout is two seconds,not a total request bound.
No restore writer or HTTP endpoint. Future writes must stay in the same transaction;
row locks cannot reserve an absent translation,so serialization handling is required.

Isolated internal recovery writer now creates a fresh UNVERIFIED row,new history
event,safe activity and normal TM pair inside that guarded Serializable transaction.
It never upserts/overwrites,replays old history/status/MT provenance or deletes the
audit. It clears the old removal marker. No public recovery endpoint/UI or repository
effect composition exists;the building block is exercised only by local tests.

Recovery concurrency tests observe actual PostgreSQL lock waits for competing
Serializable recoveries and a normal locale creation. The losing stale transaction
fails serialization (competing recovery) or the exact key/locale unique constraint
(normal creation),without recovery success or duplicate history/activity. No
automatic retry of the stale review is added.

Internal recovery also binds the reviewed branch UUID and locks that project branch.
A key moved to another branch or a deleted/mismatched reviewed branch is rejected,
even when archived value digest still matches. No public recovery surface is added.

Session admins can inspect `GET /api/projects/{projectId}/sync/deletion-audits/{auditId}/recovery-preview`. The no-store read returns
current eligibility/reason only,never value/digest/history or restore authority.
It uses a consistent RepeatableRead snapshot,holds no reservation,and cannot promise
that eligibility stays valid. canRestore=false;this preview does not mutate. Separate explicit recover-local API now exists;no restore UI action.

Audit cards now offer an explicit read-only eligibility check with fixed plain-language
reasons,current-only/no-reservation warning and no restore action. Page refresh or
navigation clears previous eligibility;failed checks hide stale results and raw errors.

Eligibility preview includes the database transaction snapshot timestamp (`asOf`);
the card shows that UTC timestamp instead of an aging "just now" claim. A new check
gets a new snapshot,not a reservation or live status.

Internal recovery binds reviewed key updatedAt as well as branch/value digest.
A changed timestamp invalidates old review even when visible fields return to prior
values. This timestamp is not a monotonic generation:edits sharing the same stored
timestamp cannot be distinguished. Public eligibility exposes no key timestamp/token.

Key revision is now database-owned: an UPDATE trigger advances it from the old
value, including raw SQL and attempted resets. Internal recovery binds this revision
as well as timestamp/branch/digest, closing the same-timestamp metadata-change gap
for ordinary writes. Rollbacks roll back the revision too. No-op updates also
invalidate review;integer overflow fails closed. Privileged schema/trigger tampering
is outside this guard. Additive migration takes a keys-table lock: schedule a
maintenance window for a populated deployment. No public recovery token/restore API.

Internal recovery guard and writer copy primitive scope bindings before awaiting
locks. Caller mutation cannot change the reviewed project/actor/audit/revision while
the transaction waits. This is a binding guard,not authorization to execute recovery.

Recovery eligibility rechecks project membership and effective direct/group admin
role inside the same RepeatableRead diagnostic snapshot,not only before it starts.
Revocations committed before that snapshot deny the result. Later revocations do
not rewrite an already-started snapshot;this remains read-only,not a reservation.

Deletion-audit metadata pages also recheck effective direct/group admin within the
same RepeatableRead snapshot as their bounded page query. Committed pre-snapshot
revocations deny metadata;separate page requests are not one frozen snapshot.

Internal recovery guard accepts effective group ADMIN as well as direct admin,
while requiring current team membership. It locks matching group grant/role rows
with the same per-lock timeout;revoked grants fail closed. No restore UI action.

Recovery direct-admin authorization depends only on its locked team grant,not
unrelated group rows. Group-derived authorization locks matching ADMIN grants,
not MEMBER groups that cannot authorize recovery. Required grant contention still
fails closed;multiple matching ADMIN grants are conservatively all locked.

Recovery diagnostic applies its512KiB serialized-JSON bound in PostgreSQL CASE
projection before transferring archive bytes to the API. PostgreSQL still evaluates
serialized size;this is not a database CPU/storage bound. JSONB text whitespace
counts toward the limit,so near-boundary archives may be conservatively rejected.

Explicit session admins may GET /api/projects/{projectId}/sync/deletion-audits/{auditId}/recovery-value-review
to review an eligible archived flat value,up to32768UTF8bytes. Separate from value-free
eligibility/metadata,no-store,same-snapshot effective admin;denied/oversized value is
null. Empty value is supported. No history,full snapshot,internal binding token,
reservation or restore action. This route exposes private translation text only to
the existing project-admin audience;no sharing is performed.

Audit cards now offer explicit Review archived value and Hide archived value
controls. Text is escaped,scroll-bounded and manual-only;UTC snapshot/not-live/no-
restore notice stays visible. Page refresh,navigation,eligibility check or failed
review clears prior private text;late replies cannot cross projects. No restore UI.

Pending archived-value review announces loading and offers Cancel value review.
Cancel hides late responses and releases controls;it does not claim to abort the
network request or erase its response from browser memory/history.

Archived-value result lands keyboard focus on its labeled region. Hide/cancel
returns focus to the originating review button after render;generation fencing
prevents superseded navigation/actions from stealing focus.

Eligibility,value-review and deletion-audit page transactions set PostgreSQL READ
ONLY before snapshot authorization. Accidental SQL writes fail25006 instead of
mutating data. This database guard complements,no-store/session/admin controls;it
is not a substitute for authorization or proof that other routes are read-only.

Internal recovery composition now commits a guarded fresh row and one generation-bound
repository effect intent atomically under current target/baseline scope and pending queue
budget. At review0216 there was no public restore route/UI, fresh GitHub read, worker enablement, remote write
or baseline advance. Composition currently requires direct team admin. See review0216.

Recovery composition now has actual PostgreSQL contention tests for both mutable
caller scopes,project/target/baseline lock timeouts and competing recoveries with
one committed effect intent. At review0217 there was no public restore execution.

Recovery-created intents now pass actual signed HTTP receiver and task automation
through the combined internal step,checkpointed requeue and superseded-generation
denial. No worker enablement or public restore execution. See review0218.

Internal target-scoped recovery review now derives current audit/key and repository
target/baseline bindings in one DB-enforced read-only snapshot,with direct-admin
authorization and bounded value review. No public route or restore grant. See review0219.

Internal authenticated recovery execution now binds session/project/target/audit
and captured reviewed scopes before one Serializable composition transaction,with
no retry and actual rollback/replay tests. At review0220 there was no public restore route/UI.

Separate target-scoped read-only recovery review GET exposes bounded archived value
and current review bindings to session direct admins,with UUID/no-store/denial
privacy tests. At review0221 there was no execution route or UI consumer.

Archived review UI now explicitly chooses value-only or selected repository target,
shows target/snapshot limits,and clears/fences private text when scope changes.
Read-only,no restore action. See review0222.

Target recovery review now selects only required baseline scalar bindings,not unused
baseline text;actual Prisma SQL/result projection tested with a large private
baseline fixture. No API/UI contract change. See review0223.

Recovery-review actor binding: target-scoped read-only review captures the original
session actor before authorization yields. Actual PostgreSQL preflight/snapshot
mutation cases and an old-code negative control are recorded in review0224.

The shared repository write-scope guard owns its reviewed scalar bindings before
any database await; real PostgreSQL mutation cases are recorded in review0225.

Local precondition validation captures nested key/translation generations before
async database work; stale review cannot be repaired by mid-call caller mutation.
Real PostgreSQL controls are recorded in review0226.

The shared local writer captures its nested snapshot and changes at entry, keeping
value/history/activity bound across async work; PostgreSQL controls in review0227.

Internal recovery execution has typed400/409 denial handling,including actual
PostgreSQL lock/serialization tests;unknown faults remain faults. See review0228.

### Explicit local archived-value recovery API (review0229)

POST `/api/projects/{projectId}/sync/repository-targets/{targetId}/deletion-audits/{auditId}/recover-local`
requires a signed-in direct team admin,`confirmation: recover-local-value` and
reviewed `expectedBranchId,expectedKeyUpdatedAt,expectedKeyRevision,expectedValueDigest,
targetRevision,branch,locale,baselineVersion,baselineSha,baselineDigest` from the
separate target recovery review. Session/path supply actor/project/target/audit.
One Serializable transaction revalidates all bindings and current absence,then
creates a fresh unverified locale value,new history/activity/TM and one pending
effect intent. Archive retained,no history replay. Stale/replay/busy/backlog409,
malformed/unsupported400,unexpected fault500 with rollback. No retry/fresh review,
remote read/write,baseline advance or accepted sync. Worker remains defaultOFF.
At review0229 no restore UI action existed;review0235 adds separate target-scoped prepare/confirm. Earlier review notes describe
the surface at their respective milestones,not the current API inventory.

Recovery API HTTP failure/race evidence (review0230):actual project-lock busy409,
real intent-insert database fault500 with complete rollback/private-error hiding,
and competing HTTP requests with one committed value/history/activity/intent.
No app change or remote-delivery claim.

Explicit local recovery enforces the same32768UTF8byte archived-value bound as
review,inside its transaction. Correctly forged bindings cannot bypass this bound;
exact-bound multibyte success and over-bound400/rollback tested in review0231.

Recovery HTTP tests now commit actual target/baseline/key/deletion-generation/
existing-value changes after review,then prove409 preserves exact pre-execution
state without refreshing the stale request. Tests only;see review0232 and its
negative-control limitation.

Actual recovery HTTP revocation tests reuse the original session/review after
committed admin demotion/removal;wrong-project and missing target/audit paths
also deny without recovery effects/private archive disclosure. See review0233.

Recovery HTTP tests observe actual PostgreSQL project-lock waiters before admin
revocation commits,then verify409/no partial recovery for demotion/removal using
the original session/review. Tests only;see review0234.

### Separate local recovery UI confirmation (review0235)

Select a repository target for archived-value review,then Prepare local recovery.
Review the local-only/queued-effect warning and explicitly confirm,or cancel.
Value-only reviews cannot recover. Private review/bindings clear before sending;
errors never retry automatically and warn that a lost response may hide a completed
write. Check the current value and get a new review before another request. Success
lands focus on outcome. No remote write/baseline advance/sync acceptance or enabled
worker. Older no-UI notes describe their historical milestone.

Recovery browser tests also cover a real successful local commit whose response is
replaced by503 before reaching the browser. The UI warns that the value may have
changed,sends no automatic retry,and a fresh review cannot recover an existing
value. This does not promise exactly-once external effects. See review0236.

While local recovery is pending,the focused notice says leaving does not cancel
its request. Route changes clear pending/private review UI and fence late outcomes
and focus. A browser test holds a real committed201 response across same-component
project navigation and verifies one persisted value/history/intent with no old
project status or focus crossing the route. Check current value after returning;
this is not a durable background outcome notification. See review0237.

Refreshing repository configurations immediately clears archived private review,
prepared recovery bindings and eligibility preview,even if the refresh fails or
returns unchanged target revisions. Select the target and review again before
preparing recovery. Metadata remains available. See review0238.

Configuration save/removal also clears private archived review/prepared recovery
before its request,even if it fails. Refresh/save/remove share this cleanup;new
explicit review required. Busy/unconfirmed actions do not cancel pending work.
See review0239 for unit success/failure and actual browser removal evidence.

Successful configuration save also has real browser boundary coverage:prepared
recovery clears before held PUT completes,committed coordinate revision invalidates
baseline without locale/history/queue writes,and new review exposes no value or
prepare control until a baseline is available. See review0240;fixture restoration
for later tests is not a baseline-acceptance UI claim.

Denied archived-value reviews now show fixed reason guidance for missing current
baseline,target/scope mismatch,existing value and supported audit/key/locale/size
limits. Unknown reasons remain generic,not raw server text. Existing value is never
overwritten by recovery;missing baseline requires separate review. See review0241.

Prepare local recovery now lands keyboard focus on its confirmation region;Cancel
returns focus to Prepare. Delayed focus is fenced by generation,audit and current
confirmation state so old review callbacks cannot steal focus. See review0242.

Recovery confirmation and outcome now show explicit visible keyboard-focus outlines.
Actual browser Tab/Enter traversal verifies Confirm then Cancel,return to Prepare
and no recovery effects from keyboard cancel. See review0243.

Accepted comparison-baseline and local-apply requests now clear private archived
review/prepared recovery before awaiting results,including unknown failures. Fresh
review required after either local write. Actual held baseline POST verifies this
alongside version+1 and no locale/history/queue mutation;local-apply cleanup is unit
covered. Baseline acceptance remains comparison-only. See review0244.

Actual browser local apply now covers a coexisting prepared archived recovery:
private review clears before held apply response,and only reviewed existing value/
new history/one intent commits. Deleted archived value remains absent. This closes
the unit-only boundary noted in review0244. See review0245.

Denied archived-review responses discard value bytes before component state storage,
even if an inconsistent response includes them;no recovery bindings are extracted.
Target and value-only state tests plus browser denied-payload handling cover this.
This is not network/runtime memory erasure. See review0246.

Client archived-review display also requires literal available=true,a string value
and at most32768UTF8bytes before storing value/extracting recovery bindings. Empty
and exact boundary values work;malformed/oversized responses stay unavailable. This
is not a network preparse bound or memory erasure. See review0247.

### Webhook delivery journal
Project admins can open **Delivery journal** beside a webhook in project settings.
It is a read-only snapshot of up to 50 recent delivery records, with event, HTTP
status (or unavailable), attempt count, duration and timestamp in the browser's
local timezone. Use **Refresh deliveries** to read again. Payloads, signing secrets
and raw transport errors are not displayed. A successful HTTP response does not
prove receiver-side processing. There is no resend action, continuous watch or
full-history view; this UI does not enable the repository effects worker.

### Recorded automation activity
The Automations panel links to project Activity. Choose **ran automation** to see
recorded rule names and known action types. **Recorded error** means an error field
was recorded at the top level or for a target locale; other records say **outcome
not confirmed**, not success. Raw errors and notification messages are omitted.
This best-effort feed is not a complete run history or receiver receipt, and it
does not offer retries or enable a worker.

### Inspect retained OTA publications
In project settings, use **Inspect** beside a publication locale to view that
retained branch/version/locale. This is published content, not live editor values;
empty and unreviewed translations can be present. Local pages render 50 values at
a time, but the full bundle is downloaded. Refresh reads again without publishing.
Up to 25 versions are kept per branch. New Inspect links pin the publication UUID and fail if that retained publication
is gone, even if branch recreation reuses the version. Legacy unpinned links keep
branch-name/version lookup and show a warning; use a fresh Inspect link to pin it.
From a successfully loaded pinned bundle, **Find other retained versions**
reads metadata for the current branch without fetching any other translation
values. If the current pin and locale are no longer in the list, no alternative
links are shown from that view. Under **Other retained versions without** the
open locale, each version shows its publication time when available. Expand a
version to find the locales it actually lists. Each link opens that exact version
and locale in a new tab without starting a comparison. Open
**Other locales in this publication** to inspect a locale listed for the same
exact pin in a new tab. The list is independent of the version filter, and no
additional bundle is read until you follow a link. Filter that list by locale
code without changing the version picker, the open bundle, or any comparison.
**Download locale inventory** saves the exact publication context and every
listed locale code, independent of the filter. No translation counts, key names
or values are included.
**Show retained version** narrows the loaded picker without opening a bundle or
changing the comparison. Refresh keeps the exact selected publication; if it
was pruned, clear the filter to see other publications. An Inspect link opens
that immutable publication. If a comparison started from the retained list
fails, use **Retry comparison** to read the same target again without changing
the open bundle or version filter. Clearing or dismissing from the focused
control returns focus to Compare for that version, or to the picker filter if
it is hidden. Choose **Compare v…** for a
separate read of its pinned locale bundle and counts of added, removed, changed,
and unchanged keys, from the open version to the chosen version. The retained
list announces manual comparison progress, failure and readiness to assistive technology. The
Compare button keeps keyboard focus while the read runs and ignores repeat
activation until it finishes. This compares
exact flat text across all keys by default and ignores local filters. If the open
bundle has loaded captured plural forms, opt in to compare those too. A key
counts as changed if its flat text, stored categories, or category text differs.
If the target did not capture forms, no plural comparison is shown. Open the
same publications in flat-only mode in a new tab and choose Run, or turn the
option off here and compare again. The comparison does not replace the open
bundle or confirm delivery. **Reverse comparison direction** swaps before and
after, including additions and removals, without switching the open bundle or
reading either version again. The active filter and name search stay in place,
and the key list returns to page one. **Inspect From** and **Inspect To** open
the individual pinned locale bundle in a new tab without changing this
comparison. Each link shows the retained publication time when available. Expand
**Exact publication IDs** to verify both pins without opening either bundle. The
links, times, IDs and both comparison downloads follow the shown direction. **Copy pinned comparison link** asks the browser to copy the
current comparison URL without opening a tab or sending it. Its regular link
remains available if the browser blocks clipboard access. Both forms preserve
exact publication IDs and the mode without saving any key names, filters or
search. On that page, choose **Run linked comparison** to verify the retained
publications and compare them. A status by the Run button announces progress.
If you run it from the keyboard, focus stays on Run while the check proceeds
and the result controls are next in the tab order when it succeeds. If you
clear or dismiss a linked comparison from its focused control, focus returns
to Run without starting another comparison. The linked
result appears below Run, above the list of other retained version choices. If the version list
or target read fails, use **Run linked comparison** again to recheck the same
two exact publications without switching the open bundle. If an exact pin is
absent from the retained list, Inspect names the missing side and does not
substitute another publication. If either publication
is confirmed to have no captured plural forms, a separate flat-only link opens
the same two exact publications in a new tab. It does not change the original comparison mode or
run the new comparison automatically. Pinned links grant no access and do not
read their targets until you run them. **Locale coverage for these publications**
shows the displayed direction and current comparison locale, lists locale codes
unique to each publication, and links to other locales listed for both. Filter other
locale codes to narrow the lists without changing the counts or download. Use
**Clear locale filter** to restore the lists and return to the filter field. Each link opens in a
new tab with the displayed direction and mode and waits for Run before reading
the target. Locale coverage comes from the loaded publication metadata, not
from reading translations in the other locales. **Download locale coverage**
exports the exact pair and its shared and one-sided locale codes, including the
open locale, without translation counts, keys or values. It makes no request
and follows the shown direction. **Download comparison totals** exports the full counts,
comparison mode, project, branch, locale, and both exact publication IDs without
key names, translations, search terms or filters. It is available even when no
keys changed. **Show changed keys** reveals
which key names were added, removed, or changed. A plural-aware comparison splits
the changed total into flat text only, plural forms only, and both, and labels
each changed key the same way. Pick one of
those labels in the change type filter to see just those keys. Combine any change
type with a literal, case-insensitive name search, then page through up to 25
names at a time. The list defaults to key-name order. Choose **Added, removed,
then changed** to group the displayed keys by change type, keeping names in order
within each group. Each group has a heading, and a group carried over from the
previous page is marked as continued. If different groups start on different
pages, **First page by type** jumps to the first page containing the selected
type under the current filters. This does not change download order. **Reset key view**
restores all change types and key-name order, clears the key search, and returns
to page one without changing the comparison or the open bundle's search. The list does not display translation text
from the comparison version or make another request. **Copy matching key names**
puts only the matching names across all pages on the local clipboard as a JSON
list. Copy and download show feedback for the last of these two actions.
**Download comparison keys**
exports the key names and change types matching the current comparison filter
across all pages, with both pinned publication IDs and counts for the full comparison.
When plural comparison is on, the file records which fields changed for each
modified key, the full breakdown, and the exact changed-fields filter if applied. It does not include
translation values or plural forms, but key names may be private. If a key search is applied, the file records that fact but not what was
typed. No file is offered for an empty result. If a comparison read fails,
no counts or key names are shown. Hiding or refreshing the list or changing bundle scope discards
the comparison.
Pins do not extend retention or provide permanent archival storage. This view does
not verify a client received the bundle, check its integrity digest, or add CDN or
native mobile delivery.
The inspection search finds literal substrings in published keys or values in the
currently downloaded locale, ignoring case and preserving whitespace. It makes no
new API requests. Choose **Keys only** or **Values only** to narrow where a query
looks. Value search includes plural forms only when already loaded, and the value
filter still checks only the flat value. Clearing the text keeps the chosen search
scope; **Reset local view** or moving to another publication restores **Keys and
values**. Refreshing the current bundle keeps the local search settings. Paging
is local to the matches, and the download still includes the entire loaded bundle. Search does not cover other publications
or locales, and no matches does not mean the publication itself is empty.
Use **Check current key coverage** to compare the retained locale with current
key names on that branch. Empty retained values count as present. The check is
independent of local filters and reads no live translation text. Page through
current names missing from the retained locale or published names no longer on
the branch. Use **Find a coverage key** to search the selected list of names
without changing the coverage totals or download. Searching, paging and
switching lists do not make another request. The check
compares literal names, not key identity, translation quality, or client delivery.
The result shows when the browser received the current key names, separate
from publication time. Recheck for a newer result. Cancel a pending check to
stop waiting for the name read without changing the retained locale. **Download key coverage**
saves the publication context, that browser timestamp, full counts and both
difference lists from the check. **Copy matching coverage names** copies only
the selected list's matching names across pages, with no publication context.
Both actions are local. The JSON excludes translation values and local
search text. Names may be private.

Use **Copy matching key names** to copy only the matching names across all pages
as a JSON list. Use **Download matching keys** for a separate JSON inventory of key names that
match the current view, across all pages. The file records the inspected branch,
locale, version and publication pin (or null for a legacy link). It does not
contain translation values, plural forms, or the search text. Key names may still
be private. This does not change the full bundle download.

### Web build delivery
Secondary screens load as separate route chunks; login, callbacks, project list
and editor remain in the entry bundle. The production initial build is405.86kB
in this slice, below the unchanged500kB warning budget. This does not reduce all
visited-screen downloads by the same amount. Deploy the entire build together,
and retain old hashed assets long enough for already-open clients to navigate.
Navigation errors show fixed guidance to preserve unsaved work before refreshing
or choosing another link. The app never automatically reloads. This is feedback,
not automatic retry or recovery from a removed stale chunk.

Editor key history now keeps pending/error/empty states distinct, with a manual retry. Old history reads cannot overwrite a later selected key or reopen a closed pane; list reload and leaving the editor invalidate that pane. This does not add history mutation, cancellation, or editor-wide draft/list race recovery.
Screenshot context now waits for all authenticated image reads before publishing the pane, keeps failed reads distinct from an empty list, and offers manual retry. Closing/replacing/leaving the pane releases its owned blob URLs. Confirmed screenshot uploads/deletes refresh only a still-selected pane instead of reloading all translation drafts. Requests are not canceled, and concurrent editor mutations are not an exactly-once recovery workflow.
Comment threads keep failed reads separate from empty threads and support manual retry. Old selected-key reads and completed post/delete refreshes cannot replace another selected thread. Confirmed comment writes no longer reload translation drafts; a newer same-thread comment draft is retained. One comment mutation is allowed in flight per editor. Failed write responses remain outcome-unconfirmed, not safe-to-repeat guarantees.
Editor key-list reads accept only the latest requested result, including search changes before debounce. Pending/failed reads retain the previous grid read-only with explicit guidance. Failed reads offer manual retry and selectable retained local values outside the disabled grid, so they can be copied first. A successful retry replaces the grid with current server values; this is not draft merge, saved-data export, request cancellation or editor-wide mutation recovery.
Translation-memory suggestions now clear on a new cell read or edit and require the same source plus an empty target before applying a currently shown option. Delayed/refocused reads cannot overwrite a newer choice or typed target. Failed memory reads offer manual retry; suggestions can be chosen with keyboard Enter or a click and still save through normal unverified translation handling. This is local project translation memory, not an external machine-translation provider or a quality guarantee.
Editor translation text/form saves now include the loaded row version and immutable identity, using the existing conditional-write API. Another editor's newer content or a recreated row cannot be silently overwritten by a stale loaded cell. Failed or unknown save responses retain local values and stop blind replay; copy retained values before explicitly reloading, then edit against current data. This does not add status-write concurrency protection, definitive failure detection, automatic reconciliation or retry/idempotency guarantees.
Single-cell review changes now use loaded version and immutable row identity too, so stale editors cannot approve unseen newer wording. Review controls are disabled while that cell has unsaved content or a pending content/review write, or no saved row. The status API accepts optional conditional fields, checked with its history write under a row lock; existing clients without them remain compatible. Bulk review and outcome reconciliation are separate workflows.
A dirty translation cell now offers Save draft as an explicit alternative to blur-saving. It stays disabled while content or review is pending, after an unconfirmed result, or while the grid read is unusable. Text typed during a pending review remains local; once the review settles, Save draft uses the newly confirmed conditional baseline. No automatic replay or background draft persistence is added.
Project opening now distinguishes loading from failure, with fixed access/connection guidance and a manual Retry project action. Required project and branch metadata publish together; failed bootstrap never exposes a partially loaded editor. Late metadata/glossary responses cannot update a destroyed or superseded bootstrap. Optional glossary failure remains non-blocking. This does not add automatic retries, request cancellation, draft restoration or project-id route-reuse handling.
Project list and two-factor status now load independently, with separate fixed failure messages and manual retry actions. Pending or failed list reads never report an empty account; status failure never implies two-factor is disabled. A successful read of either remains usable when the other fails. Late/superseded read results are ignored after replacement or leaving the page. Project-list refresh after creation does not refetch account security status. Read retries do not change security settings; mutation outcome recovery and request cancellation are separate concerns.
Content-save handlers also reject pending/failed key-grid state before touching cells, even if a retained input event reaches the handler despite the grid being inert. Local text remains available for copying before an explicit reload. This guard stops new content requests; it does not cancel a write already sent or reconcile drafts with a later successful list replacement.
Bulk review now blocks while local translation values/forms differ from their confirmed baseline, cell content/review work is pending, or grid/cell results need reloading. Preview rechecks current scope and local readiness before confirmation and write. Single-cell content/review requests pause during bulk review. Text typed during a submitted bulk write stays local; completion marks cells for copy/reload instead of replacing drafts. An unknown bulk result also requires explicit copy/reload before another attempt. This does not add bulk row-identity CAS, cancellation, automatic replay, or general protection from unrelated editor mutations.
An empty filtered editor now says no keys match on the selected branch, rather than claiming the project has no keys. Clear key filters explicitly removes search, tag and status filters and reads again on the same branch and import/export locale. With no key filters, empty guidance identifies the selected branch. It does not count other branches or bypass permissions, and pending/failed reads still never count as empty success.
Confirmed tag edits now update only the loaded key's returned tags instead of reloading all translation cells. Pending same-key tag work is guarded and shown inline. Unconfirmed tag outcomes show fixed guidance, not raw service errors. Under an active tag filter the current row stays visible to protect local drafts; run the filter again for current matches. This does not add tag compare-and-swap, request cancellation or exactly-once mutation recovery.
Empty-branch creation now guards a pending request while leaving the branch-name input editable. A newer name draft survives an earlier create response. Confirmed creation is reported before an independent branch-list refresh; failed refresh has its own manual list-only retry and does not relabel creation as failed. Current branch and translation cells are not replaced. Unconfirmed create outcomes retain the input with fixed check-list guidance, without automatic replay. This does not add exactly-once creation, request cancellation or general mutation recovery.
Confirmed key creation now inserts only the returned new key into a still-current unfiltered grid, without reloading existing translation cells. Pending creation guards duplicates and keeps a newer key-name draft. Filtered, loading, failed or replaced-grid completion stays confirmed with branch-specific copy-first guidance, without injecting a mismatching row. Unknown creation uses fixed branch-specific feedback, no automatic replay. This does not add exactly-once creation or protect drafts from unrelated editor mutations.
Confirmed Add locale now appends only the returned locale to current project metadata without refetching project data or replacing translation cells. One locale addition is pending at a time; a newer code draft survives. Existing locale responses do not duplicate columns. Superseded bootstrap/destroy responses cannot update metadata; unconfirmed addition keeps fixed check-settings feedback without automatic replay. New cells are not proof of absent server translations: conditional saves still require the current baseline, and refreshing current server values remains explicit.
Confirmed key deletion now removes only that key and its local cells instead of reloading unrelated translation drafts. Deletion is blocked when the target has local unsaved/pending/unconfirmed translation work or pending tags, and while bulk review is pending. The deleting row is inert; content/review/tags and bulk review cannot start across pending or unknown deletion. Unknown results retain the row with fixed copy/reload guidance and block blind delete replay until an explicit list read. This is not server-side deletion compare-and-swap, cancellation, or general recovery for all editor mutations.
Branch-merge previews now accept only the current branch/list generation. Branch switching, list reload or cancellation invalidates an older preview. Preview and merge requests have pending guards, confirmation/cancel disable while a merge is sent, and failures use fixed feedback. Confirmed merge keeps the current source grid and local drafts instead of reloading it; main receives saved server values only, as the preview now states. Unknown merge closes the old prompt with check-main guidance, not automatic replay or outcome reconciliation. Changing scope suppresses late result UI, not the already-sent server operation.
Single-file imports and previews now capture branch, locale, format and grid generation before reading bytes. A newer file pick, scope change, list read or leaving the editor invalidates an older read/conflict/result. Pending requests guard duplicate single-file picks, and scope changes never retarget or cancel a request already sent. Late responses cannot publish feedback or reload a changed scope. File/read/preview/unknown-write errors use fixed guidance. Successful clean same-scope imports still explicitly refresh the grid. General concurrent-mutation reconciliation remains separate.
Real single-file import also blocks unsaved, pending or unconfirmed local translation work before submission, while read-only preview remains available. Submitted import pauses content/review/bulk handlers. If local text changes during a confirmed import, the grid stays with those values for copying before an explicit server reload instead of being replaced. Unknown submitted outcomes require an explicit read before another real import. A local JSON parse failure sends nothing and does not freeze the grid. Cancellation, automatic reconciliation and broader concurrent mutation handling are separate.

Translation memory shows an exact source match first even when it was saved
before the most recent 500 entries. Only fuzzy matching uses that recent
window. The suggestions still use the project base locale and the selected
target locale. The API returns at most five results; the editor shows up to three.
Fuzzy scores compare canonical Unicode spellings without changing the saved
text. Case-only or canonically equivalent forms can score 100% without being
identical to the original source.

Bundle import shares the single-file pending boundary and captures branch, format, locale and grid generation. Existing dirty/pending/unconfirmed local work blocks a real bundle write. New drafts typed during a confirmed write stay local with copy/current-read guidance rather than a destructive refresh. An unknown submitted result warns some locales may have changed and requires an explicit current read before retrying. Per-locale partial outcomes are still independent, not rolled back. Scope changes do not cancel requests already sent.

Editor exports now share one pending request guard across single-file, zip and TMX downloads. Branch, locale or format changes discard a pending download and its feedback, without canceling the server request. File names use captured request values; export errors are fixed and separate from import/draft guidance. Exports contain saved server values, never unsaved local drafts or just the filtered grid. TMX contains project-wide translation memory for the selected locale, not a branch-only view. This does not confirm a browser saved the file, add request cancellation or retry automatically.

Screenshot upload/delete now share a per-key pending boundary and fixed unknown-result guidance. Duplicate changes and key deletion stay blocked while screenshot work is pending or unconfirmed. Closing the pane does not cancel or reopen a submitted change. A successful full current screenshot read, including image bytes, unlocks another change and corrects the count; failed reads do not. Confirmed writes and a failed refresh remain distinct. No translation-grid reload or automatic replay is added; unknown state does not survive leaving the editor.

Comment post/delete unknown results now block another change to that key until a later successful current-thread read. Fixed thread-local guidance keeps the draft available; failed reads do not unlock replay, and a read begun during a pending write cannot clear its later unknown result. Closing the thread does not cancel writes or persist cross-thread drafts. Confirmed post still preserves a newer same-thread draft, and confirmed writes remain separate from refresh failures. No automatic replay or translation-grid reload is added; unknown state does not survive leaving the editor.

Translation-memory apply now checks target readiness before changing local text. Dirty plain/plural values, pending save/review/import/bulk work, unknown results, unavailable grid or pending/unknown key deletion disable the offered choice and block its handler. Local text and offered options remain untouched when blocked. Once ready, an explicit selection still uses the normal conditional save; no queued application or automatic replay is added.

Task creation now shows a confirmed receipt before refreshing the current filtered list. It names the submitted task and explains that assignee/status filters can hide a new task. A failed list read leaves that receipt and any newer form draft intact; retry reads without creating again. Filter changes and read retries retain the receipt, while a new create or project visit clears it. This does not add idempotent create, automatic replay or a receipt that persists across navigation.

Glossary Add term now inserts only the confirmed returned term instead of reloading all translation fields. Existing local values, pending translation saves and a newer new-term draft stay intact. A changed, loading or failed list is kept with copy-first explicit refresh guidance. The receipt names the submitted term; another create or project visit clears it. Explicit Refresh still replaces translation fields with saved server values. This does not add idempotent creation, automatic replay, a durable receipt or general concurrent-mutation reconciliation.

Glossary Delete term now removes only the confirmed row without reloading unrelated local translations or pending saves. An unconfirmed delete keeps its row and blocks its save/delete controls until an explicit successful current glossary read. Copy local drafts before Refresh, which still replaces fields with saved server values. Failed reads do not unlock replay. This does not persist uncertainty across navigation or provide exactly-once deletion.

For bounded native verification, `VISUAL_STAGE=first`, then `middle`, then `tail` can share a private `VISUAL_CHECKPOINT_DIR` and optional `VISUAL_TEST_PG_PORT`. This retains all 242 unique native checks, with 246 total including four repeated startup checks. The existing first/second and uninterrupted paths remain available; completion of a checkpoint stage alone is not a full-suite pass.

New project now guards duplicate submission in its handler and shows a named confirmed receipt before refreshing the project list. Failed list reads leave that receipt and the whole newer form draft intact; Retry projects reads without creating again. A new attempt clears the old receipt, while an unconfirmed create keeps the form with check-before-retry guidance. No automatic replay, idempotent creation or receipt across navigation is added. Two-factor settings are unchanged.

Snapshot Restore now requires the exact selected row from the current usable list before confirmation and again before sending. Loading or failed reads, replaced rows, capture/restore pending state, leaving the page or a changed project/read during confirmation block stale handlers. A fresh selection still shows the full destructive warning. This does not cancel a submitted restore, check remote existence at click time or reconcile unknown restore results.

Task row status, assignee, predecessor and delete actions now require the exact selected task from a usable current list. Loading/failed reads, replaced rows, pending row mutations or leaving the page block old handlers; blocked select changes revert their display. Fresh current rows remain actionable. This does not add remote version checks, unknown-result replay protection or general mutation reconciliation.

An unconfirmed snapshot Restore now blocks another restore or capture until an explicit successful current snapshot read. Check the project before refreshing and acting again. Failed reads keep the block; reads begun during the restore cannot clear a later unknown result. Confirmed restore followed by a failed list read remains confirmed. This is page-local recovery, not durable uncertainty, exactly-once restore or automatic replay.

Confirmed task row update/delete now shows a named receipt before refreshing the current filtered list. Failed reads, Retry tasks and filter changes retain that result without replaying the change. A new row action or project visit clears it; an older overlapping row completion cannot overwrite the later action's receipt. This does not add durable receipts, exactly-once changes or unknown-result replay protection.

Unconfirmed task row update/delete now pauses row changes without an automatic filtered read. Check tasks, then use Read all tasks: this clears saved filters and unlocks row actions only after a successful current unfiltered read. Failed, ordinary, filtered or already-pending-write reads cannot clear the pause. New-task drafts and confirmed receipts remain separate. This is page-local replay protection, not durable uncertainty, outcome detection, cancellation or exactly-once changes.

Editor glossary hints match canonically equivalent Unicode spellings, such as
precomposed and decomposed accents. Combining marks and join controls do not
create word boundaries. Hints retain the original glossary text and notes.
The glossary page also finds canonically equivalent text in loaded terms,
notes and local translations without folding meaningful accent differences.

An unconfirmed glossary translation save now pauses saving/deleting that term. Its local text remains read-only and selectable: copy drafts before Refresh, which replaces translation fields with saved values. Failed reads or reads begun during the save do not clear the pause; a successful later current read does. Unrelated terms and the new-term draft remain separate. This is page-local replay protection, not durable recovery, outcome reconciliation or exactly-once saving.

Reports now offers independent Refresh branch reports, Refresh usage and Refresh task report controls. Refresh keeps the selected branch/usage window and sibling figures, prevents duplicate refresh while pending and uses existing section-specific error/retry guidance. Branch filters still affect progress/quality only; usage/tasks cover the project. These are separate current reads, not one database snapshot or automatic polling.

Offline pseudo-localization leaves complete tags and comments unchanged, even
when a quoted attribute contains `>`. Semicolon-terminated HTML character
references such as `&nbsp;` and `&#x1F642;` are kept verbatim.

Balanced nested ICU expressions also stay intact during pseudo-localization.
Their selectors and branch text are left unchanged; surrounding prose is accented.

QA and offline pseudo-localization recognize simple printf placeholders,
including named `%(user)s` and positional `%1$02d` arguments. A literal `%%`
is not counted as a placeholder. QA flags when unnumbered arguments change
order, without requiring a fixed order for named or numbered arguments. The
offline structural score also deducts 20 points for reordering the same
unnumbered arguments or crossing the same inline tags. The score does not
measure translation quality.

QA compares numbers in translation text without counting digits in tag
attributes, comments, or recognized placeholders. Numeric HTML references and
common named sign/decimal marks are compared by their decoded value. Unicode
decimal digits are compared by value across scripts. The Arabic decimal mark
and fullwidth decimal point and signs are normalized for comparison only.
A leading minus is checked even with adjacent left-to-right, right-to-left
or Arabic letter marks. Hyphens attached to other digits or letters remain
separators. The dedicated Arabic thousands mark is ignored in well-formed
three-digit groups. Commas, spaces and other grouping formats are not interpreted.
QA checks a percent sign after a number, including Arabic and fullwidth forms,
without treating a sign across a line or placeholder boundary as a suffix.
QA keeps a standalone scientific exponent attached to its number, so a
change from `1e-3` to `1e3` is reported without interpreting version labels or
identifiers as scientific notation.
In French locales, QA reads decimal commas and nonbreaking-space thousands
groups, without combining comma-separated lists with spaces.
In Turkish locales, it also recognizes a leading `%` and a decimal comma inside
that percentage, for example `-%12,5`.

QA flags crossed closing tags in common inline HTML formatting when the source
is balanced. Attributes and comments do not determine nesting, and valid
reordering is allowed. This check does not validate all HTML.

QA checks now offers a branch selector with independent branch-option retry. Checks capture the selected branch and locale, clear stale findings while loading and ignore older responses after a scope change. Project visits reset to main; failed branch discovery leaves main checks available. Scope and empty guidance name the branch. For nonmain findings, open Editor and select that branch manually; no editor focus/deep-link is added.

Projects now offers Refresh projects without leaving the page. It reads only the project list and retains the new-project draft, confirmed receipt and two-factor state. Pending refresh rejects duplicates; failed reads use Retry projects without replaying a create. No automatic polling or draft persistence across navigation is added.

Tasks now distinguishes unavailable assignee, group and lockable-key options from empty choices. Each option source has independent loading/error/retry guidance. Retry retains the new-task draft, selections, current task rows and filters, and does not reread sibling choices or submit a change. Server-side task validation and authorization are unchanged.

Glossary now has local search across loaded term names, notes and translation values, including local text. Matching is a literal, case-insensitive substring with match counts and Clear search. Hiding rows does not discard drafts or clear an unknown-save pause. Moving from an edited translation field still triggers its existing blur save; search does not fetch newer server data or submit an additional change.

Projects now has local search by loaded project name, slug or locale code. It uses literal, case-insensitive substring matching with counts, no-match guidance and Clear search. Searching does not make requests or change the creation draft, receipt or two-factor state. Refresh projects still reads newer changes; a search can hide a newly created project until cleared.

Tasks now searches loaded titles and descriptions within the current assignee/status filters, with literal case-insensitive matching, counts/no-match guidance and Clear. Search keeps the new-task draft, full dependency choices and unknown-action pause without requests. Explicit Read all tasks recovery clears both local search and server filters; an active search can hide a new task until cleared.

QA checks now offers Download findings (.json) for the current loaded findings and project/branch/locale scope. It works for successful empty results and is blocked while checks are pending or unavailable. This is a local file that may contain private project text, not an external share or a read of newer server changes/live editor drafts. Download feedback confirms only that the download was requested.

Reports now offers Download branch reports (.json) for loaded progress and quality plus project/branch scope. It excludes usage/task dashboards, newer server changes and live drafts. The reports are separate reads, not one database snapshot. Download is blocked while branch figures are pending/unavailable; the local file may contain private data and is not shared automatically. Feedback confirms only the download request.

QA checks now offers a local Issue type filter with shown/loaded counts, no-match guidance and Clear. It focuses current loaded findings without running checks again or changing branch/locale. Explicit rereads retain the type; project visits reset it. Download findings always includes all loaded findings regardless of the visible type filter, as the page states.

Activity now offers Clear activity filters: action, actor and key reset together in one explicit current first-page read. It cancels pending key debounce and ignores late filtered responses. Actor options remain independent. A failed read can retry the cleared scope; Load more still reads earlier entries. This is not a complete history or automatic refresh.

Snapshots now offers local label search with shown/loaded counts, no-match guidance and Clear. It searches only loaded labels, not snapshot contents or newer server changes; Refresh snapshots reads newer changes. Search keeps the capture label and existing restore guards, including an unconfirmed restore pause. Current rereads retain search; project visits reset it.

Webhook deliveries now offers a local Recorded status filter (all, succeeded, failed), shown/loaded counts and Clear. It filters only the loaded journal, up to50 recent records, without reading newer records or sending/retrying anything. Success still means an HTTP success response, not event processing. Explicit refresh retains the status; visiting a webhook resets it.

Diagnostic preview history now uses bounded failure guidance with its admin-access prerequisite instead of raw exception text. Refresh suppresses pending duplicate reads and captured handlers after leaving the screen. Existing stale-project guards and diagnostic-only/no-apply scope remain unchanged.

Linked identities now rejects stale or destroyed UI handlers and choices absent from the current successfully loaded identity list. Duplicate pending reads are suppressed. Valid explicit password-confirmed unlink and its session/API-token caveats remain unchanged; server ownership and password checks still enforce access.

Identity linking now refuses captured start handlers after leaving the screen or while configuration is pending. SAML also rechecks the screen lifecycle after its asynchronous digest, before submitting a link-start request. This does not cancel already-submitted requests or undo a validated identity link.

Identity linking now offers Retry provider configuration after a configuration read fails. It rereads that provider's configuration without replaying a password or link-start request. Pending reads cannot duplicate; leaving the screen ignores late results. Disabled providers remain distinct from read failures. Link-start errors do not offer this configuration retry.

Linked identities now offers Refresh linked identities on loaded, empty and failed reads. Refresh clears the unlink confirmation and password before reading the current list, as the page states. It cannot run during a pending read or unlink and does not unlink any identity. Failed reads do not retain stale actionable rows.

Login now refuses duplicate or competing sign-in handlers while a request is pending and captured handlers after leaving the screen. Late responses cannot replace the browser session or write provider handoff state after leaving; SAML also rechecks after its asynchronous digest. Leaving does not cancel or undo already-submitted server requests. Password and second-factor drafts are cleared when the screen is destroyed.

Login now checks OIDC and SAML configuration independently. A failed check shows a bounded provider-specific error and Retry configuration action instead of silently hiding the choice. Retry reads only that provider and keeps the password form draft; it never starts sign-in. Password login remains available while provider checks are pending or unavailable. A successfully read disabled provider is not shown as a read failure.

Single sign-on callbacks now ignore blank second-factor submissions before consuming the one-use pending sign-in. Back to sign-in cannot run while verification is pending or after the screen has been destroyed, matching its disabled state. Valid idle Back still returns to login. Leaving the screen does not cancel or undo submitted verification requests.

Diagnostic preview history now has local search across loaded branch, locale, caller SHA and fingerprint, with shown/loaded counts, no-match guidance and Clear. Matching is a trimmed, literal, case-insensitive substring. Refresh retains search; visiting another project resets it. Search does not fetch newer records, verify caller labels or apply changes. Records remain diagnostics, not completed syncs or accepted baselines.

Loaded webhook delivery journals support local event-name search combined with the
recorded-status filter. Search matches only the up to 50 loaded event names; it
does not fetch older deliveries or confirm receiver processing.

Loaded webhook journals can download a versioned JSON file of all loaded records,
regardless of search/status filters. It includes project/webhook scope, record IDs
and displayed delivery metadata, not payloads, private API errors or signing secrets.
A pending/failed/unread journal cannot be downloaded; a successful empty read can.
This does not fetch older records, newer server changes, replay deliveries or share
the file. Treat the file as private project metadata.

Diagnostic preview history can download a versioned project-scoped JSON snapshot of
all loaded records regardless of search, not older history or newer server changes.
The metadata whitelist includes IDs, caller branch/locale/SHA labels, fingerprints,
timestamps and counts, not translation text. Explicit false verification/apply flags
keep caller diagnostics distinct from verified remote sources, completed syncs and
accepted baselines. Pending/failed/unread/departed views cannot download old records;
a successful empty read can. Downloading does not share the private metadata file.

An unconfirmed snapshot capture pauses both capture and restore for the current
visit. Your label stays editable; inspect the list and successfully refresh snapshots
before deciding whether to capture again. A failed list read keeps the pause, and a
read begun before or during capture cannot clear a later unknown outcome. This does
not cancel submitted requests, guarantee exactly-once capture, or persist the pause
across reloads/devices. No capture or restore is automatically replayed.

Unconfirmed project creation pauses another create in the current visit. Name,
slug and locales stay editable; check the project list and successfully refresh it
before deciding to submit again. Failed reads keep the pause; reads begun before
or during create cannot clear a later unknown result. Independent two-factor work
and errors remain available. This does not replay creation, cancel submitted work,
guarantee exactly-once creation or persist the pause across reloads/devices.

Unconfirmed glossary term creation pauses Add term until a successful current
list read. Term, notes and do-not-translate stay editable and kept. Copy local
translation drafts before refresh, then inspect the list before adding again.
Existing row save/delete remain independent. This pause is visit-local, not
persistent request deduplication. See [review0447](docs/reviews/0447-glossary-create-unknown.md).

Unconfirmed task creation pauses Create task until explicit Read all tasks recovery.
That read clears assignee/status filters and search so a committed task is not hidden;
the whole new-task form stays editable and kept. Ordinary filtered/unfiltered reads
cannot clear this visit-local pause. Existing row work remains independent. See
[review0448](docs/reviews/0448-tasks-create-unknown.md).

Activity can download metadata from currently loaded filtered pages as JSON, with
project/filter scope and a has-more indicator. It does not fetch complete history,
include raw event detail/actor emails, share the file or prove an action succeeded.
Exports are paused during reads/errors and key-search debounce. See
[review0449](docs/reviews/0449-activity-download.md).

Tasks can download metadata from all loaded tasks under current assignee/status
filters as JSON, regardless of local title search. Descriptions, emails and creator
details are excluded. Export pauses during reads/errors/mutations and unknown
outcomes. This local file is not shared and does not prove task outcomes. See
[review0450](docs/reviews/0450-tasks-download.md).

Retained OTA inspection can download all loaded locale values as JSON, regardless
of local search/page, with publication context and explicit unpinned identity for
legacy links. Includes private translation content, not live editor changes; no
sharing, publishing or client-delivery claim. Loading/error/departed guards apply.
[review0451](docs/reviews/0451-ota-bundle-download.md).

Glossary can download a local draft JSON backup of all loaded terms/translations
and the new-term form, regardless of search. Private content and unconfirmed
save/delete/create outcomes are explicit; this is reference text, not an import
or proof of server state. Pending/read-error/departed guards apply. Narrow screens
use stacked labeled rows with readable translation inputs.
[review0452](docs/reviews/0452-glossary-draft-download.md).

Snapshots can download an inventory of all loaded metadata regardless of label
search: IDs, private labels, counts, time and automatic flag. No snapshot bodies,
keys or translation values. The JSON is not restorable and does not confirm a
capture/restore; pending, failed, uncertain and departed states block download.
[review0453](docs/reviews/0453-snapshots-download.md).

Glossary rows show "Unsaved local text" when translation values differ from their
loaded/confirmed comparison. Exact revert or confirmed save clears it; saving and
unconfirmed states stay distinct. Later local edits survive in-flight save results,
and the comparison advances only when no newer list owns it. No extra requests.
[review0454](docs/reviews/0454-glossary-local-text.md).

Changed glossary rows offer an explicit local-text reset with inline Keep/Discard
confirmation. It restores that row's last loaded/confirmed translation map in the
page only, not newer server values or server undo. Stale/pending/unknown/departed
handlers refuse reset; copy/download the draft first if needed.
[review0455](docs/reviews/0455-glossary-reset-local.md).

Filter loaded QA findings by a specific plural form or any plural form. This
combines with local search and issue type without rerunning checks. Clearing all
local filters keeps the current branch, locale and loaded report. The JSON
download still includes all loaded findings.

QA findings support local literal key, locale and detail search. Search ignores
case and recognizes equivalent Unicode spellings without erasing accents.
Search combines with the issue-type filter. Shown/loaded counts and no-match guidance
stay distinct from rerunning checks. Download still includes all loaded findings
regardless of local filters, not newer server changes or editor drafts. Empty
feedback wraps on narrow screens. Open the selected QA branch in Editor without
loading main first. The Editor QA link runs checks on the selected branch.
If a linked branch was removed, neither page silently falls back to main.
A QA finding link also identifies its key and locale, so the editor can jump
to the exact translation cell without putting it in edit mode. It does not
select another row or locale if the linked one is absent. Category-specific
findings can jump directly to that plural form. For a target locale the server
recognizes, QA skips source categories that locale does not use. It does not
require extra categories absent from the source. When some plural forms have
been saved, QA checks them even if the `other` form is blank. If only a
non-`other` source form has text, QA still reports that missing form for
target locales that use it. A key's length limit also applies to each saved
target form, even when the source has no matching form.
[review0456](docs/reviews/0456-qa-search.md).

Reports can separately download loaded whole-project usage/task dashboard figures
as JSON, with each captured window/cutoff and a separate-read warning. Includes
private actor/assignee names/IDs, not task descriptions, translation values or
branch reports. Either pending/failed/missing dashboard or departure blocks export;
branch read failures stay independent. No refresh, sharing or newer-state claim.
[review0457](docs/reviews/0457-reports-project-download.md).

Snapshots can filter loaded metadata by recorded manual/automatic kind, combined
with label search. Filtered-empty guidance and Clear controls do not read/change
the project or clear capture/restore uncertainty. Refresh retains kind, project
visit resets it; inventory download still includes every loaded snapshot.
[review0458](docs/reviews/0458-snapshots-kind.md).

Retained OTA inspection can filter exact empty/non-empty published values, combined
with literal key/value search. Whitespace is non-empty; this does not find missing
keys or run live QA. Filter changes reset paging, refresh retains filter and route
visits reset it. Download still includes all loaded retained locale values.
[review0459](docs/reviews/0459-ota-value-filter.md).

Diagnostic history can filter loaded records by recorded conflict/manual-review
counts, combined with literal metadata search. These caller-file counts do not
identify current project problems or verified remote state. Refresh retains the
filter, project visits reset it; download still includes every loaded record
regardless of search/attention. No read, apply or sync action from filtering.
[review0460](docs/reviews/0460-sync-history-attention.md).

Tasks can separately download the current local new-task form as JSON, including
description and selected IDs, even after an unconfirmed creation or failed list
read. Pending creation blocks backup. The file preserves uncertainty and does
not import, create, retry, verify choices or confirm server state. Private form
text stays local; loaded-task metadata export remains separate.
[review0461](docs/reviews/0461-tasks-draft-download.md).

The new-task form now explains when it contains local text or choices that are
not automatically saved/restored. Pending creation instead distinguishes current
editable fields from submitted data; uncertain creation stays unconfirmed with
check-before-create guidance. Downloading a backup does not clear the draft or
create a task. No storage, request or navigation behavior changed.
[review0462](docs/reviews/0462-tasks-local-draft.md).

Glossary new-term form feedback now distinguishes local text/choices from pending
or unconfirmed creation. Normal guidance names no automatic save/restoration and
suggests copying or downloading the local glossary draft when available. Pending
add distinguishes current edited fields from submitted data; unconfirmed add
still requires checking the glossary before adding again. Loaded-row translation
draft feedback and save behavior stay separate.
[review0463](docs/reviews/0463-glossary-new-term-draft.md).

The new-project form now explains local name/slug/locale text is not automatically
saved/restored. Pending creation distinguishes current editable fields from the
submitted project; unconfirmed creation still requires checking/refreshing the
project list before another create. Copying the form does not create a project.
Two-factor fields and loaded projects are separate from this local form feedback.
[review0464](docs/reviews/0464-projects-local-draft.md).


The new-project form can download a separate local JSON backup of exact raw name,
slug and locale text, including an explicit unconfirmed-creation flag. It excludes
loaded projects and all security fields. This is not importable and does not
create, retry or confirm a project. Pending creation and departed pages refuse;
failed project/security reads do not prevent copying local text. Download feedback
is tied to the current form and does not claim the file was saved or shared. See
[review0465](docs/reviews/0465-projects-draft-download.md).


Discard local new-project form uses an inline Keep/Discard confirmation for the
exact current name/slug/locale text. Copy or download first to keep it; there is
no local undo. It does not delete a project, change security settings or resolve
uncertain creation. Pending creation and stale/departed confirmation refuse.
See [review0466](docs/reviews/0466-projects-draft-reset.md).


Discard local new-task form uses an inline Keep/Discard confirmation for current
project text and choices, including selected IDs and lock choice. Download/copy
first to keep them; no local undo. It does not delete a task, change assignment or
remove server locks. Unknown changes remain unconfirmed. Pending creation and
stale/project/departed confirmation refuse. See
[review0467](docs/reviews/0467-tasks-draft-reset.md).


Discard local new-term form confirms the exact current glossary term, notes and
do-not-translate choice. Copy/download first; no local undo. Loaded translation
drafts and server terms stay untouched, including uncertain outcomes. Pointer
reset controls preserve a focused translation input to avoid triggering blur
save. Pending/stale/project/departed confirmation refuses. See
[review0468](docs/reviews/0468-glossary-new-term-reset.md).


Editing any local project/task/new-term form field cancels its pending discard
confirmation, even after reverting to the exact prior value. A fresh discard
requires a fresh prompt. Obsolete discard feedback does not return after a new
draft is edited and emptied. See
[review0469](docs/reviews/0469-form-reset-edit-revert.md).

Editing the local new-project or new-task form also clears its old backup-request
or backup-failure notice, even after an exact revert. A fresh explicit download
shows current feedback. This does not change backup contents, saving/sharing
claims, creation uncertainty or independent project security inputs. See
[review0470](docs/reviews/0470-form-backup-edit-revert.md).

The glossary new-term form has a separate local JSON download of raw term, notes,
do-not-translate choice and explicit creation uncertainty. It works independently
of glossary reads and row saves, but not while adding a term. It excludes loaded
terms and translations, does not add/retry/import/confirm anything, and does not
share the file. Existing all-loaded glossary draft download remains separate. See
[review0471](docs/reviews/0471-glossary-new-term-download.md).

The new-task form keeps retained assignee and lockable-key selections visible
when current option reads omit them. Generic unavailable labels do not verify
availability or permission; review or clear them before creating. Fresh options
restore real labels, and the local form download keeps exact unverified IDs.
No task/assignment/lock behavior changes. See
[review0472](docs/reviews/0472-tasks-retained-options.md).

Glossary attention buttons filter loaded rows to recorded unconfirmed save or
delete outcomes, intersecting text search. They do not read/retry/recover server
state or discard hidden local text. All loaded terms restores the full view;
explicit refresh owns recovery. Combined glossary JSON still includes all loaded
rows regardless of both filters. Hiding a focused changed row does not autosave
it; visible ordinary blur keeps autosave. See
[review0473](docs/reviews/0473-glossary-attention.md).

Reports can find locale codes in loaded branch progress and quality rows using
trimmed, literal, case-insensitive search. Shown/loaded counts and no-match
guidance distinguish the local view from full totals. Workflow columns, usage,
tasks and complete JSON downloads remain unchanged. Refresh/branch change keeps
the query; project change clears it. See
[review0474](docs/reviews/0474-reports-locale-search.md).

Loaded task rows retain selected assignment and predecessor IDs when independent
options or server task filters omit them. Short fallback labels and a row notice
explain loaded versus currently available choices. Nothing is silently cleared
or verified; refresh/retry reads to check newer state. Explicit changes still use
the existing guarded API route. See
[review0475](docs/reviews/0475-tasks-row-retained.md).

An open healthy screenshot pane can refresh its selected key's current list and
image bytes without reloading translations or discarding local values. Pointer
refresh does not trigger translation blur autosave. Duplicate/pending/uncertain
or departed refreshes are refused; errors and unconfirmed changes keep their
separate recovery routes. See
[review0476](docs/reviews/0476-editor-shots-refresh.md).

An open healthy comment thread can refresh without reloading translations or
posting/deleting anything. Comment text and locale stay; a reply target missing
from the fresh thread is cleared. Focused pointer refresh does not blur-autosave
a translation. Mobile comment text uses the full form width. Pending/uncertain
and failed states keep their separate recovery routes. See
[review0477](docs/reviews/0477-editor-comments-refresh.md).

An open healthy translation-history pane can read newer saved history without
reloading translations or discarding local values. Pointer refresh does not
blur-autosave a translation. Separate locale reads return at most50 newest
combined changes, not a snapshot or complete history; nothing is restored.
Pending/failed/key-uncertain and departed states retain their existing guards
and recovery. See [review0478](docs/reviews/0478-editor-history-refresh.md).

A settled translation-memory selection can refresh the same empty target's
suggestions, including after a no-match result. The lookup uses current local
source text and locale, returns at most three suggestions and never applies or
saves one. Pointer refresh keeps focus without blur autosave. Pending, stale,
uncertain or departed selections refuse; failed reads keep existing retry.
See [review0479](docs/reviews/0479-editor-tm-refresh.md).

An unconfirmed tag write now pauses that key's tag editor and captured save
handlers until current keys are read. Review retained values opens existing
read-only grid recovery without reading, saving or discarding translations;
copy local values before explicitly retrying the key read. Failed reads keep
the grid paused. See [review0480](docs/reviews/0480-editor-tags-unknown.md).

Unconfirmed empty-branch creation pauses further creates until a successful
current branch-list read. Check current branches reads only branch options,
keeps local branch/translation drafts and does not replay creation or switch
branches. Failed reads keep creation paused; older reads cannot clear a newer
unknown outcome. See [review0481](docs/reviews/0481-editor-branch-unknown.md).

Unconfirmed key creation pauses new creates until a fresh unfiltered key read
on the original creation branch succeeds. Review retained values opens local
copy-before-reload recovery without reading, saving or discarding translations.
Other-branch, filtered, failed or older reads cannot clear the pause. A read
never retries creation or proves a missing key was never created. See
[review0482](docs/reviews/0482-editor-key-unknown.md).

### Unconfirmed locale addition

An unconfirmed locale addition now pauses another addition, including captured
form handlers. "Check current locale codes" reads project metadata only. A failed
read keeps the pause; a fresh successful read shows a separate last-checked code
receipt and permits another deliberate addition. It does not replay the request,
replace editor columns or local translations, or confirm which request added a
locale. Newer locale-code text is kept. See
[review0483](docs/reviews/0483-editor-locale-unknown.md).

### Recover from an unconfirmed key deletion

An unconfirmed deletion now offers "Review retained values before reload" above
the grid. This keeps local translation values and makes the grid read-only,
without reading, saving or retrying deletion. Copy the retained values before
explicitly retrying the key read, which replaces translations with server values.
Failed reads keep the grid paused. A successful read shows current keys, not
proof of which request deleted a missing key. See
[review0484](docs/reviews/0484-editor-key-delete-recovery.md).

### Comment recovery reads keep local translations

"Check current comments" and "Retry comments" now keep a focused translation
input from autosaving on pointer click. Both use guarded selected-key recovery:
no duplicate read while pending, no read during a comment mutation or unavailable
key grid, and no replay of the comment change. Local comment text and locale stay
in the page; a successful current read clears the mutation pause. See
[review0485](docs/reviews/0485-editor-comments-read-recovery.md).

### Screenshot recovery reads keep local translations

"Check current screenshots" and "Retry screenshots" now keep focused translation
inputs from autosaving on pointer click. Guarded recovery reads only the selected
key's current screenshot list and image bytes, without repeating the unknown
change or reloading translations. Pending duplicate reads refuse. These separate
reads are not one database snapshot. See
[review0486](docs/reviews/0486-editor-shots-read-recovery.md).

Failed translation-history retry now keeps a focused local translation from
blur-autosaving. The guarded retry reads only saved history for the selected
loaded key, retains local values and refuses pending or unavailable state.
Separate locale reads still show at most 50 newest returned changes, not complete
history or one database snapshot. See
[review0487](docs/reviews/0487-editor-history-read-recovery.md).

Failed translation-memory retry now shares the current empty-target safety checks
and keeps target focus. It refuses pending or unavailable state and reads saved
memory without applying or saving a suggestion. See
[review0488](docs/reviews/0488-editor-tm-read-recovery.md).

Opening or closing a key's translation history now keeps a focused local draft
from blur-autosaving. The guarded toggle reads saved history only on open, closes
without a request and fences late history responses after close. See
[review0489](docs/reviews/0489-editor-history-toggle.md).

Opening or closing comments now keeps a focused translation draft from
blur-autosaving. The guarded toggle reads only the thread on open and fences
late results after close. Existing comment-draft reset-on-open is unchanged.
See [review0490](docs/reviews/0490-editor-comments-toggle.md).

Opening or closing screenshots now keeps a focused translation draft from
blur-autosaving. The guarded toggle reads only the screenshot list and image
bytes on open; close revokes image URLs without requests and fences late reads.
See [review0491](docs/reviews/0491-editor-shots-toggle.md).

File, all-locale bundle and translation-memory exports now keep a focused local
translation from blur-autosaving before the download. They read saved bytes
without saving the draft. See
[review0492](docs/reviews/0492-editor-export-focus.md).

Retrying a failed editor branch list now keeps a focused local translation from
blur-autosaving. The explicit guarded retry reads branches only, without creating
a branch, switching branches or reloading keys. See
[review0493](docs/reviews/0493-editor-branches-retry-focus.md).

Reviewing retained values after an unconfirmed cell save no longer blur-saves
another focused local translation. The guarded preparation makes no requests
and keeps both drafts available to copy before explicit reload. See
[review0494](docs/reviews/0494-editor-save-recovery-focus.md).

Focused comment reply/cancel change only the local reply target and retain the
translation, comment draft and scope without requests or translation autosave.
Both refuse unavailable current-thread/key state; reply requires a current root.
See [review0495](docs/reviews/0495-editor-comment-reply-focus.md).

Opening tags now keeps a focused translation local without blur-autosave, uses
current loaded metadata and preserves an already-open tag draft. Mobile tag
editing wraps without clipping nearby controls. Editing the tag input still
saves on blur or Enter. See [review0496](docs/reviews/0496-editor-tags-open-focus.md).

Cancel tags discards the current local tag edit without saving. Pointer cancel
keeps loaded tags and local translation values; another tag editor cannot replace
an active draft. Submitted tag writes still use their existing pending/unknown
result handling. See [review0497](docs/reviews/0497-editor-tags-cancel.md).

Press Escape in the focused tag field to cancel without blur-saving. The cancel
button names the shortcut; Enter or leaving the field still saves as before.
Desktop key controls wrap without covering translation columns. See
[review0498](docs/reviews/0498-editor-tags-escape.md).

The paused editor can download the retained grid as a local JSON backup before
retry. It includes plural forms, but is not confirmed saved data, a complete
project export or an import file. No data is uploaded; check the downloaded file
before reloading. See [review0499](docs/reviews/0499-editor-retained-download.md).

Find saved text opens a separate read-only page from the editor toolbar. Search
one branch and locale for a literal, case-insensitive substring in saved base
values. It does not search plural-form text, key names or unsaved local drafts.
Scope or query edits clear previous results; search again explicitly. See
[review0500](docs/reviews/0500-saved-search.md).

Saved-text search offers Contains text or Whole value. Both are literal and
case-insensitive. Whole value keeps spaces significant and excludes longer
values. Changing match mode clears results before another manual search. See
[review0501](docs/reviews/0501-saved-search-exact.md).

Saved-text matches include the loaded saved source-language base value beside the
matched locale when they differ. Missing source rows and empty saved values have
separate labels. This uses the same key-list response, adds no requests or writes,
and stacks on narrow screens. Project metadata and key values are separate reads,
not a synchronized snapshot. See
[review0502](docs/reviews/0502-saved-search-source.md).

Find saved text can also filter by the matching locale's saved status, including
loaded project custom statuses. Any status keeps the previous search behavior.
Changing the status clears results; run the search explicitly. This does not
change translation status. See
[review0503](docs/reviews/0503-saved-search-status.md).

Find saved text accepts an optional exact key tag. Tag membership is case-sensitive,
spaces are significant, and blank means any tag. This combines with saved text,
status, branch and locale without changing any tags or translations. Tag edits
clear previous results before another manual search. See
[review0504](docs/reviews/0504-saved-search-tag.md).

Loaded saved-text matches can be downloaded as a local JSON report with the query
scope and loaded source/matched values. This is not a complete project export,
import file, plural-form report or newer server snapshot. It can contain private
translation text. No data is uploaded or shared, and the download notice does not
confirm the browser saved the file. See
[review0505](docs/reviews/0505-saved-search-download.md).

### Loaded saved-text result status (continuation440)

Each matched value shows its loaded saved status for the selected locale, not
its source locale's status. Missing status is labeled unavailable. The label
is not live review confirmation: explicit Search saved values loads later
server changes. This uses the same existing read, makes no writes, and does
not change the loaded-match JSON report schema. Desktop and390px evidence,
five review perspectives and staged verification chronology are in
[review0506](docs/reviews/0506-saved-search-row-status.md).

Saved-text search has a local Clear search filters action. It resets text,
status, tag and match mode while retaining the selected branch and locale.
Loaded results and download feedback clear, including a pending read's late
response. No automatic search or translation change occurs. See
[review0507](docs/reviews/0507-saved-search-clear.md).

Manual saved-text search now lands keyboard focus on the rendered result count
(including empty success) or fixed error. Clear search filters returns to text.
Late prior-scope responses and departure cannot restore obsolete focus. No extra
read or translation change. Actual Enter-key and focus evidence is in
[review0508](docs/reviews/0508-saved-search-focus.md).

Saved-text results show each key's loaded description as context above the source
and matched value. Literal multiline text is preserved; empty and unavailable
descriptions have different labels. Descriptions are not searched, can differ
from newer server changes, and are not added to the loaded-match JSON report.
No extra request or write. See [review0509](docs/reviews/0509-saved-search-description.md).

Saved-text search now keeps a concise scope visible and puts its full unchanged
rules inside a native "Search rules and loaded context" disclosure. Enter and
Space open or close it without requerying or changing loaded results. The initial
390px view includes the Search action; expanded help can still require scrolling.
See [review0510](docs/reviews/0510-saved-search-help.md).

Each saved-text result has Copy matched value. It copies only that exact loaded
matched text, not source, description or status, and makes no API request or write.
Clipboard permission/support depends on the browser; failure offers manual copy.
The text may be private. Clearing results or leaving cannot cancel a started copy
or clear the clipboard. Pending copies are serialized in the current page; stale
feedback is cleared on scope changes. See [review0511](docs/reviews/0511-saved-search-copy.md).


Saved-text results show loaded key tags from the same existing response, as
literal text. Empty and unavailable tags have different labels. These tags may
differ from newer server changes and only filter through the existing exact
key tag field. No extra request or write; JSON download and matched-value copy
projections are unchanged. See
[review0512](docs/reviews/0512-saved-search-tags-context.md).


A pending saved-text search can be canceled without losing its scope or filters.
Cancel search returns focus to text and ignores late replies. It stops waiting
in this page, not necessarily the network request; another search is explicit.
No translations change. See [review0513](docs/reviews/0513-saved-search-cancel.md).


Saved-text results can be narrowed locally by key name, without running another
server search. The literal case-insensitive filter keeps spaces, shows visible
versus loaded counts, and resets on a new saved-value search or scope change.
Downloads still include all loaded matches regardless of this local filter.
See [review0514](docs/reviews/0514-saved-search-loaded-key.md).


Saved-text results show loaded key-wide comment and screenshot counts from the
same response, without loading their contents or making another request. Zero
and unavailable counts are distinct. Counts are not matching-locale totals or
a live server snapshot; search again explicitly to refresh them. See
[review0515](docs/reviews/0515-saved-search-context-counts.md).


Clear key-name filter returns keyboard focus to the local key-name input.
Escape in that input does the same, restoring all loaded matches without
re-running the saved-value search or changing its scope. See
[review0516](docs/reviews/0516-saved-search-loaded-key-clear.md).


Whole value search accepts nonempty whitespace-only text; Contains text still
needs a non-whitespace character, and an empty query cannot search. Loaded
whitespace-only matched values have an explicit code-unit count label; copying
and JSON reports keep the exact text. See
[review0517](docs/reviews/0517-saved-search-whitespace.md).


The editor's Find saved text link carries its current branch into fresh search
options. Unknown or empty linked branches require an explicit branch choice;
main is not silently substituted. Locale still starts at the project base locale.
This does not preserve unsaved editor drafts or restore editor scope on return.
See [review0518](docs/reviews/0518-saved-search-linked-branch.md).


Find saved text is a guarded editor action. It is unavailable while local
translation drafts, pending translation work or unconfirmed translation results
remain. Save drafts and wait, or copy retained values before choosing reload.
It does not save or retry for you, preserve drafts on other navigation, or guard
browser close/reload. See [review0519](docs/reviews/0519-editor-search-departure.md).


The editor branch picker also blocks changes while local translation drafts,
pending saves/reviews or unconfirmed translation results remain. Save and wait,
or copy retained values before choosing reload. Clean branch reads can still
supersede an earlier read. Other navigation and key filters are not protected
by this control. See [review0520](docs/reviews/0520-editor-branch-drafts.md).


Key-name, tag and review-status filters also pause while local translation
drafts, pending saves/reviews or unconfirmed results remain. Save and wait,
or copy retained values before an explicit reload. Clean filters still debounce
and retain the current branch. No automatic save, retry or draft storage.
See [review0521](docs/reviews/0521-editor-filter-drafts.md).


Loaded saved-search reports use schema version 2 and also include matching-locale
saved status, key description/tags and key-wide comment/screenshot counts.
Null means unavailable, not empty or zero. These are the loaded results, not
newer server changes; comment/screenshot contents are not included. All loaded
matches are downloaded regardless of the local key-name filter. No extra read
or upload/share. See [review0522](docs/reviews/0522-saved-search-report-context.md).


The editor's local grid backup is also available before a failed key read while
translation drafts, pending saves/reviews or unconfirmed results remain. Expand
"Copy or download local grid values before leaving or reloading" to copy text or
request JSON. It does not save, wait for pending work, upload, share or restore
anything. Check the file before leaving; it is unverified current-grid text,
not all project keys or an import file. See
[review0523](docs/reviews/0523-editor-local-backup.md).

Local grid backup JSON schema2 also records `loadedGridScope`: the project,
branch and effective key filters of the last successful grid read. A failed read
keeps that scope with the retained grid even when toolbar choices differ. Null
means scope unavailable. Adjacent guidance distinguishes read scope from local
value save confirmation. No additional read, import/restore or upload. Evidence:
[review0524](docs/reviews/0524-editor-backup-loaded-scope.md).

Use "Hide editor tools" above the translation toolbar to leave more room for the
grid. "Show editor tools" restores the same controls and form values. Tools start
expanded each visit. Pending work can still finish, and tool-specific feedback
is hidden until you reopen it. This does not save, discard or cancel work.
[review0525](docs/reviews/0525-editor-tools-visibility.md).

With editor tools hidden, a compact line keeps the last successful grid-read
branch and effective filters visible. It can differ from current toolbar choices
after a failed read. This is read scope, not confirmation that local values were
saved. Unavailable scope is explicit. [review0526](docs/reviews/0526-collapsed-grid-read-scope.md).

Open "Key description" under a key name in the translation grid to read its
loaded guidance. Multiline text is literal and wraps on narrow screens. Empty
descriptions have no control. This does not fetch newer context or edit metadata;
reloading keys replaces the grid and can discard local work.
[review0527](docs/reviews/0527-editor-key-description.md).

461 verification: all 154 browser suites first RC0, 1697 assertions/zero FAIL;
full web/API units and builds RC0 (web unit actual, API unit cached, final builds
cached after initial actual web build). API and isolated sync/native stages,
config/docs/reaper checks RC0. See review0527 for focused negative discriminator,
staged chronology and retained external acceptance limits.

### Optional new-key description
New-key form accepts optional literal multiline context (up to2,000 characters)
through the existing create endpoint. Confirmation clears only an unchanged
name/description pair; newer edits and unconfirmed results remain local. Not an
existing-description editor or autosave. [Review0528](docs/reviews/0528-new-key-description.md).

462 verification:155 browser suites finalRC0/1707PASS/zeroFAIL,154first-pass;
098third-pass after documented TIME_WAIT port collision, failed logs preserved.
Final current-source web1563/153 actual/API265/31 cached units and web actual/API
cached buildsRC0. Review0528 records native compatibility fix and staged/source
chronology; no external acceptance promotion.

### Glossary reset verification
The glossary new-term reset browser harness now fails closed on incomplete
startup/cleanup, with a real occupied PostgreSQL-port negative probe and unchanged
healthy12-check browser flow. This is a bounded harness fix, not a claim about
all legacy suites. [Review0529](docs/reviews/0529-glossary-reset-harness.md).

### Loaded length guidance
Translation editor shows local base/plural UTF-16 code-unit counts against an
available loaded key limit. Advisory only, no truncation/save blocker or fresh QA
confirmation. [Review0530](docs/reviews/0530-editor-length-guidance.md).

New-key form can submit an optional maximum length through the existing API.
Blank means no limit; whole digits1..2147483647, UTF-16 code units checked by QA,
not a typing/save blocker or existing-key edit. [Review0531](docs/reviews/0531-new-key-maximum-length.md).

New-key form also offers a plural-key checkbox. Unchecked keeps a plain key;
checked creates locale-specific plural form inputs through the existing API.
No existing-key conversion or automatic translation. [Review0532](docs/reviews/0532-new-plural-key.md).

New-key names are checked locally against existing API syntax: 1-200 ASCII
letters, digits, dot, dash or underscore. Invalid text stays editable and is not
sent or rewritten; server/unknown-result recovery is unchanged.
[Review0533](docs/reviews/0533-new-key-name-validation.md).

Locale addition checks the existing API code syntax locally before sending.
Invalid raw text stays editable; existing leading/trailing whitespace trim on
submit is explicit. Longer segmented codes are no longer truncated at10 characters.
This is not a language registry or availability check. [Review0534](docs/reviews/0534-locale-code-validation.md).

New empty-branch names are checked against existing backend syntax before sending.
Invalid raw names stay editable instead of being truncated; existing outer trim
on submit is explicit. Branches still start empty, not copies. [Review0535](docs/reviews/0535-branch-name-validation.md).

Tag editing checks the existing outgoing20-entry/40-character API limits locally.
Invalid comma-separated drafts stay editable on Enter or blur, without a request
or unknown-result pause. Existing trim/empty filtering, server deduplication and
Cancel remain unchanged. [Review0536](docs/reviews/0536-tag-draft-validation.md).

Comment posting checks trimmed nonempty/2,000-character API limits locally without
native UTF-16 truncation. Invalid raw text, reply and language scope stay editable;
valid failures still pause. [Review0537](docs/reviews/0537-comment-draft-validation.md).

Optional new-key descriptions use the existing API's 2,000-character count without
native UTF-16 truncation. Exact whitespace is kept; invalid raw context stays
editable with correction guidance. [Review0538](docs/reviews/0538-key-description-api-count.md).

Screenshot files larger than 2,097,152 bytes are rejected locally without an
upload or unknown-result pause. Choose a smaller file to try again; size alone
does not confirm a valid image. [Review0539](docs/reviews/0539-screenshot-size-preflight.md).

New glossary terms check the existing trimmed term200/notes1000 API limits before
sending, without native UTF-16 truncation. Invalid raw text and do-not-translate
choice stay editable. [Review0540](docs/reviews/0540-glossary-create-validation.md).

New-task title/description limits match the existing trimmed API counts without
native title truncation. Invalid text and other form choices stay local; dates,
IDs and locks still need server validation. [Review0541](docs/reviews/0541-task-create-text-validation.md).

New-project forms check raw name count, the existing slug pattern and at least
one parsed locale entry before sending. No locale-syntax or availability check;
raw name and slug stay unchanged. [Review0542](docs/reviews/0542-project-create-validation.md).

Manual snapshot labels use the existing trimmed 200-character API count without
native UTF-16 truncation. Invalid labels stay local without a capture or restore.
[Review0543](docs/reviews/0543-snapshot-label-validation.md).

Settings add-locale now uses the same API syntax check as the editor without the
old10-character truncation. Invalid raw codes stay local; valid success still
refreshes Settings. [Review0544](docs/reviews/0544-settings-locale-code-validation.md).

Settings custom-status names are checked against the existing service syntax and
reserved base names after the existing trim/uppercase transform. Invalid full
input stays local. [Review0545](docs/reviews/0545-settings-status-validation.md).

Settings General checks raw name120/description2000 API counts before saving.
Invalid full text stays local; empty update text and whitespace follow the existing
API. [Review0546](docs/reviews/0546-settings-general-validation.md).

Settings new-group names now get local nonempty/max100 API-count checks after
existing outer trim. Invalid full name, role and locale choices stay local with
linked correction guidance. Valid creation and team-wide permission semantics
are unchanged. See [review0547](docs/reviews/0547-settings-group-validation.md).

Automation task-title/notification-message preflight now matches the API's raw
200 UTF-16-unit/nonblank checks. Full invalid templates and rule choices stay local;
no native message truncation. Only the active template is checked, not permission,
provider/locale validity or delivery. Existing valid effects are unchanged.
[Review0548](docs/reviews/0548-settings-rule-payload-validation.md).

Settings embed-origin preflight now checks the new trimmed candidate against the
API's canonical http(s) bare-origin syntax before saving. Full invalid text stays
local; no silent repair. This is not site ownership/trust/permission validation or
a change to existing embedding effects. [Review0549](docs/reviews/0549-settings-origin-validation.md).

Automation rule names now get local max120 API-count checks after existing outer
trim. Full invalid names and choices stay local, alongside the active-template
checks. Empty names remain API-valid; valid rule effects are unchanged.
[Review0550](docs/reviews/0550-settings-rule-name-validation.md).

Settings pseudo-provider names now get trimmed max120 API-count preflight, keeping
full invalid text/type local with correction. Empty names remain API-valid;
existing create/list/selection behavior stays the same. This adds no external MT
engine or translation run. [Review0551](docs/reviews/0551-settings-mt-name-validation.md).

Automation Add now preserves the whole draft if any field changes while its
POST is pending. A receipt distinguishes the saved submitted rule from the newer
unsaved draft; no automatic second submission. Unchanged successful drafts still
clear as before. [Review0552](docs/reviews/0552-settings-rule-pending-draft.md).

Pseudo-provider Add keeps a newer name/type draft when an earlier POST succeeds,
with an explicit added-submission/unadded-draft receipt. No automatic second Add
or pretranslation run. Existing unchanged clear and selection behavior remain.
[Review0553](docs/reviews/0553-settings-mt-pending-draft.md).

New-group Add preserves the whole newer name/role/locales draft when an earlier
POST succeeds. A receipt separates created submitted group from uncreated newer
draft, with role/locale review before another Add. No automatic second submit or
membership change. [Review0554](docs/reviews/0554-settings-group-pending-draft.md).

New-locale Add keeps a newer raw code edited during an earlier POST, with an
added-submission/unadded-draft receipt. Invalid newer text stays local and needs
correction before another explicit Add. No auto submit or registry claim.
[Review0555](docs/reviews/0555-settings-locale-pending-draft.md).

New custom-status Add keeps newer raw text edited while an earlier PATCH runs,
with a saved-submission/unsaved-draft receipt. Existing syntax and loaded-array
update semantics stay unchanged; no auto submit or server-merge claim.
[Review0556](docs/reviews/0556-settings-status-pending-draft.md).

Embed-origin Add keeps a newer raw draft edited during an earlier PATCH, with a
saved-submission/unsaved-draft receipt. Existing canonical-origin and loaded-array
checks remain; no automatic second update or site-trust claim.
[Review0557](docs/reviews/0557-settings-origin-pending-draft.md).

Member Add preserves the whole newer email/role/locales draft when an earlier
POST succeeds. A saved-membership/unsaved-draft receipt prompts grant review
before another explicit Add. Existing team membership upsert behavior stays the
same; no automatic second POST. [Review0558](docs/reviews/0558-settings-member-pending-draft.md).

General Save keeps the whole newer name/description draft through its pending
PATCH and refresh, with a saved-submission/unsaved-draft receipt and explicit
second Save. Other Settings reloads keep their existing form replacement behavior;
this is not a server-merge fix. [Review0559](docs/reviews/0559-settings-general-pending-draft.md).

Webhook Create preserves a newer whole URL/event draft when an earlier POST
succeeds. A created-submission/uncreated-draft receipt prompts endpoint/event
review and identifies the signing secret as the submitted webhook's secret.
No automatic second Create or delivery. [Review0560](docs/reviews/0560-settings-webhook-pending-draft.md).

API-token Create keeps the whole newer name/access draft when an earlier POST
succeeds, including access-only edits. A receipt separates created submission from
uncreated draft and identifies the actual token reveal. No automatic second Create
or default-access change. [Review0561](docs/reviews/0561-settings-token-pending-draft.md).

Group membership now uses a draft selection and explicit Add member instead of
applying a grant on selection. Pending Add blocks duplicates for that group and
keeps a newer selection unsubmitted. [Review0562](docs/reviews/0562-settings-group-member-explicit.md).

Group role selection is a draft, with explicit Save role before applying its
team-wide grant. Pending Save blocks duplicates and keeps a newer role choice
unsubmitted. [Review0563](docs/reviews/0563-settings-group-role-explicit.md).

Direct member role selection stays local until explicit Save role. A newer choice
is kept unsubmitted during an earlier Save; group grants still combine with the
direct team role. [Review0564](docs/reviews/0564-settings-member-role-explicit.md).

Direct member write-locale scope can now be edited in Settings with explicit
Save locales. Blank grants all locales across the team; group grants can widen
access. Unknown codes and empty comma entries are rejected locally, newer unsaved
text stays after Save, and the server still checks permission.

MEMBER-group write-locale scope can be revised with explicit Save locales in
Settings, using codes from the current project. Blank grants all locales for
every group member across team projects; other direct/group grants still combine.
Membership is preserved. Typing alone does not change access.

Existing groups can be renamed in Settings with explicit Save name. Names are
trimmed and limited to100 characters using the API count. Renaming preserves
members, grants and task assignments; typing does not save, and duplicate names
keep the unsaved text for correction.

Settings offers Discard unsaved edits per group. It clears that group's local
name, role, locale and add-member drafts using last loaded or accepted values,
without refreshing or undoing saved changes. Pending writes block discard;
other groups' drafts and saved receipts stay intact.

Each editable member also has Discard unsaved edits for local direct-role and
locale drafts. It uses last loaded or accepted values, not a server refresh or
undo. Pending member writes block reset; other members and saved receipts stay.

General project details have a local Discard unsaved edits action for name and
description. It uses last loaded or accepted values without refreshing or undoing
saved changes. Busy work blocks reset, while other forms and errors stay intact.

The add-locale field has Discard locale draft. It clears only the local code,
without refreshing Settings or removing saved locales. Busy work blocks reset;
other forms and errors remain, with accurate saved-add/discard wording.

Custom status creation has Discard status draft. It clears only the local name,
without refreshing Settings or removing saved statuses. Busy work blocks reset;
other forms and errors remain, with accurate saved-status/discard wording.

Embed-origin creation has Discard origin draft. It clears only the local origin,
without refreshing Settings or changing the saved allowlist. Busy work blocks
reset; other forms/errors and accurate saved-origin/discard wording remain.

Webhook creation has Discard URL draft. It clears only the local URL, preserving
selected events and the submitted webhook's one-time signing-secret reveal.
No refresh, saved webhook deletion or delivery is triggered; busy work blocks reset.

Token creation has Discard name draft. It clears only the local name, preserving
selected access and the submitted token's one-time reveal. No refresh, creation,
revocation or access change is triggered; busy work blocks reset.

Offline pseudo-provider creation has Discard provider name draft. It clears only
the local name, preserving provider type, pre-translation choices and results.
No refresh, saved-provider removal or pre-translation run; busy work blocks reset.

Automation creation has Discard rule name draft. It clears only the local name,
preserving trigger, action, provider, locales, title and message. No refresh,
saved-rule change or action run; busy work blocks reset.

Group creation has Discard group name draft. It clears only the local name,
preserving selected role and locales. No refresh, saved-group change or access
change is triggered; busy work blocks reset.

Add-member has Discard member email draft. It clears only the local email,
preserving selected role and locales. No refresh, invitation or saved membership
or access change is triggered; busy work blocks reset.

Project deletion requires the explicit confirmation state, including direct calls.
Pending deletion blocks duplicate deletes and confirmation cancellation. If the
server accepts deletion but navigation fails, an accepted-deletion notice and
Return to projects link remain; deletion cannot be submitted again on that page.

Webhook deletion requires matching confirmation and blocks duplicate deletion or
cancellation while busy. Accepted deletion removes the webhook locally before
refresh and clears its matching secret reveal. A saved result remains on refresh
failure. Deletion includes that webhook's delivery history, not other webhooks.

API-token revocation requires matching confirmation and blocks duplicate revoke
or confirmation changes while busy. Accepted revocation removes the token locally
before refresh and clears its matching reveal; a saved receipt stays on refresh
failure. Other tokens and independent form drafts are not revoked or discarded.

Automation-rule removal requires matching confirmation and blocks duplicate remove,
confirmation changes and Enable/Disable while busy. Accepted removal updates the
local list before refresh and keeps an accurate receipt on refresh failure.
Earlier effects are not undone, and a run already in progress may finish.

Offline provider removal requires matching confirmation and blocks duplicate remove,
confirmation changes, Enable/Disable and Fill empty while busy. Accepted removal
updates the local list and existing Fill empty selection fallback before refresh.
Saved rules referencing the removed provider are not repaired and may fail;
existing translations are not undone and in-progress work may finish.

Embed-origin removal requires matching confirmation and blocks duplicate requests,
confirmation changes and Add origin while busy. Accepted allowlist replacement is
shown locally before a project-only refresh, preserving independent form drafts
and the saved receipt on refresh failure. This keeps the existing whole-list save
semantics; it does not sign users out or close frames already open.

Custom review-status removal requires matching confirmation and blocks duplicate
requests, confirmation changes and Add while busy. Accepted list replacement is
shown locally before a project-only refresh with a saved receipt on refresh failure.
New-status and independent form drafts stay. Existing translations carrying the
removed status are not changed; existing whole-list replacement semantics remain.

Locale removal requires matching non-base-locale confirmation, with pending guards
for preview loading and deletion. Accepted deletion updates the local locale list
before project-only refresh and preserves a saved receipt on refresh failure.
The count is a loaded default-branch nonempty preview, not a total: removal deletes
that locale's translations and their history across every branch, including empty
rows. Saved rules and local locale choices are not repaired; review before running.

Team-group deletion uses inline target confirmation with a team-wide grant and
assigned-task warning. Same-group edits and member work cannot overlap deletion.
Accepted deletion removes the local group and records a receipt before groups-only
refresh, retaining unrelated drafts. Direct team membership and other groups stay;
tasks assigned to the deleted group become unassigned, not deleted.

Removing someone from a group requires matching group-and-member confirmation,
with pending guards and an accepted local membership receipt before groups-only
refresh. This removes only that group's team-wide grant. Direct team membership,
other group grants, task assignments and translations remain unchanged.

Team-member removal requires matching loaded non-owner/non-self confirmation,
with same-member edit and pending guards. Accepted removal updates the local member
list and receipt before members-only refresh, keeping other drafts. It removes
access to all team projects but keeps the user account, group-membership rows,
assignments and content. Re-adding may reactivate saved group grants.

Webhook Enable/Disable refuses stale loaded state and duplicate pending changes.
Accepted active-state changes update the local row and receipt before a webhooks-
only refresh, keeping other drafts, revealed secret and delivery history. A failed
refresh does not undo the accepted state. In-progress deliveries may finish.

Pseudo-provider Enable/Disable refuses missing or stale loaded state. Accepted
state and a receipt are kept locally if the providers-only refresh fails. Selection,
saved rules and other drafts remain. Toggling does not run Fill empty or undo data.

Automation-rule Enable/Disable matches the loaded target/state and keeps accepted
state plus a receipt before rules-only refresh. Refresh failure does not erase that
result. Toggling does not run the rule, undo earlier effects or reset other drafts.

API-token revocation refreshes only the token list after accepted local removal.
Unrelated Settings drafts and a different token's one-time display stay as they are;
a failed refresh does not restore the revoked token or invite another revoke.

Webhook deletion refreshes only webhooks after accepted local removal and matching
secret-display cleanup. Unrelated Settings drafts and a different webhook's display
stay; failed refresh does not restore the deleted webhook or its delivery history.

API-token creation refreshes only tokens, keeping unrelated Settings drafts after
success. The one-time reveal stays tied to the submitted token if refresh fails;
newer name/access drafts still need their own explicit Create.

Webhook creation refreshes only webhooks, preserving unrelated Settings drafts.
The one-time signing secret stays tied to the submitted webhook even if refresh
fails. A newer URL/event draft still needs its own explicit Create.

Saving an add-member form refreshes only members, keeping unrelated Settings
drafts. Existing email/role/locale snapshots, newer whole drafts and accurate
membership-saved receipts also apply to membership upserts and refresh failure.

Group creation refreshes groups only, preserving unrelated Settings drafts. The
submitted name/role/locales and whole newer draft behavior stay; refresh failure
keeps the truthful created receipt without adding another group or any members.

Adding an embed origin refreshes project data only, keeping unrelated Settings
drafts. Existing submitted-origin and newer-draft behavior stay, including the
accurate saved receipt on refresh failure. The loaded whole allowlist is still
replaced; this does not verify origin ownership or trust.

Adding a locale refreshes project data only and keeps unrelated Settings drafts.
Submitted trimmed code, exact newer raw draft and explicit corrected Add behavior
stay, including an accurate added receipt if the project refresh fails.

Adding a custom status refreshes project data only, preserving unrelated Settings
drafts. Loaded whole-list replacement, trimmed uppercase submission and exact
newer-draft behavior stay, including truthful saved receipts on refresh failure.

Explicit group-name Save refreshes groups only, preserving unrelated Settings
drafts. Name-only snapshots, exact newer raw text, per-row pending guards and
accurate accepted-save receipts on refresh failure stay.

Explicit group-role Save refreshes groups only, keeping unrelated Settings
drafts. Role-only snapshots, newer selections, pending guards and accurate
accepted-save receipts on refresh failure stay; grants still apply team-wide.

Explicit group locale-scope Save refreshes groups only, preserving unrelated
Settings drafts. Submitted scope, exact newer raw text, explicit blank-all grant
and accepted-save receipts on refresh failure stay; grants remain team-wide.

Explicit Add member to group refreshes groups only, keeping unrelated Settings
drafts. Submitted-member snapshot, newer unsent choice, pending guards and
accurate accepted-add receipts on refresh failure stay; grants remain team-wide.

Explicit direct member-role Save refreshes members only, keeping unrelated
Settings drafts. Submitted role, newer choice, pending guards and accurate
accepted-save receipts on refresh failure remain; group grants still combine.

Explicit direct member locale-scope Save refreshes members only, preserving
unrelated Settings drafts. Submitted scope, newer raw text, explicit blank-all
grant and accepted-save receipts on refresh failure stay; group grants still combine.

General project-details Save refreshes project data only, keeping unrelated forms
and avoiding unrelated token/member/group/automation/SSO reads. Whole-form newer
drafts, explicit second Save and accepted-save receipts remain.

The one-time API-token reveal has an explicit Hide token control. It clears the
local reveal only, not token access, clipboard, browser history or earlier copies.
Later explicit creation can show its new token; hidden bytes cannot be shown again.

The one-time webhook signing-secret reveal has an explicit local Hide control.
It does not delete/disable the webhook, rotate its key, or clear clipboard, history
or earlier copies. A later explicit creation reveals only its new webhook secret.

### Token Copy feedback
One-time API-token Copy now reports browser acceptance or bounded failure,
keeps the reveal for retry/manual copy, and fences late feedback after Hide,
replacement Create, revoke or departure. An in-progress write cannot be canceled
by Hide; another Copy waits for it to settle. No paste or clipboard-retention guarantee.

### Signing-secret Copy feedback
Webhook signing-secret Copy reports browser write acceptance or bounded refusal,
keeps the reveal available for retry/manual copy, and fences late feedback after
Hide, replacement Create, delete or departure. Token and signing-secret Copy
share a pending-write fence so their writes do not race on this Settings screen.
No paste, retention, cancellation, rotation or clipboard-cleanup guarantee.

### Read-only API-token list Refresh
Refresh token list reads current token metadata without reloading other Settings
forms. Drafts, one-time reveals and prior copy feedback stay. Failed reads keep
the last list with bounded retry guidance. A kept reveal can belong to a token
no longer in the list. This is a list snapshot, not an authentication check.
Later explicit Create/revoke and route departure fence late refresh results.

### Read-only webhook-list Refresh
Refresh webhook list reads project webhook metadata without reloading other
Settings forms. URL/event drafts, one-time reveals and copy feedback stay.
Failure keeps the last list with bounded retry guidance. A kept reveal can belong
to a webhook no longer listed. Refresh does not contact endpoints or check health
or delivery, copy secrets, or create/delete/enable webhooks. Later explicit
Create/delete/enable-disable and departure fence older refresh results.

### Read-only member-list Refresh
Refresh member list reads direct team membership metadata only. Add-member fields
and per-member role/locale drafts stay, including local drafts for members no
longer listed. Failure keeps the previous list with bounded retry guidance.
Refresh does not add/remove members, save grants, reload groups or verify
effective access. Pending direct-role/locale writes block Refresh. Later explicit
Add/remove/role/locale saves and departure fence older refresh results.

### Read-only group-list Refresh
Settings can explicitly refresh team-wide group metadata and saved memberships
without reloading direct members or other forms. New-group fields and row drafts
stay, even for groups no longer listed; Refresh never saves them. Failed reads
keep the previous list with retry guidance. Pending group writes refuse Refresh;
later group create/name/role/locales/member changes/delete and departure fence
older snapshots. This does not verify effective access or change grants.

### Read-only pseudo-provider list Refresh
Refresh provider list reads saved metadata without resetting provider drafts,
Fill empty choices/results, automation provider choice or other forms. It never
selects a replacement for an absent provider; review kept choices before an
explicit run/save. Failure retains the last list with bounded retry. Later Add,
remove/toggle and departure fence older reads. Refresh does not test health,
run Fill empty, repair saved rules or enable real translation.

### Read-only automation-rule list Refresh
Refresh rule list reads saved metadata without resetting new-rule name, trigger,
action, provider, locales, title, message or earlier receipts. Failed reads keep
the previous snapshot with bounded retry. Add/remove/toggle and departure fence
older reads. Refresh does not run or enable rules, reload providers/webhooks,
repair configuration, validate creator authority or verify history/delivery.

### Read-only OTA publication list Refresh
Refresh publication list reads retained metadata without resetting selected
publish branch, earlier receipt or other drafts. Failure keeps the prior list
with retry guidance. Explicit Publish/full reload/departure fence older reads.
Refresh does not publish/download/verify bundles, reload branch choices or deploy
to a CDN/device. Kept receipts can refer to pruned publications; this is not a
complete release history or current bundle-availability check.
Settings shows the loaded publications ten at a time. Page controls make no
request and keep the exact branch, locale and pin on each Inspect link. A
metadata refresh keeps the current page if it still exists, or moves to the
last available page. Publishing and loading its updated list returns to page one.
The separate branch filter matches exact branch names in the loaded publication
list; it does not change the branch selected for publishing. Refresh keeps the
filter even if that branch no longer has retained publications. Clear it to see
all loaded branches again.
A separate locale filter matches exact codes present in each publication's
loaded metadata. The version filter matches an exact loaded version number.
Version numbers are per branch, so the same version can appear on several
branches. A row must match every selected filter. Matching rows retain all
Inspect links, and clearing one filter leaves the others. A version that
disappears on refresh stays selected with no matches until cleared.
Publication order starts in the server's loaded order. Choose newest or oldest
published first to sort filtered rows by their saved publish time across
branches, before paging. Equal times keep their loaded order and unavailable
times appear last. Changing order returns to page one, not a server refresh.
**Compare with an earlier retained version** lists the nearest lower version
in the loaded list for each matching locale on the same branch, even if a
filter hides it. It opens an exact pinned comparison in a new tab. On that
page, **Run linked comparison** checks current retention and access before
reading the target. This starts in flat-text mode.
A confirmed Publish receipt has its own pinned Inspect links, even if a list
filter hides the new row or the metadata read fails. The receipt is evidence of
that publish, not proof that its bundle is still retained or delivered. The
receipt offers comparison links when the loaded list contains that exact
publication and an earlier match for the branch and locale. A refresh that
no longer lists the exact publication removes its comparison links without
removing the saved Inspect receipt.
**Download publication metadata** saves a local JSON file with all matching
loaded rows across pages in the selected order, the filters in use, and the publication details and
counts. The JSON includes a numeric `filters.version` only when a version is
selected, and `order` only when newest or oldest is selected. It does not download translation text, refresh metadata, or verify
whether a bundle is still available.

### Read-only OTA publish branch choices Refresh
Refresh publish branches reads choices without changing selected branch, earlier
publication receipt, retained publication list or other drafts. Missing selection
stays explicitly labeled, never silently replaced. Failure keeps previous choices
with retry. This does not create/merge/delete branches,publish/download bundles,
reload publication metadata or validate current availability/publish permission.

### Read-only pre-translation branch choices Refresh
Refresh pre-translation branches reads choices without changing selected provider,
locale or branch, earlier pseudo result, OTA choices or other drafts. Missing
selection stays visibly marked, never replaced. Failure keeps previous choices
with retry. No pre-translation, branch mutation, provider reload, OTA reload or
current availability/permission check. Existing Fill empty is separate and explicit.

### Retained missing provider choices
Fill empty and new pre-translation rule selectors keep an explicit missing-provider
option when the selected ID is absent from the loaded list, rather than looking
like another provider is selected. Separate warnings keep the exact ID visible,
also when an empty list hides Fill empty. Explicit choice clears only that warning.
This display does not repair saved rules, run work or check current availability.

### Retained missing Fill empty target locale
Fill empty shows an explicit kept target when its exact locale is no longer in the
loaded non-base project locales, including after confirmed locale removal. The
adjacent warning keeps the code visible without choosing a fallback or clearing
an earlier result. A listed choice clears this display only; it does not add a
locale, repair saved rules or check current availability or permission.

### Retained missing new-rule target locales
New pre-translation rule targets missing from loaded non-base locales remain
visible as checked exact-code choices. Explicitly unchecking one removes only
that local draft target, without saving a rule or changing Fill empty choices.
Other action types hide this display without clearing targets. This does not add
locales, repair saved rules or check current availability or permission.

### Read-only project locale list Refresh
Settings can explicitly read project metadata and apply only its locale list.
General fields, drafts, Fill empty/new-rule targets and earlier results stay.
Missing selected targets remain visible without fallback. Bounded failure/retry,
duplicate and busy/confirmation guards, and replacement/reload/departure fences
avoid overwriting newer loaded project state. Refresh does not add/remove locales,
repair rules, run work or check current availability or permission.

Settings has an explicit **Refresh status list** read for custom review statuses.
It applies only customStatuses from the project GET and keeps new-status text,
other drafts/metadata/choices/results. Failure retains the list with retry
feedback; active removal confirmation, busy writes, reload, replacement and
departure fence stale reads. It does not save statuses, change translations,
refresh editor choices elsewhere or promise current availability/permission.
Later explicit Add/Remove still replaces the saved list using loaded statuses,
not a conflict-checked merge. See [review0627](docs/reviews/0627-status-list-refresh.md).

Settings has an explicit **Refresh origin list** read for the loaded embed-origin
allowlist. It applies embedOrigins only from the project GET, preserving new-origin
text and other drafts/metadata/choices/results. Bounded retry and confirmation/
busy/replacement/reload/departure fences keep stale reads from replacing accepted
state. It does not save origins, contact listed sites, verify site ownership/trust
or close frames. Later Add/Remove remains loaded-list replacement, not a conflict-
checked merge. See [review0628](docs/reviews/0628-origin-list-refresh.md).

Settings has explicit **Refresh loaded details** for the loaded project name and
description. Current inputs stay, even when they matched previous loaded values;
other drafts/metadata/choices/results stay too. Later explicit Discard uses the
newly loaded values. Discard during a pending read fences it. Failure keeps prior
loaded details/inputs with bounded retry; busy/replacement/reload/departure fence
stale reads. No Save, automatic input replacement or conflict-checked merge.
See [review0629](docs/reviews/0629-general-metadata-refresh.md).

Settings General shows last loaded or accepted name and description separately
from editable inputs. Admin comparison identifies exact local field differences;
a match is not a newer-server check. Empty and whitespace-only values have labels,
full text stays, and Refresh/Save/Discard remain explicit. See
[review0630](docs/reviews/0630-general-loaded-details.md).

Settings SAML has an explicit display-metadata Refresh, preserving other loaded
settings, drafts and earlier results. Failure keeps the previous display with
retry guidance; missing metadata is not labeled unconfigured. This does not save
configuration, contact an IdP, sign in or verify trust/access/working SAML.
[Review0631](docs/reviews/0631-saml-display-refresh.md).

Add-member direct locale scope now rejects empty comma entries and codes absent
from the loaded project before any request. Blank/whitespace-only text still
means all locales on explicit Add. Full drafts stay; this is not a current-server
or permission check. Add can update an existing team member's direct grant;
admin roles and group grants can widen access. [Review0632](docs/reviews/0632-member-create-locale-preflight.md).

New-group locale scope rejects empty comma entries and codes absent from the
loaded project before any request. Blank/whitespace-only still means all locales
on explicit Add group. Full drafts stay; this is not a current-server or permission
check. Groups are team-wide and admin/direct/other-group grants can widen access.
Creating a group adds no members. [Review0633](docs/reviews/0633-group-create-locale-preflight.md).

OTA Publish now requires the exact selected branch in the loaded publish choices.
Missing choices are kept, not replaced; no request is sent and prior feedback and
drafts stay. Refresh choices or explicitly choose a listed branch. The server
still checks current state and permission. This creates a saved bundle snapshot,
not CDN/device deployment. [Review0634](docs/reviews/0634-ota-publish-branch-preflight.md).

### Fill empty loaded branch preflight
Exact missing selected pre-translation branches block button/Enter/captured-handler
requests before effects, preserving raw choice, earlier result/error and drafts.
Explicit loaded branch required, no fallback. Server owns current branch/provider/
locale/permission validation; offline pseudo output is unverified TEST DATA.
[Review0635](docs/reviews/0635-mt-branch-preflight.md).

### Fill empty loaded target preflight
Empty/base/missing exact targets block button/Enter/captured handler before effects.
Raw target, earlier result/error and other drafts stay, no fallback/locale repair.
Explicit loaded non-base choice required, server remains current-state authority.
[Review0636](docs/reviews/0636-mt-target-preflight.md).

### Fill empty loaded provider preflight
Exact enabled loaded provider required before button/Enter/captured handler effects.
Empty/missing/disabled choice retained with result/error/drafts, no fallback or
provider enablement. Server owns current availability/readiness/permission checks.
[Review0637](docs/reviews/0637-mt-provider-preflight.md).

### New-rule target selection preflight
Pretranslation rules require 1 to 5 exact loaded non-base targets before Add rule.
Empty/base/missing selections stay checked and keep the draft, receipt and error;
explicit correction required. Inactive task/notify locale drafts do not block.
No rule run, locale repair or current grants/provider/permission promise.
See [review0638](docs/reviews/0638-rule-locale-preflight.md).

### New-rule loaded provider preflight
Pretranslation Add rule requires an exact loaded provider, retaining empty/missing
choices with full draft/receipt/error until explicit correction. Listed disabled
providers remain saveable references, not enabled or promised ready. Other actions
ignore inactive provider draft. [Review0639](docs/reviews/0639-rule-provider-preflight.md).

### Unsaved custom-status Add preview
Shows exact trimmed/uppercased draft and ordered loaded list plus draft, including
duplicates as sent. Explicit not-saved/whole-list replacement/no-conflict-check
limits. Read-only, existing Add/Discard/validation unchanged.
[Review0640](docs/reviews/0640-status-add-preview.md).

### Read-only embed-origin Add preview
Shows exact trimmed draft and ordered loaded allowlist plus draft, duplicates as
sent. No URL repair, saved-state, merge, ownership/trust/permission claim or site
contact. Explicit Add scope stated. Existing actions unchanged.
[Review0641](docs/reviews/0641-origin-add-preview.md).

### Custom-status Remove replacement preview
Existing confirmation shows exact ordered remaining loaded entries or explicit
empty list. Read-only, removes all exact selected matches as existing handler does;
no merge/newer-server/saved-state/translation-change claim. Existing actions stay.
[Review0642](docs/reviews/0642-status-remove-preview.md).

### Embed-origin Remove replacement preview
Existing confirmation shows ordered remaining loaded allowlist or explicit empty
result, matching exact-filter removal. Read-only/no URL repair/site contact/trust
claim or promise to close existing frames. Existing handlers/API unchanged.
[Review0643](docs/reviews/0643-origin-remove-preview.md).

### Locale Remove loaded reference review
Existing confirmation shows exact loaded pretranslation rule references, enabled
and disabled, plus current Fill empty and retained new-rule locale choices. Local
review only, no complete scan/current-server/permission/repair/run promise. Existing
count and removal unchanged. [Review0644](docs/reviews/0644-locale-remove-dependencies.md).

### Provider Remove loaded reference review
Existing confirmation shows exact loaded pretranslation rule references and current
Fill empty/retained new-rule provider choices. Local incomplete review only. Existing
accepted-removal Fill empty fallback explicitly stated, without enable/run/repair
claim. [Review0645](docs/reviews/0645-provider-remove-dependencies.md).

### Automation Remove loaded rule review
Existing confirmation shows exact loaded ID, enabled state, trigger, action and full
JSON configuration to distinguish same-name rules and hidden config options. Local
read-only review, no current-server/authority/readiness/history promise. Existing
handlers/API unchanged. [Review0646](docs/reviews/0646-rule-remove-details.md).

### Webhook Delete loaded registration review
Existing confirmation shows exact loaded ID, text-only endpoint, enabled state and
ordered event names to distinguish duplicate registrations. Local read-only review,
no endpoint contact/ownership/delivery/newer-server promise. Existing handlers/API
unchanged. [Review0647](docs/reviews/0647-webhook-delete-details.md).

### Token Revoke loaded metadata review
Existing confirmation shows exact loaded ID, ordered scopes and raw created/last-use/
expiry metadata to distinguish same-name tokens. Local read-only review, no secret
display/current validity/usage/dependency promise. Existing handlers/API unchanged.
[Review0648](docs/reviews/0648-token-revoke-details.md).

### Provider Remove loaded identity review
Existing confirmation shows exact loaded ID/type/state/raw creation timestamp above
its separate reference review. No config/credential display, current permission/
readiness/history promise or new request. Existing handlers/API unchanged. Provider
names remain unique per project on the server. [Review0649](docs/reviews/0649-provider-remove-details.md).

### Member Remove loaded direct grant review
Existing confirmation shows exact loaded user ID/direct role/full ordered locale
scope separate from unsaved edits. Local review only, not effective access or a
complete group/task scan. Existing team-wide removal and saved-group reactivation
warning/handlers/API unchanged. [Review0650](docs/reviews/0650-member-remove-details.md).

### Group Delete loaded grant review
Existing confirmation shows exact loaded group ID/role/full ordered locale scope
separate from unsaved name/role/locale edits. Local review only, not effective access
or a complete member/task scan. Existing team-wide grant removal/task-unassignment
warning/handlers/API unchanged. [Review0651](docs/reviews/0651-group-remove-details.md).

### Group-member Remove loaded membership review
Existing confirmation shows exact loaded group/user IDs, member email and group
role/full ordered locale scope, separate from unsaved edits. Local review only, not
effective access or a complete membership/task scan. Existing team-wide grant
removal and unchanged task-assignment warning/handlers/API stay. [Review0652](docs/reviews/0652-group-member-remove-details.md).

### Project Delete loaded identity review
Existing confirmation shows exact loaded project ID/slug/base locale/full ordered
locale codes, separate from unsaved drafts. Local review only, no current permission,
complete dependency or recovery promise. Existing destructive warning/handler/API
unchanged. [Review0653](docs/reviews/0653-project-delete-details.md).

### Snapshot Restore loaded identity review
Wrapped read-only row details and existing confirmation show exact project/snapshot
IDs, raw capture time, kind and loaded counts for same-label captures. Metadata only,
not contents/current permission/current-project impact. Existing restore warning,
guards and API unchanged. [Review0654](docs/reviews/0654-snapshot-restore-identity.md).

### Snapshot metadata display fallback
Malformed capture times no longer interrupt snapshot-row rendering. Unknown kind
metadata is not described as manual. Raw values remain in loaded review/downloads;
fallbacks do not validate snapshot contents or change restore guards/API.
[Review0655](docs/reviews/0655-snapshot-metadata-fallback.md).

### Merge preview request identity
Existing confirmation exposes project/source-branch IDs, source name, fixed target
main and raw preview timestamp. Loaded-preview metadata only, not fresh permission
or a complete conflict scan. Existing counts/warnings/API/guards unchanged.
[Review0656](docs/reviews/0656-merge-preview-identity.md).

### Task deletion confirmation
A task row now opens a separate cancelable confirmation before deletion. It shows
loaded project/task IDs and title, with explicit loaded-state and impact limits.
Cancel keeps the task and local new-task form; confirmation rechecks current row
and project/list scope before the existing delete lifecycle.
[Review0657](docs/reviews/0657-task-delete-confirmation.md).

### Glossary deletion confirmation
Term deletion now requires a separate cancelable loaded-term confirmation.
It binds project/term identity and local translation text before the existing delete
lifecycle. Pointer opening/cancel keeps focused local translation text without a
blur-save. List/project/row changes invalidate the review. No server API change.
[Review0658](docs/reviews/0658-glossary-delete-confirmation.md).

### Translation-key deletion confirmation
Editor key deletion now requires a separate cancelable loaded-key confirmation.
It binds project, branch, exact row, grid generation and selected cell state before
the existing guarded delete lifecycle. Pointer opening/cancel does not blur-save
a focused unrelated translation. Stored deletion scope and loaded-state limits
are shown before the choice. [Review0659](docs/reviews/0659-editor-key-delete-confirmation.md).

### Screenshot deletion confirmation
Editor screenshot deletion now requires a separate cancelable loaded-screenshot
confirmation bound to its exact key, pane and project/branch/grid scope.
Pointer opening/cancel retains focused local translation text without blur-save.
Existing screenshot-only refresh and unknown-result recovery remain unchanged.
[Review0660](docs/reviews/0660-editor-shot-delete-confirmation.md).

### Comment deletion confirmation
Editor parent-comment and reply deletion now require a separate cancelable
loaded-comment confirmation. It names reply cascades and author-only permission,
binds exact comment/thread/key/project scope and preserves focused local text.
Existing comment-only refresh and unknown-result recovery remain unchanged.
[Review0661](docs/reviews/0661-editor-comment-delete-confirmation.md).

### Loaded comment-thread download
The editor can download local JSON of the current loaded comment thread,
including author/mention details, with an explicit private-content warning.
Unsent forms, translations and screenshots are excluded; it is not a restorable
backup or confirmation of a write. [Review0662](docs/reviews/0662-editor-comment-thread-download.md).

### Edit loaded task details
Tasks can open a local title/description editor with explicit Save and Close.
Exact loaded-task binding and text limits guard saves; stale or unconfirmed
results keep local text without automatic retry. Dates and assignments are
unchanged. [Review0663](docs/reviews/0663-task-details-edit.md).

### Edit loaded glossary term details
Glossary terms can open a local term/notes editor with explicit Save and Close.
Exact loaded-term binding and text limits guard saves; stale or unconfirmed
results keep local text without automatic retry. Translations and the
do-not-translate flag are unchanged. [Review0664](docs/reviews/0664-glossary-term-edit.md).

### Friendly glossary rename conflicts
Glossary renames check case-insensitive duplicates within the project while
excluding their own row. A racing functional-index conflict becomes a fixed 409,
with the database uniqueness boundary unchanged. [Review0665](docs/reviews/0665-glossary-rename-conflict.md).

### Real database glossary rename race
A row-lock integration test now forces a conflicting term to appear after the
HTTP rename precheck, verifying the unique-index fallback returns 409 and rolls
back term details and activity. [Review0666](docs/reviews/0666-glossary-rename-race.md).

### Friendly glossary creation races
Concurrent duplicate glossary creation now returns the existing fixed 409 using
the precise unique-index error mapper. Real PostgreSQL/HTTP tests force and
verify the race without weakening uniqueness. [Review0667](docs/reviews/0667-glossary-create-conflict.md).

### Edit loaded glossary do-not-translate choice
The loaded-term editor now supports an explicit do-not-translate checkbox.
Only changed boolean choices are sent with Save; translations and unrelated
new-term fields stay intact. [Review0668](docs/reviews/0668-glossary-dnt-edit.md).

### Download local glossary term edit
The separate loaded-term editor can download its raw local fields and bound
identity, including stale/unconfirmed labels. No translations, import, retry or
server write is included. [Review0669](docs/reviews/0669-glossary-edit-download.md).

### Webhook browser verification startup guards
Four older journal/download/event-search/status browser scripts now preserve
incomplete startup and failed assertion exits through cleanup. Run
`npm run test:webhook-browser-harness` for five actual occupied-port paths,
including unchanged timestamp checks. Optional `WEBHOOK_HARNESS_FILTER` narrows
cases; unmatched selections fail. [Review0702](docs/reviews/0702-webhook-browser-harness.md).

### Settings metadata timestamp fallback
Loaded token, webhook and OTA publication metadata uses fixed unavailable labels
for malformed times. Valid locale formatting and source values stay unchanged.
Null/absent token last-use retains never-used; supplied invalid/empty time does
not claim never-used. [Review0703](docs/reviews/0703-settings-time-fallback.md).

### Editor discussion and history timestamp fallback
Malformed comment/reply/history times use fixed unavailable labels without
hiding discussion bodies or saved values. Valid short locale display and source
metadata stay unchanged. [Review0704](docs/reviews/0704-editor-time-fallback.md).

### Editor history browser verification startup guards
Four older history browser scripts now retain incomplete startup and assertion
failures through cleanup. `npm run test:editor-history-browser-harness` checks
five actual occupied-port paths, including unchanged timestamp verification.
Optional `EDITOR_HISTORY_HARNESS_FILTER` narrows cases; unmatched selections fail.
[Review0705](docs/reviews/0705-editor-history-browser-harness.md).

### Editor history valid-time ordering
Saved history sorts valid full instants newest-first before the50-row cutoff;
unavailable times follow and equal/unavailable ties keep locale/read order.
No source values or fetch scope change. [Review0706](docs/reviews/0706-editor-history-order.md).

### Local webhook journal time order
Loaded/newest/oldest order uses full recorded instants, stable ties and unavailable
last. Combines with event/status filters; downloads keep source loaded order.
[Review0707](docs/reviews/0707-webhook-order.md).

### Editor comment browser verification startup guards
Four older comment browser scripts retain incomplete startup/assertion failures
through cleanup. `npm run test:editor-comments-browser-harness` covers five
actual occupied-port paths, including unchanged timestamp verification.
Optional `EDITOR_COMMENTS_HARNESS_FILTER` narrows cases; unmatched selections fail.
[Review0708](docs/reviews/0708-editor-comments-browser-harness.md).

### Timestamp type-safe local ordering
Task due-date and snapshot capture ordering reject nonstring date coercion,
matching existing unavailable labels. Valid order/ties and source values stay.
[Review0709](docs/reviews/0709-metadata-order-types.md).

### Loaded webhook HTTP status presence filter
Find records with recorded or unavailable HTTP status independently of success.
Combines with search/status/order; downloads retain all loaded source records.
No diagnosis or send/retry action. [Review0710](docs/reviews/0710-webhook-http-filter.md).

### Editor screenshot-read browser startup guards
Four older screenshot-read browser scripts retain incomplete startup/assertion
failures through cleanup. `npm run test:editor-shots-browser-harness` covers four
actual occupied-port paths. Optional `EDITOR_SHOTS_HARNESS_FILTER` narrows cases;
unmatched selections fail. [Review0711](docs/reviews/0711-editor-shots-browser-harness.md).

### Clear loaded webhook filters together
One explicit Clear all filters resets event, recorded status and HTTP status
choices, preserving time order and loaded metadata with no requests.
[Review0712](docs/reviews/0712-webhook-clear-filters.md).

### Editor translation-memory browser startup guards
Four older translation-memory browser scripts retain incomplete startup/assertion
failures through cleanup. `npm run test:editor-tm-browser-harness` covers four
actual occupied-port paths. Optional `EDITOR_TM_HARNESS_FILTER` narrows cases;
unmatched selections fail. [Review0713](docs/reviews/0713-editor-tm-browser-harness.md).

### Guard loaded webhook HTTP status metadata
Display and presence filter require integer100-599; malformed metadata shows
unavailable without changing recorded success or raw downloaded values.
[Review0714](docs/reviews/0714-webhook-http-metadata.md).

### Editor core-read browser startup guards
Project/key browser abort exits are preserved; branch/retry-focus scripts also
track explicit completion and disable child Nx daemon. Run
`npm run test:editor-core-browser-harness` for four actual occupied-port paths.
Optional `EDITOR_CORE_HARNESS_FILTER` narrows cases; unmatched selections fail.
[Review0715](docs/reviews/0715-editor-core-browser-harness.md).

### Guard loaded delivery attempt/duration metadata
Nonnegative safe integers retain count/ms labels, including zero. Malformed
metrics show fixed unavailable labels; source download data remains unchanged.
[Review0716](docs/reviews/0716-webhook-metrics.md).

### Guard loaded journal event names
Malformed/blank event names use fixed unavailable labels and cannot interrupt
local search. Valid literal names/source downloads remain unchanged.
[Review0717](docs/reviews/0717-webhook-event-metadata.md).

Editor create/delete browser verification now has explicit completion and exit
guards with an occupied-port harness: `npm run test:editor-create-delete-browser-harness`.
See [review0718](docs/reviews/0718-editor-create-delete-browser-harness.md).

Webhook journal recorded outcome labels accept exact boolean metadata only;
malformed values show unavailable, not inferred success/failure.
[Review0719](docs/reviews/0719-webhook-success-metadata.md).

Key-metadata browser suites have explicit completion/exit safeguards and real
startup-abort coverage: `npm run test:editor-key-metadata-browser-harness`.
[Review0720](docs/reviews/0720-editor-key-metadata-browser-harness.md).

Diagnostic preview history has a local Clear all filters reset for search and
recorded attention, keeping time order and loaded records.
[Review0721](docs/reviews/0721-sync-history-clear-filters.md).

Editor validation browser suites preserve incomplete runs as failures:
`npm run test:editor-validation-browser-harness`.
[Review0722](docs/reviews/0722-editor-validation-browser-harness.md).

Snapshot inventory Clear all filters resets local search/kind while keeping time
order, capture draft and unknown-outcome safeguards.
[Review0723](docs/reviews/0723-snapshots-clear-filters.md).

Editor file-scope browser scripts preserve incomplete-run failures:
`npm run test:editor-file-scope-browser-harness`.
[Review0724](docs/reviews/0724-editor-file-scope-browser-harness.md).

Diagnostic history malformed caller labels are unavailable rather than coerced;
search skips nonstring fields and inventory download retains raw metadata.
[Review0725](docs/reviews/0725-sync-history-metadata.md).

Editor draft-download/focus browser suites preserve incomplete-run failures:
`npm run test:editor-draft-download-browser-harness`.
[Review0726](docs/reviews/0726-editor-draft-download-browser-harness.md).

Diagnostic counts require nonnegative safe integers; attention matches positive
recorded counts only, without coercion or changing raw download.
[Review0727](docs/reviews/0727-sync-history-counts.md).

Editor branch-write browser suites preserve incomplete-run failures:
`npm run test:editor-branch-write-browser-harness`.
[Review0728](docs/reviews/0728-editor-branch-write-browser-harness.md).

Diagnostic missing/nonobject summary containers are safely unavailable; downloads
project only existing allowlisted count fields, never extra summary properties.
[Review0729](docs/reviews/0729-sync-history-summary.md).

Editor context-write browser suites preserve incomplete-run failures:
`npm run test:editor-context-write-browser-harness`.
[Review0730](docs/reviews/0730-editor-context-write-browser-harness.md).

Snapshot counts require nonnegative safe integers in row/review/confirmation;
malformed counts unavailable, raw inventory download unchanged.
[Review0731](docs/reviews/0731-snapshots-counts.md).

Editor context-metadata browser suites preserve incomplete-run failures:
`npm run test:editor-context-metadata-browser-harness`.
[Review0732](docs/reviews/0732-editor-context-metadata-browser-harness.md).

Malformed loaded snapshot labels show bounded unavailable text; search skips
nonstring labels, raw inventory stays unchanged.
[Review0733](docs/reviews/0733-snapshots-label-metadata.md).

Editor save/review browser suites fail closed through cleanup:
`npm run test:editor-save-browser-harness`.
[Review0734](docs/reviews/0734-editor-save-browser-harness.md).

Editor departure/filter/branch-recovery browser suites fail closed through cleanup:
`npm run test:editor-departure-browser-harness`.
[Review0735](docs/reviews/0735-editor-departure-browser-harness.md).

Confirmed snapshot restores keep their receipt when success counts are unavailable,
without converting metadata problems into an unknown write or replay.
[Review0736](docs/reviews/0736-snapshot-restore-receipt.md).

Editor comment/key recovery browser suites preserve incomplete-run failures:
`npm run test:editor-recovery-browser-harness`.
[Review0737](docs/reviews/0737-editor-recovery-browser-harness.md).

QA can clear local search and issue type together without rerunning checks,
changing branch/locale or replacing loaded findings.
[Review0738](docs/reviews/0738-qa-clear-filters.md).

Editor locale/screenshot/tag browser suites preserve incomplete-run failures:
`npm run test:editor-metadata-browser-harness`.
[Review0739](docs/reviews/0739-editor-metadata-browser-harness.md).

QA local search skips nonstring loaded metadata without coercion or changing
the full raw findings download.
[Review0740](docs/reviews/0740-qa-search-metadata.md).

Saved-search core/clear/cancel/focus browser suites preserve incomplete failures:
`npm run test:saved-search-core-browser-harness`.
[Review0741](docs/reviews/0741-saved-search-core-browser-harness.md).

Progress/quality locale search skips nonstring loaded codes without coercion or
changing full branch reports and downloads.
[Review0742](docs/reviews/0742-reports-locale-metadata.md).

Saved-search copy/download/description/help browser suites retain startup failures:
`npm run test:saved-search-export-browser-harness`.
[Review0743](docs/reviews/0743-saved-search-export-browser-harness.md).

Activity local search skips nonstring loaded metadata without coercion; local
order and full allowlisted metadata download stay unchanged.
[Review0744](docs/reviews/0744-activity-search-metadata.md).

Saved-search exact/whitespace/status/tag browser suites retain startup failures:
`npm run test:saved-search-filter-browser-harness`.
[Review0745](docs/reviews/0745-saved-search-filter-browser-harness.md).

Project search skips nonstring loaded names, slugs and locale codes without
coercion or changing source rows, local form or security state.
[Review0746](docs/reviews/0746-projects-search-metadata.md).

Saved-search source/status/tags/counts context suites retain startup failures:
`npm run test:saved-search-context-browser-harness`.
[Review0747](docs/reviews/0747-saved-search-context-browser-harness.md).

Glossary search skips nonstring term/notes/translation values without coercion,
retaining local drafts and unconfirmed outcomes.
[Review0748](docs/reviews/0748-glossary-search-metadata.md).

Saved-search branch/local-result/report context suites retain startup failures:
`npm run test:saved-search-link-browser-harness`.
[Review0749](docs/reviews/0749-saved-search-link-browser-harness.md).

Task search skips nonstring loaded titles/descriptions without coercion,
retaining due order, drafts and unconfirmed-action pause.
[Review0750](docs/reviews/0750-tasks-search-metadata.md).

General-settings details/discard/refresh/draft browser suites retain startup failures:
`npm run test:settings-general-browser-harness`.
[Review0751](docs/reviews/0751-settings-general-browser-harness.md).

Loaded saved-search key-name filtering skips nonstring metadata without coercion.
The local filter never changes the loaded set or full report download scope.
See [review0752](docs/reviews/0752-saved-search-key-metadata.md).

Locale-settings validation, discard, pending-draft and refresh browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-locale-browser-harness` for real occupied-port regression.
See [review0753](docs/reviews/0753-settings-locale-browser-harness.md).

Retained OTA value search skips nonstring value text without coercion, while
valid key matching, exact empty filtering and raw full-bundle download stay intact.
See [review0754](docs/reviews/0754-ota-search-metadata.md).
Search finds equivalent Unicode spellings in published keys, flat values and
loaded plural forms. It keeps differences in accents and does not rewrite the
query, displayed text or downloaded bundle.

Member-settings refresh, discard, email-discard and pending-draft browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-member-browser-harness` for real occupied-port regression.
See [review0755](docs/reviews/0755-settings-member-browser-harness.md).

Group-settings refresh, discard, name-discard and pending-draft browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-group-browser-harness` for real occupied-port regression.
See [review0756](docs/reviews/0756-settings-group-browser-harness.md).

Token-settings refresh, name-discard, pending-draft and hide browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-token-browser-harness` for real occupied-port regression.
See [review0757](docs/reviews/0757-settings-token-browser-harness.md).

Webhook-settings refresh, URL-discard, pending-draft and hide browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-webhook-browser-harness` for real occupied-port regression.
See [review0758](docs/reviews/0758-settings-webhook-browser-harness.md).

Status-settings refresh, discard, pending-draft and validation browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-status-browser-harness` for real occupied-port regression.
See [review0759](docs/reviews/0759-settings-status-browser-harness.md).

Origin-settings refresh, discard, pending-draft and validation browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-origin-browser-harness` for real occupied-port regression.
See [review0760](docs/reviews/0760-settings-origin-browser-harness.md).

MT-settings refresh, name-discard, pending-draft and name-validation browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-mt-browser-harness` for real occupied-port regression.
See [review0761](docs/reviews/0761-settings-mt-browser-harness.md).

Rule-settings refresh, name-discard, pending-draft and name-validation browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-rule-browser-harness` for real occupied-port regression.
See [review0762](docs/reviews/0762-settings-rule-browser-harness.md).

Explicit group role, locale-scope, name and member save browser checks fail
closed on incomplete startup cleanup. Run
`npm run test:settings-group-save-browser-harness` for real occupied-port regression.
See [review0763](docs/reviews/0763-settings-group-save-browser-harness.md).

Explicit member role/locale saves and member/group locale-validation browser
checks fail closed on incomplete startup cleanup. Run
`npm run test:settings-member-save-browser-harness` for real occupied-port regression.
See [review0764](docs/reviews/0764-settings-member-save-browser-harness.md).

Member/group/group-member removal and token-revocation browser checks fail closed
on incomplete startup cleanup. Run
`npm run test:settings-access-remove-browser-harness` for real occupied-port regression.
See [review0765](docs/reviews/0765-settings-access-remove-browser-harness.md).

Webhook/rule/provider/locale removal browser checks fail closed on incomplete
startup cleanup. Run
`npm run test:settings-resource-remove-browser-harness` for real occupied-port regression.
See [review0766](docs/reviews/0766-settings-resource-remove-browser-harness.md).

Status/origin removal, project deletion and General-validation browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-project-guard-browser-harness` for real occupied-port regression.
See [review0767](docs/reviews/0767-settings-project-guard-browser-harness.md).

MT/OTA branch-refresh and provider/rule toggle browser checks fail closed on
incomplete startup cleanup. Run
`npm run test:settings-automation-guard-browser-harness` for real occupied-port regression.
See [review0768](docs/reviews/0768-settings-automation-guard-browser-harness.md).

Webhook toggle, OTA/SAML metadata refresh and token-copy browser checks fail
closed on incomplete startup cleanup. Run
`npm run test:settings-metadata-guard-browser-harness` for real occupied-port regression.
See [review0769](docs/reviews/0769-settings-metadata-guard-browser-harness.md).

Group/rule-payload validation, missing rule locales and webhook-copy browser checks
fail closed on incomplete startup cleanup. Run
`npm run test:settings-validation-guard-browser-harness` for real occupied-port regression.
See [review0770](docs/reviews/0770-settings-validation-guard-browser-harness.md).

Missing MT locale/provider selection browser checks fail closed on incomplete
startup cleanup. Run
`npm run test:settings-missing-guard-browser-harness` for real occupied-port regression.
See [review0771](docs/reviews/0771-settings-missing-guard-browser-harness.md).

Form backup/reset edit-revert and production-route browser checks fail closed
on incomplete startup cleanup. Run
`npm run test:form-route-guard-browser-harness` for real occupied-port regression.
See [review0772](docs/reviews/0772-form-route-guard-browser-harness.md).


### Activity own action labels
Known action labels now require own dictionary membership. Unknown string codes
stay literal, including inherited object names; malformed actions show Action
unavailable without coercion. Local search remains source-only and downloaded
actions remain raw. Run `npm run test:activity-action-label-browser`.
[Review0773](docs/reviews/0773-activity-action-label.md).


### Bounded file-sync direction display
Four known sync directions retain readable labels. Unknown strings stay literal
without inherited dictionary lookup; malformed directions show Direction
unavailable without coercion. This changes display only, not explicit choices,
validation, draft generation or application. Run `npm run test:sync-direction-browser`.
[Review0774](docs/reviews/0774-sync-direction-display.md).


### Own repository recovery denial reasons
Eligibility and archived-value denial text now uses only own string dictionary
keys. Unknown/malformed reasons retain fixed generic denial rather than
inherited functions/objects or raw server text. Known guidance and recovery
authority remain unchanged. Run `npm run test:recovery-reason-browser`.
[Review0775](docs/reviews/0775-recovery-denial-reasons.md).


### Own report count entries
Progress status, QA type and task status cells only use own map entries. Missing
counts stay zero rather than inherited object values; own counts and raw full
report downloads remain unchanged. Run `npm run test:reports-own-count-browser`.
[Review0776](docs/reviews/0776-reports-own-counts.md).


### Report table spacing and keyboard scroll
QA, usage and task table cells now have spacing and row borders. All report
table scroll groups are named keyboard-focusable regions with a visible focus
outline. Counts, filters and downloads are unchanged. Run
`npm run test:reports-table-layout-browser`.
[Review0777](docs/reviews/0777-reports-table-layout.md).


### Typed retained OTA value classification
Non-empty retained values must be strings; whitespace remains non-empty.
Malformed nonstrings stay in all-values and raw download, not empty/non-empty
classification. Search still intersects selected filter. Run
`npm run test:ota-value-types-browser`.
[Review0778](docs/reviews/0778-ota-value-classification.md).


### Explicit diagnostic recorded timezone
Diagnostic history recorded times now show their displayed timezone and valid
source datetime metadata. Invalid times remain unavailable. Stored instants,
local order and raw downloads remain unchanged. Run
`npm run test:sync-history-zone-browser`.
[Review0779](docs/reviews/0779-sync-history-zone.md).


### Explicit activity recorded time
Activity now shows medium recorded time with seconds and displayed timezone.
Valid time metadata retains the exact source string, invalid times stay
unavailable. Ordering and raw loaded downloads are unchanged. Run
`npm run test:activity-zone-browser`.
[Review0780](docs/reviews/0780-activity-recorded-zone.md).


### Settings clock timezone labels
Settings token last-use and OTA publication clock labels now include displayed
timezone. Date-only creation labels, malformed fallback, never-used distinction
and source timestamps remain unchanged. Run
`npm run test:settings-time-zone-browser`.
[Review0781](docs/reviews/0781-settings-clock-zone.md).


### Explicit snapshot capture clock identity
Snapshot capture labels show medium time with seconds and displayed timezone,
with exact valid source datetime. Raw loaded identity/restore confirmation,
invalid fallback, ordering and inventory timestamps remain unchanged. Run
`npm run test:snapshot-time-zone-browser`.
[Review0782](docs/reviews/0782-snapshot-capture-zone.md).


### Linked identity displayed timezone
Linked identity times include displayed timezone and exact valid source datetime.
Malformed fallback and unlink safeguards stay unchanged. Run
`npm run test:identities-time-zone-browser`.
[Review0783](docs/reviews/0783-identity-linked-zone.md).


### Editor metadata clock timezone
Comments, replies and saved history now show medium seconds and displayed
timezone with exact valid datetime metadata. Invalid fallback, stored text
and refresh draft preservation are unchanged. Run
`npm run test:editor-time-zone-browser`.
[Review0784](docs/reviews/0784-editor-metadata-zone.md).


### Timezone browser startup checkpoint
Run `npm run test:time-zone-browser-harness` for six real occupied-port startup
regressions. Aborted suites must exit nonzero without application PASS claims.
Full web311 suites/3783 tests and production route recovery22 checks rerun.
[Review0785](docs/reviews/0785-time-zone-browser-harness.md).


### Keyboard access to QA findings columns
Loaded QA findings have a named keyboard-focusable scroll region, visible focus
and arrow-scroll guidance. Narrow detail columns are reachable without changing
findings, filters or downloads. Run `npm run test:qa-table-scroll-browser`.
[Review0786](docs/reviews/0786-qa-keyboard-scroll.md).


### Unknown QA issue types
Unknown or malformed finding types have fixed Unknown issue text and neutral
styling. Known labels, exact filters and raw loaded download stay unchanged.
Run `npm run test:qa-unknown-type-browser`.
[Review0787](docs/reviews/0787-qa-unknown-types.md).


### Report/QA startup command routing
`npm run test:report-qa-harness` supports exact bare-node and reaped-node
commands with explicit per-suite occupied-port variables. Sixteen suites cover
startup failure exits; unknown commands or unmapped additions fail closed.
[Review0788](docs/reviews/0788-report-qa-startup-harness.md).


### QA column relationships
Four QA finding headers declare explicit column scope. Keyboard scroll, empty
projection and full raw download retain their existing behavior. Browser suite
`npm run test:qa-table-scroll-browser` includes missing-scope negative coverage.
[Review0789](docs/reviews/0789-qa-column-scopes.md).


### Report table header relationships
Report leaf headings declare column scope; progress grouped headings declare
column-group scope with matching column groups, including zero or one workflow
column. Counts, search and raw downloads stay unchanged. Run
`npm run test:reports-table-layout-browser`.
[Review0790](docs/reviews/0790-report-header-scopes.md).


### Glossary dynamic column structure
Glossary empty rows span the current translation columns plus Term, Notes and
Actions. Headers declare column scope and Actions has a visible heading.
Responsive cards and local draft/save behavior stay unchanged. Run
`npm run test:glossary-search-metadata-browser`.
[Review0791](docs/reviews/0791-glossary-column-structure.md).


### Glossary startup command routing
`npm run test:glossary-harness` accepts exact bare-node/reaped-node commands and
explicit per-suite occupied-port variables across17 glossary suites. Unknown
commands or unmapped additions fail closed rather than skip startup coverage.
[Review0792](docs/reviews/0792-glossary-startup-routing.md).


### Editor grid column headings
Editor Key, locale and Actions headers declare column scope. Expanded metadata
spans retain their existing locale-aware width, and translation saves/drafts
are unchanged. Run `npm run test:editor-time-zone-browser`.
[Review0793](docs/reviews/0793-editor-column-scopes.md).


### Full web checkpoint after table semantics
Current whole-web inventory312 suites/3796 tests passes. Production route
browser22 checks and six real occupied-port timezone startup suites18 checks
rerun, with forced-zero child negative and restored green verification. No
whole-product/native/sync/provider acceptance claim.
[Review0794](docs/reviews/0794-web-regression-checkpoint.md).


### Typed report headings
Workflow and quality column headings show fixed unavailable text for nonstrings
instead of calling string methods. Valid string transforms, raw source reports
and full downloads stay unchanged. Run
`npm run test:reports-locale-metadata-browser`.
[Review0795](docs/reviews/0795-report-heading-types.md).


### Repository review table column scopes
Comparison and local draft-change headings declare explicit column scope.
Selections, recovery/apply guards, source data and not-applied copy stay unchanged.
Run `npm run test:recovery-reason-browser` for scoped table and denial coverage.
[Review0796](docs/reviews/0796-repository-table-scopes.md).


### Local file comparison column scopes
Six local file comparison headers declare column scope. Explicit draft choices,
unverified baseline/remote status and not-applied behavior stay unchanged.
Run `npm run test:sync-direction-browser`.
[Review0797](docs/reviews/0797-file-preview-column-scopes.md).


### Own glossary input values
Translation inputs display only own map entries; absent prototype-named keys
stay empty rather than inherited values. Raw maps, search, drafts and save
behavior stay unchanged. Run `npm run test:glossary-search-metadata-browser`.
[Review0798](docs/reviews/0798-glossary-own-values.md).


### Glossary edit row identity
Translation edits require the current loaded row or its local-edit lineage;
late events from refreshed/replaced same-ID rows cannot change newer text or
clear local review feedback.
Current-row edits and existing blur-save behavior stay unchanged. Run
`npm run test:glossary-search-metadata-browser`.
[Review0799](docs/reviews/0799-glossary-edit-row-identity.md).


### Rapid glossary input lineage correction
Corrects733 strict identity: rapid keyboard events can reference earlier local
edit snapshots without losing characters. Refresh/reset replacements still
fence stale events. Real keyboard and held-save recovery coverage runs with
`npm run test:glossary-local-text-browser`.
[Review0800](docs/reviews/0800-glossary-rapid-input-lineage.md).


### Glossary keyboard blur-save checkpoint
Local-text browser types actual keyboard drafts and uses Tab to trigger held
saves, verifying exact persisted text and later-edit preservation. Term-detail
focus/save/recovery browser also rerun. No application behavior change.
[Review0801](docs/reviews/0801-glossary-keyboard-blur.md).


### Post-correction whole web checkpoint
After glossary rapid-input correction, exact whole-web inventory312 suites/3820
tests passes. Actual keyboard/Tab save browser15 checks and backend glossary29
assertions rerun; strict-identity negative fails and restored lineage passes.
Production web/API builds pass. No full-product/native/sync/provider claim.
[Review0802](docs/reviews/0802-post-lineage-web-checkpoint.md).


### Glossary blur row lineage
Blur events share the translation edit row resolver: refreshed same-ID snapshots
cannot submit newer drafts, while current local-edit predecessors can save the
latest visible row. Search/attention-hidden blur remains blocked.
[Review0803](docs/reviews/0803-glossary-blur-lineage.md).


### Actual refreshed glossary callback check
Keyboard/save browser retains a prior row across an actual API refresh and
asserts old input/blur callbacks cannot change current text/feedback or send a
save. No application change. Run `npm run test:glossary-local-text-browser`.
[Review0804](docs/reviews/0804-glossary-refresh-event-browser.md).


### Confirmed glossary reset callback check
Reset browser captures a pre-confirmation local-edit row, confirms reset, then
verifies old input/blur callbacks cannot overwrite or save a newer local draft
or clear feedback. No application change. Run
`npm run test:glossary-reset-local-browser`.
[Review0805](docs/reviews/0805-glossary-reset-event-browser.md).


### Post-lineage glossary acceptance checkpoint
Exact17 glossary browsers224 assertions pass after typing/blur/refresh/reset
lineage changes. Glossary17 unit suites257 tests, backend29, startup harness51
plus reset3 checks and cached production builds pass. Staged retries and
interruption details recorded, not whole-product acceptance.
[Review0806](docs/reviews/0806-glossary-acceptance-checkpoint.md).


### Unknown QA issue local filter
Choose Unknown issue to isolate loaded future/malformed issue types, combined
with literal search. Known types and complete raw downloads stay unchanged;
no checks rerun. Run `npm run test:qa-unknown-type-browser`.
[Review0807](docs/reviews/0807-qa-unknown-filter.md).


### Unknown QA filter lifecycle checks
Actual reread keeps Unknown issue/search, clear-search retains the type, empty
scope names the local filter, and departed/new visit handlers are verified.
Test-only, no application change. Run `npm run test:qa-unknown-type-browser`.
[Review0808](docs/reviews/0808-qa-unknown-lifecycle.md).


### Post-unknown-filter QA/web checkpoint
Exact whole-web312 suites3825 tests and9 QA browsers104 assertions pass.
BackendQA23, QA startup harness27 and cached production builds pass. No source
change or broader external acceptance claim.
[Review0809](docs/reviews/0809-qa-web-acceptance-checkpoint.md).


### Departed activity filter guard
Late action/actor callbacks cannot change captured filter state after leaving
Activity. Current filter reads, metadata downloads and pagination unchanged.
Run `npm run test:activity-search-metadata-browser`.
[Review0810](docs/reviews/0810-activity-departed-filters.md).


### Activity local view reset
Reset local view clears loaded-metadata search and restores loaded order only.
Server action/actor/key filters, loaded pages and download feedback stay; no
read or write. Run `npm run test:activity-search-metadata-browser`.
[Review0811](docs/reviews/0811-activity-local-view-reset.md).


### Paginated activity local reset check
Reset local view preserves complete loaded page concatenation and requested
metadata-download feedback, without reading. Held-page unit coverage verifies
later append still lands. Test-only, no app change.
[Review0812](docs/reviews/0812-activity-paginated-local-reset.md).


### Post-local-reset activity/web checkpoint
Exact whole-web312 suites3832 tests and8 activity browsers112 assertions pass.
Backendactivity32 and cached production web/API builds pass. Docs-only checkpoint,
no new source change or broader external acceptance claim.
[Review0813](docs/reviews/0813-activity-web-acceptance-checkpoint.md).


### Unknown loaded snapshot kind filter
Local kind filter now isolates nonboolean/unknown loaded metadata, combines
label search and preserves raw rows and capture/restore behavior.
Run `npm run test:snapshot-metadata-fallback-browser`.
[Review0814](docs/reviews/0814-snapshot-unknown-kind-filter.md).


### Unknown snapshot kind inventory check
Unknown-kind plus no-match label filters still download all loaded metadata,
including raw unknown kinds. Capture draft/receipt and filter choices stay.
Test-only, no application change.
[Review0815](docs/reviews/0815-snapshot-unknown-inventory.md).


### Exact snapshot startup harness routing
Snapshot startup harness validates both supported command forms and every
script's own PG port variable. All15 scripts45 occupied-port checks pass.
Run `npm run test:snapshots-harness` (filterable for bounded batches).
[Review0816](docs/reviews/0816-snapshot-harness-routing.md).


### Post-unknown-kind snapshot/web checkpoint
Exact whole-web312 suites3835 tests and15 snapshot browsers176 assertions pass.
Backend snapshots61 and cached production web/API builds pass. Docs-only
checkpoint, no new source change or broader external acceptance claim.
[Review0817](docs/reviews/0817-snapshot-web-acceptance-checkpoint.md).


### Departed report scope guard
Late branch/usage-window callbacks cannot change captured report scope after
leaving. Current exact scope reads and independent dashboards unchanged.
Run `npm run test:reports-locale-search-browser`.
[Review0818](docs/reviews/0818-reports-departed-scope.md).


### Usage-window newest read check
Actual held seven-day response cannot overwrite later selected ninety-day
usage figures; branch/task reads stay independent. Numeric native options now
resolved correctly by browser fixture. Test-only, no app change.
[Review0819](docs/reviews/0819-report-usage-window-race.md).


### Project export usage-window race check
Pending newest usage window blocks export. After out-of-order reads settle,
serialized project dashboard uses newest loaded usage and independent task
cutoff without sibling reads. Test-only, no app change or saved-file claim.
[Review0820](docs/reviews/0820-report-window-export-race.md).


### Reports integration checkpoint
Seven affected suites94 tests, seven real-browser flows91 assertions, backend
reports118 checks and reports-only startup harness21 checks pass. Cached builds
verified. Scope/export guards covered; no full-product acceptance claim.
[Review0821](docs/reviews/0821-reports-integration-checkpoint.md).


### Reports project-reuse export check
Old project usage/task success or failure cannot replace current dashboards,
feedback or actual downloaded payload after route reuse. Test-only coverage.
[Review0822](docs/reviews/0822-reports-project-reuse-export.md).


### Branch paired-read export check
Current progress alone cannot enable export without current quality. Older
branch success/failure cannot change latest payload or feedback. Test-only.
[Review0823](docs/reviews/0823-report-branch-pair-export.md).


### Report/QA harness port preflight
Run `npm run test:report-browser-preflight` for fast command-shape and exact
PostgreSQL-override checks across16 registry entries. Preflight is not browser
acceptance; occupied-port startup checks remain separate.
[Review0824](docs/reviews/0824-report-qa-port-preflight.md).


### Report/QA harness named script binding
Fast preflight binds each package label to its exact convention-named script,
rejects same-port aliases and verifies all16 expected registry labels.
[Review0825](docs/reviews/0825-report-qa-script-identity.md).


### Loaded usage action search
Literal case-insensitive local action-code search, loaded-row count and clear
control. Event/actor/task totals and full raw export remain unchanged, no new
reads. Query survives usage refresh/window changes and resets per project.
[Review0826](docs/reviews/0826-reports-usage-action-search.md).


### Whole-web and reports regression checkpoint
Current313 web suites3847 tests pass in exact disjoint partitions. All seven
reports browser flows106 assertions, backend reports118 and preflight10 checks
pass. Cached builds verified; not full-product or external acceptance.
[Review0827](docs/reviews/0827-web-reports-regression-checkpoint.md).


### Usage search read-lifecycle regression
Latest local query survives held reads and failed/successful retries without
extra reads or filtering raw downloads. Test-only lifecycle coverage.
[Review0828](docs/reviews/0828-usage-search-refresh-lifecycle.md).


### Reset report local searches
One local control clears branch-locale and usage-action searches, including
hidden unavailable usage query. Branch/window/data/downloads and feedback
stay unchanged; no reads or branch-option refresh.
[Review0829](docs/reviews/0829-reports-local-search-reset.md).


### Reset during held usage regression
Cleared local searches stay cleared after held usage response completes;
sibling figures, request count and full downloaded actions stay unchanged.
[Review0830](docs/reviews/0830-reports-reset-held-usage.md).


### Departed OTA pagination guard
Captured previous/next callbacks cannot change retained bundle page after
departure. Active navigation and full raw download unchanged.
[Review0831](docs/reviews/0831-ota-departed-pagination.md).


### OTA browser harness inventory
All six OTA browser commands now discovered and exact script/port validated.
Run `npm run test:ota-browser-preflight` for fast inventory checks; actual
occupied-port startup checks remain separate from product browser acceptance.
[Review0832](docs/reviews/0832-ota-harness-inventory.md).


### OTA integration checkpoint
Five affected web suites49 tests, six actual OTA browser flows74 assertions,
backend OTA46 checks and fast preflights pass. Cached builds verified. This
is retained-bundle coverage, not native/client delivery acceptance.
[Review0833](docs/reviews/0833-ota-integration-checkpoint.md).


### Reset OTA bundle local view
Clears search/value filter and returns first loaded page without refreshing,
changing retained publication or trimming full download. Available for hidden
local filters while report loading/unavailable; departed callback fenced.
[Review0834](docs/reviews/0834-ota-local-view-reset.md).


### OTA reset during held refresh regression
Reset clears hidden local filters while retained refresh stays pending.
Response does not resurrect filters; full raw retained download unchanged.
[Review0835](docs/reviews/0835-ota-reset-held-refresh.md).


### Nonempty departed OTA local-view proof
Actual browser leaves with nonempty filters before captured reset/search/page/
refresh calls. Exact state and read count preserved; guard-removal negative
now fails the targeted assertion. Test-only strengthening.
[Review0836](docs/reviews/0836-ota-departed-reset-proof.md).


### Nonempty departed Reports reset proof
Actual browser leaves with both queries nonempty before captured reset/query/
download/refresh calls. Exact state and reads preserved; guard-removal negative
fails the targeted assertion. Test-only strengthening.
[Review0837](docs/reviews/0837-reports-departed-reset-proof.md).


### Whole-web reset/lifecycle checkpoint
Current315 web suites3863 tests pass in exact disjoint partitions. Selected
Reports/OTA browsers56 assertions, backend reports118/OTA46 and preflights
pass. Cached builds verified; not full-product or external acceptance.
[Review0838](docs/reviews/0838-web-reset-lifecycle-checkpoint.md).


### OTA failed-read local reset regression
Reset hidden filters without clearing failure or enabling stale export.
Successful retry keeps cleared first page and full original retained download.
[Review0839](docs/reviews/0839-ota-reset-failure-retry.md).


### OTA local-reset integration checkpoint
All six OTA browsers83 assertions, six affected suites55 tests, backend OTA46
and fast exact inventory preflight pass after local reset/lifecycle checks.
Cached builds verified; no native/client-delivery acceptance claim.
[Review0840](docs/reviews/0840-ota-local-reset-integration.md).


### OTA version storage-range guard
Out-of-range version input returns400 before Prisma lookup instead of500.
Actual HTTP/PostgreSQL regression:54 checks; signed-int32 absent values
retain404. No UI change or broader acceptance claim.
[Review0841](docs/reviews/0841-ota-version-storage-range.md).


### OTA exact prototype-named keys
Valid __proto__ and other prototype-named flat keys survive publish/storage,
latest and pinned downloads with exact digests. Backend62 checks pass.
Republish to include keys omitted by older publications; history stays immutable.
[Review0842](docs/reviews/0842-ota-prototype-key-preservation.md).


### OTA prototype-key browser proof
Real stored __proto__ key is searchable literally and actual downloaded JSON
keeps all51 retained values and prototype-named own keys. Browser12/backend62
checks pass; pre776 implementation fails the two new checks.
[Review0843](docs/reviews/0843-ota-prototype-browser-download.md).


### OTA storage integration checkpoint
All six OTA browser flows85 assertions, six affected unit suites55 tests,
backend62 and exact inventory preflight3 checks pass after version/storage
corrections. No native/client-delivery acceptance claim.
[Review0844](docs/reviews/0844-ota-storage-integration.md).


### OTA payload rollback proof
Forced real PostgreSQL payload-write failure leaves no placeholder release,
audit or readable empty bundle. Retry starts at1 with exact retained keys.
Backend68 checks pass; transaction-boundary mutation fails as expected.
[Review0845](docs/reviews/0845-ota-payload-rollback.md).


### OTA retained-release rollback proof
Failed next payload write preserves previous body/ETag/304, list identity and
audit; retry uses version2 without changing pinned version1. Backend76 checks
pass; targeted version2 transaction mutation fails6 new checks.
[Review0846](docs/reviews/0846-ota-retained-payload-rollback.md).


### Bundle format own-entry validation
Inherited object names are unsupported formats: import/export now return400
instead of500 or misleading201. All216 real format integration checks pass,
including8 new negative cases; all12 supported formats preserved.
[Review0847](docs/reviews/0847-bundle-format-own-dispatch.md).


### Flutter ARB exact prototype-named keys
ARB exports preserve valid __proto__ plain/plural entries as literal own data.
Single endpoint and bundle regression pass; unit10 and formats218 checks green.
Metadata/ICU subset rules unchanged.
[Review0848](docs/reviews/0848-arb-prototype-key-preservation.md).


### Import explicit plural metadata only
Valid prototype-named plain entries no longer inherit missing plural forms.
Mixed ARB import preserves all entries; explicit special-name plural upgrade
still works. Actual formats222 checks pass.
[Review0849](docs/reviews/0849-import-own-plural-metadata.md).


### PO exact prototype-named plural keys
Valid __proto__ msgid retains value and explicit plural forms on import,
exports both slots and reimports unchanged. Real formats226 checks pass.
Existing PO/CLDR subset unchanged.
[Review0850](docs/reviews/0850-po-prototype-plural-preservation.md).


### Format/import own-data checkpoint
All11 format unit suites108 tests, real formats226 checks and focused editor
bundle-import/export browsers13 assertions pass after prototype-key fixes.
No extra format support or whole-product acceptance claim.
[Review0851](docs/reviews/0851-format-prototype-integration.md).


### Import preview plural-only edits
Dry-run counts explicit plural-form changes even when plain other value stays
the same. Preview stays read-only and matches actual write counters in the
regression; real formats230 checks pass.
[Review0852](docs/reviews/0852-preview-plural-only-change.md).


### POT dry-run blank preservation
Template preview counts existing nonempty translations as unchanged instead
of replacements, matching actual preserve-blank import. Fresh blanks remain
writes; real formats234 checks pass.
[Review0853](docs/reviews/0853-preview-pot-preserve-blank.md).


### Plural-only preview across formats
ARB, Android XML and stringsdict real regressions prove read-only preview
matches plural-only actual edits and unchanged repeats. Formats249 checks
pass; removing forms comparison fails targeted checks.
[Review0854](docs/reviews/0854-plural-preview-cross-format.md).


### Preview plural validation
Dry-run shares actual import CLDR/required-other checks before counting writes.
Mixed invalid/valid forms predict partial results without writes; actual
formats257 checks pass.
[Review0855](docs/reviews/0855-preview-plural-validation.md).


### Existing plural preview validation proof
Invalid updates to retained plural keys predict failure with unchanged neighbor
and zero writes, matching actual import while preserving exact prior forms.
Formats265 checks pass; absent-key-only validation mutation fails4 new checks.
[Review0856](docs/reviews/0856-existing-plural-preview-validation.md).


### Preview task-lock precedence proof
Invalid plural input on a locked key reports task lock before forms validation,
matching actual member import and preserving prior data. Formats269 checks
pass; skipping plural preview lock fails targeted guidance check.
[Review0857](docs/reviews/0857-preview-lock-plural-precedence.md).


### Import preview integration checkpoint
Format units11suites108tests, real formats269 checks and focused editor
import-scope/drafts browsers10 assertions pass after preview corrections.
No whole-product or full preview-parity claim.
[Review0858](docs/reviews/0858-import-preview-integration.md).


### Actual editor preview file proof
Real POT/ARB file previews show corrected preserve-blank/plural-only counters
and leave keys/forms/import runs unchanged. Import-scope browser9 assertions
and formats269 checks pass; old POT comparison fails targeted browser check.
[Review0859](docs/reviews/0859-editor-preview-plural-pot-browser.md).


### Actual invalid plural file preview proof
Android XML file preview shows one valid write and one missing-other failure
without creating keys or import runs. Import-scope browser11 assertions and
formats269 checks pass; removing validation fails visible browser check.
[Review0860](docs/reviews/0860-editor-preview-invalid-plural-browser.md).


### Backend storage/preview checkpoint
Full API units33suites290tests, editor import units2/26, real formats269 and
OTA76 checks pass after storage/preview corrections. No full-product or
external-provider acceptance claim.
[Review0861](docs/reviews/0861-api-storage-preview-checkpoint.md).


### OTA duplicate query fail-closed proof
Repeated scalar scope/pin queries retain404 even with a valid validator, never
selecting first value or false304. Actual OTA81 checks pass; comma-first
mutation fails all5 new checks. Test-only, no changed API contract.
[Review0862](docs/reviews/0862-ota-duplicate-query-fail-closed.md).


### Whole-web storage/preview checkpoint
Fresh exact inventory315 web suites3864 tests passes in disjoint158/157-path
partitions. Real formats269/OTA81 checks pass; builds/docs green. No whole-
product, all-browser or external-provider acceptance claim.
[Review0863](docs/reviews/0863-web-storage-preview-checkpoint.md).


### OTA quoted validator syntax
OTA weak ETag now includes closing quote while keeping exact scope identity.
Old malformed cache validators get one200 refresh; payload unchanged. Actual
OTA82 checks pass, including grammar regression.
[Review0864](docs/reviews/0864-ota-quoted-etag.md).


### OTA conditional validator lists
OTA conditional GET now compares weak/strong-equivalent validators in quoted
lists and handles standalone wildcard after authorization/scope selection.
Malformed fields do not yield cache hits. Actual OTA96 checks and whole API
34 suites318 tests pass. [Review0865](docs/reviews/0865-ota-conditional-validator-lists.md).


### OTA HEAD and conditional authorization proof
Actual HTTP HEAD preserves status/cache metadata with empty body for all
conditional forms. Wildcard/list requests still reject revoked access and
wrong publication pins. OTA108 checks pass; no application change.
[Review0866](docs/reviews/0866-ota-head-auth-conditional-proof.md).


### SDK selected304 response validator
SDK returns actual response ETag on304, not request list/wildcard/strong-form
expression. Missing header stays null. Real SDK20 and OTA108 checks pass.
[Review0867](docs/reviews/0867-sdk-selected-304-validator.md).


### SDK optional OTA publication pin
SDK latest/version accepts publicationId alongside branch/etag. Invalid pins
reject rather than falling back; old pins cannot select recreated branchv1.
Real SDK33 and OTA108 checks pass. No registry publication.
[Review0868](docs/reviews/0868-sdk-publication-pin.md).


### SDK retained publication pin proof
Old pin rejects on latest after newer publish, but retained version keeps exact
bytes/validator and conditional304. Query-like pins stay one encoded value.
Real SDK38 and OTA108 checks pass, no application change.
[Review0869](docs/reviews/0869-sdk-retained-pin-query-proof.md).


### OTA conditional and SDK checkpoint
Fresh six OTA browser flows85 assertions pass, plus whole API34/318,
SDK38/OTA108, builds and preflight3. Scoped integration, not external delivery
or whole-web acceptance. [Review0870](docs/reviews/0870-ota-conditional-sdk-checkpoint.md).


### SDK version locale path encoding
Version locale is one encoded path component, so query/fragment-like text cannot
silently select another scope. Real SDK42/OTA108 checks pass.
[Review0871](docs/reviews/0871-sdk-version-locale-path.md).


### SDK OTA project/version path components
OTA helpers encode project/version path components; runtime query-like inputs
cannot select existing endpoints. SDK46/OTA108 pass. Malformed project UUID
server responses remain generic500, not claimed fixed.
[Review0872](docs/reviews/0872-sdk-ota-path-components.md).


### OTA malformed project UUID validation
All four OTA routes reject malformed project IDs400 after authentication,
closing806 generic500 gap. OTA117/SDK46 and API34 suites318 tests pass.
[Review0873](docs/reviews/0873-ota-project-uuid-validation.md).


### SDK import/export locale path encoding
Literal locale/format path values cannot redirect branch reads or imports.
Rejected locale import leaves branch unchanged. Unknown read locale may still
return empty data. SDK51/OTA117 pass.
[Review0874](docs/reviews/0874-sdk-import-export-locale-path.md).


### SDK named helper identifier path encoding
Remaining named-helper project/key components now encoded. Query/path-like
identifiers cannot substitute endpoints or redirect writes. SDK60/OTA117 pass;
non-OTA server malformed-ID500 behavior is not claimed fixed.
[Review0875](docs/reviews/0875-sdk-helper-identifier-path.md).


### SDK named-helper dot-segment guard
Dot-only path components reject locally before fetch instead of URL scope
normalization. SDK66/OTA117 checks pass. Generic request(path) unchanged.
[Review0876](docs/reviews/0876-sdk-dot-segment-guard.md).


### SDK named-helper URL contract
npm run test:sdk-path checks16 component slots and both dot forms,49 fast
checks. Real SDK66/OTA117 remain green. No SDK implementation change.
[Review0877](docs/reviews/0877-sdk-path-contract.md).


### SDK query option contract
Fast SDK URL contract58 checks now covers literal query options, empty pin and
dryRun. Real SDK66/OTA117 pass; no SDK implementation change.
[Review0878](docs/reviews/0878-sdk-query-contract.md).

The current `npm run test:sdk-path` suite covers numeric OTA version bounds
for both version readers and encoded project, locale and branch values for
text imports. [Review1328](docs/reviews/1328-sdk-url-contract-refresh.md).


### SDK startup fail-closed proof
Real SDK occupied-port startup abort now exits nonzero, not false green.
Harness3/SDK66/URL58/OTA117 pass. No SDK library change.
[Review0879](docs/reviews/0879-sdk-startup-fail-closed.md).


### SDK empty named-helper path guard
Empty components reject locally before fetch, including project get rather
than collection lookup. URL74/SDK67/harness3/OTA117 pass.
[Review0880](docs/reviews/0880-sdk-empty-path-components.md).


### SDK automatic redirects disabled
SDK requests reject HTTP redirects so API tokens are not forwarded to redirect
targets. Configure final API URL directly. Local fake-token redirect6 checks,
SDK67/URL74/harness3/OTA117 pass. Custom fetchImpl must honor redirect options.
[Review0881](docs/reviews/0881-sdk-no-automatic-redirects.md).


### SDK redirect status/method proof
Local redirect matrix100 checks covers five statuses, same/cross origins and
reads/writes. SDK67/URL74/harness3/OTA117 pass; no SDK implementation change.
[Review0882](docs/reviews/0882-sdk-redirect-status-method-matrix.md).


### SDK scope/transport integration checkpoint
Fresh API34 suites318 tests, formats269, SDK67/OTA117, URL74/redirect100/
startup3 pass. Scoped local integration, not provider/native/browser acceptance.
[Review0883](docs/reviews/0883-sdk-scope-transport-checkpoint.md).


### SDK revoked cached-OTA proof
Revoked token exact/list/wildcard latest/version requests reject401 rather than
cached success. SDK73/URL74/redirect100/harness3/OTA117 pass, no SDK change.
[Review0884](docs/reviews/0884-sdk-revoked-cache-proof.md).


### SDK explicit JSON body preservation
Generic request preserves false/0/null/empty-string JSON bodies; only undefined
omits payload. Endpoint schema acceptance unchanged. Contract81/SDK73/
redirect100/startup3/OTA117 pass. [Review0885](docs/reviews/0885-sdk-json-body-preservation.md).


### SDK export error scope context
Export errors retain full requested project/locale/format/branch path and
consistent validation-list messages. Error3/URL81/SDK73/redirect100/startup3/
OTA117 pass. [Review0886](docs/reviews/0886-sdk-export-error-context.md).


### SDK OTA malformed JSON error context
Digest-matching invalid JSON returns scoped fixed OpenLocaleError instead of
bare parser error. No bundle-schema validation claim. Error5/SDK73/URL81/
redirect100/startup3/OTA117 pass. [Review0887](docs/reviews/0887-sdk-ota-json-error.md).


### SDK OTA minimum shape validation
Digest-matching JSON must satisfy typed required bundle fields. Literal keys,
empty values and additive metadata preserved. Error16/SDK73/URL81/redirect100/
startup3/OTA117 pass. [Review0888](docs/reviews/0888-sdk-ota-required-shape.md).


### SDK OTA requested scope validation
Digest-valid bundles must match requested branch and specific version. Not full
identity/authenticity validation. Error19/SDK73/URL81/redirect100/startup3/
OTA117 pass. [Review0889](docs/reviews/0889-sdk-ota-requested-scope.md).


### SDK OTA optional locale scope validation
Supplied response locale must match request; absent locale retains minimum-type
compatibility. Error26/SDK73/URL81/redirect100/startup3/OTA117 pass.
[Review0890](docs/reviews/0890-sdk-ota-optional-locale.md).


### SDK integrity validation-order proof
Digest rejection precedes JSON/shape/scope interpretation. Error35/SDK73/URL81/
redirect100/startup3/OTA117 pass. No SDK implementation change.
[Review0891](docs/reviews/0891-sdk-integrity-validation-order.md).


### SDK HTTP error precedence proof
Request/export/OTA retain HTTP error status/scope before integrity or parser
errors. Error44/SDK73/URL81/redirect100/startup3/OTA117 pass, no SDK change.
[Review0892](docs/reviews/0892-sdk-http-error-precedence.md).


### SDK validation integration checkpoint
Fresh API34/318, formats269, SDK73/OTA117, error44/URL81/redirect100/startup3
pass. Scoped local integration, not browser/native/provider acceptance.
[Review0893](docs/reviews/0893-sdk-validation-checkpoint.md).


### SDK OTA typed result narrowing
OtaPull is a discriminated union: fresh response requires bundle/digest,304 has
no bundle. Strict compile regression and SDK73/OTA117 contracts pass. Type
alias replaces old interface, no runtime change.
[Review0894](docs/reviews/0894-sdk-ota-result-narrowing.md).


### SDK package declaration export
NodeNext package import resolves SDK declarations and OTA narrowing, not implicit
any. Isolated package strict-types/runtime2 checks pass with existing contracts.
Private package remains unpublished. [Review0895](docs/reviews/0895-sdk-package-type-export.md).


### Whole-web and SDK type checkpoint
Fresh whole-web315 suites3864 tests pass in disjoint158/157 groups with exact
inventory union. SDK package/types/contracts/real HTTP checks green. No browser
acceptance claim. [Review0896](docs/reviews/0896-web-sdk-type-checkpoint.md).


### SDK OTA stored version range
Parsed OTA versions stay within positive int32 storage range. Error47 and
SDK73/OTA117 plus type/transport contracts pass; valid maximum preserved.
[Review0897](docs/reviews/0897-sdk-ota-int32-version.md).


### SDK OTA exact-byte integrity
OTA digest checks hash received bytes before UTF-8 decoding, including BOMs
and malformed byte sequences. Error50 and SDK73/OTA117 plus type/transport
contracts pass. [Review0898](docs/reviews/0898-sdk-ota-exact-bytes.md).


### SDK OTA strict UTF-8
Digest-valid malformed encoding rejects instead of silently replacing bytes
in translations. Six malformed classes and four valid Unicode cases tested;
error66 and SDK73/OTA117 plus type/transport contracts pass.
[Review0899](docs/reviews/0899-sdk-ota-strict-utf8.md).


### SDK crypto provider checkpoint
`npm run test:sdk-crypto` runs the full66-check error contract under isolated
WebCrypto and Node fallback providers (132 checks). Provider-use/count/exit
proofs and negative probes pass. [Review0900](docs/reviews/0900-sdk-crypto-providers.md).


### Native browser SDK primitives
`npm run test:sdk-browser` proves eight SDK ESM/WebCrypto/UTF-8/304 cases in
local Chromium with synthetic responses and blocked unexpected requests.
Not UI, CORS or cross-browser acceptance. [Review0901](docs/reviews/0901-sdk-native-browser.md).


### SDK native browser HTTP
Browser11 now includes actual default fetch against a local fixture server:
fresh Unicode bundle, conditional304 and tampered-byte rejection, with exact
request headers checked. Not built-API/CORS acceptance.
[Review0902](docs/reviews/0902-sdk-browser-http.md).


### Native browser SDK redirect rejection
Browser21 includes five redirect statuses on request/OTA GET with zero
redirect-destination requests and exact source headers. Local fake-token
fixtures only; not cross-origin/CORS proof.
[Review0903](docs/reviews/0903-sdk-browser-redirects.md).


### Native browser SDK POST redirects
Browser26 includes POST rejection for five redirect statuses, exact15 source
methods/bodies/headers and zero destination requests. Local fixture only.
[Review0904](docs/reviews/0904-sdk-browser-post-redirects.md).


### Fresh API and SDK checkpoint
Uncached API build, API34/318, real HTTP/PostgreSQL formats269, SDK73/OTA117,
native browser26 and digest providers2/132 pass with type/transport contracts.
No new application-browser or external acceptance claim.
[Review0905](docs/reviews/0905-api-sdk-checkpoint.md).


### Project read UUID validation
GET project rejects malformed IDs with400 before database lookup; valid absent
UUID remains404 and unauthenticated malformed stays401. Real SDK79/API34/318
and OTA117 pass. Other project routes not covered by this change.
[Review0906](docs/reviews/0906-project-read-uuid.md).


### Key entry project UUID validation
Key list/create reject malformed project IDs with400, retaining missing404 and
unauthenticated401. Real SDK89/API34/318 and OTA117 pass. Other key routes
unchanged. [Review0907](docs/reviews/0907-key-entry-project-uuid.md).


### Translation PUT UUID validation
Translation upsert rejects malformed project/key IDs400, retains absent404 and
auth401, and preserves saved translation after invalid requests. SDK97 and
API34/318/OTA117 pass. Other translation routes unchanged.
[Review0908](docs/reviews/0908-translation-put-uuid.md).


### JSON entry project UUID validation
JSON export/live import/preview reject malformed project IDs400, retaining
absent404/auth401 and saved translations. SDK110/API34/318/formats269/OTA117
pass. Format-specific routes unchanged.
[Review0909](docs/reviews/0909-json-entry-project-uuid.md).


### Locale format export project UUID validation
Eleven format-specific locale exports reject malformed project IDs400, retain
absent404/auth401. SDK154/API34/318/formats269/OTA117 pass. ZIP/TMX unchanged.
[Review0910](docs/reviews/0910-format-export-project-uuid.md).


### Translation history/status UUID validation
Per-key history/status reject malformed project/key IDs400, retain absent404/
auth401. SDK168/API34/318/status-history14/OTA117 pass. Bulk status unchanged.
[Review0911](docs/reviews/0911-history-status-uuid.md).


### Translation read helper UUID validation
ZIP/TMX export, TM suggestions and import-run list reject malformed project
IDs400 with absent404/auth401 retained. SDK184/API34/318/formats269/TM18/OTA117
pass. Bulk status/ZIP import unchanged.
[Review0912](docs/reviews/0912-translation-read-project-uuid.md).


### Bulk status and ZIP import project UUID validation
Both routes reject malformed project IDs400, retaining absent404/auth401 and
saved translations. SDK193/API34/318/formats269/review34/OTA117 pass. Translation
controller project/key path IDs now validated; not body/query IDs or whole API.
[Review0913](docs/reviews/0913-bulk-zip-project-uuid.md).


### Key update/tags/delete UUID validation
Three key writes reject malformed project/key IDs400, retain absent404/auth401
and original key data. SDK215/API34/318/tags9/OTA117 pass. Comments/screenshots
unchanged. [Review0914](docs/reviews/0914-key-write-uuids.md).


### Comment path UUID validation
Comment list/add/delete reject malformed project/key/comment path IDs400,
retain absent404/auth401 and original comment. SDK234/API34/318/comments33/
OTA117 pass. Screenshot routes unchanged.
[Review0915](docs/reviews/0915-comment-path-uuids.md).


### Screenshot path UUID validation
Upload/list/download/delete reject malformed project/key/screenshot IDs400,
retain absent404/auth401 and original metadata/bytes. Screenshot45/API34/318/
SDK234/OTA117 pass. Key-controller UUID path IDs covered, not body/query IDs.
[Review0916](docs/reviews/0916-screenshot-path-uuids.md).


### Project and locale write UUID validation
Update/delete/locale add/remove reject malformed project IDs400, retain absent
404/auth401 and original name/locales. SDK251/API34/318/OTA117 pass. Member/group
routes unchanged. [Review0917](docs/reviews/0917-project-write-uuids.md).


### Project member path UUID validation
Member list/add/update/remove reject malformed project/user IDs400, retain
absent404/auth401 and existing roles. SDK274/API34/318/permissions50/OTA117 pass.
Group routes unchanged. [Review0918](docs/reviews/0918-member-path-uuids.md).


### Group path UUID validation
Group CRUD/membership routes reject malformed UUIDs400, preserving missing/auth
statuses and group data. SDK305/API34/318/groups44/OTA117 pass. Projects controller
UUID path IDs covered, not locale codes/body/query IDs or whole API.
[Review0919](docs/reviews/0919-group-path-uuids.md).


### UUID rollout authorization checkpoint
Fresh real HTTP/PostgreSQL auth29/permissions50/groups44/comments33/screenshots45/
formats269/SDK305/OTA117 pass (892 checks), plus SDK browser/type/transport
contracts. Not whole-API UUID coverage.
[Review0920](docs/reviews/0920-uuid-authorization-checkpoint.md).


### Branch path UUID validation
Branch routes reject malformed project/branch IDs400 with absent404/auth401/
session-only token403 preserved. SDK332/API34/318/branches56/OTA117 pass.
[Review0921](docs/reviews/0921-branch-path-uuids.md).


### Snapshot path UUID validation
List/create/restore reject malformed project/snapshot IDs400, retain absent404/
auth401 and saved data. SDK344/API34/318/snapshots61/OTA117 pass.
[Review0922](docs/reviews/0922-snapshot-path-uuids.md).


### Task path UUID validation
List/create/update/delete reject malformed project/task IDs400, retain absent404/
auth401 and task list. SDK361/API34/318/tasks80/OTA117 pass. Body/query unchanged.
[Review0923](docs/reviews/0923-task-path-uuids.md).


### Glossary path UUID validation
Glossary CRUD rejects malformed project/term IDs400, retains absent404/auth401
and glossary state. SDK378/API34/318/glossary29/OTA117 pass.
[Review0924](docs/reviews/0924-glossary-path-uuids.md).


### QA/activity project UUID validation
QA/activity reads reject malformed project IDs400, retaining absent404/auth401.
SDK386/API34/318/QA23/activity32/OTA117 pass. Query filters unchanged.
[Review0925](docs/reviews/0925-qa-activity-project-uuid.md).


### Webhook path UUID validation
Webhook CRUD/delivery list reject malformed project/hook IDs400, retain absent
404/auth401 and configuration. SDK408/API34/318/webhooks45/OTA117 pass. No worker
or delivery behavior change. [Review0926](docs/reviews/0926-webhook-path-uuids.md).


### Automation path UUID validation
Automation CRUD rejects malformed project/rule IDs400, retains absent404/auth401
and rules. SDK425/API34/318/automations132/OTA117 pass. Default workers unchanged.
[Review0927](docs/reviews/0927-automation-path-uuids.md).


### Machine-translation path UUID validation
MT provider CRUD/pretranslation rejects malformed project/provider path IDs400,
retains absent404/auth401, and preserves providers/translations. SDK445/API34/318/
MT55/OTA117 pass. Local pseudo driver only, no external MT setup or UI change.
[Review0928](docs/reviews/0928-mt-path-uuids.md).


### Token-revocation path validation
Malformed token IDs return400 after session/step-up checks, not database500.
Absent/foreign valid404 and unauthenticated401/API-token403 preserved. Auth token
suite45/authz29/2FA37/API34/318/SDK445/OTA117 pass. Local fixtures only, no UI change.
[Review0929](docs/reviews/0929-token-revocation-path.md).


### Activity query UUID validation
Activity actor/cursor filters reject malformed and repeated identifiers400 after
membership checks; unauthenticated401/nonmember404, empty filters, unknown valid
UUIDs and pagination retained. Activity52/API34/318/SDK445/OTA117 pass. No UI change.
[Review0930](docs/reviews/0930-activity-query-uuids.md).


### Activity page-size validation
Activity rejects fractional/non-finite/nonnumeric/repeated page sizes400 instead
of silently coercing them. Default50, integer clamping1..100 and membership/auth
precedence retained. Activity69/API34/318/SDK445/OTA117 pass. No UI change.
[Review0931](docs/reviews/0931-activity-page-size.md).


### Task-list status validation
Task lists reject invalid/repeated status filters400 instead of database500,
after membership checks. Auth401/nonmember404, empty filter and supported enum
values/mine combinations retained. Tasks91/API34/318/SDK445/OTA117 pass. No UI change.
[Review0932](docs/reviews/0932-task-list-status.md).


### QA repeated-filter validation
QA rejects repeated locale/branch queries400 after membership, rather than empty
issues200 or unknown-branch404 from implicit array coercion. Empty/default/unknown
string behavior retained. QA40/API34/318/SDK445/OTA117 pass. No UI change.
[Review0933](docs/reviews/0933-qa-query-shapes.md).


### Activity text-filter query shapes
Activity rejects repeated action/key queries400 rather than implicit array-to-text
filtering. Auth401/membership404, empty/unknown strings and existing action/key
combinations retained. Activity84/API34/318/SDK445/OTA117 pass. No UI change.
[Review0934](docs/reviews/0934-activity-text-query-shapes.md).


### Translation-memory suggestion query shapes
TM suggestions reject repeated locale/source queries400 after membership, avoiding
implicit source coercion. Empty/missing/whitespace source and ordinary target-locale
validation retained. TM34/API34/318/SDK445/OTA117 pass. No UI change.
[Review0935](docs/reviews/0935-tm-suggestion-query-shapes.md).


### Comment-list locale query shapes
Comment lists reject repeated locale queries400 after project/key checks instead
of implicit text coercion. Auth401/nonmember or missing-key404, empty filter and
unknown-locale global comments retained. Comments48/API34/318/SDK445/OTA117 pass.
[Review0936](docs/reviews/0936-comment-locale-query-shape.md). No UI change.


### Cross-controller query validation checkpoint
Fresh local PostgreSQL/HTTP checkpoint: tasks91/comments48/activity84/QA40/TM34/
tokens45/authz29/MT55/SDK445/OTA117, 988 integration assertions. Uncached API34/318
and SDK contracts pass. No new behavior or UI change; external gaps unchanged.
[Review0937](docs/reviews/0937-query-validation-checkpoint.md).


### OTA branch query shape validation
OTA latest/version pulls reject repeated branch queries400 after membership,
previously404 from implicit coercion. Default/main/unknown string branch behavior
and conditional caching retained. OTA141/API34/318/SDK445 pass. No UI change.
[Review0938](docs/reviews/0938-ota-branch-query-shape.md).


### OTA locale/publication query shapes
OTA pulls reject repeated locale/publicationId queries400 after membership rather
than coerced404. Missing/empty/unknown strings and valid pins/cache behavior
retained. OTA166/API34/318/SDK445 pass. No UI change.
[Review0939](docs/reviews/0939-ota-scalar-query-shapes.md).


### Task-list assignee query shape
Task lists reject repeated assignee queries400 after membership rather than
silently ignoring mine filtering. Single me/empty/other strings and status/group
combinations retained. Tasks103/API34/318/SDK445/OTA166 pass. No UI change.
[Review0940](docs/reviews/0940-task-assignee-query-shape.md).


### JSON export branch query shape
JSON exports reject repeated branch queries400 after membership rather than
coerced404. Empty/main/unknown string branch behavior and export data retained.
SDK458/API34/318/formats269/OTA166 pass. No UI change.
[Review0941](docs/reviews/0941-json-export-branch-shape.md).


### CSV export query shapes
CSV exports reject repeated branch/mode queries400 after access checks. Single
raw/safe/default output, unknown mode fallback and branch behavior retained.
Formats294/API34/318/SDK458/OTA166 pass. No UI change.
[Review0942](docs/reviews/0942-csv-export-query-shapes.md).


### Remaining locale-format branch query shapes
Ten locale-format exports reject repeated branches400 after membership. Empty/main
compatibility and unknown branch404 retained. Formats374/API34/318/SDK458/OTA166
pass. Bundle/import query metadata unchanged. No UI change.
[Review0943](docs/reviews/0943-format-export-branch-shapes.md).


### Export-bundle query shapes
Export bundles reject repeated branch/mode queries400 after format/access checks.
Default ZIP bytes, branch compatibility and raw/safe CSV retained. Formats420/
API34/318/SDK458/OTA166 pass. Import query metadata unchanged. No UI change.
[Review0944](docs/reviews/0944-export-bundle-query-shapes.md).


### Import preview query safety
Import dispatch rejects repeated dryRun/branch400 after locale write checks.
Prevents duplicate dryRun=true becoming a real import. Invalid requests create
no keys/runs/snapshots. SDK475/formats420/permissions50/API34/318/OTA166 pass.
[Review0945](docs/reviews/0945-import-query-safety.md). No UI change.


### Import-bundle branch query shape
ZIP imports reject repeated branch400 after format/membership checks, before
archive parsing or locale dispatch. No keys/runs/snapshots from invalid queries.
Formats430/permissions50/API34/318/SDK475/OTA166 pass. No UI change.
[Review0946](docs/reviews/0946-import-bundle-branch-shape.md).


### JSON export shape-selector validation
JSON export rejects repeated flat/format queries400 after membership rather than
silently changing nested/flat output. Single-selector precedence/defaults retained.
SDK500/formats430/API34/318/OTA166 pass. No UI change.
[Review0947](docs/reviews/0947-json-shape-selector-queries.md).


### Fresh web/API and import-export checkpoint
Uncached web/API builds, web315/3864 (three disjoint shards), API34/318 pass.
Fresh formats430/SDK500/OTA166/permissions50 =1146 integration checks plus SDK
contracts pass. Staged, not uninterrupted; no new UI/browser acceptance claim.
[Review0948](docs/reviews/0948-web-api-import-export-checkpoint.md).


### Import dryRun scalar safety
Unknown nonempty dryRun values reject400 instead of running a real import.
True previews, absent/empty/false import compatibility retained. Invalid requests
leave keys/runs/snapshots unchanged. SDK524/formats430/permissions50/API34/318/
OTA166 pass. [Review0949](docs/reviews/0949-import-dryrun-scalar-safety.md). No UI change.


### Import OpenAPI preview contract
Served spec now describes scalar dryRun true/false/empty and branch selectors,
invalid query400, and per-key partial imports instead of file-atomic claims.
Tokens48/SDK524/formats430/API34/318 pass; three negative spec probes verified.
[Review0950](docs/reviews/0950-import-openapi-preview-contract.md). No UI change.


### Reject ambiguous import format bodies
Preview and real import reject multiple non-null format fields400 before parser
dispatch, avoiding different preview/commit format precedence. Null fields remain
absent-compatible. SDK567/formats430/permissions50/tokens48/API34/318 pass.
[Review0951](docs/reviews/0951-import-format-ambiguity.md). No UI change.


### Import NUL text parity
Preview and import reject NUL in parsed string names/values/plural forms400
before snapshot/run creation, rather than predicting writes PostgreSQL rejects.
SDK598/formats430/permissions50/tokens48/API34/318 pass.
[Review0952](docs/reviews/0952-import-nul-text-parity.md). No UI change.


### Reject duplicate flattened JSON import names
Dotted/nested leaf names that resolve to the same key reject400 before writes
in preview and actual imports, regardless of order or equal values. Distinct
dotted siblings retained. SDK630/formats430/permissions50/tokens48/API34/320 pass.
[Review0953](docs/reviews/0953-json-flatten-collisions.md). For a confirmed
collision, the editor explains how to keep either the dotted or nested form
and lets you preview a corrected file without reloading.
[Review1320](docs/reviews/1320-json-key-collision-guidance.md).


### Lossless JSON prefix-collision exports
When keys include a dot-prefix pair, nested JSON falls back to one complete flat
map instead of dropping a value. Normal nesting and explicit flat selectors stay
unchanged. SDK633/formats430/permissions50/tokens48/API34/321 pass.
[Review0954](docs/reviews/0954-json-export-prefix-fallback.md). No UI change.


### Reject duplicate CSV import keys
Repeated parsed CSV keys reject400 before preview or writes, including equal
values/quoted-equivalent/prototype names. Ordinary CSV roundtrip unchanged.
SDK658/formats430/permissions50/tokens48/API34/321 pass.
[Review0955](docs/reviews/0955-csv-duplicate-import-keys.md). The editor explains
confirmed CSV rejections for duplicate keys, quoting or column count and lets
you preview a corrected file without reloading.
[Review1313](docs/reviews/1313-csv-catalog-guidance.md).


### Reject malformed CSV quoting
Unterminated quoted fields, bare quotes in unquoted fields and trailing text
after closing quotes reject400 before preview/write. Quoted multiline/escaped
quotes/empty fields and LF/CRLF retained. SDK683/formats430/permissions50/
tokens48/API34/323 pass. [Review0956](docs/reviews/0956-csv-quote-validation.md). No UI change.


### Preserve CSV carriage-return row boundaries
Standalone CR now ends a CSV record; CRLF counts once, quoted CR stays literal.
Mixed row endings import exact values instead of merging/discarding rows.
SDK689/formats430/permissions50/tokens48/API34/324 pass.
[Review0957](docs/reviews/0957-csv-cr-row-boundaries.md). No UI change.


### Reject truncated CSV rows
Nonblank CSV records require exactly key/value columns; missing value columns
reject400 instead of erasing wording. Explicit key, empty values remain valid;
empty separator lines ignored. SDK709/formats430/permissions50/tokens48/
API34/325 pass. [Review0958](docs/reviews/0958-csv-missing-value-column.md). No UI change.


### CSV leading BOM support
Consume one leading file BOM before CSV quote/header parsing. Quoted/unquoted
headers work without fake translation keys; interior BOM characters preserved.
SDK715/formats430/permissions50/tokens48/API34/326 pass.
[Review0959](docs/reviews/0959-csv-leading-bom.md). No UI change.


### Import downstream regression checkpoint
Fresh imports15/snapshots61/automations132/sync644 =852 completed checks, plus
SDK native-browser26/crypto132/URL81/redirect100/startup3/package2 pass.
Sync first timed out mid-suite then hit stale socket; alternate-port unchanged
full run completed644. Staged checkpoint, not uninterrupted/UI acceptance.
[Review0960](docs/reviews/0960-import-downstream-checkpoint.md).


### Sync startup fail-closed verification
Sync suite skips stopping an already-failed PostgreSQL start, avoiding silent
exit0 during unresolved cleanup. Real occupied-port harness baseline fails then
passes3; unchanged full sync644 passes. [Review0961](docs/reviews/0961-sync-startup-fail-closed.md).
No application/UI change.


### Strict UTF-8 bundle import text
Except for BOM-marked UTF-16 iOS strings and XML stringsdict, XLIFF, RESX,
and Android XML, ZIP locale entries with invalid UTF-8 report locale400 before writes rather
than replacement-decoding corrupted bytes. Valid neighboring locales still
import; literal replacement characters preserved. Formats439/SDK715/permissions50/
tokens48/API34/326 pass. [Review0962](docs/reviews/0962-bundle-utf8-text.md). No UI change.


### Bundle JSON entry validation
Malformed JSON and non-object roots report locale400 instead of bundle500,
bogus numbered keys or empty runs. Duplicate names in the same object (including
inside nested objects and with equivalent escape spellings) reject that locale
instead of keeping the last value. Valid neighbor locales still import.
Formats460/SDK715/permissions50/tokens48/API34/326 pass.
[Review0963](docs/reviews/0963-bundle-json-root-validation.md). No UI change.


### Bound JSON import nesting
Object nesting beyond100 rejects400 before preview/write, preventing unbounded
flatten recursion. Root depth0; literal dotted names unaffected. SDK722/formats460/
permissions50/tokens48/API34/327 pass.
[Review0964](docs/reviews/0964-json-import-depth-bound.md). The editor explains
the confirmed depth rejection and suggests flattening into dotted keys.
[Review1321](docs/reviews/1321-json-depth-guidance.md).


### Preserve empty nested JSON path segments
Flatten distinguishes empty nested names from root, preserving .child separately
from child. Leading/trailing/repeated empty segments roundtrip without renaming.
SDK725/formats460/permissions50/tokens48/API34/328 pass.
[Review0965](docs/reviews/0965-json-empty-path-segments.md). No UI change.


### JSON export depth roundtrip parity
Default JSON falls back to complete flat map when dotted keys would nest beyond
100 levels, matching import depth bound. Normal nesting remains. SDK728/formats460/
permissions50/tokens48/API34/329 pass.
[Review0966](docs/reviews/0966-json-export-depth-fallback.md). No UI change.


### Reject duplicate iOS strings import names
Decoded .strings key duplicates reject400 before preview/write instead of last
row silently winning. Equal/escaped-equivalent/prototype names covered.
SDK753/formats460/permissions50/tokens48/API34/329 pass.
[Review0967](docs/reviews/0967-ios-duplicate-import-keys.md). No UI change.


### iOS strings comment isolation
Mask comments before parsing entries, preserving comment-like quoted text and
trailing comments. Disabled rows never become translations; unfinished block
comments reject. SDK758/formats460/permissions50/tokens48/API35/332 pass.
[Review0968](docs/reviews/0968-ios-comment-isolation.md). No UI change.


### iOS indented and commented entry lines
Parse iOS strings per physical line with horizontal indentation/prefix comments
allowed; never join lines into one entry. SDK760/formats460/permissions50/
tokens48/API35/333 pass. [Review0969](docs/reviews/0969-ios-entry-line-whitespace.md). No UI change.


### Reject duplicate Android resource names
Decoded names must be unique across Android string/plural entries before
preview/write. Equal values and cross-type collisions reject400. SDK791/
formats460/permissions50/tokens48/API35/333 pass.
[Review0970](docs/reviews/0970-android-duplicate-import-names.md). No UI change.


### Android XML comment isolation
Ignore commented resources before scanning; reject unfinished/invalid comments.
Escaped literal comment-like text remains exact. SDK798/formats460/permissions50/
tokens48/API36/336 pass. [Review0971](docs/reviews/0971-android-comment-isolation.md). No UI change.


### Reject duplicate stringsdict entry names
Decoded top-level plural entry names must be unique before preview/write.
Equal/different/prototype/entity-named duplicates reject400 without state.
SDK823/formats460/permissions50/tokens48/API36/336 pass.
[Review0972](docs/reviews/0972-stringsdict-duplicate-names.md). No UI change.


### Stringsdict XML comment isolation
Ignore commented plist entries before scanning; invalid/unfinished comments
reject. Escaped literal comment text preserved. SDK830/formats460/permissions50/
tokens48/API37/339 pass. [Review0973](docs/reviews/0973-stringsdict-comment-isolation.md). No UI change.

Stringsdict import decodes XML predefined entities and valid numeric character
references in entry names and plural text. Unresolved references are rejected
instead of being stored as literal text. Escape a literal ampersand as `&amp;`.
Each plural dictionary must contain string values only. A non-string form
rejects the import instead of being silently omitted. The file must contain
one complete `<plist>` with a top-level dictionary. Truncated files and stray
content are rejected rather than partially imported. XML line breaks in
plural text are normalized to LF; explicit `&#13;` carriage returns are
preserved on import and export.


### YAML empty-segment export fallback
Nonempty names with empty dot segments export as one complete flat map, avoiding
empty nested keys the subset parser rejects. Ordinary nesting retained.
Formats462/SDK830/permissions50/tokens48/API37/340 pass.
[Review0974](docs/reviews/0974-yaml-empty-segment-fallback.md). No UI change.


### Quoted YAML scalar roundtrips
Quoted literal anchor/alias/tag-like text no longer trips plain YAML syntax
rejection. Unquoted unsupported syntax still rejects before writes.
Formats464/SDK830/permissions50/tokens48/API37/341 pass.
[Review0975](docs/reviews/0975-yaml-quoted-scalars.md). No UI change.


### Reject malformed YAML quoting
Single and double quoted YAML scalars reject unescaped interior closing quotes,
while doubled apostrophes and escaped double quotes retain their meaning.
Formats468/SDK830/permissions50/tokens48/API37/342 pass.
[Review0976](docs/reviews/0976-yaml-malformed-quotes.md). No UI change.


### YAML separator spaces
Extra spaces after a map colon are syntax rather than scalar text, so quote
decoding and unsupported-syntax checks see the actual value token.
Formats474/SDK830/permissions50/tokens48/API37/343 pass.
[Review0977](docs/reviews/0977-yaml-separator-spaces.md). No UI change.


### YAML indentation tabs
Reject any tab in a content line indentation prefix, including tabs after
spaces. Quoted scalar tabs and escaped export roundtrips are preserved.
Formats477/SDK830/permissions50/tokens48/API37/344 pass.
[Review0978](docs/reviews/0978-yaml-indentation-tabs.md). No UI change.


### YAML scalar indentation
Reject indented content beneath scalar leaves instead of treating it as a
sibling key. Nested map children and normal sibling dedents remain accepted.
Formats479/SDK830/permissions50/tokens48/API37/345 pass.
[Review0979](docs/reviews/0979-yaml-scalar-children.md). No UI change.


### YAML duplicate mappings
Reject duplicate decoded sibling names across maps and leaves rather than
merging distinct children. Literal dotted names and flat fallback stay valid.
Formats483/SDK830/permissions50/tokens48/API37/346 pass.
[Review0980](docs/reviews/0980-yaml-duplicate-mappings.md). No UI change.


### YAML sibling indentation
Reject inconsistent sibling indentation and partial dedents instead of silently
reparenting keys. Consistent arbitrary space widths remain supported.
Formats486/SDK830/permissions50/tokens48/API37/347 pass.
[Review0981](docs/reviews/0981-yaml-sibling-indentation.md). No UI change.


### YAML nested export budget
Names beyond100 dotted map levels use complete flat export, avoiding depth-
proportional recursion/indentation. Stored literal names/imports stay unchanged.
Formats488/SDK830/permissions50/tokens48/API37/348 pass.
[Review0982](docs/reviews/0982-yaml-export-depth.md). No UI change.


### YAML plain key syntax
Reject unsupported plain key tokens for anchor/alias/tag/flow and complex-key
forms. Quoted literal names remain valid string keys.
Formats494/SDK830/permissions50/tokens48/API37/349 pass.
[Review0983](docs/reviews/0983-yaml-plain-key-syntax.md). No UI change.


### YAML marker token boundaries (historical)
The earlier marker check preserved ordinary plain names that start with three
dashes/dots. Single-document markers are now supported as described below.
Formats496/SDK830/permissions50/tokens48/API37/350 pass.
[Review0984](docs/reviews/0984-yaml-marker-boundaries.md). No UI change.


### YAML single-document markers
A YAML translation map may start with a standalone `---` line and end with
a standalone `...` line. Either marker can be omitted, and both can carry a
trailing comment separated by whitespace. A single `%YAML 1.2` declaration
may appear before the opening `---` marker. It does not enable scalar typing.
Other directives or versions, multiple documents, and indented or inline
markers are rejected before writes. For a rejected declaration, re-export as
YAML 1.2 with no other directives, or use a file without a declaration. A ZIP
import reports the affected locale and can still import valid locales. Export
still writes one unmarked map.


### YAML multiline translations
For an indented translation value, `|` keeps line breaks and one final line
break when present, `|-` drops trailing line breaks, and `|+` keeps them all.
Extra indentation and characters like `#` within the block remain translation
text. A comment indented less than the block content ends the block, including
a block with only blank lines. With `>`, wrapped lines in a paragraph become spaces, while blank lines
between paragraphs and breaks around more-indented text stay as line breaks.
`>-` and `>+` use the same trailing line break rules as their literal equivalents.
Either style accepts an optional indentation digit (1 to 9). Export still uses
quoted strings with escaped line breaks.
If preview or import rejects a YAML catalog before writing, the editor explains
what to check and keeps the current grid editable.


### YAML import guard checkpoint
SDK matrix covers9 malformed YAML cases in import/preview paths with authorization
precedence and no key/history/snapshot writes. No application behavior change.
SDK885/formats496/permissions50/tokens48 pass.
[Review0985](docs/reviews/0985-yaml-import-guard-checkpoint.md). No UI change.


### YAML comment syntax boundary
Existing plain-scalar trailing comment removal precedes unsupported-token
checks, so syntax-like comment text does not reject ordinary values.
Formats498/SDK885/permissions50/tokens48/API37/351 pass.
[Review0986](docs/reviews/0986-yaml-comment-boundary.md). No UI change.


### YAML plain colon syntax
Reject mapping-like plain scalar colon tokens followed by whitespace/end.
Quoted literal colons, URLs and comment-only colons remain valid.
Formats501/SDK885/permissions50/tokens48/API37/352 pass.
[Review0987](docs/reviews/0987-yaml-plain-colons.md). No UI change.


### YAML comment-only values
A comment-only value opens a map, or rejects as an unsupported null leaf if
no children follow. Quoted literal hashes stay scalar text.
Formats503/SDK885/permissions50/tokens48/API37/353 pass.
[Review0988](docs/reviews/0988-yaml-comment-only-values.md). No UI change.


### Post-YAML downstream checkpoint
Fresh import history15, snapshots61, automations132 and sync644 checks pass
after YAML fixes. No application/test logic changed for this checkpoint.
[Review0989](docs/reviews/0989-post-yaml-downstream.md). No UI change.


### Properties backslash key roundtrip
Escape literal key backslashes once, not twice. Mixed separator/space names
reimport with exact original names and unchanged values.
Formats504/SDK885/permissions50/tokens48/API37/354 pass.
[Review0990](docs/reviews/0990-properties-backslash-keys.md). No UI change.


### Properties value padding
Escape leading ASCII value spaces so separator whitespace handling does not
remove intended padding on reimport. Trailing spaces/empty values stay intact.
Formats505/SDK885/permissions50/tokens48/API37/355 pass.
[Review0991](docs/reviews/0991-properties-value-padding.md). No UI change.


### Properties comment-marker keys
Escape hash/exclamation key characters so literal names are not mistaken for
comment lines on reimport. Internal marker names retain exact values too.
Formats506/SDK885/permissions50/tokens48/API37/356 pass.
[Review0992](docs/reviews/0992-properties-comment-keys.md). No UI change.


### Properties escaped key padding
Do not trim escaped raw key spaces before decoding. Trailing/all-space literal
names now survive export/reimport; separator scanning still handles syntax spaces.
Formats507/SDK885/permissions50/tokens48/API37/357 pass.
[Review0993](docs/reviews/0993-properties-key-padding.md). No UI change.


### Properties entry indentation
Ignore leading space/tab/form-feed syntax before parsing entry keys. Escaped
leading key spaces remain literal data.
Formats508/SDK885/permissions50/tokens48/API37/358 pass.
[Review0994](docs/reviews/0994-properties-entry-indent.md). No UI change.


### Properties continuation parity
Count the full trailing backslash run for continuation. Odd3+ runs continue
correctly; even runs remain literal backslashes and separate entries.
Formats509/SDK885/permissions50/tokens48/API37/359 pass.
[Review0995](docs/reviews/0995-properties-continuation-parity.md). No UI change.


### Properties comment continuation boundary
Standalone comments never consume following entries via a trailing backslash.
Comment-like text on an actual value continuation remains literal data.
Formats510/SDK885/permissions50/tokens48/API37/360 pass.
[Review0996](docs/reviews/0996-properties-comment-continuation.md). No UI change.


### Properties continuation Unicode whitespace
Only ASCII syntax indentation is skipped on continuation lines. Nonbreaking
space value text is preserved rather than silently removed.
Formats511/SDK885/permissions50/tokens48/API37/361 pass.
[Review0997](docs/reviews/0997-properties-continuation-unicode.md). No UI change.


### Properties form-feed separators
Treat form-feed as separator whitespace consistently with entry/continuation
indentation. Escaped literal form-feed remains value data.
Formats512/SDK885/permissions50/tokens48/API37/362 pass.
[Review0998](docs/reviews/0998-properties-form-feed.md). No UI change.


### Properties physical line endings
Standalone CR, LF and CRLF delimit entries before continuation parsing.
Escaped CR remains literal decoded value data.
Formats513/SDK885/permissions50/tokens48/API37/363 pass.
[Review0999](docs/reviews/0999-properties-line-endings.md). No UI change.


### Properties decoded duplicate checkpoint
SDK write/preview matrix covers decoded duplicate names across Unicode escapes,
escaped separators/spaces and CR lines, with authorization/no-write checks.
SDK910/formats513/permissions50/tokens48 pass.
[Review1000](docs/reviews/1000-properties-duplicate-checkpoint.md). The editor
explains confirmed `.properties` rejections for empty or duplicate keys and
malformed Unicode escapes, and lets you preview a corrected file without reloading.
[Review1314](docs/reviews/1314-properties-catalog-guidance.md).


### RESX comment isolation
Ignore XML comment content before resource scanning; malformed or unfinished
comments reject before import writes. Disabled resources cannot become keys.
Formats518/SDK910/permissions50/tokens48/API37/365 pass.
[Review1001](docs/reviews/1001-resx-comments.md). No UI change.


### XLIFF comment isolation
Ignore XML comments before unit scanning so disabled units cannot import.
Malformed/unfinished comments reject before writes; source-only skipping retained.
Formats523/SDK910/permissions50/tokens48/API37/366 pass.
[Review1002](docs/reviews/1002-xliff-comments.md). No UI change.


### XLIFF declaration rejection
Reject active DTD/entity declarations rather than guessing unimplemented XML
semantics. Valid commented declaration text stays ignored.
Formats526/SDK910/permissions50/tokens48/API37/367 pass.
[Review1003](docs/reviews/1003-xliff-declarations.md). No UI change.


### XLIFF unsupported entities
Reject non-predefined entity references in unit ids/source/target rather than
leaving them literal. Numeric references remain outside this lexical subset.
Formats535/SDK910/permissions50/tokens48/API37/368 pass.
[Review1004](docs/reviews/1004-xliff-entities.md). No UI change.

### XLIFF duplicate ids
A later trans-unit with an id already seen is rejected even when the first unit
had no target (skipped). Previously only accepted units registered their id.
API37/369, formats, SDK910, permissions, tokens, docs138 pass.
[Review1005](docs/reviews/1005-xliff-duplicate-ids.md). No UI change.

### RESX duplicate names
A later data entry with a name already seen is rejected even when the first
entry was rejected. Previously only accepted entries registered their name.
API37/370, formats, SDK910, permissions, tokens, docs138 pass.
[Review1006](docs/reviews/1006-resx-duplicate-names.md). No UI change.

### Coverage ledger
Visible per-capability table with the PARTIAL and MISSING rows named:
[docs/COVERAGE.md](docs/COVERAGE.md). 22 FULL / 7 PARTIAL / 1 MISSING. No UI change.

### Offline glossary scores

The glossary provider copies the source text when no match is configured.
Unchanged results are not scored, even if they contain placeholders. Scores
on changed glossary results measure token preservation, not translation
quality. This does not recalculate scores on already saved translations.
Glossary lookup matches canonically equivalent Unicode spellings, such as
an accented letter written with a separate accent. Sources that match
after this check, lowercasing and trimming must use the same translation
within a target locale. The saved target text is not normalized. Conflicting glossary settings are
rejected; a run using older conflicting settings for that locale writes
nothing until the settings are fixed.

Set `config.skipUnmatched: true` on an offline glossary provider through
the API to fill only configured matches. Unmatched targets stay unchanged
and the completed run reports how many it skipped. Omit the flag to keep
the existing source-copy fallback. Glossary translations cannot be empty or
whitespace-only. To remove a match, remove that glossary entry.

### Import text files from the JavaScript SDK

Use `client.io.importText(projectId, locale, 'xliff', fileText, { branch, dryRun: true })`
to preview already-decoded text from a supported format. Call again without
`dryRun` to import. The locale and branch are passed to the existing import
API. Formats: CSV, Android XML (`android`), iOS `.strings` (`ios`),
`.stringsdict`, PO, POT, XLIFF, RESX, Java properties, ARB and YAML. Use
`client.io.importEntries` for JSON objects. Use `client.io.listImportRuns(projectId)`
to read up to 50 recent project-wide runs, newest first. Match the `importId`
returned by a write with the `id` in the list. Previews do not create runs,
and the history is not filtered by branch. The SDK requires the API response
to match the requested locale and branch (`main` by default). An incomplete or
mismatched response reports an unknown outcome rather than retrying a write.
Check import history before trying again. Use an API version that includes
`branch` on single-file receipts. [Review1325](docs/reviews/1325-sdk-import-branch.md).

`client.keys.list(projectId, { branch, search, tag, locale, status, valueSearch, valueMatch })`
can combine key-name, key-tag, and saved-translation filters. Provide `locale`
with `status` or `valueSearch`. `valueSearch` matches saved base values, not
drafts or separate plural forms; `valueMatch` defaults to `contains` and can
be `exact`. Matching rows still include their loaded translations.

`client.keys.listComments(projectId, keyId, { locale: 'he' })` reads the
key-wide comments and comments in the chosen locale, including replies.
Omit `locale` to read across all locales for that key. The API returns up
to 200 comments in creation order; the key ID already selects its branch.
Use `client.keys.addComment(projectId, keyId, text, { locale, parentId })`
to post a localized note or a reply to a top-level comment. Omit `locale`
only if the note should be key-wide. If the receipt is unreadable, check
key comments before retrying; the SDK does not repeat the post.

Use `client.keys.listScreenshots(projectId, keyId)` for screenshot metadata
and `client.keys.downloadScreenshot(projectId, keyId, screenshotId)` for the
media type and original bytes. The SDK checks image type, signature and size
without decoding or rendering the image.
`client.keys.uploadScreenshot(projectId, keyId, bytes, { filename, mimeType })`
attaches an in-memory PNG, JPEG, GIF or WebP of up to 2 MiB. Use a plain
ASCII filename of up to 120 characters, such as `context.png`, not a path. If the upload cannot be confirmed, check the screenshot
list before trying again.

Use `client.tm.suggest(projectId, locale, sourceText)` to read up to five
saved translation-memory matches for a target locale, or
`client.tm.exportTmx(projectId, locale)` to download the memory as TMX text.
Both reads are project-wide rather than branch-filtered and neither saves a
translation.

`client.io.exportBundle(projectId, 'json', { branch })` returns a `Uint8Array`
ZIP with one file per project locale, including the base locale. The SDK
checks the ZIP envelope, not individual entries or checksums. CSV defaults
to spreadsheet-safe output. Use `{ mode: 'raw' }` with CSV only when you
need a lossless interchange file, not for opening in a spreadsheet. The
same CSV mode is available for one locale through
`client.io.exportText(projectId, locale, 'csv', { branch, mode: 'raw' })`.
Both raw SDK helpers require the server to confirm the raw representation.
Older servers that do not send this confirmation still support default safe exports.

`client.io.importBundle(projectId, 'json', zipBytes, { branch })` uploads a
store-only ZIP (`Uint8Array`) and imports entries by locale filename. It
writes immediately and has no dry run. Check `imported`, `skipped` and
`failedLocales` in the result: one locale can succeed while another fails.
If the SDK cannot confirm the receipt, it reports an unknown outcome and
does not retry. Check import history before sending the archive again.
Use `importText` or `importEntries` with `dryRun: true` to preview a
single locale before writing.

### In-context host key markers
Host script can outline data-ol-key elements (markKeys) so editors see what is
editable; presentational only. Coverage row 26 stays PARTIAL (no automatic
discovery of unmarked page text). Chrome incontext tests pass.
[Review1007](docs/reviews/1007-incontext-key-markers.md). No change to saved data.

### XLIFF source and target attributes

XLIFF 1.2 import accepts `xml:lang` and `xml:space` on plain-text source and
target elements, plus `state`, `state-qualifier`, `phase-name`, and `resname` on targets.
A target `resname` never replaces the translation unit's `id` as the key.
A target can also declare `equiv-trans="yes"` or `equiv-trans="no"`.
The editor asks you to correct or remove any other value before trying again.
A ZIP import reports the affected locale and can still import valid locales.
These annotations do not change the imported target text, set review status,
or round-trip on export. Phase references are not followed and equivalence is
not inferred. Use only `default` or `preserve` for
`xml:space` on the supported XLIFF document, file, body, group, unit, source,
and target elements. Neither mode trims the saved text. Unsupported values
reject the file before writes; the editor explains how to correct it. A missing target still skips the unit, while
malformed or duplicate source/target elements are rejected. Inline markup and
full XML validation are still outside the supported subset.
A translation unit's key is its exact `id` attribute, regardless of quote
style or whitespace around `=`. Other unit metadata does not select the key.

### RESX resource attributes

Use only `default` or `preserve` for `xml:space` on `<root>`, `<data>` and
`<value>`, or omit it. Both modes keep spaces in the imported text. An unknown
mode rejects the locale before any values are saved.

Plain RESX string resources accept single- or double-quoted `name` and
`xml:space` attributes, with XML whitespace allowed around `=`. Entries
explicitly declared `System.String` are also accepted, including the supported
`mscorlib` string forms. The declaration is read as metadata only and is not
kept on export. Other types, MIME declarations, and duplicate or unsupported
attributes on `<data>` reject. `<metadata>` and `<assembly>` sections are
unsupported, including self-closing forms. Value whitespace is preserved. Each resource must have exactly one plain-text
`<value>` element; a self-closing `<value/>` is an explicit empty string.
A `<root>` may declare `xmlns:xsd` or `xmlns:xs` for `http://www.w3.org/2001/XMLSchema`.
The schema is not loaded or imported as translations. Default namespaces on the
root remain unsupported. [Review1334](docs/reviews/1334-resx-root-schema-prefix.md).
This is still a plain-text XML subset.

RESX, XLIFF and TMX exports encode carriage returns in text and tabs and line
breaks in attributes as character references, so standard XML readers keep the
original whitespace rather than normalizing it.

XLIFF imports reject explicitly declared versions or default namespaces outside
XLIFF 1.2, including XLIFF 2.x. A compatible file without version metadata still
works; a declared 2.x file no longer looks like a successful empty import.
An XLIFF 1.2 import can read multiple direct `<file>` sections when their
locale declarations agree with the selected Open-locale locale. Unit IDs
must be unique across those sections. Split files that target different locales.
If a file or target declares a different locale from the import selection, the
editor confirms the rejection and lets you correct the file or locale without
reloading. A confirmed XLIFF format rejection also leaves the editor open
and points to the plain-text XLIFF 1.2 or 2.0 requirements.

RESX imports accept flat string resources directly under `<root>`. A
`<data>` element inside another wrapper rejects the file instead of importing
it or partially saving other rows. XLIFF likewise rejects file, body or
translation-unit elements nested behind unsupported extra wrappers. The
text fields must also be direct children of their records: `<value>` in a
RESX resource and `<source>` and `<target>` in an XLIFF unit. When the server
confirms it rejected the RESX file before writing, the editor shows these
requirements and lets you preview a corrected file without reloading.

Android XML, XML `.stringsdict`, XLIFF and RESX imports reject literal characters
that XML 1.0 forbids. A confirmed rejection names this rule and leaves the editor
open for a corrected preview. [Review1319](docs/reviews/1319-xml-character-guidance.md).

Android XML, XML `.stringsdict`, XLIFF, RESX and TMX exports fail with a 422
if saved text in the requested output contains characters forbidden by XML
1.0. A ZIP export in one of these formats also fails rather than returning a
partial archive. Saved values are unchanged; use a non-XML export to read
those values as stored.

The editor only shows single-file preview counts when the response confirms
the selected locale. A missing or different locale leaves the editor open for
a fresh preview. [Review1322](docs/reviews/1322-import-preview-locale.md).
Preview responses also name the resolved branch, including `main` by default.
The editor does not show counts unless that branch matches the current selection.
[Review1323](docs/reviews/1323-import-preview-branch.md). Single-file write
responses also name the resolved branch. If the editor cannot confirm a match,
it keeps the old grid and requires a fresh key read before another upload.
[Review1324](docs/reviews/1324-import-write-branch.md).

Plain-text XLIFF and RESX imports accept ordinary XML spaces, tabs, and line
breaks before the closing `>` on supported unit and text tags. This does not
trim any spaces inside the translation itself.

XLIFF exports use the saved base-language text from the same branch as
`<source>` and the chosen locale as `<target>`. A missing base translation
leaves `<source>` empty. XLIFF 1.2 exports, including ZIP entries and
1.2 translator handoffs, set `xml:space="preserve"` on `<file>` to ask readers
to keep spaces, tabs, and line breaks in saved text. The default export lists
only keys with a saved target.
For a translator handoff, call `GET /api/projects/{projectId}/export/{locale}/xliff?includeUntranslated=true`
(optionally with `branch`). It adds keys with a saved base translation and no
target row as units without `<target>`. A saved empty target is still exported
as `<target></target>`. Reimporting an unchanged source-only unit never
clears a target translation. In the editor, select XLIFF 1.2 and a target locale, then choose **Export XLIFF
for translation** to download this file. From the CLI, run
`open-locale pull --locale he --format xliff --include-untranslated -o handoff.xlf`.
From the JavaScript SDK, use
`client.io.exportText(projectId, locale, 'xliff', { branch, includeUntranslated: true })`.
The CLI and SDK require the server to confirm this mode. It is not available
for ZIP exports. Regular XLIFF and ZIP downloads keep their default behavior.

For a single-locale **XLIFF 2.0** export, add `version=2.0` to the API query,
select XLIFF 2.0 in the editor, or run
`open-locale pull --locale he --format xliff --xliff-version 2.0 -o he.xlf`.
Add `--include-untranslated` for a translator handoff. In the JavaScript SDK,
use `client.io.exportText(projectId, locale, 'xliff', { branch, xliffVersion: '2.0' })`.
The CLI and SDK require the server to confirm 2.0 and check the handoff receipt
when both options are requested. Omit the version option for XLIFF 1.2.
The explicit version is not supported on ZIP exports. If a selected key cannot be represented unchanged in 2.0, no file is written. Rerun the same CLI command without `--xliff-version 2.0` to use 1.2 and keep the original key names. The SDK throws `Xliff20ExportKeyNameError` with code `XLIFF_20_EXPORT_KEY_NAME`; omit `xliffVersion` for an explicit 1.2 retry.

Android imports read `<string>`, `<item type="string">` and `<plurals>` only as
direct children of `<resources>`, which must not have a nonempty default
namespace. Prefixed declarations such as `xmlns:tools` are still accepted.
The typed item form imports as an ordinary
string and exports as `<string>`. Other typed items such as color resources
are not imported as translations. A typed plural (`<item type="plurals">`)
rejects the file rather than silently skipping a plural alias or styled text.
Use a direct `<plurals>` group with text for each quantity instead. A wrapped
string or plural also rejects the file before any rows are saved. Resources marked `translatable="false"` are skipped without adding
or changing a translation. Previews, imports and ZIP receipts count them
separately. Protected strings and typed strings can also use
`formatted="false"` because they are not saved or re-exported. Unsupported
markup, invalid flags, and `formatted="false"` on writable strings still reject the file. Android resource aliases, theme
references, `@null`, and `@empty` in translatable entries are not imported as
plain text. Replace a reference with its text first. A confirmed reference
rejection leaves the editor open and explains the difference between an
Android reference and an escaped literal marker. For a confirmed catalog
rejection, the editor instead points to the supported resource structure and
unique names. Neither case requires a reload to preview the corrected file. Quoted or backslash-escaped
literal markers still import as text. Standard `tools:ignore` lint annotations
on the resource document, strings, plurals, and plural items are accepted when
their prefix is bound to the Android tools namespace on the root, on the
annotated element, or on the enclosing plural group for a plural item. A
binding on one resource does not carry over to its siblings. This includes
renamed prefixes such as `_tooling` and `editor.lint`. A single
annotation per element is allowed, even if several prefixes are bound.
Annotations are not kept on export
and do not mark a resource as untranslatable.

An Android `strings.xml` upload treats a self-closing `<string name="key"/>`
like an explicit empty string, not a skipped entry. Preview before importing if
you are unsure which saved strings the file will clear. Plain string names
can be single- or double-quoted; richer Android resource types and attributes
remain outside this subset.

Android plural groups accept explicit empty items such as
`<item quantity="other"/>`. A group still needs an `other` form and only valid
quantities for the chosen locale. Groups with unsupported children reject.

Android XML, XLIFF, RESX and iOS `.stringsdict` imports accept leading zeros
in valid decimal and hexadecimal XML character references, such as
`&#000000000065;` for `A`. Escaped reference text stays literal, and the rules
for invalid references do not change.

Android XML export blocks an ordinary `<string>` if its substitutions fail
AAPT2's default positional check. If the app supplies multiple arguments, use
explicit positions such as `%1$s` and `%2$d` after checking their order. JSON
export preserves the saved text exactly. This check does not apply to Android
plural forms and is not a full runtime format check.

Android XML export escapes literal `@` and `?` in plain strings and plural
values using Android resource syntax. Import decodes those escaped markers
back to literal text. This format does not resolve aliases or theme references.

Android XML exports quote plain strings and plural values with edge spaces
or repeated spaces so AAPT2 does not collapse them. Carriage returns are
encoded as XML references inside quoted values to preserve CR and CRLF.
The importer treats unescaped double quotes as Android syntax, preserving
whitespace within quoted segments, even when a value combines quoted and
unquoted text.
Unquoted spaces, tabs and line breaks are collapsed to one space between words,
with leading and trailing XML whitespace removed. Spaces produced by Android
escapes and Unicode spaces such as nonbreaking spaces are kept. Escaped quotes
remain literal. A plain straight apostrophe outside double quotes needs an
Android backslash escape (`\'`); using `&apos;` alone is not enough. The
importer rejects the whole file before saving if it finds an unescaped
apostrophe. After the special newline (`\n`), tab (`\t`) and Unicode (`\uXXXX`)
escapes, a backslash quotes the next character literally. For example, `\ `
keeps an intentional space where Android would otherwise fold a space run.
Use `\\` for a literal backslash, including at the end of a value. AAPT2
ignores an unpaired final backslash. To check actual compiler output, run the
optional test with an installed [AAPT2](https://developer.android.com/tools/aapt2):

```sh
AAPT2_BIN=/path/to/aapt2 npx nx test api --skipNxCache --runInBand --testPathPatterns=android-compiler.spec
```

The iOS `.strings` importer decodes Apple's uppercase `\U` Unicode escapes
in keys and values. An escaped backslash remains literal; malformed escapes
and isolated surrogate code units reject the upload rather than changing the
text. iOS `.strings` also accepts named control escapes and one to three octal
digits for non-NUL ASCII. Use Unicode escapes or literal Unicode text instead
of legacy octal bytes above ASCII. Export escapes named controls and writes
other Unicode characters directly in UTF-8.

An iOS `.strings` import accepts multiple entries per line and line breaks
between entry tokens. End each `key = value` entry with a semicolon. Simple
Apple tokens such as `app.title` or `https://example.invalid` can be unquoted;
quote text with spaces or other punctuation. Import accepts single or double
quotes. Apple shorthand (`key;` or a quoted key followed by `;`) stores the
key itself as the value. Explicit empty values
(`"key" = "";`) stay empty. Use escapes for line
breaks inside quoted text. A malformed entry or duplicate key rejects the whole
file. When the editor confirms this rejection, it keeps the grid editable and
explains what to check before retrying.

The web editor and CLI accept UTF-8 and BOM-marked UTF-16 in single-file iOS
`.strings` and XML `.stringsdict` previews and imports. Store-only ZIP imports
for both formats accept either encoding per locale entry. Binary plists
remain unsupported, and exports still use UTF-8.

An iOS `.stringsdict` import accepts one Apple `NSStringLocalizedFormatKey`
placeholder such as `%#@files@` with a single matching integer (`d`) plural
rule. Format text around the placeholder and multiple rules remain
unsupported. The importer ignores the standard Apple plist declaration
without fetching its DTD, and still rejects other declarations. It also
accepts the existing flat plural representation. New `.stringsdict` exports use the Apple wrapper
with the integer variable named `count`. XML whitespace before a dictionary,
key or string tag closes is accepted; it does not change the text inside. When
the server confirms it rejected a malformed `.stringsdict` before writing,
the editor explains the supported structure and lets you preview a corrected
file without reloading.

A self-closing `<string/>` in a supported `.stringsdict` plural rule is an
explicit empty value, not a missing form. Use preview if you are unsure which
saved values an import will clear.

A Java `.properties` line with a key but no separator is an explicit empty
value, matching `java.util.Properties`. Preview before importing if you are
unsure which values it will clear. Duplicate keys and malformed escapes still
reject the file.

Import preview and write reject unpaired UTF-16 surrogate code units in
parsed names, values and plural forms rather than storing replacement text.
Valid supplementary characters are preserved. For confirmed NUL or unpaired
surrogate rejection in parsed text, the editor explains the problem, keeps the
current editor open and allows a corrected preview.
[Review1318](docs/reviews/1318-import-text-guidance.md).

A trailing Java `.properties` continuation marker at EOF is consumed even
if the file has no final newline, matching the Java reader. Doubled
backslashes still represent a literal backslash.

The web editor shows XLIFF units without a target separately in single-file
preview and import receipts. These skipped units do not clear saved text.
In an XLIFF ZIP import, the receipt shows this count separately for each locale,
without counting source-only units as skipped ZIP entries or failed keys.
CLI `push` reports the same source-only XLIFF counts for previews, imports,
and each ZIP locale. `--fail-on-skipped` still applies only to skipped ZIP
entries, not units without a target inside an accepted file.

XLIFF preview and import accept `<source/>` as an empty source, the same as
`<source></source>`. A source element is still required, and a unit without
a target still does not overwrite saved text.

XLIFF preview and import require a complete `<xliff>` root and complete, flat
translation units. A file with an unclosed unit is rejected even if the root
closes and earlier units appear complete. If a `<file>` or `<body>` wrapper
is present, it must close and contain all translation units. Legacy files with unwrapped
units remain supported. The supported format is still a plain-text subset of XLIFF 1.2.
Literal CRLF and CR line endings in imported target text become LF. Use
`&#13;` to keep an explicit carriage return; XLIFF exports already do this.
If the XLIFF file declares `target-language`, it must match the import locale
(case-insensitively). This also applies to the locale selected by each ZIP
entry's filename. Files without a declaration still use the import locale.
A nonempty `xml:lang` on an individual `<target>` must also match, even if
the file itself matches.

RESX preview and import likewise require one complete `<root>` element and
complete, flat `<data>` entries. A malformed or unclosed entry blocks the
whole file even if earlier entries and the root appear complete.
Literal CRLF and CR in `<value>` become LF. A reference such as `&#13;`
keeps the carriage return, and spaces are not trimmed.

Android XML also requires a complete `<resources>` root and complete, flat
string and plural resources. Stray end tags or unclosed resources reject
the whole file. Explicit `translatable="true"` on strings or plurals and
`formatted="true"` on strings are accepted as defaults. Export omits these
redundant flags. Android boolean flags may use lower case, upper case or an
initial capital, with optional surrounding XML whitespace. Import skips
`translatable="false"` resources and rejects
other unsupported flag values.
Import matches AAPT2 by trimming XML whitespace around Android resource
names after decoding XML references. Equivalent names in one file are still
duplicates. Names follow the Android identifier rule: start with a supported
Unicode identifier character or underscore, then use identifier characters,
dots or dashes. Supplementary characters and join controls are outside the
supported name set. Plain translation values can still contain emoji and other
supplementary characters. Android file and ZIP exports reject invalid saved
key names instead of changing them. JSON retains the exact saved names.
`<resources/>` is accepted as an empty file.
String and plural text normalize literal CRLF and CR to LF before decoding
XML references and Android escapes. Written `&#13;` still keeps a carriage
return. Android strings and plural forms also accept `\uXXXX` for characters
allowed in XML. Malformed escapes and surrogate codes reject the import. To
enter an emoji, write it directly rather than as a pair of surrogate escapes.
Write `\\uXXXX` to store the literal backslash sequence.

When editing a non-base locale, the unlocked frame shows saved base-language
text beside each translation. It is read-only and is not copied into the
translation field or sent to the host. Use **Refresh source text** to
check for updates without replacing target drafts or saving anything.
Source and target text follow their own writing direction, so a Hebrew
target can read right-to-left while neighboring English controls stay left-to-right.
Select a row's **Source** label to collapse or reopen its source text. Use
**Collapse visible sources** to close every source preview in the current
filtered list. When those previews are closed, the same button reopens them.
Hidden rows and draft text are unchanged.
Refreshing the source does not reopen a collapsed row. Use **Refresh saved
translations** to check saved text for the edit locale without reloading. It
updates loaded keys that have no draft, conflict or active save, and updates
search and missing results. Drafts keep their original saved baseline, so a
later save can still report a conflict. The refresh does not save anything.
If keys were added, **Refresh saved translations** also loads those new rows
without replacing existing editor fields or clearing filters. **Refresh source
text** still refreshes source text for loaded rows only. If a refresh detects
that a loaded key changed identity or was removed, the affected row becomes
read-only and the frame keeps its draft. Copy unsaved drafts before reloading.
Other keys remain editable. A save already sent to the server may still finish.
If the whole branch is no longer available, the editor pauses every row. Copy
your drafts before reopening the frame for a current branch. It does not
switch to another branch automatically.
For a missing target with source text, **Use source as draft** fills the
local draft. It does not replace any saved translation or existing draft,
and does not write until you choose **Save**.
Choose **Keep editing draft** to close the conflict without adopting the server
text or saving your draft. Another Save still checks the original version and
can present the conflict again.

When a save conflicts with a server edit, the current server text keeps its
line breaks and writing direction in a separate preview. A saved empty
translation has its own label. The draft stays in the target field. If **Save**
was focused and you have not moved elsewhere, focus goes to the conflict
summary and Tab reaches the first choice. **Use latest**
replaces the local draft with the server version without saving. If the row
stays visible, activating it from the keyboard returns focus to the target.
While a translation field is focused, **Ctrl+Enter** or **Command+Enter** saves
that draft across the same checks as the Save button. Plain Enter still inserts
a line break. The shortcut does not save during text composition, retry a
pending save, or resolve a conflict for you. Add **Shift** to the save shortcut
to continue to the next visible draft after a successful save. Focus stays
where you put it if you move away, or stays in the same row if you type newer
edits while the save is pending.

If a connected in-context editor opened on an empty branch, choose **Check
for keys** to load its first keys without reloading the frame. This does not
save any translations or look up keys on another branch.

The in-context frame can filter the current branch by key name or the loaded,
saved translation for the edit locale. Search matches equivalent Unicode spellings,
such as a precomposed accent or the same accent entered separately. It does
not change the text. The search field follows the direction of what you type
without flipping the editor controls. When editing another locale, search
also matches loaded source text, even when its preview is collapsed. Using
**Refresh source text** updates source matches. Saving or choosing **Use latest**
updates translation matches. Search runs inside the frame, does not match unsaved
draft text, and never writes or sends the search text to the host. If a save
would hide a row with a newer draft, the frame clears the search and keeps the
draft visible. Selecting a key on the host clears filters if they hide that key.
The editor marks saved translation and conflict preview text with its locale
for assistive technology, while controls and empty-state messages stay English.

If the iframe URL names a locale that is not part of the project, the
in-context frame displays a configuration error instead of showing blank
translation fields. Fix the `locale` in the iframe URL and reload the page.
Omitting it still uses the project's base locale. If the configured branch
is unavailable, the frame explains the branch setting without signing the
user out or falling back to `main`. Use `branch` and `locale` at most once
each in the iframe URL; repeated entries stop the editor from opening.
If a temporary load failure stops the editor from opening, **Retry loading
editor** requests the same project and branch without clearing your session.
If the host's first connection attempt has already ended, use its reconnect
control to complete the normal handshake.
If focus stays on the retry button, the editor moves it to the connection
notice while it waits and to key search once connected.
If an open editor's locale is removed, the next save or host message pauses
editing and keeps unsaved drafts in the frame. After the locale is restored,
choose **Check locale again** to resume. Checking never saves a draft.
If the check itself temporarily fails, editing stays paused and you can
check again without losing your draft.
You can select and copy unsaved text from a paused draft without editing it.

For a host toolbar or an accessible native button separate from the marked
page text, use `handle.highlightKey('hero.subtitle')` once the frame is ready.
The method returns `true` when it sends the request, not when the key is found.
To confirm a match, listen for the `ol:embed` event whose detail has type
`ol:highlighted`, the requested `key`, and `found: true`. By default, marked
page elements forward clicks. If a button calls `highlightKey` itself, put it
outside the forwarding area or leave `data-ol-key` off that button. If selections
finish out of order, an older match still reports `found` but does not replace
a newer highlight or change its filters. The editor labels the highlighted
row **Selected from host page** and updates a live status without moving
keyboard focus from the host control.

If a host page has multiple editors, listen for `ol:embed-frame` on the
specific iframe element. This event does not bubble and uses the same `detail`
format as the existing window-wide `ol:embed` event. Listen to just one of
these for each status display so you don't process a reply twice.

Use `OpenLocaleEmbed.init({ iframe, clickRoot: document.querySelector('#editor-area') })`
to forward markup clicks only from a host element and its descendants. Use
`clickRoot: false` to opt out of automatic forwarding and use `highlightKey`
from your own controls. This applies to clicks only; `markKeys` still controls
page-wide outlines. To change `clickRoot`, destroy and re-initialize the handle.
Click forwarding follows normal browser click propagation, including buttons
inside open Shadow DOM. The nearest `data-ol-key` inside the configured scope
wins. Closed component internals are not inspected, and `markKeys` does not
style inside shadow roots.

If the first connection attempt ends before someone finishes signing in, a host
button can call `handle.reconnect()` to start another bounded handshake without
reloading the page or frame. It returns `true` if a new attempt started, and
`false` if an attempt is already running or the handle or frame is gone. Wait
for `ol:pong` or `handle.isReady()` before treating the connection as ready. If
a refresh later confirms the branch is unavailable, the connected host receives
`ol:paused` with `reason: "branch-unavailable"` and `handle.isReady()` becomes
false. If the editing locale is removed, `ol:paused` instead has
`reason: "locale-unavailable"`. The host receives `ol:resumed` with that same
reason when the frame confirms that the locale has returned and editing is
available again. The check does not save drafts. A missing branch still requires
reopening the editor. Listen on the iframe via `ol:embed-frame` for per-editor
status. These notices include no branch name, locale code, key, translation,
or draft.

If a host mounts and unmounts the in-context editor, call `handle.destroy()`
on the handle returned by `OpenLocaleEmbed.init({ iframe })` before removing
the frame. This stops the SDK listeners and releases that handle's outlines.
Calling `init` again for the same mounted frame returns its existing handle.
Destroy and re-initialize the handle when changing the frame's destination.

The in-context frame also shows the number of unsaved keys. Use **Prepare draft
copy** to select a local text snapshot of all unsaved translations in the frame,
including rows hidden by filters. If your filters hide some drafts, use
**Prepare visible drafts only** to copy only the matching drafts. Changing
filters does not change a copy that is already open. Copy it manually before
leaving. It includes
the branch and edit locale, sends nothing, and is not an import file. If drafts
change after you prepare the copy, it warns that the copy is out of date without
changing the text you can copy. Prepare it again for the current drafts. A
pending save can still finish. The copy remains
available while a removed locale pauses editing, but not if access to the
project or host has been withdrawn. Choose `Only unsaved` to narrow the list to
the drafts in this frame. **Previous draft** and **Next draft** move focus
between visible, editable drafts in editor order and wrap at either end.
When some visible drafts are read-only, the navigation status counts them
separately. They stay in the list and are included in local draft copies.
If filters hide any drafts, **Show all drafts** clears the search and Only
missing filter, then turns on Only unsaved without changing any draft text. It
also works for read-only drafts when the editing locale has been removed.
Long key names wrap in the list and draft navigation so the full name remains
readable in narrow frames. Navigation leaves filters and text unchanged. If filters hide all drafts, clear them
to reach the hidden drafts. If a focused navigation button becomes unavailable
while a save finishes, focus returns to the active filter or search. **Discard draft**
restores the last loaded or saved value for that row without writing anything.
To review that value without replacing a draft, open **Loaded saved translation**
on the row. It shows the frame's save baseline, not a new server read, and
labels missing and saved empty translations separately.
**Undo discard** restores the last discarded local draft in this frame; it
is not a save and does not survive reloading the page.
Choose **Only missing** to see keys with no saved translation in the edit
locale. A saved empty string is not missing. The filters can be combined.
Use **Clear filters** to reset search and both toggles without changing drafts.
If you keep editing a missing translation while a save is running, the
frame turns off **Only missing** on success so the newer draft stays visible.

SDK `client.ota.latestCached(projectId, locale, options)` manages a bounded,
per-client in-memory cache for the latest OTA bundle. Every call revalidates
with the server. The helper reuses a verified bundle only when both the ETag
and SHA-256 match and the reported publication ID is unchanged; HTTP errors
never serve an older bundle. Use `ota.latest`
if you want to manage validators and cache storage yourself.

`client.ota.versionCached(projectId, version, locale, options)` does the same
for a numbered version. Both numbered SDK pulls require a positive 32-bit
integer, not a numeric string. Pass the publication ID if you need to pin the exact
publication, since a recreated branch can reuse a version number. Each SDK
OTA receipt exposes `publicationId` from the server, or `null` when absent.
Pass the ID from a latest receipt with its `bundle.version` to pin a later
version pull. Use `client.ota.listPublications(projectId)` to list retained
publications across branches before choosing a version. It returns IDs,
branches, version numbers, timestamps, locales and counts, not bundle bodies.

Both authenticated OTA pull endpoints accept `includePluralForms=true`.
The opt-in response adds `pluralForms` for the selected locale, alongside
the flat `translations` map. Forms are captured at publish time. A release
created before plural forms were captured returns `pluralForms: null`,
while a newer release with no plural forms returns `{}`. The default flat
response and its validator are unchanged.

The JavaScript SDK supports this via `{ includePluralForms: true }` on its
latest and version pulls, including the managed cache methods. Read the
returned `bundle.pluralForms` before choosing a form. Flat and plural
responses are cached separately.

When an SDK pull specifies `publicationId`, the API must confirm it in
`X-OpenLocale-Publication-Id`, including on a 304. Serve the matching API
version and preserve this header through proxies for pinned pulls.

Both manual and managed SDK OTA pulls bypass the browser HTTP cache, so it
cannot satisfy a pull without a network request. Manual callers own their
stored bundle and ETag. Pass that ETag to ask the API for a conditional response.
