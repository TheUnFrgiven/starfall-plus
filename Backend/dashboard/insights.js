'use strict';
/* Starfall+ Learning Portal: attention signals, recommendations and question sets.
   Recommendations use first-try answers in regular play, so supported learning is never
   counted as independent success. */

// Group and learner summaries count the same regular first tries. Exact question
// sets have their own results and can be replayed, so never add them to these figures.
function practiceBy(skills, key) {
  const totals = new Map();
  for (const skill of skills) {
    const id = skill[key], row = totals.get(id) || {first: 0, first_correct: 0, independent_correct: 0, supported: 0};
    row.first += skill.first ?? skill.questions;
    row.first_correct += skill.first_correct;
    row.supported += skill.supported ?? 0;
    row.independent_correct = row.independent_correct == null || skill.independent_correct == null ? null : row.independent_correct + skill.independent_correct;
    totals.set(id, row);
  }
  return totals;
}
function practiceOverview(report) {
  const totals = practiceBy(report.skills, 'learner');
  return {...report, students: report.students.map(s => ({...s, first: 0, first_correct: 0, supported: 0, ...totals.get(s.id)}))};
}
function practiceTopics(skills) {
  const totals = practiceBy(skills, 'topic');
  return practiceOrder.filter(topic => totals.get(topic)?.first).map(topic => {
    const {first, first_correct, independent_correct} = totals.get(topic);
    return {topic, questions: first, first_correct, independent_correct};
  });
}

// A short run can show counts, but should not colour a topic or trigger a comparison.
const minPractice = 5;
function firstTryBreakdown(total, correct, independent) {
  if (![total, correct, independent].every(Number.isInteger) || independent < 0 ||
      correct < independent || total < correct || !total) return null;
  return {independent, other: correct - independent, incorrect: total - correct};
}

function compareSkill(current, previous) {
  if (!previous || current.topic !== previous.topic || current.difficulty !== previous.difficulty) return null;
  for (const row of [current, previous]) {
    if (row.questions < minPractice || !firstTryBreakdown(row.questions, row.first_correct, row.independent_correct)) return null;
  }
  const before = pct(previous.independent_correct, previous.questions);
  const now = pct(current.independent_correct, current.questions);
  return {before, now, change: now - before};
}

function attentionReasons(s) {
  const reasons = [];
  if (!s.last_seen) reasons.push({kind: 'warn', text: t('reasonNever')});
  else if (daysSince(s.last_seen) >= 7) reasons.push({kind: 'warn', text: t('reasonInactive', {n: daysSince(s.last_seen)})});
  const accuracy = pct(s.first_correct, s.first);
  if (s.first >= minPractice && accuracy < 50) reasons.push({kind: 'bad', text: t('reasonLowAccuracy', {n: s.first_correct, total: s.first})});
  const recent = pct(s.recent_correct, s.recent_first), previous = pct(s.previous_correct, s.previous_first);
  if (s.recent_first >= minPractice && s.previous_first >= minPractice && previous - recent >= 15) reasons.push({kind: 'bad', text: t('reasonDropping', {before: previous, now: recent})});
  if (s.first >= minPractice && s.supported / s.first >= 0.3) reasons.push({kind: 'warn', text: t('reasonHelp', {n: s.supported, total: s.first})});
  return reasons;
}
// Skills where several students struggle, most widespread first.
function classRecommendations(overview) {
  const bySkill = new Map();
  for (const s of overview.skills) {
    if (s.difficulty > 1 || s.first < minPractice || s.independent_correct == null) continue;
    const key = s.topic + ':' + s.difficulty;
    const entry = bySkill.get(key) || {topic: s.topic, difficulty: s.difficulty, first: 0, correct: 0, assessed: 0, struggling: []};
    entry.assessed++;
    entry.first += s.first; entry.correct += s.independent_correct;
    if (s.independent_correct / s.first < 0.7) entry.struggling.push(s.learner);
    bySkill.set(key, entry);
  }
  const list = [...bySkill.values()].filter(e => e.struggling.length)
    .sort((a, b) => b.struggling.length - a.struggling.length || a.correct / a.first - b.correct / b.first);
  return list.slice(0, 3).map(e => ({...e, accuracy: pct(e.correct, e.first)}));
}
// Strong skills at a level that is ready for the next difficulty.
function readyToLevelUp(skills) {
  return skills.filter(s => s.difficulty === 0 && (s.first ?? s.questions) >= 10 && pct(s.independent_correct, s.first ?? s.questions) >= 85)
    .sort((a, b) => (b.first ?? b.questions) - (a.first ?? a.questions))[0];
}
// Only name pupils whose own regular first tries support a step up.
function readyLearners(skills) {
  const best = readyToLevelUp(skills);
  if (!best) return null;
  const members = skills.filter(s => s.topic === best.topic && readyToLevelUp([s])).map(s => s.learner);
  return {topic: best.topic, members};
}
// One learner's weakest skill from their report.
function learnerRecommendation(report) {
  const weak = (report.skills || []).filter(s => s.difficulty <= 1 && s.questions >= minPractice && s.independent_correct != null && s.independent_correct / s.questions < 0.7)
    .sort((a, b) => a.independent_correct / a.questions - b.independent_correct / b.questions || b.questions - a.questions)[0];
  if (weak) return {kind: 'weak', topic: weak.topic, difficulty: weak.difficulty, accuracy: pct(weak.independent_correct, weak.questions), questions: weak.questions};
  // A repeated fact carries a topic but no level. Do not guess Easy when the
  // student only played Medium or when the evidence spans multiple levels.
  for (const item of report.repeated || []) {
    const match = /^(\d+):/.exec(item.fact);
    if (!match) continue;
    const topic = Number(match[1]);
    const levels = (report.skills || []).filter(s => s.topic === topic && s.questions > 0);
    if (levels.length === 1 && levels[0].difficulty <= 1 && levels[0].questions >= minPractice)
      return {kind: 'repeat', topic, difficulty: levels[0].difficulty};
  }
  const ready = readyToLevelUp(report.skills || []);
  if (ready) return {kind: 'ready', topic: ready.topic, difficulty: ready.difficulty + 1, from: ready.difficulty};
  return null;
}

