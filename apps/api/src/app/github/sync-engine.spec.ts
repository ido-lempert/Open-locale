import { runSync, serializeSync } from './sync-engine';
import { previewSync, parseSyncJson } from './sync-preview';
import { blobSha, contentsRemote, InMemoryRemote } from './sync-remote';
import { GitHubContentsError } from './contents-client';

const P = 'locales/he.json';
const file = (o: Record<string, string>) => serializeSync(o);
const setup = (remote: Record<string, string>) => new InMemoryRemote({ [P]: file(remote) });
const run = (r: InMemoryRemote, base: any, local: any, extra: any = {}) =>
  runSync({ remote: r, path: P, branch: 'main', base, local, ...extra });

describe('two-way sync against a local in-memory git remote', () => {
  it('pushes local-only edits as one commit with the expected SHA', async () => {
    const r = setup({ a: '1', b: '2' });
    const res: any = await run(r, { a: '1', b: '2' }, { a: '1', b: '2', c: '3' }, { message: 'Add c' });
    expect(res.status).toBe('applied');
    expect(res.pushed).toEqual(['c']);
    expect(r.commits).toHaveLength(1);
    expect(r.commits[0].message).toBe('Add c');
    expect(parseSyncJson(r.peek(P)!)).toEqual({ a: '1', b: '2', c: '3' });
    expect(res.remoteSha).toBe(blobSha(r.peek(P)!));
    expect(res.base).toEqual({ a: '1', b: '2', c: '3' });
  });

  it('pulls remote-only edits without writing to the remote', async () => {
    const r = setup({ a: '1', b: 'new' });
    const res: any = await run(r, { a: '1', b: '2' }, { a: '1', b: '2' });
    expect(res.status).toBe('applied');
    expect(res.pull).toEqual({ b: 'new' });
    expect(r.commits).toHaveLength(0);
  });

  it('does both directions in one run, pushing only local keys', async () => {
    const r = setup({ a: 'remote-a', b: '2' });
    const res: any = await run(r, { a: '1', b: '2' }, { a: '1', b: 'local-b' });
    expect(res.pull).toEqual({ a: 'remote-a' });
    expect(res.pushed).toEqual(['b']);
    expect(parseSyncJson(r.peek(P)!)).toEqual({ a: 'remote-a', b: 'local-b' });
  });

  it('is a noop when nothing differs', async () => {
    const r = setup({ a: '1' });
    expect((await run(r, { a: '1' }, { a: '1' })).status).toBe('noop');
    expect(r.commits).toHaveLength(0);
  });

  it('refuses conflicts without a resolution and writes nothing', async () => {
    const r = setup({ a: 'R' });
    const res: any = await run(r, { a: '1' }, { a: 'L' });
    expect(res).toEqual({ status: 'needs-resolution', keys: ['a'] });
    expect(r.commits).toHaveLength(0);
  });

  it('applies explicit resolutions: local wins pushes, remote wins pulls', async () => {
    const r1 = setup({ a: 'R' });
    const l: any = await run(r1, { a: '1' }, { a: 'L' }, { resolutions: { a: 'local' } });
    expect(l.pushed).toEqual(['a']);
    expect(parseSyncJson(r1.peek(P)!)).toEqual({ a: 'L' });
    const r2 = setup({ a: 'R' });
    const w: any = await run(r2, { a: '1' }, { a: 'L' }, { resolutions: { a: 'remote' } });
    expect(w.pull).toEqual({ a: 'R' });
    expect(r2.commits).toHaveLength(0);
  });

  it('never deletes automatically in either direction', async () => {
    const r = setup({ a: '1', b: '2' });
    expect(await run(r, { a: '1', b: '2' }, { a: '1' })).toEqual({ status: 'needs-resolution', keys: ['b'] });
    expect(r.commits).toHaveLength(0);
  });

  it('deletes only with an explicit resolution', async () => {
    const r = setup({ a: '1', b: '2' });
    const res: any = await run(r, { a: '1', b: '2' }, { a: '1' }, { resolutions: { b: 'local' } });
    expect(res.pushed).toEqual(['b']);
    expect(parseSyncJson(r.peek(P)!)).toEqual({ a: '1' });
    const r2 = setup({ a: '1' });
    const res2: any = await run(r2, { a: '1', b: '2' }, { a: '1', b: '2' }, { resolutions: {} });
    expect(res2.status).toBe('needs-resolution');
    const res3: any = await run(r2, { a: '1', b: '2' }, { a: '1', b: '2' }, { resolutions: { b: 'remote' } });
    expect(res3.pullDeletes).toEqual(['b']);
    expect(res3.base).toEqual({ a: '1' });
  });

  it('rejects a stale preview fingerprint before any write', async () => {
    const r = setup({ a: '1' });
    const pv = previewSync({ a: '1' }, { a: '1', b: '2' }, parseSyncJson(r.peek(P)!), blobSha(r.peek(P)!));
    r.externalEdit(P, file({ a: '1', z: 'x' }));
    const res = await run(r, { a: '1' }, { a: '1', b: '2' }, { expectedFingerprint: pv.fingerprint });
    expect(res).toEqual({ status: 'stale', reason: 'preview' });
    expect(r.commits).toHaveLength(0);
  });

  it('reports remote-moved on a 409 from the write and does not retry', async () => {
    const r = setup({ a: '1' });
    const orig = r.read.bind(r);
    r.read = async (p, b) => { const f = await orig(p, b); r.externalEdit(P, file({ a: '1', z: 'x' })); return f; };
    const res = await run(r, { a: '1' }, { a: '1', b: '2' });
    expect(res).toEqual({ status: 'stale', reason: 'remote-moved' });
    expect(r.commits).toHaveLength(0);
    expect(parseSyncJson(r.peek(P)!)).toEqual({ a: '1', z: 'x' });
  });

  it('propagates non-409 errors (missing file) untouched', async () => {
    const r = new InMemoryRemote({});
    await expect(run(r, {}, { a: '1' })).rejects.toMatchObject({ status: 404 });
  });

  it('refuses malformed or duplicate-key remote files', async () => {
    const r = new InMemoryRemote({ [P]: '{"a":"1","a":"2"}' });
    await expect(run(r, {}, {})).rejects.toThrow('Duplicate');
    r.externalEdit(P, '{"a": 1}');
    await expect(run(r, {}, {})).rejects.toThrow();
  });

  it('serializes deterministically with sorted keys and a trailing newline', () => {
    expect(serializeSync({ b: '2', a: '1' })).toBe('{\n  "a": "1",\n  "b": "2"\n}\n');
  });

  it('keeps branches separate', async () => {
    const r = new InMemoryRemote({ [P]: file({ a: '1' }) });
    await expect(r.read(P, 'feature')).rejects.toBeInstanceOf(GitHubContentsError);
  });

  it('adapts the real contents client interface without network', async () => {
    const calls: string[] = [];
    const fake = {
      read: async (o: string, rp: string, p: string, b: string) => { calls.push(`r:${o}/${rp}:${p}@${b}`); return { sha: 's'.repeat(1), text: '{}' }; },
      write: async (...a: any[]) => { calls.push(`w:${a[0]}/${a[1]}`); return { fileSha: 'f', commitSha: 'c' }; },
    };
    const remote = contentsRemote(fake as any, 'own', 'repo');
    await remote.read(P, 'main');
    await remote.write(P, 'main', '{}', 'x', 'm');
    expect(calls).toEqual([`r:own/repo:${P}@main`, 'w:own/repo']);
  });
});
