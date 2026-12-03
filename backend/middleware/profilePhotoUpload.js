const multer = require('multer');

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      const error = new Error('Profile photo must be JPG, PNG, or WEBP');
      error.statusCode = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

const profilePhotoUpload = (req, res, next) => {
  upload.single('profilePhoto')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Profile photo must be 5 MB or smaller' });
    }
    return res.status(error.statusCode || 400).json({
      message: error.message || 'Unable to receive the profile photo',
    });
  });
};

module.exports = profilePhotoUpload;
