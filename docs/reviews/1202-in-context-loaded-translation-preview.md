# 1202: Compare an in-context draft with its loaded translation

- Developer: Show the existing save baseline in a native details block. Distinguish a missing translation from a saved empty value. Close the disclosure and clear its text when the draft is gone.
- Product: See what the draft would replace without discarding it, saving it, or asking for another server read. The label says loaded because the live server can change independently.
- Designer: Keep the optional comparison adjacent to the draft and preserve multiline literal text. Inspected both desktop and narrow frames with the draft and comparison visible.
- Security: Create the preview only in the unlocked editor. Render literal text, never markup. It does not change API, host messages, trust, permissions or save baselines.
- QA/integration: Uncached API build, 164 Chrome/PostgreSQL editor checks, 51 embed boundary checks and five docs checks passed. Treating an absent translation as saved empty failed only the distinction check; restored and reran green. Coverage row 26 remains partial; no Compose or worker change.
