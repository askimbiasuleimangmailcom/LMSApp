require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const User = require('../models/User');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function recoverSuperAdminCredentials() {
  const {
    MONGO_URI,
    SUPER_ADMIN_CURRENT_EMAIL,
    SUPER_ADMIN_NEW_EMAIL,
    SUPER_ADMIN_NEW_PASSWORD,
  } = process.env;
  if (!MONGO_URI || !SUPER_ADMIN_CURRENT_EMAIL || !SUPER_ADMIN_NEW_EMAIL || !SUPER_ADMIN_NEW_PASSWORD) {
    throw new Error(
      'Set MONGO_URI, SUPER_ADMIN_CURRENT_EMAIL, SUPER_ADMIN_NEW_EMAIL, and SUPER_ADMIN_NEW_PASSWORD'
    );
  }

  const currentEmail = SUPER_ADMIN_CURRENT_EMAIL.trim().toLowerCase();
  const newEmail = SUPER_ADMIN_NEW_EMAIL.trim().toLowerCase();
  if (!emailPattern.test(currentEmail) || !emailPattern.test(newEmail)) {
    throw new Error('Both Super Admin email values must be valid email addresses');
  }
  if (
    SUPER_ADMIN_NEW_PASSWORD.length < 12 ||
    Buffer.byteLength(SUPER_ADMIN_NEW_PASSWORD, 'utf8') > 72
  ) {
    throw new Error('SUPER_ADMIN_NEW_PASSWORD must be at least 12 characters and no more than 72 UTF-8 bytes');
  }

  await mongoose.connect(MONGO_URI);
  const user = await User.findOne({ role: 'superadmin', email: currentEmail });
  if (!user) {
    throw new Error('No Super Admin account was found with SUPER_ADMIN_CURRENT_EMAIL');
  }

  const existingUser = currentEmail === newEmail
    ? null
    : await User.findOne({ email: newEmail });
  if (existingUser) {
    throw new Error('SUPER_ADMIN_NEW_EMAIL is already used by another account');
  }

  user.email = newEmail;
  user.password = SUPER_ADMIN_NEW_PASSWORD;
  await user.save();
  console.log('Super Admin credentials updated. Existing two-factor settings were unchanged.');
}

recoverSuperAdminCredentials()
  .catch((error) => {
    console.error(`Super Admin credential recovery failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
