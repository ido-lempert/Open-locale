# 1398: Explain the locale differences between pinned OTA publications

- Developer: Derive shared and side-only locale codes in one computed view of the existing exact metadata. One-sided lists follow the displayed direction. The metadata and comparison keep their existing invalidation behavior.
- Product: A reviewer can see why a locale without a counterpart has no comparison link. The disclosure can show coverage differences even if no additional locale is shared.
- Designer: Inspected desktop forward and 390px reversed results with the locale section expanded. The version label and side are explicit, and the locale codes wrap in the narrow view.
- Security: No new requests or access changes. The locale codes are only the already validated metadata, not a translation read or availability guarantee. Only the shared locales receive pinned links and the existing Run guard remains in force.
- QA/integration: The negative run failed exactly the two added directional coverage checks. Both uncached builds, 248 focused web tests, 101 OTA and 46 OTA download browser checks, and five docs checks passed. The download suite was rerun standalone after the combined command timed out during local teardown. Verified the one-sided French fixture never gets a link and moves from To to From on reverse, with no extra request. Coverage unchanged.
