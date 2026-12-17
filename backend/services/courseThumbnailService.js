const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const thumbnailDirectory = path.resolve(__dirname, '..', 'uploads', 'course-thumbnails');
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

const storeCourseThumbnail = async (file) => {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length > 5 * 1024 * 1024) {
    throw createValidationError('Course thumbnail must be 5 MB or smaller');
  }

  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(file.buffer);
  const extension = detected && extensionByMime.get(detected.mime);
  if (!extension) {
    throw createValidationError('Course thumbnail content must be JPG, PNG, or WEBP');
  }

  await fs.mkdir(thumbnailDirectory, { recursive: true });
  const filename = `${crypto.randomUUID()}.${extension}`;
  await fs.writeFile(path.join(thumbnailDirectory, filename), file.buffer, { flag: 'wx' });
  return `/uploads/course-thumbnails/${filename}`;
};

module.exports = { storeCourseThumbnail };
