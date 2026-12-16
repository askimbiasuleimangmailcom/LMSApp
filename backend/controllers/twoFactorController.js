const User = require('../models/User');
const AdminAuditLog = require('../models/AdminAuditLog');
const generateToken = require('../utils/generateToken');
const emailService = require('../services/emailService');
const {
  createEmailCode,
  createChallengeToken,
  createTotpSetup,
  encryptSecret,
  hashEmailCode,
  verifyEmailCode,
  verifyTotp,
} = require('../services/twoFactorService');

const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
const EMAIL_CODE_RESEND_MS = 60 * 1000;
const MAX_EMAIL_CODE_ATTEMPTS = 5;
const MAX_CHALLENGE_ATTEMPTS = 5;
const isRequiredForRole = (role) => ['instructor', 'admin', 'superadmin'].includes(role);
const clearEmailCode = (user) => {
  user.twoFactorEmailCodeHash = '';
  user.twoFactorEmailCodeExpiresAt = null;
  user.twoFactorEmailCodePurpose = null;
  user.twoFactorEmailCodeAttempts = 0;
};
const challengeFilter = (user, purpose) => ({
  _id: user._id,
  twoFactorChallengeId: user.twoFactorChallengeId,
  twoFactorChallengePurpose: purpose,
  twoFactorChallengeExpiresAt: { $gt: new Date() },
  twoFactorChallengeAttempts: { $lt: MAX_CHALLENGE_ATTEMPTS },
});
const updateMatched = (result) => result.matchedCount > 0;

const recordChallengeFailure = async (user) => {
  const identity = {
    _id: user._id,
    twoFactorChallengeId: user.twoFactorChallengeId,
    twoFactorChallengePurpose: user.twoFactorChallengePurpose,
    twoFactorChallengeExpiresAt: { $gt: new Date() },
  };
  const increment = await User.updateOne(
    { ...identity, twoFactorChallengeAttempts: { $lt: MAX_CHALLENGE_ATTEMPTS - 1 } },
    { $inc: { twoFactorChallengeAttempts: 1 } }
  );
  if (updateMatched(increment)) return false;

  const exhausted = await User.updateOne(
    { ...identity, twoFactorChallengeAttempts: { $gte: MAX_CHALLENGE_ATTEMPTS - 1 } },
    {
      $set: {
        twoFactorChallengeId: '',
        twoFactorChallengePurpose: null,
        twoFactorChallengeExpiresAt: null,
        twoFactorChallengeAttempts: MAX_CHALLENGE_ATTEMPTS,
        twoFactorEmailCodeHash: '',
        twoFactorEmailCodeExpiresAt: null,
        twoFactorEmailCodePurpose: null,
        twoFactorEmailCodeAttempts: 0,
      },
    }
  );
  return updateMatched(exhausted);
};

const sendEmailCode = async (req, res) => {
  const { user } = req.twoFactorUser ? { user: req.twoFactorUser } : { user: null };
  const requestedPurpose = req.body.purpose;
  let purpose;
  if (req.twoFactorPurpose === 'two_factor_login') {
    purpose = 'login';
    if (!user.twoFactorMethods.includes('email')) {
      return res.status(400).json({ message: 'Email verification is not enabled for this account' });
    }
  } else if (requestedPurpose === 'remove') {
    purpose = 'remove';
    if (!user.twoFactorMethods.includes('email')) {
      return res.status(400).json({ message: 'Email verification is not enabled for this account' });
    }
  } else {
    purpose = 'setup';
    if (user.twoFactorMethods.includes('email')) {
      return res.status(409).json({ message: 'Email verification is already enabled' });
    }
  }

  const now = new Date();
  if (user.twoFactorEmailLastSentAt &&
      user.twoFactorEmailLastSentAt.getTime() > now.getTime() - EMAIL_CODE_RESEND_MS) {
    return res.status(429).json({ message: 'Wait before requesting another email code' });
  }

  const code = createEmailCode();
  user.twoFactorEmailCodeHash = hashEmailCode(code);
  user.twoFactorEmailCodeExpiresAt = new Date(now.getTime() + EMAIL_CODE_TTL_MS);
  user.twoFactorEmailCodePurpose = purpose;
  user.twoFactorEmailCodeAttempts = 0;
  await user.save();

  try {
    await emailService.sendTwoFactorCode({
      email: user.email,
      code,
      purpose: purpose === 'login' ? 'login verification' : 'security verification',
    });
  } catch (error) {
    clearEmailCode(user);
    await user.save();
    return res.status(503).json({
      message: error.message.includes('not configured')
        ? error.message
        : 'Unable to send the verification email. Check the Brevo API configuration.',
    });
  }

  user.twoFactorEmailLastSentAt = now;
  await user.save();
  return res.status(200).json({ message: `A verification code was sent to ${user.email}.` });
};

