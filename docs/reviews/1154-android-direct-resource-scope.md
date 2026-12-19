# 1154: Keep Android string and plural imports at the resource root

- Developer: Check both supported resource types in one lexical scope pass. A string or plural record nested below a wrapper rejects the document. Keep existing per-record and boundary error accounting before the new scope check.
- Product: An ignored wrapper no longer creates a translation or plural entry. Direct strings and plurals and an empty resources root still work. Unrelated direct resource types that were ignored do not become translations.
- Designer: No screen change. The README states that strings and plurals must be direct children, and that a wrapped record prevents partial saves.
- Security: The scope check resolves nothing and runs before results leave the parser. Earlier comment, declaration, attribute and plural validation are unchanged. No external effects or scope changes.
- QA/integration: The previous Android parser failed the new wrapped-record regression. An uncached API build, 91 targeted format tests and 620 real PostgreSQL/API checks passed. Preview and import both reject a nested plural with a valid sibling without changing saved values or import history. Format support remains partial, and Compose and workers are unchanged.
