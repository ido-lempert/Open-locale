# 1195: Prepare a local copy of in-context drafts

- Developer: Build a versioned snapshot from tracked draft text across the loaded branch and edit locale. Include rows hidden by a filter and deliberate empty drafts. Use a read-only textarea and manual copy; no clipboard API, storage, or server request.
- Product: Give editors one way to copy their work before reload, including while a removed locale pauses editing. A prepared copy is a snapshot, not an import file, a save, or a guarantee about a save already in progress. Preparing again takes a fresh snapshot.
- Designer: Select the recovery text on opening, label the draft count and the need to copy, and return focus when the panel closes. Inspected the 560px and 360px embedded-frame captures with two drafts and only one visible search result.
- Security: Do not include saved text baselines or send content to the host. Use literal textarea values and remove the copy UI when access or host authorization is known to be withdrawn. Do not add any cross-origin message or save action.
- QA/integration: Uncached API build, 136 Chrome/PostgreSQL editor checks, 51 Chrome/PostgreSQL embed boundary checks and five docs checks passed. The visible-only mutation failed exactly the hidden-draft recovery test; restored and reran the editor suite. Coverage row 26 remains partial. No worker or Compose change.
