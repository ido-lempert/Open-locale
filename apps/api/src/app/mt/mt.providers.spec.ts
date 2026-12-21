import { driverFor, hasBlankGlossaryTargets, hasConflictingGlossarySources } from './mt.providers';

describe('pseudo driver scoring', () => {
  const driver = driverFor('pseudo')!;

  it('scores 100 when every preserved token survives', async () => {
    const [out] = await driver.translate(['Hello {name}, you have %d messages'], 'en', 'he', {});
    expect(driver.score!('Hello {name}, you have %d messages', out)).toBe(100);
  });

  it('preserves named and positional printf arguments but localizes text after literal percent pairs', async () => {
    const source = 'Status %(user)s / %1$02d / %%s / %%%d';
    const [out] = await driver.translate([source], 'en', 'he', {});
    expect(out).toContain('%(user)s / %1$02d / %%š / %%%d');
    expect(driver.score!(source, out)).toBe(100);
    expect(driver.score!('literal %%s', 'literal %%d')).toBe(100);
    expect(driver.score!('number %1$02d', 'missing')).toBe(80);
  });

  it('preserves complete markup attributes with quoted > and only accents text between tags', async () => {
    const openingTag = `<custom-link aria-label="x > keep" title='y < 5 > unchanged'>`;
    const source = `${openingTag}Read</custom-link><!-- preserve > this note -->`;
    const [out] = await driver.translate([source], 'en', 'he', {});
    expect(out).toContain(`${openingTag}Ŕèàð</custom-link><!-- preserve > this note -->`);
    expect(driver.score!(source, out)).toBe(100);
    expect(driver.score!(source, source.replace('> keep','> edited'))).toBe(60);
  });

  it('preserves semicolon-terminated HTML character references without preserving ordinary ampersand prose', async () => {
    const source = 'Read&nbsp;&amp;&#160;&#x1F642;&#X41; more R&D';
    const [out] = await driver.translate([source], 'en', 'he', {});
    expect(out).toContain('Ŕèàð&nbsp;&amp;&#160;&#x1F642;&#X41; ɱòŕè Ŕ&Ð');
    expect(driver.score!(source, out)).toBe(100);
  });

  it('protects complete nested ICU blocks without changing surrounding text rules', async () => {
    const message = "{count, plural, one {You''ve read '{'one'}' item} other {{kind, select, file {# files} other {# items}}}}";
    const [out] = await driver.translate([`Read ${message} next %s`], 'en', 'he', {});
    expect(out).toContain(`Ŕèàð ${message} ñèẋţ %s`);
    expect(driver.score!(`Read ${message} next %s`, out)).toBe(100);
  });
  it('does not treat an apostrophe before # as quoting in a plain select branch', async () => {
    const message = "{kind, select, file {Use '# 5} other {Use # 6}}";
    const [out] = await driver.translate([`Read ${message} next`], 'en', 'he', {});
    expect(out).toContain(`Ŕèàð ${message} ñèẋţ`);
  });

  it('still protects complete tokens following an unmatched opening brace', async () => {
    const [out] = await driver.translate(['Start { typo {name} and %d'], 'en', 'he', {});
    expect(out).toContain('{ ţýþò {name} àñð %d');
  });

  it('drops 20 per missing preserved token', () => {
    expect(driver.score!('Hello {name} at {place}', 'Hello {name}')).toBe(80);
  });

  it('drops for extra tokens and floors at 0', () => {
    expect(driver.score!('plain', '{a}{b}{c}{d}{e}{f}')).toBe(0);
  });

  it('scores empty-token sources 100', () => {
    expect(driver.score!('plain text', 'anything')).toBe(100);
  });
});

