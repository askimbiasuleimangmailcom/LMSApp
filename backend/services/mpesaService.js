const { createHash, timingSafeEqual } = require('node:crypto');

const API_BASES = {
  sandbox: 'https://sandbox.safaricom.co.ke',
  production: 'https://api.safaricom.co.ke',
};

let cachedToken = '';
let tokenExpiresAt = 0;
let cachedTokenConfiguration = '';

const getApiBase = () => {
  const environment = process.env.MPESA_ENV || 'sandbox';
  const apiBase = API_BASES[environment];
  if (!apiBase) throw new Error('MPESA_ENV must be sandbox or production');
  return apiBase;
};

const getShortcode = (type) => {
  const dedicatedKey = type === 'stk' ? 'MPESA_STK_SHORTCODE' : 'MPESA_C2B_SHORTCODE';
  if (process.env[dedicatedKey]) return process.env[dedicatedKey];
  if ((process.env.MPESA_ENV || 'sandbox') === 'sandbox') {
    return type === 'stk' ? '174379' : '600000';
  }
  return process.env.MPESA_SHORTCODE || '';
};

const assertCredentials = (requiresPasskey = false) => {
  const shortcodeType = requiresPasskey ? 'stk' : 'c2b';
  const shortcodeKey = requiresPasskey ? 'MPESA_STK_SHORTCODE' : 'MPESA_C2B_SHORTCODE';
  const required = ['MPESA_CONSUMER_KEY', 'MPESA_CONSUMER_SECRET'];
  if (requiresPasskey) required.push('MPESA_PASSKEY');
  if (!getShortcode(shortcodeType)) required.push(shortcodeKey);
  const missing = required.filter((name) => !process.env[name]);
  if (missing.length) {
    throw new Error(`M-PESA is not configured. Missing ${missing.join(', ')}`);
  }
  if (!process.env.MPESA_CALLBACK_BASE_URL || !process.env.MPESA_CALLBACK_TOKEN) {
    throw new Error('M-PESA callback base URL and callback token must be configured');
  }
  let callbackUrl;
  try {
    callbackUrl = new URL(process.env.MPESA_CALLBACK_BASE_URL);
  } catch {
    throw new Error('MPESA_CALLBACK_BASE_URL must be a valid HTTPS URL');
  }
  if (callbackUrl.protocol !== 'https:' || callbackUrl.username || callbackUrl.password) {
    throw new Error('MPESA_CALLBACK_BASE_URL must be an HTTPS URL without embedded credentials');
  }
  if (process.env.MPESA_CALLBACK_TOKEN.length < 32) {
    throw new Error('MPESA_CALLBACK_TOKEN must contain at least 32 characters');
  }
  if (!/^\d{5,12}$/.test(getShortcode(shortcodeType))) {
    throw new Error(`${shortcodeKey} must contain 5 to 12 digits`);
  }
  getApiBase();
};

const getCallbackUrl = (path) => {
  const base = process.env.MPESA_CALLBACK_BASE_URL.replace(/\/+$/, '');
  const url = new URL(path, `${base}/`);
  url.searchParams.set('token', process.env.MPESA_CALLBACK_TOKEN);
  return url.toString();
};

const getCallbackUrls = () => ({
  stk: getCallbackUrl('/api/payments/callback/stk'),
  validation: getCallbackUrl('/api/payments/callback/c2b-validation'),
  confirmation: getCallbackUrl('/api/payments/callback/c2b-confirmation'),
});

const readJsonResponse = async (response) => {
  const text = await response.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error('M-PESA returned an invalid response');
  }
  if (!response.ok) {
    throw new Error(data.errorMessage || 'M-PESA request failed');
  }
  return data;
};

