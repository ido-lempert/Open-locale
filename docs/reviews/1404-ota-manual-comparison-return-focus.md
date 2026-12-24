# 1404: Return keyboard focus after clearing a manual OTA comparison

- Developer: Capture the compared version and focus ownership before clearing; wait for pending controls to re-enable, and check the comparison epoch and current focus before returning to the picker. Keep the linked Run path unchanged.
- Product: Return to Compare for the same version if it is visible. If the picker hides it, return to the filter instead of changing the selection.
- Designer: Inspected desktop focus on Compare v2 after clear and 390px mobile focus on the v2 picker filter after dismissing a hidden v3 result. Both captures keep the selected scope legible.
- Security: Focus stays inside the local picker. Clearing or dismissing does not initiate a request; an already-started response has no authority to restore dismissed results.
- QA/integration: Pre-change browser probe failed on both focus destinations. Both production builds, 249 focused web tests, 116 OTA browser checks, 46 OTA download browser checks and five docs checks passed. The delayed target test verified the late response cannot restore the result or move focus. Coverage unchanged.
