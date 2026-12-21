# 1245: Preserve valid gettext string fragments and reject unterminated quotes

- Developer: Scan each quoted fragment in order. Close it only on an unescaped quote, and concatenate adjacent or continued fragments without adding delimiter characters. Preserve the existing escape behavior.
- Product: Compact PO/POT strings import as intended. An unterminated string rejects the file rather than being accepted as different translation text.
- Designer: No visual change; the README explains how fragments are read.
- Security: Parsing remains plain text only. The API test verifies a malformed quote does not allow other changes from the same upload.
- QA/integration: Uncached API build, 277 translation tests including AAPT2, 706 HTTP/PostgreSQL format checks, and five docs checks. Removing the closing guard failed the two intended malformed-string tests; restoration passed. Coverage, worker, and Compose state are unchanged.
