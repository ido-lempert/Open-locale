# 1131: Download all locales as a ZIP through the JavaScript SDK

- Developer: Add typed `io.exportBundle` over the existing bundle GET. Return bytes without decoding or extracting them. Check content type and the single-disk, comment-free ZIP envelope used by the API.
- Product: Scripts can download one file per locale, including the base locale, in a named branch. CSV remains spreadsheet-safe by default; the caller can explicitly opt into raw CSV for interchange.
- Designer: No screen changes. The README describes the binary return, safe CSV default and the archive checks that do not happen here.
- Security: No new endpoint, token scope or writes. Unsuccessful, wrong-type and incomplete downloads fail. ZIP envelope checks do not authenticate the archive or verify individual entries or CRCs.
- QA/integration: Baseline failed the method-existence check. Passed 164 SDK-local checks, 66 SDK error checks, strict TypeScript and package export verification, and 940 real HTTP/PostgreSQL SDK checks. A read-scoped token downloaded the expected locale entries and branch text; a missing branch remained a 404 error. No full Compose runtime, deployment or coverage-count change.
