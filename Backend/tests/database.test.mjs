import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migrationDir = new URL('../supabase/migrations/', import.meta.url);
const classroomMigration = '20261202083950_classroom_portal.sql';
const applyMigration = async (db, file) => db.exec(await readFile(new URL(file, migrationDir), 'utf8'));

async function setup({ beforeClassroom = false } = {}) {
 const db = new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated,service_role; grant execute on function auth.uid() to public;`);
 for (const file of (await readdir(migrationDir)).filter(x => x.endsWith('.sql')).sort()) {
   if (beforeClassroom && file === classroomMigration) break;
   await applyMigration(db, file);
 }
 return db;
}

test('real Postgres: upgrade a populated legacy backend without dropping accounts, classes or attempts', async t => {
 const db = await setup({ beforeClassroom: true });
 t.after(() => db.close());
 const parent = '11111111-1111-1111-1111-111111111111';
 const teacher = '22222222-2222-2222-2222-222222222222';
 const asAdult = async (id) => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)", [id]);
   await db.exec('set role authenticated');
 };
 const read = async (sql, params = []) => (await db.query(sql, params)).rows[0].result;
 for (const [id, username] of [[parent, 'legacy_parent'], [teacher, 'legacy_teacher']]) {
   await db.query('insert into auth.users values($1,$2,now(),$3,null)', [id, username + '@example.test', JSON.stringify({ username })]);
 }
 await asAdult(teacher);
 const room = await read("select public.create_class('Legacy class') result");
 await asAdult(parent);
 const old = await read('select public.account_state() result');
 const learner = old.learners[0].id;
 await db.query('select public.join_class($1,$2)', [learner, room]);
 const attempt = { Topic: 2, Difficulty: 0, Kind: 'answer', FirstTry: true, Correct: true, Hint: false, Model: false, Seconds: 12 };
 await db.query('select public.record_device_attempt($1,$2,$3)', ['a'.repeat(32), learner, attempt]);
 await db.exec('reset role');

 await applyMigration(db, classroomMigration);

 await asAdult(parent);
 const updated = await read('select public.account_state() result');
 assert.deepEqual(updated, { ...old, student: false });
 await asAdult(teacher);
 const portal = await read('select public.portal_state() result');
 assert.ok(portal.classes.some(c => c.id === room && c.owner));
 assert.ok(portal.members.some(m => m.class_id === room && m.learner_id === learner));
 assert.equal((await read('select public.learning_report($1,30) result', [learner])).correct, 1);
 assert.equal((await read('select public.dashboard_data() result')).topics[0].correct_first, 1);
 await db.exec('reset role; set role service_role');
 assert.equal(await read('select public.allow_auth($1) result', ['b'.repeat(64)]), true);
});

test('real Postgres: parent/teacher isolation, replay guard and private class scores', async () => {
 const db = await setup();
 await db.exec('set role service_role');
 for(let i=0;i<8;i++) assert.equal((await db.query('select public.allow_auth($1) allowed',['a'.repeat(64)])).rows[0].allowed,true);
 assert.equal((await db.query('select public.allow_auth($1) allowed',['a'.repeat(64)])).rows[0].allowed,false);
 for(let i=0;i<60;i++) assert.equal((await db.query('select public.allow_auth($1,true) allowed',['b'.repeat(64)])).rows[0].allowed,true);
 assert.equal((await db.query('select public.allow_auth($1,true) allowed',['b'.repeat(64)])).rows[0].allowed,false);
 await db.exec('reset role');
 const ids=['11111111-1111-1111-1111-111111111111','22222222-2222-2222-2222-222222222222','33333333-3333-3333-3333-333333333333'];
 for (let i=0;i<3;i++) await db.query(`insert into auth.users values($1,$2,now(),$3)`,[ids[i],`adult${i}@example.test`,JSON.stringify({username:`adult_${i}`})]);
 const actor = async i => { await db.exec('reset role');await db.query(`select set_config('request.jwt.claim.sub',$1,false)`,[ids[i]]);await db.exec('set role authenticated'); };
 const rpc = async (s,params=[]) => (await db.query(s,params)).rows[0];
 await actor(0); const state=(await rpc('select public.account_state() data')).data, learner=state.learners[0].id;
 assert.equal(state.learners[0].comparisons,false);
 await actor(1); assert.equal((await db.query('select * from public.learners where id=$1',[learner])).rows.length,0);
 await assert.rejects(db.query('select public.rename_learner($1,$2)',[learner,'stolen']));
 await assert.rejects(db.query('insert into public.device_attempts values($1,$2,now(),$3)',['x'.repeat(32),learner,'{}']));
 const room=(await rpc("select public.create_class('Math crew') id")).id;
 await actor(0); await db.query('select public.join_class($1,$2)',[learner,room]);
 await actor(1); assert.equal((await db.query('select * from public.learners where id=$1',[learner])).rows.length,1);
 await assert.rejects(db.query('select public.set_comparisons($1,true)',[learner]));
 await actor(0); await db.query('select public.set_comparisons($1,true)',[learner]);
 const challenge=(await rpc('select public.new_challenge($1,2,0) data',[learner])).data;
 assert.equal('answer' in challenge,false); assert.match(challenge.prompt,/\+ \? = 10$/);
 const a=+challenge.prompt.split(' ')[0], correct=10-a;
 await actor(2); await assert.rejects(db.query('select public.answer_challenge($1,$2,false)',[challenge.id,correct]));
 await actor(0); const grade=(await rpc('select public.answer_challenge($1,$2,false) data',[challenge.id,correct])).data;
 assert.equal(grade.correct,true); await assert.rejects(db.query('select public.answer_challenge($1,$2,false)',[challenge.id,correct]));
 const event={Topic:2,Difficulty:0,Kind:'answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:12};
 await db.query('select public.record_device_attempt($1,$2,$3)',['a'.repeat(32),learner,event]); await db.query('select public.record_device_attempt($1,$2,$3)',['a'.repeat(32),learner,event]);
 assert.equal((await db.query('select * from public.device_attempts')).rows.length,1);
 const summary=(await rpc('select public.dashboard_data() data')).data; assert.equal(summary.topics[0].first_checks,1); assert.equal(summary.topics[0].median_seconds,12);
 await actor(1); const board=(await rpc('select public.class_board($1,2,0) data',[room])).data; assert.equal(board.rows[0].points,1);
 await actor(2); await assert.rejects(db.query('select public.class_board($1,2,0)',[room]));
 await assert.rejects(db.query('select public.account_email($1)',['adult_0']));
 await actor(0); await db.query('select public.leave_class($1,$2)',[learner,room]);
 await actor(1); assert.equal((await db.query('select * from public.device_attempts')).rows.length,0);
 await db.exec('reset role; set role anon'); await assert.rejects(db.query('select public.dashboard_data()'));
 await db.close();
});

test('real Postgres: student logins, class activities, replay and private reports', async t => {
 const db = await setup();
 t.after(() => db.close());
 const [parent,teacher,outsider,student] = [1,2,3,4].map(n => '00000000-0000-0000-0000-00000000000'+n);
 const insertUser = (id,handle,app = {}, metadata = {}) => db.query(
   'insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,...metadata}),JSON.stringify(app)]);
 const actor = async (id,role='authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role '+role);
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 await insertUser(parent,'parent');
 await insertUser(teacher,'teacher');
 await insertUser(outsider,'outsider',{}, {starfall_learner:parent});
 await actor(outsider);
 assert.equal((await call('account_state')).student,false);
 await actor(parent);
 const learner = await call('add_learner','Moon fox');
 await assert.rejects(call('student_provision',parent,learner));
 await db.exec('reset role');
 await insertUser(student,'moon_fox',{starfall_learner:learner});
 await actor(teacher,'service_role');
 await assert.rejects(call('student_provision',teacher,learner));
 assert.deepEqual(await call('student_provision',parent,learner),{id:student,username:'moon_fox'});
 await actor(teacher);
 const room = await call('create_class','Star crew');
 const question = {left:24,op:'/',right:6};
 await assert.rejects(call('publish_activity',room,'Invalid',JSON.stringify([{...question,right:0}])));
 await assert.rejects(call('publish_activity',room,'Invalid',JSON.stringify([{...question,right:5}])));
 await assert.rejects(call('publish_activity',room,'Too many',JSON.stringify(Array(21).fill(question))));
 const pool = [question,{left:2,op:'*',right:4}];
 const activity = await call('publish_activity',room,'Space sums',JSON.stringify(pool));
 await assert.rejects(call('learning_report',learner,30));
 await actor(student);
 const studentState = await call('account_state');
 assert.equal(studentState.student,true);
 assert.deepEqual(studentState.learners.map(l=>l.id),[learner]);
 assert.deepEqual((await call('student_activities',learner)).activities,[]);
 await assert.rejects(call('portal_state'));
 await assert.rejects(call('create_class','Imposter'));
 await assert.rejects(call('join_class',learner,room));
 await actor(parent);
 await call('join_class',learner,room);
 await assert.rejects(call('link_adult',learner,'moon_fox@example.test','teacher'));
 await call('link_adult',learner,'outsider@example.test','teacher');
 await actor(outsider);
 assert.equal((await call('portal_state')).learners[0].login,null);
 await assert.rejects(call('student_activities',learner));
 await assert.rejects(call('publish_activity',room,'Imposter',JSON.stringify(pool)));
 await actor(student);
 assert.deepEqual((await call('student_activities',learner)).activities[0].questions,pool);
 const answer = {Topic:4,Difficulty:0,Kind:'activity_answer',Stage:0,FirstTry:true,Correct:true,Hint:false,Model:false,
   Seconds:12,Activity:activity,Session:'a'.repeat(32),Value:5,InputMode:'keypad'};
 const record = (n,event) => call('record_device_attempt',String(n).padStart(32,'0'),learner,JSON.stringify(event));
 await record(1,answer);
 await record(2,{...answer,Value:4}); // Resubmitting the same stage in a run cannot change the grade.
 await assert.rejects(record(3,{...answer,Stage:-1}));
 await record(4,{...answer,Session:'b'.repeat(32),Value:5});
 await record(5,{...answer,Kind:'session',Mode:'activity',Seconds:37});
 await record(6,{...answer,Kind:'session',Mode:'activity',Seconds:23});
 await record(7,{...answer,Kind:'help'});
 await record(8,{...answer,Kind:'answer',Independent:true,InputMode:'choices',At:'2020-01-01T10:00:00.0000000Z'});
 await record(9,{...answer,Kind:'answer',Independent:true,InputMode:'choices'});
 await actor(teacher);
 const report = await call('learning_report',learner,30);
 assert.equal(report.correct,1);
 assert.equal(report.independent,1);
 assert.equal(report.mistakes,2);
 assert.equal(report.choices,1);
 assert.equal(report.keypad,2);
 assert.equal(report.help,1);
 assert.equal(report.seconds,60);
 assert.equal(report.session_count,1);
 assert.equal(report.repeated[0].mistakes,2);
 assert.equal(report.runs.length,2);
 assert.equal(report.runs[0].correct,0);
 await call('archive_activity',activity);
 await actor(student);
 assert.deepEqual((await call('student_activities',learner)).activities,[]);
 await actor(teacher);
 assert.equal((await call('learning_report',learner,30)).runs.length,2);
 await call('remove_class_member',room,learner);
 await assert.rejects(call('learning_report',learner,30));
 await actor(parent);
 assert.equal((await call('portal_state')).learners.find(l=>l.id===learner).login,'moon_fox');
 await call('revoke_adult',learner,outsider);
 await actor(outsider);
 await assert.rejects(call('learning_report',learner,30));
 await actor(student);
 await assert.rejects(record(10,{...answer,Session:'c'.repeat(32),Value:4}));
 await actor(student,'anon');
 await assert.rejects(call('student_activities',learner));
});
