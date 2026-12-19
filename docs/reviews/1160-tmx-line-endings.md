# 1160: Preserve saved line endings in TMX segment exports

- Developer: Reuse the common XML text and attribute escapers in TMX, so a carriage return in a source or target segment becomes a numeric reference. Keep plain LF, the TMX 1.4 format and the same translation-memory query.
- Product: A standard XML reader no longer normalizes away saved carriage returns or changes a mixed CRLF/CR/LF sequence when opening a TMX export. Literal text that looks like a character reference also stays literal.
- Designer: No screen change. The export-only behavior is unchanged, and the README now documents TMX line-ending preservation alongside the other formats.
- Security: Keep XML metacharacters escaped without interpreting saved text as structure. No added import, remote resolution, authorization change or writes.
- QA/integration: The live stored-pair check failed on the previous build. Passed the uncached API build, 63 targeted parser/serializer tests and 35 real PostgreSQL/API translation-memory checks. The exported source and target each preserved their distinct line endings, and the saved memory strings remained unchanged. No Compose, worker or coverage change.
