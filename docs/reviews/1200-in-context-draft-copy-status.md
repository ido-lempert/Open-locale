# 1200: Warn when an in-context recovery copy is out of date

- Developer: Compare the prepared copy's draft identities and exact values with live local drafts. Recheck on existing draft updates. Drop the comparison snapshot when the panel closes or the frame rerenders.
- Product: The prepared text never changes by itself. Advise preparing again when drafts differ; if no drafts remain, keep the older copy available and say what it contains. Reverting to exactly the captured drafts clears the warning.
- Designer: Show the warning above the copy as a status message and include it in the textarea description. Inspected a narrow outdated state and desktop no-drafts state with the snapshot still available.
- Security: Comparison and text stay inside the existing authorized frame. No new endpoint, host message, clipboard access, persistence, or change to recovery eligibility.
- QA/integration: Uncached API build, 156 Chrome/PostgreSQL editor checks, 51 embed boundary checks, and five docs checks passed. Removing the value comparison failed exactly the same-count edit assertion. Restored and reran green. Coverage row 26 remains partial; no Compose or worker change.
