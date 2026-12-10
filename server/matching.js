'use strict';
/*
 * Level-aware matching.
 *
 * A match is a pair of people where one wants to learn what the other can teach.
 * Skill NAMES decide whether a match exists; verified assessment LEVELS decide how good it is:
 *   - a teacher whose level is above the learner's level is the ideal fit,
 *   - a peer at the same level is fine for practice,
 *   - a teacher BELOW the learner's level is a poor fit,
 *   - a teacher with no verified level is allowed but ranked lower.
 */
const { LEVEL_RANK, assessmentsForSkill } = require('./assessment');

const POINTS = { learn: 45, teach: 35 }; // learn = they teach me, teach = I teach them
const FIT_FACTOR = { ideal: 1, good: 0.85, peer: 0.8, untested: 0.85, unverified: 0.6, mismatch: 0.3 };
const FIT_LABEL = {
  ideal: 'Great level fit',
  good: 'Good fit',
  peer: 'Same level (practice partner)',
  untested: 'No test exists for this skill yet',
  unverified: 'Teacher not verified yet',
  mismatch: 'Teacher level is below yours',
};

const norm = s => String(s || '').trim().toLowerCase();

// levels: { [assessmentLanguage]: 'Advanced' } for one user -> best level for a profile skill.
function levelOfSkill(levels, skillName) {
  let best = null;
  for (const lang of assessmentsForSkill(skillName)) {
    const l = levels && levels[lang];
    if (l && (!best || LEVEL_RANK[l] > LEVEL_RANK[best])) best = l;
  }
  return best;
}

function fitOf(teacherLevel, learnerLevel, testable = true) {
  // Skills without an assessment can't be verified, so they are not held against the teacher.
  if (!teacherLevel) return testable ? 'unverified' : 'untested';
  if (!learnerLevel) return teacherLevel === 'Beginner' ? 'good' : 'ideal';
  const t = LEVEL_RANK[teacherLevel], l = LEVEL_RANK[learnerLevel];
  if (t > l) return 'ideal';
  if (t === l) return 'peer';
  return 'mismatch';
}

/**
 * me, other: { id, name, location, skills: [{ name, type }] }
 * levelsById: { [userId]: { [assessmentLanguage]: level } }
 */
function scorePair(me, other, levelsById) {
  const myLevels = levelsById[me.id] || {}, theirLevels = levelsById[other.id] || {};
  const mine = t => me.skills.filter(s => s.type === t).map(s => s.name);
  const theirs = t => other.skills.filter(s => s.type === t).map(s => s.name);
  const myLearn = new Set(mine('learn').map(norm)), myTeach = new Set(mine('teach').map(norm));

  const details = [];
  let score = 0;
  for (const skill of theirs('teach')) {
    if (!myLearn.has(norm(skill))) continue;
    const teacherLevel = levelOfSkill(theirLevels, skill), learnerLevel = levelOfSkill(myLevels, skill);
    const fit = fitOf(teacherLevel, learnerLevel, assessmentsForSkill(skill).length > 0);
    score += POINTS.learn * FIT_FACTOR[fit];
    details.push({ skill, direction: 'learn', teacherLevel, learnerLevel, fit, fitLabel: FIT_LABEL[fit] });
  }
  for (const skill of theirs('learn')) {
    if (!myTeach.has(norm(skill))) continue;
    const teacherLevel = levelOfSkill(myLevels, skill), learnerLevel = levelOfSkill(theirLevels, skill);
    const fit = fitOf(teacherLevel, learnerLevel, assessmentsForSkill(skill).length > 0);
    score += POINTS.teach * FIT_FACTOR[fit];
    details.push({ skill, direction: 'teach', teacherLevel, learnerLevel, fit, fitLabel: FIT_LABEL[fit] });
  }
  if (!details.length) return null;

  const reciprocal = details.some(d => d.direction === 'learn') && details.some(d => d.direction === 'teach');
  if (reciprocal) score += 20;
  if (me.location && other.location && norm(me.location) === norm(other.location)) score += 5;

  return {
    userId: other.id,
    name: other.name,
    location: other.location || '',
    bio: other.bio || '',
    score: Math.min(100, Math.round(score)),
    reciprocal,
    details,
    canTeach: details.filter(d => d.direction === 'learn').map(d => d.skill),
    canLearn: details.filter(d => d.direction === 'teach').map(d => d.skill),
    verified: theirLevels,
  };
}

function computeMatches(me, others, levelsById) {
  return others
    .filter(o => o.id !== me.id)
    .map(o => scorePair(me, o, levelsById))
    .filter(Boolean)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
}

module.exports = { computeMatches, scorePair, levelOfSkill, fitOf, FIT_LABEL };
