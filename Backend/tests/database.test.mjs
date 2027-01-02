import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import { PGlite } from '@electric-sql/pglite';

const migrationDir = new URL('../supabase/migrations/', import.meta.url);
const classroomMigration = '20261202083950_classroom_portal.sql';
const applyMigration = async (db, file) => db.exec(await readFile(new URL(file, migrationDir), 'utf8'));

async function setup({ beforeClassroom = false, before = beforeClassroom ? classroomMigration : null } = {}) {
 const db = new PGlite();
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated,service_role; grant execute on function auth.uid() to public;`);
 for (const file of (await readdir(migrationDir)).filter(x => x.endsWith('.sql')).sort()) {
   if (file === before) break;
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
 // The legacy topic and level parameters must not hide scores across subjects or levels.
 await actor(0);
 await assert.rejects(db.query('select public.new_challenge($1,2,2)',[learner]));
 // Older clients could already have an outstanding level 2 question when the upgrade arrives.
 await db.exec('reset role');
 const legacy = (await db.query(`insert into private.challenges(learner_id,topic,difficulty,prompt,fact,answer)
   values ($1,2,2,'3 + ? = 10','2:3+7',7), ($1,2,2,'5 + ? = 10','2:5+5',5) returning id,answer`,[learner])).rows;
 await actor(0);
 for (const q of legacy) await db.query('select public.answer_challenge($1,$2,$3)',[q.id,q.answer,q.answer===5]);
 const medium=(await rpc('select public.new_challenge($1,2,1) data',[learner])).data;
 await db.query('select public.answer_challenge($1,$2,false)',[medium.id,10-Number(medium.prompt.split(' ')[0])]);
 await actor(1);
 const score=(await rpc('select public.class_board($1,0,0) data',[room])).data.rows[0];
 assert.deepEqual([score.easy_questions,score.medium_questions,score.hard_questions,score.questions,score.points],[1,1,1,3,6]);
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
 await assert.rejects(call('student_class_board',learner));
 await actor(student);
 assert.deepEqual((await call('student_class_board',learner)).rows,[]);
 await actor(parent);
 await call('set_comparisons',learner,true);
 await actor(student);
 const scores = (await call('student_class_board',learner)).rows;
 assert.equal(scores.length,1);
 assert.equal(scores[0].points,0);
 assert.equal('id' in scores[0],false);
 await actor(outsider);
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
 // The server grades question-set answers: a right one is independent, a wrong one never is.
 // 24 ÷ 6 = 4, so the earlier answers of 5 were wrong even though the client said Correct.
 await record(10,{...answer,Session:'c'.repeat(32),Value:4,Correct:false,Independent:false});
 await record(11,{...answer,Session:'d'.repeat(32),Value:5,Correct:true,Independent:true});
 await db.exec('reset role');
 const id = n => String(n).padStart(32,'0');
 const stored = async n => (await db.query('select event from public.device_attempts where id=$1',[id(n)])).rows[0].event;
 assert.deepEqual([(await stored(10)).Correct,(await stored(10)).Independent],[true,true]);
 assert.deepEqual([(await stored(11)).Correct,(await stored(11)).Independent],[false,false]);
 // Answers saved before the server set this are repaired by the migration (it can run again safely).
 await db.query(`update public.device_attempts set event=event||'{"Independent":false}' where id=$1`,[id(10)]);
 await db.query(`update public.device_attempts set event=event||'{"Independent":true}' where id=$1`,[id(11)]);
 await applyMigration(db,'20261207100000_question_set_answers_independent.sql');
 assert.equal((await stored(10)).Independent,true);
 assert.equal((await stored(11)).Independent,false);
 await db.query('delete from public.device_attempts where id = any($1)',[[id(10),id(11)]]);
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

test('real Postgres: teacher dashboard roles, groups, targeted work, overview and parent topic work', async t => {
 const db = await setup();
 t.after(() => db.close());
 const [parent,teacher,other,student,parent2] = [1,2,3,4,5].map(n => '00000000-0000-0000-0000-00000000010'+n);
 const insertUser = (id,handle,app = {}, metadata = {}) => db.query(
   'insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,portal_account:true,...metadata}),JSON.stringify(app)]);
 const actor = async (id,role='authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role '+role);
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 await insertUser(parent,'parent_one',{}, {portal_role:'parent'});
 await insertUser(teacher,'teacher_one',{}, {portal_role:'teacher'});
 await insertUser(other,'other_teacher',{}, {portal_role:'nonsense'});
 await insertUser(parent2,'parent_two',{}, {portal_role:'both'});

 // Roles: signup choice is stored, invalid choices are left for the portal to ask, and adults can change it.
 await actor(teacher); assert.equal((await call('portal_state')).role,'teacher');
 await actor(other); assert.equal((await call('portal_state')).role,null);
 await assert.rejects(call('set_portal_role','admin'));
 await call('set_portal_role','both'); assert.equal((await call('portal_state')).role,'both');

 await actor(parent);
 const fox = await call('add_learner','Moon fox');
 const owl = await call('add_learner','Star owl');
 await actor(parent2);
 const cat = await call('add_learner','Comet cat');
 await db.exec('reset role');
 await insertUser(student,'moon_fox',{starfall_learner:fox});
 await actor(teacher);
 const room = await call('create_class','Rocket class');
 await actor(parent); await call('join_class',fox,room); await call('join_class',owl,room);
 await actor(parent2); await call('join_class',cat,room);

 // Groups and targeted activities.
 await actor(teacher);
 await assert.rejects(call('save_group',room,null,'Outsiders',[parent]));
 const group = await call('save_group',room,null,'Subtraction help',[fox,owl]);
 assert.equal(await call('save_group',room,group,'Subtraction crew',[fox]),group);
 const pool = JSON.stringify([{left:9,op:'-',right:4},{left:3,op:'+',right:4}]);
 const forFox = await call('publish_activity',room,'Fox only',pool,[fox]);
 await call('publish_activity',room,'Everyone',pool);
 await actor(other); await assert.rejects(call('save_group',room,null,'Imposter',[fox]));
 await assert.rejects(call('class_overview',room,30));
 await actor(student);
 assert.deepEqual((await call('student_activities',fox)).activities.map(a=>a.title).sort(),['Everyone','Fox only']);
 await actor(parent2);
 const parentView = await call('portal_state');
 assert.deepEqual(parentView.activities.map(a=>a.title),['Everyone']);
 assert.equal(parentView.groups.length,0);
 assert.equal('learners' in parentView.activities[0],false);

 // Assignments can target chosen students and be removed by the class owner.
 await actor(teacher);
 const deadline = (await db.query('select (current_date+1)::text d')).rows[0].d;
 await assert.rejects(call('assign_practice',room,1,1,10,'2000-01-01',null));
 const assignment = await call('assign_practice',room,1,1,10,deadline,[fox]);
 await actor(parent2); await assert.rejects(call('remove_assignment',assignment));

 // Quiet focus is gone: its calls no longer exist, and older game builds asking for a plan get none.
 await assert.rejects(call('assign_focus',[fox],1,1,2,10,deadline,false));
 await actor(student);
 assert.deepEqual(await call('student_focus',fox),{id:''});

 // Answers that older builds tagged with a focus plan are still accepted and count as regular answers.
 const record = (n,event) => call('record_device_attempt',String(n).padStart(32,'f'),fox,JSON.stringify(event));
 const base = {Topic:1,Difficulty:1,Kind:'answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:8,Fact:'1:9-4',Focus:'c'.repeat(32)};
 // Four correct first tries, but only two were independent. A hint overrides a conflicting flag.
 for (let i=0;i<4;i++) await record(i,{...base,Independent:i!==3,Hint:i===2,Model:i===3});
 await record(4,{...base,Correct:false});
 await record(5,{...base,Fact:'0:3+4',Topic:0,Focus:''});
 await record(6,{...base,Kind:'session',Session:'d'.repeat(32),Mode:'expedition',Seconds:120});
 const run = {Topic:1,Difficulty:0,Kind:'activity_answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:5,
   Activity:forFox,Session:'e'.repeat(32),Value:5};
 await record(7,{...run,Stage:0}); await record(8,{...run,Stage:1,Value:7});
 await actor(teacher);
 const overview = await call('class_overview',room,30);
 assert.deepEqual(overview.students.map(s=>s.nickname),['Comet cat','Moon fox','Star owl']);
 const foxRow = overview.students.find(s=>s.id===fox);
 assert.equal(foxRow.first,8); assert.equal(foxRow.first_correct,7); assert.equal(foxRow.sessions,1); assert.equal('focus_allowed' in foxRow,false);
 // The exact set has its own results. Only the six regular tries belong to the trend.
 assert.equal(foxRow.recent_first,6);
 assert.equal(overview.operations.find(o=>o.learner===fox && o.op==='-').first,5);
 assert.equal(overview.skills.find(s=>s.learner===fox && s.topic===1 && s.difficulty===1).first_correct,4);
 assert.equal(overview.skills.find(s=>s.learner===fox && s.topic===1 && s.difficulty===1).independent_correct,2);
 const foxActivity = overview.activities.find(a=>a.id===forFox);
 assert.deepEqual(foxActivity.learners,[fox]); assert.equal(foxActivity.results[0].correct,2);
 assert.equal(overview.assignments[0].progress[0].done,5);
 assert.equal('focus' in overview,false);
 assert.deepEqual(overview.groups[0],{id:group,name:'Subtraction crew',learners:[fox]});
 assert.ok(overview.feed.some(f=>f.kind==='activity' && f.value===2 && f.total===2));
 const report = await call('learning_report',fox,30);
 assert.equal(report.operations.find(o=>o.op==='-').questions,6);
 assert.equal(report.skills.find(s=>s.topic===1 && s.difficulty===1).independent_correct,2);
 assert.equal('focus' in report,false);
 assert.equal(report.daily.length,1);

 // Parents set topic work for their own children without a group. It joins the child's queue after
 // older work, every adult who can see the child sees it, and only its creator or the parent removes it.
 await actor(parent);
 await assert.rejects(call('assign_practice',null,3,0,5,deadline,[]));
 await assert.rejects(call('assign_practice',null,3,0,5,deadline,[cat]));
 await assert.rejects(call('assign_practice',null,3,0,500,deadline,[fox]));
 const own = await call('assign_practice',null,3,0,5,deadline,[fox]);
 await actor(teacher); await assert.rejects(call('assign_practice',null,3,0,5,deadline,[fox]));
 await actor(student);
 assert.deepEqual((await call('student_queue',fox)).items.map(q=>[q.kind,q.topic,q.remaining]),[['set',0,2],['topic',1,5],['topic',3,5]]);
 await actor(teacher);
 const [teacherView] = await call('learner_queues',[fox]);
 assert.deepEqual(teacherView.items.filter(q=>q.kind==='topic').map(q=>[q.kind,q.topic,q.teacher,q.mine]),[['topic',1,'teacher_one',true],['topic',3,'parent_one',false]]);
 assert.equal((await call('class_overview',room,30)).assignments.some(a=>a.id===own),false);
 await assert.rejects(call('remove_assignment',own));
 await actor(student);
 await record(20,{...base,Topic:3,Difficulty:0,Fact:'3:4*3',Correct:false,Value:7,Focus:''});
 await actor(parent);
 const parentQueue = (await call('learner_queues',[fox]))[0].items.filter(q=>q.kind==='topic');
 assert.deepEqual(parentQueue.map(q=>[q.kind,q.mine,q.done]),[['topic',false,5],['topic',true,1]]);
 assert.equal((await call('mistake_log',fox,null,null)).items.find(m=>m.fact==='3:4*3').assignment,own);
 assert.equal((await call('assignment_mistakes',own)).length,1);
 await actor(parent2); await assert.rejects(call('remove_assignment',own)); await assert.rejects(call('assignment_mistakes',own));
 await actor(parent); await call('remove_assignment',own);
 assert.equal((await call('learner_queues',[fox]))[0].items.filter(q=>q.kind==='topic').length,1);
 await actor(student,'anon'); await assert.rejects(call('student_focus',fox));
});

test('real Postgres: existing adults receive a portal role from their classes and learners', async t => {
 const db = new PGlite();
 t.after(() => db.close());
 await db.exec(`create role anon; create role authenticated; create role service_role bypassrls; create schema auth;
 create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz,raw_user_meta_data jsonb,raw_app_meta_data jsonb);
 create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
 grant usage on schema public,auth to anon,authenticated,service_role; grant execute on function auth.uid() to public;`);
 const files = (await readdir(migrationDir)).filter(x => x.endsWith('.sql')).sort();
 const dashboard = '20261204103000_teacher_dashboard.sql';
 for (const file of files.filter(f => f < dashboard)) await applyMigration(db, file);
 const ids = ['00000000-0000-0000-0000-000000000201','00000000-0000-0000-0000-000000000202','00000000-0000-0000-0000-000000000203'];
 for (const [i,id] of ids.entries()) await db.query('insert into auth.users values($1,$2,now(),$3,null)',[id,'adult'+i+'@example.test',JSON.stringify({username:'adult_'+i})]);
 const actor = async id => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]); await db.exec('set role authenticated'); };
 await actor(ids[1]); const room = (await db.query("select public.create_class('Old class') r")).rows[0].r;
 await actor(ids[2]); await db.query("select public.create_class('Teacher parent') r");
 const own = (await db.query('select public.account_state() s')).rows[0].s.learners[0].id;
 await db.query('select public.join_class($1,$2)',[own,room]);
 await db.exec('reset role');
 await applyMigration(db, dashboard);
 const roles = (await db.query('select id,portal_role from public.accounts order by id')).rows.map(r=>r.portal_role);
 assert.deepEqual(roles,['parent','teacher','both']);
});

test('real Postgres: teacher-created student accounts, parent codes and one-group board moves', async t => {
 const db = await setup();
 t.after(() => db.close());
 const [teacher,other,parent,login] = [1,2,3,4].map(n => '00000000-0000-0000-0000-00000000020'+n);
 const insertUser = (id,handle,app = {}) => db.query('insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,portal_account:true}),JSON.stringify(app)]);
 const actor = async (id,role='authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role '+role);
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 await insertUser(teacher,'class_teacher'); await insertUser(other,'other_teacher'); await insertUser(parent,'some_parent');

 // The teacher creates accounts in bulk; each joins the class with its own parent code.
 await actor(teacher);
 const room = await call('create_class','Comet class');
 await assert.rejects(call('create_class_students',room,['']));
 await assert.rejects(call('create_class_students',room,Array(61).fill('Kid')));
 const made = await call('create_class_students',room,['Ada','Bora','Can']);
 assert.equal(made.length,3);
 assert.ok(made.every(s => /^[A-HJ-NP-Z2-9]{10}$/.test(s.claim_code)));
 assert.equal(new Set(made.map(s => s.claim_code)).size,3);
 const [ada,bora,can] = made.map(s => s.id);
 let mine = await call('portal_state');
 assert.ok(mine.members.filter(m => m.class_id===room).length===3);
 assert.deepEqual(mine.learners.map(l => [l.nickname,l.owner,l.managed]),[['Ada',true,true],['Bora',true,true],['Can',true,true]]);
 assert.equal(mine.learners[0].claim_code,made[0].claim_code);
 // The teacher's own account never plays as a managed student.
 assert.deepEqual((await call('account_state')).learners,[]);
 const answer = {Topic:1,Difficulty:0,Kind:'answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:9};
 await assert.rejects(call('record_device_attempt','t'.repeat(32),ada,JSON.stringify(answer)));
 await actor(other); await assert.rejects(call('create_class_students',room,['Imposter']));

 // The gateway creates the student login; the student plays and the teacher manages the login.
 await db.exec('reset role'); await insertUser(login,'ada_star',{starfall_learner:ada});
 await actor(login);
 assert.deepEqual((await call('account_state')).learners.map(l => l.id),[ada]);
 await call('record_device_attempt','s'.repeat(32),ada,JSON.stringify(answer));
 await db.exec('reset role; set role service_role');
 assert.equal((await call('student_provision',teacher,ada)).username,'ada_star');

 // While the teacher manages the profile, the teacher can set topic work for it without a group.
 await actor(teacher);
 assert.ok(await call('assign_practice',null,1,0,20,new Date(Date.now()+7*864e5).toISOString().slice(0,10),[ada]));
 assert.equal('focus_allowed' in (await call('portal_state')).learners.find(l => l.id===ada),false);

 // One group per student: saving or moving takes the student out of every other group.
 const red = await call('save_group',room,null,'Red',[ada,bora]);
 const blue = await call('save_group',room,null,'Blue',[bora]);
 const empty = await call('save_group',room,null,'Empty',[]);
 const groups = async () => Object.fromEntries((await call('portal_state')).groups.map(g => [g.name,[...g.learners].sort()]));
 assert.deepEqual(await groups(),{Red:[ada],Blue:[bora],Empty:[]});
 await call('move_to_group',room,ada,blue);
 assert.deepEqual(await groups(),{Red:[],Blue:[ada,bora].sort(),Empty:[]});
 await call('move_to_group',room,ada,blue);
 assert.deepEqual((await groups()).Blue,[ada,bora].sort());
 await call('move_to_group',room,ada,null);
 assert.deepEqual(await groups(),{Red:[],Blue:[bora],Empty:[]});
 await assert.rejects(call('move_to_group',room,parent,blue));
 await assert.rejects(call('move_to_group',room,ada,'00000000-0000-0000-0000-000000000999'));
 await call('move_to_group',room,can,empty);
 await actor(other); await assert.rejects(call('move_to_group',room,bora,red));

 // A parent takes over with the code, typed loosely; the teacher keeps class access.
 await actor(teacher); await assert.rejects(call('claim_learner',made[0].claim_code));
 await actor(parent);
 await assert.rejects(call('claim_learner','short'));
 await assert.rejects(call('claim_learner','ABCDEFGHJK'));
 const loose = made[0].claim_code.toLowerCase().replace(/(.{5})/,'$1-');
 assert.equal(await call('claim_learner',loose),ada);
 await assert.rejects(call('claim_learner',made[0].claim_code));
 const parentView = await call('portal_state');
 const claimed = parentView.learners.find(l => l.id===ada);
 assert.deepEqual([claimed.owner,claimed.managed,claimed.claim_code,claimed.login],[true,false,null,'ada_star']);
 assert.equal((await call('account_state')).learners.some(l => l.id===ada),true);
 await db.exec('reset role; set role service_role');
 assert.equal((await call('student_provision',parent,ada)).username,'ada_star');
 await assert.rejects(call('student_provision',teacher,ada));
 await actor(teacher);
 mine = await call('portal_state');
 assert.deepEqual(['owner','managed','claim_code'].map(k => mine.learners.find(l => l.id===ada)[k]),[false,false,null]);
 assert.ok((await call('class_overview',room,30)).students.some(s => s.id===ada));

 // A new parent code replaces the old one; only the managing teacher can make it.
 const fresh = await call('renew_claim_code',bora);
 assert.notEqual(fresh,made[1].claim_code);
 await assert.rejects(call('renew_claim_code',ada));
 await actor(parent);
 await assert.rejects(call('renew_claim_code',bora));
 await assert.rejects(call('claim_learner',made[1].claim_code));

 // The gateway deletes managed accounts only, for their teacher, and clears them from groups.
 await actor(teacher); await assert.rejects(call('student_remove',teacher,can));
 await db.exec('reset role; set role service_role');
 await assert.rejects(call('student_remove',teacher,ada));
 await assert.rejects(call('student_remove',other,can));
 assert.equal(await call('student_remove',teacher,can),null);
 await actor(teacher);
 assert.deepEqual((await groups()).Empty,[]);
 assert.equal((await call('portal_state')).learners.some(l => l.id===can),false);
 await db.exec('reset role; set role anon');
 await assert.rejects(call('create_class_students',room,['Anon']));
 await assert.rejects(call('claim_learner',fresh));
});
test('real Postgres: date-range reports, wrong-answer evidence and parent invitations', async t => {
 const db = await setup();
 t.after(() => db.close());
 const [teacher,other,parent,login] = [1,2,3,4].map(n => '00000000-0000-0000-0000-00000000030'+n);
 const insertUser = (id,handle,app = {}) => db.query('insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,portal_account:true}),JSON.stringify(app)]);
 const actor = async (id,role='authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role '+role);
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 await insertUser(teacher,'range_teacher'); await insertUser(other,'other_teacher'); await insertUser(parent,'range_parent');
 await actor(teacher);
 const room = await call('create_class','Range class');
 const [ada,bora] = (await call('create_class_students',room,['Ada','Bora'])).map(s => s.id);
 const activity = await call('publish_activity',room,'Times tables',JSON.stringify([{left:3,op:'*',right:4},{left:9,op:'-',right:2}]));
 const due = new Date(Date.now()+5*864e5).toISOString().slice(0,10);
 const assignment = await call('assign_practice',room,1,0,10,due,[ada]);
 await db.exec('reset role'); await insertUser(login,'ada_range',{starfall_learner:ada});

 // Ada plays: a run of the question set with one wrong answer, then wrong game answers in different places.
 await actor(login);
 const run = 'a'.repeat(32);
 await call('record_device_attempt','1'.repeat(32),ada,JSON.stringify({Topic:3,Difficulty:0,Kind:'activity_answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:4,Activity:activity,Session:run,Stage:0,Value:12}));
 await call('record_device_attempt','2'.repeat(32),ada,JSON.stringify({Topic:1,Difficulty:0,Kind:'activity_answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:5,Activity:activity,Session:run,Stage:1,Value:7}));
 const wrong = (id,extra) => call('record_device_attempt',id,ada,JSON.stringify({Topic:1,Difficulty:0,Kind:'answer',FirstTry:true,Correct:false,Hint:false,Model:false,Seconds:7,Fact:'1:9-4',Value:3,Mode:'topic',...extra}));
 await wrong('3'.repeat(32),{});
 await wrong('4'.repeat(32),{Topic:5,Fact:'5:2+2',Value:5,Mode:'expedition'});
 await wrong('5'.repeat(32),{Topic:3,Fact:'3:4*3',Value:7,Mode:'expedition',Focus:'f'.repeat(32)});
 await call('record_device_attempt','6'.repeat(32),ada,JSON.stringify({Topic:1,Difficulty:0,Kind:'answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:3,Fact:'1:8-1',Value:7,Mode:'topic'}));
 // An older wrong answer, outside a recent single-day range.
 await db.exec('reset role');
 await db.query(`insert into public.device_attempts values($1,$2,now()-interval '20 days',$3)`,['7'.repeat(32),ada,
   JSON.stringify({Topic:0,Difficulty:0,Kind:'answer',FirstTry:true,Correct:false,Hint:true,Model:false,Seconds:9,Fact:'0:6+7',Value:12,Mode:'expedition'})]);

 // Ranged class and learner reports; old day-based calls keep working.
 await actor(teacher);
 const today = new Date(); today.setUTCHours(0,0,0,0);
 const tomorrow = new Date(today.getTime()+864e5);
 const day = await call('class_report',room,today.toISOString(),tomorrow.toISOString(),'UTC');
 const adaDay = day.students.find(s => s.id===ada);
 assert.deepEqual([adaDay.answers,adaDay.mistakes,adaDay.days_active],[6,3,1]);
 const month = await call('class_report',room,new Date(Date.now()-30*864e5).toISOString(),tomorrow.toISOString(),'Europe/Istanbul');
 assert.equal(month.zone,'Europe/Istanbul');
 assert.equal(month.students.find(s => s.id===ada).mistakes,4);
 assert.equal((await call('class_report',room,today.toISOString(),tomorrow.toISOString(),'Not/AZone')).zone,'UTC');
 assert.equal((await call('class_overview',room,30)).students.find(s => s.id===ada).mistakes,4);
 assert.equal((await call('class_overview',room,7)).students.find(s => s.id===ada).mistakes,3);
 await assert.rejects(call('class_report',room,tomorrow.toISOString(),today.toISOString(),'UTC'));
 await assert.rejects(call('class_report',room,new Date(Date.now()-400*864e5).toISOString(),tomorrow.toISOString(),'UTC'));
 await assert.rejects(call('class_report',room,today.toISOString(),new Date(Date.now()+9*864e5).toISOString(),'UTC'));
 assert.equal(day.assignments.find(a => a.id===assignment).progress.find(p => p.learner===ada).mistakes,1);
 const report = await call('learner_report',ada,today.toISOString(),tomorrow.toISOString(),'UTC');
 assert.deepEqual([report.answers,report.mistakes,report.daily.length],[6,3,1]);
 assert.equal((await call('learning_report',ada,30)).mistakes,4);

 // Every wrong answer keeps the submitted value and its context.
 const log = await call('mistake_log',ada,null,null);
 assert.deepEqual([log.total,log.shown],[4,4]);
 assert.deepEqual(log.contexts,{topic:1,adventure:3});
 const byFact = Object.fromEntries(log.items.map(i => [i.fact,i]));
 assert.equal(byFact['1:9-4'].value,3);
 assert.equal(byFact['1:9-4'].assignment,assignment);
 assert.equal('focus' in byFact['3:4*3'],false);
 assert.equal(byFact['5:2+2'].assignment,null);
 assert.equal(byFact['0:6+7'].hint,true);
 assert.equal((await call('mistake_log',ada,today.toISOString(),tomorrow.toISOString())).total,3);
 await assert.rejects(call('mistake_log',ada,tomorrow.toISOString(),today.toISOString()));

 // The question set shows each answer by run; a wrong stage keeps the value typed.
 await actor(login);
 const second = 'b'.repeat(32);
 await call('record_device_attempt','8'.repeat(32),ada,JSON.stringify({Topic:3,Difficulty:0,Kind:'activity_answer',FirstTry:true,Correct:true,Hint:true,Model:false,Seconds:4,Activity:activity,Session:second,Stage:0,Value:21}));
 await actor(teacher);
 const runs = await call('activity_answers',activity);
 assert.equal(runs.length,2);
 const retry = runs.find(r => r.session===second);
 assert.deepEqual(retry.answers.map(a => [a.stage,a.fact,a.value,a.correct,a.used_help]),[[0,'3 * 4',21,false,true]]);
 assert.equal(runs.find(r => r.session!==second).answers[0].used_help,false);
 const activityWrong = (await call('mistake_log',ada,null,null)).items.find(i => i.kind==='activity_answer');
 assert.deepEqual([activityWrong.activity,activityWrong.activity_title,activityWrong.value],[activity,'Times tables',21]);
 const homework = await call('assignment_mistakes',assignment);
 assert.deepEqual(homework.map(m => [m.learner,m.fact,m.value]),[[ada,'1:9-4',3]]);
 await actor(other);
 await assert.rejects(call('activity_answers',activity));
 await assert.rejects(call('assignment_mistakes',assignment));
 await assert.rejects(call('mistake_log',ada,null,null));
 await assert.rejects(call('class_report',room,today.toISOString(),tomorrow.toISOString(),'UTC'));
 await assert.rejects(call('learner_report',ada,today.toISOString(),tomorrow.toISOString(),'UTC'));

 // Parent invitations go through the gateway only, for the managing teacher, with daily limits.
 await actor(teacher);
 await assert.rejects(call('parent_invites_prepare',teacher,JSON.stringify([{learner:ada,email:'mum@example.test'}])));
 await db.exec('reset role; set role service_role');
 await assert.rejects(call('parent_invites_prepare',other,JSON.stringify([{learner:ada,email:'mum@example.test'}])));
 await assert.rejects(call('parent_invites_prepare',teacher,JSON.stringify([])));
 const prepared = await call('parent_invites_prepare',teacher,JSON.stringify([{learner:ada,email:' Mum@Example.test '},{learner:bora,email:'not-an-email'}]));
 assert.equal(prepared[0].email,'mum@example.test');
 assert.equal(prepared[0].nickname,'Ada');
 assert.equal(prepared[0].room,'Range class');
 assert.equal(prepared[0].teacher,'range_teacher');
 assert.match(prepared[0].code,/^[A-HJ-NP-Z2-9]{10}$/);
 assert.equal(prepared[1].error,'email');
 await call('parent_invites_mark',teacher,[prepared[0].invite],[]);
 await call('parent_invites_prepare',teacher,JSON.stringify([{learner:ada,email:'mum@example.test'}]));
 await call('parent_invites_prepare',teacher,JSON.stringify([{learner:ada,email:'mum@example.test'}]));
 assert.equal((await call('parent_invites_prepare',teacher,JSON.stringify([{learner:ada,email:'mum@example.test'}])))[0].error,'limit');
 await actor(teacher);
 const invited = (await call('portal_state')).learners.find(l => l.id===ada).invite;
 assert.equal(invited.email,'mu••••@example.test');
 assert.equal(invited.status,'pending');
 assert.equal((await call('portal_state')).learners.find(l => l.id===bora).invite,null);

 // The parent follows the link; the address is forgotten once the account is taken over.
 await actor(parent);
 assert.equal(await call('claim_learner',prepared[0].code),ada);
 const family = await call('mistake_log',ada,null,null);
 assert.equal(family.items.find(i => i.kind==='activity_answer').activity_title,'Times tables');
 assert.equal(family.items.find(i => i.fact==='1:9-4').assignment,assignment);
 await db.exec('reset role');
 assert.equal((await db.query('select count(*)::int n from private.parent_invites where learner_id=$1',[ada])).rows[0].n,0);
 await db.exec('set role anon');
 await assert.rejects(call('mistake_log',ada,null,null));
 await assert.rejects(call('class_report',room,today.toISOString(),tomorrow.toISOString(),'UTC'));
});

test('real Postgres: a student login is linked when Auth adds app_metadata after the insert', async t => {
 const db = await setup();
 t.after(() => db.close());
 const [teacher,late,sneaky,early] = [1,2,3,4].map(n => '00000000-0000-0000-0000-00000000070'+n);
 const actor = async (id) => { await db.exec('reset role'); await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]); await db.exec('set role authenticated'); };
 const call = async (name,...args) => (await db.query('select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 const count = async (sql,params) => { await db.exec('reset role'); return (await db.query(sql,params)).rows[0].n; };
 await db.query('insert into auth.users values($1,$2,now(),$3,$4)',[teacher,'t@example.test',JSON.stringify({username:'late_teacher',portal_account:true}),'{}']);
 await actor(teacher);
 const room = await call('create_class','Late class');
 const [kid,other] = (await call('create_class_students',room,['Kid','Other'])).map(s => s.id);
 // Hosted Auth inserts the user with only provider metadata, then writes starfall_learner.
 await db.exec('reset role');
 await db.query('insert into auth.users values($1,$2,now(),$3,$4)',[late,'late@students.starfall.invalid',JSON.stringify({username:'kid_late'}),JSON.stringify({provider:'email'})]);
 assert.equal(await count('select count(*)::int n from public.learners where owner_id=$1',[late]),1);
 // A marker in user_metadata, which the user can edit, never links a login.
 await db.query('insert into auth.users values($1,$2,now(),$3,$4)',[sneaky,'s@example.test',JSON.stringify({username:'sneaky',starfall_learner:other}),'{}']);
 await db.query("update auth.users set raw_user_meta_data=raw_user_meta_data||'{\"x\":1}' where id=$1",[sneaky]);
 await db.query(`update auth.users set raw_app_meta_data=raw_app_meta_data||jsonb_build_object('starfall_learner',$2::text) where id=$1`,[late,kid]);
 await actor(late);
 const state = await call('account_state');
 assert.equal(state.student,true);
 assert.deepEqual(state.learners.map(l => l.id),[kid]);
 assert.equal((await call('student_activities',kid)).activities.length,0);
 assert.equal(await count('select count(*)::int n from public.learners where owner_id=$1',[late]),0);
 assert.equal(await count('select count(*)::int n from private.student_logins where learner_id=$1',[other]),0);
 await actor(sneaky);
 assert.equal((await call('account_state')).student,false);
 // A second login for the same learner, or a second marker on the same account, changes nothing.
 await db.exec('reset role');
 await db.query('insert into auth.users values($1,$2,now(),$3,$4)',[early,'e@students.starfall.invalid',JSON.stringify({username:'kid_twice'}),'{}']);
 await db.query(`update auth.users set raw_app_meta_data=jsonb_build_object('starfall_learner',$2::text) where id=$1`,[early,kid]);
 await db.query(`update auth.users set raw_app_meta_data=jsonb_build_object('starfall_learner',$2::text) where id=$1`,[late,other]);
 assert.equal(await count('select count(*)::int n from private.student_logins where learner_id=$1',[kid]),1);
 assert.equal(await count('select count(*)::int n from private.student_logins where account_id=$1',[late]),1);
 assert.equal(await count('select count(*)::int n from private.student_logins where account_id=$1',[early]),0);
 // An ordinary account with recorded play keeps its own profile if a marker ever appears.
 const used = '00000000-0000-0000-0000-000000000705';
 await db.query('insert into auth.users values($1,$2,now(),$3,$4)',[used,'u@example.test',JSON.stringify({username:'used_one'}),'{}']);
 await actor(used);
 const own = (await call('account_state')).learners[0].id;
 await call('record_device_attempt','u'.repeat(32),own,JSON.stringify({Topic:0,Difficulty:0,Kind:'answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:5}));
 await db.exec('reset role');
 await db.query(`update auth.users set raw_app_meta_data=jsonb_build_object('starfall_learner',$2::text) where id=$1`,[used,other]);
 assert.equal(await count('select count(*)::int n from public.learners where id=$1',[own]),1);
});

test('real Postgres: one queue of teacher and parent work per learner, oldest first', async t => {
 const db = await setup();
 t.after(() => db.close());
 const [teacherA,teacherB,parent,login,stranger] = [1,2,3,4,5].map(n => '00000000-0000-0000-0000-00000000030'+n);
 const insertUser = (id,handle,app = {}) => db.query('insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,portal_account:true}),JSON.stringify(app)]);
 const actor = async (id,role='authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role '+role);
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 const at = async (sql,stamp,id) => { await db.exec('reset role'); await db.query(sql,[stamp,id]); };
 await insertUser(teacherA,'ayse_hoca'); await insertUser(teacherB,'ali_hoca'); await insertUser(parent,'fox_parent'); await insertUser(stranger,'stranger');

 // The learner is in a group of each teacher.
 await actor(parent);
 const fox = await call('add_learner','Moon fox');
 await db.exec('reset role'); await insertUser(login,'moon_fox',{starfall_learner:fox});
 await actor(teacherA); const roomA = await call('create_class','Group A');
 await actor(teacherB); const roomB = await call('create_class','Group B');
 await actor(parent); await call('join_class',fox,roomA); await call('join_class',fox,roomB);
 const today = (await db.query('select current_date::text d')).rows[0].d;

 // Work arrives over time: A's question set, A's topic assignment, then B's question set.
 const pool = JSON.stringify([{left:9,op:'-',right:4},{left:3,op:'+',right:4}]);
 await actor(teacherA);
 const setA = await call('publish_activity',roomA,'Subtraction review',pool);
 const topicA = await call('assign_practice',roomA,3,0,10,today,null);
 await actor(teacherB);
 const setB = await call('publish_activity',roomB,'Mixed set',pool);
 await at('update private.class_activities set created_at=$1 where id=$2','2026-12-01T09:00:00Z',setA);
 await at('update public.assignments set created_at=$1 where id=$2','2026-12-01T10:00:00Z',topicA);
 await at('update private.class_activities set created_at=$1 where id=$2','2026-12-01T11:00:00Z',setB);

 // The parent's own topic work, set later, waits at the end. A teacher cannot set work outside a group.
 await actor(parent);
 const topicP = await call('assign_practice',null,8,1,10,today,[fox]);
 await actor(teacherB); await assert.rejects(call('assign_practice',null,4,0,6,today,[fox]));

 await actor(login);
 let queue = (await call('student_queue',fox)).items;
 assert.deepEqual(queue.map(q => q.kind === 'set' ? q.id : q.kind + ':' + q.topic),
   [setA,'topic:3',setB,'topic:8']);
 assert.equal(queue[3].id,topicP);
 // The learner's copy names no adult and carries no adult-written title.
 assert.ok(queue.every(q => !('teacher' in q) && !('title' in q)));
 assert.equal(queue[0].remaining,2); assert.equal(queue[0].questions.length,2); assert.equal(queue[0].run,''); assert.equal(queue[0].stage,0);
 assert.equal(queue[1].remaining,10); assert.equal(queue[3].remaining,10); assert.equal(queue[3].intensity,0);
 // Older game builds still ask for a focus plan and get none.
 assert.equal((await call('student_focus',fox)).id,'');

 // A question set resumes its run at the next stage and leaves the queue once every question is answered.
 const record = (n,event) => call('record_device_attempt',String(n).padStart(32,'c'),fox,JSON.stringify(event));
 const run = {Topic:1,Difficulty:0,Kind:'activity_answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:5,
   Activity:setA,Session:'a'.repeat(32),Value:5};
 await record(1,{...run,Stage:0});
 queue = (await call('student_queue',fox)).items;
 assert.equal(queue[0].remaining,1); assert.equal(queue[0].run,'a'.repeat(32)); assert.equal(queue[0].stage,1);
 // In the adventure a hint can be opened before the one graded try: still correct, not independent.
 await record(2,{...run,Stage:1,Value:7,Hint:true});
 await db.exec('reset role');
 const [hinted] = (await db.query("select event from public.device_attempts where id=$1",['2'.padStart(32,'c')])).rows;
 assert.equal(hinted.event.Correct,true); assert.equal(hinted.event.Independent,false);
 await actor(login);
 queue = (await call('student_queue',fox)).items;
 assert.equal(queue.some(q => q.id === setA),false);
 // First-try answers in its topic and difficulty count down the parent's topic work.
 for (let i = 0; i < 5; i++) await record(10+i,{Topic:8,Difficulty:1,Kind:'answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:4});
 queue = (await call('student_queue',fox)).items;
 assert.deepEqual(queue.map(q => [q.kind,q.remaining]), [['topic',10],['set',2],['topic',5]]);

 // Each adult who can see the learner sees the whole queue with names; others see nothing.
 await actor(teacherB);
 const [view] = await call('learner_queues',[fox]);
 assert.equal(view.learner,fox); assert.equal(view.pace,0.5);
 assert.deepEqual(view.items.map(q => [q.kind,q.teacher,q.mine]),
   [['topic','ayse_hoca',false],['set','ali_hoca',true],['topic','fox_parent',false]]);
 assert.deepEqual(view.items[1].ops.sort(),['+','-']);
 await actor(stranger); assert.deepEqual(await call('learner_queues',[fox]),[]);
 await actor(teacherA);
 await assert.rejects(call('assign_practice',roomA,25,0,5,today,[fox]));
 await assert.rejects(call('assign_practice',roomA,0,2,5,today,[fox]));
 const quick = await call('assign_practice',roomA,24,1,5,today,[fox]);
 await actor(login);
 const quickLeft = async () => (await call('student_queue',fox)).items.find(item => item.id === quick).remaining;
 assert.equal(await quickLeft(),5);
 const quickEvent = {Topic:24,Difficulty:1,Kind:'answer',Fact:'24:3 + 4 = 7   ?',Value:1,FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:3};
 await record(100,{...quickEvent,Independent:true});
 await record(100,{...quickEvent,Independent:true});
 assert.equal(await quickLeft(),4);
 await record(103,{...quickEvent,Fact:'24:17 − 9 = 8   ?',Independent:false,Hint:true});
 assert.equal(await quickLeft(),3);
 await actor(teacherA);
 const updated = await call('class_overview',roomA,30);
 const skill = updated.skills.find(s=>s.learner===fox && s.topic===24);
 assert.equal(skill.first_correct,2); assert.equal(skill.independent_correct,1);
 assert.ok(updated.operations.some(op=>op.learner===fox && op.op==='-'));
 await actor(login);
 await assert.rejects(record(101,{...quickEvent,Topic:25}));
 await record(102,{...quickEvent,Topic:0,Difficulty:2,Fact:'0:10+7',Value:17});
 await actor(login,'anon'); await assert.rejects(call('student_queue',fox));
 await assert.rejects(db.query('select * from private.learner_queue($1)',[fox]));
});

test('real Postgres: the oldest supported game version is public and only changed by the owner', async t => {
 const db = await setup();
 t.after(() => db.close());
 const support = async role => { await db.exec('reset role; set role ' + role); return (await db.query('select public.game_support() result')).rows[0].result; };
 // Builds before 0.2.0 do not ask; the default accepts every build that does.
 assert.deepEqual(await support('anon'), {min_version:'0.1.1'});
 assert.deepEqual(await support('authenticated'), {min_version:'0.1.1'});
 await assert.rejects(db.query('select * from private.game_settings'));
 await assert.rejects(db.query("update private.game_settings set min_version='9.9.9'"));
 await db.exec('reset role');
 await db.query("update private.game_settings set min_version='0.2.0'");
 assert.deepEqual(await support('anon'), {min_version:'0.2.0'});
 await db.exec('reset role');
 await assert.rejects(db.query("update private.game_settings set min_version='latest'"));
 await assert.rejects(db.query('insert into private.game_settings values(false)'));
});

test('real Postgres: removing quiet focus keeps learners, answers and topic work', async t => {
 const removal = '20261227090000_remove_quiet_focus.sql';
 const db = await setup({ before: removal });
 t.after(() => db.close());
 const [parent,teacher,login] = [1,2,3].map(n => '00000000-0000-0000-0000-00000000040'+n);
 const insertUser = (id,handle,app = {}) => db.query('insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,portal_account:true}),JSON.stringify(app)]);
 const actor = async (id,role='authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role '+role);
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 await insertUser(parent,'focus_parent'); await insertUser(teacher,'focus_teacher');
 await actor(parent);
 const fox = await call('add_learner','Moon fox');
 await call('set_focus_allowed',fox,true);
 await db.exec('reset role'); await insertUser(login,'moon_fox',{starfall_learner:fox});
 await actor(teacher); const room = await call('create_class','Focus class');
 await actor(parent); await call('join_class',fox,room);
 const today = (await db.query('select current_date::text d')).rows[0].d;
 await actor(teacher);
 const assignment = await call('assign_practice',room,2,0,10,today,null);
 assert.equal(await call('assign_focus',[fox],1,0,2,10,today),1);
 await actor(login);
 const plan = (await call('student_focus',fox)).id;
 await call('record_device_attempt','9'.repeat(32),fox,JSON.stringify({Topic:1,Difficulty:0,Kind:'answer',FirstTry:true,Correct:true,Hint:false,Model:false,Seconds:4,Focus:plan}));

 await db.exec('reset role');
 await applyMigration(db, removal);
 const count = async sql => Number((await db.query(sql)).rows[0].n);
 assert.equal(await count("select count(*) n from information_schema.tables where table_name='focus_plans'"),0);
 assert.equal(await count("select count(*) n from information_schema.columns where table_name='learners' and column_name='focus_allowed'"),0);
 assert.equal(await count("select count(*) n from pg_proc where proname in ('assign_focus','stop_focus','set_focus_allowed','focus_rows')"),0);
 assert.equal(await count('select count(*) n from public.learners'),1);
 assert.equal(await count("select count(*) n from public.device_attempts where event->>'Focus' is not null"),1);
 const [kept] = (await db.query('select class_id, learner_id, created_by from public.assignments where id=$1',[assignment])).rows;
 assert.deepEqual([kept.class_id,kept.learner_id,kept.created_by],[room,null,teacher]);
 await assert.rejects(db.query('insert into public.assignments(topic,difficulty,target,due_on) values(1,0,5,current_date)'));
 await actor(login);
 assert.deepEqual(await call('student_focus',fox),{id:''});
 assert.deepEqual((await call('student_queue',fox)).items.map(q => [q.kind,q.topic]),[['topic',2]]);
 await actor(teacher);
 const overview = await call('class_overview',room,30);
 assert.equal(overview.students[0].first,1); assert.equal('focus' in overview,false);
});

test('real Postgres: work without a due date, and question sets with one', async t => {
 const db = await setup();
 t.after(() => db.close());
 const [parent,teacher,login] = [1,2,3].map(n => '00000000-0000-0000-0000-00000000050'+n);
 const insertUser = (id,handle,app = {}) => db.query('insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,portal_account:true}),JSON.stringify(app)]);
 const actor = async (id,role='authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role '+role);
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 await insertUser(parent,'due_parent'); await insertUser(teacher,'due_teacher');
 await actor(parent);
 const fox = await call('add_learner','Moon fox');
 await db.exec('reset role'); await insertUser(login,'moon_fox',{starfall_learner:fox});
 await actor(teacher); const room = await call('create_class','Due class');
 await actor(parent); await call('join_class',fox,room);
 const today = (await db.query('select current_date::text d')).rows[0].d;
 const pool = JSON.stringify([{left:9,op:'-',right:4},{left:3,op:'+',right:4}]);

 // A topic assignment and a parent's work may have no due date; a past one is still refused.
 await actor(teacher);
 const open = await call('assign_practice',room,2,0,10,null,null);
 await assert.rejects(call('assign_practice',room,2,0,10,'2000-01-01',null));
 await actor(parent);
 const own = await call('assign_practice',null,3,0,5,null,[fox]);
 // A question set takes an optional due date from today onwards; older callers send none.
 await actor(teacher);
 const dated = await call('publish_activity',room,'Due today',pool,null,today);
 const plain = await call('publish_activity',room,'No due date',pool);
 await assert.rejects(call('publish_activity',room,'Too late',pool,null,'2000-01-01'));

 await actor(login);
 let queue = (await call('student_queue',fox)).items;
 assert.deepEqual(queue.map(q => q.id).sort(),[open,own,dated,plain].sort());
 // First-try answers count toward work without a due date.
 await call('record_device_attempt','8'.repeat(32),fox,JSON.stringify({Topic:2,Difficulty:0,Kind:'answer',FirstTry:true,Correct:false,Hint:false,Model:false,Seconds:4,Fact:'2+2',Value:5}));
 queue = (await call('student_queue',fox)).items;
 assert.equal(queue.find(q => q.id === open).remaining,9);

 // Once its due date passes, a question set leaves the queue and the older list, as an archived one does.
 await db.exec('reset role');
 await db.query("update private.class_activities set due_on=current_date-1 where id=$1",[dated]);
 await actor(login);
 queue = (await call('student_queue',fox)).items;
 assert.equal(queue.some(q => q.id === dated),false);
 assert.equal(queue.some(q => q.id === plain),true);
 assert.deepEqual((await call('student_activities',fox)).activities.map(a => a.id),[plain]);

 // The teacher sees both due dates, the progress and the mistakes of work without a due date.
 await actor(teacher);
 const overview = await call('class_overview',room,30);
 assert.equal(overview.assignments.find(a => a.id === open).due_on,null);
 assert.equal(overview.assignments.find(a => a.id === open).progress[0].done,1);
 assert.equal(overview.activities.find(a => a.id === plain).due_on,null);
 assert.ok(overview.activities.find(a => a.id === dated).due_on);
 assert.equal((await call('assignment_mistakes',open)).length,1);
 const [view] = await call('learner_queues',[fox]);
 assert.equal(view.items.find(q => q.id === open).ends_on,null);
 assert.equal(view.items.find(q => q.id === plain).questions.length,2);
 assert.equal(view.items.find(q => q.id === open).questions,null);
 const log = await call('mistake_log',fox,'2000-01-01T00:00:00Z','2100-01-01T00:00:00Z');
 assert.equal(log.items[0].assignment,open);

 // New work can go first: just in front of this adult's earliest waiting work; otherwise at the end.
 const ids = async () => { await actor(login); return (await call('student_queue',fox)).items.map(q => q.id); };
 const before = await ids();
 await actor(teacher);
 const front = await call('assign_practice',room,5,0,5,null,null,true);
 assert.deepEqual(await ids(),[front,...before]);
 await actor(teacher);
 const frontSet = await call('publish_activity',room,'First set',pool,null,null,true);
 const last = await call('publish_activity',room,'Last set',pool,null,null,false);
 assert.deepEqual(await ids(),[frontSet,front,...before,last]);

 // No withdrawal may survive a rejected replacement, even after several valid removals.
 const replace = (removals, kind, amount, questions = null) => call('replace_waiting_work',room,[fox],[fox],
   JSON.stringify(removals),kind,0,0,amount,'Replacement',questions,null,false);
 const removed = [{kind:'topic',id:front},{kind:'set',id:frontSet}];
 const unchanged = await ids();
 await actor(teacher);
 await assert.rejects(call('replace_waiting_work',room,null,[teacher],JSON.stringify(removed),'topic',0,0,5,null,null,null,false),/class list changed/);
 await assert.rejects(call('replace_waiting_work',room,[fox],[teacher],JSON.stringify(removed),'topic',0,0,5,null,null,null,false),/selected students/);
 await assert.rejects(replace(removed,'topic',0),/number of questions/);
 await assert.rejects(replace(removed,'set',null,'[]'));
 await assert.rejects(replace([{kind:'topic',id:own}],'topic',5),/Waiting work changed/);
 assert.deepEqual(await ids(),unchanged);
 await actor(teacher);
 const replacement = await replace(removed,'topic',5);
 assert.deepEqual(await ids(),[...before,last,replacement]);
 await actor(teacher);
 await assert.rejects(replace(removed,'topic',5),/Waiting work changed/);
 const swapped = await replace([{kind:'topic',id:replacement}],'set',null,pool);
 assert.deepEqual(await ids(),[...before,last,swapped]);

 // Waiting work can be taken away from some learners only; with nobody left it is removed or archived.
 await actor(parent);
 const cat = await call('add_learner','Sun cat'); await call('join_class',cat,room);
 await assert.rejects(call('withdraw_work','topic',open,[fox]));
 await actor(teacher);
 await call('withdraw_work','topic',open,[fox]);
 await call('withdraw_work','set',plain,[fox]);
 await call('withdraw_work','set',last,[fox,cat]);
 assert.equal((await ids()).some(id => [open,plain,last].includes(id)),false);
 await actor(teacher);
 const [catView] = await call('learner_queues',[cat]);
 assert.ok(catView.items.some(q => q.id === open) && catView.items.some(q => q.id === plain));
 const after = await call('class_overview',room,30);
 assert.deepEqual(after.assignments.find(a => a.id === open).learners,[cat]);
 assert.equal(after.activities.find(a => a.id === last).archived,true);
 await assert.rejects(call('withdraw_work','topic',own,[fox]));
 await actor(parent);
 await call('withdraw_work','topic',own,[fox]);
 assert.equal((await ids()).includes(own),false);
});

test('real Postgres: queue order and set questions stay with their owners', async t => {
 const db = await setup();
 t.after(() => db.close());
 const [teacherA,teacherB,parent] = [1,2,3].map(n => '00000000-0000-0000-0000-00000000060'+n);
 const insertUser = (id,handle) => db.query('insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,portal_account:true}),'{}']);
 const actor = async id => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role authenticated');
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 await insertUser(teacherA,'order_a'); await insertUser(teacherB,'order_b'); await insertUser(parent,'order_parent');
 await actor(parent);
 const fox = await call('add_learner','Moon fox'), cat = await call('add_learner','Sun cat');
 await actor(teacherA); const roomA = await call('create_class','Group A');
 await actor(teacherB); const roomB = await call('create_class','Group B');
 await actor(parent);
 for (const x of [fox,cat]) { await call('join_class',x,roomA); await call('join_class',x,roomB); }
 const pool = JSON.stringify([{left:9,op:'-',right:4},{left:3,op:'+',right:4}]);
 const order = async learner => { await actor(parent); return (await call('learner_queues',[learner]))[0].items.map(q => q.id); };

 // A has work for the fox only; B's work for the cat comes later.
 await actor(teacherA); const foxWork = await call('publish_activity',roomA,'Fox set',pool,[fox]);
 await actor(teacherB); const catWork = await call('publish_activity',roomB,'Cat set',pool,[cat]);
 // A's class-wide work put first has one place for both learners. In front of A's work it would pass
 // B's work for the cat, so it goes just after B's work instead.
 await actor(teacherA); const first = await call('publish_activity',roomA,'First',pool,null,null,true);
 assert.deepEqual(await order(cat),[catWork,first]);
 assert.deepEqual(await order(fox),[foxWork,first]);
 // For the fox alone it goes in front of A's work.
 await actor(teacherA);
 const foxFirst = await call('publish_activity',roomA,'Fox first',pool,[fox],null,true);
 assert.deepEqual(await order(fox),[foxFirst,foxWork,first]);

 // Assignments can no longer be written directly, so their place cannot be changed by hand.
 await actor(teacherA);
 await assert.rejects(db.query("update public.assignments set queue_at='2000-01-01' where class_id=$1",[roomA]));
 await assert.rejects(db.query("insert into public.assignments(class_id,topic,difficulty,target,due_on) values($1,1,0,5,current_date)",[roomA]));

 // B sees A's set by its title only; A and the parent see its questions.
 await actor(teacherB);
 const seenByB = (await call('learner_queues',[fox]))[0].items.find(q => q.id === foxWork);
 assert.equal(seenByB.title,'Fox set'); assert.equal(seenByB.questions,null);
 await actor(teacherA);
 assert.equal((await call('learner_queues',[fox]))[0].items.find(q => q.id === foxWork).questions.length,2);
 await actor(parent);
 assert.equal((await call('learner_queues',[fox]))[0].items.find(q => q.id === foxWork).questions.length,2);
});

async function assignedClassroom(t) {
 const db = await setup();
 t.after(() => db.close());
 const [parent,teacher,login] = [1,2,3].map(n => '00000000-0000-0000-0000-00000000050'+n);
 const insertUser = (id,handle,app = {}) => db.query('insert into auth.users values($1,$2,now(),$3,$4)',
   [id,handle+'@example.test',JSON.stringify({username:handle,portal_account:true}),JSON.stringify(app)]);
 const actor = async (id,role='authenticated') => {
   await db.exec('reset role');
   await db.query("select set_config('request.jwt.claim.sub',$1,false)",[id]);
   await db.exec('set role '+role);
 };
 const call = async (name,...args) => (await db.query(
   'select public.'+name+'('+args.map((_,i)=>'$'+(i+1)).join(',')+') result',args)).rows[0].result;
 await insertUser(parent,'due_parent'); await insertUser(teacher,'due_teacher');
 await actor(parent);
 const fox = await call('add_learner','Moon fox');
 await db.exec('reset role'); await insertUser(login,'moon_fox',{starfall_learner:fox});
 await actor(teacher); const room = await call('create_class','Due class');
 await actor(parent); await call('join_class',fox,room);
 await actor(teacher);
 const first = await call('assign_practice',room,24,0,3,null,[fox]);
 const second = await call('assign_practice',room,24,0,3,null,[fox]);
 await actor(parent);
 const home = await call('assign_practice',null,24,0,3,null,[fox]);
 await actor(login);
 const log = (id, fields) => call('record_device_attempt',String(id).padStart(32,'c'),fox,JSON.stringify({
   Kind:'answer',Topic:24,Difficulty:0,Fact:'24:3 + 4 = 7   ?',Value:1,FirstTry:true,
   Correct:true,Independent:true,Hint:false,Model:false,Seconds:2,Assignment:first,...fields
 }));
 return {db,actor,call,parent,teacher,login,room,fox,first,second,home,log};
}

test('repeated uploads and a retry agree across teacher and parent reports without affecting a sibling', async t => {
 const {actor,call,parent,teacher,login,room,fox,first,second,home,log} = await assignedClassroom(t);
 await actor(parent);
 const sibling = await call('add_learner','Star owl');
 await call('join_class',sibling,room);
 const report = learner => call('learning_report',learner,30);
 const before = await report(sibling);
 await actor(login);
 const answers = [
   {Correct:false,Independent:false,Value:0},
   {FirstTry:false,Independent:false,Hint:true},
   {Fact:'24:2 + 3 = 5   ?',Independent:false,Hint:true},
   {Fact:'24:3 + 6 = 9   ?'}
 ];
 for (const [i,answer] of answers.entries()) {
   await log(i+1,answer);
   await log(i+1,answer); // A reconnect resends the same outbox entry.
   const items = (await call('student_queue',fox)).items;
   const left = new Map(items.map(item => [item.id,item.remaining]));
   assert.equal(left.get(first),[2,2,1,undefined][i]);
   assert.deepEqual([left.get(second),left.get(home)],[3,3]);
 }
 await actor(teacher);
 const teacherReport = await report(fox);
 const [skill] = teacherReport.skills;
 assert.deepEqual([skill.questions,skill.first_correct,skill.independent_correct,skill.mistakes],[3,2,1,1]);
 const assigned = (await call('class_overview',room,30)).assignments.find(a => a.id === first);
 const [result] = assigned.progress;
 assert.deepEqual([result.learner,result.done,result.correct,result.independent,result.mistakes],[fox,3,2,1,1]);
 assert.equal((await call('assignment_mistakes',first)).length,1);
 await actor(parent);
 assert.deepEqual((await report(fox)).skills,teacherReport.skills);
 const after = await report(sibling);
 assert.deepEqual(after.skills,before.skills);
 assert.equal(after.answers,before.answers);
});

test('topic answers advance only assigned work and shorter replays preserve completed sets', async t => {
 const {db,actor,call,parent,teacher,login,room,fox,first,second,home,log} = await assignedClassroom(t);
 await log(1,{Correct:false,Independent:false,Value:0});
 await log(1,{Correct:false,Independent:false,Value:0});
 await log(2,{FirstTry:false,Hint:true});
 await log(3,{Model:true});
 await log(4,{Assignment:'free',Correct:false,Independent:false,Value:0});
 const left = async () => Object.fromEntries((await call('student_queue',fox)).items.map(q => [q.id,q.remaining]));
 assert.deepEqual(await left(),{[first]:1,[second]:3,[home]:3});
 await log(5,{});
 assert.deepEqual(await left(),{[second]:3,[home]:3});
 await actor(teacher);
 const assignments = (await call('class_overview',room,30)).assignments;
 const result = assignments.find(a=>a.id===first).progress[0];
 assert.deepEqual([result.done,result.correct,result.independent,result.mistakes],[3,2,1,1]);
 assert.equal(assignments.find(a=>a.id===second).progress.length,0);
 assert.equal((await call('assignment_mistakes',first)).length,1);
 assert.equal((await call('assignment_mistakes',second)).length,0);
 const mistakes = (await call('mistake_log',fox,new Date(Date.now()-86400000).toISOString(),null)).items;
 assert.deepEqual(mistakes.map(x=>x.assignment).sort(),[first,null].sort());
 await actor(parent);
 assert.equal((await call('assignment_mistakes',home)).length,0);

 // Completing a set stays complete when the next run is shorter but scores higher.
 await actor(teacher);
 const setId = await call('publish_activity',room,'Check replays',JSON.stringify([
   {left:4,op:'+',right:1},{left:7,op:'+',right:1}
 ]));
 await actor(login);
 const play = (id,session,stage,value) => call('record_device_attempt',String(id).padStart(32,'d'),fox,JSON.stringify({
   Kind:'activity_answer',Activity:setId,Topic:0,Difficulty:0,Session:session.repeat(32),Stage:stage,
   Value:value,FirstTry:true,Correct:false,Hint:false,Model:false,Seconds:2
 }));
 await play(10,'a',0,4); await play(11,'a',1,7);
 await play(12,'b',0,5);
 await db.exec('reset role');
 await db.query("update public.device_attempts set recorded_at=now()-interval '2 days' where event->>'Activity'=$1 and event->>'Session'=$2",[setId,'a'.repeat(32)]);
 await actor(teacher);
 const resultForSet = async () => (await call('class_overview',room,30)).activities.find(a=>a.id===setId).results[0];
 const partial = await resultForSet();
 assert.deepEqual([partial.answered,partial.correct,partial.runs],[2,0,2]);
 assert.ok(Date.parse(partial.last_seen)>Date.now()-86400000);
 await actor(login); await play(13,'b',1,8);
 await actor(teacher);
 const completed = await resultForSet();
 assert.deepEqual([completed.answered,completed.correct,completed.runs],[2,2,2]);
});

test('out-of-order set uploads keep gaps open and untagged answers advance only one assignment', async t => {
 const {db,actor,call,parent,teacher,login,room,fox,log} = await assignedClassroom(t);
 const remaining = async () => (await call('student_queue',fox)).items;
 const left = async () => (await remaining()).reduce((sum,q) => sum + q.remaining,0);
 assert.equal(await left(),9);
 await log(1,{Assignment:undefined});
 await log(1,{Assignment:undefined});
 assert.equal(await left(),8);
 await log(2,{Assignment:''});
 await log(3,{Assignment:undefined});
 assert.equal(await left(),6);
 await log(4,{Assignment:undefined});
 assert.equal(await left(),5);
 await actor(teacher);
 const setId=await call('publish_activity',room,'Missing middle',JSON.stringify([
   {left:4,op:'+',right:1},{left:7,op:'+',right:1},{left:2,op:'+',right:4}]));
 await actor(login);
 const play=(id,session,stage,value)=>log(id,{Kind:'activity_answer',Activity:setId,Session:session.repeat(32),Stage:stage,Value:value,Assignment:undefined});
 await play(10,'a',2,6); await play(11,'a',0,5); await play(12,'b',1,8);
 const partial=(await remaining()).find(x=>x.id===setId);
 assert.equal(partial?.stage,1);
 assert.deepEqual(partial.answeredStages,[2]);
 await actor(teacher);
 const [view]=await call('learner_queues',[fox]);
 assert.equal(view.items.find(x=>x.id===setId).done,2);
 const report=await call('class_overview',room,30);
 assert.equal(report.activities.find(x=>x.id===setId).results[0].answered,2);
 await actor(login);
 await play(13,'a',1,8); await play(14,'a',1,8);
 assert.equal((await remaining()).some(x=>x.id===setId),false);
 await actor(teacher);
 const completed=(await call('class_overview',room,30)).activities.find(x=>x.id===setId).results[0];
 assert.deepEqual([completed.answered,completed.correct,completed.runs],[3,3,2]);
 assert.deepEqual((await call('class_board',room,0,0)).rows,[]);
 await actor(parent); await call('set_comparisons',fox,true);
 await actor(login);
 const board = async () => call('student_class_board',fox);
 const initial = await board();
 assert.equal(initial.groups[0].name,'Due class');
 assert.deepEqual(initial.rows,initial.groups[0].rows);
 assert.equal(initial.rows[0].points,4); // One distinct regular fact plus three set facts.
 for (const [i,extra] of [{Hint:true},{Model:true},{Independent:false},{FirstTry:false},{Value:3},{Fact:'0:bad'}].entries())
   await log(20+i,{Topic:0,Fact:'0:2+2',Value:4,Assignment:'free',...extra});
 assert.equal((await board()).rows[0].points,4);
 const facts=[[0,'2+2',4],[1,'5-2',3],[2,'6+4=?10',4],[3,'3*3',9],[4,'8/2',4],
   [15,'Smaller of 3 and 9 = ?',3],[17,'7 is ?',1],[20,'3*4=?12',4],[23,'3 ? 5 = 15',2],[24,'4 − 2 = 3   ?',0]];
 for (const [i,[Topic,fact,Value]] of facts.entries())
   await log(30+i,{Topic,Fact:Topic+':'+fact,Value,Difficulty:1,Assignment:'free'});
 assert.equal((await board()).rows[0].points,24);
 for (let i=0;i<12;i++) await log(50+i,{Topic:0,Fact:'0:9+'+i,Value:9+i,Assignment:'free'});
 const gameRows=(await board()).rows;
 assert.deepEqual([gameRows[0].questions,gameRows[0].points],[20,30]);
 await actor(teacher);
 assert.deepEqual((await call('class_board',room,0,0)).rows,gameRows);
 await assert.rejects(db.query('select private.weekly_scores($1)',[room]));
 await actor(parent);
 assert.deepEqual((await call('class_board',room,0,0)).rows,gameRows);
 await call('set_comparisons',fox,false);
 await actor(login); assert.deepEqual((await board()).rows,[]);
});
