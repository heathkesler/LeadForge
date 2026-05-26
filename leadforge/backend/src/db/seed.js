const bcrypt = require('bcryptjs');
const { v4: uuidv4 } = require('uuid');
const { pool, withTransaction } = require('./pool');
require('dotenv').config({ path: require('path').join(__dirname, '../../.env') });

// ── SEED DATA ────────────────────────────────────────────────────────────────

const PLANS = [
  { name: 'starter',      display_name: 'Starter',      price_monthly: 29.00,  price_annual: 278.40,  leads_per_run: 5,   runs_per_month: 10,  token_budget_month: 50000,   ai_model: 'claude-haiku-3',           gross_margin_pct: 93.00, features: JSON.stringify(['5 leads/run','10 runs/month','Basic scoring','CSV export']) },
  { name: 'growth',       display_name: 'Growth',       price_monthly: 99.00,  price_annual: 950.40,  leads_per_run: 20,  runs_per_month: 50,  token_budget_month: 300000,  ai_model: 'claude-sonnet-4-20250514', gross_margin_pct: 97.00, features: JSON.stringify(['20 leads/run','50 runs/month','AI enrichment','CRM export','Email drafts']) },
  { name: 'professional', display_name: 'Professional', price_monthly: 299.00, price_annual: 2870.40, leads_per_run: 50,  runs_per_month: 200, token_budget_month: 1500000, ai_model: 'claude-sonnet-4-20250514', gross_margin_pct: 96.00, features: JSON.stringify(['50 leads/run','200 runs/month','Deep enrichment','API access','Webhooks','White-label']) },
  { name: 'enterprise',   display_name: 'Enterprise',   price_monthly: 999.00, price_annual: 9590.40, leads_per_run: 200, runs_per_month: 999, token_budget_month: 10000000,ai_model: 'claude-opus-4-5',          gross_margin_pct: 62.00, features: JSON.stringify(['200 leads/run','Unlimited runs','Custom verticals','Dedicated instance','SLA 99.9%','SSO/SAML']) },
];

