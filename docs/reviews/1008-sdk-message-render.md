# SDK local message rendering

## Developer
`libs/sdk/src/render.mjs` adds a deliberate local renderer for flat key->string
message maps, exported from the SDK root as `createMessageFormatter` and
`formatMessage`. It resolves ICU/simple `{name}` placeholders and the same
printf family the QA service recognizes (`%s`, `%d`, `%i`, `%f`, with optional
positional `%1$s`). Full ICU select/plural syntax is rejected, never evaluated.
Every parameter must be supplied explicitly; unknown keys, missing, unused or
mistyped values reject with `OpenLocaleError`. No dependency, network, storage,
or server change.

## Product
A consuming application can now render a downloaded flat translation map
without implementing interpolation itself. The contract is deliberately
narrow: it is not ICU MessageFormat and does not claim plural/select
evaluation; messages using that syntax fail loudly instead of guessing.

## Designer
No UI or screenshot change.

## Security
Local string formatting only; no token, redirect, provider, worker or data
exposure change. The renderer never evaluates message text as code and never
reads outside the supplied map. Test values are synthetic.

## QA/integration
Contract coverage: `libs/sdk/test/render-test.mjs` (18 checks) with synthetic
maps, plus native-Chrome coverage in `scripts/sdk-browser-test.mjs` (29 checks;
the fixture serves a bundled copy because the single-file fixture cannot
resolve the SDK's new relative import). Type contract extended in
`libs/sdk/test/types-test.mts` and verified by `test:sdk-types` and
`test:sdk-package-types`. Negative probes verified: mutating the bound
formatter result in the browser fixture fails exactly the new ICU/simple
check; mutating the render module's own-presence check fails the new
omitted-params contract check. Existing contracts remain green: SDK query 26,
redirect 63, OTA 20, real integration 910, browser 29, package types 2,
docs-consistency 139/139. Five perspectives complete before commit.
