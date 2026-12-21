# 1270: Preserve complete quoted markup attributes in pseudo-localization

- Developer: Share quote-aware tag boundary and comment patterns with QA. Preserve the entirety of matched tags and comments during accenting. Structural scoring compares complete tags and skips comment text.
- Product: Test translations no longer accent the remainder of a tag attribute after a quoted greater-than sign. Visible text still receives accents and wrapping. An actual attribute change is reflected in structural scoring.
- Designer: No UI layout or copy change. The pseudo-localization description explains the preserved markup boundary.
- Security: Treat markup as text without rendering or evaluating it. No provider activation or external calls. These patterns are not a general HTML validator.
- QA/integration: The earlier build failed the targeted unit and live pre-translate checks. The uncached API build, 46 QA/MT unit checks, 47 QA and 77 MT HTTP/PostgreSQL checks, and five docs checks passed after the fix. No Compose or worker change.
