# Preserve intentional spaces through Android resource compilation

## Developer
Use full-value Android quotes on exported plain and plural strings with a
leading, trailing, or repeated ASCII space. Decode a single full-value quote
pair on import after XML entity decoding, respecting escaped literal quotes.
Normal single-space values retain their existing output.

## Product
AAPT2 previously collapsed the saved padding and internal space runs. It now
keeps them. Mixed quoted spans and complete Android escaping semantics remain
outside the subset. Add an opt-in compiler regression so the result can be
verified independently from Open-locale's own importer.

## Designer
Document the literal-space behavior and compiler test command. No interface
changes, and escaped quotes remain literal in the saved translation.

## Security
The compiler test runs only when pointed to an installed AAPT2. It creates
and deletes temporary fixtures, does not download packages and never runs
on user exports. The parser still has no external resource resolution.

## QA/integration
The old code failed the API serializer check and real AAPT2 check. The updated
suite passes 55 checks with Google AAPT2 2.20-16666295 (downloaded from its
[official Maven repository](https://developer.android.com/tools/aapt2), checksum
verified), and the compiled table confirms literal reference markers as well
as exact spaces in a plain string and both plural items. The uncached API
build and 566 HTTP/PostgreSQL format checks passed, including storage and
reimport of quoted spaces. No APK linking, device, or Compose run. Five reviews
complete before commit. Coverage row 17 stays partial.