const NICHES = [
  { slug: 'ai_consulting',   label: 'AI Consulting & Infrastructure', icon: '🤖', category: 'Technology',   accent_color: '#6366f1', description: 'Help companies build AI infrastructure, development pipelines, and cost-saving AI workflows', target_types: JSON.stringify(['Mid-Market Tech Company','Enterprise (Legacy Systems)','Healthcare Organization','Financial Services','Retail & E-Commerce','Manufacturing','Professional Services']), prompt_context: 'Focus on companies spending heavily on manual processes that AI can automate, organizations with large data sets not being utilized, companies with recent layoffs signaling cost pressure, firms that announced digital transformation initiatives. Key pain points: development costs, manual data processing, customer service bottlenecks, reporting overhead. Decision makers: CTO, CDO, VP Engineering, CEO at mid-market. Budget signals: recent funding rounds, digital transformation press releases, job postings for AI/ML roles they struggle to fill.' },
  { slug: 'skylight',        label: 'Skylight Installation',          icon: '☀️', category: 'Trades',       accent_color: '#f59e0b', description: 'Residential & commercial skylight prospects', target_types: JSON.stringify(['Homeowner (Renovation)','Commercial Property Manager','Architect','General Contractor']), prompt_context: 'Focus on homeowners with older roofs, commercial buildings needing natural light, architects on new builds.' },
  { slug: 'wallcoverings',   label: 'Corporate Wall Coverings',       icon: '🎨', category: 'Interior',     accent_color: '#ec4899', description: 'Interior wall coverings for corporate spaces', target_types: JSON.stringify(['Corporate Office','Hotel','Healthcare Facility','Retail Chain']), prompt_context: 'Target office relocations, new branch openings, hotel renovations. Signals: lease signings, brand refreshes.' },
  { slug: 'cabinetry',       label: 'Cabinetry & Millwork',           icon: '🪵', category: 'Trades',       accent_color: '#92400e', description: 'Custom cabinetry for residential and commercial clients', target_types: JSON.stringify(['Custom Builder','Kitchen Dealer','Multi-Family Dev','Restaurant']), prompt_context: 'Active home builders, multi-family developments, restaurant groups opening locations.' },
  { slug: 'landscaping',     label: 'Landscaping & Grounds',          icon: '🌿', category: 'Outdoor',      accent_color: '#16a34a', description: 'Commercial and residential landscaping contracts', target_types: JSON.stringify(['HOA','Corporate Campus','Municipality','Retail Center']), prompt_context: 'HOAs bidding annual contracts, new commercial developments, municipalities.' },
  { slug: 'wine',            label: 'Wine & Cellar',                  icon: '🍷', category: 'Luxury',       accent_color: '#9f1239', description: 'Wine sales, cellar design, and distribution leads', target_types: JSON.stringify(['Fine Dining','Private (HNW)','Hotel/Resort','Event Planner']), prompt_context: 'New restaurant openings, high-net-worth homeowners, hotel F&B expansions.' },
  { slug: 'construction',    label: 'General Construction',           icon: '🏗️', category: 'Trades',       accent_color: '#4f46e5', description: 'Commercial, residential, and industrial construction leads', target_types: JSON.stringify(['RE Developer','Sub-Contractor','Municipal','Industrial']), prompt_context: 'Real estate developers, warehouse expansions, municipalities with CIP.' },
  { slug: 'solar',           label: 'Solar & Renewable',              icon: '⚡', category: 'Energy',       accent_color: '#eab308', description: 'Solar installation and energy contract leads', target_types: JSON.stringify(['Commercial Owner','Industrial','Agricultural','Municipality']), prompt_context: 'High energy bill businesses, farms with large footprint, municipalities with sustainability mandates.' },
  { slug: 'hvac',            label: 'HVAC & Mechanical',              icon: '❄️', category: 'Trades',       accent_color: '#22d3ee', description: 'HVAC installation and maintenance contract leads', target_types: JSON.stringify(['Commercial Building','Property Mgmt','School/University','Healthcare']), prompt_context: 'Commercial properties with aging HVAC (10+ years), schools with capital budgets.' },
  { slug: 'govcontracts',    label: 'Government Contracts & RFPs',    icon: '🏛️', category: 'Government',   accent_color: '#0ea5e9', description: 'Federal, state & local RFPs for software, medical, military, IT', target_types: JSON.stringify(['DoD/Military','VA','HHS/CMS','DHS/CISA','State & Local']), prompt_context: 'Federal/state solicitations for software, medical, military, IT modernization.', is_gov_mode: true },
  { slug: 'marketing',       label: 'Marketing & Advertising',        icon: '📣', category: 'Services',     accent_color: '#a78bfa', description: 'Marketing agency client leads', target_types: JSON.stringify(['SMB Growth Stage','E-Commerce','Professional Services','Franchise']), prompt_context: 'Companies with recent funding, franchise expansions, businesses under-investing in digital.' },
  { slug: 'realestate',      label: 'Real Estate & Property',         icon: '🏠', category: 'Real Estate',  accent_color: '#f97316', description: 'Buyer, seller, investor, and commercial real estate leads', target_types: JSON.stringify(['First-Time Buyer','Investor/Flipper','Commercial Tenant','1031 Exchange']), prompt_context: 'Life-event triggers, investors tracking distressed properties, expiring leases.' },
];

