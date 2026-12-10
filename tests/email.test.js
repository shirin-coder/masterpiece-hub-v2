const test = require('node:test');
const assert = require('node:assert/strict');

test('with BREVO_API_KEY the code is sent over HTTPS (no SMTP)', async () => {
  process.env.BREVO_API_KEY = 'xkeysib-test';
  process.env.MAIL_FROM = 'sender@example.com';
  const calls = [];
  const realFetch = global.fetch;
  global.fetch = async (url, opts) => { calls.push({ url, opts }); return { ok: true, status: 200, json: async () => ({ messageId: 'abc' }) }; };
  try {
    const { sendVerificationEmail } = require('../utils/sendEmail');
    await sendVerificationEmail('user@example.com', '123456');
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, 'https://api.brevo.com/v3/smtp/email');
    assert.equal(calls[0].opts.headers['api-key'], 'xkeysib-test');
    const body = JSON.parse(calls[0].opts.body);
    assert.equal(body.sender.email, 'sender@example.com');
    assert.deepEqual(body.to, [{ email: 'user@example.com' }]);
    assert.match(body.subject, /123456/);
  } finally { global.fetch = realFetch; delete process.env.BREVO_API_KEY; delete process.env.MAIL_FROM; }
});

test('password reset emails say "reset", not "verification"', async () => {
  process.env.BREVO_API_KEY = 'xkeysib-test';
  process.env.MAIL_FROM = 'sender@example.com';
  let body;
  const realFetch = global.fetch;
  global.fetch = async (url, opts) => { body = JSON.parse(opts.body); return { ok: true, status: 200, json: async () => ({ messageId: 'x' }) }; };
  try {
    const { sendPasswordResetEmail } = require('../utils/sendEmail');
    await sendPasswordResetEmail('user@example.com', '654321');
    assert.match(body.subject, /password reset code/);
    assert.match(body.textContent, /654321/);
    assert.doesNotMatch(body.subject, /verification/);
  } finally { global.fetch = realFetch; delete process.env.BREVO_API_KEY; delete process.env.MAIL_FROM; }
});
