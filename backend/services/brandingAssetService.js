const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const logoDirectory = path.resolve(__dirname, '..', 'uploads', 'branding');
const extensionByMime = new Map([
  ['image/jpeg', 'jpg'],
  ['image/png', 'png'],
  ['image/webp', 'webp'],
]);

const createValidationError = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

const storeBrandLogo = async (file) => {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length > 5 * 1024 * 1024) {
    throw createValidationError('Logo image must be 5 MB or smaller');
  }
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(file.buffer);
  const extension = detected && extensionByMime.get(detected.mime);
  if (!extension) {
    throw createValidationError('Logo content must be JPG, PNG, or WEBP');
  }

  await fs.mkdir(logoDirectory, { recursive: true });
  const filename = `${crypto.randomUUID()}.${extension}`;
  await fs.writeFile(path.join(logoDirectory, filename), file.buffer, { flag: 'wx' });
  return `/uploads/branding/${filename}`;
};

const removeBrandLogo = async (logoUrl) => {
  if (typeof logoUrl !== 'string' || !/^\/uploads\/branding\/[a-f0-9-]+\.(jpg|png|webp)$/i.test(logoUrl)) {
    return;
  }
  try {
    await fs.unlink(path.join(logoDirectory, path.basename(logoUrl)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
};

module.exports = { removeBrandLogo, storeBrandLogo };
