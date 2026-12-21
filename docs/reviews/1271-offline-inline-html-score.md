# 1271: Reflect crossed inline tags in offline scores

- Developer: Share the common inline tag balance check between QA and offline scoring. Deduct one 20-point step only when the source is balanced, the result is not, and the raw tag tokens are otherwise the same. Missing or changed tags use the existing token penalty.
- Product: A glossary result no longer earns a perfect structural score by retaining all tags in a broken closing order. Balanced reordering is still allowed. This does not rescore existing entries or validate all HTML.
- Designer: No layout or label change. Existing receipts continue to show the structural score range and average.
- Security: Compare tag tokens as text. Do not render or evaluate markup, introduce new writes, or activate a provider. The configured translation remains unchanged and unverified.
- QA/integration: The previous build failed the new crossed-tag unit and live glossary checks. The uncached API build, 47 QA/MT unit checks, 47 QA and 78 MT HTTP/PostgreSQL checks, and five docs checks passed afterward. The live run preserved the original outputs and awarded 80 for crossed tags and 100 for balanced reordering.
