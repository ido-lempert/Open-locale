# 1274: Compare numbers written as HTML references

- Developer: Normalize decimal and hexadecimal character references, plus named sign and decimal marks, after masking markup and placeholders. Decode only once for the number comparison. Invalid scalars and other named references act as separators.
- Product: A value like 12.5 no longer mismatches solely because some characters were written as references. A changed encoded value still raises a finding. The original catalog text is untouched.
- Designer: Inspected the single reported change from -4 to -5 in the existing QA table. The equivalent value does not create a second finding.
- Security: The decoded text is never parsed as HTML, evaluated, or persisted. Number details contain comparison tokens only; no permissions or writes changed.
- QA/integration: The previous API failed both the targeted unit and HTTP checks. The uncached API build, 11 QA unit checks, 48 HTTP/PostgreSQL QA checks, 28 Chrome/API/PostgreSQL checks and five docs checks passed after the fix. No Compose or worker change.
