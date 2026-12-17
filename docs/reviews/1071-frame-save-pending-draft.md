# Show when a newer translation draft is still unsaved

## Developer
Track a pending save by key so another save for that key cannot start until
the first settles. Keep the textarea editable. Use the confirmed response
as the new baseline, without replacing text typed after the save began.

## Product
A completed save only covers the text sent with that request. If the user
has typed more, say those edits are still unsaved and leave the draft ready
for a later explicit Save. There is no automatic second write.

## Designer
Inspected the Chrome capture with the newer draft, available Save button,
and the notice identifying that only earlier text was saved.

## Security
The new guard is local to the frame. The existing save-time origin and
permission checks and optimistic row/version checks are still required.
The host protocol does not gain write access.

## QA/integration
The old frame failed the pending-button and unsaved-feedback checks. Final
verification: uncached API build, 62 real Chrome/API/PostgreSQL editor checks
and 43 protocol checks. A held write stored the earlier text only; the newer
draft remained visible, and a later explicit save stored it. No full Compose
run or coverage promotion.
