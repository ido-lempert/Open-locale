# 1392: Return focus to Run after clearing or dismissing a linked OTA comparison

- Developer: Restore focus only when the focused control being removed belongs to a linked comparison. Ordinary programmatic clears and manual comparison behavior stay unchanged. Use the component's view reference, not a global selector.
- Product: Clearing a result or dismissing an in-progress comparison leaves the open bundle and version options in place. It returns the reviewer to Run but does not start over.
- Designer: Inspected desktop focus on Clear before activation and narrow mobile focus on Run after clearing, with the result gone and the retained picker still visible.
- Security: The behavior is local UI only and adds no request or permission. Existing invalidation discards a late response to a dismissed comparison and prevents it from restoring results.
- QA/integration: The old behavior failed exactly the two new focus checks. During review, replaced a view query initializer that broke direct component construction in the unit suite. Both uncached production builds, 247 focused web tests, 81 OTA and 46 OTA download browser checks, and five docs checks passed after correction. Browser tested finished and held-response dismissal paths, fixed pins and no automatic retry. Coverage unchanged.
