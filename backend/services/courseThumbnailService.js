const CourseAsset = require('../models/CourseAsset');
const supportedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);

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
  if (!detected || !supportedMimeTypes.has(detected.mime)) {
    throw createValidationError('Course thumbnail content must be JPG, PNG, or WEBP');
  }

  const asset = await CourseAsset.create({
    contentType: detected.mime,
    data: file.buffer,
  });
  return `/api/courses/media/${asset._id}`;
};

module.exports = { storeCourseThumbnail };
