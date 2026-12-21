# 1283: Match equivalent Unicode spellings in loaded QA findings

- Developer: Reuse the canonical search comparison for loaded finding keys, locales and details. Retain query trimming for comparison, literal substring matching, nonstring field checks and exact issue-type intersection.
- Product: A search copied from a finding can match the same Unicode spelling even if its accent is encoded differently. Accent differences still matter. Query text, findings and full-report downloads stay intact.
- Designer: Inspected the real QA findings page. Searching for CAFÉ displays one of two findings and keeps the original placeholder in the detail. Search guidance distinguishes local filtering from running checks.
- Security: Search compares temporary strings. It cannot rerun QA, fetch newer findings, change transport scope or write anything. Display and download continue to use the original loaded findings.
- QA/integration: One new focused unit test and two new browser checks failed on the old view. The uncached Angular/API build, 49 focused unit tests, 21 Chrome/API/PostgreSQL checks and five docs checks passed after the fix. Includes existing type, full-download and malformed-metadata checks.
