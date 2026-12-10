'use strict';
const A = require('./assessment');
const { computeMatches } = require('./matching');

/**
 * Registers the assessment, level-aware matching and community routes.
 * deps: { app, mongoose, uid, auth, wrap, rateLimit, User }
 */
module.exports = function registerRoutes({ app, mongoose, uid, auth, wrap, rateLimit, User }) {
  /* ---------------- Model ---------------- */
  const attemptSchema = new mongoose.Schema({
    _id: { type: String, default: uid },
    userId: { type: String, index: true },
    language: String,
    refs: [{ _id: false, difficulty: String, idx: Number, order: [Number] }],
    outcomes: [{ _id: false, difficulty: String, correct: Boolean, ms: Number }],
    status: { type: String, enum: ['in_progress', 'completed', 'expired', 'abandoned'], default: 'in_progress' },
    startedAt: Date,
    questionShownAt: Date,
    finishedAt: Date,
    seeded: { type: Boolean, default: false },
    result: {
      score: Number, weightedScore: Number, level: String,
      breakdown: mongoose.Schema.Types.Mixed, strengths: [String], focusAreas: [String],
      integrity: mongoose.Schema.Types.Mixed, durationSec: Number,
    },
  }, { timestamps: true });
  attemptSchema.index({ userId: 1, language: 1, finishedAt: -1 });
  const Attempt = mongoose.model('AssessmentAttempt', attemptSchema);

  /* ---------------- Helpers ---------------- */
  const answerLimiter = rateLimit(240, 15 * 60 * 1000);
  const startLimiter = rateLimit(40, 15 * 60 * 1000);

  const isDone = a => a.status === 'completed' || a.status === 'expired';
  const resultView = a => ({
    attemptId: a._id, language: a.language, status: a.status, finishedAt: a.finishedAt,
    ...(a.result && a.result.toObject ? a.result.toObject() : a.result),
  });

  // Best (highest weighted score) completed result per language for a set of users.
  async function bestResults(userIds, language) {
    const match = { userId: { $in: userIds }, status: { $in: ['completed', 'expired'] }, 'result.level': { $exists: true } };
    if (language) match.language = language;
    const rows = await Attempt.find(match).sort({ finishedAt: -1 }).lean();
    const out = {}; // userId -> language -> result
    for (const r of rows) {
      const byLang = (out[r.userId] = out[r.userId] || {});
      const cur = byLang[r.language];
      // Level that counts = the best result so far; ties go to the most recent one.
      if (!cur || r.result.weightedScore > cur.weightedScore) {
        byLang[r.language] = { ...r.result, attemptId: r._id, finishedAt: r.finishedAt };
      }
    }
    return out;
  }
  const levelsFrom = best => Object.fromEntries(Object.entries(best || {}).map(([l, r]) => [l, r.level]));

  async function finalize(attempt, { reported = {}, timedOut = false } = {}) {
    // Unanswered questions (timeout) count as wrong.
    while (attempt.outcomes.length < attempt.refs.length) {
      attempt.outcomes.push({ difficulty: attempt.refs[attempt.outcomes.length].difficulty, correct: false, ms: 0 });
    }
    const res = A.computeResult(attempt.outcomes);
    const fastAnswers = attempt.outcomes.filter(o => o.ms > 0 && o.ms < A.config.fastAnswerMs).length;
    const now = new Date();
    attempt.finishedAt = now;
    attempt.status = timedOut ? 'expired' : 'completed';
    attempt.result = {
      ...res,
      integrity: A.integrityOf({ fastAnswers, reported, timedOut }),
      durationSec: Math.round((now - attempt.startedAt) / 1000),
    };
    await attempt.save();
    return attempt;
  }

  // A test whose timer ran out while the person was away is dropped WITHOUT a result:
  // leaving the page must never turn into a "Beginner" score or a cooldown.
  async function dropIfExpired(a) {
    if (a && a.status === 'in_progress' && Date.now() >= deadlineOf(a).getTime()) { a.status = 'abandoned'; await a.save(); return true; }
    return false;
  }

  const questionFor = a => A.publicQuestion(a.language, a.refs[a.outcomes.length], a.outcomes.length + 1, a.refs.length);
  const deadlineOf = a => new Date(a.startedAt.getTime() + A.config.timeLimitMs);

  /* ---------------- Assessments ---------------- */
  app.get('/api/assessments/catalog', auth, wrap(async (req, res) => {
    res.json({
      languages: A.LANGUAGES, levels: A.LEVELS,
      questionCount: 10, timeLimitMinutes: Math.round(A.config.timeLimitMs / 60000),
      cooldownMinutes: Math.round(A.config.cooldownMs / 60000),
    });
  }));

  // Your results (best per skill + full history) and any attempt in progress.
  app.get('/api/assessments/mine', auth, wrap(async (req, res) => {
    const rows = await Attempt.find({ userId: req.user._id, status: { $in: ['completed', 'expired'] } }).sort({ finishedAt: -1 }).limit(100).lean();
    const best = (await bestResults([req.user._id]))[req.user._id] || {};
    let active = await Attempt.findOne({ userId: req.user._id, status: 'in_progress' });
    if (active && await dropIfExpired(active)) active = null;
    const lastByLang = {};
    for (const r of rows) if (!lastByLang[r.language]) lastByLang[r.language] = r.finishedAt;
    const cooldowns = {};
    for (const [l, t] of Object.entries(lastByLang)) {
      const wait = A.config.cooldownMs - (Date.now() - new Date(t).getTime());
      if (wait > 0) cooldowns[l] = Math.ceil(wait / 1000);
    }
    res.json({
      best,
      history: rows.map(r => ({ attemptId: r._id, language: r.language, status: r.status, finishedAt: r.finishedAt, score: r.result.score, weightedScore: r.result.weightedScore, level: r.result.level, flagged: !!(r.result.integrity && r.result.integrity.flagged) })),
      cooldowns,
      active: active ? { attemptId: active._id, language: active.language, answered: active.outcomes.length, total: active.refs.length } : null,
    });
  }));

  app.post('/api/assessments/start', auth, startLimiter, wrap(async (req, res) => {
    const language = String(req.body.language || '');
    if (!A.LANGUAGES.includes(language)) return res.status(400).json({ error: 'Unknown assessment.' });
    if (!req.user.isVerified) return res.status(403).json({ error: 'Please verify your email before taking an assessment.' });

    // Resume the unfinished attempt for this skill instead of letting people re-roll questions.
    const open = await Attempt.findOne({ userId: req.user._id, status: 'in_progress' });
    if (open && !(await dropIfExpired(open))) {
      if (open.language === language) {
        return res.json({ attemptId: open._id, resumed: true, deadline: deadlineOf(open), serverTime: new Date(), question: questionFor(open) });
      } else {
        return res.status(409).json({ error: `You have an unfinished ${open.language} test. Finish it or leave it first.`, active: { attemptId: open._id, language: open.language } });
      }
    }
    const last = await Attempt.findOne({ userId: req.user._id, language, status: { $in: ['completed', 'expired'] } }).sort({ finishedAt: -1 });
    if (last) {
      const wait = A.config.cooldownMs - (Date.now() - last.finishedAt.getTime());
      if (wait > 0) return res.status(429).json({ error: `You can retake ${language} in ${Math.ceil(wait / 60000)} minute(s).`, retryAfter: Math.ceil(wait / 1000) });
    }
    const now = new Date();
    const attempt = await Attempt.create({ userId: req.user._id, language, refs: A.pickQuestions(language), startedAt: now, questionShownAt: now });
    res.status(201).json({ attemptId: attempt._id, resumed: false, deadline: deadlineOf(attempt), serverTime: new Date(), question: questionFor(attempt) });
  }));

  // Submit the answer to the current question. Returns the next question, or the final result.
  app.post('/api/assessments/:id/answer', auth, answerLimiter, wrap(async (req, res) => {
    const attempt = await Attempt.findById(String(req.params.id));
    if (!attempt || attempt.userId !== req.user._id) return res.status(404).json({ error: 'Assessment not found.' });
    if (isDone(attempt)) return res.json({ done: true, result: resultView(attempt) });
    if (attempt.status !== 'in_progress') return res.status(400).json({ error: 'This assessment was closed.' });

    const reported = req.body.flags || {};
    if (Date.now() >= deadlineOf(attempt).getTime()) {
      await finalize(attempt, { reported, timedOut: true });
      return res.json({ done: true, timedOut: true, result: resultView(attempt) });
    }
    const idx = attempt.outcomes.length;
    const ref = attempt.refs[idx];
    const answer = req.body.answer || {};
    const correct = await A.gradeAnswer(attempt.language, ref, answer);
    attempt.outcomes.push({ difficulty: ref.difficulty, correct, ms: Date.now() - attempt.questionShownAt.getTime() });
    attempt.questionShownAt = new Date();
    if (attempt.outcomes.length >= attempt.refs.length) {
      await finalize(attempt, { reported });
      return res.json({ done: true, result: resultView(attempt) });
    }
    await attempt.save();
    res.json({ done: false, deadline: deadlineOf(attempt), serverTime: new Date(), question: questionFor(attempt) });
  }));

  // Discard an unfinished test: no result, no level and no cooldown are recorded.
  app.post('/api/assessments/:id/abandon', auth, wrap(async (req, res) => {
    const attempt = await Attempt.findById(String(req.params.id));
    if (attempt && attempt.userId === req.user._id && attempt.status === 'in_progress') {
      attempt.status = 'abandoned';
      await attempt.save();
    }
    res.json({ ok: true });
  }));

  app.get('/api/assessments/result/:id', auth, wrap(async (req, res) => {
    const a = await Attempt.findById(String(req.params.id));
    if (!a || a.userId !== req.user._id || !isDone(a)) return res.status(404).json({ error: 'Result not found.' });
    res.json({ result: resultView(a) });
  }));

  // Public view of someone's verified levels (no integrity detail, no answers).
  app.get('/api/assessments/user/:userId', auth, wrap(async (req, res) => {
    const best = (await bestResults([String(req.params.userId)]))[String(req.params.userId)] || {};
    res.json({ verified: Object.entries(best).map(([language, r]) => ({ language, level: r.level, score: r.score, finishedAt: r.finishedAt, flagged: !!(r.integrity && r.integrity.flagged) })) });
  }));

  /* ---------------- Level-aware matches ---------------- */
  app.get('/api/matches', auth, wrap(async (req, res) => {
    const users = await User.find({ _id: { $ne: req.user._id }, isVerified: true });
    const ids = [req.user._id, ...users.map(u => u._id)];
    const best = await bestResults(ids);
    const levelsById = Object.fromEntries(ids.map(id => [id, levelsFrom(best[id])]));
    const shape = u => ({ id: u._id, name: u.name, location: u.location, bio: u.bio, skills: u.skills.map(s => ({ name: s.name, type: s.type })) });
    const matches = computeMatches(shape(req.user), users.map(shape), levelsById);
    res.json({ matches, myLevels: levelsById[req.user._id] });
  }));

  /* ---------------- Community: people who proved a skill ---------------- */
  app.get('/api/community', auth, wrap(async (req, res) => {
    const language = A.LANGUAGES.includes(req.query.language) ? req.query.language : null;
    const sort = req.query.sort === 'asc' ? 1 : -1;
    const users = await User.find({ _id: { $ne: req.user._id }, isVerified: true });
    const best = await bestResults(users.map(u => u._id), language);
    const members = users
      .map(u => {
        const b = best[u._id] || {};
        const verified = Object.entries(b).map(([l, r]) => ({ language: l, level: r.level, score: r.score, weightedScore: r.weightedScore, flagged: !!(r.integrity && r.integrity.flagged) }));
        if (!verified.length) return null;
        const top = Math.max(...verified.map(v => v.weightedScore));
        return { id: u._id, name: u.name, location: u.location, bio: u.bio, verified, topScore: top };
      })
      .filter(Boolean)
      .sort((a, b) => (a.topScore - b.topScore) * sort);
    res.json({ members });
  }));

  return { Attempt, bestResults };
};
