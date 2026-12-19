# 1158: Stop XML exports containing unrepresentable characters

- Developer: Share the XML 1.0 character rule with the import guard. Check the actual serialized output before returning the five XML formats. This covers paired XLIFF sources, stored plural forms and TMX memory. XML ZIPs use those same exporters and fail before sending an archive.
- Product: Return 422 instead of downloading XML the recipient cannot parse. Never strip or edit the saved values. An unaffected locale and JSON still export normally.
- Designer: No screen change. The API error names the requested format and locale, describes the problem and suggests using a non-XML export or correcting the saved text. The API reference and README document the failure.
- Security: No new read scope and no data changes. The diagnostic does not repeat affected text. Authentication and authorization happen before serialization as before.
- QA/integration: Nine live checks failed on the previous build and passed after the fix: five single XML outputs and four XML ZIP formats. The complete live suite passed 640 checks, along with 115 format tests, docs consistency across 140 routes and the uncached API build. Saved data and history, valid locale export and JSON were independently checked. No Compose, worker or coverage change.
