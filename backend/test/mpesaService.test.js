const test = require('node:test');
const assert = require('node:assert/strict');
const mpesa = require('../services/mpesaService');

const withEnvironment = (values, callback) => {
  const previous = {};
  for (const [key, value] of Object.entries(values)) {
    previous[key] = process.env[key];
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  try {
    callback();
  } finally {
    for (const [key, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
};

test('normalizes valid Kenyan M-PESA phone number formats', () => {
  assert.equal(mpesa.normalizePhoneNumber('0712 345 678'), '254712345678');
  assert.equal(mpesa.normalizePhoneNumber('+254 112 345 678'), '254112345678');
  assert.equal(mpesa.normalizePhoneNumber('254712345678'), '254712345678');
  assert.equal(mpesa.normalizePhoneNumber('0112345678'), '254112345678');
});

test('rejects invalid Kenyan phone numbers', () => {
  assert.equal(mpesa.normalizePhoneNumber('07123'), null);
  assert.equal(mpesa.normalizePhoneNumber('255712345678'), null);
  assert.equal(mpesa.normalizePhoneNumber(undefined), null);
});

test('callback tokens are compared without accepting missing or incorrect values', () => {
  withEnvironment({ MPESA_CALLBACK_TOKEN: 'a-long-random-callback-token-value' }, () => {
    assert.equal(mpesa.isValidCallbackToken('a-long-random-callback-token-value'), true);
    assert.equal(mpesa.isValidCallbackToken('a-long-random-callback-token-valuf'), false);
    assert.equal(mpesa.isValidCallbackToken(undefined), false);
  });
});

test('callback URLs use the HTTPS backend base URL and include the shared callback token', () => {
  withEnvironment({
    MPESA_CALLBACK_BASE_URL: 'https://lms.example.test/',
    MPESA_CALLBACK_TOKEN: 'a-long-random-callback-token-value',
  }, () => {
    const urls = mpesa.getCallbackUrls();
    assert.equal(
      urls.stk,
      'https://lms.example.test/api/payments/callback/stk?token=a-long-random-callback-token-value',
    );
    assert.match(urls.validation, /\/api\/payments\/callback\/c2b-validation\?/);
    assert.match(urls.confirmation, /\/api\/payments\/callback\/c2b-confirmation\?/);
    assert.doesNotMatch(`${urls.validation}${urls.confirmation}`, /mpesa/i);
  });
});

test('uses separate Daraja sandbox test shortcodes for STK Push and Paybill', () => {
  withEnvironment({
    MPESA_ENV: 'sandbox',
    MPESA_STK_SHORTCODE: undefined,
    MPESA_C2B_SHORTCODE: undefined,
    MPESA_SHORTCODE: undefined,
  }, () => {
    assert.equal(mpesa.getShortcode('stk'), '174379');
    assert.equal(mpesa.getShortcode('c2b'), '600000');
  });
});

test('accepts Daraja zero-padded success codes when registering C2B callbacks', async (t) => {
  const environment = {
    MPESA_ENV: 'sandbox',
    MPESA_CONSUMER_KEY: 'test-consumer-key',
    MPESA_CONSUMER_SECRET: 'test-consumer-secret',
    MPESA_C2B_SHORTCODE: '600000',
    MPESA_CALLBACK_BASE_URL: 'https://lms.example.test',
    MPESA_CALLBACK_TOKEN: 'a-long-random-callback-token-value',
  };
  const previousEnvironment = {};
  for (const [key, value] of Object.entries(environment)) {
    previousEnvironment[key] = process.env[key];
    process.env[key] = value;
  }
  const originalFetch = global.fetch;
  t.after(() => {
    global.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousEnvironment)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  });

  global.fetch = async (url, options) => {
    if (String(url).includes('/oauth/')) {
      return {
        ok: true,
        text: async () => JSON.stringify({
          access_token: 'test-access-token',
          expires_in: 3600,
        }),
      };
    }
    assert.equal(String(url), 'https://sandbox.safaricom.co.ke/mpesa/c2b/v1/registerurl');
    const body = JSON.parse(options.body);
    assert.doesNotMatch(`${body.ValidationURL}${body.ConfirmationURL}`, /mpesa/i);
    return {
      ok: true,
      text: async () => JSON.stringify({
        ResponseCode: '00000000',
        ResponseDescription: 'Success',
      }),
    };
  };

  const result = await mpesa.registerC2BUrls();
  assert.equal(result.ResponseCode, '00000000');
});