const sendEmailCodeForSetup = async (req, res) => {
  if (req.twoFactorPurpose === 'two_factor_login') {
    return res.status(403).json({ message: 'Email codes are available only for enabled methods' });
  }
  req.body.purpose = 'setup';
  return sendEmailCode(req, res);
};

const sendAuthenticatorRecoveryCode = async (req, res, next) => {
  try {
    const user = req.twoFactorUser;
    if (req.twoFactorPurpose !== 'two_factor_login' || user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Authenticator email recovery is only available to Super Admins during sign-in' });
    }
    if (!user.twoFactorMethods.includes('totp') || user.twoFactorMethods.includes('email')) {
      return res.status(409).json({ message: 'Use an enabled verification method for this account' });
    }

    const now = new Date();
    if (user.twoFactorEmailLastSentAt &&
        user.twoFactorEmailLastSentAt.getTime() > now.getTime() - EMAIL_CODE_RESEND_MS) {
      return res.status(429).json({ message: 'Wait before requesting another recovery code' });
    }

    const code = createEmailCode();
    user.twoFactorEmailCodeHash = hashEmailCode(code);
    user.twoFactorEmailCodeExpiresAt = new Date(now.getTime() + EMAIL_CODE_TTL_MS);
    user.twoFactorEmailCodePurpose = 'recovery';
    user.twoFactorEmailCodeAttempts = 0;
    await user.save();

    try {
      await emailService.sendTwoFactorCode({
        email: user.email,
        code,
        purpose: 'authenticator recovery',
      });
    } catch (error) {
      clearEmailCode(user);
      await user.save();
      return res.status(503).json({
        message: error.message.includes('not configured')
          ? error.message
          : 'Unable to send the recovery email. Check the Brevo API configuration.',
      });
    }

    user.twoFactorEmailLastSentAt = now;
    await user.save();
    return res.status(200).json({
      message: 'A recovery code was sent to your account email. It expires in 10 minutes.',
    });
  } catch (error) {
    return next(error);
  }
};

const beginSetup = async (req, res, next) => {
  try {
    if (req.twoFactorPurpose === 'two_factor_login') {
      return res.status(403).json({ message: 'A login challenge cannot start a new 2FA setup' });
    }
    const { method } = req.body;
    if (!['totp', 'email'].includes(method)) {
      return res.status(400).json({ message: 'Choose authenticator app or email verification' });
    }
    if (req.twoFactorUser.twoFactorMethods.includes(method)) {
      if (req.twoFactorPurpose === 'two_factor_setup') {
        const challenge = createChallengeToken(req.twoFactorUser._id, 'login');
        req.twoFactorUser.twoFactorChallengeId = challenge.challengeId;
        req.twoFactorUser.twoFactorChallengeAttempts = 0;
        req.twoFactorUser.twoFactorChallengePurpose = 'login';
        req.twoFactorUser.twoFactorChallengeExpiresAt = challenge.expiresAt;
        await req.twoFactorUser.save();
        return res.status(200).json({
          requiresTwoFactor: true,
          challengeToken: challenge.token,
          methods: req.twoFactorUser.twoFactorMethods,
          message: 'This method is already enabled. Verify with your current code to sign in.',
        });
      }
      return res.status(409).json({ message: 'This two-factor method is already enabled' });
    }

    if (method === 'email') return await sendEmailCodeForSetup(req, res);

    const setup = await createTotpSetup(req.twoFactorUser.email);
    req.twoFactorUser.twoFactorPendingTotpSecret = setup.encryptedSecret;
    await req.twoFactorUser.save();
    return res.status(200).json({
      method,
      qrCodeDataUrl: setup.qrCodeDataUrl,
      message: 'Scan the QR code with an authenticator app, then enter its current code.',
    });
  } catch (error) {
    next(error);
  }
};

