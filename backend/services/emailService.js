const nodemailer = require('nodemailer');

const sendTwoFactorCode = async ({ email, code, purpose }) => {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const password = process.env.SMTP_PASSWORD;
  const from = process.env.EMAIL_FROM;
  if (!host || !user || !password || !from || !Number.isInteger(port) || port < 1) {
    throw new Error('Email verification is not configured. Set the SMTP settings in backend/.env.');
  }

  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: process.env.SMTP_SECURE === 'true' || port === 465,
    auth: { user, pass: password },
  });

  await transporter.sendMail({
    from,
    to: email,
    subject: 'Your LMS verification code',
    text: `Your LMS ${purpose} code is ${code}. It expires in 10 minutes. If you did not request this code, you can ignore this message.`,
  });
};

module.exports = { sendTwoFactorCode };
