const Announcement = require('../models/Announcement');
const AnnouncementRead = require('../models/AnnouncementRead');
const { getEffectivePermissions } = require('../services/permissionService');

const audiencePermissions = {
  all: 'announcements.audience.all',
  students: 'announcements.audience.students',
  instructors: 'announcements.audience.instructors',
  admins: 'announcements.audience.admins',
};
const audienceForRole = {
  student: 'students',
  instructor: 'instructors',
  admin: 'admins',
  superadmin: 'admins',
};
const validAudiences = new Set(Object.keys(audiencePermissions));
const isValidId = (id) => /^[0-9a-f]{24}$/i.test(id || '');

const normalizeAudience = (audiences) => {
  if (!Array.isArray(audiences) || audiences.length === 0) return null;
  if (audiences.some((audience) => !validAudiences.has(audience))) return null;
  return audiences.includes('all') ? ['all'] : [...new Set(audiences)];
};

const canTargetAudiences = (permissions, audiences) => audiences.every(
  (audience) => permissions[audiencePermissions[audience]] === true,
);

const isAnnouncementAuthor = (user, announcement) => {
  const authorId = announcement.author?._id || announcement.author;
  return authorId.toString() === user._id.toString();
};

const createAnnouncement = async (req, res, next) => {
  try {
    const permissions = await getEffectivePermissions(req.user);
    if (permissions['announcements.create'] !== true) {
      return res.status(403).json({ message: 'You do not have permission to publish announcements' });
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const audiences = normalizeAudience(req.body?.audiences);
    if (!title || title.length > 120 || !body || body.length > 5000 || !audiences) {
      return res.status(400).json({ message: 'Enter a title, message, and valid audience (title max 120 characters, message max 5000)' });
    }
    if (!canTargetAudiences(permissions, audiences)) {
      return res.status(403).json({ message: 'Your announcement permissions do not allow one or more selected audiences' });
    }

    const announcement = await Announcement.create({
      title,
      body,
      audiences,
      author: req.user._id,
    });
    res.status(201).json({ announcement });
  } catch (error) {
    next(error);
  }
};

const listAnnouncements = async (req, res, next) => {
  try {
    const permissions = await getEffectivePermissions(req.user);
    const roleAudience = audienceForRole[req.user.role];
    const visibleAudience = roleAudience
      ? [{ audiences: { $in: ['all', roleAudience] } }]
      : [{ audiences: 'all' }];
    const canManageAll = permissions['announcements.manage'] === true;
    const query = canManageAll
      ? {}
      : {
        $or: [
          ...visibleAudience,
          { author: req.user._id },
        ],
      };
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 20, 1), 50);
    const announcements = await Announcement.find(query)
      .sort({ createdAt: -1 })
      .limit(limit)
      .populate('author', 'name role');
    const announcementIds = announcements.map(({ _id }) => _id);
    const reads = announcementIds.length
      ? await AnnouncementRead.find({
        announcement: { $in: announcementIds },
        user: req.user._id,
      }).select('announcement').lean()
      : [];
    const readIds = new Set(reads.map(({ announcement }) => announcement.toString()));

    res.status(200).json({
      announcements: await Promise.all(announcements.map(async (announcement) => {
        const item = announcement.toObject();
        return {
          ...item,
          read: readIds.has(item._id.toString()),
          canEdit: canManageAll || (
            isAnnouncementAuthor(req.user, announcement)
            && permissions['announcements.create'] === true
          ),
        };
      })),
    });
  } catch (error) {
    next(error);
  }
};

const updateAnnouncement = async (req, res, next) => {
  try {
    if (!isValidId(req.params.announcementId)) {
      return res.status(400).json({ message: 'Invalid announcement ID' });
    }
    const permissions = await getEffectivePermissions(req.user);
    const announcement = await Announcement.findById(req.params.announcementId);
    if (!announcement) return res.status(404).json({ message: 'Announcement not found' });
    const canEdit = permissions['announcements.manage'] === true
      || (
        isAnnouncementAuthor(req.user, announcement)
        && permissions['announcements.create'] === true
      );
    if (!canEdit) {
      return res.status(403).json({ message: 'You cannot edit this announcement' });
    }

    const title = typeof req.body?.title === 'string' ? req.body.title.trim() : '';
    const body = typeof req.body?.body === 'string' ? req.body.body.trim() : '';
    const audiences = normalizeAudience(req.body?.audiences);
    if (!title || title.length > 120 || !body || body.length > 5000 || !audiences) {
      return res.status(400).json({ message: 'Enter a title, message, and valid audience (title max 120 characters, message max 5000)' });
    }
    if (!canTargetAudiences(permissions, audiences)) {
      return res.status(403).json({ message: 'Your announcement permissions do not allow one or more selected audiences' });
    }

    announcement.title = title;
    announcement.body = body;
    announcement.audiences = audiences;
    await announcement.save();
    res.status(200).json({ announcement });
  } catch (error) {
    next(error);
  }
};

const deleteAnnouncement = async (req, res, next) => {
  try {
    if (!isValidId(req.params.announcementId)) {
      return res.status(400).json({ message: 'Invalid announcement ID' });
    }
    const permissions = await getEffectivePermissions(req.user);
    const announcement = await Announcement.findById(req.params.announcementId);
    if (!announcement) return res.status(404).json({ message: 'Announcement not found' });
    const canEdit = permissions['announcements.manage'] === true
      || (
        isAnnouncementAuthor(req.user, announcement)
        && permissions['announcements.create'] === true
      );
    if (!canEdit) {
      return res.status(403).json({ message: 'You cannot delete this announcement' });
    }

    await AnnouncementRead.deleteMany({ announcement: announcement._id });
    await announcement.deleteOne();
    res.status(200).json({ message: 'Announcement deleted' });
  } catch (error) {
    next(error);
  }
};

const markAnnouncementRead = async (req, res, next) => {
  try {
    if (!isValidId(req.params.announcementId)) {
      return res.status(400).json({ message: 'Invalid announcement ID' });
    }
    const permissions = await getEffectivePermissions(req.user);
    const announcement = await Announcement.findById(req.params.announcementId);
    if (!announcement) return res.status(404).json({ message: 'Announcement not found' });
    const visible = announcement.audiences.includes('all')
      || announcement.audiences.includes(audienceForRole[req.user.role])
      || announcement.author.toString() === req.user._id.toString()
      || permissions['announcements.manage'] === true;
    if (!visible) return res.status(404).json({ message: 'Announcement not found' });

    await AnnouncementRead.updateOne(
      { announcement: announcement._id, user: req.user._id },
      { $setOnInsert: { announcement: announcement._id, user: req.user._id } },
      { upsert: true },
    );
    res.status(200).json({ read: true });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createAnnouncement,
  deleteAnnouncement,
  listAnnouncements,
  markAnnouncementRead,
  updateAnnouncement,
};
