# In-context host key markers

## Developer
host.js handle gains markKeys(on) and an init option markKeys:true. It injects
one style element (id ol-host-marks) outlining [data-ol-key] elements and
returns the count; markKeys(false) removes it. Click-to-highlight is unchanged.

## Product
Editors can now see which host-page elements are editable. Keys must still be
declared by the page with data-ol-key. No automatic discovery of unmarked text.

## Designer
Dashed 2px blue outline, offset 2px, pointer cursor. Not screenshot-verified;
the test checks computed outline style in real Chrome. No claim about contrast
on arbitrary host pages.

## Security
Presentational only: no text read, no message sent, no write path, no new
origin trust. CSP of the frame is unchanged.

## QA/integration
Negative probe: changing dashed to solid in the shipped script fails exactly the
new markKeys check, then restored. Chrome test:incontext all PASS (42),
test:incontext-edit 51 checks 0 FAIL, uncached API build and docs 138/138 pass.
Five passes complete before commit.
