import { isSrtTimecode, parseSrt, toSrt } from './srt';

describe('SubRip (.srt) interchange', () => {
  it('reads cues with multi-line text, CRLF line endings and positional settings', () => {
    const text = [
      '1',
      '00:02:17,440 --> 00:02:20,375',
      "Senator, we're making",
      'our <b>final</b> approach into {u}Coruscant{/u}.',
      '',
      '2',
      '00:02:24,948 --> 00:02:26,247 X1:201 X2:516 Y1:397 Y2:423',
      '<font color="#fbff1c">Whose side is time on?</font>',
      '',
      '3',
      '00:02:41,000 --> 00:02:43,295',
      '[speaks Icelandic]',
      '',
    ].join('\r\n');
    expect(parseSrt(text)).toEqual({
      rows: [
        ['00:02:17,440 --> 00:02:20,375', "Senator, we're making\nour <b>final</b> approach into {u}Coruscant{/u}."],
        ['00:02:24,948 --> 00:02:26,247 X1:201 X2:516 Y1:397 Y2:423', '<font color="#fbff1c">Whose side is time on?</font>'],
        ['00:02:41,000 --> 00:02:43,295', '[speaks Icelandic]'],
      ],
      rejected: 0,
    });
  });

  it('rejects blocks outside the subset instead of dropping them', () => {
    expect(parseSrt('00:00:01,000 --> 00:00:02,000\ntext\n').rejected).toBe(1);
    expect(parseSrt('0\n00:00:01,000 --> 00:00:02,000\ntext\n').rejected).toBe(1);
    expect(parseSrt('one\n00:00:01,000 --> 00:00:02,000\ntext\n').rejected).toBe(1);
    expect(parseSrt('1\n00:00:01,000 --> 00:00:02,00\ntext\n').rejected).toBe(1);
    expect(parseSrt('1\n00:00:01,000 -> 00:00:02,000\ntext\n').rejected).toBe(1);
    expect(parseSrt('1\n00:00:01,000 --> 00:00:02,000\n\n').rejected).toBe(1);
    expect(parseSrt('1\n00:00:01,000 --> 00:00:02,000\n   \n').rejected).toBe(1);
  });

  it('rejects a duplicate timecode without keeping the second row', () => {
    const text = '1\n00:00:01,000 --> 00:00:02,000\nfirst\n\n2\n00:00:01,000 --> 00:00:02,000\nsecond\n';
    expect(parseSrt(text)).toEqual({ rows: [['00:00:01,000 --> 00:00:02,000', 'first']], rejected: 1 });
  });

  it('exports cues sorted by timecode with fresh indices', () => {
    const rows: [string, string][] = [
      ['00:02:41,000 --> 00:02:43,295', '[speaks Icelandic]'],
      ['00:02:17,440 --> 00:02:20,375', 'first cue'],
    ];
    expect(toSrt(rows)).toBe(
      '1\n00:02:17,440 --> 00:02:20,375\nfirst cue\n\n2\n00:02:41,000 --> 00:02:43,295\n[speaks Icelandic]\n',
    );
  });

  it('round-trips its own export and an empty catalog', () => {
    const text = toSrt([['00:00:05,000 --> 00:00:06,500', 'line one\nline two']]);
    expect(parseSrt(text)).toEqual({ rows: [['00:00:05,000 --> 00:00:06,500', 'line one\nline two']], rejected: 0 });
    expect(toSrt([])).toBe('');
    expect(parseSrt('')).toEqual({ rows: [], rejected: 0 });
  });

  it('recognizes a timecode key so the exporter can refuse other keys', () => {
    expect(isSrtTimecode('00:02:17,440 --> 00:02:20,375')).toBe(true);
    expect(isSrtTimecode('00:02:24,948 --> 00:02:26,247 X1:201')).toBe(true);
    expect(isSrtTimecode('greeting')).toBe(false);
    expect(isSrtTimecode('00:02:17,44 --> 00:02:20,375')).toBe(false);
  });
});
