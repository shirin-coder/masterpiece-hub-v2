'use strict';
/*
 * Skill-assessment engine (pure logic, no database access, so it is easy to test).
 *
 *  - Questions, correct answers, test cases and grading patterns stay on the server.
 *  - The server grades every answer; the browser never decides a score.
 *  - A result becomes a proficiency LEVEL (Beginner -> Expert) using a difficulty-weighted score.
 */
const { Worker } = require('node:worker_threads');
const { CODE_QUESTION_BANK } = require('./questionBank');

const LANGUAGES = Object.keys(CODE_QUESTION_BANK);
const DIFFICULTIES = ['easy', 'medium', 'hard', 'theory'];
const WEIGHTS = { easy: 1, medium: 2, hard: 3, theory: 1 };

const LEVELS = ['Beginner', 'Intermediate', 'Advanced', 'Expert'];
const LEVEL_RANK = Object.fromEntries(LEVELS.map((l, i) => [l, i + 1]));

const config = {
  timeLimitMs: Number(process.env.ASSESSMENT_TIME_LIMIT_MIN || 20) * 60 * 1000,
  cooldownMs: Number(process.env.ASSESSMENT_COOLDOWN_MIN || 10) * 60 * 1000,
  fastAnswerMs: 1200,
  maxCodeLength: 5000,
};

/* ---------- random helpers ---------- */
function shuffled(arr, rnd = Math.random) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/* ---------- building an attempt ---------- */
// A "ref" points at a bank question (difficulty + index) and remembers the shuffled option order.
function pickQuestions(language, rnd = Math.random) {
  const bank = CODE_QUESTION_BANK[language];
  if (!bank) throw new Error('Unknown assessment: ' + language);
  const refFor = (difficulty, idx) => {
    const item = bank[difficulty][idx];
    return { difficulty, idx, order: item.options ? shuffled(item.options.map((_, i) => i), rnd) : [] };
  };
  const refs = [];
  for (const d of ['easy', 'medium', 'hard']) {
    // Keep a fixed mix of questions but vary their order inside each difficulty band.
    shuffled(bank[d].map((_, i) => i), rnd).forEach(i => refs.push(refFor(d, i)));
  }
  refs.push(refFor('theory', Math.floor(rnd() * bank.theory.length)));
  return refs;
}

const itemOf = (language, ref) => CODE_QUESTION_BANK[language][ref.difficulty][ref.idx];

// What the browser is allowed to see: never `correct`, `testCases` or `requiredPatterns`.
function publicQuestion(language, ref, number, total) {
  const item = itemOf(language, ref);
  const base = { number, total, category: language, difficulty: ref.difficulty };
  if (item.type === 'code-write') {
    return {
      ...base,
      type: 'code-write',
      prompt: item.prompt,
      starter: item.starter || '',
      grader: item.grader, // only a label: "js-exec" or "pattern"
      note: item.note || undefined,
    };
  }
  return {
    ...base,
    type: 'mcq',
    q: item.q,
    code: item.code || undefined,
    options: ref.order.map(i => item.options[i]),
  };
}

/* ---------- grading ---------- */
function runJsTests(code, functionName, testCases, timeoutMs = 1500) {
  return new Promise(resolve => {
    const workerSource = `
      const { parentPort, workerData } = require('node:worker_threads');
      const vm = require('node:vm');
      let ok = false;
      try {
        const { code, functionName, testCases } = workerData;
        // Fresh, empty context: no require / process / fs inside it.
        const ctx = vm.createContext(Object.create(null));
        vm.runInContext(String(code), ctx, { timeout: 1000 });
        ok = testCases.every(tc => {
          const probe = '(function(){ var f = typeof ' + functionName + " === 'function' ? " + functionName +
            ' : null; if (!f) return "__missing__"; return JSON.stringify(f.apply(null, JSON.parse(' +
            JSON.stringify(JSON.stringify(tc.args)) + '))); })()';
          const out = vm.runInContext(probe, ctx, { timeout: 1000 });
          return out === JSON.stringify(tc.expected);
        });
      } catch (e) { ok = false; }
      parentPort.postMessage(ok);
    `;
    let settled = false;
    const done = v => { if (!settled) { settled = true; clearTimeout(timer); worker && worker.terminate(); resolve(v); } };
    let worker;
    const timer = setTimeout(() => done(false), timeoutMs);
    try {
      worker = new Worker(workerSource, {
        eval: true,
        workerData: { code, functionName, testCases },
        env: {},
        resourceLimits: { maxOldGenerationSizeMb: 64, maxYoungGenerationSizeMb: 16 },
      });
      worker.once('message', done);
      worker.once('error', () => done(false));
      worker.once('exit', () => done(false));
    } catch (e) { done(false); }
  });
}

