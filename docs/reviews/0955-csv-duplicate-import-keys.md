# Reject duplicate CSV import keys

## Developer
Check parsed rows with Set before Object.fromEntries. Validation in shared CSV
parseImport path covers preview and actual import without changing CSV syntax
or generic parser consumers. Header already removed. Empty/prototype names use
exact string equality, not object membership. OpenAPI400 description updated.

## Product
Silently taking the last translation hides ambiguous input. Equal-value and
quoted-equivalent duplicate names now reject the complete CSV before snapshot,
run or key writes. Ordinary distinct names and valid raw CSV roundtrip retained.
No broad malformed-CSV syntax fix claimed.

## Designer
Fixed short validation message, no raw input or database details. API-only;
no UI change or screenshot acceptance claim.

## Security
Existing controller access/query/format checks precede dispatch. Auth401 and
nonmember404 retained for every probe. Disposable local fixture only; no new
external account/scope/worker/license/spend or credential permissions.

## QA
Baseline nine failures: eight missing400 responses and changed state. Green
SDK658 (633+25) covers differing/same/quoted/prototype duplicate names across
preview/actual, auth401/nonmember404, unchanged keys/runs/snapshots. Fresh
formats430/permissions50/tokens48, uncached API build/API34 suites321 tests,
138-route docs/security and diff checks pass. Existing CSV special-character/
raw roundtrip tests retained. No whole-web/browser/Docker acceptance claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit, no remaining scoped issue.
