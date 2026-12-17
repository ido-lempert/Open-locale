# Treat key-only Java properties as explicit empty values

## Developer
Handle a logical line without an unescaped separator as a key followed by
an empty value. Reuse the escape and duplicate checks. The writer still
emits an explicit equals sign for empty values.

## Product
Java properties files no longer need empty assignments rewritten before
import. As in [java.util.Properties](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/Properties.html),
a bare key has an empty value, so it can clear existing text on import.
The guide suggests preview before writing changes.

## Designer
Remove the outdated separator error wording and document the distinction
between an empty assignment and a rejected file. No visual changes.

## Security
Existing validation for malformed escapes, empty keys and duplicates stays in
place. No parsing of external references or changes to API permissions.

## QA/integration
The compatibility tests failed on the old parser. All 49 focused checks, the
uncached API build and all 584 real PostgreSQL/HTTP format checks passed.
Real preview left the stored value unchanged. Import then cleared it and
created a second empty value. OpenJDK 11 confirmed the same results on a
fixture with bare and escaped keys. No Compose run or coverage promotion.
Five reviews complete before commit.
