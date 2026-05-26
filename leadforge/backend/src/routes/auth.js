const router  = require('express').Router();
const bcrypt  = require('bcryptjs');
const jwt     = require('jsonwebtoken');
const { v4: uuidv4 } = require('uuid');
const { query, withTransaction } = require('../db/pool');
const { authenticate } = require('../middleware/auth');

const signToken = (userId) =>
  jwt.sign({ userId }, process.env.JWT_SECRET, { expiresIn: process.env.JWT_EXPIRES_IN || '7d' });

// POST /api/auth/login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });

    const { rows } = await query(
      `SELECT u.*, p.name AS plan_name, p.leads_per_run, p.runs_per_month, p.ai_model, p.token_budget_month,
              n.slug AS niche_slug, n.label AS niche_label, n.icon AS niche_icon,
              n.accent_color, n.is_gov_mode, n.prompt_context, n.target_types
       FROM users u
       LEFT JOIN plans p ON p.id = u.plan_id
       LEFT JOIN niches n ON n.id = u.niche_id
       WHERE u.email = $1 AND u.is_active = true`,
      [email.toLowerCase().trim()]
    );

    if (!rows.length) return res.status(401).json({ error: 'Invalid credentials' });
    const user = rows[0];

    const match = await bcrypt.compare(password, user.password_hash);
    if (!match) return res.status(401).json({ error: 'Invalid credentials' });

    // Update last login
    await query('UPDATE users SET last_login=NOW() WHERE id=$1', [user.id]);

    const token = signToken(user.id);

    const { password_hash, ...safe } = user;
    res.json({ token, user: safe });
  } catch (err) {
    console.error('Login error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/register
router.post('/register', async (req, res) => {
  try {
    const { email, password, firstName, lastName, companyName, nicheSlug, planName } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });

    const exists = await query('SELECT id FROM users WHERE email=$1', [email.toLowerCase()]);
    if (exists.rows.length) return res.status(409).json({ error: 'Email already registered' });

    const hash = await bcrypt.hash(password, parseInt(process.env.BCRYPT_ROUNDS || '10'));

    const { rows: planRows }  = await query('SELECT id FROM plans  WHERE name=$1',  [planName  || 'starter']);
    const { rows: nicheRows } = await query('SELECT id FROM niches WHERE slug=$1',   [nicheSlug || 'ai_consulting']);

    const { rows } = await query(`
      INSERT INTO users (email, password_hash, first_name, last_name, company_name, plan_id, niche_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id, email, first_name, last_name, company_name, role, created_at
    `, [email.toLowerCase(), hash, firstName, lastName, companyName, planRows[0]?.id, nicheRows[0]?.id]);

    const token = signToken(rows[0].id);
    res.status(201).json({ token, user: rows[0] });
  } catch (err) {
    console.error('Register error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/auth/me
router.get('/me', authenticate, async (req, res) => {
  res.json({ user: req.user });
});

// PATCH /api/auth/me — update profile (niche, name, company)
router.patch('/me', authenticate, async (req, res) => {
  try {
    const { niche_slug, first_name, last_name, company_name } = req.body;

    let nicheId = req.user.niche_id;
    if (niche_slug) {
      const { rows } = await query('SELECT id FROM niches WHERE slug=$1 AND is_active=true', [niche_slug]);
      if (!rows.length) return res.status(400).json({ error: 'Unknown niche slug' });
      nicheId = rows[0].id;
    }

    await query(`
      UPDATE users SET
        niche_id    = $1,
        first_name  = COALESCE($2, first_name),
        last_name   = COALESCE($3, last_name),
        company_name= COALESCE($4, company_name),
        updated_at  = NOW()
      WHERE id = $5
    `, [nicheId, first_name || null, last_name || null, company_name || null, req.user.id]);

    // Return full refreshed user (same join as login)
    const { rows } = await query(
      `SELECT u.*, p.name AS plan_name, p.leads_per_run, p.runs_per_month, p.ai_model, p.token_budget_month,
              n.slug AS niche_slug, n.label AS niche_label, n.icon AS niche_icon,
              n.accent_color, n.is_gov_mode, n.prompt_context, n.target_types
       FROM users u
       LEFT JOIN plans p ON p.id = u.plan_id
       LEFT JOIN niches n ON n.id = u.niche_id
       WHERE u.id = $1`,
      [req.user.id]
    );
    const { password_hash, ...safe } = rows[0];
    res.json({ user: safe });
  } catch (err) {
    console.error('Profile update error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// POST /api/auth/logout
router.post('/logout', authenticate, (req, res) => {
  res.json({ message: 'Logged out' });
});

module.exports = router;
