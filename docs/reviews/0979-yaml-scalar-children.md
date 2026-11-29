# YAML scalar children

## Developer
Track the most recent accepted scalar indentation. Reject greater-indented
content until a sibling or dedent appears. Map openings clear the scalar guard,
so nested maps stay valid. Blank/comment lines do not clear a scalar boundary.
No recursive parse or change to value decoding.

## Product
Do not silently reinterpret an illegal child under a scalar as another key.
Fail the import before writes. Ordinary nested maps, siblings and root dedents
remain supported. This is not full YAML indentation grammar validation.

## Designer
API-only structural validation, no UI/visual/screenshot acceptance claim.

## Security
Pre-write validation preserves all-or-nothing malformed-import rejection.
No syntax execution, authorization, worker, license, spend or scope changes.

## QA/integration
Two exact baseline HTTP failures: root scalar child and nested scalar child.
Green400 and exact unchanged map, including preceding scalar not written.
Unit adds explicit sibling/dedent control. Existing map roundtrips stay green.
Fresh uncached build/API37 suites345 tests, formats479, SDK830, permissions50,
tokens48,138-route docs/security declaration consistency and diff checks pass.
No full UI/browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged.
Five passes complete before commit, no scoped finding remains open.
