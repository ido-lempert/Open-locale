# 1474 - Confirm XLIFF 2.0 in the browser editor

The existing 2.0 choice now requires a successful response with the matching
version receipt, the XLIFF content type and valid UTF-8. A handoff still needs
its own receipt too. No file is offered if the server cannot confirm the
requested download. The default and ZIP exports remain on 1.2.

## Review passes

- Developer: single-file and handoff use the same 2.0 response check. Changing
  versions clears stale feedback and invalidates a pending download even when
  the picker changes away and back. Bundle and TMX downloads do not inherit
  the single-file XLIFF version.
- Product: state exactly which buttons use the version picker. XLIFF ZIPs
  are still 1.2 and the ZIP receipt now says so. No broadened format scope.
- Designer: the recovery message says no file was downloaded and offers an
  explicit 1.2 choice instead of retrying silently. Inspected fresh mobile
  error (390 px wide) and desktop success captures from the browser run.
- Security: failed or unconfirmed bytes never become a download object. No
  permissions or project/branch scope changed; 2.0 and source-only handoff must
  independently confirm their scope. Response content is a download, not HTML
  inserted into the editor.
- QA/integration: 48 browser checks against the built API and embedded
  PostgreSQL; 1,003 Jest editor/response tests passed across 71 suites.
  Production web build and API docs consistency passed. Production build
  emits bundle/style budget warnings. The broad web Jest run timed out after
  worker SIGKILLs; the result is not claimed green. The browser rerun explicitly
  centers an existing ARB control so the sticky header does not cover it.
  Letting a missing version receipt through failed exactly the new targeted
  test. Restored byte-for-byte (md5 `e48fa33605ca87eef236b54fb064d2d2`) and
  reran the targeted tests green.
