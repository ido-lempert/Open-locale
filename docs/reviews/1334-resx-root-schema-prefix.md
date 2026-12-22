# 1334: Accept an XML Schema prefix on a RESX root

- Developer: Allow `xmlns:xsd` or `xmlns:xs` on unqualified `<root>` only when the value is the XML Schema URI. Import still reads only flat, direct `<data>` records with string values.
- Product: A RESX file can place the schema prefix on the root instead of on the schema element. Preview and import now accept both placements. Schema declarations are not translations and do not round-trip on export.
- Designer: Inspected desktop and mobile previews. Both show the proposed counts and keep the existing value visible. No new controls or status text changed.
- Security: The namespace URI is compared as literal text, not loaded. Default namespaces, unrelated declarations, other URIs for these prefixes and nested data remain unsupported.
- QA/integration: The new parser test failed before the fix. The uncached API build, 675 API tests (three Android compiler skips), 763 format checks, 126 Chrome/API/PostgreSQL checks and five docs checks passed. The browser preview left keys, runs and snapshots unchanged; the real import stored only the direct resource text.
