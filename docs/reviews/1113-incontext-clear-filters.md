# 1113: Clear combined in-context filters

- Developer: Added a single Clear filters control, reusing the reset already used to reveal a selected key or restored draft. Visibility follows whether search or toggles are narrowing the list; invoking it resets all three controls and recomputes rows in place.
- Product: Escaping an empty combination takes one action. Clearing filters has no effect on translation drafts, confirmed baselines, or edit scope.
- Designer: Inspected paired Chrome screenshots in the embedded frame. The reset is beside the active filters. After Enter, it disappears, focus is visibly back on search, the count confirms both keys are visible, and the draft remains marked unsaved.
- Security: Native local-only control. Detached, hidden, and locked actions are rejected. No network request, saved translation mutation, or change to frame/host permissions.
- QA/integration: Baseline failed only the new clear-control check. The new Chrome checks passed for the hidden default, combined empty view, and keyboard reset without a request or draft/baseline loss. Uncached API build, 110 real edit checks, and 48 protocol checks passed. Full Compose runtime, deployment, and coverage are unchanged.
