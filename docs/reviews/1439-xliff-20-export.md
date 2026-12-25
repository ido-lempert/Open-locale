# 1439: Export XLIFF 2.0 on request

- Developer: Add `toXliff20` next to the 1.2 writer and route it from the existing export endpoint when `version=2.0` is passed. The document uses the 2.0 namespace, `srcLang`/`trgLang`, one `file` with an id and one `unit` with exactly one `segment`, so the 2.0 reader accepts it back. Any other `version` value returns 400 instead of silently exporting 1.2. Units without a target keep their source and no target, matching the 1.2 handoff export.
- Product: a translator whose toolchain expects XLIFF 2.0 can now get a 2.0 file from the same export, and the file re-imports with no changed translation. 1.2 stays the default, and the API says so when asked for a version it does not produce. Coverage row 17 stays partial and now reads 1.2 plus a strict 2.0 subset, both directions.
- Designer: no UI change this slice; the export button still produces 1.2 until a version choice is added to the editor, which is the next visible step.
- Security: the version check rejects anything but the exact `2.0` value, the writer emits only element shapes its own reader validates, and inline 1.2 tokens are escaped as text so a 2.0 file can never carry raw markup the reader would refuse. No new dependency.
- QA/integration: the export check failed with the 2.0 branch disabled and passes now. Both uncached production builds, 773 API tests (19 skipped), 850 real formats HTTP/PostgreSQL checks, 168 editor Chrome checks and five docs checks passed. Real HTTP runs confirmed a 2.0 document with the expected namespace, languages and unit ids, a 400 for `version=2.1`, and a re-import of the 2.0 export reporting 0 changed translations out of 69.

Source: [XLIFF 2.0 specification](https://docs.oasis-open.org/xliff/xliff-core/v2.0/os/xliff-core-v2.0-os.html).
