const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { removeBrandLogo, storeBrandLogo } = require('../services/brandingAssetService');

const onePixelPng = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pWQAAAAASUVORK5CYII=',
  'base64'
);

test('stores a detected logo and removes it by its generated URL', async (t) => {
  let logoUrl = '';
  t.after(async () => {
    if (logoUrl) await removeBrandLogo(logoUrl);
    await fs.rmdir(path.resolve(__dirname, '..', 'uploads', 'branding')).catch((error) => {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTEMPTY') throw error;
    });
  });

  logoUrl = await storeBrandLogo({ buffer: onePixelPng, mimetype: 'image/png' });
  assert.match(logoUrl, /^\/uploads\/branding\/[a-f0-9-]+\.png$/);

  const storedPath = path.resolve(__dirname, '..', logoUrl.slice(1));
  assert.equal((await fs.stat(storedPath)).isFile(), true);
  await removeBrandLogo(logoUrl);
  logoUrl = '';
  await assert.rejects(fs.stat(storedPath), { code: 'ENOENT' });
});

test('rejects logo buffers that are not supported image content', async () => {
  await assert.rejects(
    storeBrandLogo({ buffer: Buffer.from('not an image'), mimetype: 'image/png' }),
    { statusCode: 400 }
  );
});
