# Accept BOM-marked UTF-16 iOS strings in the CLI

## Developer
Determine the single-file format from its extension before decoding. Only
`.strings` uses a recognized UTF-16 BOM to select byte order. Strict decoding
still rejects invalid input; existing UTF-8 BOM policy is preserved. Use the
same API payload and receipt checks after successful decoding.

## Product
CLI users can preview and push iOS strings without converting a BOM-marked
UTF-16 file to UTF-8. No change to other formats, bundle uploads, exports,
locale selection, or confirmation behavior.

## Designer
The CLI error for malformed iOS text names the accepted encodings and sends
nothing. Other formats retain their existing UTF-8 guidance.

## Security
Local decoding must succeed before any request. Never infer byte order from
text, silently replace malformed characters, or print file contents. Keep
existing auth, request and response handling unchanged.

## QA/integration
Two new contract cases failed on the prior CLI. All 35 contract checks and 42
CLI/API/PostgreSQL checks passed after the fix. A real UTF-16BE dry run made
no write, then a UTF-16LE push preserved Hebrew and supplementary Unicode.
Malformed, BOM-less, and non-iOS UTF-16 fixtures caused no HTTP request in
the contract tests. Five reviews complete, no coverage promotion or Compose
run.
