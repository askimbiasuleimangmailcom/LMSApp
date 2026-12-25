const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const logoDirectory = path.resolve(__dirname, '..', 'uploads', 'branding');
const landingImageDirectory = path.resolve(__dirname, '..', 'uploads', 'branding-landing');
const schoolLogoDirectory = path.resolve(__dirname, '..', 'uploads', 'school-branding');
const extensionByMime = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
  ['image/gif', 'gif'],
  ['image/avif', 'avif'],
]);

const createValidationError = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

const storeLogo = async (file, directory, urlPrefix) => {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length > 5 * 1024 * 1024) {
    throw createValidationError('Logo image must be 5 MB or smaller');
  }
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(file.buffer);
  const extension = detected && extensionByMime.get(detected.mime);
  if (!extension) {
    throw createValidationError('Logo content must be JPG, PNG, WEBP, GIF, or AVIF');
  }

  await fs.mkdir(directory, { recursive: true });
  const filename = `${crypto.randomUUID()}.${extension}`;
  await fs.writeFile(path.join(directory, filename), file.buffer, { flag: 'wx' });
  return `${urlPrefix}/${filename}`;
};

const removeLogo = async (logoUrl, directory, urlPrefix) => {
  const escapedPrefix = urlPrefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (typeof logoUrl !== 'string' || !new RegExp(`^${escapedPrefix}/[a-f0-9-]+\\.(jpg|png|webp|gif|avif)$`, 'i').test(logoUrl)) {
    return;
  }
  try {
    await fs.unlink(path.join(directory, path.basename(logoUrl)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
};

const storeBrandLogo = (file) => storeLogo(file, logoDirectory, '/uploads/branding');
const removeBrandLogo = (logoUrl) => removeLogo(logoUrl, logoDirectory, '/uploads/branding');
const storeBrandLandingImage = (file) => storeLogo(file, landingImageDirectory, '/uploads/branding-landing');
const removeBrandLandingImage = (logoUrl) => removeLogo(logoUrl, landingImageDirectory, '/uploads/branding-landing');
const storeSchoolBrandLogo = (file) => storeLogo(file, schoolLogoDirectory, '/uploads/school-branding');
const removeSchoolBrandLogo = (logoUrl) => removeLogo(logoUrl, schoolLogoDirectory, '/uploads/school-branding');

module.exports = { removeBrandLandingImage, removeBrandLogo, removeSchoolBrandLogo, storeBrandLandingImage, storeBrandLogo, storeSchoolBrandLogo };
