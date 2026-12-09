require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const path = require('node:path');
const connectDB = require('./config/db');
const authRoutes = require('./routes/authRoutes');
const courseRoutes = require('./routes/courseRoutes');
const enrollmentRoutes = require('./routes/enrollmentRoutes');
const adminRoutes = require('./routes/adminRoutes');
const aiRoutes = require('./routes/aiRoutes');
const paymentRoutes = require('./routes/paymentRoutes');
const learningToolsRoutes = require('./routes/learningToolsRoutes');
const { stopCopilotClient } = require('./controllers/aiController');

const app = express();
const PORT = process.env.PORT || 5000;

connectDB();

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
    origin: process.env.CLIENT_URL || 'http://localhost:5173',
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

const server = app.listen(PORT, () => {
  console.log(`Server running on port ${PORT}`);
});

let shuttingDown = false;
const shutdown = () => {
  if (shuttingDown) return;
  shuttingDown = true;
  server.close(() => {
    stopCopilotClient().catch((error) => {
      console.error(`Copilot runtime shutdown failed: ${error.name || 'Error'}`);
      process.exitCode = 1;
    });
  });
};

process.once('SIGINT', shutdown);
process.once('SIGTERM', shutdown);
