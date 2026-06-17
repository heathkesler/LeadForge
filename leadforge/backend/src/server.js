require('dotenv').config();
const express    = require('express');
const cors       = require('cors');
const helmet     = require('helmet');
const morgan     = require('morgan');
const rateLimit  = require('express-rate-limit');
const { runBillingMigration } = require('./db/billing-migrate');

const app = express();

// ── MIDDLEWARE ────────────────────────────────────────────────────────────────
app.use(helmet());
app.use(cors({
  origin: process.env.FRONTEND_URL === '*' ? true : (process.env.FRONTEND_URL || 'http://localhost:3000'),
  credentials: true,
}));

// Stripe webhook needs the raw body BEFORE express.json() parses it.
// Capture raw body for /api/billing/webhook only.
app.use((req, res, next) => {
  if (req.originalUrl === '/api/billing/webhook') {
    let buf = [];
    req.on('data', chunk => buf.push(chunk));
    req.on('end',  ()    => { req.rawBody = Buffer.concat(buf); next(); });
  } else {
    express.json({ limit: '2mb' })(req, res, next);
  }
});

app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000'),
  max:      parseInt(process.env.RATE_LIMIT_MAX || '100'),
  standardHeaders: true,
  legacyHeaders:   false,
  message: { error: 'Too many requests, please try again later.' },
});
app.use('/api/', limiter);

// Stricter limit on AI generation endpoint
const genLimiter = rateLimit({ windowMs: 60000, max: 10, message: { error: 'Generation rate limit hit' } });
app.use('/api/generate', genLimiter);

// ── ROUTES ────────────────────────────────────────────────────────────────────
app.use('/api/auth',     require('./routes/auth'));
app.use('/api/leads',    require('./routes/leads'));
app.use('/api/generate', require('./routes/generate'));
app.use('/api/billing',  require('./routes/billing'));
app.use('/api',          require('./routes/misc'));

// Health check
app.get('/health', (req, res) => res.json({ status: 'ok', timestamp: new Date().toISOString() }));

// 404
app.use((req, res) => res.status(404).json({ error: `Route ${req.method} ${req.path} not found` }));

// Global error handler
app.use((err, req, res, next) => {
  console.error('Unhandled error:', err);
  res.status(500).json({ error: 'Internal server error' });
});

// ── START ─────────────────────────────────────────────────────────────────────
const PORT = process.env.PORT || 3001;

async function start() {
  await runBillingMigration();
  app.listen(PORT, () => {
    console.log(`\n⚡ LeadForge AI Backend running on http://localhost:${PORT}`);
    console.log(`   Environment: ${process.env.NODE_ENV || 'development'}`);
    console.log(`   DB: ${process.env.DB_HOST || 'localhost'}:${process.env.DB_PORT || 5432}/${process.env.DB_NAME || 'leadforge'}\n`);
  });
}

start().catch(err => { console.error('Startup failed:', err); process.exit(1); });

module.exports = app;
