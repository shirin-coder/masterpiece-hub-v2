const test = require('node:test');
const assert = require('node:assert/strict');
const M = require('../server/matching');

const person = (id, skills, location = 'Dhaka') => ({ id, name: id, location, skills });

test('a teacher above the learner ranks first, unverified and lower-level teachers rank lower', () => {
  const me = person('me', [{ name: 'Python', type: 'learn' }, { name: 'Spoken English', type: 'teach' }], 'Sylhet');
  const others = [
    person('expert', [{ name: 'python', type: 'teach' }, { name: 'Spoken English', type: 'learn' }]),
    person('unverified', [{ name: 'Python', type: 'teach' }]),
    person('beginner', [{ name: 'Python', type: 'teach' }]),
    person('unrelated', [{ name: 'Cooking', type: 'teach' }]),
  ];
  const levels = { me: { Python: 'Advanced' }, expert: { Python: 'Expert' }, beginner: { Python: 'Beginner' } };
  const out = M.computeMatches(me, others, levels);
  assert.deepEqual(out.map((m) => m.name), ['expert', 'unverified', 'beginner']);
  assert.equal(out[0].details[0].fit, 'ideal');
  assert.equal(out[1].details[0].fit, 'unverified');
  assert.equal(out[2].details[0].fit, 'mismatch');
});

test('skills without a test are not penalised as unverified', () => {
  const me = person('a', [{ name: 'Cooking', type: 'learn' }]);
  const [m] = M.computeMatches(me, [person('b', [{ name: 'Cooking', type: 'teach' }])], {});
  assert.equal(m.details[0].fit, 'untested');
});

test('HTML/CSS is verified by either the HTML or the CSS test', () => {
  const me = person('a', [{ name: 'HTML/CSS', type: 'learn' }]);
  const [m] = M.computeMatches(me, [person('b', [{ name: 'HTML/CSS', type: 'teach' }])], { b: { CSS: 'Advanced' } });
  assert.equal(m.details[0].teacherLevel, 'Advanced');
});
