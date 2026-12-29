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
  const parser = portal.slice(portal.indexOf('function parseFact'), portal.indexOf('const displayFact'));
  const samples = runInNewContext([text, parser, insights, 'TOPICS_EN.flatMap((_, i) => [0,1,2].map(level => puzzleExample(i,level)))'].join('\n'),
    {OPS: {'+':'+', '-':'−', '*':'×', '/':'÷'}});
  assert.ok(samples.length > 0);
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
  assert.equal(order.topics.length, 14);
  assert.equal(new Set(order.topics).size, 14);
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
