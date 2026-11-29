# Reject malformed CSV quoting

## Developer
Track closing-quote and malformed-record state. Reject unfinished quotes at EOF,
quotes embedded in unquoted fields and text following a closed quoted field.
Keep escaped quotes and multiline contents intact; count malformed record once.
Shared parser returns rejection count; service rejects before snapshot/run/write.
Service error now explains quoting or excessive columns rather than only columns.

## Product
Previously malformed source text could silently lose quotes or import truncated
quoted text. Reject rather than guess intended wording. Quoted empty/escaped
EOF fields, valid multiline fields and LF/CRLF remain compatible. Standalone CR
handling and incomplete-column behavior unchanged, no full RFC strictness claim.

## Designer
Fixed error text includes no input. API-only, no visual/UI or screenshot claim.

## Security
Existing access/query validation precedes parsing; auth401/nonmember404 retained.
No user data used in probes. No external accounts/scopes/workers/license/spend
or credential permission changes.

## QA
Nine baseline failures: eight missing400 responses and changed state. Green
SDK683 (658+25) covers four malformed quoting variants on preview/actual,
auth401/nonmember404 and unchanged keys/runs/snapshots. Two units added;
API34 suites323 tests pass. Fresh uncached API build, formats430, permissions50,
tokens48,138-route docs/security and diff checks pass. Existing CSV special
character roundtrip remains green. No whole-web/browser/Docker acceptance claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit; no remaining scoped issue.
