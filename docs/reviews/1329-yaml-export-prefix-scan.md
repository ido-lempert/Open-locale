# 1329: Avoid pairwise comparisons on YAML export

- Developer: Sort key names after appending a dot, then compare neighbors. This makes a parent contiguous with its dotted descendants even if a nearby name contains punctuation. Equal names still do not count as a parent-child collision.
- Product: Large YAML catalogs no longer compare every key against every other key before export. The complete flat fallback still preserves both the parent value and its child values. No change to accepted YAML syntax or file layout.
- Designer: The exported YAML is unchanged, including the fallback reason, file layout and value order. No new visual surface was introduced.
- Security: The check only reads stored names. It does not relax parsing, interpret key text as syntax or add network access.
- QA/integration: The operation-count test failed before the change: 1,438,800 comparisons for 1,200 ordinary keys, versus at most 1,200 afterward. Differential validation compared 8,192 fixture catalogs byte for byte. The uncached API build, 669 API tests (three pre-existing skips), 753 built API/PostgreSQL format checks and five docs checks passed. The real YAML export and reimport preserved every punctuation-neighbor key unchanged.
