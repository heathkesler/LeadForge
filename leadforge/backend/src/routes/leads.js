const router = require('express').Router();
const { v4: uuidv4 } = require('uuid');
const { query, withTransaction } = require('../db/pool');
const { authenticate } = require('../middleware/auth');

// All routes require auth
router.use(authenticate);

// ── GET /api/leads  — list user's leads with filters ─────────────────────────
router.get('/', async (req, res) => {
  try {
    const { status, priority, search, sort = 'score', order = 'desc', limit = 50, offset = 0 } = req.query;
    const userId = req.user.id;

    let whereClause = 'WHERE l.user_id=$1 AND l.archived_at IS NULL';
    const params = [userId];
    let p = 2;

    if (status)   { whereClause += ` AND l.status=$${p++}`;   params.push(status); }
    if (priority) { whereClause += ` AND l.priority=$${p++}`; params.push(priority); }
    if (search)   {
      whereClause += ` AND (l.company_name ILIKE $${p} OR l.contact_name ILIKE $${p} OR l.industry ILIKE $${p})`;
      params.push(`%${search}%`); p++;
    }

    const validSorts  = ['score','estimated_value','saved_at','company_name','status'];
    const validOrders = ['asc','desc'];
    const sortCol  = validSorts.includes(sort)   ? sort  : 'score';
    const orderDir = validOrders.includes(order) ? order : 'desc';

    const { rows } = await query(`
      SELECT l.*, n.label AS niche_label, n.icon AS niche_icon, n.accent_color
      FROM leads l
      LEFT JOIN niches n ON n.id = l.niche_id
      ${whereClause}
      ORDER BY l.${sortCol} ${orderDir}
      LIMIT $${p} OFFSET $${p+1}
    `, [...params, parseInt(limit), parseInt(offset)]);

    const { rows: countRows } = await query(
      `SELECT COUNT(*) FROM leads l ${whereClause}`,
      params.slice(0, p - 1)
    );

    res.json({ leads: rows, total: parseInt(countRows[0].count), limit: parseInt(limit), offset: parseInt(offset) });
  } catch (err) {
    console.error('List leads error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET /api/leads/pipeline  — grouped by status ──────────────────────────────
router.get('/pipeline', async (req, res) => {
  try {
    const { rows: stages } = await query(
      'SELECT * FROM pipeline_stages WHERE user_id=$1 ORDER BY position',
      [req.user.id]
    );
    const { rows: leads } = await query(
      `SELECT id, company_name, contact_name, contact_title, status, priority, score,
              estimated_value, industry, location, saved_at, next_action
       FROM leads WHERE user_id=$1 AND archived_at IS NULL ORDER BY score DESC`,
      [req.user.id]
    );
    const { rows: summary } = await query(
      'SELECT * FROM v_pipeline_summary WHERE user_id=$1',
      [req.user.id]
    );

    res.json({ stages, leads, summary });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── GET /api/leads/:id ────────────────────────────────────────────────────────
router.get('/:id', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT l.*, n.label AS niche_label, n.accent_color,
              a.title AS last_activity, a.created_at AS last_activity_at
       FROM leads l
       LEFT JOIN niches n ON n.id = l.niche_id
       LEFT JOIN activities a ON a.lead_id = l.id
       WHERE l.id=$1 AND l.user_id=$2
       ORDER BY a.created_at DESC LIMIT 1`,
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Lead not found' });
    res.json({ lead: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── POST /api/leads  — save a lead ───────────────────────────────────────────
router.post('/', async (req, res) => {
  try {
    const {
      company_name, contact_name, contact_title, email, phone, website,
      location, company_size, industry, score, status, priority, estimated_value,
      pain_points, next_action, qualification_notes, ai_summary, raw_data,
      solicitation_number, naics_code, set_aside, due_date, agency_name, contract_vehicle,
      run_id, source = 'ai',
    } = req.body;

    const { rows: nicheRows } = await query('SELECT id FROM niches WHERE slug=$1', [req.user.niche_slug]);
    const nicheId = nicheRows[0]?.id || req.user.niche_id;

    const { rows } = await query(`
      INSERT INTO leads (
        user_id, run_id, niche_id,
        company_name, contact_name, contact_title, email, phone, website,
        location, company_size, industry, score, status, priority, estimated_value,
        pain_points, next_action, qualification_notes, ai_summary, raw_data,
        solicitation_number, naics_code, set_aside, due_date, agency_name, contract_vehicle, source
      ) VALUES (
        $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28
      ) RETURNING *
    `, [
      req.user.id, run_id, nicheId,
      company_name, contact_name, contact_title, email, phone, website,
      location, company_size, industry, score || 70, status || 'new', priority || 'warm',
      estimated_value, pain_points, next_action, qualification_notes, ai_summary,
      JSON.stringify(raw_data || {}),
      solicitation_number, naics_code, set_aside, due_date, agency_name, contract_vehicle, source,
    ]);

    // Log activity
    await query(`INSERT INTO activities (user_id, lead_id, type, title) VALUES ($1,$2,'lead_saved',$3)`,
      [req.user.id, rows[0].id, `Lead saved: ${company_name || agency_name}`]);

    res.status(201).json({ lead: rows[0] });
  } catch (err) {
    console.error('Save lead error:', err);
    res.status(500).json({ error: 'Server error' });
  }
});

// ── PATCH /api/leads/:id  — update status/notes ───────────────────────────────
router.patch('/:id', async (req, res) => {
  try {
    const allowed = ['status','priority','score','next_action','qualification_notes','estimated_value','contact_name','contact_title','email','phone'];
    const updates = [];
    const params  = [];
    let p = 1;

    for (const [key, val] of Object.entries(req.body)) {
      if (allowed.includes(key)) { updates.push(`${key}=$${p++}`); params.push(val); }
    }
    if (!updates.length) return res.status(400).json({ error: 'No valid fields to update' });

    params.push(req.params.id, req.user.id);
    const { rows } = await query(
      `UPDATE leads SET ${updates.join(',')} WHERE id=$${p} AND user_id=$${p+1} RETURNING *`,
      params
    );
    if (!rows.length) return res.status(404).json({ error: 'Lead not found' });

    // Log status change
    if (req.body.status) {
      await query(`INSERT INTO activities (user_id, lead_id, type, title) VALUES ($1,$2,'status_change',$3)`,
        [req.user.id, req.params.id, `Status → ${req.body.status}`]);
    }

    res.json({ lead: rows[0] });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── DELETE /api/leads/:id  — soft archive ─────────────────────────────────────
router.delete('/:id', async (req, res) => {
  try {
    await query(
      'UPDATE leads SET archived_at=NOW() WHERE id=$1 AND user_id=$2',
      [req.params.id, req.user.id]
    );
    res.json({ message: 'Lead archived' });
  } catch (err) {
    res.status(500).json({ error: 'Server error' });
  }
});

// ── POST /api/leads/:id/outreach  — AI outreach drafts ───────────────────────
router.post('/:id/outreach', async (req, res) => {
  try {
    const { rows } = await query(
      `SELECT l.*, n.label AS niche_label, n.prompt_context
       FROM leads l
       LEFT JOIN niches n ON n.id = l.niche_id
       WHERE l.id=$1 AND l.user_id=$2`,
      [req.params.id, req.user.id]
    );
    if (!rows.length) return res.status(404).json({ error: 'Lead not found' });

    const model = req.user.ai_model || 'claude-sonnet-4-20250514';
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 2048,
        system: 'You are a B2B sales outreach specialist. Always return valid JSON only. No markdown fences, no explanation.',
        messages: [{ role: 'user', content: buildOutreachPrompt(rows[0], req.user) }],
      }),
    });

    const data = await response.json();
    if (!response.ok) throw new Error(data.error?.message || `API error ${response.status}`);

    const rawText = data.content?.find(b => b.type === 'text')?.text || '{}';
    let outreach = {};
    try { outreach = JSON.parse(rawText.replace(/```json|```/g, '').trim()); } catch (_) {}

    res.json({ outreach });
  } catch (err) {
    console.error('Outreach error:', err);
    res.status(500).json({ error: err.message || 'Outreach generation failed' });
  }
});

function buildOutreachPrompt(lead, user) {
  const pains = Array.isArray(lead.pain_points)
    ? lead.pain_points.join('; ')
    : (lead.pain_points || lead.ai_summary || 'efficiency and growth');

  return `Generate personalized B2B outreach for this lead.

SELLER: ${user.first_name} ${user.last_name}${user.company_name ? ', ' + user.company_name : ''}
SELLER NICHE: ${lead.niche_label}${lead.prompt_context ? ' — ' + lead.prompt_context : ''}

LEAD:
Company: ${lead.company_name}
Contact: ${lead.contact_name || 'Decision Maker'}${lead.contact_title ? ' (' + lead.contact_title + ')' : ''}
Industry: ${lead.industry || lead.niche_label}
Location: ${lead.location || 'USA'}
Pain point: ${pains}
Est. value: ${lead.estimated_value ? '$' + Number(lead.estimated_value).toLocaleString() : 'TBD'}

Return JSON with this exact shape:
{
  "email": {
    "subject": "subject line under 55 chars, specific not salesy",
    "body": "3-4 paragraph cold email. Personalized opener referencing their specific pain. Brief pitch. Soft CTA. Sign off as ${user.first_name}. No fluff."
  },
  "linkedin": {
    "message": "LinkedIn connection request under 280 chars. Mention specific pain point. Friendly not pitchy."
  },
  "followups": [
    { "day": 3,  "channel": "Email",    "subject": "follow-up subject", "message": "short 2-3 sentence follow-up, new angle" },
    { "day": 7,  "channel": "LinkedIn", "subject": "",                  "message": "brief value-add message, 2 sentences" },
    { "day": 14, "channel": "Email",    "subject": "Last note...",       "message": "final breakup email, low-pressure, leave door open" }
  ]
}`;
}

module.exports = router;
