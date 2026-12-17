# Find a key in the in-context editor

## Developer
Filter loaded keys by a case-insensitive substring of the key name. Keep
rows in place so hidden drafts, control values and conflict state survive.
When the allowlisted host selects a hidden key, clear the filter and bring
that row into view. Keep highlight replies compatible with existing hosts.

## Product
Editors can find keys from inside the frame without a host-page annotation.
Typing a search or selecting a key does not save a translation. The feature
does not discover annotations or edit host-page text in place.

## Designer
Provide a visible label, match count, no-match state and filter-cleared
notice with a live status region. Inspected Chrome screenshots for matching,
empty and host-revealed states; the revealed draft and Save remain visible.

## Security
The search uses only local key names. It is not sent to the host or API and
does not grant write access. The host message still uses the same origin,
source and project checks. Values remain out of HTML markup.

## QA/integration
The new check failed when the prior frame lacked the filter. Final checks
passed: uncached API build, 59 real Chrome/API/PostgreSQL editing checks and
43 in-context protocol checks. Tested trimmed/case-insensitive matching,
zero results, retained drafts and the host-highlight path with no write.
No full Compose run or coverage promotion; row 26 remains partial.
