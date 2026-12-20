# 1232: Download XLIFF translator handoffs with the CLI and SDK

- Developer: Add CLI `--include-untranslated` and SDK `includeUntranslated` for single-locale XLIFF. Both retain the selected branch, validate the confirmed response, and leave ordinary text and ZIP downloads unchanged.
- Product: Handoff files can now be downloaded from automation without making a raw API request. The CLI keeps stdout available for exact file bytes and uses a distinct receipt for named output. The README shows both entry points.
- Designer: No web visual change. Checked CLI help, written-file feedback, and fixed errors for unsupported format, ZIP use, or an older server response.
- Security: Both clients require the mode header and XLIFF media type before returning the response. Invalid UTF-8, an unconfirmed server response, and ZIP requests with this option are rejected. The CLI verifies the result before opening the destination, so a failed response cannot overwrite it.
- QA/integration: 60 CLI contract checks, 63 SDK query checks, TypeScript declaration checks, 64 real CLI and 958 real SDK checks against HTTP/PostgreSQL, and five docs checks passed. Removing either client's confirmation separately failed its new check; both passed after restoration. No Compose, worker, or coverage change.
