// Local-only portal fixture: real migrations in PGlite, synthetic classes and play history,
// and a tiny stand-in for the Supabase endpoints the portal calls. Any password signs in.
// Usage: node scripts/fixture-portal.mjs   (then open http://127.0.0.1:4180, user Teacher)
// To show it through a temporary HTTPS tunnel, set FIXTURE_PUBLIC_URL to the tunnel address.
import {createServer} from 'node:http';
import {readFile, readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {PGlite} from '@electric-sql/pglite';
import {inviteEmail} from '../supabase/functions/accounts/invite-email.mjs';

const port = Number(process.env.FIXTURE_PORT || 4180);
const origin = `http://127.0.0.1:${port}`;
const publicUrl = process.env.FIXTURE_PUBLIC_URL?.trim();
execFileSync(process.execPath, [fileURLToPath(new URL('./build-dashboard.mjs', import.meta.url)), ...(publicUrl ? [] : ['--local'])],
  {env: {...process.env, STARFALL_SUPABASE_URL: publicUrl || origin, STARFALL_PUBLISHABLE_KEY: 'sb_publishable_fixture', STARFALL_DASHBOARD_FILE: `fixture-${port}.html`}, stdio: 'inherit'});

const db = new PGlite();
await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated,service_role; grant execute on function auth.uid() to public;`);
const migrations = new URL('../supabase/migrations/', import.meta.url);
for (const file of (await readdir(migrations)).filter(f => f.endsWith('.sql')).sort()) await db.exec(await readFile(new URL(file, migrations), 'utf8'));

// One connection: serialize actor switches.
let queue = Promise.resolve();
const exclusive = fn => (queue = queue.then(fn, fn));
const asActor = (id, fn) => exclusive(async () => {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id || '']);
  await db.exec(id ? 'set role authenticated' : 'set role anon');
  try { return await fn(); } finally { await db.exec('reset role'); }
});
// Primitive arrays become quoted Postgres array literals so names with commas or quotes survive.
const pgValue = v => v === null || v === undefined ? null
  : Array.isArray(v) && v.every(x => typeof x !== 'object') ? '{' + v.map(x => '"' + String(x).replace(/["\\]/g, '\\$&') + '"').join(',') + '}'
  : typeof v === 'object' ? JSON.stringify(v) : String(v);
async function call(actor, name, args = {}) {
  if (!/^[a-z_]+$/.test(name) || !Object.keys(args).every(k => /^[a-z_]+$/.test(k))) throw Error('Invalid call');
  const entries = Object.entries(args);
  const sql = `select public.${name}(${entries.map(([k], i) => `${k} => $${i + 1}`).join(',')}) as result`;
  return asActor(actor, async () => (await db.query(sql, entries.map(([, v]) => pgValue(v)))).rows[0].result);
}

// ---------- Synthetic data ----------
let seed = 20261204;
const random = () => { seed = (seed + 0x6D2B79F5) | 0; let x = Math.imul(seed ^ (seed >>> 15), 1 | seed); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
const pick = list => list[Math.floor(random() * list.length)];
const uuid = n => '00000000-0000-4000-8000-' + String(n).padStart(12, '0');
let userNo = 1;
async function adult(username, role) {
  const id = uuid(userNo++);
  await db.query('insert into auth.users values($1,$2,now(),$3,$4)', [id, username + '@example.test', JSON.stringify({username, portal_account: true, portal_role: role}), '{}']);
  return id;
}
const teacher = await adult('teacher', 'teacher');
const parent = await adult('parent', 'parent');
const room = await call(teacher, 'create_class', {name: '4-A Matematik'});
const room2 = await call(teacher, 'create_class', {name: '4-B Matematik'});
const profiles = [
  ['Ada', room, {skill: .88, play: .7}], ['Bora', room, {skill: .8, play: .55}], ['Can', room, {skill: .75, play: .5, inactive: 12}],
  ['Defne', room, {skill: .78, play: .6, weak: [1, 1, .32]}], ['Ece', room, {skill: .92, play: .75}], ['Efe', room, {never: true}],
  ['Elif', room, {skill: .7, play: .45, weak: [1, 1, .45]}], ['Emir', room, {skill: .83, play: .6}], ['Lina', room, {skill: .66, play: .5, weak: [4, 0, .4]}],
  ['Mert', room, {skill: .85, play: .6, drop: true}], ['Nehir', room, {skill: .72, play: .55, help: .45}], ['Ozan', room, {skill: .8, play: .35, weak: [1, 1, .5]}],
  ['Yağmur', room2, {skill: .86, play: .6}], ['Zeynep', room2, {skill: .74, play: .5}]
];
const learners = {};
// 4-B uses accounts the teacher created, so the parent-code flow can be tried.
const managed = new Map((await call(teacher, 'create_class_students', {room: room2, names: ['Yağmur', 'Zeynep']})).map(s => [s.nickname, s.id]));
for (const [i, [name, klass, profile]] of profiles.entries()) {
  const owner = managed.has(name) ? teacher : i < 2 ? parent : await adult('veli_' + (i + 1), 'parent');
  const id = managed.get(name) ?? await call(owner, 'add_learner', {nickname: name});
  if (!managed.has(name)) await call(owner, 'join_class', {learner: id, code: klass});
  if (i % 2 === 0) await call(owner, 'set_comparisons', {learner: id, enabled: true});
  // Only verified portal questions earn weekly points. Keep them separate from game event fixtures.
  if (klass === room && i % 2 === 0 && !profile.inactive) {
    for (let n = 0; n < 7 - i / 2; n++) {
      const q = await call(owner, 'new_challenge', {learner: id, topic: 2, difficulty: n % 2});
      const answer = 10 - Number(q.prompt.split(' ')[0]);
      await call(owner, 'answer_challenge', {challenge: q.id, value: answer, helped: false});
    }
  }
  learners[name] = {id, owner, room: klass, ...profile};
}
await db.query('insert into auth.users values($1,$2,now(),$3,$4)', [uuid(900), 'ada_star@students.starfall.invalid', JSON.stringify({username: 'ada_star'}), JSON.stringify({starfall_learner: learners.Ada.id})]);

const topics = [[0, '+'], [1, '-'], [3, '*'], [4, '/'], [2, '+'], [8, '+']];
const factFor = (topic, op, level) => {
  const limit = [10, 20, 100][level];
  if (topic === 2) {
    const a = Math.floor(random() * 11);
    return `2:${a}+${10 - a}=?10`;
  }
  if (topic === 8) {
    const a = 1 + Math.floor(random() * [5, 10, 20][level]);
    return `8:${a}+${a}`;
  }
  if (op === '+') { const a = Math.floor(random() * limit); return `${topic}:${a}+${Math.floor(random() * (limit - a))}`; }
  if (op === '-') { const a = 1 + Math.floor(random() * limit); return `${topic}:${a}-${Math.floor(random() * a)}`; }
  if (op === '*') return `${topic}:${1 + Math.floor(random() * 5)}*${1 + Math.floor(random() * 5)}`;
  const b = 1 + Math.floor(random() * 5); return `${topic}:${b * (1 + Math.floor(random() * 5))}/${b}`;
};
// The value a child typed: the answer when right, a near miss when wrong.
const factAnswer = fact => {
  const missing = fact.match(/^2:\d+\+(\d+)=\?10$/);
  if (missing) return Number(missing[1]);
  const m = fact.replace(/^\d+:/, '').match(/^(\d+)([-+*/])(\d+)$/); const a = +m[1], b = +m[3]; return {'+': a + b, '-': a - b, '*': a * b, '/': a / b}[m[2]]; };
// Wrong values mimic common slips: off by one or two, the wrong operation, swapped digits, a missed carry or borrow.
const typed = (fact, correct) => {
  const right = factAnswer(fact); if (correct) return right;
  if (fact.startsWith('2:')) return right === 10 ? 9 : right + 1;
  const [, a, op, b] = fact.replace(/^\d+:/, '').match(/^(\d+)([-+*/])(\d+)$/).map((x, i) => i === 2 ? x : +x);
  const slips = [right - 1, right + 1, right - 2, right + 2, right + 10, right - 10, {'+': Math.abs(a - b), '-': a + b, '*': a + b, '/': a * b}[op],
    right >= 10 ? Number([...String(right)].reverse().join('')) : -1, op === '*' ? a * (b + 1) : -1, op === '+' && a % 10 + b % 10 >= 10 ? right - 10 : -1];
  return pick(slips.filter(v => Number.isInteger(v) && v >= 0 && v !== right));
};
let attemptNo = 0;
const rows = [];
const event = (learner, at, e) => rows.push([String(++attemptNo).padStart(32, '0'), learner, at.toISOString(), JSON.stringify(e)]);
const now = Date.now();
for (const [name, l] of Object.entries(learners)) {
  if (l.never) continue;
  const repeatFacts = l.weak ? Array.from({length: 2}, () =>
    factFor(l.weak[0], topics.find(([topic]) => topic === l.weak[0])[1], l.weak[1])) : [];
  for (let day = 34; day >= (l.inactive || 0); day--) {
    if (random() > l.play) continue;
    const session = Array.from({length: 32}, () => '0123456789abcdef'[Math.floor(random() * 16)]).join('');
    const start = new Date(now - day * 86400000 - (2 + random() * 8) * 3600000);
    const mode = pick(['expedition', 'expedition', 'topic', 'endless']);
    const count = 6 + Math.floor(random() * 18);
    for (let q = 0; q < count; q++) {
      const [topic, op] = l.weak && random() < .35 ? [l.weak[0], topics.find(x => x[0] === l.weak[0])[1]] : pick(topics);
      const level = l.weak && topic === l.weak[0] ? l.weak[1] : random() < .7 ? 0 : 1;
      let skill = l.weak && topic === l.weak[0] && level === l.weak[1] ? l.weak[2] : l.skill - level * .06;
      if (l.drop) skill = day < 7 ? .45 : .9;
      const hint = random() < (l.help || .08), correct = random() < (hint ? skill + .1 : skill);
      const fact = topic === l.weak?.[0] && !correct && random() < .4 ? pick(repeatFacts) : factFor(topic, op, level);
      const at = new Date(start.getTime() + q * 40000);
      if (hint) event(l.id, at, {Kind: 'help', Topic: topic, Difficulty: level, FirstTry: true, Correct: false, Hint: true, Model: false, Seconds: 3});
      event(l.id, at, {Kind: 'answer', Topic: topic, Difficulty: level, Fact: fact, FirstTry: true, Correct: correct, Hint: hint, Model: false, Value: typed(fact, correct),
        Independent: correct && !hint, Seconds: Math.round(4 + random() * 20), InputMode: random() < .6 ? 'keypad' : 'choices', Session: session, Mode: mode});
      if (!correct) event(l.id, new Date(at.getTime() + 9000), {Kind: 'answer', Topic: topic, Difficulty: level, Fact: fact, FirstTry: false, Correct: true, Hint: hint, Model: false, Value: factAnswer(fact), Seconds: 6, Session: session, Mode: mode});
    }
    event(l.id, new Date(start.getTime() + count * 40000), {Kind: 'session', Session: session, Mode: mode, Seconds: count * 35 + Math.round(random() * 120), Topic: 0, Difficulty: 0, FirstTry: false, Correct: false, Hint: false, Model: false});
  }
}

// Groups, question sets with runs, topic assignments for the class, for one student and from a parent.
const struggling = ['Defne', 'Elif', 'Ozan'].map(n => learners[n].id);
await call(teacher, 'save_group', {room, grp: null, label: 'Çıkarma destek', members: struggling});
const fridaySet = [{left: 7, op: '+', right: 5}, {left: 12, op: '-', right: 4}, {left: 3, op: '*', right: 4}, {left: 15, op: '/', right: 3}, {left: 9, op: '+', right: 8}, {left: 18, op: '-', right: 9}];
const friday = await call(teacher, 'publish_activity', {room, title: 'Cuma pratiği', questions: fridaySet});
const subtraction = await call(teacher, 'publish_activity', {room, title: 'Çıkarma tekrar', questions: [{left: 14, op: '-', right: 6}, {left: 11, op: '-', right: 7}, {left: 16, op: '-', right: 9}, {left: 13, op: '-', right: 5}], members: struggling});
const answer = q => q.op === '+' ? q.left + q.right : q.op === '-' ? q.left - q.right : q.op === '*' ? q.left * q.right : q.left / q.right;
const runActivity = (name, id, questions, accuracy, daysAgo) => {
  const l = learners[name], session = (attemptNo + 1000).toString(16).padStart(32, 'a');
  questions.forEach((q, stage) => {
    const correct = random() < accuracy;
    event(l.id, new Date(now - daysAgo * 86400000 + stage * 30000), {Kind: 'activity_answer', Activity: id, Session: session, Stage: stage, Mode: 'activity',
      Topic: {'+': 0, '-': 1, '*': 3, '/': 4}[q.op], Difficulty: 0, Fact: `${q.left} ${q.op} ${q.right}`, FirstTry: true, Correct: correct, Hint: false, Model: false, Value: typed(`${q.left}${q.op}${q.right}`, correct), Seconds: 9});
  });
};
for (const [name, accuracy, ago] of [['Ada', 1, 2], ['Bora', .8, 3], ['Ece', 1, 1], ['Emir', .7, 2], ['Mert', .6, 1], ['Nehir', .6, 4], ['Lina', .5, 3]]) runActivity(name, friday, fridaySet, accuracy, ago);
runActivity('Defne', subtraction, [{left: 14, op: '-', right: 6}, {left: 11, op: '-', right: 7}, {left: 16, op: '-', right: 9}, {left: 13, op: '-', right: 5}], .5, 1);
await call(teacher, 'assign_practice', {room, skill: 1, level: 0, amount: 15, due: new Date(now + 5 * 86400000).toISOString().slice(0, 10), members: null});
await call(teacher, 'assign_practice', {room, skill: 1, level: 1, amount: 30, due: new Date(now + 10 * 86400000).toISOString().slice(0, 10), members: [learners.Defne.id]});
await db.exec("update public.assignments set created_at=now()-interval '9 days'");
for (let i = 0; i < 17; i++) {
  const fact = factFor(1, '-', 1), correct = random() < .6;
  event(learners.Defne.id, new Date(now - (i % 5) * 86400000 - 3600000), {Kind: 'answer', Topic: 1, Difficulty: 1, Fact: fact, FirstTry: true, Correct: correct, Value: typed(fact, correct), Hint: false, Model: false, Seconds: 11, Mode: 'expedition'});
}
await call(parent, 'assign_practice', {room: null, skill: 3, level: 0, amount: 20, due: new Date(now + 7 * 86400000).toISOString().slice(0, 10), members: [learners.Bora.id]});
for (let i = 0; i < rows.length; i += 400) {
  const chunk = rows.slice(i, i + 400);
  await db.query('insert into public.device_attempts(id,learner_id,recorded_at,event) values ' + chunk.map((_, j) => `($${j * 4 + 1},$${j * 4 + 2},$${j * 4 + 3},$${j * 4 + 4})`).join(','), chunk.flat());
}

// Stand-in for the gateway's student actions, with the same checks as the hosted function.
const asService = sql => exclusive(async () => { await db.exec('reset role'); return sql(); });
async function studentGateway(actor, body) {
  const learner = String(body.action === 'invite_parents' ? body.items?.[0]?.learner ?? '' : body.learner ?? '');
  if (!/^[\da-f-]{36}$/i.test(learner)) return [400, {error: 'Choose a student'}];
  try {
    if (body.action === 'remove_student') {
      const login = (await asService(() => db.query('select public.student_remove($1,$2) r', [actor, learner]))).rows[0].r;
      if (login) await asService(() => db.query('delete from auth.users where id=$1', [login]));
      return [200, {message: 'Student account deleted'}];
    }
    if (body.action === 'invite_parents') return [200, await fakeInvites(actor, body)];
    const password = String(body.password ?? ''), handle = String(body.username ?? '').trim().toLowerCase();
    if (password.length < 12 || password.length > 128) return [400, {error: 'Use a password of 12 to 128 characters'}];
    const existing = (await asService(() => db.query('select public.student_provision($1,$2) r', [actor, learner]))).rows[0].r;
    if (existing) return [200, {username: existing.username, message: 'Student password updated'}];
    if (!/^[a-z0-9_]{3,24}$/.test(handle)) return [400, {error: 'Use 3 to 24 letters, numbers or underscores for the username'}];
    await asService(() => db.query('insert into auth.users values(gen_random_uuid(),gen_random_uuid()||$1,now(),$2,$3)',
      ['@students.starfall.invalid', JSON.stringify({username: handle}), JSON.stringify({starfall_learner: learner})]));
    return [200, {username: handle, message: 'Student login created'}];
  } catch (error) {
    if (error.code === '42501') return [403, {error: 'Only the adult who manages this profile can do this'}];
    return [400, {error: 'Could not create the login. Try a different username or password.'}];
  }
}

// Parent emails are not sent: they go to a demo outbox at /outbox, built with the real email template.
const outbox = [];
async function fakeInvites(actor, body) {
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 60).map(x => ({learner: String(x.learner), email: String(x.email ?? '').slice(0, 254)}));
  const rows = (await asService(() => db.query('select public.parent_invites_prepare($1,$2) r', [actor, JSON.stringify(items)]))).rows[0].r;
  const sent = [];
  for (const r of rows.filter(x => x.invite)) {
    const mail = inviteEmail({nickname: r.nickname, teacher: r.teacher, room: r.room, code: r.code, portal: publicUrl || origin, lang: body.lang});
    outbox.unshift({to: r.email, at: new Date(), ...mail});
    sent.push(r.invite);
  }
  await asService(() => db.query('select public.parent_invites_mark($1,$2,$3)', [actor, '{' + sent.join(',') + '}', '{}']));
  return {results: rows.map(r => ({learner: r.learner, status: r.error || 'sent'}))};
}
const escapeHtml = value => String(value).replace(/[&<>"']/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'}[c]));
const outboxPage = () => `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Demo e-posta kutusu</title>
<style>body{font-family:Arial,sans-serif;background:#f4f6fb;margin:0;padding:24px;color:#14213d}main{max-width:760px;margin:0 auto;display:grid;gap:16px}
.mail{background:#fff;border:1px solid #e3e8f1;border-radius:12px;overflow:hidden}.meta{padding:12px 16px;border-bottom:1px solid #e3e8f1;display:grid;gap:4px}
iframe{width:100%;height:560px;border:0}.empty{padding:40px;text-align:center;color:#5b6983}a.open{font-weight:bold}</style></head><body><main>
<h1>Demo e-posta kutusu</h1><p>Bu demo gerçek e-posta göndermez. Öğretmenin gönderdiği veli davetleri burada görünür. Bağlantıyı açıp veli olarak kayıt olun ya da giriş yapın.</p>
${outbox.length ? outbox.map(m => `<section class="mail"><div class="meta"><strong>${escapeHtml(m.subject)}</strong><span>Kime: ${escapeHtml(m.to)} · ${m.at.toLocaleString('tr-TR')}</span>
<a class="open" href="${escapeHtml(m.link)}" target="_blank" rel="noopener">Davet bağlantısını aç</a></div><iframe sandbox srcdoc="${escapeHtml(m.html)}" title="${escapeHtml(m.subject)}"></iframe></section>`).join('')
  : '<div class="mail empty">Henüz e-posta yok. Öğretmen hesabıyla öğrenci oluştururken veli e-postası yazın.</div>'}
</main></body></html>`;

// ---------- HTTP ----------
const sessions = new Map();
const json = (res, status, body) => { res.writeHead(status, {'Content-Type': 'application/json'}); res.end(body === undefined ? '' : JSON.stringify(body)); };
const token = id => { const access = 'fx_' + Math.random().toString(36).slice(2); sessions.set(access, id); return {access_token: access, refresh_token: 'r_' + id, expires_in: 3600, user: {email: 'fixture@example.test'}}; };
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      return res.end(await readFile(new URL(`../dashboard/dist/fixture-${port}.html`, import.meta.url)));
    }
    if (req.method === 'GET' && url.pathname === '/privacy.html') {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      return res.end(await readFile(new URL('../dashboard/privacy.html', import.meta.url)));
    }
    if (url.pathname === '/auth/v1/settings') return json(res, 200, {external: {google: false}});
    if (url.pathname === '/favicon.ico') return json(res, 204);
    if (req.method === 'GET' && url.pathname === '/outbox') {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      return res.end(outboxPage());
    }
    let raw = '';
    for await (const chunk of req) { raw += chunk; if (raw.length > 1e6) return json(res, 413, {message: 'Request too large'}); }
    const body = raw ? JSON.parse(raw) : {};
    if (url.pathname === '/auth/v1/logout') return json(res, 204);
    if (url.pathname === '/auth/v1/token') {
      const id = String(body.refresh_token || '').replace(/^r_/, '');
      return /^[0-9a-f-]{36}$/.test(id) ? json(res, 200, token(id)) : json(res, 400, {error_description: 'Invalid refresh token'});
    }
    if (url.pathname === '/functions/v1/accounts') {
      if (body.action === 'login') {
        const handle = String(body.username || body.email || '').toLowerCase().replace(/@example\.test$/, '');
        const row = (await db.query('select id from public.accounts where username=$1', [handle])).rows[0];
        return row ? json(res, 200, {session: token(row.id)}) : json(res, 400, {error: 'Could not sign in. Check the details and confirmation email.'});
      }
      if (body.action === 'signup') { await adult(String(body.username).toLowerCase(), body.role); return json(res, 200, {session: null, message: "Check the parent's email to confirm the account, then sign in."}); }
      if (body.action === 'student_login' || body.action === 'remove_student' || body.action === 'invite_parents') {
        const actor = sessions.get(String(req.headers.authorization || '').replace(/^Bearer /, ''));
        if (!actor) return json(res, 401, {error: 'Sign in to the portal first'});
        return json(res, ...await studentGateway(actor, body));
      }
      return json(res, 200, {message: 'Fixture: done.'});
    }
    const match = url.pathname.match(/^\/rest\/v1\/rpc\/([a-z_]+)$/);
    if (match) {
      const actor = sessions.get(String(req.headers.authorization || '').replace(/^Bearer /, ''));
      if (!actor) return json(res, 401, {message: 'JWT expired'});
      return json(res, 200, await call(actor, match[1], body));
    }
    json(res, 404, {message: 'Not found'});
  } catch (error) { json(res, 400, {message: error.message}); }
}).listen(port, '127.0.0.1', () => console.log(`Portal fixture: ${publicUrl || origin}  (teacher: Teacher, parent: Parent, any password; ${rows.length} events; parent emails: ${publicUrl || origin}/outbox)`));
