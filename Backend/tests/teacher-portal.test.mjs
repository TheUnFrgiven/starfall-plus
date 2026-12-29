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