// Heath Kesler's AI Consulting leads — realistic and detailed
const HEATH_LEADS = [
  {
    company_name: 'Meridian Health Partners',
    contact_name: 'Dr. Sandra Okonkwo',
    contact_title: 'Chief Digital Officer',
    email: 'sokonkwo@meridianhealth.example.com',
    location: 'Nashville, TN',
    company_size: '500-2000 employees',
    industry: 'Healthcare',
    score: 94,
    status: 'qualified',
    priority: 'hot',
    estimated_value: 180000,
    pain_points: ['Manual claims processing costing $2M/yr', 'No patient data analytics platform', 'Staff spending 40% of time on reporting'],
    next_action: 'Schedule discovery call — CDO responded to LinkedIn outreach',
    qualification_notes: 'Active digital transformation budget. Board mandated AI roadmap by Q3 2026. Perfect ICP match.',
    ai_summary: 'Regional hospital network actively seeking AI partner to automate claims, build predictive analytics, and reduce admin overhead. Decision made at CDO level with CTO sign-off. Budget confirmed ~$150-200K.',
    raw_data: JSON.stringify({ source: 'ai', model: 'claude-sonnet', generated: true }),
  },
  {
    company_name: 'Vantage Financial Group',
    contact_name: 'Marcus Chen',
    contact_title: 'VP of Engineering',
    email: 'mchen@vantage-fg.example.com',
    location: 'Chicago, IL',
    company_size: '200-500 employees',
    industry: 'Financial Services',
    score: 91,
    status: 'contacted',
    priority: 'hot',
    estimated_value: 240000,
    pain_points: ['Manual compliance reporting — 3 FTEs dedicated', 'Risk models built in Excel', 'No real-time fraud detection'],
    next_action: 'Send capability deck + ROI analysis on AI compliance automation',
    qualification_notes: 'Fintech competitor just launched AI underwriting — pressure is on. VP Eng is technical and pre-sold on need.',
    ai_summary: 'Mid-size financial services firm under regulatory pressure to modernize risk and compliance. Engineering team capable of integrating APIs but lacks AI expertise. High urgency, strong budget signal.',
    raw_data: JSON.stringify({ source: 'ai', model: 'claude-sonnet', generated: true }),
  },
  {
    company_name: 'Crestview Manufacturing Co.',
    contact_name: 'Tom Baxter',
    contact_title: 'CEO',
    email: 'tbaxter@crestview-mfg.example.com',
    location: 'Columbus, OH',
    company_size: '100-250 employees',
    industry: 'Manufacturing',
    score: 88,
    status: 'new',
    priority: 'hot',
    estimated_value: 95000,
    pain_points: ['Quality control still manual — 8% defect rate', 'No predictive maintenance — $400K in unplanned downtime last year', 'Inventory forecasting done in spreadsheets'],
    next_action: 'Cold outreach — mention competitor Apex Manufacturing who reduced defects 60% with AI vision',
    qualification_notes: 'Family-owned but just hired a COO from Amazon. Strong signal of modernization intent. CEO is cost-focused — lead with ROI.',
    ai_summary: 'Traditional manufacturer ready for AI modernization after COO hire. Pain points well-documented in public interviews. $1.2M in preventable costs annually — AI can cut that by 60-70%. Strong ROI story.',
    raw_data: JSON.stringify({ source: 'ai', model: 'claude-sonnet', generated: true }),
  },
  {
    company_name: 'Luminary Retail Partners',
    contact_name: 'Priya Nair',
    contact_title: 'CTO',
    email: 'pnair@luminaryretail.example.com',
    location: 'Dallas, TX',
    company_size: '50-150 employees',
    industry: 'Retail & E-Commerce',
    score: 82,
    status: 'new',
    priority: 'warm',
    estimated_value: 65000,
    pain_points: ['Inventory over/understocking costing $500K/yr', 'Customer support team overwhelmed — 2hr avg response', 'No personalization engine'],
    next_action: 'Reach out via LinkedIn — CTO active and posts about tech stack challenges',
    qualification_notes: 'Series B company ($12M raised 8 months ago). Budget exists. CTO is hands-on and will champion internally.',
    ai_summary: 'Fast-growing omnichannel retailer with classic AI opportunity trifecta: demand forecasting, customer service automation, and personalization. Post-Series B means budget is available now.',
    raw_data: JSON.stringify({ source: 'ai', model: 'claude-sonnet', generated: true }),
  },
  {
    company_name: 'Apex Legal Group',
    contact_name: 'James Whitmore',
    contact_title: 'Managing Partner',
    email: 'jwhitmore@apexlegal.example.com',
    location: 'Atlanta, GA',
    company_size: '30-75 employees',
    industry: 'Professional Services (Legal)',
    score: 79,
    status: 'new',
    priority: 'warm',
    estimated_value: 48000,
    pain_points: ['Associates spending 60% of time on document review', 'Contract analysis slow and error-prone', 'No client intake automation'],
    next_action: 'Warm intro through mutual contact — schedule lunch demo',
    qualification_notes: 'Mid-size litigation firm. Managing Partner spoke at local business event about "efficiency crisis in law." Competitors using Harvey AI — they are not yet.',
    ai_summary: 'Law firm ripe for AI document review and contract analysis tooling. Decision maker is publicly vocal about efficiency problems. Harvey AI adoption by competitors creates urgency.',
    raw_data: JSON.stringify({ source: 'ai', model: 'claude-sonnet', generated: true }),
  },
  {
    company_name: 'BridgePoint Logistics',
    contact_name: 'Angela Torres',
    contact_title: 'VP Operations',
    email: 'atorres@bridgepointlogistics.example.com',
    location: 'Memphis, TN',
    company_size: '250-600 employees',
    industry: 'Logistics & Supply Chain',
    score: 86,
    status: 'proposal',
    priority: 'hot',
    estimated_value: 135000,
    pain_points: ['Route optimization done manually — 15% fuel waste', 'Driver scheduling in spreadsheets', 'No real-time shipment AI anomaly detection'],
    next_action: 'Follow up on proposal sent 2 weeks ago — offer pilot program at reduced rate',
    qualification_notes: 'Proposal sent. VP Ops enthusiastic. CFO is the blocker — needs cost justification. Prepare detailed ROI model.',
    ai_summary: 'Regional 3PL operator losing margin to fuel inefficiency and manual ops. Strong operational pain. VP Ops is champion, CFO needs ROI doc. Pilot program would accelerate deal.',
    raw_data: JSON.stringify({ source: 'ai', model: 'claude-sonnet', generated: true }),
  },
  {
    company_name: 'NexGen Software Solutions',
    contact_name: 'Riley Park',
    contact_title: 'Head of Product',
    email: 'riley.park@nexgensoftware.example.com',
    location: 'Austin, TX',
    company_size: '25-80 employees',
    industry: 'Software / SaaS',
    score: 75,
    status: 'new',
    priority: 'warm',
    estimated_value: 55000,
    pain_points: ['Development velocity slowed by manual QA', 'No AI in product — competitors launching AI features', 'Onboarding still manual — high churn'],
    next_action: 'Cold email with case study on how similar SaaS reduced dev time 35% with AI code review',
    qualification_notes: 'Bootstrapped but profitable. Product-led company. Head of Product has authority. They are losing deals to AI-native competitors.',
    ai_summary: 'SaaS company at competitive inflection point. Needs AI code review, AI-powered onboarding, and product feature acceleration. Decision maker is product-focused — lead with product differentiation angle.',
    raw_data: JSON.stringify({ source: 'ai', model: 'claude-sonnet', generated: true }),
  },
  {
    company_name: 'Cascade Education Network',
    contact_name: 'Dr. Kevin Marsh',
    contact_title: 'Superintendent / IT Director',
    email: 'kmarsh@cascadeed.example.com',
    location: 'Portland, OR',
    company_size: '500-1500 employees (district)',
    industry: 'Education (K-12 District)',
    score: 71,
    status: 'new',
    priority: 'cold',
    estimated_value: 38000,
    pain_points: ['Student outcome tracking fragmented across 12 systems', 'Admin staff buried in manual scheduling', 'No early-warning system for at-risk students'],
    next_action: 'Apply to district RFP for "Technology Innovation Initiative" — deadline Jun 15',
    qualification_notes: 'Slower sales cycle (public institution). Budget tied to grant cycles. Strong mission alignment. Good reference account if landed.',
    ai_summary: 'Public school district with real AI need but typical public sector procurement complexity. Worth pursuing via RFP. Long cycle but repeatable if won — could open 5 similar districts.',
    raw_data: JSON.stringify({ source: 'ai', model: 'claude-sonnet', generated: true }),
  },
];

