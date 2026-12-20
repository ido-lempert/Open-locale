# 1236: Read plain RESX translator comments with CDATA

- Developer: Accept one optional direct `<comment>` on each plain string resource and allow literal CDATA there. The importer validates the comment, then reads only the value into the translation row.
- Product: String resources with CDATA comments can be uploaded without removing translator notes first. Comment text is not stored or re-exported and does not affect translation whitespace or counts.
- Designer: No visual change. The README and OpenAPI document that comments are import metadata. The existing preview reports target changes only.
- Security: The same direct-child validation used for values keeps comments from becoming translation fields. Unknown entities, nested markup, duplicate comments and unsupported comment attributes still reject. A rejected row cannot cause another row in the same upload to be partially applied.
- QA/integration: Uncached API build, 258 translation checks (one optional AAPT2 check skipped), 689 real HTTP/PostgreSQL format checks, and five docs checks passed. Removing comment validation failed only the new malformed-comment regression; the restored code passed. No coverage, worker, or Compose change.

Reference: [.NET RESX writer schema](https://source.dot.net/System.Windows.Forms/System/Resources/ResXResourceWriter.cs.html), optional string comment on a data resource.
