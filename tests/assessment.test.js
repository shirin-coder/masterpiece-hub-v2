const test = require('node:test');
const assert = require('node:assert/strict');
const A = require('../server/assessment');
const { CODE_QUESTION_BANK: BANK } = require('../server/questionBank');

test('every assessment builds 10 questions and never leaks answers to the browser', () => {
  for (const lang of A.LANGUAGES) {
    const refs = A.pickQuestions(lang);
    assert.equal(refs.length, 10);
    refs.forEach((r, i) => {
      const q = A.publicQuestion(lang, r, i + 1, 10);
      for (const secret of ['correct', 'testCases', 'requiredPatterns', 'functionName']) assert.ok(!(secret in q), `${lang} leaks ${secret}`);
    });
  }
});

test('multiple-choice grading follows the shuffled option order', async () => {
  for (const lang of A.LANGUAGES) {
    for (const ref of A.pickQuestions(lang)) {
      const item = BANK[lang][ref.difficulty][ref.idx];
      if (!item.options) continue;
      const right = ref.order.indexOf(item.correct);
      assert.equal(await A.gradeAnswer(lang, ref, { option: right }), true);
      assert.equal(await A.gradeAnswer(lang, ref, { option: (right + 1) % 4 }), false);
      assert.equal(await A.gradeAnswer(lang, ref, { option: '0' }), false);
      assert.equal(await A.gradeAnswer(lang, ref, { option: -1 }), false);
    }
  }
});

test('JavaScript code answers run in a sandbox with a timeout', async () => {
  const ref = { difficulty: 'easy', idx: 0, order: [] }; // add(a, b)
  assert.equal(await A.gradeAnswer('JavaScript', ref, { code: 'function add(a,b){return a+b}' }), true);
  assert.equal(await A.gradeAnswer('JavaScript', ref, { code: 'function add(a,b){return a-b}' }), false);
  assert.equal(await A.gradeAnswer('JavaScript', ref, { code: 'function add(a,b){while(true){}}' }), false);
  assert.equal(await A.gradeAnswer('JavaScript', ref, { code: '' }), false);
  const probe = "var p = this.constructor.constructor('return typeof process')(); function add(a,b){ return p === 'undefined' ? a+b : -1 }";
  assert.equal(await A.gradeAnswer('JavaScript', ref, { code: probe }), true, 'user code must not see Node internals');
});

test('levels are difficulty-weighted and need hard questions for the top tiers', () => {
  const run = (fn) => A.computeResult(['easy', 'easy', 'easy', 'medium', 'medium', 'medium', 'hard', 'hard', 'hard', 'theory'].map((d, i) => ({ difficulty: d, correct: fn(d, i) })));
  assert.equal(run(() => true).level, 'Expert');
  assert.equal(run(() => false).level, 'Beginner');
  assert.equal(run((d) => d !== 'hard').level, 'Intermediate'); // 53% weighted and no hard answers
  assert.equal(run((d, i) => i !== 8).level, 'Advanced');
});

test('profile skills map to assessments', () => {
  assert.deepEqual(A.assessmentsForSkill('HTML/CSS'), ['HTML', 'CSS']);
  assert.deepEqual(A.assessmentsForSkill('c++'), ['C++']);
  assert.deepEqual(A.assessmentsForSkill('Photography'), []);
});
