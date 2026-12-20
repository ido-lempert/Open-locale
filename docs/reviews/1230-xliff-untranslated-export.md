# 1230: Include source-only units in single-locale XLIFF exports

- Developer: `includeUntranslated=true` adds units with a saved source and no row in the requested locale. Source and target use the same branch query. The exporter omits a missing target but still writes an explicitly empty target. The default and ZIP export paths are unchanged.
- Product: Translators can start from all saved source text for a locale without creating empty translations in Open-locale. An unchanged source-only unit does not erase a translation saved later. The opt-in is documented for single-locale HTTP export only.
- Designer: No visual change. The README and OpenAPI name the option and explain how the file distinguishes a missing translation from a saved blank.
- Security: The existing project and locale access checks run before the branch-scoped read. A repeated or invalid flag returns 400; a nonmember cannot read the added source text. The export is read-only and still runs XML validity checks.
- QA/integration: Uncached API build, 681 real HTTP/PostgreSQL format checks, 250 translation tests (one optional AAPT2 test skipped), and five docs checks passed. The old route failed the three opt-in integration checks. Temporarily encoding an absent target as a blank failed only the new serializer regression. Restoring the serializer passed. No coverage, worker, or Compose change.
