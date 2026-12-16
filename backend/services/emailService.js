const BREVO_EMAIL_API_URL = 'https://api.brevo.com/v3/smtp/email';

const sendTwoFactorCode = async ({ email, code, purpose }) => {
  const apiKey = process.env.BREVO_API_KEY?.trim();
  const senderEmail = process.env.BREVO_SENDER_EMAIL?.trim();
  if (!apiKey || !senderEmail) {
    throw new Error(
      'Email verification is not configured. Set BREVO_SENDER_EMAIL and BREVO_API_KEY in backend/.env.'
    );
  }

  const response = await fetch(BREVO_EMAIL_API_URL, {
    method: 'POST',
    headers: {
      accept: 'application/json',
      'api-key': apiKey,
      'content-type': 'application/json',
    },
    body: JSON.stringify({
      sender: { email: senderEmail },
      to: [{ email }],
      subject: 'Your LMS verification code',
      textContent: `Your LMS ${purpose} code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this message.`,
    }),
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(`Brevo email API request failed with status ${response.status}`);
  }
};

module.exports = { sendTwoFactorCode };
