# SDK translation history

## Developer
Add a typed `translations.history` helper over the existing read endpoint.
Encode project, key and locale as distinct path components, and return the
server's history entries without changing the response or server route.

## Product
SDK clients can inspect recent saved changes and review entries for a selected
key and locale without hand-building the path. The existing server limit is 50;
this is not paginated or a full audit, and no current write guard is returned.

## Designer
No UI change. SDK documentation says what the history contains and what the
caller needs to read before a guarded edit.

## Security
The helper uses the existing authenticated read and no-redirect transport. No
new permission or audience. Prior text and editor details remain project data.

## QA/integration
The new request check fails against the old SDK because the method is absent.
With the helper present, 36 query, 93 path, 64 redirect, 20 OTA and 22 formatter
checks pass. Strict/package consumer checks pass. The real PostgreSQL/HTTP SDK
suite passes 927 checks, including persisted review data, locale separation and
absent-key 404. REST docs match 139 routes. No coverage promotion.
