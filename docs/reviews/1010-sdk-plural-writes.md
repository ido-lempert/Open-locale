# SDK plural writes

## Developer
Add typed `isPlural` to `keys.create` and `pluralForms` to `translations.put`,
mapped to the existing REST bodies. Key creation now puts the selected branch
in its body, where the controller reads it, while retaining the prior query.
Translation saves identify their branch by key ID. No API or storage changes.

## Product
SDK clients can create a plural key on the intended branch and save separate
locale forms. An absent branch errors instead of silently creating on main.
Omitting forms still preserves them. Flat reads and OTA are base-value only;
no coverage row changes.

## Designer
No interface changes. The README example uses the returned key ID for the save
and explains what `other` and omission mean.

## Security
The server retains all membership, locale and category validation. Named calls
build explicit body fields and keep the existing redirect setting. No token,
provider, worker, license or dependency changes.

## QA/integration
Before the change, the new request contract failed because both `isPlural`
and body `branch` were missing. With the change: 30 request, 81 path, 63
redirect, 20 OTA and 22 formatter checks pass. Strict SDK and package type
checks pass. Real PostgreSQL/HTTP suite: 915 checks, including branch isolation,
missing-branch refusal, saved forms, failed validation and omission preservation.
Existing Chrome SDK contract (30) and REST docs consistency (139 routes) pass.
