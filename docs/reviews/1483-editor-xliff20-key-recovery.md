# 1483 - Explain XLIFF 2.0 key-name failures in the editor

For an explicit 2.0 file or translator handoff, the editor now recognizes
`XLIFF_20_EXPORT_KEY_NAME`. It explains that no file downloaded and asks the
user to choose 1.2 and run the same export to preserve the original names.
Changing the picker clears the warning but never downloads on its own.

## Review passes

- Developer: the file and handoff requests share the exact 422 and error-code
  check. Other 422s retain their existing handling. The response confirmation
  and pending request rules are unchanged.
- Product: the fallback uses the existing version picker and the same export
  button, so a handoff stays a handoff. No silent downgrade or key changes.
- Designer: inspected a fresh mobile capture with the warning and picker
  both visible, and a desktop capture of the completed 1.2 retry.
- Security: the warning is fixed local text. It does not display server
  messages or private key names. No download on rejection, scope change, or
  picker movement alone. Permission checks are unchanged.
- QA/integration: 52 browser checks against the API and PostgreSQL; 1,011
  focused web Jest tests passed across 71 suites. Production web build and API
  docs consistency passed, with existing initial-bundle and OTA style budget
  warnings. Removing the typed response classification failed the two new
  positive cases and no others. Restored byte-for-byte
  (`d367eab1e221352070829d7a8b8847de`) and reran green. Browser setup removes
  the incompatible test key after the recovery check so it cannot affect
  the independent Android tests.
