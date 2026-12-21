# 1244: Reject duplicate live message IDs in gettext imports

- Developer: Compare decoded live IDs across singular and plural records and the metadata header. Obsolete entries are ignored. Reject before mapping records to stored translations.
- Product: A PO or POT file with duplicate live IDs is rejected rather than silently applying one of the competing values. Users can correct the file and preview again.
- Designer: No layout change. The API error names duplicate message IDs and explains how to correct them.
- Security: The response does not echo message IDs or uploaded text. Rejecting duplicates does not write a translation or create an import record.
- QA/integration: The uncached API build, 276 translation checks including AAPT2, 704 real HTTP/PostgreSQL format checks, and five docs checks passed. Removing the duplicate guard failed the new parser regression before restoration. Coverage, Compose, and worker state are unchanged.

Reference: [GNU gettext msguniq](https://www.gnu.org/software/gettext/manual/html_node/msguniq-Invocation.html).
