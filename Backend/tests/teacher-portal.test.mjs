import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const script = file => readFile(new URL('../dashboard/' + file, import.meta.url), 'utf8');
const insights = await script('insights.js');
const portal = await script('portal.js');
const text = await script('i18n.js');
const api = runInNewContext(insights + '\n;({classRecommendations, learnerRecommendation, readyToLevelUp, generateQuestions})',
  {pct: (n, d) => d ? Math.round(100 * n / d) : null});

test('helped first answers do not trigger promotion or hide the need for practice', () => {
  const skill = {learner: 'a', topic: 2, difficulty: 0, questions: 10, first: 10, first_correct: 10, independent_correct: 4};
  assert.equal(api.readyToLevelUp([skill]), undefined);
  assert.equal(api.learnerRecommendation({skills: [skill]}).accuracy, 40);
  assert.equal(api.classRecommendations({skills: [skill]})[0].accuracy, 40);
  const strong = {...skill, independent_correct: 9};
  assert.equal(api.learnerRecommendation({skills: [strong]}).kind, 'ready');
  assert.equal(api.classRecommendations({skills: [strong]}).length, 0);
});

test('a short question pool produces distinct questions, never filler duplicates', () => {
  const questions = api.generateQuestions(7, 0, 10);
  assert.equal(questions.length, 5);
  assert.equal(new Set(questions.map(q => q.left)).size, questions.length);
  assert.ok(questions.every(q => q.left === q.right && q.op === '-'));
});

test('the portal has a readable sample for every supported topic and level', () => {
  const parser = portal.slice(portal.indexOf('function answerLabel'), portal.indexOf('const displayFact'));
  const translate = portal.slice(portal.indexOf('function t(key, vars)'), portal.indexOf('const locale ='));
  const samples = runInNewContext([text, translate, parser, insights, 'TOPICS_EN.flatMap((_, i) => [0,1].map(level => puzzleExample(i,level)))'].join('\n'),
    {lang: 'en'});
  assert.ok(samples.length === 50);
  for (const q of samples) assert.match(q, /^(?!.*undefined)[^:]+\?[^:]*$/);
});

test('a date-only deadline stays on its calendar day west of UTC', () => {
  const previous = process.env.TZ;
  try {
    process.env.TZ = 'America/Los_Angeles';
    const dateText = runInNewContext(['const locale = () => "en-GB";',
      ...portal.split('\n').filter(line => /^const (dateText|dayDate) =/.test(line)), 'dateText'].join('\n'));
    assert.equal(dateText('2026-03-08'), '8 Mar 2026');
    assert.equal(dateText('2026-03-08T01:00:00Z'), '7 Mar 2026');
  } finally {
    if (previous === undefined) delete process.env.TZ;
    else process.env.TZ = previous;
  }
});

test('new practice follows the lesson path without changing saved topic or difficulty IDs', () => {
  const choices = portal.split('\n').filter(line => /^const (practiceOrder|practiceLevels) =/.test(line));
  const order = runInNewContext([text, ...choices, '({topics: practiceOrder.map(i => TOPICS_EN[i]), levels: practiceLevels})'].join('\n'));
  assert.deepEqual([...order.levels], [0, 1]);
  assert.equal(order.topics.length, 25);
  assert.equal(new Set(order.topics).size, 25);
  assert.equal(order.topics.at(-1), 'Mixed maths');
  const strong = {first: 12, questions: 12, independent_correct: 12, difficulty: 1, topic: 4};
  assert.equal(api.readyToLevelUp([strong]), undefined);
  const old = {...strong, difficulty: 2, independent_correct: 1};
  assert.equal(api.learnerRecommendation({skills: [old]}), null);
  assert.equal(api.classRecommendations({skills: [old]}).length, 0);
});

test('both progress scores count the same regular first tries, excluding retries and sets', async () => {
  const views = await script('views.js');
  const summary = runInNewContext(views.slice(views.indexOf('function practiceSummary('),
    views.indexOf('function studentProgress(')) + '\npracticeSummary', {num: String});
  const result = summary({answers: 70, correct: 42, independent: 8, skills: [
    {questions: 8, first_correct: 6}, {questions: 4, first_correct: 3}
  ]});
  assert.equal(result.independent, '8 / 12');
  assert.equal(result.correct, '9 / 12');
  assert.equal(summary({skills: [], answers: 4, independent: 0}).correct, '—');
});

