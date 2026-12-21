# 1263: Align printf arguments in QA and offline pseudo-localization

- Developer: Share the same printf token pattern, including named and width-qualified positional arguments. Read escaped percent pairs before arguments. QA compares the sorted lists directly and excludes escaped percent pairs, as does the structural score. The scanner module loads in the runtime and the standalone docs check.
- Product: QA catches dropped named placeholders without flagging literal percent text. Offline pseudo-localization preserves the real markers but accents adjacent literal text normally. The score still measures structure, not language quality.
- Designer: The existing QA detail lists these arguments. No layout, receipt or workflow change.
- Security: No network or provider access was added. The scanner works on text only, excludes nested introducers from named keys and never evaluates a format string.
- QA/integration: The previous build failed exactly the new targeted check in each of the QA and MT HTTP suites, and the new focused unit test failed. Uncached API build, 34 offline MT unit checks, 42 QA and 75 MT HTTP/PostgreSQL checks, and five docs checks passed after the fix. No worker or Compose change.
