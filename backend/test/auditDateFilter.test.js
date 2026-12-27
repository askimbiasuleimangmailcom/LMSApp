const test = require('node:test');
const assert = require('node:assert/strict');
const auditDateFilter = require('../utils/auditDateFilter');

test('builds inclusive createdAt bounds for audit search', () => {
  const filter = auditDateFilter({
    from: '2026-03-01T10:20:30.000Z',
    to: '2026-03-02T11:21:31.000Z',
  });

  assert.deepEqual(filter, {
    createdAt: {
      $gte: new Date('2026-03-01T10:20:30.000Z'),
      $lte: new Date('2026-03-02T11:21:31.000Z'),
    },
  });
});

test('rejects invalid and reversed audit date ranges', () => {
  assert.throws(() => auditDateFilter({ from: 'not-a-date' }), /valid audit from date and time/);
  assert.throws(() => auditDateFilter({
    from: '2026-03-02T00:00:00.000Z',
    to: '2026-03-01T00:00:00.000Z',
  }), /must be before the end date and time/);
});