test('demo questions match the topics, expected answers and mistake labels', async () => {
  const fixture = await readFile(new URL('../scripts/fixture-portal.mjs', import.meta.url), 'utf8');
  const factories = fixture.slice(fixture.indexOf('const topics = [['), fixture.indexOf('let attemptNo'));
  const {factFor, factAnswer, typed} = runInNewContext(factories + '\n;({factFor, factAnswer, typed})',
    {random: Math.random, pick: list => list[0]});
  for (const level of [0, 1]) for (let i = 0; i < 30; i++) {
    const ten = factFor(2, '+', level);
    const [, left, right] = ten.match(/^2:(\d+)\+(\d+)=\?10$/);
    assert.equal(Number(left) + Number(right), 10);
    assert.equal(factAnswer(ten), Number(right));
    assert.notEqual(typed(ten, false), Number(right));
    const doubles = factFor(8, '+', level);
    assert.match(doubles, /^8:(\d+)\+\1$/);
  }
});

test('group cards, roster and topic rows use regular practice even when sets were replayed', () => {
  const {practiceOverview, practiceTopics} = runInNewContext(insights + '\n;({practiceOverview, practiceTopics})', {practiceOrder: [14, 0, 1]});
  const skills = [{learner: 'a', topic: 0, first: 3, first_correct: 2},
    {learner: 'a', topic: 14, first: 4, first_correct: 4}, {learner: 'a', topic: 0, first: 1, first_correct: 0}];
  const result = practiceOverview({students: [{id: 'a', first: 11, first_correct: 9}, {id: 'b', first: 2, first_correct: 1}], skills});
  assert.deepEqual(result.students.map(s => [s.first, s.first_correct]), [[8, 6], [0, 0]]);
  const rows = practiceTopics(skills.map(({first, ...s}) => ({...s, questions: first})));
  assert.deepEqual(Array.from(rows, r => [r.topic, r.questions, r.first_correct]), [[14, 4, 4], [0, 4, 2]]);
});

test('one strong pupil cannot put classmates or helped answers into a higher level', () => {
  const ready = runInNewContext(insights + '\nreadyLearners', {pct: (n,d) => 100*n/d});
  const skill = {learner: 'a', topic: 24, difficulty: 0, first: 12, independent_correct: 11};
  const result = ready([skill, {...skill, learner: 'b', independent_correct: 2},
    {...skill, learner: 'c', first: 2, independent_correct: 2}]);
  assert.equal(result.topic, 24);
  assert.deepEqual([...result.members], ['a']);
});

test('a new group assignment requires an explicit audience and preserves a targeted send', () => {
  let choose;
  const targetPicker = runInNewContext(portal.slice(portal.indexOf('function targetPicker(')) + '\ntargetPicker', {
    membersOf: () => ['ada', 'bora'], findLearner: id => ({id}),
    studentPicker: (_, ids) => ({value: () => ids}),
    h: () => ({replaceChildren() {}}), t: key => key,
    segmented: (options, value, change) => {
      assert.deepEqual(Array.from(options, option => option[0]), ['class', 'students']);
      choose = change;
    }
  });
  const group = targetPicker('room');
  assert.equal(group.members().length, 0);
  assert.throws(() => group.value(), /chooseStudents/);
  choose('class');
  assert.equal(group.value(), null);
  assert.deepEqual([...group.members()], ['ada', 'bora']);
  choose('students');
  assert.throws(() => group.value(), /chooseStudents/);
  assert.deepEqual([...targetPicker('room', ['ada']).value()], ['ada']);
});

