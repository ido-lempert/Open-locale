# Reject unpaired UTF-16 surrogates before import writes

## Developer
Check the shared parsed-import text boundary used by preview and write.
Validate names, values and every plural form; a Unicode-mode pattern matches
isolated surrogate code units without matching a valid pair. Existing NUL
validation and its error stay unchanged.

## Product
An import that cannot preserve the original text now fails explicitly before
writing. Preview rejects the same input. Valid supplementary characters,
including a paired escape from a Java properties file, still import intact.

## Designer
Use a fixed error that identifies the Unicode problem without including file
contents. No editor layout change.

## Security
No parser, credential, permission or transport behavior changes. Validation
runs before the shared import write path and does not store rewritten text.

## QA/integration
Three new checks failed against the previous API. The uncached production
API build and 588 real PostgreSQL/HTTP format checks pass now. New cases cover
malformed names, Java properties values, and a plural form separate from
`other`, with no stored value or import-run change. A valid supplementary
character remains unchanged through the positive test. Five reviews complete
before commit; no Compose run or coverage promotion.
