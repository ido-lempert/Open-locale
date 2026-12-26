# 1522 - Apple .xcstrings catalogs

Apple's modern string catalog (`.xcstrings`, the JSON format Xcode writes) now
imports and exports. It is the format Lokalise lists as Apple XCStrings and the
one current iOS and macOS projects actually ship, so it belongs in row 17 ahead
of the remaining breadth items.

Subset, stated once here and in the docs: one version `1.0` catalog with a
`sourceLanguage` and a `strings` map. An entry may carry only `comment`,
`extractionState`, `shouldTranslate` and `localizations`. A localization holds
either one `stringUnit` or `variations.plural` with CLDR categories; `state` is
read as metadata and never sets review status. A `shouldTranslate: false` entry
counts as `nonTranslatableSkipped`, and a string the catalog has no localization
for counts as `untranslatedSkipped`, so an absent language never becomes an
empty translation. Another catalog version, a missing or non-string
`sourceLanguage`, duplicate object names, `substitutions`, device variations,
non-CLDR plural categories, a localization holding both or neither shape, and
non-string values reject the whole file.

Export writes one catalog for the target language, with the project base locale
as `sourceLanguage`, keys sorted, and plural keys with stored forms as
`variations.plural`; a plural key without forms falls back to its plain value,
the same documented fallback Android and Qt use.

## Review passes

- Developer: the parser keeps JSON.parse for the value tree and scans the raw
  text once for duplicate object names, because JSON.parse silently keeps the
  last of two equal names. `variations.plural.<category>` is a localization in
  its own right, so the reader reuses `readLocalization` rather than reading a
  bare `stringUnit`; that was the bug the first test run exposed, along with a
  malformed fixture. Export reuses the `toXcstrings` writer the tests
  round-trip. Wiring: `exportXcstrings`/`importXcstrings`, the `xcstrings` DTO
  field, the export and import routes, the bundle format maps, the OpenAPI
  entry and the web format picker.
- Product: a translator can hand Xcode's own catalog to the project and get
  their language back as saved translations, and can export a catalog to drop
  into an Xcode project. Row 17 stays PARTIAL; this closes one named format,
  not the breadth gap.
- Designer: the editor gains one option in the format picker and one guidance
  line, no layout change. The export body is a file download, so there is no
  new screen to capture; the change has no visual surface beyond the existing
  select.
- Security: the catalog is untrusted input. Nesting depth is bounded by
  JSON.parse and the entry allowlists; unknown entry, localization and unit
  keys reject rather than pass through, so a catalog cannot smuggle metadata
  into stored rows. Key names are ordinary strings, and the duplicate-name scan
  runs before any row is built.
- QA/integration: 1021 live API/PostgreSQL format checks passed (1002 before,
  19 new: the import skip and plural paths, the export shape and plural
  variations, the round-trip, the preview, three rejections, the bundle
  round-trip, and the generic branch/cache/authorization checks the new route
  inherits). 879 API Jest passed and 19 skipped; 4267 web Jest passed; API and
  web builds passed; docs consistency passed (146 documented vs 146
  implemented). Probe: disabling the CLDR category guard failed exactly
  `rejects shapes outside the subset instead of dropping them` and nothing
  else; the file was restored byte-for-byte
  (`d79d936557bc7713cce92112df28a56d`) and the suite reran green.
