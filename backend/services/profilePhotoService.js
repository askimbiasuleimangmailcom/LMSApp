const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const photoDirectory = path.resolve(__dirname, '..', 'uploads', 'profile');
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

const storeProfilePhoto = async (file) => {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length > 5 * 1024 * 1024) {
    throw createValidationError('Profile photo must be 5 MB or smaller');
  }
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(file.buffer);
  const extension = detected && extensionByMime.get(detected.mime);
  if (!extension) {
    throw createValidationError('Profile photo content must be JPG, PNG, or WEBP');
  }

  await fs.mkdir(photoDirectory, { recursive: true });
  const filename = `${crypto.randomUUID()}.${extension}`;
  await fs.writeFile(path.join(photoDirectory, filename), file.buffer, { flag: 'wx' });
  return `/uploads/profile/${filename}`;
};

const removeProfilePhoto = async (photoUrl) => {
  if (typeof photoUrl !== 'string' || !/^\/uploads\/profile\/[a-f0-9-]+\.(jpg|png|webp)$/i.test(photoUrl)) {
    return;
  }
  try {
    await fs.unlink(path.join(photoDirectory, path.basename(photoUrl)));
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
};

module.exports = { removeProfilePhoto, storeProfilePhoto };
