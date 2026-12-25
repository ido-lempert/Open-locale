# 1473 - XLIFF 2.0 downloads from the CLI

`open-locale pull --locale he --format xliff --xliff-version 2.0 -o he.xlf`
selects the confirmed single-locale XLIFF 2.0 export. It works with `--branch`
and `--include-untranslated`. Without the version option, the default remains
1.2, including ZIP exports. No separate CLI release.

## Review passes

- Developer: validate option shape before any request, and compose version
  and handoff flags with the branch. Forward the original file bytes, even a
  BOM, only after HTTP, receipt, MIME and UTF-8 checks. The live download was
  byte-for-byte identical to the API response.
- Product: one explicit option for single-locale XLIFF. Other formats and ZIP
  reject that option. Help and README document the default and handoff flag.
  This does not change the XLIFF format subset or row 17's PARTIAL status.
- Designer: help shows the example, and a file-write receipt names XLIFF 2.0
  (and the handoff when selected). The failure message distinguishes an
  unconfirmed version from an unconfirmed handoff. No web UI change.
- Security: keep the original project/locale/branch and API key scope; use a
  read-only key for the end-to-end test. An older server that ignores the
  option cannot cause stdout output or overwrite an existing file. Existing
  `--no-clobber`, ZIP and non-XLIFF behavior stay the same.
- QA/integration: 71 CLI contract tests and 69 real PostgreSQL/HTTP CLI checks
  passed. API build and docs consistency passed. A negative probe that let a
  missing version receipt through failed exactly the new XLIFF 2.0 CLI test
  (70 others passed). Restored byte-for-byte, md5
  `a76f2d251eb33180d9b01711ceba3c0d`, then reran green.
