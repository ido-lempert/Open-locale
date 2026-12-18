# 1143: Match canonical Unicode spellings in the offline glossary

- Developer: Normalize source keys to NFC before and after lowercasing, on both lookup and conflict detection. Do not normalize the configured target or use compatibility folding.
- Product: A configured word matches whether an accent was typed as part of one character or as a separate combining mark. Contradictory targets for equivalent source keys fail rather than picking one. Existing translations are not rewritten.
- Designer: No screen changes. The API error now names Unicode alongside case and whitespace so the administrator knows why two spellings conflict.
- Security: Offline lookup only. No provider, credentials, outgoing traffic or scope changes. Conflicting saved settings continue to block affected runs before writing.
- QA/integration: Previous API failed the canonical-spelling lookup check. Passed the uncached API build, 32 provider tests and 68 live PostgreSQL/API MT checks. The tests preserve configured output, distinguish a compatibility ligature, and reject a conflicting Unicode-equivalent update without changing the saved settings. Full Compose runtime, deployment and coverage unchanged.
