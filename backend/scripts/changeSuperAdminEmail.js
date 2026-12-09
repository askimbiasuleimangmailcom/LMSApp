require('dotenv').config({ path: require('node:path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const User = require('../models/User');

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

async function changeSuperAdminEmail() {
  const { MONGO_URI, SUPER_ADMIN_CURRENT_EMAIL, SUPER_ADMIN_NEW_EMAIL } = process.env;
  if (!MONGO_URI || !SUPER_ADMIN_CURRENT_EMAIL || !SUPER_ADMIN_NEW_EMAIL) {
    throw new Error('Set MONGO_URI, SUPER_ADMIN_CURRENT_EMAIL, and SUPER_ADMIN_NEW_EMAIL');
  }

  const currentEmail = SUPER_ADMIN_CURRENT_EMAIL.trim().toLowerCase();
  const newEmail = SUPER_ADMIN_NEW_EMAIL.trim().toLowerCase();
  if (!emailPattern.test(currentEmail) || !emailPattern.test(newEmail)) {
    throw new Error('Both Super Admin email values must be valid email addresses');
  }
  if (currentEmail === newEmail) {
    throw new Error('The new Super Admin email must be different from the current email');
  }

  await mongoose.connect(MONGO_URI);
  const user = await User.findOne({ role: 'superadmin', email: currentEmail });
  if (!user) {
    throw new Error('No Super Admin account was found with SUPER_ADMIN_CURRENT_EMAIL');
  }

  const existingUser = await User.findOne({ email: newEmail });
  if (existingUser) {
    throw new Error('SUPER_ADMIN_NEW_EMAIL is already used by another account');
  }

  user.email = newEmail;
  await user.save();
  console.log('Super Admin email updated. Password and two-factor settings were unchanged.');
}

changeSuperAdminEmail()
  .catch((error) => {
    console.error(`Super Admin email update failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
