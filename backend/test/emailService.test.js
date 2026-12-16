const test = require('node:test');
const assert = require('node:assert/strict');
const { sendTwoFactorCode } = require('../services/emailService');

const withBrevoEnvironment = (t, { apiKey, senderEmail }) => {
  const previousApiKey = process.env.BREVO_API_KEY;
  const previousSenderEmail = process.env.BREVO_SENDER_EMAIL;
  if (apiKey === undefined) delete process.env.BREVO_API_KEY;
  else process.env.BREVO_API_KEY = apiKey;
  if (senderEmail === undefined) delete process.env.BREVO_SENDER_EMAIL;
  else process.env.BREVO_SENDER_EMAIL = senderEmail;
  t.after(() => {
    if (previousApiKey === undefined) delete process.env.BREVO_API_KEY;
    else process.env.BREVO_API_KEY = previousApiKey;
    if (previousSenderEmail === undefined) delete process.env.BREVO_SENDER_EMAIL;
    else process.env.BREVO_SENDER_EMAIL = previousSenderEmail;
  });
};

test('sends verification email with the Brevo API and configured sender', async (t) => {
  withBrevoEnvironment(t, {
    apiKey: 'test-brevo-api-key',
    senderEmail: 'verified-sender@example.test',
  });
  const originalFetch = global.fetch;
  let request;
  global.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, status: 201 };
  };
  t.after(() => { global.fetch = originalFetch; });

  await sendTwoFactorCode({
    email: 'recipient@example.test',
    code: '123456',
    purpose: 'login verification',
  });

  assert.equal(request.url, 'https://api.brevo.com/v3/smtp/email');
  assert.equal(request.options.method, 'POST');
  assert.equal(request.options.headers['api-key'], 'test-brevo-api-key');
  assert.equal(request.options.headers['content-type'], 'application/json');
  assert.deepEqual(JSON.parse(request.options.body), {
    sender: { email: 'verified-sender@example.test' },
    to: [{ email: 'recipient@example.test' }],
    subject: 'Your LMS verification code',
    textContent: 'Your LMS login verification code is 123456. It expires in 10 minutes. If you did not request this code, you can ignore this message.',
  });
});

test('reports missing Brevo credentials without making a network request', async (t) => {
  withBrevoEnvironment(t, { apiKey: undefined, senderEmail: undefined });
  const originalFetch = global.fetch;
  let requestMade = false;
  global.fetch = async () => {
    requestMade = true;
    return { ok: true, status: 201 };
  };
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(
    sendTwoFactorCode({ email: 'recipient@example.test', code: '123456', purpose: 'login' }),
    /BREVO_SENDER_EMAIL and BREVO_API_KEY/
  );
  assert.equal(requestMade, false);
});

test('surfaces Brevo HTTP failures without exposing the API key', async (t) => {
  const apiKey = 'do-not-expose-this-key';
  withBrevoEnvironment(t, { apiKey, senderEmail: 'verified-sender@example.test' });
  const originalFetch = global.fetch;
  global.fetch = async () => ({ ok: false, status: 401 });
  t.after(() => { global.fetch = originalFetch; });

  await assert.rejects(
    sendTwoFactorCode({ email: 'recipient@example.test', code: '123456', purpose: 'login' }),
    (error) => {
      assert.match(error.message, /Brevo email API request failed with status 401/);
      assert.equal(error.message.includes(apiKey), false);
      return true;
    }
  );
});