const consumeEmailCode = async (user, code, purpose) => {
  const expiresAt = user.twoFactorEmailCodeExpiresAt;
  if (user.twoFactorEmailCodePurpose !== purpose ||
      !expiresAt || expiresAt <= new Date() ||
      user.twoFactorEmailCodeAttempts >= MAX_EMAIL_CODE_ATTEMPTS) {
    clearEmailCode(user);
    await user.save();
    return false;
  }
  if (!verifyEmailCode(user.twoFactorEmailCodeHash, code)) {
    user.twoFactorEmailCodeAttempts += 1;
    if (user.twoFactorEmailCodeAttempts >= MAX_EMAIL_CODE_ATTEMPTS) clearEmailCode(user);
    await user.save();
    return false;
  }
  clearEmailCode(user);
  await user.save();
  return true;
};

const verifyLoginFactor = async (user, method, code) => {
  if (!user.twoFactorMethods.includes(method)) return false;
  if (method === 'email') return consumeEmailCode(user, code, 'login');
  const step = verifyTotp(user.twoFactorTotpSecret, code);
  if (step === null || step <= user.twoFactorLastTotpStep) return false;
  user.twoFactorLastTotpStep = step;
  return true;
};

const verifySetupFactor = async (user, method, code) => {
  if (user.twoFactorMethods.includes(method)) return false;
  if (method === 'email') return consumeEmailCode(user, code, 'setup');
  if (!user.twoFactorPendingTotpSecret) return false;
  const step = verifyTotp(user.twoFactorPendingTotpSecret, code);
  if (step === null) return false;
  user.twoFactorTotpSecret = user.twoFactorPendingTotpSecret;
  user.twoFactorPendingTotpSecret = '';
  user.twoFactorLastTotpStep = step;
  return true;
};

