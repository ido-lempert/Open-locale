# 1241: Reject self-closing unsupported RESX sections

- Developer: Match the full XML tag-name boundary for unsupported metadata and assembly sections, including a slash in an empty tag. Escaped literal text still reads as a string.
- Product: Preview and import now agree that these sections are outside the supported subset, whether empty or populated. A rejected file leaves saved values and import history untouched.
- Designer: No layout change. The import error and README state that empty sections are unsupported and distinguish accepted plain strings from non-string types.
- Security: No resolution of assemblies or processing of metadata is added. The check remains on lexical XML markup, not on decoded resource text.
- QA/integration: The previous boundary failed exactly the new parser regression. The fixed API built without cache and passed 270 translation tests including AAPT2, 697 HTTP/PostgreSQL format checks, and five docs checks. Coverage, Compose, and worker state are unchanged.
