# 1256: Require empty translation values in POT templates

- Developer: Check decoded POT rows in the shared parser after existing syntax and format checks. The metadata header is not a translation row. PO parsing is unchanged.
- Product: A translated catalog mislabeled as POT no longer changes saved translations or creates partial keys. An invalid locale file in a ZIP still leaves valid locale entries eligible to import.
- Designer: The API tells callers to use PO for a translated catalog or keep POT values empty. README and the API reference describe the rule. No editor layout or error rendering change.
- Security: Reject before any translation, key, snapshot or import-history write. The error does not expose source text or translation content.
- QA/integration: The previous build failed exactly the two new POT rejection checks. The uncached API build, 287 translation tests including AAPT2, 723 HTTP/PostgreSQL format checks and five docs checks passed after the fix. Actual PO delivery still changes translations as intended.

Reference: [POT file format](https://fileformats.org/data/structured-text/gettext/pot/), structure and the separate metadata header.
