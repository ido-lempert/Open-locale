# Publish plural forms in opt-in OTA bundle responses

## Developer
Snapshot plural forms in a nullable JSON column alongside the existing flat
bundle. Use the same locked publish transaction. Default reads do not load
the new column or change the response shape. Opt-in reads use a distinct
validator and hash the exact response body.

## Product
Use `includePluralForms=true` on either authenticated pull endpoint to get
stored forms for the requested locale, including explicit blanks. Older
releases report `null` because no forms were captured. New ones with no
forms report an empty object. Local changes do not rewrite published forms.

## Designer
Document the option and explain null versus an empty map in OpenAPI and the
README. Existing client responses and screen layout are unchanged.

## Security
The optional data stays behind the existing project and token read checks.
Reject repeated or malformed option values before selecting a bundle.
Flat validators do not revalidate opt-in representations. Bound JSON
parameters use the same publication write and rollback path.

## QA/integration
The opt-in fixture failed with the old API. Final verification: Prisma
client generation, uncached API build, 180 real HTTP/PostgreSQL OTA checks,
and OpenAPI route consistency. The suite applied the migrations and tested
locale isolation, separate validators, exact digest, and old-version forms.
A simulated pre-capture row confirmed null without changing the legacy flat
response. No Compose run, native SDK change, or coverage promotion.
