const { query } = require('../db/pool');
const { v4: uuidv4 } = require('uuid');

// ── TOKEN COST ESTIMATES (USD per 1K tokens) ──────────────────────────────────
const MODEL_COSTS = {
  'claude-haiku-3':           { input: 0.00025, output: 0.00125 },
  'claude-sonnet-4-20250514': { input: 0.003,   output: 0.015   },
  'claude-opus-4-5':          { input: 0.015,   output: 0.075   },
};

// ── AI GENERATION SERVICE ─────────────────────────────────────────────────────
async function generateLeads({ user, niche, filters, count }) {
  const model    = user.ai_model || 'claude-sonnet-4-20250514';
  const isGov    = !!(filters.isGov || niche.is_gov_mode);
  const runId    = uuidv4();

  // Create a run record
  await query(`
    INSERT INTO lead_runs (id, user_id, niche_id, source, filters, leads_requested, status)
    VALUES ($1,$2,$3,'ai',$4,$5,'pending')
  `, [runId, user.id, user.niche_id, JSON.stringify(filters), count]);

  const prompt = buildPrompt({ niche, filters, count, isGov });
  const startMs = Date.now();

  let rawText = '';
  let inputTokens = 0, outputTokens = 0;

  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method:  'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model,
        max_tokens: 4096,
        system: 'You are a professional B2B lead generation AI. Always return valid JSON arrays only. No markdown, no explanation, no preamble.',
        messages: [{ role: 'user', content: prompt }],
      }),
    });

    const data = await response.json();
    rawText      = data.content?.find(b => b.type === 'text')?.text || '[]';
    inputTokens  = data.usage?.input_tokens  || 0;
    outputTokens = data.usage?.output_tokens || 0;

    const costs = MODEL_COSTS[model] || MODEL_COSTS['claude-sonnet-4-20250514'];
    const costUsd = (inputTokens / 1000 * costs.input) + (outputTokens / 1000 * costs.output);
    const durationMs = Date.now() - startMs;

    let leads = [];
    try {
      leads = JSON.parse(rawText.replace(/```json|```/g, '').trim());
      if (!Array.isArray(leads)) leads = [];
    } catch (_) { leads = []; }

    // Update run record
    await query(`
      UPDATE lead_runs
      SET leads_returned=$1, tokens_used=$2, cost_usd=$3, status='complete', duration_ms=$4
      WHERE id=$5
    `, [leads.length, inputTokens + outputTokens, costUsd, durationMs, runId]);

    // Update usage ledger
    await query(`
      INSERT INTO usage_ledger (user_id, period_start, runs_used, tokens_used, cost_usd)
      VALUES ($1, DATE_TRUNC('month', NOW())::DATE, 1, $2, $3)
      ON CONFLICT (user_id, period_start) DO UPDATE
      SET runs_used   = usage_ledger.runs_used   + 1,
          tokens_used = usage_ledger.tokens_used + EXCLUDED.tokens_used,
          cost_usd    = usage_ledger.cost_usd    + EXCLUDED.cost_usd,
          updated_at  = NOW()
    `, [user.id, inputTokens + outputTokens, costUsd]);

    return { runId, leads, tokensUsed: inputTokens + outputTokens, costUsd };

  } catch (err) {
    await query(`UPDATE lead_runs SET status='failed', error_message=$1 WHERE id=$2`, [err.message, runId]);
    throw err;
  }
}

function buildPrompt({ niche, filters, count, isGov }) {
  if (isGov) {
    return `Generate ${count} realistic government contract solicitation opportunities specifically for ${niche.label} services and capabilities.

Niche context: ${niche.prompt_context || ''}
Agency focus: ${filters.agencyType || 'Federal (DoD, VA, HHS, DHS, civilian mix)'}
Set-aside: ${filters.setAside || 'Mix of 8(a), SDVOSB, WOSB, Full & Open'}
NAICS codes: ${filters.naicsCode || 'relevant codes for ' + niche.label}
Value range: ${filters.valueMin ? `$${filters.valueMin} - $${filters.valueMax}` : '$100K - $50M'}
Keywords: ${filters.keywords || niche.label + ' services, modernization, operations'}

Each opportunity MUST be specifically relevant to ${niche.label} — the agency's procurement need should directly match what a ${niche.label} firm would deliver. Vary the agencies, set-asides, and contract vehicles realistically.

Return a JSON array. Each object must have:
{ "company": "agency name", "type": "agency type e.g. DoD / Civilian Federal",
  "location": "agency location", "budget": "estimated contract value",
  "score": 85, "status": "Hot",
  "contact": "Contracting Officer or Program Office",
  "painPoint": "specific procurement need that a ${niche.label} firm would address",
  "nextAction": "recommended pursuit action",
  "solicitationNumber": "realistic format e.g. W912HQ-26-R-0045",
  "naicsCode": "6-digit NAICS code relevant to ${niche.label}",
  "setAside": "set-aside type", "dueDate": "realistic future date",
  "vehicle": "FFP/IDIQ/T&M/BPA/SBIR",
  "reason": "one sentence why this is a strong pursuit for a ${niche.label} firm" }`;
  }

  return `Generate ${count} high-quality B2B leads for the ${niche.label} industry.

Target type: ${filters.targetType || niche.target_types?.[0] || 'Mid-Market Company'}
Location: ${filters.location || 'United States (nationwide)'}
Budget range: ${filters.budget || 'any'}
Company size: ${filters.companySize || 'any'}
Keywords/signals: ${filters.keywords || 'digital transformation, cost reduction, efficiency'}
Context: ${niche.prompt_context || ''}

Return a JSON array. Each object must have:
{ "company": "company name", "type": "specific company type",
  "location": "City, State", "size": "employee count range",
  "budget": "estimated deal value e.g. $85,000",
  "score": 85, "status": "Hot",
  "contact": "decision maker title",
  "painPoint": "specific pain point for ${niche.label}",
  "nextAction": "specific recommended first outreach step",
  "reason": "one sentence why this is a qualified lead" }

Be specific, diverse, realistic. Vary the score distribution. No generic names.`;
}

