const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { storeCourseThumbnail } = require('../services/courseThumbnailService');

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pWQAAAAASUVORK5CYII=',
  'base64'
);

test('stores a detected supported thumbnail in the public uploads directory', async (t) => {
  let thumbnailUrl = '';
  t.after(async () => {
    if (thumbnailUrl) {
      await fs.unlink(path.resolve(__dirname, '..', thumbnailUrl.slice(1)));
    }
    await fs.rmdir(path.resolve(__dirname, '..', 'uploads', 'course-thumbnails')).catch((error) => {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTEMPTY') throw error;
    });
  });

  thumbnailUrl = await storeCourseThumbnail({ buffer: onePixelPng, mimetype: 'image/png' });
  assert.match(thumbnailUrl, /^\/uploads\/course-thumbnails\/[a-f0-9-]+\.png$/);
  assert.equal((await fs.stat(path.resolve(__dirname, '..', thumbnailUrl.slice(1)))).isFile(), true);
});

test('rejects thumbnail content that is not a supported image format', async () => {
  await assert.rejects(
    storeCourseThumbnail({ buffer: Buffer.from('not an image'), mimetype: 'image/png' }),
    { statusCode: 400 }
  );
});

test('rejects thumbnail buffers larger than 5 MB', async () => {
  await assert.rejects(
    storeCourseThumbnail({ buffer: Buffer.alloc(5 * 1024 * 1024 + 1), mimetype: 'image/png' }),
    { statusCode: 400 }
  );
});
