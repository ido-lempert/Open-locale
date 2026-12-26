// SubRip subtitle (.srt) interchange. A cue is index line, timecode line, then
// one or more text lines, with a blank line between cues. The timecode line is
// the key and the cue text is the value, so the timing survives the round trip
// and cues export in timecode order with fresh 1..n indices (the reference
// product sorts SRT keys by timecode for the same reason). Inline markup
// (<b>, <i>, <font color="#...">), brace tags ({b}...{/b}) and bracketed notes
// ([speaks Icelandic]) stay exactly as written: SRT has no placeholders and no
// plurals. Rejected, never silently dropped: a block that is not index +
// timecode + text, a non-numeric or zero index, a malformed timecode, empty cue
// text, and a duplicate timecode.

const TIMECODE = /^\d{2}:\d{2}:\d{2},\d{3} --> \d{2}:\d{2}:\d{2},\d{3}(?:[ \t]+\S.*)?$/;

const timeToMs = (value: string): number => {
  const [h, m, rest] = value.split(':');
  const [s, ms] = rest.split(',');
  return Number(h) * 3_600_000 + Number(m) * 60_000 + Number(s) * 1_000 + Number(ms);
};

const startMs = (key: string): number => timeToMs(key.slice(0, 12));
const endMs = (key: string): number => timeToMs(key.slice(17, 29));

export const isSrtTimecode = (key: string): boolean => TIMECODE.test(key);

export function parseSrt(text: string): { rows: [string, string][]; rejected: number } {
  const rows: [string, string][] = [];
  const names = new Set<string>();
  let rejected = 0;
  const blocks = text.replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.replace(/^\n+|\n+$/g, '').split('\n');
    if (lines.length === 1 && lines[0].trim() === '') continue;
    const index = lines[0].trim();
    const timecode = (lines[1] ?? '').trim();
    const body = lines.slice(2);
    if (!/^\d+$/.test(index) || Number(index) < 1) { rejected++; continue; }
    if (!TIMECODE.test(timecode)) { rejected++; continue; }
    if (body.length === 0 || body.every((line) => line.trim() === '')) { rejected++; continue; }
    if (names.has(timecode)) { rejected++; continue; }
    names.add(timecode);
    rows.push([timecode, body.join('\n')]);
  }
  return { rows, rejected };
}

export function toSrt(rows: [string, string][]): string {
  const cues = [...rows].sort(([a], [b]) => startMs(a) - startMs(b) || endMs(a) - endMs(b) || a.localeCompare(b));
  const blocks = cues.map(([key, value], i) => `${i + 1}\n${key}\n${value}`);
  return blocks.length === 0 ? '' : blocks.join('\n\n') + '\n';
}
