# 1291: Keep trailing percent signs in number comparisons

- Developer: Recognize trailing percent signs after digits and supported horizontal spaces. Normalize Arabic and fullwidth signs, HTML references and a printf escaped percent. Real placeholders, block markup and line breaks remain boundaries.
- Product: Missing a percent sign now creates a number finding, while the same percentage written with Arabic digits and spacing does not. Prefix percentages and other units are outside this change.
- Designer: Inspected the actual QA table. Its single finding clearly compares 24% to 24.
- Security: Change only temporary comparison text. Keep HTML lexical handling and the separate placeholder checks; no interpretation or rewriting of stored translations.
- QA/integration: The targeted unit and real browser checks failed before the fix. Afterward, the uncached Angular/API build, 659 API tests (3 skipped), 34 Chrome checks and five docs checks passed. Unit coverage includes spaces, escaped percent, actual printf arguments and line boundaries.
