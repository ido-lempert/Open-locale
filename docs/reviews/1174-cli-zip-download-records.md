# 1174: Validate store-only ZIP records before CLI download writes

- Developer: Walk the EOCD, directory and local records in the order the server writes them. Check bounds, count and size, and require local and central metadata and names to match. Leave accepted bytes untouched.
- Product: A response with a plausible ZIP footer but broken entry records no longer replaces the previous archive. Keep ordinary multi-entry downloads and round-trip imports working. This only checks structure; import still checks computed CRCs and translation contents.
- Designer: Failed downloads use an actionable ZIP diagnostic without showing raw archive names or data. README describes the validation boundary. CLI only, no screenshot.
- Security: Bound each read before interpreting a header. Reject non-store methods, unsupported flags, duplicate or non-flat filenames, and gaps or overlaps. There is no extraction or decompression in the CLI download path.
- QA/integration: 58 CLI contract and 59 local PostgreSQL/API CLI checks passed. The new contract failed with the old check, and disabling central-signature validation made it fail again. The real multi-entry bytes matched the API response exactly. No Compose, worker or coverage change.
