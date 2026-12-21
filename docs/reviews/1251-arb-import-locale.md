# 1251: Check ARB locale metadata against the import target

- Developer: Validate the optional `@@locale` as a locale code and compare it with the import target after normalizing case and separator spelling. It never changes the target. The same validation is used for preview, direct writes and individual ZIP entries.
- Product: A catalog for a different language cannot accidentally overwrite translations in the selected locale. Files without a declaration still use the selected locale normally.
- Designer: No layout change. Error text tells users to select the matching locale or use the correct file, and documentation explains the filename rule for ZIPs.
- Security: No new locale access or metadata writes. Mismatch errors do not echo uploaded text, and one failed ZIP locale does not block a valid neighbor.
- QA/integration: Uncached API build, 283 translation tests including AAPT2, 717 HTTP/PostgreSQL format checks, and five docs checks passed. Removing the locale comparison failed only its parser regression. Coverage, worker, and Compose state are unchanged.

Reference: [Flutter localization generator](https://raw.githubusercontent.com/flutter/flutter/master/packages/flutter_tools/lib/src/localizations/gen_l10n_types.dart), `@@locale` consistency check.
