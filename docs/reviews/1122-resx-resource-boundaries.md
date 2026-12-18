# 1122: Require complete flat RESX resources

- Developer: Account for every RESX `data` record boundary when extracting flat resources. Reuse the same narrow boundary check for XLIFF, preserving its behavior. Broken boundaries discard the parsed rows before import proceeds.
- Product: A closed root does not make a file safe to apply if a resource entry inside is incomplete, nested or has an extra end tag. The importer rejects instead of saving some earlier entries and omitting the broken one.
- Designer: No visual change. Preview and import continue to use the existing invalid-file response; no misleading success receipt appears.
- Security: No change to supported XML declarations, entity handling, scopes or write permissions. Only lexical record accounting is added, not full XML validation.
- QA/integration: The prior build failed only the new incomplete resource regression. Uncached API build, 77 focused tests and 611 live HTTP/PostgreSQL format checks passed. Both preview and import reject the bad file; the stored value and import history do not change. Full Compose runtime, deployment and coverage unchanged.
