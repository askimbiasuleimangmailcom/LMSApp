const express = require('express');
const { rateLimit } = require('express-rate-limit');
const { getProviders, generate } = require('../controllers/aiController');
const {
  listConversations,
  updateConversation,
  getConversationMessages,
  deleteConversation,
  listStudentConversations,
  getStudentConversationMessages,
} = require('../controllers/aiConversationController');
const { protect, authorize, requirePermission } = require('../middleware/authMiddleware');

const router = express.Router();
const aiRequestLimit = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => req.user._id.toString(),
});

router.use(protect);
router.get('/admin/conversations', authorize('admin'), requirePermission('ai.history.read'), listStudentConversations);
router.get(
  '/admin/conversations/:conversationId/messages',
  authorize('admin'),
  requirePermission('ai.history.read'),
  getStudentConversationMessages
);

router.use(authorize('student', 'instructor', 'admin', 'superadmin'));
router.get('/providers', requirePermission('ai.providers.read'), getProviders);
router.get('/conversations', requirePermission('ai.conversations.read'), listConversations);
router.patch('/conversations/:conversationId', requirePermission('ai.conversations.read'), updateConversation);
router.get('/conversations/:conversationId/messages', requirePermission('ai.conversations.read'), getConversationMessages);
router.delete('/conversations/:conversationId', requirePermission('ai.conversations.delete'), deleteConversation);
router.post('/generate', requirePermission('ai.generate'), aiRequestLimit, generate);

module.exports = router;
