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
    membersOf: () => ['ada', 'bora'], findLearner: id => ({id}), groupsOf: () => [],
    studentPicker: (_, ids) => ({value: () => ids}), select: () => ({addEventListener() {}}),
    h: () => ({replaceChildren() {}}), t: key => key, GROUPS_ENABLED: false,
    segmented: (_, value, change) => { choose = change; }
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
