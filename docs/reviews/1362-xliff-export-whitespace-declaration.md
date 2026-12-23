# 1362: Declare whitespace preservation in XLIFF exports

- Developer: Emit the standard file-level `xml:space="preserve"` attribute from the shared XLIFF 1.2 serializer. Regular exports, source-only handoffs and each XLIFF ZIP entry use it. Keys, escaping, empty targets, source-only selection, filenames and import behavior are unchanged.
- Product: Ask downstream translation tools to keep significant whitespace. This does not make third-party editors follow the setting. Saved whitespace already round-tripped in Open-locale; the change communicates that intent to other tools.
- Designer: Chrome captures show the new guidance next to a regular Hebrew export receipt on desktop and a source-only handoff receipt on mobile, both on main. Inspected the captures and checked the hint and receipt fit both viewports. The unsaved grid draft remains visible.
- Security: A fixed XML attribute adds no inputs or network dependencies. Existing guards for authorization and invalid XML stay in place, with no new writes. Saved text still uses escaped XML and does not override the file attribute.
- QA/integration: The new focused test failed on the previous serializer. Uncached production Angular and API builds passed (existing Angular initial-bundle budget warning). 746 API tests, 807 real HTTP/PostgreSQL checks, 43 Chrome checks and five docs checks passed. Chrome parsed the handoff download as XML and verified exact whitespace in the source-only text and saved target; HTTP checked both ZIP entries and a reimport preview with no translation changes.

Sources: [OASIS XLIFF 1.2](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html) and [XML 1.0 whitespace handling](https://www.w3.org/TR/xml/#sec-white-space).
