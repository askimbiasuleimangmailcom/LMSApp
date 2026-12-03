const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const fileDirectory = path.resolve(__dirname, '..', 'private-learning-files');
const fileKeyPattern = /^[a-f0-9-]{36}\.pdf$/i;

const validationError = (message) => {
  const error = new Error(message);
  error.statusCode = 400;
  return error;
};

const storeLearningFile = async (file) => {
  if (!file || !Buffer.isBuffer(file.buffer) || file.buffer.length > 10 * 1024 * 1024) {
    throw validationError('PDF files must be 10 MB or smaller');
  }
  const { fileTypeFromBuffer } = await import('file-type');
  const detected = await fileTypeFromBuffer(file.buffer);
  if (detected?.mime !== 'application/pdf') {
    throw validationError('The uploaded file must be a valid PDF');
  }

  await fs.mkdir(fileDirectory, { recursive: true });
  const storageKey = `${crypto.randomUUID()}.pdf`;
  await fs.writeFile(path.join(fileDirectory, storageKey), file.buffer, { flag: 'wx' });
  return storageKey;
};

const getLearningFilePath = (storageKey) => {
  if (typeof storageKey !== 'string' || !fileKeyPattern.test(storageKey)) {
    throw validationError('Invalid file reference');
  }
  return path.join(fileDirectory, storageKey);
};

const removeLearningFile = async (storageKey) => {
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

module.exports = { getLearningFilePath, removeLearningFile, storeLearningFile };
