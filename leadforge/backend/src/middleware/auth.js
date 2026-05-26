const jwt = require('jsonwebtoken');
const { query } = require('../db/pool');

const authenticate = async (req, res, next) => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      return res.status(401).json({ error: 'No token provided' });
    }
    const token = authHeader.slice(7);
    const decoded = jwt.verify(token, process.env.JWT_SECRET);

    // Verify user still exists and is active
    const { rows } = await query(
      `SELECT u.id, u.email, u.first_name, u.last_name, u.company_name, u.role,
              u.plan_id, u.niche_id, u.is_active,
              p.name AS plan_name, p.leads_per_run, p.runs_per_month, p.ai_model,
              n.slug AS niche_slug, n.label AS niche_label, n.accent_color, n.is_gov_mode
       FROM users u
       LEFT JOIN plans p ON p.id = u.plan_id
       LEFT JOIN niches n ON n.id = u.niche_id
       WHERE u.id = $1 AND u.is_active = true`,
      [decoded.userId]
    );

    if (!rows.length) return res.status(401).json({ error: 'User not found or inactive' });
    req.user = rows[0];
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') return res.status(401).json({ error: 'Token expired' });
    return res.status(401).json({ error: 'Invalid token' });
  }
};

const requireAdmin = (req, res, next) => {
  if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Admin access required' });
  next();
};

module.exports = { authenticate, requireAdmin };
