import { GitHubContentsError } from './contents-client';
import { FlatStrings, parseSyncJson, previewSync, SyncDecision } from './sync-preview';
import { SyncRemote } from './sync-remote';

// Two-way sync over the pure planner (sync-preview.ts) and a SyncRemote.
// Rules: clean one-sided changes apply automatically; conflicts and every
// deletion need an explicit per-key resolution; a stale preview or a remote
// that moved is refused (never retried, never overwritten). The engine does
// not touch the local database: it returns the local changes for the caller
// to apply under project/locale authorization.
export type Resolution = 'local' | 'remote';
export type SyncResult =
  | { status: 'noop'; base: FlatStrings }
  | { status: 'applied'; base: FlatStrings; pull: Record<string, string>; pullDeletes: string[]; pushed: string[]; commitSha?: string; remoteSha: string }
  | { status: 'needs-resolution'; keys: string[] }
  | { status: 'stale'; reason: 'preview' | 'remote-moved' };

export function serializeSync(map: FlatStrings): string {
  const sorted = Object.fromEntries(Object.keys(map).sort().map((k) => [k, map[k]]));
  return JSON.stringify(sorted, null, 2) + '\n';
}

function decide(d: SyncDecision, resolutions: Record<string, Resolution>): 'local' | 'remote' | 'none' | 'unresolved' {
  if (d.kind === 'unchanged' || d.kind === 'converged') return 'none';
  const r = Object.prototype.hasOwnProperty.call(resolutions, d.key) ? resolutions[d.key] : undefined;
  if (r === 'local' || r === 'remote') return r;
  if (d.suggested === 'push') return 'local';
  if (d.suggested === 'pull') return 'remote';
  return 'unresolved';
}

export async function runSync(opts: {
  remote: SyncRemote; path: string; branch: string;
  base: FlatStrings; local: FlatStrings;
  expectedFingerprint?: string; resolutions?: Record<string, Resolution>; message?: string;
}): Promise<SyncResult> {
  const { remote, path, branch, base, local } = opts;
  const resolutions = opts.resolutions ?? {};
  const file = await remote.read(path, branch);
  const remoteMap = parseSyncJson(file.text);
  const preview = previewSync(base, local, remoteMap, file.sha);
  if (opts.expectedFingerprint && opts.expectedFingerprint !== preview.fingerprint) return { status: 'stale', reason: 'preview' };

  const choice = preview.decisions.map((d) => [d, decide(d, resolutions)] as const);
  const unresolved = choice.filter(([, c]) => c === 'unresolved').map(([d]) => d.key);
  if (unresolved.length) return { status: 'needs-resolution', keys: unresolved };

  const merged: FlatStrings = Object.assign(Object.create(null), remoteMap);
  const pull: Record<string, string> = {};
  const pullDeletes: string[] = [];
  const pushed: string[] = [];
  for (const [d, c] of choice) {
    if (c === 'local') {
      if (d.local === null) delete merged[d.key]; else merged[d.key] = d.local;
      if (d.local !== d.remote) pushed.push(d.key);
    } else if (c === 'remote') {
      if (d.remote === null) pullDeletes.push(d.key); else if (d.remote !== d.local) pull[d.key] = d.remote;
    }
  }
  let commitSha: string | undefined;
  let remoteSha = file.sha;
  if (pushed.length) {
    try {
      const res = await remote.write(path, branch, serializeSync(merged), file.sha, opts.message?.trim() || `Update translations (${pushed.length} keys)`);
      commitSha = res.commitSha; remoteSha = res.fileSha;
    } catch (e) {
      if (e instanceof GitHubContentsError && e.status === 409) return { status: 'stale', reason: 'remote-moved' };
      throw e;
    }
  }
  // New base = the state both sides now agree on (for resolved keys).
  const nextBase: FlatStrings = Object.assign(Object.create(null), merged);
  if (!pushed.length && !Object.keys(pull).length && !pullDeletes.length) return { status: 'noop', base: nextBase };
  return { status: 'applied', base: nextBase, pull, pullDeletes, pushed, commitSha, remoteSha };
}
