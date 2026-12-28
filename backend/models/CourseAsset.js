const mongoose = require('mongoose');
const { supportedContentTypes } = require('../utils/learningFileTypes');

const courseAssetSchema = new mongoose.Schema(
  {
    contentType: {
      type: String,
      enum: [...supportedContentTypes],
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
