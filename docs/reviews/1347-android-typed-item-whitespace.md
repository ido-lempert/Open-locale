# 1347: Read padded Android item types like AAPT2

- Developer: Apply the existing Android token normalization to direct item types as well as plural quantities. The CDATA preprocessor and resource parser now classify an item's type in the same way.
- Product: Preview and import valid typed strings with whitespace around the type, instead of dropping them or rejecting their CDATA. Empty and protected items retain their existing meanings. Unsupported typed plurals still reject the file.
- Designer: Inspected a distinct desktop and 390-pixel mobile preview: three new keys, three translation updates, zero unchanged, one protected skip and nothing imported. The preview is readable on both screens; the editor layout is unchanged.
- Security: Decode once and trim only XML whitespace. Padded typed plurals cannot be silently skipped to admit sibling writes. Direct placement, duplicate, attribute and content restrictions still apply. API checks confirm no keys, runs or snapshots are changed on rejection.
- QA/integration: Four focused parser and AAPT2 tests went from red to green. Uncached API build, 702 API tests (12 actual AAPT2 tests), 779 format checks, 142 real Chrome import-scope checks and five docs checks passed.
