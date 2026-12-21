// QA checks: real PostgreSQL + real HTTP API. Run: node scripts/qa-test.mjs
import { execFileSync, spawn } from 'node:child_process';
import EmbeddedPostgres from 'embedded-postgres';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const PG_PORT = 55445, API_PORT = 3012;
const API = `http://127.0.0.1:${API_PORT}/api`;
const root = process.cwd();
let failures = 0;
// Fail-closed exit: a silent exit before the success path (for example a
// startup await that never settles with an empty event loop) leaves this at 1.
process.exitCode = 1;
const check = (n, c, x = '') => { console.log(`${c ? 'PASS' : (failures++, 'FAIL')} ${n} ${x}`); };
async function call(path, { token, method = 'GET', body } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API}${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, json: await res.json().catch(() => null) };
}

const dataDir = mkdtempSync(join(tmpdir(), 'ol-pg-qa-'));
const pg = new EmbeddedPostgres({ databaseDir: dataDir, user: 'postgres', password: 'postgres', port: PG_PORT, persistent: false });
let api;
try {
  await pg.initialise(); await pg.start(); await pg.createDatabase('openlocale_qa');
  const url = `postgresql://postgres:postgres@localhost:${PG_PORT}/openlocale_qa`;
  execFileSync(join(root, 'node_modules', '.bin', 'prisma'), ['migrate', 'deploy'], {
    env: { ...process.env, DATABASE_URL: url }, stdio: 'pipe' });
  api = spawn(process.execPath, [join(root, 'dist', 'apps', 'api', 'main.js')], {
    env: { ...process.env, DATABASE_URL: url, JWT_SECRET: 'qa-secret', PORT: String(API_PORT) }, stdio: 'pipe' });
  let up = false;
  for (let i = 0; i < 60 && !up; i++) {
    await new Promise((r) => setTimeout(r, 500));
    up = await fetch(`${API}/projects`).then((r) => r.status === 401).catch(() => false);
  }
  if (!up) throw new Error('API did not start');

  const a = (await call('/auth/signup', { method: 'POST', body: { email: 'a@qa.io', password: 'password-a', displayName: 'Alice A' } })).json;
  const b = (await call('/auth/signup', { method: 'POST', body: { email: 'b@qa.io', password: 'password-b', displayName: 'Bob B' } })).json;
  const at = a.accessToken, bt = b.accessToken;
  const proj = (await call('/projects', { token: at, method: 'POST', body: { name: 'QA', slug: 'qa', locales: ['en', 'he', 'de'] } })).json;
  const P = `/projects/${proj.id}`;

  // k1: untranslated in he+de; k2: placeholder mismatch; k3: maxLength; k4: clean
  const k1 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.untranslated' } })).json;
  await call(`${P}/keys/${k1.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'Hello world' } });

  const k2 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.placeholder' } })).json;
  await call(`${P}/keys/${k2.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'Welcome {name}, you have %d messages' } });
  await call(`${P}/keys/${k2.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'שלום, יש לך הודעות' } });
  await call(`${P}/keys/${k2.id}/translations`, { token: at, method: 'PUT', body: { locale: 'de', value: 'Willkommen {name}, %d Nachrichten' } });

  const k3 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.long', maxLength: 10 } })).json;
  await call(`${P}/keys/${k3.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'Short' } });
  await call(`${P}/keys/${k3.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'תרגום ארוך מדי לגמרי' } });

  const k4 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.clean', maxLength: 50 } })).json;
  await call(`${P}/keys/${k4.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'Pay {total}' } });
  await call(`${P}/keys/${k4.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'שלם {total}' } });
  await call(`${P}/keys/${k4.id}/translations`, { token: at, method: 'PUT', body: { locale: 'de', value: '{total} zahlen' } });

  // k5: empty base - no untranslated flags expected
  const k5 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.emptybase' } })).json;

  const allRes = await call(`${P}/qa`, { token: at });
  if (allRes.status !== 200) { console.log('QA endpoint status', allRes.status, JSON.stringify(allRes.json)); }
  const all = allRes.json ?? { issues: [] };
  const types = (k) => all.issues.filter((i) => i.key === k).map((i) => `${i.locale}:${i.type}`).sort();
  check('untranslated flagged per missing target', JSON.stringify(types('k.untranslated')) === JSON.stringify(['de:untranslated', 'he:untranslated']), JSON.stringify(types('k.untranslated')));
  check('placeholder mismatch only in he', JSON.stringify(types('k.placeholder')) === JSON.stringify(['he:placeholder_mismatch']), JSON.stringify(types('k.placeholder')));
  check('maxLength flagged in he, de still untranslated', JSON.stringify(types('k.long')) === JSON.stringify(['de:untranslated', 'he:max_length']), JSON.stringify(types('k.long')));
  check('clean key has no issues', types('k.clean').length === 0);
  check('empty base not flagged untranslated', types('k.emptybase').length === 0);

  const heOnly = (await call(`${P}/qa?locale=he`, { token: at })).json;
  check('locale filter narrows results', heOnly.issues.every((i) => i.locale === 'he') && heOnly.issues.length === 3, String(heOnly.issues.length));

  for (const query of ['locale=he&locale=de', 'locale=he&locale=he', 'branch=main&branch=main', 'branch=main&branch=other']) {
    const res = await call(`${P}/qa?${query}`, { token: at });
    check(`repeated QA filter400 ${query}`, res.status === 400, `got ${res.status}`);
    check(`repeated QA filter auth401 ${query}`, (await call(`${P}/qa?${query}`)).status === 401);
    check(`repeated QA filter nonmember404 ${query}`, (await call(`${P}/qa?${query}`, { token: bt })).status === 404);
  }
  for (const query of ['locale=', 'branch=', 'branch=main']) {
    const res = await call(`${P}/qa?${query}`, { token: at });
    check(`QA default compatibility ${query}`, res.status === 200 && JSON.stringify(res.json) === JSON.stringify(all));
  }
  check('unknown QA branch remains404', (await call(`${P}/qa?branch=missing-qa-branch`, { token: at })).status === 404);
  check('invalid QA queries leave issues unchanged', JSON.stringify((await call(`${P}/qa`, { token: at })).json) === JSON.stringify(all));

  const badLocale = (await call(`${P}/qa?locale=fr`, { token: at })).json;
  check('non-project locale yields empty', badLocale.issues.length === 0);

  const cross = await call(`${P}/qa`, { token: bt });
  check('cross-team QA denied (404)', cross.status === 404, String(cross.status));

  const detail = all.issues.find((i) => i.key === 'k.placeholder' && i.locale === 'he');
  check('mismatch detail lists both placeholder sets', !!detail && detail.detail.includes('{name}') && detail.detail.includes('%d'), detail?.detail);

  // Plural keys (slice 9): QA runs per category form, anchored on the
  // source form set - not on the plain value (the "other" form) alone.
  const k6 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.plural', maxLength: 40, isPlural: true } })).json;
  const k6put = await call(`${P}/keys/${k6.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: '%d apples', pluralForms: { one: '%d apple', other: '%d apples' } } });
  check('plural: source forms PUT accepted', k6put.status === 200 || k6put.status === 201, `${k6put.status} ${JSON.stringify(k6put.json)}`);
  // he: the 'one' form is missing entirely and the 'other' form drops the
  // %d placeholder (the write API requires 'other', so it stays present)
  await call(`${P}/keys/${k6.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'תפוחים', pluralForms: { other: 'תפוחים' } } });
  // de: complete and consistent - no issues expected
  await call(`${P}/keys/${k6.id}/translations`, { token: at, method: 'PUT', body: { locale: 'de', value: '%d Äpfel', pluralForms: { one: '%d Apfel', other: '%d Äpfel' } } });
  const k7 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.plurallong', maxLength: 5, isPlural: true } })).json;
  await call(`${P}/keys/${k7.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'aa bb', pluralForms: { one: 'aa', other: 'aa bb' } } });
  await call(`${P}/keys/${k7.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'אא', pluralForms: { one: 'אא', other: 'אא בב גג' } } });

  const pl = (await call(`${P}/qa`, { token: at })).json ?? { issues: [] };
  const ptypes = (k) => pl.issues.filter((i) => i.key === k).map((i) => `${i.locale}:${i.type}`).sort();
  check('plural: missing source category form flagged untranslated (he one)', ptypes('k.plural').includes('he:untranslated'), JSON.stringify(ptypes('k.plural')));
  check('plural: placeholder mismatch flagged per category (he other)', ptypes('k.plural').includes('he:placeholder_mismatch'), JSON.stringify(ptypes('k.plural')));
  check('plural: exactly two he issues, no double-report of other', ptypes('k.plural').length === 2, JSON.stringify(ptypes('k.plural')));
  check('plural: consistent target (de) has no issues', ptypes('k.plural').filter((t) => t.startsWith('de:')).length === 0, JSON.stringify(ptypes('k.plural')));
  check('plural: maxLength applies per form (he other over, one within; de untranslated)', JSON.stringify(ptypes('k.plurallong')) === JSON.stringify(['de:untranslated', 'he:max_length']), JSON.stringify(ptypes('k.plurallong')));
  const uDetail = pl.issues.find((i) => i.key === 'k.plural' && i.type === 'untranslated');
  const mDetail = pl.issues.find((i) => i.key === 'k.plural' && i.type === 'placeholder_mismatch');
  check('plural: details name the category', !!uDetail && uDetail.detail.includes('"one"') && !!mDetail && mDetail.detail.includes('"other"') && mDetail.detail.includes('%d'), `${uDetail?.detail} | ${mDetail?.detail}`);

  // Whitespace / number / HTML checks (slice 10), value-level and per
  // plural category form. Compared source-vs-target per pair.
  const k8 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.ws' } })).json;
  await call(`${P}/keys/${k8.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'Hello ' } });
  await call(`${P}/keys/${k8.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'שלום' } });
  await call(`${P}/keys/${k8.id}/translations`, { token: at, method: 'PUT', body: { locale: 'de', value: 'Hallo ' } });
  const k9 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.num' } })).json;
  await call(`${P}/keys/${k9.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'Order 42 total' } });
  await call(`${P}/keys/${k9.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'הזמנה 43' } });
  await call(`${P}/keys/${k9.id}/translations`, { token: at, method: 'PUT', body: { locale: 'de', value: 'Bestellung 42' } });
  const k10 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.html' } })).json;
  await call(`${P}/keys/${k10.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: 'Click <b class="x">here</b> now' } });
  await call(`${P}/keys/${k10.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: 'לחץ <i>כאן</i>' } });
  await call(`${P}/keys/${k10.id}/translations`, { token: at, method: 'PUT', body: { locale: 'de', value: 'Klicke <B>hier</B>' } });
  const k11 = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.pluralnum', isPlural: true } })).json;
  const k11en = await call(`${P}/keys/${k11.id}/translations`, { token: at, method: 'PUT', body: { locale: 'en', value: '2 apples', pluralForms: { one: '1 apple', other: '2 apples' } } });
  check('slice10: plural source PUT accepted', k11en.status === 200 || k11en.status === 201, String(k11en.status));
  await call(`${P}/keys/${k11.id}/translations`, { token: at, method: 'PUT', body: { locale: 'he', value: '2 תפוחים', pluralForms: { one: 'תפוח', other: '2 תפוחים' } } });

  const q2 = (await call(`${P}/qa`, { token: at })).json ?? { issues: [] };
  const q2types = (k) => q2.issues.filter((i) => i.key === k).map((i) => `${i.locale}:${i.type}`).sort();
  check('whitespace: trailing-space difference flagged only in he', JSON.stringify(q2types('k.ws')) === JSON.stringify(['he:whitespace']), JSON.stringify(q2types('k.ws')));
  check('whitespace detail names the differing side', (q2.issues.find((i) => i.key === 'k.ws')?.detail ?? '').includes('trailing whitespace: en yes, he no'), q2.issues.find((i) => i.key === 'k.ws')?.detail);
  check('numbers: changed number flagged only in he', JSON.stringify(q2types('k.num')) === JSON.stringify(['he:number_mismatch']), JSON.stringify(q2types('k.num')));
  check('html: different tag flagged; case and attributes ignored in de', JSON.stringify(q2types('k.html')) === JSON.stringify(['he:html_mismatch']), JSON.stringify(q2types('k.html')));
  check('numbers checked per plural category form (de untranslated as expected)', JSON.stringify(q2types('k.pluralnum')) === JSON.stringify(['de:untranslated', 'he:number_mismatch']), JSON.stringify(q2types('k.pluralnum')));
  check('plural number detail names the category', (q2.issues.find((i) => i.key === 'k.pluralnum')?.detail ?? '').startsWith('category "one":'), q2.issues.find((i) => i.key === 'k.pluralnum')?.detail);
  const percentKey = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name: 'k.percent' } })).json;
  for (const [locale, value] of [['en', 'Example %%s, then %d'], ['he', 'Example literal, then %d'], ['de', 'Example %%s, then %%d']]) {
    const saved = await call(`${P}/keys/${percentKey.id}/translations`, { token: at, method: 'PUT', body: { locale, value } });
    if (saved.status !== 200) throw new Error(`Could not save percent fixture in ${locale}: ${saved.status}`);
  }
  const percentIssues = (await call(`${P}/qa`, { token: at })).json?.issues?.filter(issue => issue.key === 'k.percent') ?? [];
  check('QA ignores a literal printf percent escape but flags an escaped real parameter',
    percentIssues.length === 1 && percentIssues[0].locale === 'de' && percentIssues[0].type === 'placeholder_mismatch', JSON.stringify(percentIssues));
  const printfKey = (await call(`${P}/keys`, { token: at, method: 'POST', body: { name:'k.printf.named' } })).json;
  for (const [locale,value] of [
    ['en','Hello %(user)s / %1$02d / %%s'],
    ['he','%1$02d / %(user)s / literal'],
    ['de','%1$02d / missing / %%(user)s'],
  ]) {
    const saved = await call(`${P}/keys/${printfKey.id}/translations`, {token:at,method:'PUT',body:{locale,value}});
    if (saved.status!==200) throw new Error(`Could not save printf fixture in ${locale}: ${saved.status}`);
  }
  const printfIssues = (await call(`${P}/qa`,{token:at})).json?.issues?.filter(issue=>issue.key==='k.printf.named'&&issue.type==='placeholder_mismatch')??[];
  check('QA flags a missing named printf argument but accepts reordered arguments and literal percent text',
    printfIssues.length===1 && printfIssues[0].locale==='de' && printfIssues[0].detail.includes('%(user)s') &&
    printfIssues[0].detail.includes('%1$02d'));
  for (const [locale,entries] of [
    ['en',{'qa.nesting':'<b><i>Read</i></b><br>', 'qa.nesting.source':'<b><i>Read</b></i>'}],
    ['he',{'qa.nesting':'<b><i>Read</b></i><br>', 'qa.nesting.source':'<B><i>Read</B></i>'}],
    ['de',{'qa.nesting':'<i><b title="higher > lower">Lesen</b></i><br><!-- <b><i></b></i> -->', 'qa.nesting.source':'<i><b>Lesen</b></i>'}],
  ]) await call(`${P}/import/${locale}`,{token:at,method:'POST',body:{entries}});
  const nestingIssues = (await call(`${P}/qa`,{token:at})).json?.issues?.filter(issue=>issue.key.startsWith('qa.nesting')&&issue.type==='html_mismatch')??[];
  check('QA catches crossed inline tags without flagging balanced markup or comparing against an unbalanced source',
    nestingIssues.length===1 && nestingIssues[0].key==='qa.nesting' && nestingIssues[0].locale==='he' &&
    nestingIssues[0].detail.includes('Close the innermost tag first'));
  for (const [locale,value] of [
    ['en','Use %1$02d <span title="ticket 111">42.5</span><!-- 555 -->'],
    ['he','Use %2$02d <span title="ticket 222">43.5</span><!-- 666 -->'],
    ['de','Use %1$02d <span title="ticket 333">42.5</span><!-- 777 -->'],
  ]) await call(`${P}/import/${locale}`,{token:at,method:'POST',body:{entries:{'qa.visible.number':value}}});
  const visibleNumbers = (await call(`${P}/qa`,{token:at})).json?.issues?.filter(issue=>issue.key==='qa.visible.number')??[];
  const numericFindings = visibleNumbers.filter(issue=>issue.type==='number_mismatch');
  check('QA compares numbers in translation text, not tag metadata or printf indexes',
    numericFindings.length===1 && numericFindings[0].locale==='he' && numericFindings[0].detail==='en has [42.5], he has [43.5]' &&
    visibleNumbers.some(issue=>issue.locale==='he'&&issue.type==='placeholder_mismatch') && !visibleNumbers.some(issue=>issue.locale==='de'));
  const digitProject = (await call('/projects',{token:at,method:'POST',body:{name:'QA numeral fixture',slug:'qa-numeral-fixture',locales:['en','ar','fa']}})).json;
  const digitPath = `/projects/${digitProject.id}`;
  for (const [locale,entries] of [
    ['en',{'digit.same':'Ratio 12.5','digit.changed':'Ratio 24.75'}],
    ['ar',{'digit.same':'النسبة ١٢٫٥','digit.changed':'النسبة ٢٤٫٥'}],
    ['fa',{'digit.same':'نسبت ۱۲٫۵','digit.changed':'نسبت ۲۴٫۷۵'}],
  ]) await call(`${digitPath}/import/${locale}`,{token:at,method:'POST',body:{entries}});
  const numeralFindings = (await call(`${digitPath}/qa`,{token:at})).json?.issues?.filter(issue=>issue.type==='number_mismatch')??[];
  check('QA accepts equivalent Arabic and Persian digits and catches a changed fractional value',
    numeralFindings.length===1 && numeralFindings[0].locale==='ar' && numeralFindings[0].key==='digit.changed' &&
    numeralFindings[0].detail==='en has [24.75], ar has [24.5]' &&
    (await call(`${digitPath}/export/ar?flat=true`,{token:at})).json['digit.changed']==='النسبة ٢٤٫٥');
  for (const [locale,entries] of [
    ['en',{'sign.same':'Change -5','sign.flipped':'Change -4','sign.range':'10-12 days'}],
    ['ar',{'sign.same':'التغير −٥','sign.flipped':'التغير ٤','sign.range':'١٠–١٢ يومًا'}],
    ['fa',{'sign.same':'تغییر −۵','sign.flipped':'تغییر −۴','sign.range':'۱۰-۱۲ روز'}],
  ]) await call(`${digitPath}/import/${locale}`,{token:at,method:'POST',body:{entries}});
  const signFindings = (await call(`${digitPath}/qa`,{token:at})).json?.issues?.filter(issue=>issue.key.startsWith('sign.')&&issue.type==='number_mismatch')??[];
  check('QA flags changed negative sign without confusing equivalent minus glyphs or range punctuation',
    signFindings.length===1 && signFindings[0].key==='sign.flipped' && signFindings[0].locale==='ar' &&
    signFindings[0].detail==='en has [-4], ar has [4]');
  for (const [locale,entries] of [
    ['en',{'qa.printf.order':'Name %s, count %d', 'qa.printf.numbered':'Name %1$s, count %2$d', 'qa.printf.escape':'Literal %%d, name %s, count %d'}],
    ['he',{'qa.printf.order':'Count %d, name %s', 'qa.printf.numbered':'Count %2$d, name %1$s', 'qa.printf.escape':'Name %s, count %d, literal %%s'}],
    ['de',{'qa.printf.order':'Name %s, Anzahl %d', 'qa.printf.numbered':'Anzahl %2$d, Name %1$s', 'qa.printf.escape':'Name %s, Anzahl %d, literal %%s'}],
  ]) await call(`${P}/import/${locale}`,{token:at,method:'POST',body:{entries}});
  const orderFindings = (await call(`${P}/qa`,{token:at})).json?.issues?.filter(issue=>issue.key.startsWith('qa.printf.')&&issue.type==='placeholder_mismatch')??[];
  check('QA catches reordered unnumbered printf arguments while allowing numbered reordering and escaped text',
    orderFindings.length===1 && orderFindings[0].locale==='he' && orderFindings[0].key==='qa.printf.order' &&
    orderFindings[0].detail.includes('Keep their original order'));
  for (const [locale,entries] of [
    ['en',{'qa.reference.same':'Ratio 12.5', 'qa.reference.changed':'Value -4'}],
    ['he',{'qa.reference.same':'Ratio &#49;&#x32;&period;5', 'qa.reference.changed':'Value &minus;&#x0665;'}],
    ['de',{'qa.reference.same':'Ratio 12.5', 'qa.reference.changed':'Value &#45;&#52;'}],
  ]) await call(`${P}/import/${locale}`,{token:at,method:'POST',body:{entries}});
  const referenceFindings = (await call(`${P}/qa`,{token:at})).json?.issues?.filter(issue=>issue.key.startsWith('qa.reference.')&&issue.type==='number_mismatch')??[];
  check('QA treats encoded numbers as visible values and still detects an encoded change',
    referenceFindings.length===1 && referenceFindings[0].key==='qa.reference.changed' && referenceFindings[0].locale==='he' &&
    referenceFindings[0].detail==='en has [-4], he has [-5]' &&
    (await call(`${P}/export/he?flat=true`,{token:at})).json['qa.reference.changed']==='Value &minus;&#x0665;');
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
console.log('All QA checks passed');
process.exitCode = 0;
