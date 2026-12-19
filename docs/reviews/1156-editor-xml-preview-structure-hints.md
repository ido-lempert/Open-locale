# 1156: Explain XML structure after a failed import preview

- Developer: Keep the existing preview and actual-import error paths separate. Add fixed, format-specific structure hints for Android and RESX and extend the XLIFF hint. The message still follows the captured format and does not imply the exact cause of a failed request.
- Product: An editor can see which XML elements belong together before correcting and retrying a preview. No change to accepted files, saved keys, actual import outcomes or retry behavior.
- Designer: Inspected real desktop and 390 px mobile captures of all three formats. The message wraps in the existing error area above the key list; tags remain readable and saved values are still visible.
- Security: No server-provided string, private file content or HTML is rendered in this hint. Preview neither retries automatically nor writes, and an unconfirmed actual import still tells the user to inspect saved values.
- QA/integration: The three new component checks failed on the previous build. After the fix, 32 component tests and 32 real Chrome/PostgreSQL checks passed. The uncached Angular production build passed with its existing initial-bundle budget warning. Real rejected previews preserved keys and import runs; a corrected XLIFF file still showed its proposed change. No coverage, Compose or worker change.
