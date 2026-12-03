require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const mongoose = require('mongoose');
const User = require('../models/User');
const { normalizeProfile } = require('../utils/userProfile');

async function bootstrapSuperAdmin() {
  const {
    MONGO_URI,
    SUPER_ADMIN_NAME,
    SUPER_ADMIN_EMAIL,
    SUPER_ADMIN_PASSWORD,
    SUPER_ADMIN_PHONE,
  } = process.env;
  if (!MONGO_URI || !SUPER_ADMIN_NAME || !SUPER_ADMIN_EMAIL || !SUPER_ADMIN_PASSWORD || !SUPER_ADMIN_PHONE) {
    throw new Error('Set MONGO_URI, SUPER_ADMIN_NAME, SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD, and SUPER_ADMIN_PHONE in backend/.env');
  }
  if (SUPER_ADMIN_PASSWORD.length < 12) {
    throw new Error('SUPER_ADMIN_PASSWORD must be at least 12 characters');
  }
  const nameParts = SUPER_ADMIN_NAME.trim().split(/\s+/).filter(Boolean);
  if (nameParts.length < 2) {
    throw new Error('SUPER_ADMIN_NAME must include first and last names');
  }
  const profile = normalizeProfile({
    firstName: nameParts[0],
    lastName: nameParts.slice(1).join(' '),
    phoneNumber: SUPER_ADMIN_PHONE.trim(),
    designation: 'Super Administrator',
  }, 'superadmin');

  await mongoose.connect(MONGO_URI);
  const existingSuperAdmin = await User.findOne({ role: 'superadmin' });
  if (existingSuperAdmin) {
    console.log(`A Super Admin account already exists (${existingSuperAdmin.email}); no account was changed.`);
    return;
  }

  const email = SUPER_ADMIN_EMAIL.trim().toLowerCase();
  const existingUser = await User.findOne({ email });
  if (existingUser) {
    throw new Error('SUPER_ADMIN_EMAIL already belongs to an account; no role was changed');
  }

  const user = await User.create({
    name: SUPER_ADMIN_NAME.trim(),
    email,
    password: SUPER_ADMIN_PASSWORD,
    role: 'superadmin',
    profile,
  });
  console.log(`Super Admin created for ${user.email}. The password was not displayed.`);
}

bootstrapSuperAdmin()
  .catch((error) => {
    console.error(`Super Admin setup failed: ${error.message}`);
    process.exitCode = 1;
  })
  .finally(async () => {
    if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
  });
