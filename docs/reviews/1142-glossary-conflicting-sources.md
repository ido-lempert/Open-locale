# 1142: Reject conflicting case-folded offline glossary entries

- Developer: Use the same trim and case-fold operation for validation and lookup. Reject different translations for the same normalized source within one target locale. Identical aliases are allowed.
- Product: A provider no longer quietly picks whichever conflicting entry appears last. A conflicting edit preserves the saved configuration. A run using old conflicting settings for the requested locale cannot fill rows until the config is corrected.
- Designer: No screen changes. The existing error explains the specific rule without copying source or target wording into the message.
- Security: No new provider, network access, token changes, or wider write scope. Existing authorization runs before configuration checks, and a conflicting stored config fails before target writes.
- QA/integration: The old API failed the configuration rejection check. Passed the uncached API build, 31 provider tests, and 66 live PostgreSQL/API MT checks. The regression covers create, update, harmless aliases and a previously stored conflict that leaves a missing translation missing. Full Compose runtime, deployment and coverage unchanged.
