const router = require('express').Router();
const { authenticate, requireAdmin } = require('../middleware/auth');
const { query } = require('../db/pool');

router.use(authenticate);

// GET /api/dashboard  — summary stats for current user
router.get('/dashboard', async (req, res) => {
  try {
    const uid = req.user.id;

    const [leadsStats, pipelineStats, recentLeads, recentActivity, usageRow] = await Promise.all([
      query(`SELECT
               COUNT(*)                                           AS total_leads,
               COUNT(*) FILTER (WHERE priority='hot')            AS hot_leads,
               COUNT(*) FILTER (WHERE status='qualified')        AS qualified,
               COUNT(*) FILTER (WHERE status='proposal')         AS proposals,
               COUNT(*) FILTER (WHERE status='won')              AS won,
               COALESCE(SUM(estimated_value),0)                  AS total_pipeline_value,
               COALESCE(AVG(score),0)::NUMERIC(5,1)              AS avg_score
             FROM leads WHERE user_id=$1 AND archived_at IS NULL`, [uid]),

      query(`SELECT status, COUNT(*) AS cnt, COALESCE(SUM(estimated_value),0) AS value
             FROM leads WHERE user_id=$1 AND archived_at IS NULL
             GROUP BY status ORDER BY cnt DESC`, [uid]),

      query(`SELECT id, company_name, contact_name, contact_title, score, status, priority,
                    estimated_value, industry, location, saved_at
             FROM leads WHERE user_id=$1 AND archived_at IS NULL
             ORDER BY saved_at DESC LIMIT 5`, [uid]),

      query(`SELECT type, title, body, created_at FROM activities
             WHERE user_id=$1 ORDER BY created_at DESC LIMIT 8`, [uid]),

      query(`SELECT runs_used, tokens_used, cost_usd FROM usage_ledger
             WHERE user_id=$1 AND period_start=DATE_TRUNC('month',NOW())::DATE`, [uid]),
    ]);

    res.json({
      stats:         leadsStats.rows[0],
      pipeline:      pipelineStats.rows,
      recentLeads:   recentLeads.rows,
      recentActivity:recentActivity.rows,
      usage:         usageRow.rows[0] || { runs_used: 0, tokens_used: 0, cost_usd: 0 },
      plan: {
        name:          req.user.plan_name,
        leads_per_run: req.user.leads_per_run,
        runs_per_month:req.user.runs_per_month,
      },
    });
  } catch (err) {
    console.error('Dashboard error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/niches  — all active niches
router.get('/niches', async (req, res) => {
  try {
    const { rows } = await query('SELECT * FROM niches WHERE is_active=true ORDER BY category, label');
    res.json({ niches: rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/plans  — all active plans
router.get('/plans', async (req, res) => {
  try {
    const { rows } = await query('SELECT * FROM plans WHERE is_active=true ORDER BY price_monthly');
    res.json({ plans: rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/activities  — activity log
router.get('/activities', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT a.*, l.company_name FROM activities a
       LEFT JOIN leads l ON l.id=a.lead_id
       WHERE a.user_id=$1 ORDER BY a.created_at DESC LIMIT 50`,
      [req.user.id]
    );
    res.json({ activities: rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── ADMIN routes ──────────────────────────────────────────────────────────────
// GET /api/admin/users
router.get('/admin/users', requireAdmin, async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT u.id, u.email, u.first_name, u.last_name, u.company_name, u.role,
             u.is_active, u.last_login, u.created_at,
             p.name AS plan_name, p.price_monthly,
             n.label AS niche_label, n.icon AS niche_icon,
             COALESCE(ul.runs_used,0) AS runs_this_month,
             COALESCE(ul.cost_usd,0)  AS cost_this_month
      FROM users u
      LEFT JOIN plans p ON p.id=u.plan_id
      LEFT JOIN niches n ON n.id=u.niche_id
      LEFT JOIN usage_ledger ul ON ul.user_id=u.id AND ul.period_start=DATE_TRUNC('month',NOW())::DATE
      ORDER BY u.created_at DESC
    `);
    res.json({ users: rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// GET /api/admin/mrr  — revenue summary
router.get('/admin/mrr', requireAdmin, async (req, res) => {
  try {
    const { rows } = await query(`
      SELECT p.name, p.price_monthly, p.gross_margin_pct,
             COUNT(u.id) AS user_count,
             COUNT(u.id) * p.price_monthly AS mrr,
             COUNT(u.id) * p.price_monthly * (p.gross_margin_pct/100) AS gross_profit
      FROM plans p
      LEFT JOIN users u ON u.plan_id=p.id AND u.is_active=true
      GROUP BY p.id ORDER BY p.price_monthly
    `);
    res.json({ plans: rows });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
