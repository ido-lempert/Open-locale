# 1489 - XLIFF 2.0 segment states and target position

The single-segment import reads a target with an explicit first-position
`order` and accepts the four standard segment `state` values. The external
state does not set the translation's Open-locale review status. Export is
unchanged. See [OASIS order](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#order)
and [state](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html#state).

## Review passes

- Developer: target-only `order` is a positive integer spelling whose value
  must be 1, the only position in this subset. Validate the standard state
  list without storing either annotation. Preserve exact target spacing.
- Product: imports with standard editor annotations remain unverified until
  reviewed in Open-locale. No multi-segment reorder feature. Row 17 stays
  PARTIAL.
- Designer: no UI change or screenshot.
- Security: external `state=final` cannot mark a translation as reviewed.
  Invalid metadata rejects even for protected units. No new permissions.
- QA/integration: 932 live API/PostgreSQL checks and 828 API Jest passed,
  19 skipped. API build and docs consistency passed. OASIS core XSD accepted
  the live state and integer spelling and rejected the invalid state. The
  live application separately rejected a second-position target and kept
  saved values unchanged. Removing either guard failed the new test;
  restored byte-for-byte (`dd09b7c6993a8a4cc87be434a10ac493`) and reran green.
