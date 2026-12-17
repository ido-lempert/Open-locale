# Report skipped XLIFF units in the web editor

## Developer
Use the existing API count in single-file XLIFF receipts. Keep the skip note
in the write receipt itself so partial imports retain their warning styling,
and carry the note into the retained-values recovery message. ZIP receipts
and API behavior are unchanged.

## Product
Distinguish units without a target from unchanged translations and import
failures. Preview explains what would be skipped, and an import explains
what was skipped. A skipped unit cannot replace a saved translation.

## Designer
Fixed singular key and translation labels found during screenshot review.
Inspected the new desktop and 390px mobile captures after the fix. The skip
note wraps without clipping and the existing translation remains visible.

## Security
Accept only a nonnegative safe integer when the optional XLIFF count is
present. The note uses fixed text and the validated number. No changes to
parsing, scope, authentication, network calls, or write behavior.

## QA/integration
The new receipt assertion failed on the old UI. All 66 focused tests, the
uncached Angular production build, and 26 Chrome/API/PostgreSQL checks passed
on the final code. The real XLIFF fixture combines a unit with only a source
and a unit with a target. Preview leaves keys unchanged. The import preserves
`alpha` as `Original` and saves `Applied translation` for `xliff.saved`.
The partial-warning regression check passed. The updated broad visual script
was syntax-checked but not run. No full Compose run or coverage promotion.
