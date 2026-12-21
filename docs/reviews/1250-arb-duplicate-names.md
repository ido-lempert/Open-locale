# 1250: Reject duplicate top-level ARB names

- Developer: Validate JSON normally, then compare decoded top-level names in the original text before importing parsed fields. Nested description or example data is still annotation metadata.
- Product: A file with two entries for the same key is rejected rather than silently choosing one. Preview and import give the same result.
- Designer: No layout change. The import error tells users to keep one field per name; the README explains escaped names are compared after decoding.
- Security: No new trust or write path. Detection does not echo uploaded keys. HTTP checks verify rejected input leaves saved values and import history unchanged.
- QA/integration: Uncached API build, 282 translation tests including AAPT2, 715 HTTP/PostgreSQL format checks, and five docs checks passed. Removing duplicate detection failed only the new parser regression. Coverage, worker, and Compose state are unchanged.
