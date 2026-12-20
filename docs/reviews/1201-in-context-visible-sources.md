# 1201: Collapse and expand visible source previews in context

- Developer: Toggle only source disclosures belonging to visible rows. Update the existing per-row folded state and keep the button in sync with filters and individual disclosure changes.
- Product: Collapse previews to make room for translation fields, then expand the visible previews again. Leave hidden rows, the search, and translations untouched. Disable the control when no rows match.
- Designer: One keyboard-operable button keeps focus and names the next action. Inspected the collapsed desktop and expanded narrow frames with the same active search.
- Security: Available only in the unlocked non-base editor where source previews are already allowed. The action is local, reads only existing previews, and neither writes nor sends host messages.
- QA/integration: Uncached API build, 160 Chrome/PostgreSQL editor checks, 51 embed boundary checks, and five docs checks passed. Including hidden rows in the mutation failed only the scope check. Restored and reran green. Coverage row 26 remains partial; Compose and workers are unchanged.
