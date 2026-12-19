# 1175: Verify ZIP entry checksums before replacing a download

- Developer: After validating the complete directory and entry layout, compute the standard ZIP CRC-32 for each stored data range. Use a Node 20-compatible table implementation without new dependencies or extracting entries.
- Product: A damaged payload with intact, matching headers now fails before replacing an existing download. Good ZIP bytes remain unchanged. This is a corruption check, not proof of authenticity or validation of translation text.
- Designer: Keep a separate checksum error with retry guidance. Do not print archive contents or file names from the archive. README explains what the check does. No visual UI change.
- Security: Only scan the checked, bounded non-overlapping ranges. There is no expansion or decompression. No data is written until all entry checks pass.
- QA/integration: A one-byte change with both headers unchanged reproduced the bug. Disabling only the checksum comparison reproduced it again. After restoring the guard, 58 subprocess and 59 local PostgreSQL/API CLI checks passed, including exact real multi-entry archive bytes. No Compose, worker or coverage change.
