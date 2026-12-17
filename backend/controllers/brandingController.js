const User = require('../models/User');
const BrandingSettings = require('../models/BrandingSettings');
const { removeBrandLogo, storeBrandLogo } = require('../services/brandingAssetService');

const DEFAULT_BRANDING = {
  primaryColor: '#3558c9',
  backgroundColor: '',
  textColor: '',
  logoUrl: '',
};
const isValidId = (id) => /^[0-9a-fA-F]{24}$/.test(id);
const normalizeColor = (value) => (
  typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value)
    ? value.toLowerCase()
    : null
);
const normalizeOptionalColor = (value) => (
  value === null || value === '' ? '' : normalizeColor(value)
);

const getSettings = async () => {
  const settings = await BrandingSettings.findOne({ key: 'global' }).lean();
  return {
    primaryColor: settings?.primaryColor || DEFAULT_BRANDING.primaryColor,
    backgroundColor: settings?.backgroundColor || '',
    textColor: settings?.textColor || '',
    logoUrl: settings?.logoUrl || '',
  };
};

const getPublicBranding = async (req, res, next) => {
  try {
    res.status(200).json(await getSettings());
  } catch (error) {
    next(error);
  }
};

const getCurrentBranding = async (req, res, next) => {
  try {
    const global = await getSettings();
    res.status(200).json({
      ...global,
      accountColor: req.user.brandColor || '',
      primaryColor: req.user.brandColor || global.primaryColor,
      accountBackgroundColor: req.user.brandBackgroundColor || '',
      accountTextColor: req.user.brandTextColor || '',
      backgroundColor: req.user.brandBackgroundColor || global.backgroundColor,
      textColor: req.user.brandTextColor || global.textColor,
    });
  } catch (error) {
    next(error);
  }
};

const updateGlobalColor = async (req, res, next) => {
  try {
    const body = req.body || {};
    const updates = {};
    if (Object.hasOwn(body, 'primaryColor')) {
      updates.primaryColor = normalizeColor(body.primaryColor);
      if (!updates.primaryColor) {
        return res.status(400).json({ message: 'Primary color must be a six-digit hex color' });
      }
    }
    for (const [field, label] of [['backgroundColor', 'Background'], ['textColor', 'Text']]) {
      if (!Object.hasOwn(body, field)) continue;
      updates[field] = normalizeOptionalColor(body[field]);
      if (updates[field] === null) {
        return res.status(400).json({ message: `${label} color must be a six-digit hex color or empty` });
      }
    }
    if (!Object.keys(updates).length) {
      return res.status(400).json({ message: 'At least one application color must be provided' });
    }

    const settings = await BrandingSettings.findOneAndUpdate(
      { key: 'global' },
      { $set: updates },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    res.status(200).json({
      primaryColor: settings.primaryColor,
      backgroundColor: settings.backgroundColor || '',
      textColor: settings.textColor || '',
      logoUrl: settings.logoUrl || '',
    });
  } catch (error) {
    next(error);
  }
};

const getAccountBranding = async (req, res, next) => {
  try {
    if (!isValidId(req.params.userId)) {
      return res.status(400).json({ message: 'Invalid account ID' });
    }
    const user = await User.findById(req.params.userId)
      .select('name email role brandColor brandBackgroundColor brandTextColor');
    if (!user) return res.status(404).json({ message: 'Account not found' });
    res.status(200).json({
      user: { _id: user._id, name: user.name, email: user.email, role: user.role },
      brandColor: user.brandColor || '',
      backgroundColor: user.brandBackgroundColor || '',
      textColor: user.brandTextColor || '',
    });
  } catch (error) {
    next(error);
  }
};

const updateAccountBranding = async (req, res, next) => {
  try {
    if (!isValidId(req.params.userId)) {
      return res.status(400).json({ message: 'Invalid account ID' });
    }
    const body = req.body || {};
    const fields = [
      ['brandColor', 'brandColor', 'Account primary color'],
      ['backgroundColor', 'brandBackgroundColor', 'Account background color'],
      ['textColor', 'brandTextColor', 'Account text color'],
    ];
    const updates = {};
    for (const [inputField, modelField, label] of fields) {
      if (!Object.hasOwn(body, inputField)) continue;
      updates[modelField] = normalizeOptionalColor(body[inputField]);
      if (updates[modelField] === null) {
        return res.status(400).json({ message: `${label} must be a six-digit hex color or empty` });
      }
    }
    if (!Object.keys(updates).length) {
      return res.status(400).json({ message: 'At least one account color must be provided' });
    }

    const user = await User.findById(req.params.userId);
    if (!user) return res.status(404).json({ message: 'Account not found' });
    Object.assign(user, updates);
    await user.save();
    res.status(200).json({
      user: { _id: user._id, name: user.name, email: user.email, role: user.role },
      brandColor: user.brandColor,
      backgroundColor: user.brandBackgroundColor,
      textColor: user.brandTextColor,
    });
  } catch (error) {
    next(error);
  }
};

const uploadLogo = async (req, res, next) => {
  let newLogoUrl = '';
  try {
    if (!req.file) return res.status(400).json({ message: 'Choose a logo image to upload' });

    newLogoUrl = await storeBrandLogo(req.file);
    const previousSettings = await BrandingSettings.findOne({ key: 'global' }).lean();
    const settings = await BrandingSettings.findOneAndUpdate(
      { key: 'global' },
      { $set: { logoUrl: newLogoUrl } },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );
    let warning = '';
    try {
      await removeBrandLogo(previousSettings?.logoUrl);
    } catch (cleanupError) {
      warning = 'The new logo is active, but the previous logo could not be removed.';
      console.error(`Branding logo cleanup failed: ${cleanupError.message}`);
    }
    res.status(200).json({ logoUrl: settings.logoUrl, warning });
  } catch (error) {
    if (newLogoUrl) {
      try {
        await removeBrandLogo(newLogoUrl);
      } catch (cleanupError) {
        console.error(`Uncommitted branding logo cleanup failed: ${cleanupError.message}`);
      }
    }
    next(error);
  }
};

const removeLogo = async (req, res, next) => {
  try {
    const previousSettings = await BrandingSettings.findOne({ key: 'global' }).lean();
    if (!previousSettings?.logoUrl) {
      return res.status(200).json({ ...DEFAULT_BRANDING, warning: '' });
    }
    const settings = await BrandingSettings.findOneAndUpdate(
      { key: 'global' },
      { $set: { logoUrl: '' } },
      { new: true, runValidators: true }
    );
    let warning = '';
    try {
      await removeBrandLogo(previousSettings.logoUrl);
    } catch (cleanupError) {
      warning = 'The default logo is active, but the previous logo could not be removed.';
      console.error(`Branding logo cleanup failed: ${cleanupError.message}`);
    }
    res.status(200).json({
      primaryColor: settings?.primaryColor || DEFAULT_BRANDING.primaryColor,
      logoUrl: '',
      warning,
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  getAccountBranding,
  getCurrentBranding,
  getPublicBranding,
  normalizeColor,
  removeLogo,
  updateAccountBranding,
  updateGlobalColor,
  uploadLogo,
};
