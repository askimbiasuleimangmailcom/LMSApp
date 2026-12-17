const test = require('node:test');
const assert = require('node:assert/strict');
const Announcement = require('../models/Announcement');
const AnnouncementRead = require('../models/AnnouncementRead');
const RolePermission = require('../models/RolePermission');
const {
  createAnnouncement,
  listAnnouncements,
} = require('../controllers/announcementController');

const response = () => ({
  statusCode: 200,
  body: null,
  status(statusCode) {
    this.statusCode = statusCode;
    return this;
  },
  json(body) {
    this.body = body;
    return this;
  },
});

test('instructors can publish announcements to their permitted audiences', async (t) => {
  const previousCreate = Announcement.create;
  const previousFindOne = RolePermission.findOne;
  let createdAnnouncement;
  Announcement.create = async (input) => {
    createdAnnouncement = input;
    return input;
  };
  RolePermission.findOne = () => ({ lean: async () => null });
  t.after(() => {
    Announcement.create = previousCreate;
    RolePermission.findOne = previousFindOne;
  });

  const res = response();
  await createAnnouncement({
    user: { _id: 'instructor-id', role: 'instructor' },
    body: {
      title: 'Course update',
      body: 'The next lesson is available.',
      audiences: ['students', 'instructors'],
    },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 201);
  assert.deepEqual(createdAnnouncement.audiences, ['students', 'instructors']);
  assert.equal(createdAnnouncement.author, 'instructor-id');
});

test('students cannot publish announcements even when the controller is called directly', async () => {
  let created = false;
  const previousCreate = Announcement.create;
  const previousFindOne = RolePermission.findOne;
  Announcement.create = async () => { created = true; };
  RolePermission.findOne = () => ({ lean: async () => null });
  try {
    const res = response();
    await createAnnouncement({
      user: { _id: 'student-id', role: 'student' },
      body: { title: 'Update', body: 'Message', audiences: ['all'] },
    }, res, (error) => { throw error; });

    assert.equal(res.statusCode, 403);
    assert.equal(created, false);
  } finally {
    Announcement.create = previousCreate;
    RolePermission.findOne = previousFindOne;
  }
});

test('publishers cannot target audiences disabled for their account', async (t) => {
  const previousCreate = Announcement.create;
  const previousFindOne = RolePermission.findOne;
  let created = false;
  Announcement.create = async () => { created = true; };
  RolePermission.findOne = () => ({
    lean: async () => ({
      permissions: [{ key: 'announcements.audience.students', allowed: false }],
    }),
  });
  t.after(() => {
    Announcement.create = previousCreate;
    RolePermission.findOne = previousFindOne;
  });

  const res = response();
  await createAnnouncement({
    user: { _id: 'instructor-id', role: 'instructor' },
    body: { title: 'Staff update', body: 'Message', audiences: ['students'] },
  }, res, (error) => { throw error; });

  assert.equal(res.statusCode, 403);
  assert.equal(created, false);
});

test('announcement feeds are audience-filtered and include the signed-in user read state', async (t) => {
  const previousFind = Announcement.find;
  const previousReadFind = AnnouncementRead.find;
  const previousRoleFindOne = RolePermission.findOne;
  const announcementId = '1123456789abcdef01234567';
  let query;
  const announcement = {
    author: { _id: 'instructor-id' },
    toObject: () => ({
      _id: announcementId,
      author: { _id: 'instructor-id' },
      audiences: ['students'],
      title: 'Student update',
    }),
  };
  Announcement.find = (input) => {
    query = input;
    return {
      sort() { return this; },
      limit() { return this; },
      populate: async () => [announcement],
    };
  };
  AnnouncementRead.find = () => ({
    select() {
      return { lean: async () => [{ announcement: announcementId }] };
    },
  });
  RolePermission.findOne = () => ({ lean: async () => null });
  t.after(() => {
    Announcement.find = previousFind;
    AnnouncementRead.find = previousReadFind;
    RolePermission.findOne = previousRoleFindOne;
  });

  const res = response();
  await listAnnouncements({
    user: { _id: 'student-id', role: 'student' },
    query: { limit: '8' },
  }, res, (error) => { throw error; });

  assert.deepEqual(query.$or[0].audiences.$in, ['all', 'students']);
  assert.equal(res.body.announcements[0].read, true);
  assert.equal(res.body.announcements[0].canEdit, false);
});
