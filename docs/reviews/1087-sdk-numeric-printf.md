# 1087: Validate numeric SDK message arguments

- Developer: `%d`, `%i` and `%f`, positional or sequential, share a type check. Finite numbers and nonblank numeric strings still work, integers still truncate toward zero, and `%s` still prints booleans. No runtime export or type signature changes.
- Product: A blank field or toggle no longer becomes a plausible but wrong number in translated text. Callers previously relying on boolean-to-number conversion must pass an explicit number. Types and README explain the accepted inputs.
- Designer: No UI change. The existing error identifies the numeric token and message key without printing the rejected value.
- Security: Nonnumeric types are rejected without asking an object to convert itself. This is a formatter contract change, not an HTML sanitization feature; callers still render to text.
- QA/integration: A false argument reproduced the missing exception before the fix. After it, Node and Chromium reject coercible nonnumeric values and continue to accept numeric strings. SDK runtime (154), strict types, package exports, URL contract (93), Chromium (35), and real API/PostgreSQL OTA (182) passed. No screenshot, Compose run, or coverage-status change.
