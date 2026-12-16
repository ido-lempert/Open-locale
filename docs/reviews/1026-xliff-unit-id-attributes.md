# Use the exact XLIFF unit ID

## Developer
Read the unit attributes with the shared lexical reader. Accept ordinary
single/double quotes and XML whitespace around `=`; decode the exact `id`
once. Reject missing, malformed or duplicate attributes. Reject an empty
self-closing unit without consuming its sibling. Other well-formed unit
metadata retains its ignored behavior.

## Product
A plain-text XLIFF unit with a single-quoted ID now imports under the intended
key. A prefixed attribute or resource name is never a substitute for `id`.
This does not add inline XML, segmentation, or review metadata imports.

## Designer
The README describes what selects the key. No visual change.

## Security
Metadata is parsed as lexical text only. No namespace resolution, external
entities, new endpoint or permission changes. An ambiguous ID cannot direct a
write. Coverage remains partial for the file format subset.

## QA/integration
Two new focused checks fail on the old code. RESX and XLIFF now pass 34 tests.
All 548 real PostgreSQL/HTTP format checks pass, including exact key use for a
quoted ID and refusal of duplicate ID attributes in preview. Uncached API build
and docs consistency pass. Five reviews complete before commit.