// A custom question set stores a binary equation. Other formats are delivered by topic.
const SET_TOPICS = [0, 1, 7, 2, 8, 9, 6, 13, 10, 11, 12, 3, 4, 19, 21, 22, 5];
function puzzleExample(id, level) {
  const keys = [
    ['3+4','8+7'], ['8-3','17-9'], ['7+3=?10','3+7=?10'], ['3*2','7*6'], ['12/4','42/6'],
    ['2*3','48/8'], ['17+3=?20','8+12=?20'], ['4-4=?0','9-9=?0'], ['4+4','9+9'], ['3+4','8+9'],
    ['4+2','16+2'], ['10+5','40+5'], ['20+10','80+10'], ['4+3=?7','7+9=?16'],
    ['4+1','14+1'], ['Bigger of 2 and 7 = ?', 'Smaller of 17 and 13 = ?'], ['6-1','17-1'], ['7 is ?', '18 is ?'],
    ['3*3','4*7'], ['8/2','18/2'], ['3*4=?12','4*8=?32'], ['8-2','8+9'], ['2*3','42/6'],
    ['3 ? 2 = 6','18 ? 3 = 6'], ['3 + 4 = 7   ?', '14 − 6 = 9   ?']
  ];
  return parseFact(id + ':' + keys[id][level]).text;
}

