# Keep XLIFF import to one file section

## Developer
Check the number of active file sections after excluding XML comments and
before parsing units. Preserve the supported single-file path and legacy flat
inputs with no wrapper. No new XML parser or locale-selection behavior.

## Product
Multi-file documents are refused rather than merging separate file scopes
into the locale selected for the upload. Users can split the file and choose
a locale for each import. The importer still does not interpret or validate
all language metadata. Coverage row 17 stays partial.

## Designer
The API error names the one-file limit, and the README says how to prepare a
multi-file input. No visual interface change.

## Security
Reject before any write. XML comments remain ignored, and no file metadata
changes project routing, permissions, resource resolution or worker behavior.

## QA/integration
The new unit check failed on the old parser, which returned entries from both
file sections. After the fix, all 41 RESX/XLIFF unit checks and 553 real
PostgreSQL/HTTP formats checks pass. Real API preview and import both reject
multi-file input and the saved key remains unchanged. The production API build
and OpenAPI consistency (140 routes) pass. Five reviews complete before commit.
