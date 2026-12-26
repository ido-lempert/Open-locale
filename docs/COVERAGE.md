# Coverage ledger

One row per capability promised in [PLAN.md](PLAN.md) (Phases 0-3, 30 rows).
Counted conservatively. FULL means the capability works end to end as the plan
words it and has automated tests. PARTIAL means a real slice works but the plan
wording is not met. MISSING means the capability is not delivered. This is a
self-assessment from this repository, not a comparison against a paid Lokalise
account; the plan's own coverage-gap note still applies.

Totals: **22 FULL / 7 PARTIAL / 1 MISSING**.

| # | Phase | Capability | Status | What is missing for FULL |
| --- | --- | --- | --- | --- |
| 1 | 0 | Repo scaffold (Nx, Angular, NestJS, shared types) | FULL | |
| 2 | 0 | Database schema and Prisma migrations | FULL | |
| 3 | 0 | Auth: email/password JWT and personal API tokens | FULL | |
| 4 | 0 | Projects, languages, keys, plural-aware metadata | FULL | |
| 5 | 0 | Translation editor v1 | FULL | |
| 6 | 0 | JSON import/export (nested and flat) | FULL | |
| 7 | 0 | docker-compose: db, api, web | PARTIAL | Static checks and a local nginx/API/PostgreSQL/Chrome run pass. The Docker images and full `docker compose up` stack are not verified. |
| 8 | 1 | Statuses and version history | FULL | |
| 9 | 1 | Tags, search, filters | FULL | |
| 10 | 1 | Comments with mentions | FULL | |
| 11 | 1 | Screenshots linked to keys | FULL | |
| 12 | 1 | Tasks | FULL | |
| 13 | 1 | Translation memory (exact and fuzzy, TMX) | FULL | |
| 14 | 1 | Glossary with forbidden variants | FULL | |
| 15 | 1 | QA checks | FULL | |
| 16 | 1 | Activity log | FULL | |
| 17 | 1 | More formats: PO, XLIFF, Android, iOS, stringsdict, CSV, ARB, RESX | PARTIAL | All listed formats import and export, but XLIFF (1.2 and a strict 2.0 subset, both with inline codes: 1.2 keeps `<x/>`/`<ph/>`/`<it/>`, `<g>` and `<mrk mtype>` wrappers and `<bpt>`/`<ept>`/`<ph>` code elements as an `equiv` attribute; 2.0 keeps `<pc>`, `<sc>`/`<ec>` and `<ph>`, with nested or overlapping split-code pairs checked by reference and order and unique inline IDs within each source or target that also cannot reuse the segment ID, resolving `dataRef` or `dataRefStart` / `dataRefEnd` against the unit's `<originalData>` into escaped attributes on the stored token and rebuilding the unit-local block on export; paired and split inline codes accept the explicit `dir="auto"` default; supported inline codes accept the explicit `yes` defaults for `canCopy`, `canDelete` and `canReorder` without discarding restrictive values; split-code markers accept their explicit `canOverlap="yes"` and `isolated="no"` defaults; plain-text data items accept CDATA, `xml:space="preserve"` and the explicit `dir="auto"` default; validates supported `xml:space` and explicit source/target `xml:lang` without trimming text; accepts plain nested groups and honors inherited file/group/unit `translate` protection without overwriting saved values (file, group, segment, inline and original-data IDs accept XML name tokens; file IDs must be unique across the catalog; group IDs, segment IDs and unit names do not change unit keys; export stays flat and does not keep these annotations); leading plain-text notes at file, group and unit scope are validated but not stored or exported; 2.0 segment state and authority-qualified `subState` are import annotations that do not grant review status; `subState` requires an explicit state and is not exported, and an explicit target order is accepted only for position 1; file, group, unit and segment `canResegment` accept `yes` or `no` as import-only metadata without splitting or merging text; qualified group and unit `type` annotations are validated and discarded; explicit `srcDir="auto"` and `trgDir="auto"` defaults are accepted on files, groups and units, but forced directions are not supported; empty 2.0 export uses an empty group; selected keys that cannot be written as XML name tokens reject 2.0 export without renaming or omitting any key, and can still use 1.2; early Open-locale exports with file-level data are read for compatibility) and RESX use a strict lexical subset (a RESX resource with a non-string type or a MIME declaration is skipped as non-translatable instead of failing the file; a string resource permits only one value and an optional plain comment, with XML whitespace between them; direct root metadata sections and assembly aliases are ignored as file annotation (direct metadata values and comments may use CDATA); nested ones reject before writing) (XLIFF keeps empty `<x/>`/`<ph/>` placeholders, isolated `<it/>` tags, balanced `<g>` and `<mrk mtype>` wrappers, and `<bpt>`/`<ept>`/`<ph>` code elements whose escaped code is kept as an `equiv` attribute on the stored token and written back as the element (no other inline markup, no `equiv-text` attribute form); no full XML validation; valid numeric character references are decoded). Qt Linguist .ts (single context, source text as the key, lupdate metadata tolerated, unknown message elements rejected; `<message numerus="yes">` imports only when it carries one `<numerusform>` per CLDR plural category of the target locale, and exports as numerus only when every category has a form, otherwise the key exports as a plain entry so the file always re-imports) and Laravel-style PHP arrays (single-quoted pairs only) and Apple XML plists (one dict of key/string pairs) import and export too; CSV carries plural keys as one row per CLDR category the locale can reach (`name[one]`, `name[other]`), rejects a key that is both a plain row and a plural group, and rejects a plural group with no `other` row. Excel .xlsx imports and exports (first worksheet, `Key`/`Value` columns, shared and inline strings on the way in, inline strings out, plural rows in the same `name[category]` form CSV uses; a plural key with no `other` form exports as a plain row so the file always re-imports; the locale-bundle export and import carry `.xlsx` entries too). Far fewer than Lokalise's 30+ formats. |
| 18 | 2 | Review workflow: custom statuses and review queues | FULL | |
| 19 | 2 | Public REST API v1, OpenAPI, scoped tokens | FULL | |
| 20 | 2 | Webhooks with signed payloads | FULL | |
| 21 | 2 | CLI upload and download | FULL | |
| 22 | 2 | Branching, merge, snapshots | FULL | |
| 23 | 2 | Granular permissions, groups, admin roles | FULL | |
| 24 | 2 | GitHub integration: two-way sync | MISSING | A read-only target preview and local-apply exist. The two-way apply-plan endpoint only simulates a reviewed plan, with no persistent writes or baseline advancement. No remote write, no accepted sync, no enabled worker. |
| 25 | 3 | OTA delivery with versioned CDN and mobile SDK | PARTIAL | Bundle endpoint with ETag and a JavaScript SDK exist. No CDN, no native mobile SDK. |
| 26 | 3 | In-context editor on your own website | PARTIAL | An embeddable frame and host script work on allowlisted origins (CSP frame-ancestors, live origin revalidation, optimistic-concurrency saves, conflict handling), verified in real Chrome by `test:incontext-edit`. Host pages declare editable text with data-ol-key; clicking it opens that key in the frame and markKeys() outlines them. Discovery of unmarked page text works from a text-to-key map the host supplies (`textMap`) and, with `discover`, from exact matches against the current locale's saved translations and, when a page shows untranslated source text, against the base locale's values; with `overlay` on, clicking a keyed element positions an embed-origin overlay frame over it that saves from its own UI and writes the saved text back into the page. Still partial: the overlay edits one key at a time; it has a locale picker of its own, shows the key's base-locale text for context, keeps the typed draft on a conflict with overwrite/keep-latest choices, moves focus into the frame and back to the edited text, saves with Ctrl+Enter, signals a clicked key that no longer exists, steps to the next key on the page, hands a key back to the editor, and has no branch picker. |
| 27 | 3 | AI and MT hooks with scoring | PARTIAL | Pluggable MT driver registry, pre-translate with a per-translation score and provider stored, and score stats in activity. Two offline drivers ship: deterministic `pseudo` and `glossary`, which looks up configured translations. Their scoring checks placeholder/tag preservation, not linguistic quality. A DeepL adapter contract exists but is not registered or wired to a live transport. No real MT or AI engine is available. |
| 28 | 3 | Reporting dashboards | FULL | |
| 29 | 3 | SSO/SAML and 2FA | PARTIAL | SAML, OIDC and TOTP are implemented and unit tested. Not verified against a real identity provider. |
| 30 | 3 | Automations (on key change: pre-translate, task, notify) | PARTIAL | Rules and an internal runner exist. The worker is default OFF and not enabled. |

Row 26 and 27 text corrected on 30 Nov 2026 after reading the code and running the in-context browser test; counts unchanged.
Row 26 text updated on 25 Dec 2026 for the placed overlay frame, its locale picker and the base-locale context line, conflict recovery, focus handling, the save shortcut, base-locale matching and the stale-key signal, next-key stepping and the jump back to the editor; status stays PARTIAL.

Update this table whenever a row changes status, and name the row in the review file.
