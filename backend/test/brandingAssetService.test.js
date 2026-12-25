const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const {
  removeBrandLandingImage,
  removeBrandLogo,
  removeSchoolBrandLogo,
  storeBrandLandingImage,
  storeBrandLogo,
  storeSchoolBrandLogo,
} = require('../services/brandingAssetService');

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

test('landing images use a separate public asset path', async (t) => {
  let imageUrl = '';
  t.after(async () => {
    if (imageUrl) await removeBrandLandingImage(imageUrl);
  });

  imageUrl = await storeBrandLandingImage({ buffer: onePixelPng, mimetype: 'image/png' });
  assert.match(imageUrl, /^\/uploads\/branding-landing\/[a-f0-9-]+\.png$/);
  await removeBrandLandingImage(imageUrl);
  imageUrl = '';
});

test('school logos use a separate asset path from LMS branding', async (t) => {
  let logoUrl = '';
  t.after(async () => {
    if (logoUrl) await removeSchoolBrandLogo(logoUrl);
    await fs.rmdir(path.resolve(__dirname, '..', 'uploads', 'school-branding')).catch((error) => {
      if (error.code !== 'ENOENT' && error.code !== 'ENOTEMPTY') throw error;
    });
  });

  logoUrl = await storeSchoolBrandLogo({ buffer: onePixelPng, mimetype: 'image/png' });
  assert.match(logoUrl, /^\/uploads\/school-branding\/[a-f0-9-]+\.png$/);
  const storedPath = path.resolve(__dirname, '..', logoUrl.slice(1));
  await removeBrandLogo(logoUrl);
  assert.equal((await fs.stat(storedPath)).isFile(), true);
  await removeSchoolBrandLogo(logoUrl);
  logoUrl = '';
  await assert.rejects(fs.stat(storedPath), { code: 'ENOENT' });
});
