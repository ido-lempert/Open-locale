# Accept BOM-marked UTF-16 iOS strings in the web editor

## Developer
Keep raw bytes in the captured format-conflict state. Decode only after the
format is chosen and only the iOS strings format can use a little- or
big-endian UTF-16 BOM. Decode strictly and keep the existing UTF-8 path for
all other formats. Submit through the existing captured-scope import.

## Product
The web editor previews or imports a UTF-16 `.strings` file without forcing
users to convert it to UTF-8 first. It does not guess byte order, switch the
chosen import scope, or introduce support to ZIP uploads or the CLI.

## Designer
A bad iOS file names the encodings users can save in. Inspected the real
Chrome screenshot: iOS format is selected, the preview notice is readable,
and existing values stay visible. The preview receipt and controls are
otherwise unchanged.

## Security
Malformed input sends nothing and does not insert replacement characters.
The selected format still wins; a UTF-16 file cannot silently route through
another format, and stale file reads still hit the scope fence. The API
receives the same text payload shape and enforces its existing permissions.

## QA/integration
Four focused regressions failed on the old code. All 64 focused tests and
the uncached production web build pass. Chrome against the built API and
PostgreSQL passes 24 checks, including a real UTF-16BE preview with no write
and a real UTF-16LE import that stores the intended text with a supplementary
character. No Apple toolchain or Compose run. Five reviews complete before
commit. No coverage promotion.
