// Tasks: real PostgreSQL + real HTTP API. Run: node scripts/tasks-test.mjs
import { execFileSync, spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { PrismaClient } from '@prisma/client';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PG_PORT = 55441, API_PORT = 3008;
const API = `http://127.0.0.1:${API_PORT}/api`;
const root = process.cwd();
let failures = 0;
// Fail-closed exit: a silent exit before the success path (for example a
// startup await that never settles with an empty event loop) leaves this at 1.
process.exitCode = 1;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : (failures++, 'FAIL')} ${n} ${x}`); };
async function call(path, { token, apiKey, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (apiKey) headers['X-Api-Key'] = apiKey;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-tk-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
let api;
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_tk');
  const url = `postgresql://postgres:postgres@localhost:${PG_PORT}/openlocale_tk`;
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'tk-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`${API}/projects`).then((r) => r.status === 401).catch(() => false);
  }
  if (!up) throw new Error('API did not start');

  const a = (await call('/auth/signup', { method: 'POST', body: { email: 'a@tk.io', password: 'password-a', displayName: 'Alice A' } })).json;
  const b = (await call('/auth/signup', { method: 'POST', body: { email: 'b@tk.io', password: 'password-b', displayName: 'Bob B' } })).json;
  const at = a.accessToken, bt = b.accessToken;
  const proj = (await call('/projects', { token: at, method: 'POST', body: { name: 'TK', slug: 'tk', locales: ['en', 'he'] } })).json;
  const base = `/projects/${proj.id}/tasks`;

  const members = (await call(`/projects/${proj.id}/members`, { token: at })).json;
  check('members endpoint lists team with role', members.length === 1 && members[0].displayName === 'Alice A' && members[0].role === 'OWNER', JSON.stringify(members));

  const t1 = (await call(base, { token: at, method: 'POST', body: { title: 'Translate checkout to Hebrew', dueDate: '2026-11-05', description: 'All cart.* keys' } })).json;
  check('task created with defaults', t1.status === 'OPEN' && t1.creator?.displayName === 'Alice A' && t1.dueDate?.startsWith('2026-11-05'));

  const badTitle = await call(base, { token: at, method: 'POST', body: { title: '   ' } });
  const badDate = await call(base, { token: at, method: 'POST', body: { title: 'x', dueDate: 'not-a-date' } });
  const badStatus = await call(`${base}/${t1.id}`, { token: at, method: 'PATCH', body: { status: 'MAYBE' } });
  check('invalid title/date/status rejected (400)', badTitle.status === 400 && badDate.status === 400 && badStatus.status === 400,
    `${badTitle.status}/${badDate.status}/${badStatus.status}`);

  const beforeInvalidFilters = (await call(base, { token: at })).json;
  for (const value of ['MAYBE', 'open', 'IN PROGRESS', 'null', '0']) {
    const res = await call(`${base}?status=${encodeURIComponent(value)}`, { token: at });
    check(`invalid list status400 ${value}`, res.status === 400, `got ${res.status}`);
  }
  check('repeated list status400', (await call(`${base}?status=OPEN&status=DONE`, { token: at })).status === 400);
  check('invalid list status auth401', (await call(`${base}?status=MAYBE`)).status === 401);
  check('invalid list status nonmember404', (await call(`${base}?status=MAYBE`, { token: bt })).status === 404);
  const emptyStatus = await call(`${base}?status=`, { token: at });
  check('empty list status ignored', emptyStatus.status === 200 && JSON.stringify(emptyStatus.json) === JSON.stringify(beforeInvalidFilters));
  const doneStatus = await call(`${base}?status=DONE`, { token: at });
  check('valid DONE filter empty200', doneStatus.status === 200 && doneStatus.json.length === 0);
  check('invalid status filters leave tasks unchanged', JSON.stringify((await call(base, { token: at })).json) === JSON.stringify(beforeInvalidFilters));

  for (const query of ['assignee=me&assignee=me', 'assignee=me&assignee=other', 'assignee=&assignee=']) {
    const res = await call(`${base}?${query}`, { token: at });
    check(`repeated task assignee400 ${query}`, res.status === 400, `got ${res.status}`);
    check(`repeated task assignee auth401 ${query}`, (await call(`${base}?${query}`)).status === 401);
    check(`repeated task assignee nonmember404 ${query}`, (await call(`${base}?${query}`, { token: bt })).status === 404);
  }
  for (const value of ['', 'other']) {
    const res = await call(`${base}?assignee=${value}`, { token: at });
    check(`single task assignee compatibility ${value || 'empty'}`, res.status === 200 && JSON.stringify(res.json) === JSON.stringify(beforeInvalidFilters));
  }
  check('invalid assignee filters leave tasks unchanged', JSON.stringify((await call(base, { token: at })).json) === JSON.stringify(beforeInvalidFilters));

  const assignOutsider = await call(`${base}/${t1.id}`, { token: at, method: 'PATCH', body: { assigneeId: b.user.id } });
  check('assignee outside team rejected (400)', assignOutsider.status === 400, `got ${assignOutsider.status}`);

  // Fixture: join B to the team
  const prisma = new PrismaClient({ datasources: { db: { url } } });
  await prisma.teamMember.create({ data: { teamId: (await prisma.project.findUnique({ where: { id: proj.id } })).teamId, userId: b.user.id, role: 'MEMBER' } });
  await prisma.$disconnect();

  const assigned = (await call(`${base}/${t1.id}`, { token: at, method: 'PATCH', body: { assigneeId: b.user.id, status: 'IN_PROGRESS' } })).json;
  check('assign teammate + start work', assigned.assignee?.displayName === 'Bob B' && assigned.status === 'IN_PROGRESS');

  const beforeNoop = (await call(`/projects/${proj.id}/activity?action=task.updated`, { token: at })).json.items.length;
  await call(`${base}/${t1.id}`, { token: at, method: 'PATCH', body: { status: 'IN_PROGRESS' } });
  const afterNoop = (await call(`/projects/${proj.id}/activity?action=task.updated`, { token: at })).json.items.length;
  check('no-op update writes no activity row', afterNoop === beforeNoop, `${beforeNoop} -> ${afterNoop}`);

  const unassigned = (await call(`${base}/${t1.id}`, { token: at, method: 'PATCH', body: { assigneeId: null } })).json;
  check('null unassigns', unassigned.assignee === null);

  const open = (await call(`${base}?status=OPEN`, { token: at })).json;
  const inprog = (await call(`${base}?status=IN_PROGRESS`, { token: at })).json;
  check('status filter splits correctly', open.length === 0 && inprog.length === 1 && inprog[0].id === t1.id);

  // Group assignment
  const gr = (await call(`/projects/${proj.id}/groups`, { token: at, method: 'POST', body: { name: 'qa-reviewers', role: 'MEMBER', allowedLocales: [] } })).json;
  const t2 = (await call(base, { token: at, method: 'POST', body: { title: 'Review glossary terms', assigneeGroupId: gr.id } })).json;
  check('task created with group assignee', t2.assigneeGroup?.name === 'qa-reviewers' && t2.assignee === null, JSON.stringify(t2.assigneeGroup));

  const both = await call(base, { token: at, method: 'POST', body: { title: 'x', assigneeId: b.user.id, assigneeGroupId: gr.id } });
  const bothUpd = await call(`${base}/${t2.id}`, { token: at, method: 'PATCH', body: { assigneeId: b.user.id, assigneeGroupId: gr.id } });
  check('member+group together rejected (400)', both.status === 400 && bothUpd.status === 400, `${both.status}/${bothUpd.status}`);

  const foreignGroup = await call(base, { token: at, method: 'POST', body: { title: 'x', assigneeGroupId: '00000000-0000-4000-8000-000000000000' } });
  check('group outside team rejected (400)', foreignGroup.status === 400, `got ${foreignGroup.status}`);

  const toMember = (await call(`${base}/${t2.id}`, { token: at, method: 'PATCH', body: { assigneeId: b.user.id } })).json;
  check('assigning a member clears the group', toMember.assignee?.id === b.user.id && toMember.assigneeGroup === null, JSON.stringify(toMember.assigneeGroup));

  const backToGroup = (await call(`${base}/${t2.id}`, { token: at, method: 'PATCH', body: { assigneeGroupId: gr.id } })).json;
  check('assigning a group clears the member', backToGroup.assigneeGroup?.id === gr.id && backToGroup.assignee === null);

  const listed = (await call(base, { token: at })).json;
  check('list includes group assignee', listed.some((t) => t.id === t2.id && t.assigneeGroup?.name === 'qa-reviewers'));

  const grpUpd = (await call(`/projects/${proj.id}/activity?action=task.updated`, { token: at })).json.items
    .find((e) => e.detail?.changes?.assigneeGroup);
  check('audit records group assignment change', grpUpd?.detail?.changes?.assigneeGroup?.from === 'qa-reviewers' || grpUpd?.detail?.changes?.assigneeGroup?.to === 'qa-reviewers', JSON.stringify(grpUpd?.detail?.changes));

  await call(`${base}/${t2.id}`, { token: at, method: 'DELETE' });

  // assignee=me includes tasks assigned to my groups
  await call(`/projects/${proj.id}/groups/${gr.id}/members/${b.user.id}`, { token: at, method: 'PUT' });
  const t3 = (await call(base, { token: at, method: 'POST', body: { title: 'Group task for reviewers', assigneeGroupId: gr.id } })).json;
  const t4 = (await call(base, { token: at, method: 'POST', body: { title: 'Alice solo task', assigneeId: a.user.id } })).json;
  const t5 = (await call(base, { token: at, method: 'POST', body: { title: 'Unassigned task' } })).json;

  const bobMine = (await call(`${base}?assignee=me`, { token: bt })).json;
  check('mine includes group-assigned tasks', bobMine.some((t) => t.id === t3.id), JSON.stringify(bobMine.map((t) => t.title)));
  check('mine excludes others\' tasks and unassigned', !bobMine.some((t) => t.id === t4.id) && !bobMine.some((t) => t.id === t5.id));

  const aliceMine = (await call(`${base}?assignee=me`, { token: at })).json;
  check('owner mine shows direct assignment only', aliceMine.some((t) => t.id === t4.id) && !aliceMine.some((t) => t.id === t3.id) && !aliceMine.some((t) => t.id === t5.id));

  const bobMineOpen = (await call(`${base}?assignee=me&status=OPEN`, { token: bt })).json;
  check('mine composes with status filter', bobMineOpen.some((t) => t.id === t3.id));

  // Live membership changes take effect on the next query, same token.
  await call(`/projects/${proj.id}/groups/${gr.id}/members/${b.user.id}`, { token: at, method: 'DELETE' });
  const bobAfterLeave = (await call(`${base}?assignee=me`, { token: bt })).json;
  check('leaving the group removes the task from mine immediately', !bobAfterLeave.some((t) => t.id === t3.id), JSON.stringify(bobAfterLeave.map((t) => t.title)));
  await call(`/projects/${proj.id}/groups/${gr.id}/members/${b.user.id}`, { token: at, method: 'PUT' });
  const bobAfterRejoin = (await call(`${base}?assignee=me`, { token: bt })).json;
  check('rejoining the group restores the task to mine immediately', bobAfterRejoin.some((t) => t.id === t3.id));

  for (const id of [t3.id, t4.id, t5.id]) await call(`${base}/${id}`, { token: at, method: 'DELETE' });

  // Task chaining
  const chainA = (await call(base, { token: at, method: 'POST', body: { title: 'Source copy review' } })).json;
  const chainB = (await call(base, { token: at, method: 'POST', body: { title: 'Translate reviewed keys', dependsOnId: chainA.id } })).json;
  check('chained task created with predecessor', chainB.dependsOn?.id === chainA.id && chainB.dependsOn?.status === 'OPEN', JSON.stringify(chainB.dependsOn));

  const startBlocked = await call(`${base}/${chainB.id}`, { token: at, method: 'PATCH', body: { status: 'IN_PROGRESS' } });
  check('starting a blocked chain task rejected (400)', startBlocked.status === 400, `got ${startBlocked.status}`);

  await call(`${base}/${chainA.id}`, { token: at, method: 'PATCH', body: { status: 'DONE' } });
  const startOk = await call(`${base}/${chainB.id}`, { token: at, method: 'PATCH', body: { status: 'IN_PROGRESS' } });
  check('starting works once predecessor is done', startOk.status === 200, `got ${startOk.status}`);

  const cycle = await call(`${base}/${chainA.id}`, { token: at, method: 'PATCH', body: { dependsOnId: chainB.id } });
  const selfDep = await call(`${base}/${chainA.id}`, { token: at, method: 'PATCH', body: { dependsOnId: chainA.id } });
  check('cycle and self-dependency rejected (400)', cycle.status === 400 && selfDep.status === 400, `${cycle.status}/${selfDep.status}`);

  const foreignDep = await call(base, { token: at, method: 'POST', body: { title: 'x', dependsOnId: '00000000-0000-4000-8000-000000000000' } });
  check('dependency outside project rejected (400)', foreignDep.status === 400, `got ${foreignDep.status}`);

  const chainC = (await call(base, { token: at, method: 'POST', body: { title: 'Proofread translations', dependsOnId: chainB.id } })).json;
  // Exercise dependency updates both ways so the audit trail has update events.
  await call(`${base}/${chainC.id}`, { token: at, method: 'PATCH', body: { dependsOnId: chainA.id } });
  await call(`${base}/${chainC.id}`, { token: at, method: 'PATCH', body: { dependsOnId: chainB.id } });

  // Enforcement at every entry path
  const smuggle = (await call(base, { token: at, method: 'POST', body: { title: 'Status smuggle', status: 'IN_PROGRESS', dependsOnId: chainB.id } })).json;
  check('create cannot smuggle a status (stays OPEN)', smuggle.status === 'OPEN', smuggle.status);

  const chainD = (await call(base, { token: at, method: 'POST', body: { title: 'Jump straight to done', dependsOnId: chainB.id } })).json;
  const jumpDone = await call(`${base}/${chainD.id}`, { token: at, method: 'PATCH', body: { status: 'DONE' } });
  const jumpStart = await call(`${base}/${chainD.id}`, { token: at, method: 'PATCH', body: { status: 'IN_PROGRESS' } });
  check('OPEN->DONE bypass rejected while predecessor unfinished (400)', jumpDone.status === 400 && jumpStart.status === 400, `${jumpDone.status}/${jumpStart.status}`);

  const chainE = (await call(base, { token: at, method: 'POST', body: { title: 'Unrelated open task' } })).json;
  const attachBad = await call(`${base}/${chainB.id}`, { token: at, method: 'PATCH', body: { dependsOnId: chainE.id } });
  check('attaching an unfinished predecessor to a running task rejected (400)', attachBad.status === 400, `got ${attachBad.status}`);
  const attachOk = await call(`${base}/${chainB.id}`, { token: at, method: 'PATCH', body: { dependsOnId: chainA.id } });
  check('attaching a done predecessor to a running task allowed', attachOk.status === 200, `got ${attachOk.status}`);

  await call(`${base}/${chainB.id}`, { token: at, method: 'DELETE' });
  const chainCAfter = (await call(base, { token: at })).json.find((t) => t.id === chainC.id);
  check('deleting predecessor clears the link', chainCAfter && chainCAfter.dependsOn === null, JSON.stringify(chainCAfter?.dependsOn));

  const depUpd = (await call(`/projects/${proj.id}/activity?action=task.updated`, { token: at })).json.items
    .find((e) => e.detail?.changes?.dependsOn);
  check('audit records dependency changes by title', depUpd?.detail?.changes?.dependsOn?.to === 'Translate reviewed keys', JSON.stringify(depUpd?.detail?.changes));

  // Concurrent opposing dependency writes must not both succeed (cycle).
  const p1 = (await call(base, { token: at, method: 'POST', body: { title: 'Race one' } })).json;
  const p2 = (await call(base, { token: at, method: 'POST', body: { title: 'Race two' } })).json;
  const raceAttempts = await Promise.all([
    call(`${base}/${p1.id}`, { token: at, method: 'PATCH', body: { dependsOnId: p2.id } }),
    call(`${base}/${p2.id}`, { token: at, method: 'PATCH', body: { dependsOnId: p1.id } }),
  ]);
  const raceWins = raceAttempts.filter((r) => r.status === 200).length;
  check('simultaneous cycle creation: exactly one write wins', raceWins === 1 && raceAttempts.some((r) => r.status === 400), raceAttempts.map((r) => r.status).join('/'));
  const finalTasks = (await call(base, { token: at })).json;
  const depOf = Object.fromEntries(finalTasks.map((t) => [t.id, t.dependsOn?.id ?? null]));
  let acyclic = true;
  for (const start of [p1.id, p2.id]) {
    const seen = new Set(); let c = start;
    while (c) { if (seen.has(c)) { acyclic = false; break; } seen.add(c); c = depOf[c]; }
  }
  check('graph is acyclic after the race', acyclic);
  for (const id of [p1.id, p2.id]) await call(`${base}/${id}`, { token: at, method: 'DELETE' });

  for (const id of [chainA.id, chainC.id, chainD.id, chainE.id, smuggle.id]) await call(`${base}/${id}`, { token: at, method: 'DELETE' });

  // Task key locks
  const k1 = (await call(`/projects/${proj.id}/keys`, { token: at, method: 'POST', body: { name: 'cart.checkout' } })).json;
  const lockTask = (await call(base, { token: at, method: 'POST', body: { title: 'Lock cart keys', lockKeys: true, keyIds: [k1.id], assigneeId: a.user.id } })).json;
  check('task created with key lock', lockTask.lockKeys === true && lockTask.keys?.[0]?.key?.name === 'cart.checkout', JSON.stringify(lockTask.keys));

  const linkedCreates=(await call(`/projects/${proj.id}/activity?action=task.created&limit=100`,{token:at})).json.items.filter(e=>e.detail?.title==='Lock cart keys');
  check('linked-key task creation records exactly one creation audit',linkedCreates.length===1&&linkedCreates[0].actorId===a.user.id);
  const auditDb=new PrismaClient({datasources:{db:{url}}});
  try {
    await auditDb.$executeRawUnsafe(`CREATE FUNCTION reject_task_link_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'fixture task link failure'; END $$`);
    await auditDb.$executeRawUnsafe(`CREATE TRIGGER reject_task_link_fixture BEFORE INSERT ON "task_keys" FOR EACH ROW EXECUTE FUNCTION reject_task_link_fixture()`);
    const rejected=await call(base,{token:at,method:'POST',body:{title:'Rollback linked task',keyIds:[k1.id]}});
    check('task key-link failure rolls back task and earlier creation audit',rejected.status===500&&await auditDb.task.count({where:{projectId:proj.id,title:'Rollback linked task'}})===0&&await auditDb.activityEvent.count({where:{projectId:proj.id,action:'task.created',detail:{path:['title'],equals:'Rollback linked task'}}})===0);
  } finally {
    await auditDb.$executeRawUnsafe('DROP TRIGGER IF EXISTS reject_task_link_fixture ON "task_keys"');
    await auditDb.$executeRawUnsafe('DROP FUNCTION IF EXISTS reject_task_link_fixture()');
    await auditDb.$disconnect();
  }
  const auditFailureDb=new PrismaClient({datasources:{db:{url}}});
  try {
    await auditFailureDb.$executeRawUnsafe(`CREATE FUNCTION reject_task_audit_fixture() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW.action = 'task.created' THEN RAISE EXCEPTION 'fixture audit failure'; END IF; RETURN NEW; END $$`);
    await auditFailureDb.$executeRawUnsafe(`CREATE TRIGGER reject_task_audit_fixture BEFORE INSERT ON "activity_events" FOR EACH ROW EXECUTE FUNCTION reject_task_audit_fixture()`);
    for(const keyed of [false,true]) {
      const title=keyed?'Audit failure keyed':'Audit failure ordinary';
      const rejected=await call(base,{token:at,method:'POST',body:{title,...(keyed?{keyIds:[k1.id]}:{})}});
      check(`creation audit failure rolls back ${keyed?'keyed':'ordinary'} task without orphan links`,rejected.status===500&&await auditFailureDb.task.count({where:{projectId:proj.id,title}})===0&&await auditFailureDb.taskKey.count({where:{task:{projectId:proj.id,title}}})===0&&await auditFailureDb.activityEvent.count({where:{projectId:proj.id,action:'task.created',detail:{path:['title'],equals:title}}})===0);
    }
    await auditFailureDb.$executeRawUnsafe('DROP TRIGGER reject_task_audit_fixture ON "activity_events"');
    const recovered=await call(base,{token:at,method:'POST',body:{title:'Audit recovery keyed',keyIds:[k1.id]}});
    check('keyed creation recovers with one task link and audit after failed audit is removed',recovered.status===201&&await auditFailureDb.task.count({where:{projectId:proj.id,title:'Audit recovery keyed'}})===1&&await auditFailureDb.taskKey.count({where:{taskId:recovered.json.id}})===1&&await auditFailureDb.activityEvent.count({where:{projectId:proj.id,action:'task.created',detail:{path:['title'],equals:'Audit recovery keyed'}}})===1);
    await call(`${base}/${recovered.json.id}`,{token:at,method:'DELETE'});
  } finally {
    await auditFailureDb.$executeRawUnsafe('DROP TRIGGER IF EXISTS reject_task_audit_fixture ON "activity_events"');
    await auditFailureDb.$executeRawUnsafe('DROP FUNCTION IF EXISTS reject_task_audit_fixture()');
    await auditFailureDb.$disconnect();
  }
  const bobUpsert = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'bob value' } });
  check('non-assignee member edit of a locked key rejected (403)', bobUpsert.status === 403 && String(bobUpsert.json?.message ?? '').includes('Lock cart keys'), `${bobUpsert.status} ${JSON.stringify(bobUpsert.json?.message)}`);

  const aliceUpsert = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'alice value' } });
  check('direct assignee can edit a locked key', aliceUpsert.status === 200 || aliceUpsert.status === 201, `got ${aliceUpsert.status}`);

  const bobStatus = await call(`/projects/${proj.id}/keys/${k1.id}/translations/he/status`, { token: bt, method: 'PATCH', body: { status: 'REVIEWED' } });
  check('non-assignee status change on a locked key rejected (403)', bobStatus.status === 403, `got ${bobStatus.status}`);

  const bobBulk = await call(`/projects/${proj.id}/review/bulk-status`, { token: bt, method: 'POST', body: { locale: 'he', status: 'REVIEWED' } });
  check('bulk status on a locked key rejected (403)', bobBulk.status === 403, `got ${bobBulk.status}`);
  // Rollback proof: the row must still sit at UNVERIFIED, so a dry-run
  // preview for the same move still matches it (0 would mean it committed).
  const probe = (await call(`/projects/${proj.id}/review/bulk-status`, { token: at, method: 'POST', body: { locale: 'he', status: 'REVIEWED', keyIds: [k1.id], dryRun: true } })).json;
  check('bulk rejection rolled back (key untouched)', probe.matched === 1, `matched ${probe.matched}`);

  // Group-member path: assign the lock task to the reviewers group (Bob is in it).
  await call(`${base}/${lockTask.id}`, { token: at, method: 'PATCH', body: { assigneeGroupId: gr.id } });
  const bobGroupEdit = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'bob via group' } });
  check('assignee group member can edit a locked key', bobGroupEdit.status === 200, `got ${bobGroupEdit.status}`);

  await call(`/projects/${proj.id}/groups/${gr.id}/members/${b.user.id}`, { token: at, method: 'DELETE' });
  const bobOutEdit = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'bob out of group' } });
  check('leaving the group revokes lock access immediately (403)', bobOutEdit.status === 403, `got ${bobOutEdit.status}`);

  // Admin override: Alice is OWNER and no longer the assignee.
  const aliceOverride = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'alice override' } });
  check('team owner can edit a locked key (override)', aliceOverride.status === 200, `got ${aliceOverride.status}`);
  await call(`/projects/${proj.id}/groups/${gr.id}/members/${b.user.id}`, { token: at, method: 'PUT' });
  // Back to a direct Alice assignment so Bob is a plain member again.
  await call(`${base}/${lockTask.id}`, { token: at, method: 'PATCH', body: { assigneeId: a.user.id } });

  // Replacement semantics + audit
  await call(`${base}/${lockTask.id}`, { token: at, method: 'PATCH', body: { keyIds: [] } });
  const bobUnlocked = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'bob unlocked' } });
  check('emptying the locked key set unlocks edits', bobUnlocked.status === 200, `got ${bobUnlocked.status}`);
  const relockPatch = await call(`${base}/${lockTask.id}`, { token: at, method: 'PATCH', body: { keyIds: [k1.id] } });
  check('relock patch accepted', relockPatch.status === 200, `got ${relockPatch.status} ${JSON.stringify(relockPatch.json).slice(0, 200)}`);
  const bobRelocked = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'bob relocked' } });
  check('re-adding the key re-locks edits (403)', bobRelocked.status === 403, `got ${bobRelocked.status}`);
  const lockAudit = (await call(`/projects/${proj.id}/activity?action=task.updated`, { token: at })).json.items
    .find((e) => e.detail?.changes?.lockedKeys);
  check('audit records locked key set changes', !!lockAudit, 'no lockedKeys change event');

  // DONE unlocks; reopening re-locks.
  await call(`${base}/${lockTask.id}`, { token: at, method: 'PATCH', body: { status: 'DONE' } });
  const bobAfterDone = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'bob after done' } });
  check('DONE task releases the lock', bobAfterDone.status === 200, `got ${bobAfterDone.status}`);
  await call(`${base}/${lockTask.id}`, { token: at, method: 'PATCH', body: { status: 'OPEN' } });
  const bobAfterReopen = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'bob after reopen' } });
  check('reopening the task re-applies the lock (403)', bobAfterReopen.status === 403, `got ${bobAfterReopen.status}`);

  // Cross-project key reference rejected.
  const proj2 = (await call('/projects', { token: at, method: 'POST', body: { name: 'TK2', slug: 'tk2', locales: ['en'] } })).json;
  const k2 = (await call(`/projects/${proj2.id}/keys`, { token: at, method: 'POST', body: { name: 'other.key' } })).json;
  const foreignKey = await call(base, { token: at, method: 'POST', body: { title: 'x', keyIds: [k2.id] } });
  check('locking a key from another project rejected (400)', foreignKey.status === 400, `got ${foreignKey.status}`);

  await call(`${base}/${lockTask.id}`, { token: at, method: 'DELETE' });
  const bobAfterDelete = await call(`/projects/${proj.id}/keys/${k1.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'bob after delete' } });
  check('deleting the task releases the lock', bobAfterDelete.status === 200, `got ${bobAfterDelete.status}`);

  // Lock coverage across the other writers
  const k3 = (await call(`/projects/${proj.id}/keys`, { token: at, method: 'POST', body: { name: 'mt.target' } })).json;
  // MT fills only keys with a base-locale source: give it one first.
  await call(`/projects/${proj.id}/keys/${k3.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'Source text' } });
  const lock2 = (await call(base, { token: at, method: 'POST', body: { title: 'Lock mt target', lockKeys: true, keyIds: [k3.id], assigneeId: a.user.id } })).json;

  const provider = (await call(`/projects/${proj.id}/mt/providers`, { token: at, method: 'POST', body: { name: 'Pseudo', type: 'pseudo' } })).json;
  const bobMt = await call(`/projects/${proj.id}/mt/pretranslate`, { token: bt, method: 'POST', body: { providerId: provider.id, locale: 'he' } });
  check('MT pre-translate over a locked key rejected (403)', bobMt.status === 403, `got ${bobMt.status}`);
  const aliceMt = await call(`/projects/${proj.id}/mt/pretranslate`, { token: at, method: 'POST', body: { providerId: provider.id, locale: 'he' } });
  check('assignee MT pre-translate allowed', aliceMt.status === 200 || aliceMt.status === 201, `got ${aliceMt.status}`);

  // Import is intentionally per-key: the locked key fails, others import.
  const k4 = (await call(`/projects/${proj.id}/keys`, { token: at, method: 'POST', body: { name: 'import.free' } })).json;
  const bobImport = await call(`/projects/${proj.id}/import/he`, { token: bt, method: 'POST', body: { entries: { 'mt.target': 'bob import', 'import.free': 'free value' } } });
  const freeKey = (await call(`/projects/${proj.id}/keys?search=import.free`, { token: at })).json;
  const freeHe = freeKey[0]?.translations?.find((t) => t.localeCode === 'he')?.value ?? '';
  const lockedAfterImport = (await call(`/projects/${proj.id}/keys/${k3.id}/translations/he/history`, { token: at })).json;
  check('import accepted with per-key failure for the locked key', bobImport.status === 200 || bobImport.status === 201, `got ${bobImport.status}`);
  check('locked key unchanged by import, free key imported',
    !lockedAfterImport.some((h) => h.value === 'bob import') && freeHe === 'free value',
    `history=${lockedAfterImport.length} freeHe=${freeHe}`);

  const bobDelKey = await call(`/projects/${proj.id}/keys/${k3.id}`, { token: bt, method: 'DELETE' });
  check('plain member cannot delete a locked key (403)', bobDelKey.status === 403, `got ${bobDelKey.status}`);
  const aliceDelKey = await call(`/projects/${proj.id}/keys/${k3.id}`, { token: at, method: 'DELETE' });
  check('assignee/admin can delete a locked key', aliceDelKey.status === 200, `got ${aliceDelKey.status}`);

  // Serialization, both orderings: a lock created concurrently with a write
  // either denies the write (403) or commits after it - never missed after
  // both settle. Pre-existing-lock denial is covered by the checks above.
  const k5 = (await call(`/projects/${proj.id}/keys`, { token: at, method: 'POST', body: { name: 'race.key' } })).json;
  let raceLockId;
  const [raceLock, raceWrite] = await Promise.all([
    call(base, { token: at, method: 'POST', body: { title: 'Race lock', lockKeys: true, keyIds: [k5.id] } }),
    call(`/projects/${proj.id}/keys/${k5.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'race write' } }),
  ]);
  check('lock-vs-write race: write is denied or commits before the lock', [200, 201, 403].includes(raceWrite.status) && (raceLock.status === 200 || raceLock.status === 201), `write=${raceWrite.status} lock=${raceLock.status}`);
  const afterRace = await call(`/projects/${proj.id}/keys/${k5.id}/translations`, { token: bt, method: 'PUT', body: { locale: 'he', value: 'post settle' } });
  check('after both settle the lock is effective (403)', afterRace.status === 403, `got ${afterRace.status}`);
  raceLockId = raceLock.json?.id;

  for (const id of [lock2.id, raceLockId].filter(Boolean)) await call(`${base}/${id}`, { token: at, method: 'DELETE' });

  const ro = (await call('/auth/tokens', { token: at, method: 'POST', body: { name: 'ro', scopes: ['read'] } })).json;
  const roRead = await call(base, { apiKey: ro.token });
  const roWrite = await call(base, { apiKey: ro.token, method: 'POST', body: { title: 'x' } });
  check('read-only token: list 200 / create 403', roRead.status === 200 && roWrite.status === 403, `${roRead.status}/${roWrite.status}`);

  const cross = await call(base, { token: bt === at ? '' : bt });
  const crossCreate = await call(base, { token: (await call('/auth/signup', { method: 'POST', body: { email: 'c@tk.io', password: 'password-c', displayName: 'Cat C' } })).json.accessToken, method: 'POST', body: { title: 'x' } });
  check('cross-team create denied (404)', crossCreate.status === 404, `got ${crossCreate.status}`);

  const done = (await call(`${base}/${t1.id}`, { token: bt, method: 'PATCH', body: { status: 'DONE' } })).json;
  check('assignee team member can mark done', done.status === 'DONE');

  const del = await call(`${base}/${t1.id}`, { token: at, method: 'DELETE' });
  check('delete works', del.status === 200);
  const after = (await call(base, { token: at })).json;
  check('deleted task gone', after.length === 0);

  // Group deletion: assigned tasks are SET NULL and each gets an audit row
  // (0041 limit): the feed must show the per-task change, not only the
  // group.deleted event. Own throwaway group + task; cleaned up after.
  const g2 = (await call(`/projects/${proj.id}/groups`, { token: at, method: 'POST', body: { name: 'del-audit', role: 'MEMBER', allowedLocales: [] } })).json;
  const gt = (await call(base, { token: at, method: 'POST', body: { title: 'Group assigned task', assigneeGroupId: g2.id } })).json;
  const gdel = await call(`/projects/${proj.id}/groups/${g2.id}`, { token: at, method: 'DELETE' });
  check('group delete accepted', gdel.status === 200, `got ${gdel.status}`);
  const gtAfter = (await call(base, { token: at })).json.find((t) => t.id === gt.id);
  check('deleted group unassigns its tasks (SET NULL)', !!gtAfter && gtAfter.assigneeGroup === null, JSON.stringify(gtAfter?.assigneeGroup));
  const unassignAudit = (await call(`/projects/${proj.id}/activity?action=task.updated`, { token: at })).json.items
    .find((e) => e.detail?.title === 'Group assigned task' && e.detail?.changes?.assigneeGroup);
  check('group delete audits per-task unassignment', unassignAudit?.detail?.changes?.assigneeGroup?.from === 'del-audit' && unassignAudit?.detail?.changes?.assigneeGroup?.to === null, JSON.stringify(unassignAudit?.detail?.changes));
  const gdelAudit = (await call(`/projects/${proj.id}/activity?action=group.deleted`, { token: at })).json.items
    .find((e) => e.detail?.name === 'del-audit');
  check('group.deleted detail counts unassigned tasks', gdelAudit?.detail?.tasksUnassigned === 1 && gdelAudit?.detail?.tasksAudited === 1, JSON.stringify(gdelAudit?.detail));
  await call(`${base}/${gt.id}`, { token: at, method: 'DELETE' });

  // Assignment-vs-delete race: serialized by the task-assignment advisory
  // pair. Both orderings must settle consistently: either the assignment
  // 400s on the gone group, or it committed first and the delete's
  // RETURNING set unassigned + audited it.
  const g3 = (await call(`/projects/${proj.id}/groups`, { token: at, method: 'POST', body: { name: 'race-grp', role: 'MEMBER', allowedLocales: [] } })).json;
  const rt = (await call(base, { token: at, method: 'POST', body: { title: 'Race assign task' } })).json;
  const [assignRes, delRes] = await Promise.all([
    call(`${base}/${rt.id}`, { token: at, method: 'PATCH', body: { assigneeGroupId: g3.id } }),
    call(`/projects/${proj.id}/groups/${g3.id}`, { token: at, method: 'DELETE' }),
  ]);
  const rtAfter = (await call(base, { token: at })).json.find((t) => t.id === rt.id);
  const raceAudit = (await call(`/projects/${proj.id}/activity?action=task.updated&limit=100`, { token: at })).json.items
    .find((e) => e.detail?.title === 'Race assign task' && e.detail?.changes?.assigneeGroup);
  check('assignment-vs-delete race settles consistently',
    [200, 409].includes(assignRes.status) && delRes.status === 200 && !!rtAfter && rtAfter.assigneeGroup === null
      && (assignRes.status !== 200 || (raceAudit?.detail?.changes?.assigneeGroup?.from === 'race-grp' && raceAudit?.detail?.changes?.assigneeGroup?.to === null)),
    `assign=${assignRes.status} del=${delRes.status} after=${JSON.stringify(rtAfter?.assigneeGroup)} audit=${!!raceAudit}`);
  await call(`${base}/${rt.id}`, { token: at, method: 'DELETE' });

  // Deterministic race-loser: a raw transaction holds the exclusive
  // assignment lock and deletes the group (the app cannot open this window
  // through the API alone); the blocked PATCH must surface a clean 409,
  // never a 500, and the task must end unassigned.
  const g5 = (await call(`/projects/${proj.id}/groups`, { token: at, method: 'POST', body: { name: 'race409-grp', role: 'MEMBER', allowedLocales: [] } })).json;
  const t409 = (await call(base, { token: at, method: 'POST', body: { title: 'Race loser task' } })).json;
  const raw = new PrismaClient({ datasources: { db: { url } } });
  let lockHeld;
  const held = new Promise((r) => { lockHeld = r; });
  const blockerTx = raw.$transaction(async (tx) => {
    await tx.$executeRawUnsafe(`SELECT pg_advisory_xact_lock(hashtext('${proj.id}::task-assignment')::bigint)`);
    await tx.$executeRawUnsafe(`DELETE FROM "groups" WHERE id = '${g5.id}'::uuid`);
    lockHeld();
    await new Promise((r) => setTimeout(r, 2500));
  });
  await held;
  const loser = await call(`${base}/${t409.id}`, { token: at, method: 'PATCH', body: { assigneeGroupId: g5.id } });
  await blockerTx;
  check('race loser gets a clean 409, never a 500',
    loser.status === 409 && /deleted concurrently/i.test(JSON.stringify(loser.json)),
    `status=${loser.status} body=${JSON.stringify(loser.json)?.slice(0, 120)}`);
  const loserAfter = (await call(base, { token: at })).json.find((t) => t.id === t409.id);
  check('race loser task ends unassigned', !!loserAfter && loserAfter.assigneeGroup === null);
  await raw.$disconnect();
  await call(`${base}/${t409.id}`, { token: at, method: 'DELETE' });

  // Capped audit disclosure: 51 assigned tasks - exact total reported,
  // audit rows capped at 50, and every task actually unassigned.
  const g4 = (await call(`/projects/${proj.id}/groups`, { token: at, method: 'POST', body: { name: 'cap-grp', role: 'MEMBER', allowedLocales: [] } })).json;
  const capTaskIds = [];
  for (let i = 0; i < 51; i++) {
    const ct = (await call(base, { token: at, method: 'POST', body: { title: `Cap task ${i}`, assigneeGroupId: g4.id } })).json;
    capTaskIds.push(ct.id);
  }
  await call(`/projects/${proj.id}/groups/${g4.id}`, { token: at, method: 'DELETE' });
  const capAudit = (await call(`/projects/${proj.id}/activity?action=group.deleted`, { token: at })).json.items
    .find((e) => e.detail?.name === 'cap-grp');
  const perTaskAudits = (await call(`/projects/${proj.id}/activity?action=task.updated&limit=100`, { token: at })).json.items
    .filter((e) => e.detail?.changes?.assigneeGroup?.from === 'cap-grp');
  check('cap: >50 unassigned discloses exact total with capped audit count',
    capAudit?.detail?.tasksUnassigned === 51 && capAudit?.detail?.tasksAudited === 50 && perTaskAudits.length === 50,
    `detail=${JSON.stringify(capAudit?.detail)} rows=${perTaskAudits.length}`);
  const capAfter = (await call(base, { token: at })).json;
  check('cap: every one of the 51 tasks actually unassigned',
    capTaskIds.every((id) => capAfter.find((t) => t.id === id)?.assigneeGroup === null));
  for (const id of capTaskIds) await call(`${base}/${id}`, { token: at, method: 'DELETE' });

  // Filter per action: the cap test above adds >100 events, so the
  // unfiltered first page no longer holds every action type.
  const hasAction = async (action) =>
    (await call(`/projects/${proj.id}/activity?action=${action}&limit=1`, { token: at })).json.items.length > 0;
  check('activity has task.created/updated/deleted',
    (await hasAction('task.created')) && (await hasAction('task.updated')) && (await hasAction('task.deleted')));
  const upd = (await call(`/projects/${proj.id}/activity?action=task.updated&limit=100`, { token: at })).json.items[0];
  check('update event names what changed', !!upd?.detail?.changes, JSON.stringify(upd?.detail));
} catch (err) {
  // embedded-postgres can reject with `undefined` when the postmaster dies at
  // startup; through an async finally that exception exits 0 SILENTLY. Catch
  // and exit deterministically instead.
  console.error('SUITE INCOMPLETE:', err);
  process.exit(1);
} finally {
  api?.kill('SIGTERM');
  await pg.stop().catch(() => {});
  rmSync(dataDir, { recursive: true, force: true });
}
if (failures > 0) { console.log(`${failures} FAILURES`); process.exit(1); }
console.log('All tasks checks passed');
process.exitCode = 0;