describe('glossary driver (offline)', () => {
  const driver = driverFor('glossary')!;
  const config = { glossary: { he: { Save: 'שמור', 'Hello {name}': 'שלום {name}', 'Hi {name}': 'שלום' } } };

  it('is registered next to pseudo', () => {
    expect(driver).not.toBeNull();
    expect(driverFor('pseudo')).not.toBeNull();
  });

  it('translates exact hits, trimmed and case-folded, per target locale', async () => {
    expect(await driver.translate([' save ', 'Hello {name}'], 'en', 'he', config)).toEqual(['שמור', 'שלום {name}']);
    expect(await driver.translate(['Save'], 'en', 'fr', config)).toEqual(['Save']);
  });

  it('passes misses through untouched and does not score them', async () => {
    const [out] = await driver.translate(['Unknown text'], 'en', 'he', config);
    expect(out).toBe('Unknown text');
    expect(driver.score!('Unknown text', out)).toBeNull();
  });

  it('does not score unchanged text just because it contains placeholders', async () => {
    const input = 'Unknown {name} has %d items';
    const [miss] = await driver.translate([input], 'en', 'he', config);
    const [unchangedHit] = await driver.translate([input], 'en', 'he', {glossary:{he:{[input]:input}}});
    expect(miss).toBe(input);
    expect(unchangedHit).toBe(input);
    expect(driver.score!(input, miss)).toBeNull();
    expect(driver.score!(input, unchangedHit)).toBeNull();
    expect(driver.score!('Hello {name}', 'שלום {name}')).toBe(100);
  });

  it('scores a hit that drops a placeholder lower', async () => {
    const [out] = await driver.translate(['Hi {name}'], 'en', 'he', config);
    expect(driver.score!('Hi {name}', out)).toBe(80);
  });

  it('scores reordered unnumbered arguments lower without penalizing numbered or named reordering', () => {
    expect(driver.score!('Name %s / count %d','Count %d / name %s')).toBe(80);
    expect(driver.score!('Name %1$s / count %2$d','Count %2$d / name %1$s')).toBe(100);
    expect(driver.score!('Name %(name)s / count %(count)d','Count %(count)d / name %(name)s')).toBe(100);
    expect(driver.score!('Name %s / count %d / amount %f','Count %d / name %s')).toBe(80);
  });

  it('scores crossed inline tags lower only with a balanced source and matching tag tokens', () => {
    const complete = '<b><em>Read</em></b><br>';
    expect(driver.score!(complete, '<b><em>Lire</b></em><br>')).toBe(80);
    expect(driver.score!(complete, '<em><b>Lire</b></em><br>')).toBe(100);
    expect(driver.score!(complete, '<b><em>Lire</em><br>')).toBe(80);
    expect(driver.score!('<b><em>Read</b></em>', '<b><em>Lire</b></em>')).toBe(100);
  });

  it('matches canonically equivalent spelling without converting compatibility characters or target text', async () => {
    const configured = {glossary:{he:{'Café':'  re\u0301ponse  ', 'file':'distinct'}}};
    expect(await driver.translate([' CAFE\u0301 ', 'ﬁle'], 'en', 'he', configured)).toEqual(['  re\u0301ponse  ', 'ﬁle']);
    expect(hasConflictingGlossarySources({glossary:{he:{'Café':'one','Cafe\u0301':'two'}}})).toBe(true);
    expect(hasConflictingGlossarySources({glossary:{he:{'file':'one','ﬁle':'two'}}})).toBe(false);
  });

  it('treats differently translated aliases as conflicting only within their target locale', async () => {
    const ambiguous = {glossary:{he:{Save:'one',' SAVE ':'two'}, fr:{Save:'Enregistrer',' SAVE ':'Enregistrer'}}};
    expect(hasConflictingGlossarySources(ambiguous)).toBe(true);
    expect(hasConflictingGlossarySources(ambiguous, 'he')).toBe(true);
    expect(hasConflictingGlossarySources(ambiguous, 'fr')).toBe(false);
    expect(await driver.translate(['Save'], 'en', 'he', ambiguous)).toEqual(['Save']);
    expect(await driver.translate(['Save'], 'en', 'fr', ambiguous)).toEqual(['Enregistrer']);
  });

  it('validates blank glossary targets without trimming nonblank translations', async () => {
    const configured = {glossary:{he:{Save:'שמור', Empty:'', Space:' \t\n\u00a0'}, fr:{Save:'  Enregistrer  '}}};
    expect(hasBlankGlossaryTargets(configured)).toBe(true);
    expect(hasBlankGlossaryTargets({glossary:{he:{Empty:''}}})).toBe(true);
    expect(hasBlankGlossaryTargets({glossary:{he:{Space:' \t\n\u00a0'}}})).toBe(true);
    expect(hasBlankGlossaryTargets(configured, 'fr')).toBe(false);
    expect(hasBlankGlossaryTargets(configured, 'toString')).toBe(false);
    expect(await driver.translate(['Save'], 'en', 'fr', configured)).toEqual(['  Enregistrer  ']);
  });

  it('ignores malformed or prototype-polluting config', async () => {
    expect(await driver.translate(['x'], 'en', 'he', { glossary: [] })).toEqual(['x']);
    expect(await driver.translate(['constructor'], 'en', 'he', { glossary: { he: 5 } })).toEqual(['constructor']);
    expect(await driver.translate(['toString'], 'en', 'toString', {})).toEqual(['toString']);
  });
});
