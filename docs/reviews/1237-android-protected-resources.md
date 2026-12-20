# 1237: Skip Android XML resources marked do not translate

- Developer: Validate Android strings and plurals as before, but keep `translatable="false"` keys out of the write rows and count them separately. Compare decoded protected and active names together to preserve duplicate rejection. The same count reaches preview, import, and per-locale ZIP receipts.
- Product: People can import Android files that contain brand names or other text intended to stay unchanged. A protected resource does not create a key or replace a translation; the receipt distinguishes it from unchanged and failed rows. The flag is an import instruction, not a saved key setting.
- Designer: Inspected a mobile preview showing two protected resources and no writes, and a desktop receipt showing one imported translation and two skips. The CLI reports the same separate count, including per-locale ZIP output.
- Security: Validate protected resource syntax before skipping, keep unsupported formatting and markup outside the subset, and reject duplicate names even across protected and writable resources. The editor and CLI reject malformed receipt counts instead of claiming a confirmed outcome.
- QA/integration: Uncached Angular and API builds, 260 translation tests (one optional AAPT2 check skipped), 72 editor import tests, 48 real Chrome/PostgreSQL checks, 61 CLI contract checks, 692 real HTTP/PostgreSQL format checks, and five docs checks passed. Removing protected string accounting failed only the new parser regression; the restored parser passed. No coverage, Compose, worker, or license change.

Reference: [Android Developers, Translations Editor](https://developer.android.com/studio/write/translations-editor), untranslatable rows.
