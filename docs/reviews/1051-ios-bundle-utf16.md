# Accept BOM-marked UTF-16 in iOS ZIP entries

## Developer
Decode an `ios` bundle's matched `.strings` entry as UTF-16 only when its
BOM supplies little- or big-endian byte order. Otherwise decode UTF-8 with the
existing BOM policy. Resolve each locale filename before decoding and keep the
same per-entry size and import checks.

## Product
iOS ZIP uploads can now carry the same UTF-8 and BOM-marked UTF-16 inputs as
the editor and CLI accept individually. A bad entry still fails only that
locale. Existing supported ZIP structure, other formats, exports and
single-file preview behavior are unchanged.

## Designer
The locale-level failure message names the supported encodings for iOS. The
README and OpenAPI now describe the exception to UTF-8. No layout change.

## Security
Fatal decoding rejects malformed input instead of substituting characters.
The change is scoped to iOS string text; it does not modify the archive
parser, data limits, locale grants, writes or branch selection. Invalid text
never calls the locale import function.

## QA/integration
Two new PostgreSQL/HTTP checks failed before the change. Afterward, the
uncached API build, all 576 real format checks, and all five OpenAPI checks
(140 documented and implemented routes) pass. LE and BE entries import to the
correct locales; a malformed UTF-16 entry fails with 400 while a neighboring
UTF-8 entry applies; UTF-16 JSON still fails without writing. Five reviews
complete before commit. No Compose run or coverage promotion.
