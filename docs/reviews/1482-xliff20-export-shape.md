# 1482 - XLIFF 2.0 export shape

An empty 2.0 download has one empty group and zero units. This satisfies the
core schema without introducing a fake translation key. A selected key that
cannot be written unchanged as an XML name token now returns a 422 with
`XLIFF_20_EXPORT_KEY_NAME`. The response recommends 1.2 or another format
rather than changing or omitting any key. See [OASIS XLIFF 2.0 core schema](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/schemas/xliff_core_2.0.xsd).

## Review passes

- Developer: validate the final selected keys, including source-only units
  only when requested. Keep name validation separate from XML character
  checks. Leave the default exporter and the existing import reader alone.
- Product: a success receipt now confirms the request got a file, not an error
  or a silently altered key. Legacy 1.2 still writes the original keys.
  Coverage row 17 stays PARTIAL.
- Designer: the API error offers an existing format as a fallback. No editor
  change or new visual surface, so no screenshot.
- Security: never normalize or omit an invalid key. Failed exports return
  neither the version nor the handoff receipt. No new permissions.
- QA/integration: 924 live API/PostgreSQL checks, 820 API Jest tests passed,
  19 skipped. API build and docs consistency passed. The OASIS core XSD
  accepted the actual empty download and rejected the old childless file.
  Live checks confirmed dry-run reimport was empty, source-only validation
  applied only on handoff, and 1.2 retained the original names. Reinstating
  the old empty shape and adding key trimming each failed their own test.
  Restored byte-for-byte (`731960fcf1f3c4964b56dd2ac6cb41bd`) and reran green.
