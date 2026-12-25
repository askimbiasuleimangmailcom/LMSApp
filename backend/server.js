require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('node:path');
const http = require('node:http');
const jwt = require('jsonwebtoken');
const { Server: SocketServer } = require('socket.io');
const Y = require('yjs');
const Workbook = require('./models/Workbook');
const SchoolCustomTable = require('./models/SchoolCustomTable');
const User = require('./models/User');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const courseRoutes = require('./routes/courseRoutes');
const enrollmentRoutes = require('./routes/enrollmentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const aiRoutes = require('./routes/aiRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const learningToolsRoutes = require('./routes/learningToolsRoutes');
const announcementRoutes = require('./routes/announcementRoutes');
const brandingRoutes = require('./routes/brandingRoutes');
const schoolRoutes = require('./routes/schoolRoutes');
const tableViewsRoutes = require('./routes/tableViews');
const tableQueryRoutes = require('./routes/tableQuery');
const bulkActionsRoutes = require('./routes/bulkActions');
const workbookRoutes = require('./routes/workbookRoutes');
const copilotRoutes = require('./routes/copilotRoutes');
const { seedActiveSuperAdmin } = require('./scripts/seed');

const app = express();
const PORT = process.env.PORT || 5000;
const isProduction = process.env.NODE_ENV === 'production';
const isRender = process.env.RENDER === 'true' || Boolean(process.env.RENDER_SERVICE_ID);
const localClientOrigins = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:5174',
  'http://127.0.0.1:5174',
];
const configuredClientOrigins = [
  ...(process.env.CLIENT_URL || '').split(','),
  ...(process.env.CLIENT_URLS || '').split(','),
].map((origin) => origin.trim()).filter(Boolean);
const allowedClientOrigins = [...new Set([
  ...localClientOrigins,
  ...configuredClientOrigins.map((value) => {
    const url = new URL(value);
    if (!['http:', 'https:'].includes(url.protocol) || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('CLIENT_URL and CLIENT_URLS must contain only HTTP(S) origins without paths');
    }
    return url.origin;
  }),
])];

if (process.env.RENDER === 'true' || process.env.RENDER_SERVICE_ID) {
  app.set('trust proxy', 1);
}

if (isProduction && !configuredClientOrigins.length) {
  console.warn('No CLIENT_URL or CLIENT_URLS configured; only local development origins are allowed.');
}

connectDB()
  .then(async () => {
    if (!isRender) return;
    try {
      const result = await seedActiveSuperAdmin();
      console.log(
        `Automatic sample course seed complete: ${result.inserted} inserted, ` +
        `${result.reassigned} legacy courses assigned to the Super Admin, ` +
        `${result.unchanged} existing courses left unchanged.`
      );
    } catch (error) {
      console.error(`Automatic sample course seeding failed: ${error.message}`);
    }
  })
  .catch((error) => {
    console.error(`Database startup hook failed: ${error.message}`);
  });

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      scriptSrc: ["'self'", 'https://accounts.google.com'],
      styleSrc: ["'self'", 'https://accounts.google.com/gsi/style'],
      frameSrc: ["'self'", 'https://accounts.google.com'],
      connectSrc: ["'self'", 'https://accounts.google.com'],
    },
  },
}));
app.use(
  cors({
    origin(origin, callback) {
      if (!origin || allowedClientOrigins.includes(origin)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    credentials: true,
  })
);
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: true }));
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), {
  dotfiles: 'deny',
  index: false,
  setHeaders: (res) => res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin'),
}));

if (process.env.NODE_ENV === 'development') {
  app.use(morgan((tokens, req, res) => {
    const isPaymentCallback = req.path.startsWith('/api/payments/callback/');
    const requestUrl = isPaymentCallback ? req.path : tokens.url(req, res);
    return [
      tokens.method(req, res),
      requestUrl,
      tokens.status(req, res),
      `${tokens['response-time'](req, res)} ms`,
    ].join(' ');
  }));
}

app.get('/api/health', (req, res) => {
  res.status(200).json({ status: 'ok', service: 'LMS API' });
});

