# Reject ambiguous import format bodies

## Developer
Shared access/query validation now checks non-null format count before preview
or real dispatch. Twelve format selectors explicitly covered, locale metadata
excluded. Null/undefined are absent, empty strings and empty entries are present.
No parser, database or single-format dispatch behavior change.

## Product
Preview previously preferred YAML over PO; actual import preferred PO over YAML.
Reject ambiguity rather than silently selecting different data. Real imports no
longer create keys/runs/snapshots for otherwise valid multi-format bodies.
Single-format/null compatibility retained. OpenAPI400 description updated.

## Designer
API-only fix, no visual UI change or screenshot acceptance claim. Error explains
one format is required instead of exposing parser-specific confusion.

## Security
Membership/locale-write and query validation remain before format count check.
Auth401/nonmember404 retained. Synthetic disposable fixture only. No external
account/scope/worker/license/spend changes or new credential permissions.

## QA
Baseline had seven targeted failures: six expected rejection responses and
changed keys/runs/snapshots. Fixed SDK567 (524+43) passes with21 initial cases
and22 all-selector ambiguity checks. All11 text fields paired with JSON tested
for preview/commit. All malformed bodies retain auth401/nonmember404. Null
format fields accepted on both paths. Fresh formats430/permissions50/tokens48,
uncached API build/API34 suites318 tests and138-route docs/security check pass.
No full-web/application-browser/Docker acceptance claim. Coverage22FULL/
7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews completed before commit;
no remaining scoped issue.
