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
    const filter = {
      owner: req.user._id,
      role: req.user.role,
    };
    const page = getPage(req.query.page);
    const [conversations, total] = await Promise.all([
      AIConversation.find(filter)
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
  getConversationMessages,
  deleteConversation,
  listStudentConversations,
  getStudentConversationMessages,
};
