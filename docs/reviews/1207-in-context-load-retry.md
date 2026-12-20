# 1207: Retry an in-context editor load after a temporary failure

- Developer: Keep the existing session on a temporary startup read failure. Use one manual same-scope load per click, and publish the project and keys only after the required reads complete.
- Product: A temporary failure is recoverable without another sign-in. A missing URL branch or locale still reports the configuration problem, and the normal sign-in path still handles non-retryable access errors.
- Designer: Show a visible retry action and pending status. Inspected the narrow pending frame and the recovered editor after the explicit host handshake.
- Security: No partial keys, host reply, or editable controls while the retry is pending. The recovered frame still requires the existing allowlisted-origin handshake. No new message type, write, or permission.
- QA/integration: Uncached API build, 64 Chrome/PostgreSQL embed checks, 166 editor checks, and five docs checks passed. Removing retry handling for server errors failed only the configured 503 regression, then restored and reran green. One intervening Chrome timeout occurred before the new test, after the unrelated host click-root checks, and passed on an unchanged retry. Coverage row 26 remains partial; no Compose or worker change.
