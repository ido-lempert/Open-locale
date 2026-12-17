# Keep the adopted server value after rendering the frame again

## Developer
Use the same in-memory update when accepting a saved response or choosing
Use latest. Keep the value, version and row identity together. Keep an
intentionally empty value distinct from a missing row. Draft capture no
longer treats an untouched field as a draft or ignores an actual blank edit.

## Product
If the latest translation is blank, choosing it keeps the field blank when
host access is paused and restored. The old value cannot quietly come back
and be saved over it. Use latest still writes nothing by itself.

## Designer
The conflict box displays `(empty)` for a blank server value. Inspected
browser evidence for the choice and the unchanged blank field while paused.

## Security
Server revalidation, the explicit Save action and version/row identity
checks remain required. Use latest does not skip any of these checks.

## QA/integration
The old frame reproduced the stale value after pause and then wrote it
back in the real fixture. On the final code, 55 Chrome/API/PostgreSQL editor
checks, 43 protocol checks and an uncached API build passed. The unchanged
row and version prove the restore flow did not save. A later explicit save
retained the replacement row identity and blank value. No Compose run or
coverage promotion.
