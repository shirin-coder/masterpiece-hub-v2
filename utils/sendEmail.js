// Email sending for Masterpiece Hub.
//
// Why this file was rewritten:
//  * The old version created a brand-new Gmail connection for EVERY email
//    (TCP + TLS + login = several seconds) and the signup request waited for it.
//  * There were no timeouts, so a blocked/slow SMTP connection could hang for minutes.
//  * Failures were swallowed, so you never knew WHY a code did not arrive.
//
// Now: one reusable (pooled) connection, short timeouts, automatic retries,
// a startup self-check that tells you exactly what is wrong, and sending
// happens in the background so signup never waits for it.

const nodemailer = require('nodemailer');

function readConfig() {
  const user = process.env.SMTP_USER || process.env.EMAIL_USER || '';
  // Gmail shows app passwords as "abcd efgh ijkl mnop" - the spaces must go.
  const pass = String(process.env.SMTP_PASS || process.env.EMAIL_PASS || '').replace(/\s+/g, '');
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = Number(process.env.SMTP_PORT || 465);
  const secure = process.env.SMTP_SECURE ? process.env.SMTP_SECURE === 'true' : port === 465;
  const from = process.env.MAIL_FROM || user;
  return { user, pass, host, port, secure, from };
}

// --- Brevo HTTPS API (works on hosts that block SMTP ports, e.g. Render's free plan) ---
// Set BREVO_API_KEY and MAIL_FROM (an address you verified as a sender in Brevo).
const brevoKey = () => String(process.env.BREVO_API_KEY || '').trim();
async function brevoFetch(path, options = {}) {
  const res = await fetch('https://api.brevo.com/v3' + path, {
    ...options,
    headers: { accept: 'application/json', 'content-type': 'application/json', 'api-key': brevoKey() },
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) {
    let detail = '';
    try { detail = (await res.json()).message || ''; } catch (_) { /* no body */ }
    const err = new Error(`Brevo ${res.status}: ${detail || res.statusText}`);
    err.status = res.status;
    throw err;
  }
  return res.json().catch(() => ({}));
}

let transporter = null;
let cachedKey = '';

function getTransporter() {
  const c = readConfig();
  if (!c.user || !c.pass) return null;
  const key = JSON.stringify(c);
  if (transporter && key === cachedKey) return transporter;
  cachedKey = key;
  transporter = nodemailer.createTransport({
    host: c.host,
    port: c.port,
    secure: c.secure,
    auth: { user: c.user, pass: c.pass },
    pool: true,            // keep the connection open and reuse it
    maxConnections: 3,
    maxMessages: 100,
    connectionTimeout: 10000, // fail fast instead of hanging
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
  return transporter;
}

function explain(err) {
  const msg = String(err && (err.response || err.message) || err);
  if (msg.startsWith('Brevo ') || msg.startsWith('MAIL_FROM')) return msg;
  if (err && (err.code === 'EAUTH' || /535|Username and Password not accepted|Invalid login/i.test(msg)))
    return 'Gmail rejected the login. EMAIL_PASS must be a 16-character Google "App Password" (2-Step Verification must be ON), not your normal Gmail password.';
  if (err && (err.code === 'ETIMEDOUT' || err.code === 'ECONNECTION' || err.code === 'ESOCKET' || err.code === 'ECONNREFUSED'))
    return 'Could not reach the SMTP server (network/firewall/ISP blocking). Try SMTP_PORT=587 in .env, another network, or a different provider such as Brevo.';
  if (/quota|rate|limit|550-5\.4\.5/i.test(msg))
    return 'The sending limit of this mail account has been reached. Try again later or use a dedicated provider.';
  return msg;
}

// Run once at startup so problems show up immediately in the terminal.
async function verifyEmailSetup() {
  if (brevoKey()) {
    try {
      await brevoFetch('/account');
      console.log('[email] Brevo API key OK - verification emails will be sent over HTTPS.');
      if (!process.env.MAIL_FROM) console.warn('[email] MAIL_FROM is not set. Set it to the sender address you verified in Brevo.');
      return true;
    } catch (err) {
      console.error('[email] Brevo check FAILED: ' + err.message + ' (check BREVO_API_KEY)');
      return false;
    }
  }
  const t = getTransporter();
  if (!t) {
    console.warn('[email] EMAIL_USER / EMAIL_PASS are not set. Verification codes will be printed in this terminal instead of being emailed.');
    return false;
  }
  try {
    await t.verify();
    console.log('[email] SMTP connection OK - verification emails can be sent.');
    return true;
  } catch (err) {
    console.error('[email] SMTP check FAILED: ' + explain(err));
    return false;
  }
}

const COPY = {
  verify: {
    subject: code => `${code} is your Masterpiece Hub verification code`,
    heading: 'Welcome to Masterpiece Hub',
    intro: 'Use this code to verify your email:',
    footer: 'This code expires in 10 minutes. If you did not create an account, you can safely ignore this email.',
    plain: code => `Your Masterpiece Hub verification code is ${code}.\n\nIt expires in 10 minutes. If you did not create an account, you can ignore this email.`,
    label: 'verification code',
  },
  reset: {
    subject: code => `${code} is your Masterpiece Hub password reset code`,
    heading: 'Reset your password',
    intro: 'Use this code to choose a new password:',
    footer: 'This code expires in 10 minutes. If you did not ask to reset your password, you can safely ignore this email - your password has not been changed.',
    plain: code => `Your Masterpiece Hub password reset code is ${code}.\n\nIt expires in 10 minutes. If you did not ask to reset your password, you can ignore this email - your password has not been changed.`,
    label: 'password reset code',
  },
};

function buildMessage(to, code, from, kind = 'verify') {
  const c = COPY[kind] || COPY.verify;
  const html = `
    <div style="font-family:Arial,sans-serif;max-width:480px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:12px">
      <h2 style="margin:0 0 8px;color:#111827">${c.heading}</h2>
      <p style="color:#374151">${c.intro}</p>
      <p style="font-size:34px;font-weight:700;letter-spacing:8px;margin:16px 0;color:#4f46e5">${code}</p>
      <p style="color:#6b7280;font-size:13px">${c.footer}</p>
    </div>`;
  return { from: `"Masterpiece Hub" <${from}>`, to, subject: c.subject(code), text: c.plain(code), html };
}

// Sends one email; retries a couple of times on temporary failures.
async function sendViaBrevo(to, code, kind) {
  const msg = buildMessage(to, code, process.env.MAIL_FROM || '', kind);
  const info = await brevoFetch('/smtp/email', {
    method: 'POST',
    body: JSON.stringify({
      sender: { name: 'Masterpiece Hub', email: process.env.MAIL_FROM },
      to: [{ email: to }],
      subject: msg.subject,
      htmlContent: msg.html,
      textContent: msg.text,
    }),
  });
  console.log(`[email] sent to ${to} via Brevo id=${info.messageId}`);
  return info;
}

async function deliverCodeEmail(to, code, kind) {
  if (brevoKey()) {
    if (!process.env.MAIL_FROM) throw new Error('MAIL_FROM is required with BREVO_API_KEY');
    const delays = [0, 2000, 6000];
    let lastErr;
    for (let i = 0; i < delays.length; i++) {
      if (delays[i]) await new Promise(r => setTimeout(r, delays[i]));
      try { return await sendViaBrevo(to, code, kind); } catch (err) {
        lastErr = err;
        console.error(`[email] Brevo attempt ${i + 1} failed for ${to}: ${err.message}`);
        if (err.status === 401 || err.status === 403) break; // wrong key / unverified sender: retrying won't help
      }
    }
    throw lastErr;
  }
  const t = getTransporter();
  if (!t) {
    console.log(`[email] (not configured) ${(COPY[kind] || COPY.verify).label} for ${to}: ${code}`);
    return { simulated: true };
  }
  const { from } = readConfig();
  const delays = [0, 2000, 6000];
  let lastErr;
  for (let i = 0; i < delays.length; i++) {
    if (delays[i]) await new Promise(r => setTimeout(r, delays[i]));
    try {
      const info = await t.sendMail(buildMessage(to, code, from, kind));
      console.log(`[email] sent to ${to} (attempt ${i + 1}) id=${info.messageId}`);
      return info;
    } catch (err) {
      lastErr = err;
      console.error(`[email] attempt ${i + 1} failed for ${to}: ${explain(err)}`);
      if (err && err.code === 'EAUTH') break; // retrying a wrong password is pointless
    }
  }
  throw lastErr;
}

// Remember the last result so /api/health can show why emails fail (no addresses, codes or keys).
const status = { lastSentAt: null, lastError: null, lastErrorAt: null };
const hidePrivate = text => String(text)
  .replace(/[^\s@<>]+@[^\s@<>]+/g, '[email]')
  .replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '[ip]')
  .slice(0, 300);
async function sendCodeEmail(to, code, kind = 'verify') {
  try {
    const info = await deliverCodeEmail(to, code, kind);
    if (!info || !info.simulated) Object.assign(status, { lastSentAt: new Date(), lastError: null, lastErrorAt: null });
    return info;
  } catch (err) {
    Object.assign(status, { lastError: hidePrivate(explain(err)), lastErrorAt: new Date() });
    throw err;
  }
}
const emailStatus = () => ({
  provider: brevoKey() ? 'brevo' : getTransporter() ? 'smtp' : 'not configured',
  senderSet: !!(process.env.MAIL_FROM || readConfig().user),
  ...status,
});

// Fire-and-forget: returns immediately so the HTTP request is never blocked.
const sendVerificationEmail = (to, code) => sendCodeEmail(to, code, 'verify');
const sendPasswordResetEmail = (to, code) => sendCodeEmail(to, code, 'reset');
function queueVerificationEmail(to, code) {
  sendVerificationEmail(to, code).catch(() => {});
}
function queuePasswordResetEmail(to, code) {
  sendPasswordResetEmail(to, code).catch(() => {});
}

module.exports = { sendVerificationEmail, sendPasswordResetEmail, queueVerificationEmail, queuePasswordResetEmail, verifyEmailSetup, emailStatus };
