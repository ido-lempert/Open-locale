# JSON export depth roundtrip parity

## Developer
Share100 object-depth constant between flatten/import and unflatten/export.
Preflight segment count; if nesting would exceed bound return complete flat map
before building a nested tree. Existing prefix-collision fallback retained.
Root0 means101 segments (100 objects) allowed,102 segments fall back.

## Product
Literal dotted keys remain allowed even with many segments. Export should not
turn valid stored data into a shape import rejects. All keys fall back together,
not a mixed nested/flat response. Normal bounded nesting and explicit flat stay
unchanged. OpenAPI documents additional fallback condition.

## Designer
API-only shape compatibility note, no UI/visual/screenshot claim.

## Security
Avoids generating overly nested export trees for deeply dotted names. Existing
membership/prototype/collision safeguards retained. Synthetic local fixture only.
No external account/scope/worker/license/spend or credential permissions changed.

## QA
Two baseline failures: missing complete flat fallback and rejected reimport.
Green SDK728 (725+3) proves literal dotted name remains importable, export
matches explicit flat map including ordinary sibling and reimports unchanged.
Unit checks100 nested objects accepted,101 falls back and roundtrips. Fresh
formats460/permissions50/tokens48, uncached API build/API34 suites329 tests,
138-route docs/security/diff checks pass. No whole-web/browser/Docker claim.
Coverage22FULL/7PARTIAL/1MISSING/defaultOFF unchanged. Five reviews complete
before commit; no scoped issue remains.
