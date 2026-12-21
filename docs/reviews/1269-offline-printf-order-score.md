# 1269: Reflect unnumbered printf argument order in offline scores

- Developer: Share QA's unnumbered argument classifier with the offline scorer. Deduct one 20-point step if the same unnumbered arguments are present in a different order. Missing or replaced tokens retain the existing penalty without a second order penalty.
- Product: A glossary match that swaps %s and %d no longer earns a perfect structural score. Numbered and named arguments may still reorder. This affects new scores, not earlier rows or linguistic quality.
- Designer: The existing score receipt still shows the average, minimum and maximum. No new layout or labels.
- Security: Compare tokens as text, never evaluate them. No network, provider activation or new write path. Configured wording remains unchanged and unverified.
- QA/integration: The previous build failed the new unit and live glossary tests. An uncached API build, 45 QA/MT unit checks, 47 QA and 76 MT HTTP/PostgreSQL checks, and five docs checks passed afterward. The live run saved scores 80 and 100, average 90, with exact original glossary outputs.
