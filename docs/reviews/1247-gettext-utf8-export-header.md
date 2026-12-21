# 1247: Declare UTF-8 in all gettext exports

- Developer: Use a standard metadata header in PO and POT files, including empty and singular-only catalogs. Add a Plural-Forms line only when the export actually uses curated plural slots.
- Product: Other gettext tools can identify the file encoding after it leaves HTTP. POT translation entries remain empty, and reimport does not create a key for the header.
- Designer: No layout change. Updated the README and template comment to distinguish metadata from empty translation entries.
- Security: The header is a fixed encoding declaration, not interpreted user input. Existing locale and project read boundaries are unchanged.
- QA/integration: Uncached API build, 279 translation tests including AAPT2, 710 HTTP/PostgreSQL format checks, and five docs checks passed. Babel read the emitted Unicode PO and blank POT correctly. Omitting the singular PO header failed the new regression. No coverage, worker, or Compose change.

Reference: [GNU gettext header entry](https://www.gnu.org/software/gettext/manual/html_node/Header-Entry.html).
