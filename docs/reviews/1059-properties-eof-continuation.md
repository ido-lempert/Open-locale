# Read a Java properties continuation at EOF

## Developer
Treat a final natural line without a newline as terminated for the existing
continuation scanner. An odd trailing backslash continues into empty text;
paired backslashes still decode to literal backslashes.

## Product
A `.properties` file saved without a final newline no longer rejects a
last-line continuation that Java accepts. Existing malformed-escape and
duplicate checks still apply. Export is unchanged.

## Designer
Document the EOF behavior and how to keep a literal backslash. No UI or
message layout changes.

## Security
Retain the bounded text scanner and existing byte limits. No added parser,
file access, network call, or change to permissions.

## QA/integration
The EOF test failed on the prior parser. All 32 focused checks, the uncached
API build and 589 real PostgreSQL/HTTP format checks pass. A real preview
wrote nothing, and the import saved text without the continuation marker.
OpenJDK 11 agreed for one to four trailing slashes at EOF and before LF, CR
and CRLF. The logical line model is described in the
[Java Properties docs](https://docs.oracle.com/en/java/javase/11/docs/api/java.base/java/util/Properties.html).
Five reviews complete before commit; no Compose run or coverage promotion.
