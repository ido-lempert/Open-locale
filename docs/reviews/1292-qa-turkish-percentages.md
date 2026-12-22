# 1292: Compare Turkish percentages with the sign before the number

- Developer: Use the source and target locale independently. For Turkish, compare prefix percentages including an optional minus and decimal comma. Leave ordinary commas and non-Turkish prefix text alone. Verified the sign order against Intl.NumberFormat for tr and tr-TR.
- Product: The same percentage no longer creates a mismatch when Turkish moves the percent sign. The check still reports an actual changed value.
- Designer: Inspected the actual QA table. One row compares 24% to 25%; the equivalent negative percentage does not appear.
- Security: Read-only comparison on saved strings. Does not alter the texts, parse unrelated locale formats or interpret printf arguments as numbers.
- QA/integration: The prior behavior failed the focused unit and Chrome checks. The final uncached Angular/API build, 660 API tests (3 skipped), 35 Chrome/API/PostgreSQL checks and five docs checks passed.
