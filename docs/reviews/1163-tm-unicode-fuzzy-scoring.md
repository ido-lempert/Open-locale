# 1163: Compare Unicode spellings in translation-memory fuzzy search

- Developer: Normalize to NFC around lowercasing for fuzzy comparison only. Compare bigrams over Unicode scalars rather than UTF-16 code units. Return a full similarity score for equal normalized text, including one-character words, and zero for distinct one-character inputs.
- Product: Canonically equivalent accented text and one-letter case variants can now surface. Exact stored text still wins via indexed lookup, original source and target text are returned unchanged, and compatibility ligatures are not folded.
- Designer: No screen change. The existing editor distinction between Exact source and source similarity still applies when different spellings get a full score.
- Security: The change is confined to scoring the same bounded candidate list. No new reads, writes, migrations, external services or scope changes.
- QA/integration: The canonical-spelling and one-letter regressions failed on the previous API. The uncached API build and 40 PostgreSQL/API checks passed. The suite also verifies distinct compatibility forms and a precise supplementary-character bigram score. No Compose, worker or coverage change.
