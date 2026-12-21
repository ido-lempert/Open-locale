# 1268: Detect reordered unnumbered printf arguments in QA

- Developer: Keep the existing multiset comparison first. When the placeholders match, check the sequence of unnumbered printf arguments separately. Numbered, named and brace placeholders still compare without requiring a fixed order.
- Product: QA now catches a translation that swaps %s and %d even though both are present. Escaped percent text is not an argument. The check cannot infer that two identical unnumbered placeholders were swapped.
- Designer: Inspected the live finding. It names the issue and lists the source argument order to restore, without adding a new issue type.
- Security: Compare token strings only. Never evaluate format strings or introduce a write.
- QA/integration: The previous API failed the new argument order check. The uncached API build, 10 QA unit checks, 47 QA HTTP/PostgreSQL checks, 27 Chrome/API/PostgreSQL checks and five docs checks passed after the fix. No Compose or worker change.
