# 1525 - SubRip subtitle files

Lokalise supports SubRip (`.srt`) subtitles; a video project can now import and
export them. This is the first format here that is not a key/value catalog: the
timing has to survive, which shaped the design. Row 17 gains one more named
format and stays PARTIAL for breadth.

Design: a cue is an index line, a timecode line, then one or more text lines,
with a blank line between cues. The timecode line is the key and the cue text
is the value, so the timing lives in the key and needs no side table. Export
sorts cues by start then end time and renumbers them 1..n, which matches how the
reference product behaves (its SRT keys are always sorted by timecode). Because
a subtitle cue cannot exist without its timing, an export whose selected keys
are not timecode lines is refused with `SRT_EXPORT_KEY_NAME` (422), the same
precedent Android resource names and XLIFF 2.0 unit ids use, instead of writing
a file with invented timings.

Subset: CRLF or LF line endings, positional settings after the timecode
(`X1:201 X2:516 Y1:397 Y2:423`) kept verbatim as part of the key, and cue text
kept exactly as written, including `<b>`/`<i>`/`<font color="#...">`, brace tags
(`{b}...{/b}`, `{u}...{/u}`) and bracketed notes (`[speaks Icelandic]`). Rejected,
never silently dropped: a block that is not index + timecode + text, a zero or
non-numeric index, a malformed timecode (wrong separator, missing milliseconds),
empty cue text, and a duplicate timecode. SubRip has no placeholders and no
plurals, so neither is offered.

## Review passes

- Developer: one block splitter, one timecode pattern shared by the reader and
  the exporter check, and `toSrt` sorting on parsed milliseconds rather than
  string order. Wired through `exportSrt`/`importSrt`, the `srt` DTO field, the
  export and import routes, both bundle format maps, the OpenAPI entry and the
  web format picker.
- Product: a subtitle project can round-trip its captions and get them back in
  playing order. The 422 on non-timecode keys is a real limit and is documented
  in the row and the export description; it protects users from a file with
  invented timings.
- Designer: one more option in the existing format picker, no layout change.
  The export is a file download, so there is no new screen to capture.
- Security: the file is untrusted input. The parser reads lines only, never
  evaluates anything, and rejects rather than repairs, so a malformed file
  cannot shift a cue timing silently. Cue text is stored as written, so markup
  in a subtitle cannot become markup in the editor.
- QA/integration: 1062 live API/PostgreSQL format checks passed (1054 before,
  eight new on a dedicated subtitle project: import and key shape, export order
  and renumbering, round-trip, the 422 on ordinary keys, two rejections, and the
  bundle round-trip). 897 API Jest passed and 19 skipped; web Jest 4034 pages
  plus 233 app suites passed (the full run exceeds the two-minute command
  budget, so it was split by path); API and web builds passed; docs consistency
  passed (149 documented vs 149 implemented). Probe: disabling the duplicate
  timecode guard failed exactly `rejects a duplicate timecode without keeping
  the second row` and nothing else; the file was restored byte-for-byte
  (`633004d719260abb33da9f29084d60ce`) and the suite reran green.

## Note on the live suite

SRT cannot join the generic per-format loops in `scripts/formats-test.mjs`:
those run against the shared catalog project, whose keys are ordinary names, so
an SRT export there correctly returns 422. The SRT checks therefore build their
own project whose keys are cues, and the 422 itself is asserted against the
shared project.
