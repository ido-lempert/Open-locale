# 1428: Explain how to correct an XLIFF target equivalence setting

- Developer: Invalid target equiv-trans now has a distinct pre-write rejection and returns no parsed rows. The client maps it only for the exact HTTP status, code and XLIFF request. Preview and import share the handler; ZIP keeps a locale-level result.
- Product: Tell the user to use yes or no or remove the annotation, then preview the corrected file. No change to accepted syntax, stored translations or workflow behavior. Row 17 remains partial.
- Designer: Inspected the same fixed instructions for desktop preview refusal and 390 px mobile import refusal. The corrected mobile run returned 1 proposed key, 1 proposed translation write, 0 unchanged, nothing imported. All notices fit without a horizontal scroll.
- Security: Fixed text does not echo the invalid value or catalog contents. Matching 400 and submitted XLIFF are required for the no-write message. Real checks prove no writes on rejected preview or import and failed-locale data is untouched in ZIP.
- QA/integration: The previous API failed the exact fixed-message and code check. Both uncached production builds, 69 focused parser tests, 190 scoped web tests, 822 real formats HTTP/PostgreSQL checks, 155 editor Chrome checks and five docs checks passed. ZIP applied the valid neighbor and provided correction advice for the rejected locale.

Source: [OASIS XLIFF 1.2 equiv-trans](https://docs.oasis-open.org/xliff/v1.2/os/xliff-core.html#equiv-trans).
