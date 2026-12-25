const multer = require('multer');

const allowedMimeTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']);
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, callback) => {
    if (!allowedMimeTypes.has(file.mimetype)) {
      const error = new Error('Logo image must be JPG, PNG, WEBP, GIF, or AVIF');
      error.statusCode = 400;
      return callback(error);
    }
    return callback(null, true);
  },
});

const brandingLogoUpload = (req, res, next) => {
  upload.single('logo')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Logo image must be 5 MB or smaller' });
    }
    return res.status(error.statusCode || 400).json({
      message: error.message || 'Unable to receive the logo image',
    });
  });
};

const brandingLandingImageUpload = (req, res, next) => {
  upload.single('image')(req, res, (error) => {
    if (!error) return next();
    if (error instanceof multer.MulterError && error.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ message: 'Landing image must be 5 MB or smaller' });
    }
    return res.status(error.statusCode || 400).json({
      message: error.message || 'Unable to receive the landing image',
    });
  });
};

module.exports = brandingLogoUpload;
module.exports.brandingLandingImageUpload = brandingLandingImageUpload;
