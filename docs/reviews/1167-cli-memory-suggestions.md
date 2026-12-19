# 1167: Look up translation memory from the CLI

- Developer: Add `tm-suggest --locale <target> --source <text>` as an authenticated GET. Encode the two query values without trimming the source. Validate the bounded suggestion list before emitting JSON with only source, target and score.
- Product: The CLI now supports reviewing stored suggestions without downloading all of TMX or touching translations. Empty memory returns an empty list; errors are nonzero and cannot be mistaken for no matches. Scope is project-wide.
- Designer: No visual UI change. Command help and the README distinguish lookup from TMX export and label the score as source similarity rather than translation quality. Successful stdout is JSON only for piping to another command.
- Security: Credentials keep the existing protected request and redirect behavior. Local option errors make no request, server errors do not echo query source or server body, and result validation never performs a write.
- QA/integration: Both new tests failed on the previous CLI. All 47 CLI subprocess tests and 48 real PostgreSQL/API CLI checks passed. A read-scoped token retrieved the exact saved pair, including surrounding source spaces and a carriage return in the saved target. Tests also verify punctuation encoding, genuinely empty results and rejecting malformed receipts. No Compose, coverage or worker change.
