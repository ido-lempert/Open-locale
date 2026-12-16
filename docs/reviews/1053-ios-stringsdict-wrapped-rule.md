# Import a single wrapped Apple stringsdict plural rule

## Developer
Consume each dictionary with a cursor and allow at most one nested level for
an entry. A wrapper must contain exactly one localized format placeholder
and its matching named integer (`d`) rule. Legacy flat entries still work,
and export keeps the existing flat representation.

## Product
The importer recognizes the single-variable structure in Apple's
[plural localization example](https://developer.apple.com/library/archive/documentation/MacOSX/Conceptual/BPInternational/LocalizingYourApp/LocalizingYourApp.html)
when the input omits the unsupported DOCTYPE. It refuses surrounding format
text, extra rules and unsupported types rather than dropping information.
No claim of full Apple plist interchange.

## Designer
Document the accepted wrapper and its limits. The existing error now names
unsupported wrappers without saying that all nesting is invalid. No editor
layout change.

## Security
Bound nesting and consume every field; reject duplicate or unknown fields,
unsupported XML types, and existing unsupported declarations. No entity
resolution, external fetches, or permission changes.

## QA/integration
Both wrapper regressions failed on the prior parser. All 36 focused checks,
the uncached API build, and 580 real PostgreSQL/HTTP format checks pass. The
new HTTP cases prove read-only preview and persisted plural forms, and confirm
that a wrapper with surrounding text cannot overwrite them. Five reviews
complete before commit. No Apple toolchain or Compose run and no coverage
promotion.
