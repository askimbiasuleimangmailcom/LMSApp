const { randomBytes } = require('node:crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const { OAuth2Client } = require('google-auth-library');
const generateToken = require('../utils/generateToken');
const emailService = require('../services/emailService');
const {
  createChallengeToken,
  createEmailCode,
  createEmailLoginChallengeToken,
  hashEmailCode,
  verifyEmailCode,
} = require('../services/twoFactorService');
const { removeProfilePhoto, storeProfilePhoto } = require('../services/profilePhotoService');
const { getEffectivePermissions } = require('../services/permissionService');
const { normalizeProfile, selectProfileForRole } = require('../utils/userProfile');

const isTwoFactorRequired = (role) => ['instructor', 'admin', 'superadmin'].includes(role);
const EMAIL_CODE_TTL_MS = 10 * 60 * 1000;
const EMAIL_CODE_RESEND_MS = 60 * 1000;
const MAX_EMAIL_LOGIN_ATTEMPTS = 5;
const EMAIL_LOGIN_RESPONSE = 'If an active student account exists for this email, a sign-in code will be sent. Wait 60 seconds before requesting another code.';
const INVALID_EMAIL_LOGIN_CODE = 'The email sign-in code is invalid or expired. Request a new code.';
const publicUser = (user) => ({
  _id: user._id,
  name: user.name,
  email: user.email,
  role: user.role,
  isActive: user.isActive,
  avatar: user.avatar,
  profilePhoto: user.avatar,
  profile: selectProfileForRole(user.profile, user.role),
  createdAt: user.createdAt,
  twoFactorMethods: user.twoFactorMethods || [],
  twoFactorRequired: isTwoFactorRequired(user.role),
});

const parseProfile = (input) => {
  if (typeof input !== 'string') return input || {};
  try {
    return JSON.parse(input);
  } catch {
    const error = new Error('Profile information must be valid JSON');
    error.statusCode = 400;
    throw error;
  }
};

const nameFromProfile = (profile) =>
  [profile.firstName, profile.middleName, profile.lastName].filter(Boolean).join(' ');

const getNameParts = (name) => {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || '',
    lastName: parts.length > 1 ? parts.slice(1).join(' ') : '',
  };
};

const createLoginChallenge = async (user, purpose, res) => {
  const challenge = createChallengeToken(user._id, purpose);
  user.twoFactorChallengeId = challenge.challengeId;
  user.twoFactorChallengeAttempts = 0;
  user.twoFactorChallengePurpose = purpose;
  user.twoFactorChallengeExpiresAt = challenge.expiresAt;
  await user.save();
  res.status(200).json({
    user: publicUser(user),
    challengeToken: challenge.token,
    requiresTwoFactor: purpose === 'login',
    requiresTwoFactorSetup: purpose === 'setup',
    methods: user.twoFactorMethods || [],
  });
};

const validateCredentials = (email, password) => {
  if (!email || typeof email !== 'string' || !password || typeof password !== 'string') {
    return 'Email and password are required';
  }
  return null;
};

