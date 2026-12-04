// Local-only portal fixture: real migrations in PGlite, synthetic classes and play history,
// and a tiny stand-in for the Supabase endpoints the portal calls. Any password signs in.
// Usage: node scripts/fixture-portal.mjs   (then open http://127.0.0.1:4180, user Teacher)
// To show it through a temporary HTTPS tunnel, set FIXTURE_PUBLIC_URL to the tunnel address.
import {createServer} from 'node:http';
import {readFile, readdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {PGlite} from '@electric-sql/pglite';

const port = Number(process.env.FIXTURE_PORT || 4180);
const origin = `http://127.0.0.1:${port}`;
const publicUrl = process.env.FIXTURE_PUBLIC_URL?.trim();
execFileSync(process.execPath, [fileURLToPath(new URL('./build-dashboard.mjs', import.meta.url)), ...(publicUrl ? [] : ['--local'])],
  {env: {...process.env, STARFALL_SUPABASE_URL: publicUrl || origin, STARFALL_PUBLISHABLE_KEY: 'sb_publishable_fixture'}, stdio: 'inherit'});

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
  ['Defne', room, {skill: .78, play: .6, weak: [1, 1, .32], focus: true}], ['Ece', room, {skill: .92, play: .75}], ['Efe', room, {never: true}],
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
  if (profile.focus || i % 3 === 0) await call(owner, 'set_focus_allowed', {learner: id, enabled: true});
  if (i % 2 === 0) await call(owner, 'set_comparisons', {learner: id, enabled: true});
  learners[name] = {id, owner, room: klass, ...profile};
}
await db.query('insert into auth.users values($1,$2,now(),$3,$4)', [uuid(900), 'ada_star@students.starfall.invalid', JSON.stringify({username: 'ada_star'}), JSON.stringify({starfall_learner: learners.Ada.id})]);

const topics = [[0, '+'], [1, '-'], [3, '*'], [4, '/'], [2, '+'], [8, '+']];
const factFor = (topic, op, level) => {
  const limit = [10, 20, 100][level];
  if (op === '+') { const a = Math.floor(random() * limit); return `${topic}:${a}+${Math.floor(random() * (limit - a))}`; }
  if (op === '-') { const a = 1 + Math.floor(random() * limit); return `${topic}:${a}-${Math.floor(random() * a)}`; }
  if (op === '*') return `${topic}:${1 + Math.floor(random() * 5)}*${1 + Math.floor(random() * 5)}`;
  const b = 1 + Math.floor(random() * 5); return `${topic}:${b * (1 + Math.floor(random() * 5))}/${b}`;
};
let attemptNo = 0;
const rows = [];
const event = (learner, at, e) => rows.push([String(++attemptNo).padStart(32, '0'), learner, at.toISOString(), JSON.stringify(e)]);
const now = Date.now();
for (const [name, l] of Object.entries(learners)) {
  if (l.never) continue;
  const repeatFacts = [factFor(l.weak?.[0] ?? 1, '-', 1), factFor(l.weak?.[0] ?? 1, '-', 1)];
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
      const fact = l.weak && !correct && random() < .4 ? pick(repeatFacts) : factFor(topic, op, level);
      const at = new Date(start.getTime() + q * 40000);
      if (hint) event(l.id, at, {Kind: 'help', Topic: topic, Difficulty: level, FirstTry: true, Correct: false, Hint: true, Model: false, Seconds: 3});
      event(l.id, at, {Kind: 'answer', Topic: topic, Difficulty: level, Fact: fact, FirstTry: true, Correct: correct, Hint: hint, Model: false,
        Independent: correct && !hint, Seconds: Math.round(4 + random() * 20), InputMode: random() < .6 ? 'keypad' : 'choices', Session: session, Mode: mode});
      if (!correct) event(l.id, new Date(at.getTime() + 9000), {Kind: 'answer', Topic: topic, Difficulty: level, Fact: fact, FirstTry: false, Correct: true, Hint: hint, Model: false, Seconds: 6, Session: session, Mode: mode});
    }
    event(l.id, new Date(start.getTime() + count * 40000), {Kind: 'session', Session: session, Mode: mode, Seconds: count * 35 + Math.round(random() * 120), Topic: 0, Difficulty: 0, FirstTry: false, Correct: false, Hint: false, Model: false});
  }
}

