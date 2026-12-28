const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const multer = require('multer');
const os = require('node:os');
const path = require('node:path');
const { isAllowedLearningFile } = require('../utils/learningFileTypes');

const upload = multer({
  storage: multer.diskStorage({
    destination: os.tmpdir(),
    filename: (req, file, callback) => callback(null, crypto.randomUUID()),
  }),
  limits: { fileSize: 10 * 1024 * 1024 },
  fileFilter: (req, file, callback) => {
    if (!isAllowedLearningFile(file)) {
      const error = new Error('Choose a supported document, image, or video file');
      error.statusCode = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

const getUploadedFiles = (req) => (
  req.files || (req.file ? [req.file] : [])
);

const cleanupUploadedFiles = (res, req) => {
  const files = getUploadedFiles(req);
  if (!files.length) return;

  let cleanup;
  const clean = () => {
    if (!cleanup) {
      cleanup = Promise.all(files.map((file) => fs.unlink(file.path).catch((error) => {
        if (error.code !== 'ENOENT') {
          console.error(`Temporary upload cleanup failed: ${error.code || error.name}`);
        }
      })));
    }
    return cleanup;
  };
  res.once('finish', clean);
  res.once('close', clean);
};

const handleUpload = (uploadMiddleware) => (req, res, next) => {
  uploadMiddleware(req, res, (error) => {
    if (error) {
      cleanupUploadedFiles(res, req);
      if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
        return res.status(413).json({ message: 'Files must be 10 MB or smaller' });
      }
      return res.status(error.statusCode || 400).json({
        message: error.message || 'Unable to receive the file',
      });
    }
    cleanupUploadedFiles(res, req);
    return next();
  });
};

const uploadLearningFile = handleUpload(upload.single('file'));
const uploadLearningResources = handleUpload(upload.array('files'));

module.exports = { uploadLearningFile, uploadLearningResources };
