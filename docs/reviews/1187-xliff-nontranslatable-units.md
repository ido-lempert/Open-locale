# 1187: Respect XLIFF 1.2 units marked do not translate

- Developer: Interpret the unqualified `translate` attribute on direct XLIFF 1.2 translation units as `yes` (the default) or `no`. Keep duplicate IDs, unsupported structure and wrong-locale targets invalid. Report `nonTranslatableSkipped` in preview, write and ZIP locale receipts without changing `untranslatedSkipped`.
- Product: Do not replace a saved translation or create a new key from a `translate="no"` unit. Ordinary sibling units still import. The flag is a rule for this import, not a new project key lock.
- Designer: The editor and CLI report units marked do not translate separately from units without a target. Inspected desktop and mobile Chrome captures: the preview-only message and both counters are legible and wrap without clipping. The SDK exposes the optional count in its receipt type.
- Security: Validate the attribute and the existing structure and language constraints before accepting any write. Keep the protection fail-closed for invalid translate values and duplicate IDs rather than guessing which unit should win.
- QA/integration: Uncached API/Angular builds, 36 parser tests, 32 editor unit checks, 32 real Chrome/PostgreSQL checks, 61 CLI contract checks, 665 local PostgreSQL/API format checks, five docs checks and SDK type checking passed. Live preview, write and ZIP verify separate counts. Temporarily letting a protected unit with a target reach the write rows broke only the targeted parser test; restored and reran. No coverage status or Compose verification change.

Attribute reference: [OASIS XLIFF 1.2](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html).