app.use('/api/auth', authRoutes);
app.use('/api/courses', courseRoutes);
app.use('/api/enrollments', enrollmentRoutes);
app.use('/api/admin', adminRoutes);
app.use('/api/ai', aiRoutes);
app.use('/api/payments', paymentRoutes);
app.use('/api/learning-tools', learningToolsRoutes);
app.use('/api/announcements', announcementRoutes);
app.use('/api/branding', brandingRoutes);
app.use('/api/school', schoolRoutes);
app.use('/api/table-views', tableViewsRoutes);
app.use('/api/table-query', tableQueryRoutes);
app.use('/api/bulk-actions', bulkActionsRoutes);
app.use('/api/workbooks', workbookRoutes);
app.use('/api/ai/copilot', copilotRoutes);
app.use('/api/ai/gemini', copilotRoutes);
app.use('/api/ai/kimbi', copilotRoutes);

app.use((req, res) => {
  res.status(404).json({ message: 'API route not found' });
});

app.use((error, req, res, next) => {
  console.error(error);
  const statusCode = error.statusCode || (res.statusCode >= 400 ? res.statusCode : 500);
  res.status(statusCode).json({
    message: error.message || 'Server error',
  });
});

const server = http.createServer(app);
const io = new SocketServer(server, {
  cors: {
    origin: allowedClientOrigins,
    credentials: true,
  },
  transports: ['websocket', 'polling'],
});

const collaborationDocs = new Map();

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token;
    if (!token || !process.env.JWT_SECRET) return next(new Error('Authentication required'));
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.id).select('name email role');
    if (!user || !user.isActive) return next(new Error('Authentication required'));
    socket.data.user = user;
    next();
  } catch {
    next(new Error('Authentication failed'));
  }
});

io.on('connection', (socket) => {
  socket.on('workbook:join', async ({ workbookId } = {}) => {
    if (typeof workbookId !== 'string' || !/^[0-9a-fA-F]{24}$/.test(workbookId)) {
      socket.emit('workbook:error', { message: 'Invalid workbook ID' });
      return;
    }
    let authorized = false;
    if (/^[0-9a-fA-F]{24}$/.test(workbookId)) {
      const workbook = await Workbook.findById(workbookId).lean();
      if (workbook) {
        const userId = socket.data.user._id.toString();
        const owner = workbook.ownerId.toString() === userId;
        const collaborator = (workbook.collaborators || []).find((item) => item.userId.toString() === userId);
        authorized = owner || Boolean(collaborator);
      } else {
        const customTable = await SchoolCustomTable.findById(workbookId).lean();
        authorized = Boolean(customTable) &&
          ['admin', 'superadmin'].includes(socket.data.user.role);
      }
    }
    if (!authorized) {
      socket.emit('workbook:error', { message: 'You do not have workbook access' });
      return;
    }
    socket.join(`workbook:${workbookId}`);
    if (!collaborationDocs.has(workbookId)) collaborationDocs.set(workbookId, new Y.Doc());
    const doc = collaborationDocs.get(workbookId);
    socket.emit('yjs:sync', Array.from(Y.encodeStateAsUpdate(doc)));
  });

  socket.on('yjs:update', ({ workbookId, update } = {}) => {
    if (typeof workbookId !== 'string' || !Array.isArray(update)) return;
    const doc = collaborationDocs.get(workbookId);
    if (!doc) return;
    Y.applyUpdate(doc, Uint8Array.from(update));
    socket.to(`workbook:${workbookId}`).emit('yjs:update', { workbookId, update });
  });

  socket.on('presence:cursor', ({ workbookId, cell, sheetId } = {}) => {
    if (typeof workbookId !== 'string') return;
    socket.to(`workbook:${workbookId}`).emit('presence:cursor', {
      workbookId,
      sheetId,
      cell,
      user: {
        id: socket.data.user._id,
        name: socket.data.user.name,
      },
    });
  });

  socket.on('disconnect', () => {});
});

server.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close(() => {
    process.exit();
  });
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
