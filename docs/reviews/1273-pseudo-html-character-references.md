# 1273: Preserve HTML character references in offline pseudo-localization

- Developer: Recognize semicolon-terminated named, decimal and hexadecimal references as opaque spans in the pseudo transform. Keep the existing structural score unchanged.
- Product: A pseudo translation can accent surrounding text without changing the spelling of references such as a nonbreaking space, ampersand or emoji. Ordinary prose with an ampersand remains eligible for accenting.
- Designer: Document the distinction. No editor layout or receipt change.
- Security: Preserve the original written token without decoding it, resolving named references, or rendering HTML. No real provider activation, network call or new write path.
- QA/integration: The old build failed the new unit and live pre-translate checks. The uncached API build, 51 QA/MT unit checks, 47 QA and 80 MT HTTP/PostgreSQL checks, and five docs checks passed. No Compose or worker change.

Reference: [HTML character references, MDN](https://developer.mozilla.org/en-US/docs/Glossary/Character_reference).
