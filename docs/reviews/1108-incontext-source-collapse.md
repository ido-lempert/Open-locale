# 1108: Collapse source context per translation row

- Developer: A native details control wraps each source preview. The open state defaults to shown and is tracked per key in the current frame. Source refresh updates the preview without reopening it or touching the target.
- Product: Translators can free space for their work without losing access to the original. Collapsing one row leaves nearby rows, the current draft, and Save unchanged.
- Designer: Inspected the real Chromium screenshot with one collapsed and one expanded preview. Native indicators make the two states clear. Enter and Space work from the source label.
- Security: The disclosure only changes presentation of text already in the authorized frame. It makes no network action, changes no permissions and adds no host message fields.
- QA/integration: First reproduced the missing disclosure, then made the closed content explicitly absent from layout after the browser regression caught a retained bounding box. Green: uncached API build, 98 real Chrome/API/PostgreSQL editing checks and 48 protocol checks. The real refresh preserved the collapsed state and reopening showed the new source. Full Compose, deployment and coverage status unchanged.
