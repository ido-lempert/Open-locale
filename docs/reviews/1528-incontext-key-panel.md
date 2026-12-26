# 1528 - In-context overlay: a panel of the page's keys

Row 26's documented gap was that the overlay edits one key at a time. The
overlay frame now has a panel mode that lists every keyed element on the page
with its saved text for the current locale, so a translator can see the whole
page's strings and move to any of them from inside the frame instead of
reopening the overlay on each element.

The panel stays inside the authority the overlay already has. It reads the same
`GET /projects/:id/keys?branch=` endpoint the single-key view calls, with the
editor session token the frame already stores, so no new scope, no new endpoint
and no new permission. Nothing about branch selection changed: listing branches
would need a wider embed-token scope the owner has not approved, so the overlay
still has no branch picker and the row stays PARTIAL.

Behaviour: the editor row gains `All keys (N)` when the page has more than one
keyed element. The panel shows each key with its saved text (or `(no saved
text)`), dims a key the project no longer has and labels it `key not found`,
and keeps the locale picker so the same list can be read in another locale
(reloading values for that locale). Clicking a row opens that key in the normal
editor view; `Back to key` returns without changing anything. A save from a
row-opened key posts the same `ol:overlay-saved` message as before, so the host
page still paints the edited element.

## Review passes

- Developer: panel mode is a second render function inside the same frame with
  one extra fetch, sharing the existing load, save, conflict and resize paths.
  No new message types, no change to the host script.
- Product: a translator can work down a page's strings in one frame and see what
  is already saved before opening anything. Row 26 stays PARTIAL for the branch
  picker, which is an authority question, not a build question.
- Designer: the panel reuses the overlay's own styles plus one list style; keys
  and values are stacked so long text truncates instead of widening the frame.
  Fresh capture of the panel in place over the host page:
  `host-overlay-panel.png` from `test:incontext-edit`.
- Security: the list is a read the frame could already make for one key at a
  time, and it renders every name and value through the existing `esc` helper,
  so a key name cannot inject markup. A row for a missing key is disabled rather
  than silently opening nothing.
- QA/integration: `test:incontext-edit` in real Chrome passes, 224 checks
  (222 before, two new: the panel lists the page's keys with their saved text
  including the dimmed missing key, and a row opens that key and saves it back
  to the page element). The pre-existing locale-switch check was tightened in
  the same change: it now compares the page text before and after the switch
  instead of hard-coding the text an earlier step left behind, so it still
  proves the switch does not paint the page without depending on step order.
  910 API Jest passed and 19 skipped; docs consistency passed (151 documented
  vs 151 implemented); API build passed. No web files changed, so the web build
  and web suites were not rerun.
