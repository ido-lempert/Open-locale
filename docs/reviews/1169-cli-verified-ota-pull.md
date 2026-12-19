# 1169: Pull and verify OTA bundles from the CLI

- Developer: Add `ota-pull` for latest or numbered pulls, with optional branch and publication pin. Confirm status, media type, scope, translation shape and SHA-256 before writing the original JSON bytes. Reuse no-clobber and stdout behavior.
- Product: A read-only client can now use release IDs from `ota-list` to retrieve an exact bundle, including when different branches share a version number. Missing or invalid responses leave the destination untouched. No remote write or publishing.
- Designer: No visual UI change. Help and README describe default latest behavior, pinning, file output and the distinction between hash integrity and a signature. Errors indicate what failed without dumping the body.
- Security: Preserve the CLI's credential and redirect safeguards. Validate the path version before requesting and the pin before accepting the body. No content is emitted until digest and scope checks pass. This is not a claim of signature verification or a CDN.
- QA/integration: Both new subprocess tests failed on the previous CLI. All 51 subprocess and 51 live PostgreSQL/API CLI checks passed. A read-only token saved exact bytes for the pinned branch, and a same-numbered release ID from another branch returned 404 without replacing the existing valid file. No Compose, worker or coverage change.
  Temporarily removing the digest comparison made the invalid-receipt test fail because it accepted the bad hash. The guard was restored before the final runs.
