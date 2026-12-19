# 1166: Export translation memory from the CLI

- Developer: Add `tmx --locale` as a separate command because memory is project-wide, not branch-scoped translation files. Check the TMX media type, UTF-8 and document envelope before writing the original bytes. Reuse the CLI exporter and its no-clobber file behavior.
- Product: A read-scoped token can export a target locale's TMX to stdout or a named file. The command never imports or publishes data. A blocked or invalid download leaves the existing destination untouched.
- Designer: Command help includes the locale and file options; the README explains project scope and stdout. A 422 gets a direct explanation of the XML character limitation. No visual UI changes.
- Security: The same authenticated CLI GET path rejects redirects and redacts configured credentials. No arbitrary response text is shown in the failure. Unsupported branch or bundle options fail without making a request.
- QA/integration: Both new subprocess tests failed on the previous CLI. All 45 subprocess tests and 47 real PostgreSQL/API CLI checks passed. With a read-only token, a local file matched actual TMX response bytes including escaped carriage returns; using the base locale creates no file. No coverage, Compose or worker change.