test('a blocked clipboard does not mark one-time cards as saved', async () => {
  const accounts = await script('accounts.js');
  const copy = portal.slice(portal.indexOf('async function copyText('), portal.indexOf('// Student checklist'));
  const cards = accounts.slice(accounts.indexOf('function showLoginCards('), accounts.indexOf('function printCards('));
  let actions, copied = false;
  const prompts = [];
  const show = runInNewContext([copy, cards, 'showLoginCards'].join('\n'), {
    navigator: {clipboard: {async writeText() { if (!copied) throw Error('denied'); }}},
    t: key => key, h() {}, stackOnPhone: x => x, toast() {}, icon() {}, formatCode: () => '', modal: config => { actions = config.actions; },
    confirmDialog: async message => { prompts.push(message); return message === 'copyPrivateList'; }
  });
  show([{nickname: 'Sample'}], 'Group');
  const run = key => actions.find(a => a.label === key).run();
  await run('copyList');
  assert.equal(await run('done'), false);
  assert.deepEqual(prompts, ['copyPrivateList', 'cardsNotSavedConfirm']);
  copied = true;
  await run('copyList');
  assert.equal(await run('done'), undefined);
  assert.equal(prompts.length, 3);
});

test('all custom set topics constrain generated questions and previous mistakes', () => {
  const {SET_TOPICS, generateQuestions, fitsSetTopic, topicQuestion, inferSetTopic} =
    runInNewContext(insights + '\n;({SET_TOPICS, generateQuestions, fitsSetTopic, topicQuestion, inferSetTopic})');
  const signs = ['+', '-', '-', '*', '/', '+-*/', '-', '-', '+', '+', '+', '+', '+', '-',
    '', '', '', '', '', '/', '', '+-', '*/', '', ''];
  const mixed = ['0:4+2', '1:8-4', '3:2*4', '4:16/2', '9+0', '8-1', '6/0', '8:3+3', '2:7+3=?10'];
  for (const [topic, allowed] of signs.entries()) {
    assert.equal(SET_TOPICS.includes(topic), !!allowed);
    for (const level of [0, 1]) {
      const qs = generateQuestions(topic, level, 20, mixed);
      assert.equal(qs.length > 0, Boolean(allowed));
      assert.ok(qs.every(q => allowed.includes(q.op) && fitsSetTopic(q, topic)));
      assert.equal(new Set(qs.map(q => q.left + q.op + q.right)).size, qs.length);
    }
  }
  assert.equal(topicQuestion('0:4+2', 1), null);
  assert.equal(topicQuestion('1:9-2', 0), null);
  assert.equal(topicQuestion('8:3+3', 0), null);
  assert.equal(topicQuestion('9-1', 1).op, '-');
  assert.equal(fitsSetTopic({left: 3, op: '+', right: 4}, 8), false);
  assert.equal(fitsSetTopic({left: 10, op: '/', right: 5}, 19), false);
  assert.equal(inferSetTopic([{left: 7, op: '-', right: 4}, {left: 5, op: '*', right: 4}]), 5);
});

test('generated cards meet sign-in requirements and each invitation stays with one student', async () => {
  const accounts = await script('accounts.js');
  const make = runInNewContext(accounts.slice(accounts.indexOf('const CARD_WORDS'), accounts.indexOf('const TURKISH_LETTERS')) + '\nmakePassword', {crypto: globalThis.crypto});
  for (let i = 0; i < 1000; i++) {
    const password = make();
    assert.match(password, /^[a-z]{4,}-[a-z]{3,}-[0-9]{3}$/);
    assert.ok(password.length >= 12);
  }
  const parse = runInNewContext(accounts.slice(accounts.indexOf('const EMAIL_AT_END'), accounts.indexOf('async function sendInvites')) + '\nsplitNameEmail');
  const input = ['Ada', 'Bora Doe parent@example.test', 'Can', 'Sena, second@example.test'];
  assert.deepEqual(input.map(parse).map(r => [r.name, r.email]), [
    ['Ada', ''], ['Bora Doe', 'parent@example.test'], ['Can', ''], ['Sena', 'second@example.test']
  ]);
});

test('topic rows keep helped answers separate and preserve missing evidence', () => {
  const topics = runInNewContext(insights + '\npracticeTopics', {practiceOrder: [0, 1]});
  const rows = topics([{topic: 0, questions: 4, first_correct: 4, independent_correct: 2},
    {topic: 0, questions: 3, first_correct: 2, independent_correct: 1}, {topic: 1, questions: 1, first_correct: 1}]);
  assert.deepEqual(Array.from(rows, r => [r.questions, r.first_correct, r.independent_correct]), [[7,6,3],[1,1,null]]);
});

