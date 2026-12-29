import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {runInNewContext} from 'node:vm';

const read = path => readFile(new URL(path, import.meta.url), 'utf8');
const [labels, portal, insights, curriculum] = await Promise.all([
  read('../dashboard/i18n.js'), read('../dashboard/portal.js'), read('../dashboard/insights.js'),
  read('../../Assets/Scripts/Logic/StarfallCurriculum.cs')
]);
// Use the same pure rendering functions that the portal runs, without starting a browser session.
const block = (start, end) => portal.slice(portal.indexOf(start), portal.indexOf(end, portal.indexOf(start)));
const lessonModel = lang => runInNewContext([
  labels, block('function t(key, vars)', 'const locale ='), block('function answerLabel(', 'const displayFact ='), insights,
  '({TOPICS_EN,TOPICS_TR,LESSON_STAGES,parseFact,answerLabel,puzzleExample,readyToLevelUp,learnerRecommendation,questionFromFact,SET_TOPICS,generateQuestions,validQuestion})'
].join('\n'), {lang, pct: (n,d) => Math.round(n * 100 / d)});

test('portal stages and 25 topic IDs match Unity, with two distinct examples per topic', () => {
  const names = [...curriculum.match(/string\[\] Names = \{([^}]+)\}/)[1].matchAll(/"([^"]+)"/g)].map(m => m[1]);
  const path = curriculum.match(/int\[\] Path = \{([^}]+)\}/)[1].split(',').map(Number);
  for (const lang of ['en','tr']) {
    const model = lessonModel(lang);
    assert.deepEqual([...model.TOPICS_EN], names);
    assert.equal(model.TOPICS_TR.length, 25);
    assert.deepEqual([...model.LESSON_STAGES.flat()], path);
    for (const stage of model.LESSON_STAGES) {
      assert.equal(stage.length, 5);
      for (const id of stage) {
        const easy = model.puzzleExample(id,0), medium = model.puzzleExample(id,1);
        assert.notEqual(easy,medium);
        for (const text of [easy,medium]) { assert.match(text,/\?/); assert.doesNotMatch(text,/undefined|NaN|^\d+:/); }
      }
    }
  }
});

test('mistakes show real answer labels and the original puzzle format', () => {
  const m = lessonModel('en');
  for (const [fact, answer] of [['14:4+1',5],['15:Smaller of 7 and 2 = ?',2],['16:8-1',7],
    ['17:7 is ?','Odd'],['18:3*4',12],['19:10/2',5],['20:3*4=?12',4],['23:8 ? 2 = 4','÷'],
    ['24:17 − 9 = 8   ?','True'],['24:3 + 5 = 6   ?','False']]) assert.equal(m.parseFact(fact).answer,answer);
  assert.equal(m.answerLabel(17,0),'Even'); assert.equal(m.answerLabel(23,2),'×');
  assert.equal(lessonModel('tr').answerLabel(24,1),'Doğru');
  assert.equal(m.parseFact('18:3*4').text,'4 + 4 + 4 = ?');
  assert.equal(m.questionFromFact('24:3 + 5 = 6   ?'),null);
  for (const topic of m.SET_TOPICS) for (const level of [0,1]) {
    const questions = m.generateQuestions(topic,level,5);
    assert.equal(questions.length,5); assert.ok(questions.every(m.validQuestion));
  }
});

test('recommendations count independent first tries and stop at Medium', () => {
  const m = lessonModel('en');
  const skill = {topic:24,difficulty:0,questions:10,first_correct:10,independent_correct:5};
  assert.equal(m.readyToLevelUp([skill]),undefined);
  assert.equal(m.learnerRecommendation({skills:[skill]}).accuracy,50);
  skill.independent_correct=10;
  assert.equal(m.learnerRecommendation({skills:[skill]}).difficulty,1);
  skill.difficulty=1;
  assert.equal(m.learnerRecommendation({skills:[skill]}),null);
});
