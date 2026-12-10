// Pure-logic automation rule engine. No I/O, no clock, no env reads except
// the explicit off-by-default switch, no queue or worker: callers pass rules
// and an event in and get a PLAN back. Executing a plan is a separate,
// caller-owned step, so enabling nothing here starts nothing.
import { AUTOMATION_ACTIONS, AUTOMATION_LOCALE_CAP, AUTOMATION_TRIGGERS } from './dto';

export type Trigger = (typeof AUTOMATION_TRIGGERS)[number];
export type ActionType = (typeof AUTOMATION_ACTIONS)[number];

export interface EngineRule {
  id: string; name: string; trigger: string; action: string; enabled: boolean;
  config: Record<string, unknown>; createdAt: number; revision?: number;
}
export interface EngineEvent {
  trigger: string; keyId: string; keyName: string; branchName: string; localeCode?: string;
  // Events produced by an automation's own effects never re-trigger rules.
  origin?: 'user' | 'automation';
}
export interface PlannedAction {
  ruleId: string; ruleName: string; action: ActionType;
  params: { providerId?: string; locales?: string[]; title?: string; assigneeId?: string; message?: string; keyId: string };
}
export type PlanResult =
  | { status: 'disabled' | 'skipped'; reason: string; actions: [] }
  | { status: 'planned'; matched: number; actions: PlannedAction[] };

// Off by default: only the literal string 'true' turns the engine on.
export function automationsEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.AUTOMATIONS_ENABLED === 'true';
}

export function renderTemplate(template: string, keyName: string): string {
  return template.split('{key}').join(keyName);
}

export function validateRuleConfig(
  trigger: string, action: string, config: Record<string, unknown>,
  project: { baseLocale: string; locales: string[] } | undefined,
): string | null {
  if (!(AUTOMATION_TRIGGERS as readonly string[]).includes(trigger)) return 'unknown trigger';
  if (!(AUTOMATION_ACTIONS as readonly string[]).includes(action)) return 'unknown action';
  if (trigger === 'key.created' && action === 'pretranslate') return 'key.created cannot drive pretranslate: a new key has no source text yet';
  if (action === 'pretranslate') {
    if (typeof config.providerId !== 'string' || !config.providerId) return 'config.providerId is required';
    const l = config.locales;
    if (!Array.isArray(l) || !l.length || l.length > AUTOMATION_LOCALE_CAP || !l.every((x) => typeof x === 'string')) return `config.locales must be 1..${AUTOMATION_LOCALE_CAP} locale codes`;
    if (new Set(l).size !== l.length) return 'config.locales must not repeat';
    if (!project) return 'project locales are required to validate pretranslate';
    const bad = (l as string[]).filter((x) => !project.locales.includes(x) || x === project.baseLocale);
    if (bad.length) return `config.locales must be non-base project locales: ${bad.join(', ')}`;
  } else {
    const field = action === 'notify' ? 'message' : 'title';
    const v = config[field];
    if (typeof v !== 'string' || !v.trim() || v.length > 200) return `config.${field} is required (max 200 chars, may contain {key})`;
    if (action === 'task.create' && config.assigneeId !== undefined && typeof config.assigneeId !== 'string') return 'config.assigneeId must be a user id';
  }
  return null;
}

export function planActions(
  rules: readonly EngineRule[], event: EngineEvent,
  ctx: { baseLocale: string; enabled?: boolean },
): PlanResult {
  if (!(ctx.enabled ?? automationsEnabled())) return { status: 'disabled', reason: 'automations are off', actions: [] };
  if (event.origin === 'automation') return { status: 'skipped', reason: 'automation-originated events do not re-trigger rules', actions: [] };
  if (event.branchName !== 'main') return { status: 'skipped', reason: 'main branch only', actions: [] };
  if (event.trigger === 'translation.value' && event.localeCode !== ctx.baseLocale) return { status: 'skipped', reason: 'base-locale writes only', actions: [] };
  const matched = rules
    .filter((r) => r.enabled && r.trigger === event.trigger)
    .sort((a, b) => a.createdAt - b.createdAt || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  const actions: PlannedAction[] = [];
  const titles = new Set<string>();
  for (const r of matched) {
    const c = r.config ?? {};
    if (r.action === 'pretranslate') {
      if (event.trigger === 'key.created') continue;
      actions.push({ ruleId: r.id, ruleName: r.name, action: 'pretranslate', params: { keyId: event.keyId, providerId: String(c.providerId), locales: [...(c.locales as string[])] } });
    } else if (r.action === 'notify') {
      actions.push({ ruleId: r.id, ruleName: r.name, action: 'notify', params: { keyId: event.keyId, message: renderTemplate(String(c.message ?? ''), event.keyName) } });
    } else if (r.action === 'task.create') {
      const title = renderTemplate(String(c.title ?? ''), event.keyName);
      if (titles.has(title)) continue; // one task per resolved title within a plan
      titles.add(title);
      actions.push({ ruleId: r.id, ruleName: r.name, action: 'task.create', params: { keyId: event.keyId, title, ...(typeof c.assigneeId === 'string' ? { assigneeId: c.assigneeId } : {}) } });
    }
  }
  return { status: 'planned', matched: matched.length, actions };
}
