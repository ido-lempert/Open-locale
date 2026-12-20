# 1224: Find in-context keys from open web components

- Developer: Resolve the nearest annotated element on the browser's composed click path up to and including the configured root. Retain the existing DOM lookup when the browser does not provide a composed path.
- Product: A native button inside an open web component can locate the right translation key by mouse or keyboard. A component outside the click scope still does nothing. Closed component internals and outlining inside shadow roots are not supported.
- Designer: Inspected the fixture with keyboard focus on the component button and the corresponding editor row highlighted. Clicking to locate a key does not move host focus.
- Security: No protocol or permission change. The browser-provided path is bounded to the configured root; the host still sends only the selected key through existing highlight handling. No writes or access to closed internals are added.
- QA/integration: Uncached API build, 72 Chrome/PostgreSQL embed checks, 201 editor checks, and five docs checks passed. Choosing the farthest matching ancestor instead of the nearest failed exactly the component regression, then restoring it passed. No Compose or worker change; coverage unchanged.