test('check-ins use regular first answers with help, not all taps or question set replays', () => {
  const {practiceOverview, attentionReasons} = runInNewContext(insights + '\n;({practiceOverview, attentionReasons})',
    {pct: (n,d) => d ? Math.round(100*n/d) : null, t: (key, fields) => ({key, ...fields}), daysSince: () => 1});
  const base = {id: 'a', last_seen: 'today', answers: 100, help: 90, supported: 60};
  const overview = n => practiceOverview({students: [base], skills: [
    {learner: 'a', first: 6, first_correct: 6, supported: 1}, {learner: 'a', first: 4, first_correct: 4, supported: n}
  ]}).students[0];
  assert.equal(attentionReasons(overview(1)).length, 0);
  assert.deepEqual(attentionReasons(overview(2))[0].text, {key: 'reasonHelp', n: 3, total: 10});
});

test('a shared computer cannot transfer a child before the adult confirms the account', async () => {
  const views = await script('views.js');
  const code = views.slice(views.indexOf('async function claimPending()'), views.indexOf('const base64 ='));
  const calls = [];
  let approved = false;
  const claim = runInNewContext(code + '\nclaimPending', {
    state: {username: 'Sample', role: 'parent'}, pendingClaim: () => 'example', store: {set() {}},
    t: (key, params) => key === 'confirmLink' ? params.user : key,
    confirmDialog: async message => { assert.equal(message, 'Sample'); return approved; },
    rpc: async action => { calls.push(action); return 'sample-child'; },
    invalidate() {}, loadState() {}, history: {replaceState() {}}, render() {}, findLearner() {}, toast() {}
  });
  assert.equal(await claim(), false);
  assert.deepEqual(calls, []);
  approved = true;
  assert.equal(await claim(), true);
  assert.deepEqual(calls, ['claim_learner']);
});

test('three first-try counts reconcile without treating all other correct answers as hints', () => {
  const split = runInNewContext(insights + '\nfirstTryBreakdown');
  for (let total = 1; total <= 25; total++) for (let correct = 0; correct <= total; correct++) {
    for (let independent = 0; independent <= correct; independent++) {
      const row = split(total, correct, independent);
      assert.equal(row.independent + row.other, correct);
      assert.equal(row.independent + row.other + row.incorrect, total);
      assert.ok(Math.min(...Object.values(row)) >= 0);
    }
  }
  for (const invalid of [[0,0,0],[5,4,null],[5,4,5],[5,6,4],[5,4,-1]]) assert.equal(split(...invalid), null);
});

test('practice suggestions count only students with enough evidence at this exact level', () => {
  const skill = {learner: 'a', topic: 1, difficulty: 1, first: 5, first_correct: 5, independent_correct: 3};
  const rows = api.classRecommendations({skills: [
    skill, {...skill, learner: 'b', first: 10, first_correct: 9, independent_correct: 7},
    {...skill, learner: 'c', first: 4, first_correct: 4, independent_correct: 0},
    {...skill, learner: 'd', independent_correct: null}, {...skill, difficulty: 0, independent_correct: 5},
    {...skill, topic: 2, independent_correct: 5}
  ]});
  assert.equal(rows.length, 1);
  assert.equal(rows[0].assessed, 2);
  assert.deepEqual([...rows[0].struggling], ['a']);
  assert.equal(api.learnerRecommendation({skills: [{...skill, questions: 4}]}), null);
  assert.equal(api.learnerRecommendation({skills: [{...skill, questions: 5}]}).kind, 'weak');
});

test('progress compares independent first tries at matching topics and levels only', () => {
  const compare = runInNewContext(insights + '\ncompareSkill', {pct: (n,d) => Math.round(n * 100 / d)});
  const current = {topic: 2, difficulty: 0, questions: 10, first_correct: 9, independent_correct: 8};
  const older = {...current, questions: 5, first_correct: 5, independent_correct: 2};
  assert.deepEqual({...compare(current, older)}, {now: 80, before: 40, change: 40});
  assert.equal(compare(older, current).change, -40);
  assert.equal(compare(current, current).change, 0);
  for (const other of [null, {...older, topic: 1}, {...older, difficulty: 1}, {...older, independent_correct: null},
    {...older, questions: 4, first_correct: 3}, {...older, independent_correct: 6}]) {
    assert.equal(compare(current, other), null);
    if (other) assert.equal(compare(other, current), null);
  }
});

