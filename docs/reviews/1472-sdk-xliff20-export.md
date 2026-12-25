# 1472 - XLIFF 2.0 exports from the JavaScript SDK

`io.exportText(project, locale, 'xliff', { xliffVersion: '2.0' })` opts in to
XLIFF 2.0 for one locale. It combines with `branch` and `includeUntranslated`.
Omit the option for 1.2. No changes to CLI, browser editor or ZIP behavior.

## Review passes

- Developer: the API confirms the version only after successful export. The
  SDK validates the option before sending and requires a matching receipt,
  the expected response MIME type and complete UTF-8. When both options are
  used, it requires both receipts. Type tests cover the opt-in and reject use
  with ZIP. The first HTTP receipt test used JWT-style bearer auth for a
  read-scoped API key and got rejected; the fixed test uses `X-Api-Key`.
- Product: documents how to opt in and how the version combines with handoff.
  Server support is required for the opt-in; no fallback to an unconfirmed
  response. The 1.2 default and coverage row 17's PARTIAL status stay the same.
- Designer: no visual surface. An unconfirmed version error names XLIFF 2.0,
  and an unconfirmed handoff separately names the export for translation.
- Security: read-only request in the existing authorized project/locale and
  branch scope. Invalid option values and unsupported ZIP combinations fail
  locally. The live check uses a read-scoped key and verifies cross-origin
  exposure of both receipt headers together.
- QA/integration: 963 PostgreSQL/HTTP SDK checks and 906 format checks pass;
  189 SDK contract assertions and both strict type suites pass; package
  type/runtime resolution passes. API Jest 803 passed / 19 skipped, API build
  and docs consistency pass. Mutating the SDK to accept a missing version
  receipt caused the new stale-server assertion to fail. Restored byte-for-byte
  (md5 `95c4e3984930c76849971ac956b250a0`) and ran the contract suite green.
