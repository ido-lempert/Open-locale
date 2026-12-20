# 1213: Label the editor row selected from the host

- Developer: Add a text label to the same row that gets the visual highlight and update a live status inside the existing latest-selection guard. No separate selection state.
- Product: Translators can see why a row is highlighted without relying on color alone. Host button focus stays put and delayed earlier replies do not replace the current label or the current filter.
- Designer: Inspected the selected row in Chrome. The label, key and editor controls are readable. The label is visible only on the selected row and does not add a focus stop.
- Security: No protocol, network, permission or write changes. The live text is populated from the already loaded key after the normal host checks, not interpreted as HTML.
- QA/integration: Uncached API build, 70 Chrome/PostgreSQL embed checks, 173 editor checks, and five docs checks passed. Removing only the live-status update failed the selection regression, then the restored build passed. One run timed out earlier in the existing click-root fixture and a full unchanged rerun passed. Live-region markup and updates were verified in Chrome; no screen-reader audio test. No Compose or worker change; coverage unchanged.
