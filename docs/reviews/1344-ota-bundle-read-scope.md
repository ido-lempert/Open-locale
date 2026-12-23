# 1344: Authorize an OTA bundle with one project lookup

- Developer: Replace two identical access-checked project reads on each bundle pull with one projected read of the project slug and locale codes. The general project detail path still includes counts and uses the same team membership filter.
- Product: Do less database work for both latest and versioned bundle pulls without changing the public response, version pin, locale checks or cache behavior. No claim about measured wall-clock speed.
- Designer: No UI change. Inspected the pinned bundle page at desktop and mobile sizes; branch, version, locale, retained publication identity and controls remain visible and the fixture has no horizontal overflow.
- Security: The project lookup uses the same team membership predicate and remains before the branch or publication query. Denied reads stop there and cannot return retained bytes or conditional bundle responses. Publish permissions are unchanged.
- QA/integration: Both count regressions failed before the fix because the membership lookup ran twice. The uncached API build, 699 API tests, 188 real HTTP/PostgreSQL and SDK browser checks, 25 OTA page browser checks and five docs checks passed. Static Docker checks passed, but no container engine or socket was available to run Compose.
