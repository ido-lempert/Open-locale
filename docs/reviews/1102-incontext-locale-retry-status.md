# 1102: Show the result of checking a paused locale

- Developer: The existing recheck now has a pending state and separate unavailable and restored receipts. Detached controls cannot replace the currently rendered receipt. The host label reflects a verified connection after the frame rerenders.
- Product: The user no longer has to guess whether Check locale again did anything. It explains whether the locale is still unavailable or editing has resumed, and explicitly says the check did not save drafts.
- Designer: Inspected both Chrome states: a retry result next to the button while paused, and a recovery notice above the editable draft. Both fit the frame. The statuses use live-region roles, and the restored editor focuses the search field without opening a save prompt.
- Security: This remains a read-only project check. The pending button temporarily disables repeat clicks, no host protocol or write rules change, and the result does not expose the draft outside the frame.
- QA/integration: The new assertions failed before the change. Chromium held the real project read to check pending UI, returned a missing-locale result without a PUT, and then confirmed recovery and manual Save after restoration. Uncached API build, 83 real Chrome/API/PostgreSQL editing checks, and 48 in-context protocol checks passed. Full Compose and deployment not run; coverage unchanged.
