# Handle literal percent escapes in the SDK and QA

## Developer
Consume `%%` before scanning printf argument tokens. The JavaScript SDK
renders it as one percent without consuming a parameter. QA excludes it
from placeholder comparison. Existing named and positional arguments work
as before; substitutions are still not reparsed.

## Product
A translation like `Coverage is %d%%` displays as `Coverage is 40%` when
passed 40. Literal `%s` examples written `%%s` no longer demand an argument.
QA still flags changing a real argument into literal text.

## Designer
Document the literal escape beside the supported formatter syntax. The QA
interface is unchanged; existing issue wording now lists only real arguments.

## Security
Fixed token rules only. No evaluation, new dependencies, requests, or
changes to permissions or data access.

## QA/integration
The new renderer check failed on the old code. The previous QA token rule
also produced the wrong argument lists for the new three-locale fixture.
Final checks passed: 148 SDK runtime checks, strict SDK types, 32 Chromium
SDK checks, an uncached API build, and 41 real HTTP/PostgreSQL QA checks.
The real QA fixture ignored the literal escape and flagged the missing
numeric argument. No full Compose run or coverage promotion.
