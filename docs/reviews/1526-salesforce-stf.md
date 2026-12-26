# 1526 - Salesforce Translation (.stf) files

Lokalise supports Salesforce Translation files; a Salesforce project can now
import and export them. Row 17 gains one more named format and stays PARTIAL
for breadth.

The format is bilingual by design, which shaped the mapping: a `.stf` file
carries the source label and the translation for one language in the same file.
Each row is `KEY`, `LABEL`, `TRANSLATION`, `OUT OF DATE` inside a `TRANSLATED`
section, or `KEY`, `LABEL` inside an `UNTRANSLATED` section, tab-separated,
under comment lines that start with `#` and optional `Language`, `Language
code` and `Type` metadata.

Mapping: the key is the STF key and the value is the `TRANSLATION` column. On
export the `LABEL` column is the base-locale text for that key (falling back to
the saved value when the base locale has no row, so the file is always
complete), the `UNTRANSLATED` section is written empty because keys without a
saved value are not part of a locale export, and the `Language code` line
carries the export locale. The `OUT OF DATE` column is read and dropped: this
project does not track that state, so export always writes `-`, the current
marker, rather than inventing a stale flag. On import a translated row with an
empty translation counts as `untranslatedSkipped`, never as an empty saved
value, and `UNTRANSLATED` rows are counted the same way.

Subset and rejections: comment lines and metadata are accepted, and tab,
newline and carriage return inside a label or translation are written as `\t`,
`\n` and `\r` and decoded on import (any other backslash stays literal). A data
row before any section marker, a translated row without four columns, an
untranslated row without two, an empty key and a duplicate key reject the file
with `STF_CATALOG_REJECTED`. A `Language code` that does not match the import
locale rejects it with `STF_LOCALE_REJECTED`, the same guard the ARB importer
uses, so a German file cannot be loaded into the French locale. A key holding a
tab or a line break cannot be written in a tab-separated file, so export refuses
it with `STF_EXPORT_KEY_NAME` instead of corrupting the row.

## Review passes

- Developer: one line scanner with an explicit section state machine, escape
  tables used in both directions, and a two-locale read for the label column
  that stays a single query. Wired through `exportStf`/`importStf`, the `stf`
  DTO field, the export and import routes, both bundle format maps, the OpenAPI
  entry and the web format picker.
- Product: a Salesforce team can hand over a bilingual review file and load the
  edited one back, and the label column gives reviewers the source text they
  expect. The dropped `OUT OF DATE` column and the empty `UNTRANSLATED` section
  are real limits, both documented.
- Designer: one more option in the existing format picker, no layout change.
  The export is a file download, so there is no new screen to capture.
- Security: the file is untrusted input. The reader never evaluates anything,
  rejects a duplicate key rather than letting the last row win, and refuses a
  file whose declared language differs from the target locale, so a wrong file
  cannot overwrite the wrong language.
- QA/integration: 1078 live API/PostgreSQL format checks passed (1062 before,
  sixteen new: import with untranslated rows, escape decoding, export shape and
  metadata, round-trip, the locale mismatch, a row before any section, the
  bundle round-trip, and the generic branch/cache/authorization checks the new
  route inherits). 904 API Jest passed and 19 skipped; web Jest 4034 pages plus
  233 app suites passed (the full run exceeds the two-minute command budget, so
  it was split by path); API and web builds passed; docs consistency passed
  (150 documented and 150 implemented). Probe: disabling the locale guard failed
  exactly `rejects a language code that does not match the import locale` and
  nothing else; the file was restored byte-for-byte
  (`b99379b6ef8c05d995bca8f39220ada5`) and the suite reran green.

## What the first live run caught

The first fixture put a real newline inside a label instead of the `\n` escape
the format uses, which split the row and correctly rejected the file. The
fixture was wrong, not the reader. The unit tests already covered the escape
path, so no code changed.
