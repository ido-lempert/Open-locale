# 1279: Explain a rejected YAML catalog in the editor

- Developer: Tag the YAML parser's pre-write rejection with a dedicated code. The web client requires HTTP 400, that exact code, and a submitted YAML string. Everything else follows existing error handling.
- Product: Show the YAML format limit before upload. When rejection is confirmed, explain what to check, state no changes were made, and keep the grid available so the user can preview a corrected file without reloading.
- Designer: Inspected desktop preview and 390px mobile upload screenshots. The rejection and original saved value are visible, and the YAML guidance wraps inside the viewport.
- Security: Use fixed, local copy instead of copying uploaded values or server error details into the rejection text. Do not infer a confirmed no-write outcome from a generic HTTP error. Project, locale and write access checks are unchanged.
- QA/integration: The old editor failed both targeted rejection checks and could not preview a corrected file after the conservative write lock. The final uncached Angular/API build, 70 focused web unit tests, 59 Chrome/API/PostgreSQL checks, 736 format checks and five docs checks passed. Browser checks verified the response code, unchanged keys/import runs/snapshots, and a corrected preview without reloading.