// ── SEED FUNCTION ─────────────────────────────────────────────────────────────
async function seed() {
  console.log('🌱 Seeding LeadForge database...\n');

  await withTransaction(async (client) => {

    // 1. Plans
    console.log('  → Inserting plans...');
    await client.query('DELETE FROM plans');
    for (const p of PLANS) {
      await client.query(`
        INSERT INTO plans (name, display_name, price_monthly, price_annual, leads_per_run, runs_per_month, token_budget_month, ai_model, gross_margin_pct, features)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
        ON CONFLICT (name) DO UPDATE SET
          price_monthly=EXCLUDED.price_monthly, leads_per_run=EXCLUDED.leads_per_run,
          runs_per_month=EXCLUDED.runs_per_month, updated_at=NOW()
      `, [p.name, p.display_name, p.price_monthly, p.price_annual, p.leads_per_run, p.runs_per_month, p.token_budget_month, p.ai_model, p.gross_margin_pct, p.features]);
    }
    console.log(`     ✓ ${PLANS.length} plans`);

    // 2. Niches
    console.log('  → Inserting niches...');
    for (const n of NICHES) {
      await client.query(`
        INSERT INTO niches (slug, label, icon, category, accent_color, description, target_types, prompt_context, is_gov_mode)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
        ON CONFLICT (slug) DO UPDATE SET label=EXCLUDED.label, prompt_context=EXCLUDED.prompt_context
      `, [n.slug, n.label, n.icon, n.category, n.accent_color, n.description, n.target_types, n.prompt_context, n.is_gov_mode || false]);
    }
    console.log(`     ✓ ${NICHES.length} niches`);

    // 3. Heath Kesler — first client
    console.log('  → Creating Heath Kesler (admin + first client)...');
    const passwordHash = await bcrypt.hash('LeadForge2026!', 10);

    const { rows: planRows }  = await client.query("SELECT id FROM plans  WHERE name='professional'");
    const { rows: nicheRows } = await client.query("SELECT id FROM niches WHERE slug='ai_consulting'");
    const planId  = planRows[0]?.id;
    const nicheId = nicheRows[0]?.id;

    const heathId = uuidv4();
    await client.query(`
      INSERT INTO users (id, email, password_hash, first_name, last_name, company_name, role, plan_id, niche_id, email_verified, meta)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
      ON CONFLICT (email) DO UPDATE SET
        first_name=EXCLUDED.first_name, last_name=EXCLUDED.last_name,
        plan_id=EXCLUDED.plan_id, niche_id=EXCLUDED.niche_id, updated_at=NOW()
      RETURNING id
    `, [
      heathId,
      'heath.kesler@leadforge.ai',
      passwordHash,
      'Heath', 'Kesler',
      'Kesler AI Consulting',
      'admin',
      planId, nicheId,
      true,
      JSON.stringify({ timezone: 'America/Chicago', onboarding_complete: true, seeded: true }),
    ]);

    // Re-fetch actual ID (in case of conflict/update)
    const { rows: userRow } = await client.query("SELECT id FROM users WHERE email='heath.kesler@leadforge.ai'");
    const userId = userRow[0].id;
    console.log(`     ✓ Heath Kesler (id: ${userId})`);

    // 4. Default pipeline stages for Heath
    console.log('  → Creating pipeline stages...');
    await client.query('DELETE FROM pipeline_stages WHERE user_id=$1', [userId]);
    const stages = [
      { name: 'New Lead',    color: '#475569', position: 0, is_default: true  },
      { name: 'Qualified',   color: '#6366f1', position: 1, is_default: false },
      { name: 'Contacted',   color: '#f59e0b', position: 2, is_default: false },
      { name: 'Proposal',    color: '#22d3ee', position: 3, is_default: false },
      { name: 'Negotiation', color: '#a78bfa', position: 4, is_default: false },
      { name: 'Won',         color: '#22c55e', position: 5, is_default: false },
      { name: 'Lost',        color: '#ef4444', position: 6, is_default: false },
    ];
    for (const s of stages) {
      await client.query(`
        INSERT INTO pipeline_stages (user_id, name, color, position, is_default)
        VALUES ($1,$2,$3,$4,$5)
      `, [userId, s.name, s.color, s.position, s.is_default]);
    }
    console.log(`     ✓ ${stages.length} pipeline stages`);

    // 5. Create a seed run
    console.log('  → Creating seed lead run...');
    const runId = uuidv4();
    await client.query(`
      INSERT INTO lead_runs (id, user_id, niche_id, source, filters, leads_requested, leads_returned, tokens_used, cost_usd, status)
      VALUES ($1,$2,$3,'ai',$4,$5,$6,$7,$8,'complete')
    `, [runId, userId, nicheId, JSON.stringify({ targetType: 'Mid-Market & Enterprise', keywords: 'AI infrastructure, cost reduction, digital transformation' }), HEATH_LEADS.length, HEATH_LEADS.length, 4800, 0.0024]);

    // 6. Leads for Heath
    console.log('  → Inserting AI consulting leads for Heath Kesler...');
    for (const lead of HEATH_LEADS) {
      await client.query(`
        INSERT INTO leads (
          user_id, run_id, niche_id,
          company_name, contact_name, contact_title, email, location,
          company_size, industry, score, status, priority, estimated_value,
          pain_points, next_action, qualification_notes, ai_summary, raw_data, source
        ) VALUES (
          $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,'ai'
        )
      `, [
        userId, runId, nicheId,
        lead.company_name, lead.contact_name, lead.contact_title, lead.email, lead.location,
        lead.company_size, lead.industry, lead.score, lead.status, lead.priority, lead.estimated_value,
        lead.pain_points, lead.next_action, lead.qualification_notes, lead.ai_summary,
        lead.raw_data,
      ]);
    }
    console.log(`     ✓ ${HEATH_LEADS.length} AI consulting leads`);

    // 7. Usage ledger entry
    await client.query(`
      INSERT INTO usage_ledger (user_id, period_start, runs_used, tokens_used, cost_usd)
      VALUES ($1, DATE_TRUNC('month', NOW())::DATE, 1, 4800, 0.0024)
      ON CONFLICT (user_id, period_start) DO UPDATE SET runs_used=1
    `, [userId]);

    // 8. Activity log entries
    const actEntries = [
      { type: 'lead_saved',     title: 'Initial lead batch generated',         body: '8 AI consulting prospects generated and scored' },
      { type: 'status_change',  title: 'BridgePoint Logistics → Proposal',     body: 'Proposal sent. CFO review pending.' },
      { type: 'status_change',  title: 'Vantage Financial → Contacted',        body: 'LinkedIn outreach sent, capability deck attached' },
      { type: 'status_change',  title: 'Meridian Health → Qualified',          body: 'CDO confirmed budget and timeline' },
    ];
    for (const a of actEntries) {
      await client.query(`
        INSERT INTO activities (user_id, type, title, body)
        VALUES ($1,$2,$3,$4)
      `, [userId, a.type, a.title, a.body]);
    }
    console.log(`     ✓ ${actEntries.length} activity entries`);
  });

  console.log('\n✅ Seed complete!\n');
  console.log('  Login: heath.kesler@leadforge.ai');
  console.log('  Pass:  LeadForge2026!\n');
  await pool.end();
}

seed().catch((err) => { console.error('Seed failed:', err); process.exit(1); });
