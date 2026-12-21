# 1249: Consume one leading UTF-8 BOM in Java properties imports

- Developer: Strip one initial file marker before comment detection and key parsing. Preserve literal U+FEFF in values and decoded key text.
- Product: A UTF-8 `.properties` file with a BOM no longer gets an invisible prefix on the first key or turns a comment into a translation. Preview, direct import and ZIP import use the same parser.
- Designer: No layout change. README explains the marker and the escape spelling for literal text.
- Security: The change only handles the initial text marker. It does not choose an encoding or change authorization, archive checks, or write scope.
- QA/integration: The previous parser failed only the new marker test. The uncached API build, 281 translation checks including AAPT2, 714 HTTP/PostgreSQL format checks, and five docs checks passed. No coverage, worker, or Compose change.
