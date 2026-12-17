# Show skipped XLIFF units in CLI import receipts

## Developer
Read the existing optional XLIFF count in both single-file and bundle
receipts. Reuse the same formatter for preview, write and locale rows. Keep
outputs unchanged when the count is absent or zero and for other formats.

## Product
Show units without targets separately from unchanged or failed items.
Source-only units do not change the exit status and are not skipped archive
entries for `--fail-on-skipped`. Actual failures and skipped archive entries
retain their existing behavior. The API and import behavior are unchanged.

## Designer
Reviewed the terminal output in the subprocess checks: previews say what
would be skipped, writes say what was skipped, and bundles name the locale
on each row. No browser UI was changed.

## Security
Accept only nonnegative safe integers for the optional XLIFF counter. A
malformed receipt cannot make the CLI print a confirmed outcome. Existing
scrubbing, retry advice and request scope are unchanged.

## QA/integration
The new check failed when the old CLI omitted the count. Final checks passed:
43 CLI contract tests and 45 real CLI/API/PostgreSQL checks. The real preview
did not write the proposed key, a real single-file import saved the unit with
a target without clearing saved text, and a two-locale XLIFF ZIP showed the
separate counts while preserving exit 0 for `--fail-on-skipped`.
No Compose run or coverage promotion.
