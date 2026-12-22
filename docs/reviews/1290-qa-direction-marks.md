# 1290: Keep numeric signs next to direction marks in QA

- Developer: Ignore left-to-right, right-to-left and Arabic letter marks immediately around a sign attached to digits. Keep ordinary spacing, other boundaries and the existing hyphen rule. Decode the matching named HTML references first.
- Product: A translation can position a minus sign correctly in right-to-left text without changing what QA thinks the number means. Differences in amounts are still reported.
- Designer: Inspected the real QA table. It shows only the actual change from -3 to -2, with the minus sign on both values.
- Security: Comparison removes only the specified direction marks next to signs, never arbitrary invisible characters or marks between numbers. Source, target and persistence behavior remain unchanged.
- QA/integration: One targeted unit and one real QA browser check failed before the fix. The uncached Angular/API build, 658 API tests (3 skipped), 33 Chrome/API/PostgreSQL checks and five docs checks passed.
