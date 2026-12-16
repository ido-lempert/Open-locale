# CLI bundle export envelope

## Developer
Before writing a bundle download, check the expected no-comment, single-disk
ZIP footer, directory boundaries and record signatures. Allow the empty ZIP
form. Pass through the original bytes when accepted. No decompression, entry
reads or checksum claims; import continues to validate entries and CRCs.

## Product
A misrouted HTML response or an obviously incomplete ZIP no longer replaces a
local bundle and reports success. This is a basic format check, not a proof of
archive integrity, source or completeness.

## Designer
A fixed error tells the caller to check the server URL. The README separates
the basic download check from bundle import validation.

## Security
The check reads only bounded header fields, writes nothing before validation,
and does not extract or execute entries. No auth, audience or transport changes.

## QA/integration
The old CLI accepted HTTP 200 HTML and wrote the destination. The new fixture
rejects that response, a truncated footer, an invalid offset and a mismatched
entry count while preserving the local file. Empty ZIP bytes pass unchanged in
loopback. All 38 CLI contracts and 41 real PostgreSQL/API/CLI checks pass,
including real nonempty store-only bundle export and re-import. No coverage
promotion or UI change. Five reviews complete.
