# 1255: Reject duplicate object names in the editor's JSON file picks

- Developer: Check decoded member names within each object after validating JSON syntax and root shape. Preview, import and explicit format-conflict resolution use the same guard.
- Product: A duplicate no longer silently overwrites the earlier value. Picking a corrected file works normally, and the grid remains editable without a recovery reload.
- Designer: Inspected the desktop preview and mobile import messages. The instruction fits and wraps above the grid without obstructing the picker or the saved value.
- Security: The scan is iterative. The local error does not include names or values, and rejection sends no HTTP request. No access or API contract change.
- QA/integration: The old code failed only the new regression. Uncached Angular production and API builds, 61 editor unit checks, 50 built API/PostgreSQL Chrome checks and five docs checks passed. Desktop and mobile screenshots were checked against the real app. No coverage or Compose status change.
