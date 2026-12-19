# 1171: List project locale codes from the CLI

- Developer: Add `locales` as one authenticated project GET. Require the response to describe the configured project, accepting the normal lowercase serialization of an uppercase UUID. Return the base locale and unique, sorted, case-preserving codes.
- Product: Scripts can discover exact codes for `pull` and `push` and distinguish source from target locales. This inventory is project-wide, not a branch list or a grant to edit languages.
- Designer: Help and README show the command and JSON contract. Successful stdout has only JSON; errors use stderr. No visual UI change.
- Security: Keep existing token, redirect and server authorization handling. Project ID mismatch, invalid locale metadata, and HTTP errors emit no JSON. Do not print non-locale project fields or server error bodies.
- QA/integration: 56 CLI contract tests and 55 local PostgreSQL/API CLI checks passed. The read-only token sees a new configured locale; an unrelated team's token gets 404. Bypassing the project ID check made the wrong-project test fail; restored before the final runs. No Compose, worker or coverage change.
