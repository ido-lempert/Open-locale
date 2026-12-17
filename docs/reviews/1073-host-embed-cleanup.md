# Clean up in-context host integrations on unmount

## Developer
Return one live SDK handle per iframe. `destroy()` removes that handle's
listeners, stops any active handshake loop and releases its marker request.
Destroy is idempotent. A fresh init works after cleanup.

## Product
Hosts that mount and unmount the editor can clean up without reloading the
host page or accumulating duplicate clicks. The host still owns removal of
the iframe itself. Destroy and re-init when changing its destination.

## Designer
Inspected real Chrome screenshots: the outline appears when requested and
goes away on cleanup, with the host text and frame layout unchanged. Separate
handles keep shared outlines until the last marking handle is done.

## Security
Retain exact origin and window checks and the existing read-only host
protocol. A disposed handle sends no messages. No change to translation
writes, authentication, frame policy or external access.

## QA/integration
The new availability check failed on the previous SDK. Final verification:
uncached API build, 48 Chrome/API/PostgreSQL protocol checks and 65 editing
checks. After destroy, an old handle and annotated click triggered no project
read or reply; mounting a fresh handle produced one highlight per click.
No full Compose run or coverage promotion.