const verifyCode = async (req, res, next) => {
  try {
    const { method, code } = req.body;
    if (!['totp', 'email'].includes(method) || typeof code !== 'string') {
      return res.status(400).json({ message: 'Enter a valid two-factor code' });
    }

    const user = req.twoFactorUser;
    if (req.twoFactorPurpose === 'two_factor_login') {
      const previousTotpStep = user.twoFactorLastTotpStep;
      const verified = await verifyLoginFactor(user, method, code);
      if (!verified) {
        const exhausted = await recordChallengeFailure(user);
        return res.status(401).json({
          message: exhausted
            ? 'Too many verification attempts. Sign in again to restart.'
            : 'The two-factor code is invalid or expired',
        });
      }
      const updates = {
        twoFactorChallengeId: '',
        twoFactorChallengePurpose: null,
        twoFactorChallengeExpiresAt: null,
        twoFactorChallengeAttempts: 0,
        twoFactorSetupRequired: false,
      };
      const filter = challengeFilter(user, 'login');
      if (method === 'totp') {
        filter.twoFactorLastTotpStep = previousTotpStep;
        updates.twoFactorLastTotpStep = user.twoFactorLastTotpStep;
      }
      const consumed = await User.updateOne(filter, { $set: updates });
      if (!updateMatched(consumed)) {
        return res.status(401).json({ message: 'This two-factor challenge has expired or was already used' });
      }
      return res.status(200).json({
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          avatar: user.avatar,
          createdAt: user.createdAt,
          twoFactorMethods: user.twoFactorMethods,
          twoFactorRequired: isRequiredForRole(user.role),
        },
        token: generateToken(user._id),
      });
    }

    const verified = await verifySetupFactor(user, method, code);
    if (!verified) {
      const exhausted = req.twoFactorPurpose === 'two_factor_setup'
        ? await recordChallengeFailure(user)
        : false;
      return res.status(401).json({
        message: exhausted
          ? 'Too many verification attempts. Sign in again to restart.'
          : 'The verification code is invalid or expired',
      });
    }
    user.twoFactorMethods = [...new Set([...(user.twoFactorMethods || []), method])];
    user.twoFactorSetupRequired = false;

    if (req.twoFactorPurpose === 'two_factor_setup') {
      const consumed = await User.updateOne(
        challengeFilter(user, 'setup'),
        {
          $set: {
            twoFactorMethods: user.twoFactorMethods,
            twoFactorSetupRequired: false,
            twoFactorTotpSecret: user.twoFactorTotpSecret,
            twoFactorPendingTotpSecret: '',
            twoFactorLastTotpStep: user.twoFactorLastTotpStep,
            twoFactorChallengeId: '',
            twoFactorChallengePurpose: null,
            twoFactorChallengeExpiresAt: null,
            twoFactorChallengeAttempts: 0,
          },
        }
      );
      if (!updateMatched(consumed)) {
        return res.status(401).json({ message: 'This two-factor challenge has expired or was already used' });
      }
      return res.status(200).json({
        user: {
          _id: user._id,
          name: user.name,
          email: user.email,
          role: user.role,
          avatar: user.avatar,
          createdAt: user.createdAt,
          twoFactorMethods: user.twoFactorMethods,
          twoFactorRequired: isRequiredForRole(user.role),
        },
        token: generateToken(user._id),
      });
    }
    await user.save();
    return res.status(200).json({
      methods: user.twoFactorMethods,
      required: isRequiredForRole(user.role),
      message: 'Two-factor method enabled.',
    });
  } catch (error) {
    next(error);
  }
};

const verifyAuthenticatorRecoveryCode = async (req, res, next) => {
  try {
    const user = req.twoFactorUser;
    const { code } = req.body || {};
    if (req.twoFactorPurpose !== 'two_factor_login' || user.role !== 'superadmin') {
      return res.status(403).json({ message: 'Authenticator email recovery is only available to Super Admins during sign-in' });
    }
    if (typeof code !== 'string') {
      return res.status(400).json({ message: 'Enter the six-digit recovery code' });
    }

    const now = new Date();
    const codeIsCurrent = user.twoFactorEmailCodePurpose === 'recovery' &&
      user.twoFactorEmailCodeExpiresAt > now &&
      user.twoFactorEmailCodeAttempts < MAX_EMAIL_CODE_ATTEMPTS;
    if (!codeIsCurrent || !verifyEmailCode(user.twoFactorEmailCodeHash, code)) {
      if (codeIsCurrent) {
        user.twoFactorEmailCodeAttempts += 1;
        if (user.twoFactorEmailCodeAttempts >= MAX_EMAIL_CODE_ATTEMPTS) clearEmailCode(user);
        await user.save();
      } else {
        clearEmailCode(user);
        await user.save();
      }
      const exhausted = await recordChallengeFailure(user);
      return res.status(401).json({
        message: exhausted
          ? 'Too many verification attempts. Sign in again to restart.'
          : 'The recovery code is invalid or expired',
      });
    }

    const setupChallenge = createChallengeToken(user._id, 'setup');
    const reset = await User.updateOne(
      {
        ...challengeFilter(user, 'login'),
        role: 'superadmin',
        isActive: true,
        twoFactorEmailCodeHash: user.twoFactorEmailCodeHash,
        twoFactorEmailCodePurpose: 'recovery',
        twoFactorEmailCodeExpiresAt: { $gt: now },
        twoFactorEmailCodeAttempts: { $lt: MAX_EMAIL_CODE_ATTEMPTS },
      },
      {
        $set: {
          twoFactorMethods: [],
          twoFactorSetupRequired: true,
          twoFactorTotpSecret: '',
          twoFactorPendingTotpSecret: '',
          twoFactorLastTotpStep: 0,
          twoFactorEmailCodeHash: '',
          twoFactorEmailCodeExpiresAt: null,
          twoFactorEmailCodePurpose: null,
          twoFactorEmailCodeAttempts: 0,
          twoFactorEmailLastSentAt: null,
          twoFactorChallengeId: setupChallenge.challengeId,
          twoFactorChallengeAttempts: 0,
          twoFactorChallengePurpose: 'setup',
          twoFactorChallengeExpiresAt: setupChallenge.expiresAt,
        },
      }
    );
    if (!updateMatched(reset)) {
      return res.status(401).json({ message: 'The recovery code is invalid or expired' });
    }

    await AdminAuditLog.create({
      actorId: user._id,
      actorName: user.name,
      actorEmail: user.email,
      action: 'user.two_factor_recovery_reset',
      entityType: 'user',
      entityId: String(user._id),
      entityName: user.email,
      details: 'Super Admin verified their password challenge and account email; authenticator reset and enrollment required.',
    });

    return res.status(200).json({
      requiresTwoFactorSetup: true,
      challengeToken: setupChallenge.token,
      user: {
        _id: user._id,
        name: user.name,
        email: user.email,
        role: user.role,
        avatar: user.avatar,
        createdAt: user.createdAt,
        twoFactorMethods: [],
        twoFactorRequired: true,
      },
      message: 'Authenticator reset. Set up a new authenticator to finish signing in.',
    });
  } catch (error) {
    return next(error);
  }
};

