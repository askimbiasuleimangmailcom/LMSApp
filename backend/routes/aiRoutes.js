const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { getProviders, generate } = require('../controllers/aiController');
const {
  listConversations,
  getConversationMessages,
  deleteConversation,
  listStudentConversations,
  getStudentConversationMessages,
} = require('../controllers/aiConversationController');
const { protect, authorize } = require('../middleware/authMiddleware');

const router = express.Router();
const aiRequestLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
});

router.use(protect);
router.get('/admin/conversations', authorize('admin'), listStudentConversations);
router.get(
  '/admin/conversations/:conversationId/messages',
  authorize('admin'),
  getStudentConversationMessages
);

router.use(authorize('student', 'instructor', 'admin'));
router.get('/providers', getProviders);
router.get('/conversations', listConversations);
router.get('/conversations/:conversationId/messages', getConversationMessages);
router.delete('/conversations/:conversationId', deleteConversation);
router.post('/generate', aiRequestLimit, generate);

module.exports = router;