const register = async (req, res, next) => {
  let storedPhoto = '';
  try {
    const { email, password, confirmPassword, role = 'student' } = req.body;
    const credentialsError = validateCredentials(email, password);
    if (credentialsError) {
      return res.status(400).json({ message: credentialsError });
    }
    if (typeof confirmPassword !== 'string' || password !== confirmPassword) {
      return res.status(400).json({ message: 'Password and confirmation must match' });
    }

    if (role !== 'student') {
      return res.status(403).json({
        message: 'Public registration is limited to student accounts. Contact an administrator for staff access.',
      });
    }

    const profile = normalizeProfile(parseProfile(req.body.profile), 'student');
    if (!profile.firstName || !profile.lastName) {
      return res.status(400).json({ message: 'First name and last name are required' });
    }
    if (!profile.phoneNumber) {
      return res.status(400).json({ message: 'Phone number is required' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });

    if (existingUser) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }

    if (req.file) storedPhoto = await storeProfilePhoto(req.file);
    const user = await User.create({
      name: nameFromProfile(profile),
      email: normalizedEmail,
      password,
      role,
      avatar: storedPhoto,
      profile,
    });

    return res.status(201).json({
      user: publicUser(user),
      token: generateToken(user._id),
    });
  } catch (error) {
    if (storedPhoto) {
      try {
        await removeProfilePhoto(storedPhoto);
      } catch (cleanupError) {
        console.error(`Profile photo cleanup failed: ${cleanupError.code || cleanupError.name}`);
      }
    }
    if (error.code === 11000) {
      return res.status(409).json({ message: 'An account with this email already exists' });
    }
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const updateProfile = async (req, res, next) => {
  let storedPhoto = '';
  try {
    const user = await User.findById(req.user._id);
    if (!user) return res.status(404).json({ message: 'User not found' });

    const updates = normalizeProfile(parseProfile(req.body.profile), user.role);
    const existingProfile = user.profile?.toObject?.() || {};
    const inferredName = getNameParts(user.name);
    const profile = {
      ...existingProfile,
      firstName: existingProfile.firstName || inferredName.firstName,
      lastName: existingProfile.lastName || inferredName.lastName,
      ...updates,
    };
    if (!profile.firstName || !profile.lastName) {
      return res.status(400).json({ message: 'First name and last name are required' });
    }

    const shouldRemovePhoto = req.body.removeProfilePhoto === true ||
      req.body.removeProfilePhoto === 'true';
    if (req.file && shouldRemovePhoto) {
      return res.status(400).json({ message: 'Upload a new photo or remove the current one, not both' });
    }
    if (req.file) storedPhoto = await storeProfilePhoto(req.file);
    const previousPhoto = user.avatar;
    user.profile = profile;
    user.name = nameFromProfile(profile);
    if (storedPhoto) user.avatar = storedPhoto;
    else if (shouldRemovePhoto) user.avatar = '';
    await user.save();

    let message = 'Profile updated successfully.';
    if ((storedPhoto || shouldRemovePhoto) && previousPhoto) {
      try {
        await removeProfilePhoto(previousPhoto);
      } catch (error) {
        message = 'Profile updated, but the previous photo could not be removed from storage.';
        console.error(`Previous profile photo cleanup failed: ${error.code || error.name}`);
      }
    }
    return res.status(200).json({ message, user: publicUser(user) });
  } catch (error) {
    if (storedPhoto) {
      try {
        await removeProfilePhoto(storedPhoto);
      } catch (cleanupError) {
        console.error(`Profile photo cleanup failed: ${cleanupError.code || cleanupError.name}`);
      }
    }
    if (error.name === 'ValidationError') {
      return res.status(400).json({ message: Object.values(error.errors)[0].message });
    }
    next(error);
  }
};

const changePassword = async (req, res, next) => {
  try {
    const { currentPassword, newPassword, confirmPassword } = req.body || {};
    if (
      typeof currentPassword !== 'string' ||
      typeof newPassword !== 'string' ||
      typeof confirmPassword !== 'string'
    ) {
      return res.status(400).json({ message: 'Current password, new password, and confirmation are required' });
    }
    if (newPassword.length < 8) {
      return res.status(400).json({ message: 'New password must contain at least 8 characters' });
    }
    if (newPassword !== confirmPassword) {
      return res.status(400).json({ message: 'New password and confirmation must match' });
    }
    if (newPassword === currentPassword) {
      return res.status(400).json({ message: 'Choose a new password different from your current password' });
    }

    const user = await User.findById(req.user._id).select('+password');
    if (!user) return res.status(404).json({ message: 'User not found' });
    if (!(await user.comparePassword(currentPassword))) {
      return res.status(401).json({ message: 'Current password is incorrect' });
    }
    user.password = newPassword;
    await user.save();
    return res.status(200).json({ message: 'Password changed successfully' });
  } catch (error) {
    next(error);
  }
};

const login = async (req, res, next) => {
  try {
    const { email, password, role } = req.body;
    const credentialsError = validateCredentials(email, password);

    if (credentialsError) {
      return res.status(400).json({ message: credentialsError });
    }
    if (role !== undefined && !['student', 'instructor', 'admin', 'superadmin'].includes(role)) {
      return res.status(400).json({ message: 'Select a valid account type' });
    }

    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ email: normalizedEmail }).select(
      '+password +twoFactorTotpSecret +twoFactorLastTotpStep +twoFactorChallengeId ' +
      '+twoFactorChallengePurpose +twoFactorChallengeExpiresAt'
    );

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password' });
    }
    if (!user.isActive) {
      return res.status(403).json({ message: 'This account has been suspended. Contact an administrator.' });
    }
    if (role && user.role !== role) {
      return res.status(403).json({
        message: 'This account does not have the selected access type. Choose the correct account type.',
      });
    }

    const methods = user.twoFactorMethods || [];
    if (methods.length) return await createLoginChallenge(user, 'login', res);
    if (isTwoFactorRequired(user.role) || (user.twoFactorSetupRequired && user.role !== 'student')) {
      return await createLoginChallenge(user, 'setup', res);
    }

    res.status(200).json({ user: publicUser(user), token: generateToken(user._id) });
  } catch (error) {
    next(error);
  }
};

