# Properties comment-marker key escaping

## Developer
Extend existing one-pass key escape character class with hash/exclamation.
Unescape already preserves these escaped characters. Value handling unchanged.
Escaping internal occurrences is harmless and keeps the implementation simple.

## Product
Names beginning with comment markers survive export/reimport instead of silently
vanishing as comment lines. Ordinary properties comments remain ignored.

## Designer
API-only export representation fix; no UI/visual/screenshot acceptance claim.

## Security
Only literal key serialization changes, no evaluation. No account, worker,
license, permission, spend or credential-scope change.

## QA/integration
Baseline fails exactly comment-marker roundtrip assertion. Green exact3-key map,
all3 unchanged and zero upserts, including internal-marker positive control.
Fresh uncached build/API37 suites356 tests, formats506, SDK885, permissions50,
tokens48,138-route docs/security consistency and diff checks pass. No whole UI/
browser/Docker claim; coverage22FULL/7PARTIAL/1MISSING unchanged. Five review passes
complete before commit, no scoped finding left open.
