const mongoose = require('mongoose');

const courseAssetSchema = new mongoose.Schema(
  {
    contentType: {
      type: String,
      enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp'],
      required: true,
    },
    data: {
      type: Buffer,
      required: true,
      select: false,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('CourseAsset', courseAssetSchema);
