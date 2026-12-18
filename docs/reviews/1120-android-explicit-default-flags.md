# 1120: Accept explicitly declared default flags in Android resource imports

- Developer: Accept `translatable="true"` on plain strings and plurals, and `formatted="true"` on strings. These default flags do not need storing or re-emitting. Nondefault values, unknown attributes and duplicates still reject.
- Product: Translators no longer have to remove explicitly written default attributes to import Android resource files. Files that would lose meaningful metadata still fail rather than importing only part of the file.
- Designer: No visual change. A successful preview and import use the existing receipts. AAPT2 compiled explicit and implicit forms to the expected strings and plural values.
- Security: No XML capability expansion beyond the two permitted attributes and exact default values. Existing rejection of document declarations is unchanged. Updated a stale test to assert the already-shipped whole-document rejection.
- QA/integration: The old build failed only the new explicit-default import test. Uncached API build, 82 focused tests (with real AAPT2), and 609 HTTP/PostgreSQL format checks passed. Preview wrote nothing, import preserved the format placeholder, export omitted redundant defaults, and a nondefault flag blocked the whole upload. No full Compose runtime, deployment or coverage-count change.