// Groups, question sets with runs, a topic assignment and quiet focus.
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
      Topic: {'+': 0, '-': 1, '*': 3, '/': 4}[q.op], Difficulty: 0, Fact: `${q.left} ${q.op} ${q.right}`, FirstTry: true, Correct: correct, Hint: false, Model: false, Value: correct ? answer(q) : answer(q) + 1, Seconds: 9});
  });
};
for (const [name, accuracy, ago] of [['Ada', 1, 2], ['Bora', .8, 3], ['Ece', 1, 1], ['Emir', .7, 2], ['Mert', .6, 1], ['Nehir', .6, 4], ['Lina', .5, 3]]) runActivity(name, friday, fridaySet, accuracy, ago);
runActivity('Defne', subtraction, [{left: 14, op: '-', right: 6}, {left: 11, op: '-', right: 7}, {left: 16, op: '-', right: 9}, {left: 13, op: '-', right: 5}], .5, 1);
await call(teacher, 'assign_practice', {room, skill: 1, level: 0, amount: 15, due: new Date(now + 5 * 86400000).toISOString().slice(0, 10), members: null});
await db.exec("update public.assignments set created_at=now()-interval '9 days'");
await call(teacher, 'assign_focus', {members: [learners.Defne.id], skill: 1, level: 1, strength: 2, amount: 30, until: new Date(now + 10 * 86400000).toISOString().slice(0, 10)});
const plan = (await db.query('select id from private.focus_plans limit 1')).rows[0].id;
for (let i = 0; i < 17; i++) event(learners.Defne.id, new Date(now - (i % 5) * 86400000 - 3600000), {Kind: 'answer', Topic: 1, Difficulty: 1, Fact: factFor(1, '-', 1), FirstTry: true, Correct: random() < .6, Hint: false, Model: false, Seconds: 11, Focus: plan, Mode: 'expedition'});
await call(parent, 'assign_focus', {members: [learners.Bora.id], skill: 3, level: 0, strength: 1, amount: 20, until: new Date(now + 7 * 86400000).toISOString().slice(0, 10)});
for (let i = 0; i < rows.length; i += 400) {
  const chunk = rows.slice(i, i + 400);
  await db.query('insert into public.device_attempts(id,learner_id,recorded_at,event) values ' + chunk.map((_, j) => `($${j * 4 + 1},$${j * 4 + 2},$${j * 4 + 3},$${j * 4 + 4})`).join(','), chunk.flat());
}

// Stand-in for the gateway's student actions, with the same checks as the hosted function.
const asService = sql => exclusive(async () => { await db.exec('reset role'); return sql(); });
async function studentGateway(actor, body) {
  const learner = String(body.learner ?? '');
  if (!/^[\da-f-]{36}$/i.test(learner)) return [400, {error: 'Choose a student'}];
  try {
    if (body.action === 'remove_student') {
      const login = (await asService(() => db.query('select public.student_remove($1,$2) r', [actor, learner]))).rows[0].r;
      if (login) await asService(() => db.query('delete from auth.users where id=$1', [login]));
      return [200, {message: 'Student account deleted'}];
    }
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

// ---------- HTTP ----------
const sessions = new Map();
const json = (res, status, body) => { res.writeHead(status, {'Content-Type': 'application/json'}); res.end(body === undefined ? '' : JSON.stringify(body)); };
const token = id => { const access = 'fx_' + Math.random().toString(36).slice(2); sessions.set(access, id); return {access_token: access, refresh_token: 'r_' + id, expires_in: 3600, user: {email: 'fixture@example.test'}}; };
createServer(async (req, res) => {
  try {
    const url = new URL(req.url, origin);
    if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      return res.end(await readFile(new URL('../dashboard/dist/index.html', import.meta.url)));
    }
    if (url.pathname === '/auth/v1/settings') return json(res, 200, {external: {google: false}});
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
        return row ? json(res, 200, {session: token(row.id)}) : json(res, 400, {error: 'Check the username and password'});
      }
      if (body.action === 'signup') { await adult(String(body.username).toLowerCase(), body.role); return json(res, 200, {message: 'Fixture account created. Sign in.'}); }
      if (body.action === 'student_login' || body.action === 'remove_student') {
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
}).listen(port, '127.0.0.1', () => console.log(`Portal fixture: ${publicUrl || origin}  (teacher: Teacher, parent: Parent, any password; ${rows.length} events)`));
