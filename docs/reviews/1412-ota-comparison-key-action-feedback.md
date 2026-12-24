# 1412: Show the latest copy or download result for comparison keys

- Developer: Mount one polite status under the key actions. Clicking Copy clears old download feedback. Clicking Download clears old copy feedback and invalidates pending copy feedback without cancelling the browser operation already requested.
- Product: Show just the last key action, so a past copy error does not compete with the download used to recover. Keep button scope and output content unchanged.
- Designer: Inspected desktop copy confirmation and 390px mobile download recovery. Each shows one status under both action descriptions.
- Security: Feedback states what the browser accepted or was asked to do, without claiming a file was saved or anything was shared. No new data or network access.
- QA/integration: The pre-change browser probes failed on the overlapping feedback in both directions. Both production builds, 250 focused web tests, 135 OTA browser checks, 48 OTA download checks and five docs checks passed. Chrome denied clipboard writes, then recovered through the existing download and checked the actual file and live status. Coverage unchanged.