const requestEmailLoginCode = async (req, res, next) => {
  try {
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ message: 'Enter a valid email address' });
    }

    const user = await User.findOne({ email }).select(
      '+twoFactorEmailLastSentAt +twoFactorEmailCodeHash +twoFactorEmailCodeExpiresAt ' +
      '+twoFactorEmailCodePurpose +twoFactorEmailCodeAttempts +twoFactorChallengeId ' +
      '+twoFactorChallengePurpose +twoFactorChallengeExpiresAt'
    );
    if (!user || user.role !== 'student' || !user.isActive) {
      const challenge = createEmailLoginChallengeToken();
      return res.status(200).json({ message: EMAIL_LOGIN_RESPONSE, challengeToken: challenge.token });
    }

    const now = new Date();
    const resendAfter = new Date(now.getTime() - EMAIL_CODE_RESEND_MS);
    if (user.twoFactorEmailLastSentAt &&
        user.twoFactorEmailLastSentAt > resendAfter &&
        user.twoFactorChallengePurpose === 'email_login' &&
        user.twoFactorChallengeExpiresAt > now) {
      const challenge = createEmailLoginChallengeToken(user.twoFactorChallengeId);
      return res.status(200).json({ message: EMAIL_LOGIN_RESPONSE, challengeToken: challenge.token });
    }

    const challenge = createEmailLoginChallengeToken();
    const code = createEmailCode();
    const updated = await User.updateOne(
      {
        _id: user._id,
        role: 'student',
        isActive: true,
        $or: [
          { twoFactorEmailLastSentAt: null },
          { twoFactorEmailLastSentAt: { $lte: resendAfter } },
        ],
      },
      {
        $set: {
          twoFactorChallengeId: challenge.challengeId,
          twoFactorChallengePurpose: 'email_login',
          twoFactorChallengeAttempts: 0,
          twoFactorChallengeExpiresAt: challenge.expiresAt,
          twoFactorEmailCodeHash: hashEmailCode(code),
          twoFactorEmailCodeExpiresAt: new Date(now.getTime() + EMAIL_CODE_TTL_MS),
          twoFactorEmailCodePurpose: 'passwordless_login',
          twoFactorEmailCodeAttempts: 0,
          twoFactorEmailLastSentAt: now,
        },
      }
    );
    if (!updated.matchedCount) {
      const latestUser = await User.findById(user._id).select(
        '+twoFactorChallengeId +twoFactorChallengePurpose +twoFactorChallengeExpiresAt'
      );
      if (latestUser?.twoFactorChallengePurpose === 'email_login' &&
          latestUser.twoFactorChallengeExpiresAt > now) {
        const latestChallenge = createEmailLoginChallengeToken(latestUser.twoFactorChallengeId);
        return res.status(200).json({
          message: EMAIL_LOGIN_RESPONSE,
          challengeToken: latestChallenge.token,
        });
      }
      const fallbackChallenge = createEmailLoginChallengeToken();
      return res.status(200).json({ message: EMAIL_LOGIN_RESPONSE, challengeToken: fallbackChallenge.token });
    }

    try {
      await emailService.sendTwoFactorCode({
        email: user.email,
        code,
        purpose: 'passwordless sign-in',
      });
    } catch (error) {
      await User.updateOne(
        { _id: user._id, twoFactorChallengeId: challenge.challengeId },
        {
          $set: {
            twoFactorChallengeId: '',
            twoFactorChallengePurpose: null,
            twoFactorChallengeExpiresAt: null,
            twoFactorChallengeAttempts: 0,
            twoFactorEmailCodeHash: '',
            twoFactorEmailCodeExpiresAt: null,
            twoFactorEmailCodePurpose: null,
            twoFactorEmailCodeAttempts: 0,
          },
        }
      );
      return res.status(503).json({
        message: error.message.includes('not configured')
          ? error.message
          : 'Unable to send the sign-in email. Check the Brevo API configuration.',
      });
    }

    return res.status(200).json({ message: EMAIL_LOGIN_RESPONSE, challengeToken: challenge.token });
  } catch (error) {
    return next(error);
  }
};

