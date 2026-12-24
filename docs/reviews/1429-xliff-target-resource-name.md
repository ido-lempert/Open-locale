# 1429: Read plain XLIFF targets with resource names

- Developer: Add standard target resname to the existing plain-text attribute allowlist. Keep the unit ID as the exact import key. Do not broaden XML or layout handling, and continue rejecting malformed or duplicate attributes.
- Product: Accept tool-produced XLIFF that labels translated resources without turning resource labels into keys or losing separate units that share a label. The label is not exported. Row 17 remains partial.
- Designer: Document accepted metadata and how keys are determined. Inspected desktop and 390 px mobile editor previews. Their labels name an unrelated existing key, but the previews propose 2 and 3 new keys respectively, the same number of translation writes and 0 unchanged. No editor design change.
- Security: A resource label cannot rename or target an existing key. No external lookup or change to locale checks. A real import with labels colliding with an existing key leaves that key unchanged and exports only the expected text by unit ID.
- QA/integration: The prior parser failed the new repeated resource-label fixture. Both uncached production builds, 756 API tests (19 skipped), 824 real formats HTTP/PostgreSQL checks, 157 editor Chrome checks and five docs checks passed. Preview left keys, import runs and snapshots unchanged.

Source: [OASIS XLIFF 1.2 resname](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html#resname).
