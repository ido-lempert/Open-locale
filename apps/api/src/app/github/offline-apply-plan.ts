import { BadRequestException } from '@nestjs/common';
import { runSync, serializeSync } from './sync-engine';
import type { Resolution } from './sync-engine';
import { parseSyncJson, previewSync } from './sync-preview';
import type { FlatStrings, SyncDecision } from './sync-preview';
import { blobSha, InMemoryRemote } from './sync-remote';

function snapshot(decisions: SyncDecision[], side: 'base' | 'local' | 'remote'): FlatStrings {
  const map: FlatStrings = Object.create(null);
  for (const decision of decisions) {
    const value = decision[side];
    if (value !== null) map[decision.key] = value;
  }
  return map;
}

// Run the two-way engine with only the same inputs reviewed by /preview.
// A fresh adapter per request cannot persist its simulated commit or contact GitHub.
export async function reviewOfflineApply(
  preview: { decisions: SyncDecision[]; remoteSha: string },
  remoteJson: string,
  resolutions: Record<string, Resolution>,
) {
  if (blobSha(remoteJson) !== preview.remoteSha)
    throw new BadRequestException('Remote SHA must match the supplied snapshot bytes');

  const manual = new Set(
    preview.decisions.filter(d => d.suggested === 'manual').map(d => d.key),
  );
  const entries = Object.entries(resolutions);
  if (
    entries.length !== manual.size || entries.some(([key, choice]) =>
      !manual.has(key) || (choice !== 'local' && choice !== 'remote'),
    )
  ) throw new BadRequestException('Choose local or remote for every manual decision, and only those decisions');

  const base = snapshot(preview.decisions, 'base');
  const local = snapshot(preview.decisions, 'local');
  const remote = snapshot(preview.decisions, 'remote');
  const path = 'offline-snapshot.json';
  const result = await runSync({
    remote: new InMemoryRemote({ [path]: remoteJson }),
    path,
    branch: 'main',
    base,
    local,
    expectedFingerprint: previewSync(base, local, remote, preview.remoteSha).fingerprint,
    resolutions: Object.fromEntries(entries),
  });
  if (result.status !== 'applied' && result.status !== 'noop')
    throw new Error('Inconsistent offline sync plan');

  // Individual snapshots can be in bounds while the combined draft is not.
  const proposedJson = serializeSync(result.base);
  try {
    parseSyncJson(proposedJson);
  } catch {
    throw new BadRequestException('Combined offline plan exceeds flat JSON bounds');
  }
  return {
    source: 'offline-two-way-sync-plan' as const,
    status: result.status === 'noop' ? 'no-changes' as const : 'planned' as const,
    mode: 'simulation-only' as const,
    proposedJson,
    wouldPushKeys: result.status === 'applied' ? result.pushed : [],
    wouldPullValues: result.status === 'applied' ? result.pull : {},
    wouldRemoveLocalValues: result.status === 'applied' ? result.pullDeletes : [],
    canApply: false as const,
    baselineVerified: false as const,
    remoteVerified: false as const,
    localTranslationsChanged: false as const,
    remoteWritten: false as const,
    baselineAdvanced: false as const,
    repositorySyncAccepted: false as const,
  };
}
