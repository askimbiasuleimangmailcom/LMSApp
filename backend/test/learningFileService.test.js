const test = require('node:test');
const assert = require('node:assert/strict');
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
    /valid PDF/,
  );
});
