# CLI JSON export validation

## Developer
Check single-locale JSON responses after download and before any output. Parse
strict UTF-8 JSON with an object root and require string values for `--flat`.
Use the original bytes for output, including an optional UTF-8 BOM. No change
to default nesting, archive exports, or other format payloads.

## Product
An HTML page or malformed JSON returned with a success status no longer looks
like a successful export or overwrites the selected destination. This is a
format check, not proof of the source, locale, branch or complete content.

## Designer
Use fixed diagnostics that do not include returned text. The README names
what is checked and what stays unchanged.

## Security
No response text in the new errors, and no credential, redirect or endpoint
change. Validation checks structure only and does not run any content.

## QA/integration
The old CLI returned success and wrote the HTML fixture. The new loopback check
rejects HTML, invalid JSON, an array, invalid UTF-8 and nested `--flat` output,
preserving the local destination or writing nothing to stdout. A BOM/CRLF
fixture passes byte-for-byte. All 37 CLI contract tests and 41 real local
PostgreSQL/API/CLI checks pass. Five reviews complete; coverage unchanged.
