require('dotenv').config();
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const mongoose = require('mongoose');
const { promisify } = require('node:util');
const { queueVerificationEmail, queuePasswordResetEmail, verifyEmailSetup, emailStatus } = require('./utils/sendEmail');
const registerRoutes = require('./server/routes');
const assessment = require('./server/assessment');
const scrypt = promisify(crypto.scrypt); // async: does not freeze the server while hashing

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'same-origin');
  next();
});
app.use(express.json({ limit: '1mb' }));

// Tiny in-memory rate limiter (per IP) to stop spam / brute force on auth routes.
function rateLimit(max, windowMs, message) {
  const hits = new Map();
  setInterval(() => { const now = Date.now(); for (const [k, v] of hits) if (v.reset < now) hits.delete(k); }, windowMs).unref();
  return (req, res, next) => {
    const now = Date.now(), k = req.ip;
    let h = hits.get(k);
    if (!h || h.reset < now) { h = { n: 0, reset: now + windowMs }; hits.set(k, h); }
    if (++h.n > max) return res.status(429).json({ error: message || 'Too many attempts. Please wait a few minutes and try again.' });
    next();
  };
}
const authLimiter = rateLimit(30, 15 * 60 * 1000);

const PORT = Number(process.env.PORT || 3000);
const ROOT = path.join(__dirname, 'public');
const SESSION_TTL = 1000 * 60 * 60 * 24;
const ADMIN_EMAIL = String(process.env.ADMIN_EMAIL || 'admin@example.com').toLowerCase();

/* ---------------- Models ---------------- */
const uid = () => crypto.randomUUID();
const User = mongoose.model('User', new mongoose.Schema({
  _id: { type: String, default: uid },
  name: String,
  email: { type: String, unique: true, index: true },
  location: String,
  bio: String,
  passwordSalt: String,
  passwordHash: String,
  skills: [{ _id: false, name: String, type: { type: String, enum: ['teach', 'learn'] } }],
  verificationCode: String,
  verificationExpires: Date,
  verificationAttempts: { type: Number, default: 0 },
  verificationSentAt: Date,
  resetCodeHash: String,
  resetExpires: Date,
  resetAttempts: { type: Number, default: 0 },
  resetSentAt: Date,
  isVerified: { type: Boolean, default: false },
  lastLoginAt: Date,
}, { timestamps: true }));

const exchangeSchema = new mongoose.Schema({
  _id: { type: String, default: uid },
  fromUserId: String, toUserId: String, skill: String,
  date: String, time: String, duration: { type: Number, default: 1 },
  status: { type: String, default: 'pending', enum: ['pending', 'accepted', 'rejected', 'completed', 'cancelled'] },
  rating: Number, review: String,
}, { timestamps: true });
exchangeSchema.index({ fromUserId: 1, createdAt: -1 });
exchangeSchema.index({ toUserId: 1, createdAt: -1 });
const Exchange = mongoose.model('Exchange', exchangeSchema);

const messageSchema = new mongoose.Schema({
  _id: { type: String, default: uid },
  exchangeId: { type: String, index: true }, senderId: { type: String, index: true }, toUserId: { type: String, index: true }, body: String,
}, { timestamps: true });
const Message = mongoose.model('Message', messageSchema);

const Transaction = mongoose.model('Transaction', new mongoose.Schema({
  _id: { type: String, default: uid },
  userId: { type: String, index: true }, amount: Number, reason: String, exchangeId: String,
}, { timestamps: true }));

// Cookie sessions live in MongoDB (token stored as a SHA-256 hash), so a server restart no longer logs everyone out.
const authSessionSchema = new mongoose.Schema({
  _id: String, // sha256(token)
  userId: { type: String, index: true },
  sessionId: String,
  expiresAt: { type: Date, index: { expires: 0 } }, // MongoDB removes expired rows automatically
});
const AuthSession = mongoose.model('AuthSession', authSessionSchema);
const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');