// ── SAM.GOV SERVICE ───────────────────────────────────────────────────────────
async function fetchSAMOpportunities({ apiKey, filters, count, user }) {
  const today = new Date();
  const from  = new Date(today - 90 * 86400000);
  const fmt   = d => `${String(d.getMonth()+1).padStart(2,'0')}/${String(d.getDate()).padStart(2,'0')}/${d.getFullYear()}`;

  const SET_ASIDE_CODES = {
    '8(a)': 'SBA', 'SDVOSB': 'SDVOSBC', 'WOSB': 'WOSB',
    'HUBZone': 'HZC', 'Small Business': 'SBP',
  };

  const params = new URLSearchParams({
    api_key:    apiKey,
    limit:      String(count || 10),
    ptype:      'o',
    postedFrom: fmt(from),
    postedTo:   fmt(today),
    ...(filters.naicsCode && { naicsCode: filters.naicsCode }),
    ...(filters.setAside && filters.setAside !== 'Any' && SET_ASIDE_CODES[filters.setAside]
        ? { typeOfSetAside: SET_ASIDE_CODES[filters.setAside] } : {}),
  });

  const res = await fetch(`${process.env.SAM_BASE_URL || 'https://api.sam.gov/prod/opportunities/v2/search'}?${params}`, {
    headers: { Accept: 'application/json' },
  });

  if (!res.ok) throw new Error(`SAM.gov ${res.status}: ${await res.text()}`);
  const json = await res.json();

  const runId = uuidv4();
  await query(`
    INSERT INTO lead_runs (id, user_id, niche_id, source, filters, leads_requested, leads_returned, status)
    VALUES ($1,$2,$3,'samgov',$4,$5,$6,'complete')
  `, [runId, user.id, user.niche_id, JSON.stringify(filters), count, (json.opportunitiesData || []).length]);

  const leads = (json.opportunitiesData || []).map(r => ({
    company:   r.fullParentPathName?.split('.')?.pop()?.trim() || 'Federal Agency',
    type:      r.type || 'Solicitation',
    location:  r.officeAddress ? `${r.officeAddress.city}, ${r.officeAddress.state}` : 'Washington, DC',
    budget:    r.award?.amount ? `$${Number(r.award.amount).toLocaleString()}` : 'TBD',
    score:     Math.floor(65 + Math.random() * 30),
    status:    'Warm',
    contact:   'Contracting Officer',
    painPoint: r.title || 'See solicitation details',
    nextAction:'Review and assess bid/no-bid',
    solicitationNumber: r.solicitationNumber || r.noticeId?.slice(0, 12),
    naicsCode: r.naicsCode,
    setAside:  r.typeOfSetAsideDescription || 'Full & Open',
    dueDate:   r.responseDeadLine ? new Date(r.responseDeadLine).toLocaleDateString() : 'See notice',
    vehicle:   r.baseType || r.type,
    uiLink:    r.uiLink || `https://sam.gov/opp/${r.noticeId}/view`,
    reason:    `Active solicitation posted ${new Date(r.postedDate).toLocaleDateString()}`,
    isSAM:     true,
  }));

  return { runId, leads };
}

// ── USAGE CHECK ───────────────────────────────────────────────────────────────
async function checkUsageLimit(userId, planRunsPerMonth) {
  const { rows } = await query(`
    SELECT COALESCE(SUM(runs_used),0) AS runs_used
    FROM usage_ledger
    WHERE user_id=$1 AND period_start=DATE_TRUNC('month', NOW())::DATE
  `, [userId]);
  const used = parseInt(rows[0]?.runs_used || 0);
  return { used, limit: planRunsPerMonth, remaining: planRunsPerMonth - used, ok: used < planRunsPerMonth };
}

module.exports = { generateLeads, fetchSAMOpportunities, checkUsageLimit };