test('earlier periods abut current reports, including single days, leap years and clock changes', () => {
  const saved = process.env.TZ;
  try {
    process.env.TZ = 'America/Los_Angeles';
    const previous = runInNewContext([
      ...portal.split('\n').filter(line => /^const (dayDate|timeZone|rangeArgs|isoDay) =/.test(line)),
      portal.slice(portal.indexOf('function previousPeriod('), portal.indexOf('function getPreviousReport(')), 'previousPeriod'
    ].join('\n'));
    const since = '2027-01-01T10:15:12.123456+00:00';
    for (const n of [7, 30, 90]) {
      const range = previous(n, since);
      assert.equal(range.until, since);
      assert.equal(Date.parse(range.until) - Date.parse(range.since), n * 86400000);
    }
    assert.equal(previous(30, undefined), null);
    for (const [from, to, start, end] of [
      ['2024-03-01','2024-03-01','2024-02-29T08:00:00.000Z','2024-03-01T08:00:00.000Z'],
      ['2026-03-09','2026-03-11','2026-03-06T08:00:00.000Z','2026-03-09T07:00:00.000Z'],
      ['2026-11-02','2026-11-02','2026-11-01T07:00:00.000Z','2026-11-02T08:00:00.000Z']
    ]) {
      const r = previous({from, to});
      assert.equal(r.since, start); assert.equal(r.until, end);
    }
  } finally { if (saved == null) delete process.env.TZ; else process.env.TZ = saved; }
});

test('repeated mistakes never guess a level or override a short sample', () => {
  const skill = {topic: 1, difficulty: 1, questions: 8, first_correct: 7, independent_correct: 6};
  const suggest = skills => api.learnerRecommendation({skills, repeated: [{fact: '1:8-3'}]});
  assert.equal(suggest([skill]).difficulty, 1);
  assert.equal(suggest([{...skill, questions: 2, first_correct: 2, independent_correct: 2}]), null);
  assert.equal(suggest([skill, {...skill, difficulty: 0}]), null);
});

test('returning to a report refreshes once and preserves drafts, previous results and newer navigation', async () => {
  const views = await script('views.js');
  const code = views.slice(views.indexOf('let refreshingOnReturn'), views.indexOf('// ---------- Shell'));
  let open = false, calls = 0, renders = 0, fail = false, block;
  const body = {};
  const data = {role: 'teacher', classes: [{id: 'room', owner: true}], learners: []};
  const ctx = {
    session: {}, state: data, renderVersion: 1, portalVersion: 1, view: 'teacher',
    window: {scrollY: 0, addEventListener() {}}, location: {hash: '#/class/room'},
    document: {body, activeElement: body, visibilityState: 'visible', querySelector: () => open, addEventListener() {}},
    route: () => ctx.location.hash.slice(2).split('/'), rpc: async () => { calls++; return data; },
    overviews: new Map(), reports: new Map(),
    getOverview: async (id, cache) => { if (fail) throw Error('offline'); await block; cache.set(id, calls); },
    invalidate: () => ctx.overviews.clear(), chooseView() {}, render() { renders++; }
  };
  const refresh = runInNewContext(code + '\nrefreshOnReturn', ctx);
  await Promise.all([refresh(), refresh()]);
  assert.deepEqual([calls, renders, ctx.overviews.get('room')], [1, 1, 1]);
  open = true;
  await refresh();
  open = false;
  for (const hash of ['#/settings', '#/class/room/students', '#/student/id/access']) {
    ctx.location.hash = hash;
    await refresh();
  }
  assert.equal(calls, 1);
  ctx.location.hash = '#/class/room';
  fail = true;
  await refresh();
  fail = false;
  for (const interrupt of [() => { ctx.portalVersion++; }, () => { ctx.renderVersion++; }, () => { open = true; }]) {
    let finish;
    block = new Promise(resolve => { finish = resolve; });
    const pending = refresh();
    await new Promise(resolve => setImmediate(resolve));
    interrupt();
    finish();
    await pending;
  }
  assert.deepEqual([calls, renders, ctx.overviews.get('room')], [5, 1, 1]);
});
