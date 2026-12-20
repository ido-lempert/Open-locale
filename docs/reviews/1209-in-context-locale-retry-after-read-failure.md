# 1209: Keep the locale recheck available after a temporary read failure

- Developer: Reuse the temporary read error classifier from editor startup. Only the explicit check for an already paused locale opts into retaining the retry control.
- Product: During a temporary failure the editor says the check could not run, rather than treating it as a confirmed access change. The draft stays available to copy and can be saved only after recovery and an explicit Save.
- Designer: Inspected the paused notice, inline retry status, available retry control, retained draft and disabled Save. The recovered state displays its own success notice without implying that a draft was saved.
- Security: No failed read authorizes edits, changes membership, re-enables Save, or sends a reply to the host. Normal authorization failures keep the existing fail-closed behavior, and a successful retry still checks the current allowlist and locale.
- QA/integration: Uncached API build, 167 Chrome/PostgreSQL editor checks, 67 embed checks, and five docs checks passed. The targeted regression failed on the prior source and when removing only the paused retry branch. Restored source passed. No Compose or worker change; coverage unchanged.
