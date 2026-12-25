const AIConversation = require('../models/AIConversation');
const AIMessage = require('../models/AIMessage');

const isValidId = (id) => /^[0-9a-fA-F]{24}$/.test(id);
const PAGE_SIZE = 50;
const getPage = (value) => {
  const page = Number(value);
  return Number.isInteger(page) && page > 0 ? page : 1;
};

const getTurns = async (conversationId, page) => {
  const filter = { conversation: conversationId };
  const [turns, total] = await Promise.all([
    AIMessage.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean(),
    AIMessage.countDocuments(filter),
  ]);
  return {
    messages: turns.reverse(),
    pagination: { page, pageSize: PAGE_SIZE, total, totalPages: Math.ceil(total / PAGE_SIZE) },
  };
};

const listConversations = async (req, res, next) => {
  try {
    if (req.query.archived !== undefined && !['true', 'false'].includes(req.query.archived)) {
      return res.status(400).json({ message: 'Invalid archive filter' });
    }
    const filter = {
      owner: req.user._id,
      role: req.user.role,
      isArchived: req.query.archived === 'true' ? true : { $ne: true },
    };
    const page = getPage(req.query.page);
    const [conversations, total] = await Promise.all([
      AIConversation.find(filter)
        .sort({ isPinned: -1, updatedAt: -1, _id: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean(),
      AIConversation.countDocuments(filter),
    ]);

    res.status(200).json({
      conversations,
      pagination: { page, pageSize: PAGE_SIZE, total, totalPages: Math.ceil(total / PAGE_SIZE) },
    });
  } catch (error) {
    next(error);
  }
};

const updateConversation = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    if (!isValidId(conversationId)) {
      return res.status(400).json({ message: 'Invalid conversation ID' });
    }

    const updates = req.body;
    const allowedKeys = ['title', 'isPinned', 'isArchived'];
    if (
      !updates ||
      typeof updates !== 'object' ||
      Array.isArray(updates) ||
      !Object.keys(updates).length ||
      Object.keys(updates).some((key) => !allowedKeys.includes(key))
    ) {
      return res.status(400).json({ message: 'Provide a supported conversation update' });
    }

    if (
      Object.hasOwn(updates, 'title') &&
      (typeof updates.title !== 'string' || !updates.title.trim() || updates.title.trim().length > 100)
    ) {
      return res.status(400).json({ message: 'Conversation title must be between 1 and 100 characters' });
    }
    if (
      (Object.hasOwn(updates, 'isPinned') && typeof updates.isPinned !== 'boolean') ||
      (Object.hasOwn(updates, 'isArchived') && typeof updates.isArchived !== 'boolean')
    ) {
      return res.status(400).json({ message: 'Pin and archive values must be boolean' });
    }

    const conversation = await AIConversation.findOne({
      _id: conversationId,
      owner: req.user._id,
      role: req.user.role,
    });
    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    if (Object.hasOwn(updates, 'title')) conversation.title = updates.title.trim();
    if (Object.hasOwn(updates, 'isPinned')) conversation.isPinned = updates.isPinned;
    if (Object.hasOwn(updates, 'isArchived')) conversation.isArchived = updates.isArchived;
    await conversation.save();
    res.status(200).json({ conversation });
  } catch (error) {
    next(error);
  }
};

const getConversationMessages = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    if (!isValidId(conversationId)) {
      return res.status(400).json({ message: 'Invalid conversation ID' });
    }

    const conversation = await AIConversation.findOne({
      _id: conversationId,
      owner: req.user._id,
      role: req.user.role,
    }).lean();
    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    res.status(200).json({
      conversation,
      ...await getTurns(conversation._id, getPage(req.query.page)),
    });
  } catch (error) {
    next(error);
  }
};

const deleteConversation = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    if (!isValidId(conversationId)) {
      return res.status(400).json({ message: 'Invalid conversation ID' });
    }

    const conversation = await AIConversation.findOne({
      _id: conversationId,
      owner: req.user._id,
      role: req.user.role,
    });
    if (!conversation) {
      return res.status(404).json({ message: 'Conversation not found' });
    }

    await AIMessage.deleteMany({ conversation: conversation._id });
    await conversation.deleteOne();
    res.status(200).json({ message: 'Conversation deleted' });
  } catch (error) {
    next(error);
  }
};

const listStudentConversations = async (req, res, next) => {
  try {
    const filter = { role: 'student' };
    if (req.query.studentId !== undefined) {
      if (typeof req.query.studentId !== 'string' || !isValidId(req.query.studentId)) {
        return res.status(400).json({ message: 'Invalid student ID' });
      }
      filter.owner = req.query.studentId;
    }
    const page = getPage(req.query.page);
    const [conversations, total] = await Promise.all([
      AIConversation.find(filter)
        .populate('owner', 'name email')
        .sort({ updatedAt: -1, _id: -1 })
        .skip((page - 1) * PAGE_SIZE)
        .limit(PAGE_SIZE)
        .lean(),
      AIConversation.countDocuments(filter),
    ]);

    res.status(200).json({
      conversations,
      pagination: { page, pageSize: PAGE_SIZE, total, totalPages: Math.ceil(total / PAGE_SIZE) },
    });
  } catch (error) {
    next(error);
  }
};

const getStudentConversationMessages = async (req, res, next) => {
  try {
    const { conversationId } = req.params;
    if (!isValidId(conversationId)) {
      return res.status(400).json({ message: 'Invalid conversation ID' });
    }

    const conversation = await AIConversation.findOne({
      _id: conversationId,
      role: 'student',
    })
      .populate('owner', 'name email')
      .lean();
    if (!conversation) {
      return res.status(404).json({ message: 'Student conversation not found' });
    }

    res.status(200).json({
      conversation,
      ...await getTurns(conversation._id, getPage(req.query.page)),
    });
  } catch (error) {
    next(error);
  }
};

module.exports = {
  listConversations,
  updateConversation,
  getConversationMessages,
  deleteConversation,
  listStudentConversations,
  getStudentConversationMessages,
};
