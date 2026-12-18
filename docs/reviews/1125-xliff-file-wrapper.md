# 1125: Require a complete XLIFF file wrapper when one is present

- Developer: Check the one supported file wrapper and take units only from within it. Reject extra, orphaned, nested or unclosed file boundaries. The scan rejects a second opener before parsing a possible wrapper, and the wrapper match starts only at the known first opener.
- Product: A file whose root closes but whose file section does not can no longer modify saved translations. Legacy unwrapped unit lists still work. File and unit target-language checks remain in force.
- Designer: No screen changes. Preview and import use the established format error and do not show a success receipt for a malformed wrapper.
- Security: No XML resolver, new permissions, or access change. This is scoped lexical validation rather than full XML schema validation.
- QA/integration: The previous build failed the new unclosed-wrapper regression. Uncached API build, 78 focused tests, and 614 real HTTP/PostgreSQL format checks passed. Both preview and import reject the malformed file and leave the saved translation unchanged. Full Compose runtime, deployment and coverage unchanged.
