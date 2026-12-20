# 1243: Read adjacent gettext entries as separate translations

- Developer: Finish each entry at the next active entry or obsolete block, even without blank lines. A singular entry needs an explicit msgstr. Plural slot and context restrictions stay in place.
- Product: Compact PO and POT files no longer lose entries or skip a live translation next to an obsolete one. An incomplete entry rejects the upload rather than being interpreted as a saved blank.
- Designer: No visual change. The README and import error explain the difference between missing and explicitly empty translation text.
- Security: This only changes record boundaries and required fields. The file does not gain evaluation or execution behavior, and rejecting an incomplete entry leaves neighboring saved translations unchanged.
- QA/integration: The uncached API build, 275 translation tests including AAPT2, 702 real HTTP/PostgreSQL format checks, and five docs checks passed. Removing the required singular msgstr guard failed exactly its new regression. No Compose, worker, or coverage change.