const recordEmailLoginFailure = async (user) => {
  const identity = {
    _id: user._id,
    twoFactorChallengeId: user.twoFactorChallengeId,
    twoFactorChallengePurpose: 'email_login',
    twoFactorChallengeExpiresAt: { $gt: new Date() },
  };
  const increment = await User.updateOne(
    { ...identity, twoFactorChallengeAttempts: { $lt: MAX_EMAIL_LOGIN_ATTEMPTS - 1 } },
    { $inc: { twoFactorChallengeAttempts: 1 } }
  );
  if (increment.matchedCount) return;

  await User.updateOne(
    { ...identity, twoFactorChallengeAttempts: { $gte: MAX_EMAIL_LOGIN_ATTEMPTS - 1 } },
    {
      $set: {
        twoFactorChallengeId: '',
        twoFactorChallengePurpose: null,
        twoFactorChallengeExpiresAt: null,
        twoFactorChallengeAttempts: MAX_EMAIL_LOGIN_ATTEMPTS,
        twoFactorEmailCodeHash: '',
        twoFactorEmailCodeExpiresAt: null,
        twoFactorEmailCodePurpose: null,
        twoFactorEmailCodeAttempts: 0,
      },
    }
  );
};

const verifyEmailLoginCode = async (req, res, next) => {
  try {
    const { challengeToken, code } = req.body || {};
    if (!process.env.JWT_SECRET) {
      return next(new Error('JWT_SECRET is not configured'));
    }
    let decoded;
    try {
      decoded = jwt.verify(challengeToken || '', process.env.JWT_SECRET);
    } catch (error) {
      if (error.name === 'JsonWebTokenError' || error.name === 'TokenExpiredError') {
        return res.status(401).json({ message: INVALID_EMAIL_LOGIN_CODE });
      }
      return next(error);
    }
    if (decoded.purpose !== 'passwordless_email_login' || typeof decoded.jti !== 'string') {
      return res.status(401).json({ message: INVALID_EMAIL_LOGIN_CODE });
    }

    const user = await User.findOne({
      twoFactorChallengeId: decoded.jti,
      twoFactorChallengePurpose: 'email_login',
      twoFactorChallengeExpiresAt: { $gt: new Date() },
      twoFactorChallengeAttempts: { $lt: MAX_EMAIL_LOGIN_ATTEMPTS },
      role: 'student',
      isActive: true,
    }).select(
      '+twoFactorEmailCodeHash +twoFactorEmailCodeExpiresAt +twoFactorEmailCodePurpose ' +
      '+twoFactorEmailCodeAttempts +twoFactorChallengeId +twoFactorChallengeAttempts ' +
      '+twoFactorChallengeExpiresAt'
    );
    const now = new Date();
    const codeIsCurrent = user &&
      user.twoFactorEmailCodePurpose === 'passwordless_login' &&
      user.twoFactorEmailCodeExpiresAt > now &&
      user.twoFactorEmailCodeAttempts < MAX_EMAIL_LOGIN_ATTEMPTS;
    if (!codeIsCurrent || !verifyEmailCode(user.twoFactorEmailCodeHash, code)) {
      if (user) await recordEmailLoginFailure(user);
      return res.status(401).json({ message: INVALID_EMAIL_LOGIN_CODE });
    }

    const consumed = await User.updateOne(
      {
        _id: user._id,
        role: 'student',
        isActive: true,
        twoFactorChallengeId: decoded.jti,
        twoFactorChallengePurpose: 'email_login',
        twoFactorChallengeExpiresAt: { $gt: now },
        twoFactorChallengeAttempts: { $lt: MAX_EMAIL_LOGIN_ATTEMPTS },
        twoFactorEmailCodeHash: user.twoFactorEmailCodeHash,
        twoFactorEmailCodeExpiresAt: { $gt: now },
        twoFactorEmailCodePurpose: 'passwordless_login',
        twoFactorEmailCodeAttempts: { $lt: MAX_EMAIL_LOGIN_ATTEMPTS },
      },
      {
        $set: {
          twoFactorChallengeId: '',
          twoFactorChallengePurpose: null,
          twoFactorChallengeExpiresAt: null,
          twoFactorChallengeAttempts: 0,
          twoFactorEmailCodeHash: '',
          twoFactorEmailCodeExpiresAt: null,
          twoFactorEmailCodePurpose: null,
          twoFactorEmailCodeAttempts: 0,
        },
      }
    );
    if (!consumed.matchedCount) {
      return res.status(401).json({ message: INVALID_EMAIL_LOGIN_CODE });
    }

    if (user.twoFactorMethods?.length && !user.twoFactorMethods.includes('email')) {
      return await createLoginChallenge(user, 'login', res);
    }
    return res.status(200).json({ user: publicUser(user), token: generateToken(user._id) });
  } catch (error) {
    return next(error);
  }
};

