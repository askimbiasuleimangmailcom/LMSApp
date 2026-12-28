const multer = require('multer');
const { isAllowedLearningFile } = require('../utils/learningFileTypes');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!isAllowedLearningFile(file)) {
      const error = new Error('Choose a supported document, image, or video file');
      error.statusCode = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

const learningFileUpload = (req, res, next) => {
  upload.single('file')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Files must be 10 MB or smaller' });
    }
    return res.status(error.statusCode || 400).json({
      message: error.message || 'Unable to receive the file',
    });
  });
};

module.exports = learningFileUpload;
