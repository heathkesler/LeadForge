const router = require('express').Router();
const { authenticate } = require('../middleware/auth');
const { generateLeads, fetchSAMOpportunities, checkUsageLimit } = require('../services/ai');
const { query } = require('../db/pool');

router.use(authenticate);

// POST /api/generate
router.post('/', async (req, res) => {
  try {
    const user = req.user;

    // 1. Check plan usage limit
    const usage = await checkUsageLimit(user.id, user.runs_per_month || 10);
    if (!usage.ok) {
      return res.status(429).json({
        error: 'Monthly run limit reached',
        used: usage.used,
        limit: usage.limit,
        upgradeUrl: '/pricing',
      });
    }

    const count  = Math.min(parseInt(req.body.count || 5), user.leads_per_run || 5);
    const source = req.body.source || 'ai'; // 'ai' | 'samgov'

    // 2. Get niche details
    const { rows: nicheRows } = await query(
      'SELECT * FROM niches WHERE id=$1', [user.niche_id]
    );
    const niche = nicheRows[0];
    if (!niche) return res.status(400).json({ error: 'User has no niche assigned' });

    // 3. Generate
    let result;
    const filters = req.body.filters || {};
    if (source === 'samgov' && (filters.isGov || niche.is_gov_mode)) {
      const samKey = req.body.samApiKey || process.env.SAM_API_KEY;
      if (!samKey) return res.status(400).json({ error: 'SAM.gov API key required' });
      result = await fetchSAMOpportunities({ apiKey: samKey, filters, count, user });
    } else {
      result = await generateLeads({ user, niche, filters, count });
    }

    // 4. Return with updated usage
    const updatedUsage = await checkUsageLimit(user.id, user.runs_per_month);
    res.json({
      runId:     result.runId,
      leads:     result.leads,
      count:     result.leads.length,
      source:    source,
      usage: { used: updatedUsage.used, limit: updatedUsage.limit, remaining: updatedUsage.remaining },
      ...(result.tokensUsed && { tokensUsed: result.tokensUsed, costUsd: result.costUsd }),
    });

  } catch (err) {
    console.error('Generate error:', err);
    res.status(500).json({ error: err.message || 'Generation failed' });
  }
});

// GET /api/generate/usage  — current month usage
router.get('/usage', async (req, res) => {
  try {
    const usage = await checkUsageLimit(req.user.id, req.user.runs_per_month);
    const { rows: history } = await query(
      `SELECT id, source, leads_returned, tokens_used, cost_usd, status, created_at
       FROM lead_runs WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`,
      [req.user.id]
    );
    res.json({ usage, history });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

module.exports = router;
