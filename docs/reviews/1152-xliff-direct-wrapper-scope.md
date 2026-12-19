# 1152: Keep XLIFF units in the supported wrapper scope

- Developer: Reuse lexical child-scope checks for XLIFF file, body and translation-unit elements. An existing wrapper must be a direct child at its level. Unversioned and wrapperless inputs with direct units still work. RESX behavior is unchanged by the shared helper.
- Product: The importer no longer lifts units, bodies or files out of an unsupported parent. A malformed structure cannot create a translation or replace a valid saved sibling. Standard headers and flat units still work.
- Designer: No screen change. The README describes the accepted flat structures and the rejection of unsupported extra wrappers.
- Security: Keep declaration rejection and all existing locale, source and target checks. The parser tracks scope without loading schemas or resolving entities. Scope failures happen before import writes.
- QA/integration: The previous parser failed the new regression by lifting nested units. Passed an uncached API build, 88 targeted format tests and 617 real PostgreSQL/API checks. Both preview and import reject the nested document without changing translations or import history. Format coverage remains partial; no Compose or worker change.
