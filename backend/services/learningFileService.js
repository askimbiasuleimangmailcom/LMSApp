const fs = require('node:fs/promises');
const path = require('node:path');
const CourseAsset = require('../models/CourseAsset');
const { getLearningFileContentType } = require('../utils/learningFileTypes');

const fileDirectory = path.resolve(__dirname, '..', 'private-learning-files');
const fileKeyPattern = /^[a-f0-9-]{36}\.pdf$/i;
const assetKeyPattern = /^asset:([a-f0-9]{24})$/i;

const validationError = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

const storeLearningFile = async (file) => {
  if (!file || file.size > 10 * 1024 * 1024) {
    throw validationError('Files must be 10 MB or smaller');
  }
  const data = Buffer.isBuffer(file.buffer)
    ? file.buffer
    : file.path ? await fs.readFile(file.path) : null;
  if (!Buffer.isBuffer(data) || data.length > 10 * 1024 * 1024) {
    throw validationError('Files must be 10 MB or smaller');
  }
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(data);
  const contentType = getLearningFileContentType(file, detected);
  if (!contentType) {
    throw validationError('The uploaded file must be a supported document, image, or video');
  }

  const asset = await CourseAsset.create({
    contentType,
    data,
  });
  return `asset:${asset._id}`;
};

const getLearningFilePath = (storageKey) => {
  if (typeof storageKey !== 'string' || !fileKeyPattern.test(storageKey)) {
    throw validationError('Invalid file reference');
  }
  return path.join(fileDirectory, storageKey);
};

const getLearningFile = async (storageKey) => {
  const assetMatch = typeof storageKey === 'string' && storageKey.match(assetKeyPattern);
  if (assetMatch) {
    const asset = await CourseAsset.findById(assetMatch[1]).select('contentType data');
    if (!asset || !asset.contentType) {
      const error = new Error('Learning file is no longer available');
      error.statusCode = 404;
      throw error;
    }
    return { contentType: asset.contentType, data: asset.data };
  }

  return { path: getLearningFilePath(storageKey) };
};

const removeLearningFile = async (storageKey) => {
  const assetMatch = typeof storageKey === 'string' && storageKey.match(assetKeyPattern);
  if (assetMatch) {
    await CourseAsset.deleteOne({ _id: assetMatch[1] });
    return;
  }

  let filePath;
  try {
    filePath = getLearningFilePath(storageKey);
  } catch (error) {
    if (error.statusCode === 400) return;
    throw error;
  }
  try {
    await fs.unlink(filePath);
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
  }
};

module.exports = { getLearningFile, getLearningFilePath, removeLearningFile, storeLearningFile };
