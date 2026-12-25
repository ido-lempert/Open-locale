# 1458 - Apple plist import and export

Status: shipped on `main`. Third slice of row 17.

## What changed

- `apps/api/src/app/translations/plist.ts` (new) with `plist.spec.ts`.
  - `parsePlist` reads one `<plist version="1.0">` whose body is a single `<dict>`
    of `<key>`/`<string>` pairs, decoding entities and keeping empty values.
  - Rejected: nested dicts or arrays, `<data>`, `<date>`, `<integer>`, `<real>`,
    `<true/>`/`<false/>`, duplicate keys, keys with no value, DTD entity
    declarations and unresolvable entities. The Apple DOCTYPE line is accepted
    and ignored; the parser never loads a DTD.
  - `toPlist` writes sorted keys with XML escaping, so its own output re-imports.
- `xml-document-envelope.ts`: the root-name union gains `plist`.
- `dto.ts`, `translations.controller.ts` (`GET /export/:locale/plist` plus the
  import dispatch), `translations.service.ts` (`exportPlist`, `importPlist`,
  bundle entries, parse dispatch, format list, message) and `docs/openapi.ts`
  (new operation, bundle enum, import prose). Route surface is 144/144.
- Web: `plist` in `IoFormat`, `.plist` detection, the picker option
  "Apple plist", export type/extension/label, import mapping, and a
  `PlistCatalogRejection` with its editor message.
- `scripts/formats-test.mjs`: five HTTP checks (import with an empty value,
  mapping, export shape, round-trip, nested-array rejection).

## Review passes

Developer. The typed-value pre-check turned out to be dead code: every typed
value or nested container leaves text behind inside the dict, and the
leftover-text rule already rejects it. The pre-check was removed rather than
kept as a second, unproven guard.

PM. Same picker, bundle support and per-key partial semantics as the other
formats.

Designer. One more option in the existing picker; no new screen.

Security. The parser reads data only, ignores the DOCTYPE without loading it,
and rejects DTD entity declarations outright. The export route uses the same
project read guard as every other export.

QA / integration. Negative probe: removing the leftover-text rule let a nested
array import silently and failed exactly the nested-array check. Probe removed,
suite re-run green.

## Evidence

- `formats-test.mjs`: 865 checks pass (was 860).
- `apps/api` jest: 787 passed, 19 skipped (+4 for the new spec).
- `nx test web`: 4248 passed. `nx build web` and `nx build api`: pass.
- `npm run test:docs`: route surface 144/144.
