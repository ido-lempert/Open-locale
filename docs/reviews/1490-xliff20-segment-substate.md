# 1490 - XLIFF 2.0 segment subState

Import accepts a custom `subState` on a single segment with an explicit
standard `state`. This subset accepts an XML name-token authority prefix
(excluding the reserved `xlf` prefix), then a colon and a nonblank sub-value.
The sub-value may contain spaces or colons. Neither annotation controls
Open-locale review status or appears on export. See
[OASIS subState](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#substate).

## Review passes

- Developer: decode references once and split on the first colon only. Keep
  the existing state enum, target text and XLIFF 1.2 behavior unchanged.
- Product: a valid custom workflow annotation no longer blocks import, but
  Open-locale has no custom state mapping or metadata round trip. Row 17 is PARTIAL.
- Designer: no UI change or screenshot. The saved translation remains unverified.
- Security: annotation validation applies before a protected unit can be
  skipped. The annotation does not change permissions, review status or XML output.
- QA/integration: 934 live API/PostgreSQL checks; 830 API Jest passed, 19 skipped;
  API build and docs consistency passed. OASIS XSD accepted the fixture. It
  also accepted the fixture without explicit state; the written standard and
  application enforce that dependency. Removing that guard failed the new
  rejection test; restored byte-for-byte (`6f5786a16b0ce62c3170625250c24122`)
  and reran green. Live import verified no write on rejection and no status
  or export side effect on acceptance.
