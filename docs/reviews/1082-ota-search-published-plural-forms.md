# Search loaded plural forms in the OTA web view

## Developer
Include text from loaded plural forms in the existing literal substring
search. Look up forms by their own key only. Keep pagination, value filter
classification, download content and endpoint scope unchanged.

## Product
A query can find a key through one of its published plural forms. This only
works when forms are loaded. Turning off the option keeps the query but
matches only keys and flat values. The empty/non-empty filter still concerns
flat values.

## Designer
Explain the current search scope in the result count. Inspected the final
390px Chrome capture: the query, matching key and form are readable together.

## Security
This is a local comparison over data already read through the authenticated
view. Search sends no requests and does not alter the publication or grants.

## QA/integration
The new check failed on the prior view. Final checks passed: 57 focused web
unit tests, uncached production build, and 19 Chrome/API/PostgreSQL checks.
The browser found uppercase `{COUNT}` only in a published form and stopped
matching it when forms were turned off. No full Compose run or coverage move.
