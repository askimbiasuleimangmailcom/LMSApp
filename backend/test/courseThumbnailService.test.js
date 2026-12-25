const test = require('node:test');
const assert = require('node:assert/strict');
const CourseAsset = require('../models/CourseAsset');
const { storeCourseThumbnail } = require('../services/courseThumbnailService');

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pWQAAAAASUVORK5CYII=',
  'base64'
);

test('stores a detected supported thumbnail in persistent course media storage', async (t) => {
  const originalCreate = CourseAsset.create;
  let created;
  CourseAsset.create = async (input) => {
    created = input;
    return { _id: '0123456789abcdef01234567' };
  };
  t.after(() => { CourseAsset.create = originalCreate; });

  const thumbnailUrl = await storeCourseThumbnail({ buffer: onePixelPng, mimetype: 'image/png' });
  assert.equal(thumbnailUrl, '/api/courses/media/0123456789abcdef01234567');
  assert.equal(created.contentType, 'image/png');
  assert.deepEqual(created.data, onePixelPng);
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
