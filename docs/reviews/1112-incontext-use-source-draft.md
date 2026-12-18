# 1112: Start a missing translation from the saved source

- Developer: A source preview offers an explicit starter action only while a saved source exists and the target row is missing and has no draft. The action copies loaded source into the existing local target field and marks it unsaved. The normal Save path is unchanged.
- Product: A translator can start from the original wording instead of retyping it, for example when retaining terms and placeholders across locales. Already-saved text, including an empty string, and existing target drafts are never overwritten by this action.
- Designer: Inspected the real Chrome screenshots before and after the action. The trigger is inside the source preview and separate from Save. After clicking, focus lands in the editable target and the row says it is not saved.
- Security: The handler verifies its local state again, rejects attempts to replace a draft, and sets textarea content as text. No clipboard permission, network request, host message or implicit write is involved.
- QA/integration: The old frame failed the feature check. Chrome then verified an eligible missing target, an ineligible saved empty target, literal multiline copying, no browser request or DB change, and refusal to replace a draft. Uncached API build, 107 real editor checks and 48 protocol checks passed. Full Compose, deployment and coverage status unchanged.
