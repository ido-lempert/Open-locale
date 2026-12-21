# 1248: Check the declared charset on gettext imports

- Developer: Read the charset from the gettext metadata header. Accept UTF-8, valid ASCII declarations on ASCII-only input, and the gettext template placeholder. Reject malformed or conflicting declarations before writing.
- Product: PO/POT files declaring another encoding no longer appear to import correctly after being read as UTF-8. Users get a direct way to correct the file and preview again.
- Designer: No visual layout change. README and the API error specify saving as UTF-8 and updating the header.
- Security: The header cannot choose a transcoder or load anything. The error does not quote uploaded data, and rejection leaves saved translations and import history unchanged.
- QA/integration: Uncached API build, 280 translation tests including AAPT2, 712 HTTP/PostgreSQL format checks, and five docs checks passed. Omitting charset validation failed only the new parser regression. No coverage, worker, or Compose change.
