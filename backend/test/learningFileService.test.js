const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const CourseAsset = require('../models/CourseAsset');
const {
  getLearningFile,
  getLearningFilePath,
  removeLearningFile,
  storeLearningFile,
} = require('../services/learningFileService');

test('learning PDFs are saved as durable database assets and can be retrieved and removed', async (t) => {
  const originals = {
    create: CourseAsset.create,
    findById: CourseAsset.findById,
    deleteOne: CourseAsset.deleteOne,
  };
  const data = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
  let deletedId;
  CourseAsset.create = async (input) => {
    assert.equal(input.contentType, 'application/pdf');
    assert.deepEqual(input.data, data);
    return { _id: '0123456789abcdef01234567' };
  };
  CourseAsset.findById = () => ({
    select: async () => ({ contentType: 'application/pdf', data }),
  });
  CourseAsset.deleteOne = async ({ _id }) => { deletedId = _id; };
  t.after(() => {
    CourseAsset.create = originals.create;
    CourseAsset.findById = originals.findById;
    CourseAsset.deleteOne = originals.deleteOne;
  });

  const storageKey = await storeLearningFile({ buffer: data });
  assert.equal(storageKey, 'asset:0123456789abcdef01234567');
  assert.deepEqual((await getLearningFile(storageKey)).data, data);
  await removeLearningFile(storageKey);
  assert.equal(deletedId, '0123456789abcdef01234567');
});

test('learning files reject content that is not actually a PDF', async () => {
  await assert.rejects(
    storeLearningFile({ buffer: Buffer.from('not a PDF') }),
    /supported document, image, or video/,
  );
});

test('learning files accept a file exactly at the 10 MB limit', async (t) => {
  const originalCreate = CourseAsset.create;
  const data = Buffer.alloc(10 * 1024 * 1024, 0x20);
  const pdf = Buffer.from('%PDF-1.7\n%%EOF');
  pdf.copy(data);
  CourseAsset.create = async ({ data: storedData }) => {
    assert.equal(storedData.length, 10 * 1024 * 1024);
    return { _id: '2123456789abcdef01234567' };
  };
  t.after(() => { CourseAsset.create = originalCreate; });

  const storageKey = await storeLearningFile({
    buffer: data,
    originalname: 'large.pdf',
    mimetype: 'application/pdf',
  });
  assert.equal(storageKey, 'asset:2123456789abcdef01234567');
});

test('learning files reject sizes above the 10 MB limit', async () => {
  await assert.rejects(
    storeLearningFile({ buffer: Buffer.alloc(10 * 1024 * 1024 + 1) }),
    /10 MB or smaller/,
  );
});

test('learning files can be stored from temporary disk uploads', async (t) => {
  const originalCreate = CourseAsset.create;
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'learning-file-test-'));
  const filePath = path.join(directory, 'upload');
  const data = Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF');
  await fs.writeFile(filePath, data);
  CourseAsset.create = async ({ data: storedData }) => {
    assert.deepEqual(storedData, data);
    return { _id: '3123456789abcdef01234567' };
  };
  t.after(async () => {
    CourseAsset.create = originalCreate;
    await fs.rm(directory, { recursive: true, force: true });
  });

  const storageKey = await storeLearningFile({
    path: filePath,
    size: data.length,
    originalname: 'upload.pdf',
    mimetype: 'application/pdf',
  });
  assert.equal(storageKey, 'asset:3123456789abcdef01234567');
});

test('learning files retain the detected content type for downloads', async (t) => {
  const originalCreate = CourseAsset.create;
  const png = Buffer.from(
    'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/pWQAAAAASUVORK5CYII=',
    'base64'
  );
  let created;
  CourseAsset.create = async (input) => {
    created = input;
    return { _id: '1123456789abcdef01234567' };
  };
  t.after(() => { CourseAsset.create = originalCreate; });

  const storageKey = await storeLearningFile({
    buffer: png,
    originalname: 'diagram.png',
    mimetype: 'image/png',
  });
  assert.equal(storageKey, 'asset:1123456789abcdef01234567');
  assert.equal(created.contentType, 'image/png');
  assert.deepEqual(created.data, png);
});
