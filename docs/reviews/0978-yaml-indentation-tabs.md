# YAML indentation tabs

## Developer
Compute indentation once and check its complete prefix for tabs. Replaces partial
patterns that missed tabs followed immediately by content after initial spaces.
Do not scan scalar contents. Existing blank/comment line skip remains unchanged.

## Product
Enforce the documented YAML subset rejection of indentation tabs rather than
silently guessing map structure. This change covers content lines, not comments.
Quoted literal and escaped scalar tabs remain data.

## Designer
API-only validation; no UI/visual/screenshot acceptance claim.

## Security
Malformed indentation fails before import writes. No alias execution, access,
worker, license, spend, account or credential-scope change.

## QA/integration
Three exact baseline HTTP failures cover one-space, two-space and repeated-tab
prefixes. Green400/exact unchanged map, including valid preceding row not written.
Unit also covers starting tab and tab-followed-by-spaces, quoted raw tab and
exported escaped tab roundtrips. Fresh uncached build/API37 suites344 tests,
formats477, SDK830, permissions50, tokens48,138-route docs/security declaration
consistency and diff whitespace checks pass. No full UI/browser/Docker claim.
Coverage22FULL/7PARTIAL/1MISSING unchanged. Five reviews before commit complete;
no scoped finding left open.
