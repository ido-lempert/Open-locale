# 1204: Keep the newer in-context highlight when selections finish out of order

- Developer: Sequence highlight requests before their existing async check. Only a result newer than the displayed selection may replace it; keep matching replies independent of rendering.
- Product: A slow earlier click cannot replace a newer highlight or clear the filter after the newer key is visible. Acknowledgements still report whether their keys exist.
- Designer: Verified that the newer row stays highlighted, the search text remains, and keyboard focus stays on the host button.
- Security: The change orders only visual updates. It leaves message validation, live access checks, and replies unchanged and does not introduce any write path.
- QA/integration: Uncached API build, 57 Chrome/PostgreSQL embed checks, 164 editor checks, and five docs checks passed. The reproduced late response altered the UI on the old build. Removing the ordering check failed only that regression; restored and reran green. Coverage row 26 remains partial. No Compose or worker change.
