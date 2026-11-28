# Token-revocation path validation

## Developer
Revocation uses the same UUID-shape check as identity unlink, deliberately inside
the handler AFTER session-only and step-up checks. A parameter pipe would change
precedence for authenticated API tokens/non-MFA sessions. No service change.
Uncached API build/API34 suites318 tests pass.

## Product
Malformed IDs400 rather than500; unknown/foreign valid IDs404. Owner revocation
still takes effect immediately. Failed probes preserve tokens and metadata other
than legitimate lastUsedAt updates from API-token authentication.

## Designer
API-only behavior, no UI change or new visual acceptance claim.

## Security
Unauthenticated401, API-token403 and step-up403 remain ahead of ID validation.
No raw token disclosure. Authentic local session and isolated fixture DB toggle
exercise non-MFA step-up without account generation/epoch bypass. No real account,
credential, token scope, worker, license or spend change.

## QA
Baseline three malformed UUID500 failures reproduced. Initial metadata equality
included lastUsedAt, legitimately changed by API-token probes; compare stable
metadata excluding that usage field, rerun baseline with only three intended
failures, then fixed run green. Tokens45 (34+11), authz29,2FA37, SDK445,OTA117,
browser26,crypto2 providers132,URL81,redirect100,strict types/package runtime2 pass.
Combined extended run hit command limit after completed 2FA and SDK contracts,
during startup harness; checked completed logs and reran harness separately:
startup3 green. No partial-run acceptance claim. Docs/diff pass. No fresh
application-browser/whole-web/Docker or external acceptance claim. Coverage
22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete before commit.
