# 1457 - PHP array import and export

Status: shipped on `main`. Second slice of row 17.

## What changed

- `apps/api/src/app/translations/php-array.ts` (new) with `php-array.spec.ts`.
  - `parsePhpArray` reads the Laravel shape `<?php return [ 'key' => 'value', ... ];`
    with single-quoted keys and values, unescaping `\\` and `\'`. Empty values are
    kept as empty translations; duplicate keys are rejected.
  - Rejected, never silently dropped: double-quoted strings (PHP interpolation),
    nested arrays, `array(` syntax, concatenation, variables and any leftover text
    inside the array.
  - `toPhpArray` writes sorted keys with the same quoting, so its own output
    re-imports to the same rows.
- `dto.ts`: `php` field. `translations.controller.ts`: `GET
  /api/projects/:id/export/:locale/php` plus the import dispatch.
  `translations.service.ts`: `exportPhp`, `importPhp`, bundle entries, the parse
  dispatch, the format list and the "provide entries" message.
- `docs/openapi.ts`: the new export operation, `php` in the bundle enum, and the
  import description. Route surface is 143/143.
- Web: `php` in `IoFormat`, `.php` extension detection, the picker option
  "PHP array", export type/extension/label, import field mapping, and a
  `PhpCatalogRejection` with its editor message.
- `scripts/formats-test.mjs`: five HTTP checks (import accepted, quotes
  unescaped, export shape and escaping, round-trip stable, nested arrays reject).

## Review passes

Developer. Two defects were caught here. The round trip failed on its own export
because a broad "no comments" pre-check rejected any `#` in a value, which real
translations contain; the check is gone and the leftover-text rule already
rejects comments inside the array. And the first `\\.` escape in the spec needed
double escaping to express a literal backslash.

PM. Same picker, bundle support and per-key partial semantics as every other
format; nothing new for a user to learn beyond the option.

Designer. No new screens: one more option in the existing format picker.

Security. The parser is a strict data reader: anything that is not a top-level
single-quoted pair rejects the file, so no PHP code is ever interpreted. The
export route sits behind the same project read guard as the other exports.

QA / integration. Negative probe: removing the leftover-text rule let a nested
array import silently and failed exactly the "nested arrays reject" check.
Probe removed, module md5 verified against the pre-probe copy, suite re-run
green.

## Evidence

- `formats-test.mjs`: 860 checks pass (was 855).
- `apps/api` jest: 783 passed, 19 skipped (+4 for the new spec).
- `nx test web`: 4248 passed. `nx build web`: passes.
- `npm run test:docs`: route surface 143/143.
- `nx build api`: passes.
