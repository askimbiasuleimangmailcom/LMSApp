const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { removeProfilePhoto, storeProfilePhoto } = require('../services/profilePhotoService');

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pWQAAAAASUVORK5CYII=',
  'base64'
);

test('stores a detected supported image and deletes it using its generated URL', async (t) => {
  let photoUrl = '';
  t.after(async () => {
    if (photoUrl) await removeProfilePhoto(photoUrl);
    await fs.rmdir(path.resolve(__dirname, '..', 'uploads', 'profile')).catch((error) => {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTEMPTY') throw error;
    });
  });

  photoUrl = await storeProfilePhoto({
    buffer: onePixelPng,
    mimetype: 'image/png',
  });
  assert.match(photoUrl, /^\/uploads\/profile\/[a-f0-9-]+\.png$/);

  const storedPath = path.resolve(__dirname, '..', photoUrl.slice(1));
  assert.equal((await fs.stat(storedPath)).isFile(), true);
  await removeProfilePhoto(photoUrl);
  photoUrl = '';
  await assert.rejects(fs.stat(storedPath), { code: 'ENOENT' });
});

test('rejects photo content that is not a supported image format', async () => {
  await assert.rejects(
    storeProfilePhoto({ buffer: Buffer.from('not an image'), mimetype: 'image/png' }),
    { statusCode: 400 }
  );
});

test('rejects profile photo buffers larger than 5 MB', async () => {
  await assert.rejects(
    storeProfilePhoto({ buffer: Buffer.alloc(5 * 1024 * 1024 + 1), mimetype: 'image/png' }),
    { statusCode: 400 }
  );
});
