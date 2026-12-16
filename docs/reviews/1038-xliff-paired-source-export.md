# Export the saved base text as the XLIFF source

## Developer
Read target and base-locale values through one branch-scoped export query and
pair them by key identity. Preserve the existing target-driven list and sort.
The serializer now accepts separate source and target values. Exporting the
base locale itself still uses its value in both elements.

## Product
A target file no longer labels translated text as source-language text. The
source shows the saved base translation for that branch or stays empty when
missing; source-only keys are not introduced into the target download.

## Designer
Document how to interpret the source field and an empty source. ZIP entries and
single-file exports use the same output. No visual editor changes.

## Security
Keep the project membership check before resolving the branch or reading
translations. The base text comes from the same project and branch and is
already accessible under that project's read rules. Escape both XML values.
No permissions, cache, import behavior or response media type changes.

## QA/integration
The old export failed the source-pairing regression. The corrected branch test
seeds both branch values explicitly rather than assuming the branch copied
translations. All 43 focused unit checks, the uncached API build, and all 558
PostgreSQL/HTTP format checks passed. Cases include missing and explicitly
empty sources, target roundtrip, base locale, alternate branch, a nonmember's
404 and ZIP parity. Five reviews complete before commit. Coverage unchanged.
