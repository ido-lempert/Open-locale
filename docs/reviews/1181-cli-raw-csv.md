# 1181: CLI raw CSV downloads for lossless interchange

- Developer: Add `--raw-csv` for single CSV files and all-locale CSV ZIPs. Send `mode=raw` with the captured branch, require the matching response header, and save the original bytes. Default requests are unchanged.
- Product: Let scripts trade spreadsheet-safe quoting for an exact interchange representation. The flag only applies to CSV; it does not change what normal CSV downloads do. Keep prior files when the server cannot confirm the representation.
- Designer: Help, README and file-save receipts warn against opening raw CSV in a spreadsheet. Standard output remains only the file bytes for direct single-locale pipelines. No UI change.
- Security: Only issue the representation receipt after a successful raw CSV operation, never for the default or for another format. Outgoing files stay read-only with respect to project data. The CLI does not print the response body on failure.
- QA/integration: Uncached API build, 61 CLI subprocess checks, 63 local CLI/API checks, 658 format/API checks and five docs checks passed. The CLI preserved a benign leading plus in the opt-in representation and downloaded exact ZIP bytes, while ordinary CSV stayed spreadsheet-safe. Disabling the receipt comparison failed the retained-file test; final contracts passed with it restored. No Compose, worker or coverage change.
