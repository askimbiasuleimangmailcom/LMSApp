const multer = require('multer');

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (file.mimetype !== 'application/pdf') {
      const error = new Error('Only PDF files are supported');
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
      return res.status(413).json({ message: 'PDF files must be 10 MB or smaller' });
    }
    return res.status(error.statusCode || 400).json({
      message: error.message || 'Unable to receive the file',
    });
  });
};

module.exports = learningFileUpload;
