# 1501 - XLIFF 2.0 automatic direction on inline spans

Paired `pc` and split `sc`/`ec` codes accept explicit `dir="auto"` in the
subset whose enclosing scopes also use automatic direction. The stored
codes and export use the equivalent implicit default. Forced directions
remain unsupported, and `ph` does not take this attribute. See
[OASIS dir](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#dir).

## Review passes

- Developer: validate direction during inline normalization before resolving
  any data reference. Keep marker order and existing ID and balance checks.
- Product: accept redundant defaults without enabling direction overrides or
  extending allowed inline markup. Row 17 is PARTIAL.
- Designer: no UI change or screenshot; the stored token and its payload
  stay in their existing form.
- Security: reject forced directions and direction attributes on placeholders
  before writing. No insertion of control characters or permission changes.
- QA/integration: 953 live API/PostgreSQL checks, 854 API Jest passed and 19
  skipped; API build and docs consistency passed. OASIS XSD accepted `auto`
  and `rtl` on spans and rejected `dir` on `ph`. The live API verified the
  narrower `auto` subset and no writes on rejection. Removing the guard made
  the targeted negative test fail; restored byte-for-byte
  (`36bf4263d8d14dd6602499d6f8821ad2`) and reran green.
