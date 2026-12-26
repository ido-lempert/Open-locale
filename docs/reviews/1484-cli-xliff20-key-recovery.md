# 1484 - Explain blocked XLIFF 2.0 pulls in the CLI

If an explicit 2.0 pull returns `XLIFF_20_EXPORT_KEY_NAME` with HTTP 422,
`open-locale` prints a fixed recovery message and exits without writing the
file or stdout. Rerunning the same command without `--xliff-version 2.0`
uses 1.2 and preserves the original names. No separate CLI release.

## Review passes

- Developer: read at most 4 KiB of the 422 response to recognize the exact
  code. Unrecognized, oversized or invalid responses keep the existing
  status-only diagnostic. Success and download validation paths are unchanged.
- Product: both single-file and handoff pulls give the 1.2 recovery hint.
  No automatic retry; the user chooses when to rerun. README updated.
  Coverage row 17 remains PARTIAL.
- Designer: the terminal message says no file was written and names the one
  option to remove. Other options, including handoff and branch, stay intact.
  No visual change or screenshot.
- Security: only the recognized code is used, never the server's text or
  saved key names. Failure cannot overwrite a file or emit download bytes.
  No new permissions or dependency changes.
- QA/integration: 72 CLI contract tests, 71 live API/PostgreSQL CLI checks,
  and API docs consistency passed. The read-only CLI test preserved an
  existing file after a rejection, and an explicit 1.2 handoff retry preserved
  the selected branch and key. Changing the known code made only the new
  contract test fail. Restored byte-for-byte (`6be71f7776ead1fe3c26a9b2f8499e04`)
  and reran green.
