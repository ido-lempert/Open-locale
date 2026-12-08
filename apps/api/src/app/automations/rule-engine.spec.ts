import { automationsEnabled, EngineRule, planActions, renderTemplate, validateRuleConfig } from './rule-engine';

const rule = (o: Partial<EngineRule> & { id: string }): EngineRule => ({
  name: o.id, trigger: 'key.created', action: 'notify', enabled: true, config: { message: 'new {key}' }, createdAt: 1, ...o,
});
const ev = { trigger: 'key.created', keyId: 'k1', keyName: 'home.title', branchName: 'main' };
const on = { baseLocale: 'en', enabled: true };
const project = { baseLocale: 'en', locales: ['en', 'de', 'fr'] };

describe('automation engine: off by default', () => {
  it('is disabled unless the literal string true is set', () => {
    expect(automationsEnabled({})).toBe(false);
    for (const v of ['1', 'TRUE', 'yes', '', ' true']) expect(automationsEnabled({ AUTOMATIONS_ENABLED: v })).toBe(false);
    expect(automationsEnabled({ AUTOMATIONS_ENABLED: 'true' })).toBe(true);
  });
  it('plans nothing while disabled, even with matching rules', () => {
    const r = planActions([rule({ id: 'a' })], ev, { baseLocale: 'en', enabled: false });
    expect(r).toEqual({ status: 'disabled', reason: 'automations are off', actions: [] });
  });
});

describe('automation engine: triggering bounds', () => {
  it('skips non-main branches', () => {
    expect(planActions([rule({ id: 'a' })], { ...ev, branchName: 'feat' }, on).status).toBe('skipped');
  });
  it('translation.value fires only for base-locale writes', () => {
    const rules = [rule({ id: 'a', trigger: 'translation.value' })];
    const e = { ...ev, trigger: 'translation.value' };
    expect(planActions(rules, { ...e, localeCode: 'de' }, on).status).toBe('skipped');
    expect(planActions(rules, { ...e, localeCode: 'en' }, on).status).toBe('planned');
  });
  it('automation-originated events never re-trigger (no recursion)', () => {
    expect(planActions([rule({ id: 'a' })], { ...ev, origin: 'automation' }, on).status).toBe('skipped');
  });
  it('ignores disabled rules and rules for other triggers', () => {
    const r = planActions([rule({ id: 'a', enabled: false }), rule({ id: 'b', trigger: 'translation.value' })], ev, on);
    expect(r).toMatchObject({ status: 'planned', matched: 0, actions: [] });
  });
});

describe('automation engine: planning', () => {
  it('orders by createdAt then id, deterministically', () => {
    const r = planActions([rule({ id: 'c', createdAt: 2 }), rule({ id: 'b', createdAt: 1 }), rule({ id: 'a', createdAt: 1 })], ev, on);
    expect(r.status === 'planned' && r.actions.map((a) => a.ruleId)).toEqual(['a', 'b', 'c']);
  });
  it('renders {key} and never mutates the rule', () => {
    const rules = [rule({ id: 'a' })];
    const r = planActions(rules, ev, on);
    expect(r.status === 'planned' && r.actions[0].params.message).toBe('new home.title');
    expect(rules[0].config.message).toBe('new {key}');
    expect(renderTemplate('{key}/{key}', 'x')).toBe('x/x');
  });
  it('de-duplicates task.create by resolved title within a plan', () => {
    const t = (id: string, title: string) => rule({ id, action: 'task.create', config: { title } });
    const r = planActions([t('a', 'Review'), t('b', 'Review'), t('c', 'Review {key}')], ev, on);
    expect(r.status === 'planned' && r.actions.map((a) => a.params.title)).toEqual(['Review', 'Review home.title']);
  });
  it('plans pretranslate for value writes with copied locales, but drops it for key.created', () => {
    const p = rule({ id: 'p', trigger: 'translation.value', action: 'pretranslate', config: { providerId: 'mt1', locales: ['de'] } });
    const r = planActions([p], { ...ev, trigger: 'translation.value', localeCode: 'en' }, on);
    expect(r.status === 'planned' && r.actions[0].params).toMatchObject({ providerId: 'mt1', locales: ['de'] });
    const bad = { ...p, trigger: 'key.created' };
    expect(planActions([bad], ev, on)).toMatchObject({ status: 'planned', actions: [] });
  });
});

describe('automation engine: config validation', () => {
  const v = (t: string, a: string, c: Record<string, unknown>) => validateRuleConfig(t, a, c, project);
  it('accepts valid configs', () => {
    expect(v('translation.value', 'pretranslate', { providerId: 'm', locales: ['de', 'fr'] })).toBeNull();
    expect(v('key.created', 'notify', { message: 'hi {key}' })).toBeNull();
    expect(v('key.created', 'task.create', { title: 'T', assigneeId: 'u' })).toBeNull();
  });
  it.each([
    ['key.created', 'pretranslate', { providerId: 'm', locales: ['de'] }, 'key.created cannot'],
    ['translation.value', 'pretranslate', { locales: ['de'] }, 'providerId'],
    ['translation.value', 'pretranslate', { providerId: 'm', locales: [] }, '1..5'],
    ['translation.value', 'pretranslate', { providerId: 'm', locales: ['en'] }, 'non-base'],
    ['translation.value', 'pretranslate', { providerId: 'm', locales: ['xx'] }, 'non-base'],
    ['translation.value', 'pretranslate', { providerId: 'm', locales: ['de', 'de'] }, 'repeat'],
    ['key.created', 'notify', { message: '  ' }, 'message'],
    ['key.created', 'task.create', { title: 'x'.repeat(201) }, 'title'],
    ['key.created', 'task.create', { title: 'T', assigneeId: 5 }, 'assigneeId'],
    ['key.created', 'http.call', {}, 'unknown action'],
    ['key.deleted', 'notify', { message: 'm' }, 'unknown trigger'],
  ])('rejects %s/%s', (t, a, c, msg) => {
    expect(v(t as string, a as string, c as Record<string, unknown>)).toContain(msg);
  });
  it('rejects more than the locale cap', () => {
    const many = { baseLocale: 'en', locales: ['en', 'a', 'b', 'c', 'd', 'e', 'f'] };
    expect(validateRuleConfig('translation.value', 'pretranslate', { providerId: 'm', locales: ['a', 'b', 'c', 'd', 'e', 'f'] }, many)).toContain('1..5');
  });
  it('has no action that can carry a URL (no egress surface)', () => {
    expect(validateRuleConfig('key.created', 'notify', { message: 'm', url: 'https://x' }, project)).toBeNull();
    const r = planActions([rule({ id: 'a', config: { message: 'm', url: 'https://x' } })], ev, on);
    expect(JSON.stringify(r)).not.toContain('https://x');
  });
});