const LoginSession = mongoose.model('LoginSession', new mongoose.Schema({
  _id: { type: String, default: uid },
  userId: String, name: String, email: String,
  loginAt: Date, logoutAt: Date, status: { type: String, default: 'active' },
}));

/* ---------------- Helpers ---------------- */
const wrap = fn => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(err => {
  console.error(err); res.status(500).json({ error: 'Server error. Please try again.' });
});
const safeUser = u => ({ id: u._id, name: u.name, email: u.email, location: u.location, bio: u.bio, isVerified: !!u.isVerified, createdAt: u.createdAt, skills: (u.skills || []).map(s => ({ name: s.name, type: s.type })) });
async function hashPassword(password, salt = crypto.randomBytes(16).toString('hex')) {
  return { salt, hash: (await scrypt(password, salt, 64)).toString('hex') };
}
const newCode = () => String(crypto.randomInt(100000, 1000000));
const CODE_TTL = 10 * 60 * 1000, RESEND_COOLDOWN = 45 * 1000, MAX_ATTEMPTS = 5;
function cookieToken(req) {
  const m = String(req.headers.cookie || '').split(';').map(v => v.trim()).find(v => v.startsWith('masterpiece_session='));
  return m ? decodeURIComponent(m.slice('masterpiece_session='.length)) : null;
}
async function createSession(res, user) {
  const token = crypto.randomBytes(32).toString('hex');
  const sessionId = uid();
  await Promise.all([
    AuthSession.create({ _id: sha(token), userId: user._id, sessionId, expiresAt: new Date(Date.now() + SESSION_TTL) }),
    LoginSession.create({ _id: sessionId, userId: user._id, name: user.name, email: user.email, loginAt: new Date() }),
    User.updateOne({ _id: user._id }, { lastLoginAt: new Date() }),
  ]);
  res.setHeader('Set-Cookie', `masterpiece_session=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=86400${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
}
async function auth(req, res, next) {
  const token = cookieToken(req);
  const s = token ? await AuthSession.findById(sha(token)) : null;
  if (!s || s.expiresAt < new Date()) { if (s) await AuthSession.deleteOne({ _id: s._id }); return res.status(401).json({ error: 'Please log in again to continue.' }); }
  const user = await User.findById(s.userId);
  if (!user) return res.status(401).json({ error: 'Please log in again to continue.' });
  req.user = user; req.session = s; next();
}
const own = (req, res, next) => req.params.userId === req.user._id ? next() : res.status(403).json({ error: 'You can only modify your own account.' });
const admin = (req, res, next) => req.user.email === ADMIN_EMAIL ? next() : res.status(403).json({ error: 'Admin access only.' });
const balanceOf = async userId => (await Transaction.find({ userId })).reduce((s, t) => s + t.amount, 0);

/* ---------------- Public routes ---------------- */
app.get('/api/health', (req, res) => res.json({ ok: true, message: 'Masterpiece backend is running', database: mongoose.connection.readyState === 1 ? 'connected' : 'disconnected', email: emailStatus() }));

app.get('/api/stats', wrap(async (req, res) => {
  const users = await User.find({}, 'skills');
  res.json({ registeredUsers: users.length, listedSkills: users.reduce((n, u) => n + u.skills.length, 0), completedExchanges: await Exchange.countDocuments({ status: 'completed' }) });
}));

app.post('/api/register', authLimiter, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim();
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const location = String(req.body.location || '').trim();
  const bio = String(req.body.bio || '').trim();
  if (name.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 8 || !/[A-Z]/.test(password) || !/[0-9]/.test(password) || !location || bio.length < 10)
    return res.status(400).json({ error: 'Please provide valid registration details. Password must be at least 8 characters and include at least one capital letter and one number. Bio must be at least 10 characters.' });
  const c = await hashPassword(password);
  const verificationCode = newCode();
  let user;
  try {
    // The unique index on email catches duplicates, so no separate "exists?" query is needed.
    user = await User.create({ name, email, location, bio, passwordSalt: c.salt, passwordHash: c.hash, verificationCode, verificationExpires: new Date(Date.now() + CODE_TTL), verificationSentAt: new Date() });
  } catch (err) {
    if (err && err.code === 11000) return res.status(409).json({ error: 'An account with this email already exists.' });
    throw err;
  }
  queueVerificationEmail(email, verificationCode); // sent in the background - signup does NOT wait for Gmail
  await Promise.all([
    Transaction.create({ userId: user._id, amount: 3, reason: 'Welcome bonus' }),
    createSession(res, user),
  ]);
  res.status(201).json({ user: safeUser(user), emailSent: true, message: 'Account created. We are sending your verification code.' });
}));

app.post('/api/verify-email', authLimiter, auth, wrap(async (req, res) => {
  const code = String(req.body.code || '').trim();
  const u = req.user;
  if (u.isVerified) return res.json({ message: 'Already verified.', user: safeUser(u) });
  if ((u.verificationAttempts || 0) >= MAX_ATTEMPTS)
    return res.status(429).json({ error: 'Too many wrong attempts. Please request a new code.' });
  const expired = u.verificationExpires && u.verificationExpires < new Date();
  if (!u.verificationCode || u.verificationCode !== code || expired) {
    u.verificationAttempts = (u.verificationAttempts || 0) + 1; await u.save();
    return res.status(400).json({ error: expired ? 'This code has expired. Please press "Resend code".' : 'Invalid verification code.' });
  }
  u.isVerified = true; u.verificationCode = undefined; u.verificationExpires = undefined; u.verificationAttempts = 0; await u.save();
  res.json({ message: 'Email verified.', user: safeUser(u) });
}));

app.post('/api/resend-verification', authLimiter, auth, wrap(async (req, res) => {
  const u = req.user;
  if (u.isVerified) return res.json({ message: 'Already verified.' });
  const wait = u.verificationSentAt ? RESEND_COOLDOWN - (Date.now() - u.verificationSentAt.getTime()) : 0;
  if (wait > 0) return res.status(429).json({ error: `Please wait ${Math.ceil(wait / 1000)}s before requesting another code.`, retryAfter: Math.ceil(wait / 1000) });
  u.verificationCode = newCode(); u.verificationExpires = new Date(Date.now() + CODE_TTL); u.verificationAttempts = 0; u.verificationSentAt = new Date();
  await u.save();
  queueVerificationEmail(u.email, u.verificationCode);
  res.json({ message: 'A new code is on its way. Check your inbox and spam folder.', cooldown: RESEND_COOLDOWN / 1000 });
}));

/* ---------------- Forgot / reset password ---------------- */
const passwordProblem = pw => pw.length < 8 ? 'Password must be at least 8 characters.'
  : !/[A-Z]/.test(pw) ? 'Password must include at least one capital letter (A-Z).'
  : !/[0-9]/.test(pw) ? 'Password must include at least one number (0-9).' : null;
const resetHash = (code, userId) => sha(`${userId}:${code}`);

// Always answers the same way, so nobody can use this form to find out which emails are registered.
app.post('/api/forgot-password', authLimiter, wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return res.status(400).json({ error: 'Enter a valid email address.' });
  const reply = { message: 'If an account exists for that email, a 6-digit reset code is on its way. Check your inbox and spam folder.', cooldown: RESEND_COOLDOWN / 1000 };
  const user = await User.findOne({ email });
  if (!user) return res.json(reply);
  const wait = user.resetSentAt ? RESEND_COOLDOWN - (Date.now() - user.resetSentAt.getTime()) : 0;
  if (wait > 0) return res.json(reply); // too soon: quietly skip so the inbox isn't flooded
  const code = newCode();
  user.resetCodeHash = resetHash(code, user._id);
  user.resetExpires = new Date(Date.now() + CODE_TTL);
  user.resetAttempts = 0;
  user.resetSentAt = new Date();
  await user.save();
  queuePasswordResetEmail(user.email, code);
  res.json(reply);
}));

app.post('/api/reset-password', authLimiter, wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const code = String(req.body.code || '').trim();
  const password = String(req.body.password || '');
  const problem = passwordProblem(password);
  if (problem) return res.status(400).json({ error: problem });
  if (!/^\d{6}$/.test(code)) return res.status(400).json({ error: 'Enter the 6-digit code from the email.' });
  const bad = { error: 'This code is invalid or has expired. Please request a new one.' };
  const user = email ? await User.findOne({ email }) : null;
  if (!user || !user.resetCodeHash || !user.resetExpires || user.resetExpires < new Date()) return res.status(400).json(bad);
  if ((user.resetAttempts || 0) >= MAX_ATTEMPTS) return res.status(429).json({ error: 'Too many wrong attempts. Please request a new code.' });
  const given = Buffer.from(resetHash(code, user._id), 'hex'), real = Buffer.from(user.resetCodeHash, 'hex');
  if (given.length !== real.length || !crypto.timingSafeEqual(given, real)) {
    user.resetAttempts = (user.resetAttempts || 0) + 1; await user.save();
    return res.status(400).json(bad);
  }
  const c = await hashPassword(password);
  user.passwordSalt = c.salt; user.passwordHash = c.hash;
  user.resetCodeHash = undefined; user.resetExpires = undefined; user.resetAttempts = 0; user.resetSentAt = undefined;
  user.isVerified = true; // they just proved they own this inbox
  await user.save();
  await AuthSession.deleteMany({ userId: user._id }); // sign out every device that knew the old password
  res.json({ message: 'Password changed. You can now log in with your new password.' });
}));

app.post('/api/login', authLimiter, wrap(async (req, res) => {
  const email = String(req.body.email || '').trim().toLowerCase();
  const password = String(req.body.password || '');
  const user = email && password ? await User.findOne({ email }) : null;
  if (!user) return res.status(401).json({ error: 'Invalid email or password.' });
  const actual = await scrypt(password, user.passwordSalt, 64);
  const expected = Buffer.from(user.passwordHash, 'hex');
  if (actual.length !== expected.length || !crypto.timingSafeEqual(actual, expected)) return res.status(401).json({ error: 'Invalid email or password.' });
  await createSession(res, user);
  res.json({ user: safeUser(user), message: 'Login successful.' });
}));

app.post('/api/logout', wrap(async (req, res) => {
  const token = cookieToken(req);
  const s = token && await AuthSession.findById(sha(token));
  if (s) { await Promise.all([LoginSession.updateOne({ _id: s.sessionId }, { logoutAt: new Date(), status: 'logged out' }), AuthSession.deleteOne({ _id: s._id })]); }
  res.setHeader('Set-Cookie', 'masterpiece_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0');
  res.json({ message: 'Logged out.' });
}));

app.get('/api/me', auth, (req, res) => res.json({ user: safeUser(req.user), isAdmin: req.user.email === ADMIN_EMAIL }));

/* ---------------- Profile & skills ---------------- */
app.get('/api/people', auth, wrap(async (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  let users = await User.find({ _id: { $ne: req.user._id }, isVerified: true });
  if (q) users = users.filter(u => u.name.toLowerCase().includes(q) || (u.location || '').toLowerCase().includes(q) || u.skills.some(s => s.name.toLowerCase().includes(q)));
  const best = await bestResults(users.map(u => u._id));
  res.json({ people: users.map(u => ({ id: u._id, name: u.name, location: u.location, bio: u.bio, skills: u.skills, verified: Object.entries(best[u._id] || {}).map(([language, r]) => ({ language, level: r.level, score: r.score })) })) });
}));

app.get('/api/profile/:userId', auth, wrap(async (req, res) => {
  const u = await User.findById(req.params.userId);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  res.json({ user: u._id === req.user._id ? safeUser(u) : { id: u._id, name: u.name, location: u.location, bio: u.bio, skills: u.skills } });
}));

app.patch('/api/profile/:userId', auth, own, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim(), location = String(req.body.location || '').trim(), bio = String(req.body.bio || '').trim();
  if (name.length < 2 || !location || bio.length < 10) return res.status(400).json({ error: 'Enter a name, location and a bio of at least 10 characters.' });
  Object.assign(req.user, { name, location, bio }); await req.user.save();
  res.json({ user: safeUser(req.user) });
}));

app.get('/api/skills/:userId', auth, wrap(async (req, res) => {
  const u = await User.findById(req.params.userId);
  if (!u) return res.status(404).json({ error: 'User not found.' });
  res.json({ skills: u.skills });
}));

app.post('/api/skills/:userId', auth, own, wrap(async (req, res) => {
  const name = String(req.body.name || '').trim(), type = req.body.type;
  if (name.length < 2 || name.length > 60 || !['teach', 'learn'].includes(type)) return res.status(400).json({ error: 'Provide a valid skill name and type (teach or learn).' });
  if (req.user.skills.some(s => s.name.toLowerCase() === name.toLowerCase() && s.type === type)) return res.status(409).json({ error: 'You already added this skill.' });
  req.user.skills.push({ name, type }); await req.user.save();
  res.status(201).json({ skills: req.user.skills });
}));

app.delete('/api/skills/:userId', auth, own, wrap(async (req, res) => {
  const { name, type } = req.body || {};
  req.user.skills = req.user.skills.filter(s => !(s.name === name && s.type === type)); await req.user.save();
  res.json({ skills: req.user.skills });
}));

/* ---------------- Exchanges ---------------- */
const TRANSITIONS = { pending: ['accepted', 'rejected', 'cancelled'], accepted: ['completed', 'cancelled'] };
app.get('/api/exchanges', auth, wrap(async (req, res) => {
  const id = req.user._id;
  const list = await Exchange.find({ $or: [{ fromUserId: id }, { toUserId: id }] }).sort({ createdAt: -1 });
  const users = await User.find({ _id: { $in: list.flatMap(x => [x.fromUserId, x.toUserId]) } }, 'name');
  const nm = Object.fromEntries(users.map(u => [u._id, u.name]));
  res.json({ exchanges: list.map(x => ({ id: x._id, skill: x.skill, status: x.status, fromUserId: x.fromUserId, toUserId: x.toUserId, fromName: nm[x.fromUserId], toName: nm[x.toUserId], date: x.date, time: x.time, duration: x.duration || 1, rating: x.rating, review: x.review, createdAt: x.createdAt })) });
}));

app.post('/api/exchanges', auth, wrap(async (req, res) => {
  const toUserId = String(req.body.toUserId || ''), skill = String(req.body.skill || '').trim();
  const date = String(req.body.date || ''), time = String(req.body.time || ''), duration = Number(req.body.duration || 1);
  if (!toUserId || skill.length < 2) return res.status(400).json({ error: 'Provide toUserId and skill.' });
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(time)) return res.status(400).json({ error: 'Please choose a valid date and time.' });
  if (!Number.isInteger(duration) || duration < 1 || duration > 3) return res.status(400).json({ error: 'Duration must be 1, 2 or 3 hours.' });
  if (toUserId === req.user._id) return res.status(400).json({ error: 'You cannot request an exchange with yourself.' });
  const target = await User.findById(toUserId);
  if (!target) return res.status(404).json({ error: 'User not found.' });
  if (!target.skills.some(s => s.type === 'teach' && s.name.toLowerCase() === skill.toLowerCase())) return res.status(400).json({ error: `${target.name} does not teach ${skill}.` });
  const balance = await balanceOf(req.user._id);
  if (balance < duration) return res.status(400).json({ error: `You need ${duration} Time Credit(s). Your balance is ${balance}.` });
  const x = await Exchange.create({ fromUserId: req.user._id, toUserId, skill, date, time, duration });
  res.status(201).json({ exchange: x });
}));

app.patch('/api/exchanges/:exchangeId', auth, wrap(async (req, res) => {
  const x = await Exchange.findById(req.params.exchangeId);
  if (!x) return res.status(404).json({ error: 'Exchange not found.' });
  const me = req.user._id;
  if (x.fromUserId !== me && x.toUserId !== me) return res.status(403).json({ error: 'Not your exchange.' });
  const status = req.body.status;
  if (!(TRANSITIONS[x.status] || []).includes(status)) return res.status(400).json({ error: `Cannot change status from ${x.status} to ${status}.` });
  if ((status === 'accepted' || status === 'rejected') && x.toUserId !== me) return res.status(403).json({ error: 'Only the receiver can accept or reject.' });
  const hours = x.duration || 1;
  if (status === 'completed') {
    if (x.toUserId !== me && x.fromUserId !== me) return res.status(403).json({ error: 'Not your exchange.' });
    if (await balanceOf(x.fromUserId) < hours) return res.status(400).json({ error: 'The learner does not have enough Time Credits to complete this session.' });
  }
  x.status = status; await x.save();
  if (status === 'completed') { // learner pays `duration` credits to the teacher (the receiver teaches)
    await Transaction.create([{ userId: x.toUserId, amount: hours, reason: `Taught: ${x.skill}`, exchangeId: x._id }, { userId: x.fromUserId, amount: -hours, reason: `Learned: ${x.skill}`, exchangeId: x._id }]);
  }
  res.json({ exchange: x });
}));

app.post('/api/exchanges/:exchangeId/review', auth, wrap(async (req, res) => {
  const x = await Exchange.findById(req.params.exchangeId);
  if (!x || (x.fromUserId !== req.user._id && x.toUserId !== req.user._id)) return res.status(404).json({ error: 'Exchange not found.' });
  const rating = Number(req.body.rating);
  if (x.status !== 'completed') return res.status(400).json({ error: 'Only completed exchanges can be reviewed.' });
  if (x.fromUserId !== req.user._id) return res.status(403).json({ error: 'Only the learner can rate the teacher.' });
  if (!Number.isInteger(rating) || rating < 1 || rating > 5) return res.status(400).json({ error: 'Rating must be 1-5.' });
  x.rating = rating; x.review = String(req.body.review || '').slice(0, 500); await x.save();
  res.json({ exchange: x });
}));

/* ---------------- Messages ---------------- */
async function participantExchange(req, res, id) {
  const x = await Exchange.findById(id);
  if (!x || (x.fromUserId !== req.user._id && x.toUserId !== req.user._id)) { res.status(404).json({ error: 'Exchange not found.' }); return null; }
  return x;
}
app.get('/api/messages', auth, wrap(async (req, res) => {
  const x = await participantExchange(req, res, String(req.query.exchangeId || '')); if (!x) return;
  const messages = await Message.find({ exchangeId: x._id }).sort({ createdAt: 1 });
  res.json({ messages: messages.map(m => ({ id: m._id, senderId: m.senderId, body: m.body, createdAt: m.createdAt })) });
}));
app.post('/api/messages', auth, wrap(async (req, res) => {
  const x = await participantExchange(req, res, String(req.body.exchangeId || '')); if (!x) return;
  const body = String(req.body.body || '').trim();
  if (!body || body.length > 1000) return res.status(400).json({ error: 'Message must be 1-1000 characters.' });
  if (['rejected', 'completed', 'cancelled'].includes(x.status)) return res.status(400).json({ error: 'Messaging is closed for this exchange.' });
  const m = await Message.create({ exchangeId: x._id, senderId: req.user._id, body });
  res.status(201).json({ message: m });
}));

/* ---------------- Direct chats (person to person) ---------------- */
app.get('/api/chats', auth, wrap(async (req, res) => {
  const me = req.user._id;
  const msgs = await Message.find({ $or: [{ senderId: me }, { toUserId: me }], toUserId: { $exists: true } }).sort({ createdAt: -1 }).limit(500);
  const last = new Map();
  for (const m of msgs) { const other = m.senderId === me ? m.toUserId : m.senderId; if (other && !last.has(other)) last.set(other, m); }
  const users = await User.find({ _id: { $in: [...last.keys()] } }, 'name');
  const nm = Object.fromEntries(users.map(u => [u._id, u.name]));
  res.json({ chats: [...last.entries()].filter(([id]) => nm[id]).map(([id, m]) => ({ userId: id, name: nm[id], lastBody: m.body, lastAt: m.createdAt, lastFromMe: m.senderId === me })) });
}));
app.get('/api/chats/:userId', auth, wrap(async (req, res) => {
  const me = req.user._id, other = String(req.params.userId);
  const u = await User.findById(other, 'name');
  if (!u) return res.status(404).json({ error: 'User not found.' });
  const messages = await Message.find({ $or: [{ senderId: me, toUserId: other }, { senderId: other, toUserId: me }] }).sort({ createdAt: 1 }).limit(500);
  res.json({ with: { id: other, name: u.name }, messages: messages.map(m => ({ id: m._id, senderId: m.senderId, body: m.body, createdAt: m.createdAt })) });
}));
app.post('/api/chats/:userId', auth, rateLimit(120, 60 * 1000), wrap(async (req, res) => {
  const other = String(req.params.userId), body = String(req.body.body || '').trim();
  if (other === req.user._id) return res.status(400).json({ error: 'You cannot message yourself.' });
  if (!(await User.exists({ _id: other }))) return res.status(404).json({ error: 'User not found.' });
  if (!body || body.length > 1000) return res.status(400).json({ error: 'Message must be 1-1000 characters.' });
  const m = await Message.create({ senderId: req.user._id, toUserId: other, body });
  res.status(201).json({ message: { id: m._id, senderId: m.senderId, body: m.body, createdAt: m.createdAt } });
}));

/* ---------------- Wallet ---------------- */
app.get('/api/wallet', auth, wrap(async (req, res) => {
  const transactions = await Transaction.find({ userId: req.user._id }).sort({ createdAt: -1 });
  res.json({ balance: transactions.reduce((s, t) => s + t.amount, 0), transactions: transactions.map(t => ({ id: t._id, amount: t.amount, reason: t.reason, exchangeId: t.exchangeId, createdAt: t.createdAt })) });
}));

/* ---------------- Admin ---------------- */
app.get('/api/admin/dashboard', auth, admin, wrap(async (req, res) => {
  const activeIds = new Set((await AuthSession.find({ expiresAt: { $gt: new Date() } })).map(s => s.userId));
  const users = await User.find().sort({ createdAt: -1 });
  const history = await LoginSession.find().sort({ loginAt: -1 }).limit(100);
  const ex = await Exchange.find({ status: { $in: ['pending', 'accepted'] } }).sort({ createdAt: -1 });
  const map = Object.fromEntries(users.map(u => [u._id, u]));
  const who = id => ({ name: map[id]?.name || 'Unknown', email: map[id]?.email || '' });
  res.json({
    summary: { totalUsers: users.length, activeSessions: activeIds.size, loginHistoryCount: await LoginSession.countDocuments(), activeExchanges: ex.length },
    users: users.map(u => ({ name: u.name, email: u.email, createdAt: u.createdAt, lastLoginAt: u.lastLoginAt, active: activeIds.has(u._id) })),
    loginHistory: history.map(s => ({ name: s.name, email: s.email, loginAt: s.loginAt, logoutAt: s.logoutAt, status: s.status })),
    activeExchanges: ex.map(x => ({ skill: x.skill, from: who(x.fromUserId), to: who(x.toUserId), createdAt: x.createdAt, status: x.status })),
  });
}));

/* ---------------- Assessments, level-aware matches, community ---------------- */
const { Attempt, bestResults } = registerRoutes({ app, mongoose, uid, auth, wrap, rateLimit, User });

/* ---------------- Static + errors ---------------- */
app.use(express.static(ROOT));
app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found.' }));
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  const status = err && err.status >= 400 && err.status < 500 ? err.status : 500;
  if (status === 500) console.error(err);
  res.status(status).json({ error: status === 500 ? 'Server error. Please try again.' : 'Bad request.' });
});

/* ---------------- Demo data (development only) ---------------- */
// Three ready-made, already-verified accounts so matching and the community page are never empty
// while you develop. Disabled in production unless SEED_DEMO=true. Disable anywhere with SEED_DEMO=false.
async function seedDemo() {
  const wanted = process.env.SEED_DEMO === 'true' || (process.env.SEED_DEMO !== 'false' && process.env.NODE_ENV !== 'production');
  if (!wanted) return;
  const mk = (name, email, location, bio, skills, tests) => ({ name, email, location, bio, skills, tests });
  const demo = [
    mk('Sarah Ahmed', 'sarah@demo.com', 'Dhaka', 'Graphic designer who loves helping beginners.',
      [{ name: 'UI/UX Design', type: 'teach' }, { name: 'Figma', type: 'teach' }, { name: 'Python', type: 'learn' }], { Python: [3, 2, 1, 1] }),
    mk('Karim Rahman', 'karim@demo.com', 'Chattogram', 'Frontend developer and JavaScript teacher.',
      [{ name: 'JavaScript', type: 'teach' }, { name: 'HTML/CSS', type: 'teach' }, { name: 'UI/UX Design', type: 'learn' }], { JavaScript: [3, 3, 2, 1], HTML: [3, 3, 2, 1] }),
    mk('Nadia Islam', 'nadia@demo.com', 'Sylhet', 'English tutor and aspiring programmer.',
      [{ name: 'Spoken English', type: 'teach' }, { name: 'Python', type: 'learn' }, { name: 'Photography', type: 'learn' }], { Python: [3, 1, 1, 0] }),
    mk('Rafi Hasan', 'rafi@demo.com', 'Sylhet', 'Backend developer who enjoys mentoring Python learners.',
      [{ name: 'Python', type: 'teach' }, { name: 'JavaScript', type: 'learn' }, { name: 'Spoken English', type: 'learn' }], { Python: [3, 3, 3, 1] }),
  ];
  for (const d of demo) {
    if (await User.exists({ email: d.email })) continue;
    const c = await hashPassword('Demo1234');
    const user = await User.create({ name: d.name, email: d.email, location: d.location, bio: d.bio, skills: d.skills, passwordSalt: c.salt, passwordHash: c.hash, isVerified: true });
    await Transaction.create({ userId: user._id, amount: 3, reason: 'Welcome bonus' });
    for (const [language, [e, m, h, t]] of Object.entries(d.tests)) {
      const outcomes = [];
      [['easy', e, 3], ['medium', m, 3], ['hard', h, 3], ['theory', t, 1]].forEach(([difficulty, got, total]) => {
        for (let i = 0; i < total; i++) outcomes.push({ difficulty, correct: i < got, ms: 20000 });
      });
      const result = assessment.computeResult(outcomes);
      const now = new Date();
      await Attempt.create({ userId: user._id, language, status: 'completed', seeded: true, outcomes, startedAt: now, finishedAt: now,
        result: { ...result, integrity: assessment.integrityOf({}), durationSec: 600 } });
    }
  }
  console.log('[demo] demo accounts ready (password for all: Demo1234)');
}

/* ---------------- Start ---------------- */
mongoose.connect(process.env.MONGO_URI, { serverSelectionTimeoutMS: 10000, maxPoolSize: 10 })
  .then(async () => {
    console.log('Database connected successfully!');
    await seedDemo().catch(err => console.error('[demo] seeding failed:', err.message));
    app.listen(PORT, () => console.log(`Masterpiece running at http://localhost:${PORT}`));
    verifyEmailSetup(); // prints a clear message if Gmail/SMTP login is wrong
  })
  .catch(err => { console.error('Database connection error:', err.message); process.exit(1); });
