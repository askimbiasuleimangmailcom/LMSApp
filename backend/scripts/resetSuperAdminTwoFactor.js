const mongoose = require('mongoose');
const User = require('../models/User');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function resetSuperAdminTwoFactor() {
  const {
    MONGO_URI,
    SUPER_ADMIN_CURRENT_EMAIL,
    RESET_SUPER_ADMIN_2FA,
  } = process.env;
  if (!MONGO_URI || !SUPER_ADMIN_CURRENT_EMAIL || RESET_SUPER_ADMIN_2FA !== 'YES') {
    throw new Error(
      'Set MONGO_URI, SUPER_ADMIN_CURRENT_EMAIL, and RESET_SUPER_ADMIN_2FA=YES before continuing'
    );
  }
  if (!/^mongodb(?:\+srv)?:\/\//.test(MONGO_URI)) {
    throw new Error('MONGO_URI must use the mongodb or mongodb+srv protocol');
  }
  const connectionUrl = new URL(MONGO_URI);
  if (['localhost', '127.0.0.1', '::1'].includes(connectionUrl.hostname.toLowerCase())) {
    throw new Error('Refusing to reset a local MongoDB instance; provide the production database URI');
  }

  const email = SUPER_ADMIN_CURRENT_EMAIL.trim().toLowerCase();
  if (!emailPattern.test(email)) {
    throw new Error('SUPER_ADMIN_CURRENT_EMAIL must be a valid email address');
  }

  await mongoose.connect(MONGO_URI);
  const user = await User.findOne({ role: 'superadmin', email }).select(
    '+twoFactorTotpSecret +twoFactorPendingTotpSecret +twoFactorLastTotpStep ' +
    '+twoFactorEmailCodeHash +twoFactorEmailCodeExpiresAt +twoFactorEmailCodePurpose ' +
    '+twoFactorEmailCodeAttempts +twoFactorEmailLastSentAt +twoFactorChallengeId ' +
    '+twoFactorChallengeAttempts +twoFactorChallengePurpose +twoFactorChallengeExpiresAt'
  );
  if (!user) {
    throw new Error('No Super Admin account was found with SUPER_ADMIN_CURRENT_EMAIL');
  }
  if (!user.isActive) {
    throw new Error('The Super Admin account is inactive; no two-factor settings were changed');
  }

  user.twoFactorMethods = [];
  user.twoFactorSetupRequired = true;
  user.twoFactorTotpSecret = '';
  user.twoFactorPendingTotpSecret = '';
  user.twoFactorLastTotpStep = 0;
  user.twoFactorEmailCodeHash = '';
  user.twoFactorEmailCodeExpiresAt = null;
  user.twoFactorEmailCodePurpose = null;
  user.twoFactorEmailCodeAttempts = 0;
  user.twoFactorEmailLastSentAt = null;
  user.twoFactorChallengeId = '';
  user.twoFactorChallengeAttempts = 0;
  user.twoFactorChallengePurpose = null;
  user.twoFactorChallengeExpiresAt = null;
  await user.save();

  console.log(
    `${new Date().toISOString()} Two-factor methods reset for ${user.email}. ` +
    'Password and email were unchanged; enrollment is required at next sign-in.'
  );
}

if (require.main === module) {
  resetSuperAdminTwoFactor()
    .catch((error) => {
      console.error(`Super Admin 2FA recovery failed: ${error.message}`);
      process.exitCode = 1;
    })
    .finally(async () => {
      if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
    });
}

module.exports = { resetSuperAdminTwoFactor };
