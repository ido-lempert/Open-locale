# 1221: Keep editing an in-context draft without resolving its conflict

- Developer: Closing the conflict with Keep editing draft retains the current draft text and original save identity. It removes only the comparison box and returns focus to the draft when possible.
- Product: An editor can defer the decision between the server version and their draft. Another save may show the same conflict; choosing Keep editing does not adopt or overwrite either value.
- Designer: Inspected the conflict choices and the resulting draft field, focused with a clear no-save notice. The buttons wrap instead of overflowing the conflict box.
- Security: This action has no network call or host message. A later save still uses the normal optimistic and permission checks. Known changed keys cannot use the action to resume editing.
- QA/integration: Uncached API build, 196 Chrome/PostgreSQL editor checks, 70 embed checks, and five docs checks passed. Removing only the keyboard focus handoff failed the no-write draft recovery regression, then restoring it passed. No Compose or worker change; coverage unchanged.
