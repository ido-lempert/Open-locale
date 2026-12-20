# 1206: Restart the in-context handshake from a host control

- Developer: Expose reconnect on the existing handle. Reuse the bounded handshake and refuse to start another while one is running, or after disposal or removal.
- Product: A host can reconnect after late sign-in without reloading either page. Starting the check is distinct from being connected, which still requires a reply.
- Designer: The SDK does not insert a button. The demo host used a native button, kept keyboard focus, and changed its status from waiting to connected. Inspected the connected capture.
- Security: No new message type, origin, credentials, or permissions. Reconnection repeats the existing handshake and requires the same server checks before unlocking.
- QA/integration: Uncached API build, 61 real Chrome/PostgreSQL embed checks, 166 editor checks, and five docs checks passed. The independent browser signed in after the initial handshake expired, then connected without reload. Removing the running-attempt guard failed exactly the repeat-call check; restored and reran green. Coverage stays unchanged; no Compose or worker change.
