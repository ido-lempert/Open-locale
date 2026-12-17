# Check the retained OTA bundle matches the web view's request

## Developer
Validate the returned branch, numbered version, locale and translation-map
shape at the web API boundary, before storing or rendering the response.
Keep query and publication pin forwarding unchanged.

## Product
A successful HTTP response for a different locale, branch or version cannot
appear or download under the requested label. A mismatched response uses
the existing unavailable state. A subsequent valid refresh still works.

## Designer
Reuse the existing unavailable-state copy and disabled Download button.
Do not show rejected translation text or raw request details. No layout change.

## Security
Fail closed on a malformed or scope-mismatched response; keep stale values
out of view and download. This compares returned scope fields, not the
publication identity or response digest. Access rules are unchanged.

## QA/integration
The browser fixture failed on the old client: a 200 with another locale
became visible. The final checks passed: 66 focused tests, an uncached
Angular production build, and 20 Chrome/API/PostgreSQL checks. The real
browser hides that fixture's text and disables the download; valid pinned
and unpinned reads still work. No Compose run or coverage promotion.
