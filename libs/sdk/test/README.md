# SDK tests

Self-contained contracts for the SDK transport guarantees. No database, no
external network: `query-test.mjs` and `ota-test.mjs` use a fake `fetchImpl`,
`redirect-test.mjs` uses loopback HTTP servers only.

- `query-test.mjs` - query-parameter contract: exact parameter order,
  encoding round trips, `dryRun` sent only as the string `true`, empty
  publication pins sent while null/undefined are skipped, etag as a header.
- `redirect-test.mjs` - every entry point passes `redirect: 'error'`; a 3xx
  redirect rejects and the target never receives the token or body, same
  origin or cross origin; a 304 is revalidation, not a redirect.
- `ota-test.mjs` - OTA integrity and revalidation: digest verified over the
  exact received bytes, tampered or unsigned bundles never resolve as data,
  304 returns the selected ETag plus the digest header with no bundle, scope
  (branch/locale/version) mismatches reject.
- `ota-cached-test.mjs` - managed in-memory latest pulls: scoped conditional
  requests, verified 304 reuse, one retry for mismatched validators, no
  stale fallback on errors, copy isolation and bounded retention.
- `render-test.mjs` - local message rendering: ICU/simple `{name}` and printf
  `%s`/`%d`/`%i`/`%f` interpolation resolve only explicit same-typed values;
  missing, extra or mistyped parameters reject and full ICU select/plural
  syntax rejects rather than evaluating. Synthetic maps only, no network.
- `types-test.mts` - compile-only type contract (OTA result narrowing, query
  option shapes, request surface, message-formatter signatures).

Run from the package directory:

    npm test            # runtime contracts
    npm run test:types  # type contract, needs a TypeScript compiler
