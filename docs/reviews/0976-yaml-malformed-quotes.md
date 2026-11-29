# Reject malformed YAML quotes

## Developer
Single-quoted decoder consumes doubled apostrophes only; an unmatched interior
apostrophe rejects. Double-quoted decoder rejects literal interior double quotes,
keeping backslash escape parsing unchanged. Shared helper also decodes keys,
whose scanner already finds the first closing quote.

## Product
Stop treating adjacent quoted tokens or closing-quote junk as a translation.
Fail the whole import before writes rather than guessing. Valid escaped double
quotes and doubled apostrophes remain accepted. This remains a YAML subset.

## Designer
API-only parser validation. No UI/visual/screenshot acceptance claim.

## Security
Malformed quoted payload cannot create data under silently rewritten values.
No syntax execution, access-control, worker, license, spend or scope changes.
Existing syntax-like quoted text regression remains green.

## QA/integration
Four baseline HTTP assertions failed exactly for adjacent and junk quote cases.
After fix, all four400 with exact unchanged map, including valid preceding row
not written. Unit checks all four plus valid quote escapes. Fresh uncached build
and API37 suites342 tests, formats468, SDK830, permissions50, tokens48 pass.
138-route docs/security declaration consistency and diff whitespace checks pass.
No full browser/UI/Docker assertion; coverage22FULL/7PARTIAL/1MISSING unchanged.
Five passes complete before commit with no scoped finding left open.