const getAccessToken = async (requiresPasskey = false) => {
  assertCredentials(requiresPasskey);
  const configurationKey = createHash('sha256')
    .update([
      process.env.MPESA_ENV || 'sandbox',
      process.env.MPESA_CONSUMER_KEY,
      process.env.MPESA_CONSUMER_SECRET,
    ].join('\0'))
    .digest('hex');
  if (
    cachedToken &&
    cachedTokenConfiguration === configurationKey &&
    tokenExpiresAt > Date.now() + 30000
  ) return cachedToken;

  const credentials = Buffer.from(
    `${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`
  ).toString('base64');
  const response = await fetch(
    `${getApiBase()}/oauth/v1/generate?grant_type=client_credentials`,
    {
      headers: { Authorization: `Basic ${credentials}` },
      signal: AbortSignal.timeout(20000),
    }
  );
  const data = await readJsonResponse(response);
  if (!data.access_token) throw new Error('M-PESA did not return an access token');
  cachedToken = data.access_token;
  cachedTokenConfiguration = configurationKey;
  tokenExpiresAt = Date.now() + (Number(data.expires_in) || 3600) * 1000;
  return cachedToken;
};

const postJson = async (path, body, requiresPasskey = false) => {
  const token = await getAccessToken(requiresPasskey);
  const response = await fetch(`${getApiBase()}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(30000),
  });
  return readJsonResponse(response);
};

const getNairobiTimestamp = (date = new Date()) => {
  const values = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Nairobi',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date)
      .filter((part) => part.type !== 'literal')
      .map((part) => [part.type, part.value])
  );
  return `${values.year}${values.month}${values.day}${values.hour}${values.minute}${values.second}`;
};

const startStkPush = async ({ phoneNumber, amountKes, reference, description }) => {
  assertCredentials(true);
  const shortcode = getShortcode('stk');
  const timestamp = getNairobiTimestamp();
  const password = Buffer.from(
    `${shortcode}${process.env.MPESA_PASSKEY}${timestamp}`
  ).toString('base64');
  const response = await postJson('/mpesa/stkpush/v1/processrequest', {
    BusinessShortCode: shortcode,
    Password: password,
    Timestamp: timestamp,
    TransactionType: 'CustomerPayBillOnline',
    Amount: amountKes,
    PartyA: phoneNumber,
    PartyB: shortcode,
    PhoneNumber: phoneNumber,
    CallBackURL: getCallbackUrls().stk,
    AccountReference: reference,
    TransactionDesc: description.slice(0, 13),
  }, true);

  if (String(response.ResponseCode) !== '0' ||
      !response.CheckoutRequestID ||
      !response.MerchantRequestID) {
    throw new Error(response.CustomerMessage || 'M-PESA could not start the payment request');
  }
  return response;
};

const registerC2BUrls = async () => {
  assertCredentials();
  const callbacks = getCallbackUrls();
  const response = await postJson('/mpesa/c2b/v1/registerurl', {
    ShortCode: getShortcode('c2b'),
    ResponseType: 'Cancelled',
    ConfirmationURL: callbacks.confirmation,
    ValidationURL: callbacks.validation,
  });
  if (!/^0+$/.test(String(response.ResponseCode))) {
    throw new Error(response.ResponseDescription || 'M-PESA could not register C2B callbacks');
  }
  return response;
};

const normalizePhoneNumber = (input) => {
  if (typeof input !== 'string') return null;
  const digits = input.replace(/[\s()+-]/g, '');
  const normalized = digits.startsWith('0')
    ? `254${digits.slice(1)}`
    : digits.startsWith('7') || digits.startsWith('1')
      ? `254${digits}`
      : digits;
  return /^254[17]\d{8}$/.test(normalized) ? normalized : null;
};

const isValidCallbackToken = (candidate) => {
  const expected = process.env.MPESA_CALLBACK_TOKEN || '';
  if (typeof candidate !== 'string' || !expected || candidate.length !== expected.length) return false;
  const candidateBuffer = Buffer.from(candidate);
  const expectedBuffer = Buffer.from(expected);
  return candidateBuffer.length === expectedBuffer.length &&
    timingSafeEqual(candidateBuffer, expectedBuffer);
};

module.exports = {
  assertCredentials,
  getCallbackUrls,
  getShortcode,
  isValidCallbackToken,
  normalizePhoneNumber,
  registerC2BUrls,
  startStkPush,
};
