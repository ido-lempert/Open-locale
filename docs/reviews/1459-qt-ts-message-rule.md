# 1459 - Qt .ts messages say exactly what they may carry

Status: shipped on `main`. Follow-up to 1456.

## What changed

- `apps/api/src/app/translations/qt-ts.ts`: after a message's source and
  translation are read, the rest of the message body must be empty apart from
  the metadata `lupdate` writes: `<location>` (self-closing or paired),
  `<comment>`, `<extracomment>`, `<translatorcomment>` and `<oldsource>`.
  Anything else rejects the message.
- `qt-ts.spec.ts`: one case for a real `lupdate` message carrying all five
  metadata elements, and one for a message with an element outside that set.
- `scripts/formats-test.mjs`: two HTTP checks, the same pair.

Honest scope note: metadata was already tolerated, because the parser only
looked for `<source>` and `<translation>` and ignored the rest. What was missing
is the other half of the rule: an unknown element inside a message was silently
ignored, so a typo or an unsupported construct imported as if it were fine. The
message now has a stated shape, and both halves are tested.

## Review passes

Developer. The first probe removed the new rule and the suite still passed,
which is what exposed that the rule only tightens the unknown-element side. The
test was extended with the unknown-child case so the rule has a check that
fails without it.

PM. No new surface: the same format, the same routes, stricter validation.

Designer. Nothing visible.

Security. Stricter parsing, no new input path: a message that carries anything
unexpected now rejects instead of importing partially.

QA / integration. Negative probe: removing the rule let a message with a
`<weird/>` element import and failed exactly the new unknown-child check.
Probe removed, module md5 verified against the pre-probe copy, suite re-run
green.

## Evidence

- `formats-test.mjs`: 867 checks pass (was 865).
- `apps/api` jest: 789 passed, 19 skipped (+2).
- No web or docs change in this commit: the routes and the picker are unchanged.