const googleLogin = async (req, res, next) => {
  try {
    const { credential, role } = req.body || {};
    if (typeof credential !== 'string' || !credential) {
      return res.status(400).json({ message: 'A Google credential is required' });
    }
    if (role !== undefined && !['student', 'instructor', 'admin', 'superadmin'].includes(role)) {
      return res.status(400).json({ message: 'Select a valid account type' });
    }
    if (!process.env.GOOGLE_CLIENT_ID) {
      return res.status(503).json({ message: 'Google sign-in is not configured' });
    }

    const googleClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    let ticket;
    try {
      ticket = await googleClient.verifyIdToken({
        idToken: credential,
        audience: process.env.GOOGLE_CLIENT_ID,
      });
    } catch (error) {
      if (error.name === 'GaxiosError') return next(error);
      return res.status(401).json({ message: 'Google sign-in could not be verified' });
    }
    const googleUser = ticket.getPayload();
    if (
      !googleUser ||
      googleUser.email_verified !== true ||
      typeof googleUser.email !== 'string' ||
      typeof googleUser.name !== 'string' ||
      !googleUser.name.trim()
    ) {
      return res.status(401).json({ message: 'Google account could not be verified' });
    }

    const email = googleUser.email.trim().toLowerCase();
    const user = await User.findOne({ email }).select(
      '+twoFactorTotpSecret +twoFactorLastTotpStep +twoFactorChallengeId ' +
      '+twoFactorChallengePurpose +twoFactorChallengeExpiresAt'
    );
    let authenticatedUser = user;
    if (!authenticatedUser) {
      if (role && role !== 'student') {
        return res.status(403).json({
          message: 'Public registration is limited to student accounts. Contact an administrator for staff access.',
        });
      }
      const name = googleUser.name.trim();
      const [firstName, ...lastName] = name.split(/\s+/);
      authenticatedUser = await User.create({
        name,
        email,
        password: randomBytes(32).toString('hex'),
        role: 'student',
        profile: { firstName, lastName: lastName.join(' ') },
      });
    }

    if (!authenticatedUser.isActive) {
      return res.status(403).json({ message: 'This account has been suspended. Contact an administrator.' });
    }
    if (role && authenticatedUser.role !== role) {
      return res.status(403).json({
        message: 'This account does not have the selected access type. Choose the correct account type.',
      });
    }

    const methods = authenticatedUser.twoFactorMethods || [];
    if (methods.length) return await createLoginChallenge(authenticatedUser, 'login', res);
    if (isTwoFactorRequired(authenticatedUser.role) ||
        (authenticatedUser.twoFactorSetupRequired && authenticatedUser.role !== 'student')) {
      return await createLoginChallenge(authenticatedUser, 'setup', res);
    }

    return res.status(200).json({
      user: publicUser(authenticatedUser),
      token: generateToken(authenticatedUser._id),
    });
  } catch (error) {
    return next(error);
  }
};

const getCurrentUser = async (req, res, next) => {
  try {
    res.status(200).json({
      user: {
        ...publicUser(req.user),
        permissions: await getEffectivePermissions(req.user),
      },
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  changePassword,
  getCurrentUser,
  googleLogin,
  login,
  register,
  requestEmailLoginCode,
  updateProfile,
  verifyEmailLoginCode,
};
