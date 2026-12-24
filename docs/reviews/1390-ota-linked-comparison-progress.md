# 1390: Keep one status beside Run for linked OTA comparisons

- Developer: The polite, atomic status is present before Run, then updates in place with checking, outcome or the ready direction. Linked results do not add a second result live region; manual comparison retains its existing result status.
- Product: Keep the Run label steady while the exact-pair check is pending. Report when the comparison is ready and leave details in their existing panel. Request order and target selection stay the same.
- Designer: Visually inspected narrow pending and desktop ready states; the pending line and ready direction fit beside their control. Version-list details remain visible but do not compete with linked loading or failure announcements. Browser verified live-region semantics; actual screen reader speech was not tested.
- Security: No change to endpoints, privileges, reads, writes, copy or exports. All status content is fixed UI copy and validated numeric versions, never raw response errors.
- QA/integration: The old UI failed only the two intended stable-status checks. Both uncached production builds, 247 focused web tests, 77 OTA and 46 OTA download browser checks, and five docs checks passed after the change. Browser verified the same live node spans the held metadata request and the exact ready result. Coverage unchanged.
