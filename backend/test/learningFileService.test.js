const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const {
  getLearningFilePath,
  removeLearningFile,
  storeLearningFile,
} = require('../services/learningFileService');

test('learning files accept valid PDFs and store them outside public uploads', async () => {
  const storageKey = await storeLearningFile({
    buffer: Buffer.from('%PDF-1.7\n1 0 obj\n<<>>\nendobj\n%%EOF'),
  });
  try {
    const filePath = getLearningFilePath(storageKey);
    assert.match(filePath, /private-learning-files/);
    assert.doesNotMatch(filePath, /uploads/);
    assert.equal((await fs.readFile(filePath)).subarray(0, 5).toString(), '%PDF-');
  } finally {
    await removeLearningFile(storageKey);
  }
});

test('learning files reject content that is not actually a PDF', async () => {
  await assert.rejects(
    storeLearningFile({ buffer: Buffer.from('not a PDF') }),
    /valid PDF/,
  );
});