// ---------- Question sets ----------
// Exact sets use two operands. For missing-addend exercises the inverse
// subtraction is the equivalent two-operand question.
function setOperations(topic) {
  switch (topic) {
    case 0: case 8: case 9: case 10: case 11: case 12: return ['+'];
    case 1: case 2: case 6: case 7: case 13: return ['-'];
    case 3: return ['*'];
    case 4: case 19: return ['/'];
    case 21: return ['+', '-'];
    case 22: return ['*', '/'];
    case 5: return ['+', '-', '*', '/'];
    default: return [];
  }
}
function fitsSetTopic(q, topic) {
  if (!validQuestion(q) || !setOperations(topic).includes(q.op)) return false;
  switch (topic) {
    case 2: return q.left === 10;
    case 6: return q.left === 20;
    case 7: case 8: return q.left === q.right;
    case 9: return Math.abs(q.left - q.right) === 1;
    case 10: case 11: case 12: {
      const step = [2, 5, 10][topic - 10];
      return q.right === step && q.left % step === 0;
    }
    case 19: return q.right === 2;
    default: return true;
  }
}
function inferSetTopic(questions) {
  // Historical question sets have no topic field. Preserve every row on resend.
  return [0, 1, 3, 4, 21, 22].find(id => questions.every(q => fitsSetTopic(q, id))) ?? 5;
}
const between = (low, high) => low + Math.floor(Math.random() * (high - low + 1));
function makeQuestion(topic, level) {
  const limit = [10, 20, 100][level], small = [5, 10, 20][level];
  const add = () => { const a = between(0, limit); return {left: a, op: '+', right: between(0, limit - a)}; };
  const sub = () => { const a = between(1, limit); return {left: a, op: '-', right: between(0, a)}; };
  const mul = () => ({left: between(1, [5, 10, 12][level]), op: '*', right: between(1, [3, 10, 12][level])});
  const div = () => { const b = between(1, [5, 10, 12][level]), answer = between(1, [3, 10, 12][level]); return {left: b * answer, op: '/', right: b}; };
  switch (topic) {
    case 0: return add();
    case 1: return sub();
    case 2: return {left: 10, op: '-', right: between(level === 0 ? 5 : 0, 10)};
    case 3: return mul();
    case 4: return div();
    case 19: return {left: between(1, small) * 2, op: '/', right: 2};
    case 21: return between(0, 1) ? add() : sub();
    case 22: return between(0, 1) ? mul() : div();
    case 5: return [add, sub, mul, div][between(0, 3)]();
    case 6: return {left: 20, op: '-', right: between(0, 20)};
    case 7: { const a = between(1, small); return {left: a, op: '-', right: a}; }
    case 8: { const a = between(level === 2 ? 6 : 1, small); return {left: a, op: '+', right: a}; }
    case 9: { const a = between(level === 2 ? 6 : 1, small); return {left: a, op: '+', right: a + 1}; }
    case 10: case 11: case 12: { const step = [2, 5, 10][topic - 10]; return {left: between(1, small) * step, op: '+', right: step}; }
    default: { const total = between(2, limit); return {left: total, op: '-', right: between(0, total)}; }
  }
}
// Rewrites a recorded fact (game key or activity equation) as an activity question.
function questionFromFact(fact) {
  const m = String(fact || '').replace(/^\d+:/, '').replaceAll(' ', '').match(/^(\d+)([+*/-])(\d+)(?:=\?(\d+))?$/);
  if (!m) return null;
  const a = Number(m[1]), b = Number(m[3]), op = m[2];
  if (m[4] !== undefined) { const result = Number(m[4]); if (op === '*') return {left: result, op: '/', right: a}; return op === '+' ? {left: result, op: '-', right: a} : {left: a, op: '-', right: b}; }
  return {left: a, op, right: b};
}
function validQuestion(q) {
  if (!q || ![q.left, q.right].every(n => Number.isInteger(n) && n >= 0 && n <= 999)) return false;
  return q.op === '+' ? q.left + q.right <= 999 : q.op === '-' ? q.left >= q.right : q.op === '*' ? q.left * q.right <= 999 : q.op === '/' ? q.right > 0 && q.left % q.right === 0 : false;
}
function topicQuestion(fact, topic) {
  const match = /^(\d+):/.exec(fact);
  if (match && topic !== 5 && Number(match[1]) !== topic) return null;
  const question = questionFromFact(fact);
  return fitsSetTopic(question, topic) ? question : null;
}
function generateQuestions(topic, level, count = 10, facts = []) {
  if (!SET_TOPICS.includes(topic)) return [];
  const out = [], seen = new Set();
  const push = q => { const k = q && q.left + q.op + q.right; if (fitsSetTopic(q, topic) && !seen.has(k)) { seen.add(k); out.push(q); } };
  for (const fact of facts) {
    if (out.length >= Math.ceil(count / 2)) break;
    push(topicQuestion(fact, topic));
  }
  for (let tries = 0; out.length < count && tries < 400; tries++) push(makeQuestion(topic, level));
  return out.sort(() => Math.random() - 0.5);
}
function questionProblem(q) {
  if (!validQuestion(q)) {
    if (![q.left, q.right].every(n => Number.isInteger(n) && n >= 0 && n <= 999)) return t('qWholeNumbers');
    if (q.op === '-') return t('qSubtraction');
    if (q.op === '/') return t('qDivision');
    return t('qMax999');
  }
  return '';
}
