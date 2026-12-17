# Confirm the exact publication for pinned OTA inspection

## Developer
Return the selected publication ID in a response header for authorized
200 and 304 bundle reads. The web inspector checks it before reading a
pinned response body. Flat and plural bundle bodies, digests and ETags do
not change.

## Product
A response for another publication cannot be displayed or saved under a
pinned link, even if its branch, version number and locale match. An
unpinned link retains its existing behavior. Deploy the web and API together
and preserve the header through proxies.

## Designer
Keep the existing unavailable state and disabled Download button when the
publication cannot be confirmed. No layout changes.

## Security
The API chooses and authorizes the publication before setting the header.
The web view rejects missing or mismatched identities for pinned reads.
This is a response metadata check, not a cryptographic signature.

## QA/integration
The old web inspector failed the wrong-publication browser check. Final
checks passed: 69 focused web tests, uncached API/web build, 21 download
browser checks, 8 publication-time browser checks, and 182 real HTTP and
PostgreSQL OTA checks. Real 200/304 responses carried the selected ID and
exposed it to browser clients. No full Compose run or coverage promotion.