async function gradeAnswer(language, ref, answer) {
  const item = itemOf(language, ref);
  if (item.type === 'code-write') {
    const code = String((answer && answer.code) || '').slice(0, config.maxCodeLength);
    if (!code.trim()) return false;
    if (item.grader === 'js-exec') return runJsTests(code, item.functionName, item.testCases);
    const normalized = code.replace(/\s+/g, ' ');
    return (item.requiredPatterns || []).every(re => re.test(normalized));
  }
  const opt = answer && answer.option;
  if (!Number.isInteger(opt) || opt < 0 || opt >= ref.order.length) return false;
  return ref.order[opt] === item.correct;
}

/* ---------- scoring & level ---------- */
function levelFor(weightedPct, hardCorrect) {
  let level = 'Beginner';
  if (weightedPct >= 40) level = 'Intermediate';
  if (weightedPct >= 70) level = 'Advanced';
  if (weightedPct >= 90) level = 'Expert';
  // The top levels must be earned on hard questions, not only on easy ones.
  if (level === 'Expert' && hardCorrect < 2) level = 'Advanced';
  if (level === 'Advanced' && hardCorrect < 1) level = 'Intermediate';
  return level;
}

function emptyBreakdown() {
  return Object.fromEntries(DIFFICULTIES.map(d => [d, { correct: 0, total: 0 }]));
}

// outcomes: [{ difficulty, correct }]
function computeResult(outcomes) {
  const breakdown = emptyBreakdown();
  let correct = 0, wSum = 0, wGot = 0;
  for (const o of outcomes) {
    breakdown[o.difficulty].total += 1;
    wSum += WEIGHTS[o.difficulty];
    if (o.correct) { breakdown[o.difficulty].correct += 1; correct += 1; wGot += WEIGHTS[o.difficulty]; }
  }
  const score = outcomes.length ? Math.round((correct / outcomes.length) * 100) : 0;
  const weightedScore = wSum ? Math.round((wGot / wSum) * 100) : 0;
  const level = levelFor(weightedScore, breakdown.hard.correct);
  return { score, weightedScore, level, breakdown, strengths: strengthsOf(breakdown), focusAreas: focusOf(breakdown) };
}

const DIFF_LABEL = { easy: 'fundamentals', medium: 'intermediate problem solving', hard: 'advanced / tricky concepts', theory: 'theory' };
function ratio(b) { return b.total ? b.correct / b.total : null; }
function strengthsOf(b) { return DIFFICULTIES.filter(d => ratio(b[d]) !== null && ratio(b[d]) >= 0.67).map(d => DIFF_LABEL[d]); }
function focusOf(b) { return DIFFICULTIES.filter(d => ratio(b[d]) !== null && ratio(b[d]) < 0.5).map(d => DIFF_LABEL[d]); }

// Integrity: the server-measured signals are authoritative; browser-reported ones are advisory and clamped.
function integrityOf({ fastAnswers = 0, reported = {}, timedOut = false }) {
  const clamp = n => Math.max(0, Math.min(50, Math.floor(Number(n) || 0)));
  const flags = {
    fastAnswers,
    tabSwitches: clamp(reported.tabSwitches),
    pasteAttempts: clamp(reported.pasteAttempts),
    copyAttempts: clamp(reported.copyAttempts),
    screenshotKeyAttempts: clamp(reported.screenshotKeyAttempts),
    dropAttempts: clamp(reported.dropAttempts),
    tamperDetected: clamp(reported.tamperDetected),
  };
  const flagged = fastAnswers >= 3 || flags.tabSwitches > 0 || flags.pasteAttempts > 0 || flags.copyAttempts > 0 ||
    flags.screenshotKeyAttempts > 0 || flags.dropAttempts > 0 || flags.tamperDetected > 0;
  return { ...flags, timedOut, flagged };
}

/* ---------- mapping skills to assessments ---------- */
// A profile skill ("HTML/CSS", "c++") can be backed by one or more assessments.
function assessmentsForSkill(skillName) {
  const n = String(skillName || '').trim().toLowerCase();
  const direct = LANGUAGES.filter(l => l.toLowerCase() === n);
  if (direct.length) return direct;
  if (n === 'html/css' || n === 'html & css' || n === 'html and css') return ['HTML', 'CSS'].filter(l => LANGUAGES.includes(l));
  return [];
}

module.exports = {
  LANGUAGES, LEVELS, LEVEL_RANK, WEIGHTS, DIFFICULTIES, config,
  pickQuestions, publicQuestion, gradeAnswer, computeResult, levelFor, integrityOf, assessmentsForSkill, shuffled,
};
