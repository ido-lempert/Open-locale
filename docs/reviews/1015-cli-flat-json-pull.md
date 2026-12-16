# CLI flat JSON pull

## Developer
`pull --locale <code> --flat` uses the existing API's `flat=true` query on JSON
exports. Branch and locale encoding, byte passthrough and the output-file
path are unchanged. Reject other formats and bundles before an HTTP request;
JSON bundles already contain flat maps.

## Product
Terminal and CI consumers can choose a stable dotted-key map without flattening
nested JSON themselves. The default single-locale behavior stays unchanged.
No changes to imports or existing bundle output.

## Designer
CLI help and README explain the flag and its scope. Invalid combinations give
specific guidance. Standard output remains JSON when no output file is named.

## Security
Read-only request. No new endpoint, data audience, credential or redirect
behavior. The switch is fixed, not interpolated from user content.

## QA/integration
The focused fixture fails on the pre-change CLI because `--flat` is rejected.
Afterward all 36 CLI contract tests and 41 real PostgreSQL/API/CLI checks pass.
The new checks verify exact output bytes/query, rejection before any request,
real named-branch dotted keys, unchanged nested defaults and clean main-branch
stdout. No UI, API or coverage ledger change. Five reviews complete.
