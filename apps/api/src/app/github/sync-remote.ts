import { createHash } from 'node:crypto';
import { GitHubContentsError } from './contents-client';

// Remote file abstraction for two-way sync. GitHubContentsClient is adapted
// to it (contentsRemote); tests and offline use run against InMemoryRemote,
// which mimics git blob SHAs, per-branch files and 409 on a stale SHA.
// Nothing here reads credentials or opens a network connection.
export interface RemoteFile { sha: string; text: string; }
export interface RemoteWriteResult { fileSha: string; commitSha: string; }
export interface SyncRemote {
  read(path: string, branch: string): Promise<RemoteFile>;
  write(path: string, branch: string, text: string, expectedSha: string, message: string): Promise<RemoteWriteResult>;
}

export function blobSha(text: string): string {
  const bytes = Buffer.from(text, 'utf8');
  return createHash('sha1').update(`blob ${bytes.length}\0`).update(bytes).digest('hex');
}

interface ContentsLike {
  read(owner: string, repo: string, path: string, branch: string): Promise<{ sha: string; text: string }>;
  write(owner: string, repo: string, path: string, branch: string, text: string, expectedSha: string, message: string): Promise<RemoteWriteResult>;
}
export function contentsRemote(client: ContentsLike, owner: string, repo: string): SyncRemote {
  return {
    async read(path, branch) { const f = await client.read(owner, repo, path, branch); return { sha: f.sha, text: f.text }; },
    write: (path, branch, text, expectedSha, message) => client.write(owner, repo, path, branch, text, expectedSha, message),
  };
}

// Deterministic local git-like remote. Each write creates a commit id derived
// from parent + path + blob, so tests can assert exact history.
export class InMemoryRemote implements SyncRemote {
  private files = new Map<string, string>();
  private n = 0;
  readonly commits: { sha: string; path: string; branch: string; message: string }[] = [];
  constructor(initial: Record<string, string> = {}, private readonly branch = 'main') {
    for (const [p, t] of Object.entries(initial)) this.files.set(`${branch}:${p}`, t);
  }
  async read(path: string, branch: string) {
    const text = this.files.get(`${branch}:${path}`);
    if (text === undefined) throw new GitHubContentsError(404, 'GitHub contents request failed');
    return { sha: blobSha(text), text };
  }
  async write(path: string, branch: string, text: string, expectedSha: string, message: string) {
    const key = `${branch}:${path}`;
    const cur = this.files.get(key);
    if (cur === undefined) throw new GitHubContentsError(404, 'GitHub contents request failed');
    if (blobSha(cur) !== expectedSha) throw new GitHubContentsError(409, 'Repository file changed; fetch a new preview');
    this.files.set(key, text);
    const commitSha = createHash('sha1').update(`${++this.n}:${key}:${blobSha(text)}`).digest('hex');
    this.commits.push({ sha: commitSha, path, branch, message });
    return { fileSha: blobSha(text), commitSha };
  }
  // Simulates someone else pushing between our preview and our write.
  externalEdit(path: string, text: string, branch = this.branch) { this.files.set(`${branch}:${path}`, text); }
  peek(path: string, branch = this.branch) { return this.files.get(`${branch}:${path}`); }
}
