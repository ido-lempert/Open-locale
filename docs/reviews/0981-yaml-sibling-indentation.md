# YAML sibling indentation

## Developer
Record first accepted child indentation on each map frame and root. After map
frames pop, require the new sibling to match its parent's established width.
Retain arbitrary positive nesting increments, not fixed two-space indentation.

## Product
Reject partial dedents and changing root indentation rather than silently moving
keys under a different parent. Consistent indented root maps remain supported.
This remains the documented string-map YAML subset, not full YAML validation.

## Designer
API-only structure validation; no UI/visual/screenshot acceptance claim.

## Security
Malformed maps fail before import writes. No alias execution, account, worker,
license, spend or scope changes. Bounded per-frame state, no recursive parsing.

## QA/integration
Three exact baseline HTTP failures: child width, partial dedent, root width.
Green400/exact unchanged map. Unit control has one-space root and three-space
child increment with siblings/root dedent. Existing nested/flat roundtrips green.
Fresh uncached build/API37 suites347 tests, formats486, SDK830, permissions50,
tokens48,138-route docs/security consistency and diff checks pass. No whole
UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five passes
complete before commit, no scoped finding left open.