const getStatus = (req, res) => {
  res.status(200).json({
    methods: req.user.twoFactorMethods || [],
    required: isRequiredForRole(req.user.role),
    setupRequired: Boolean(req.user.twoFactorSetupRequired),
  });
};

const removeMethod = async (req, res, next) => {
  try {
    const { method, password, code } = req.body;
    if (!['totp', 'email'].includes(method) || typeof password !== 'string' || typeof code !== 'string') {
      return res.status(400).json({ message: 'Password, method, and verification code are required' });
    }
    const user = await User.findById(req.user._id).select(
      '+password +twoFactorTotpSecret +twoFactorLastTotpStep +twoFactorEmailCodeHash ' +
      '+twoFactorEmailCodeExpiresAt +twoFactorEmailCodePurpose +twoFactorEmailCodeAttempts'
    );
    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'The password is incorrect' });
    }
    if (!user.twoFactorMethods.includes(method)) {
      return res.status(404).json({ message: 'That two-factor method is not enabled' });
    }
    if (isRequiredForRole(user.role) && user.twoFactorMethods.length <= 1) {
      return res.status(400).json({ message: 'This account must keep at least one two-factor method enabled' });
    }

    let verified = false;
    if (method === 'email') {
      verified = await consumeEmailCode(user, code, 'remove');
    } else {
      const step = verifyTotp(user.twoFactorTotpSecret, code);
      verified = step !== null && step > user.twoFactorLastTotpStep;
      if (verified) user.twoFactorLastTotpStep = step;
    }
    if (!verified) return res.status(401).json({ message: 'The verification code is invalid or expired' });

    user.twoFactorMethods = user.twoFactorMethods.filter((item) => item !== method);
    if (method === 'totp') {
      user.twoFactorTotpSecret = '';
      user.twoFactorPendingTotpSecret = '';
    }
    if (method === 'email') user.twoFactorEmailLastSentAt = null;
    if (!user.twoFactorMethods.length) user.twoFactorSetupRequired = false;
    await user.save();
    return res.status(200).json({
      methods: user.twoFactorMethods,
      required: isRequiredForRole(user.role),
      message: 'Two-factor method removed.',
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  beginSetup,
  getStatus,
  removeMethod,
  sendAuthenticatorRecoveryCode,
  sendEmailCode,
  verifyCode,
  verifyAuthenticatorRecoveryCode,
};
