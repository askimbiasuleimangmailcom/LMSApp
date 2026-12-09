const { randomBytes } = require('node:crypto');
const User = require('../models/User');
const { OAuth2Client } = require('google-auth-library');
const generateToken = require('../utils/generateToken');
const { createChallengeToken } = require('../services/twoFactorService');
const { removeProfilePhoto, storeProfilePhoto } = require('../services/profilePhotoService');
const { normalizeProfile, selectProfileForRole } = require('../utils/userProfile');

const isTwoFactorRequired = (role) => ['admin', 'superadmin'].includes(role);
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
    if (user.twoFactorSetupRequired || (isTwoFactorRequired(user.role) && !methods.length)) {
      return await createLoginChallenge(user, 'setup', res);
    }
    if (methods.length) return await createLoginChallenge(user, 'login', res);

    res.status(200).json({ user: publicUser(user), token: generateToken(user._id) });
  } catch (error) {
    next(error);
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
    if (authenticatedUser.twoFactorSetupRequired ||
      (isTwoFactorRequired(authenticatedUser.role) && !methods.length)) {
      return await createLoginChallenge(authenticatedUser, 'setup', res);
    }
    if (methods.length) return await createLoginChallenge(authenticatedUser, 'login', res);

    return res.status(200).json({
      user: publicUser(authenticatedUser),
      token: generateToken(authenticatedUser._id),
    });
  } catch (error) {
    return next(error);
  }
};

const getCurrentUser = async (req, res) => {
  res.status(200).json({
    user: {
      ...publicUser(req.user),
    },
  });
};

module.exports = { changePassword, getCurrentUser, googleLogin, login, register, updateProfile };
