const path = require('node:path');

const extensionContentTypes = {
  '.pdf': ['application/pdf'],
  '.doc': ['application/msword'],
  '.docx': ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'],
  '.ppt': ['application/vnd.ms-powerpoint'],
  '.pptx': ['application/vnd.openxmlformats-officedocument.presentationml.presentation'],
  '.xls': ['application/vnd.ms-excel'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.odt': ['application/vnd.oasis.opendocument.text'],
  '.odp': ['application/vnd.oasis.opendocument.presentation'],
  '.ods': ['application/vnd.oasis.opendocument.spreadsheet'],
  '.rtf': ['application/rtf', 'text/rtf'],
  '.txt': ['text/plain'],
  '.csv': ['text/csv', 'application/csv', 'text/plain'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.png': ['image/png'],
  '.gif': ['image/gif'],
  '.webp': ['image/webp'],
  '.avif': ['image/avif'],
  '.bmp': ['image/bmp', 'image/x-ms-bmp'],
  '.mp4': ['video/mp4'],
  '.m4v': ['video/x-m4v', 'video/mp4'],
  '.mov': ['video/quicktime'],
  '.webm': ['video/webm'],
  '.mpeg': ['video/mpeg'],
  '.mpg': ['video/mpeg'],
  '.3gp': ['video/3gpp'],
};

const supportedContentTypes = new Set(
  Object.values(extensionContentTypes).flat()
);

const isAllowedLearningFile = (file) => {
  const extension = path.extname(file.originalname || '').toLowerCase();
  const expectedTypes = extensionContentTypes[extension];
  return Boolean(
    expectedTypes &&
    (expectedTypes.includes(file.mimetype) || file.mimetype === 'application/octet-stream')
  );
};

const getLearningFileContentType = (file, detectedType) => {
  const extension = path.extname(file.originalname || '').toLowerCase();
  const expectedTypes = extensionContentTypes[extension];
  if (expectedTypes) {
    if (detectedType) {
      const compatible = expectedTypes.includes(detectedType.mime) ||
        (detectedType.mime === 'application/zip' &&
          ['.docx', '.pptx', '.xlsx', '.odt', '.odp', '.ods'].includes(extension)) ||
        (detectedType.mime === 'application/x-cfb' && extension === '.doc');
      return compatible ? expectedTypes[0] : null;
    }
    return expectedTypes.includes(file.mimetype) ? expectedTypes[0] : null;
  }
  return detectedType && supportedContentTypes.has(detectedType.mime)
    ? detectedType.mime
    : null;
};

module.exports = {
  getLearningFileContentType,
  isAllowedLearningFile,
  supportedContentTypes,
};

