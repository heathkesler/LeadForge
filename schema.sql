-- ═══════════════════════════════════════════════════════════════════
-- LeadForge AI — PostgreSQL Schema
-- Run: node src/db/migrate.js  (or psql -f this file)
-- ═══════════════════════════════════════════════════════════════════

-- Extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pg_trgm";   -- fuzzy text search on leads

-- ── 1. PLANS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS plans (
  id                 SERIAL       PRIMARY KEY,
  name               VARCHAR(50)  NOT NULL UNIQUE,   -- starter, growth, professional, enterprise
  display_name       VARCHAR(100) NOT NULL,
  price_monthly      NUMERIC(10,2) NOT NULL,
  price_annual       NUMERIC(10,2),
  leads_per_run      INT          NOT NULL DEFAULT 5,
  runs_per_month     INT          NOT NULL DEFAULT 10,
  token_budget_month INT          NOT NULL DEFAULT 50000,
  ai_model           VARCHAR(50)  NOT NULL DEFAULT 'claude-haiku',
  gross_margin_pct   NUMERIC(5,2),
  features           JSONB        NOT NULL DEFAULT '[]',
  is_active          BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 2. NICHES ───────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS niches (
  id                 SERIAL       PRIMARY KEY,
  slug               VARCHAR(50)  NOT NULL UNIQUE,   -- skylight, ai_consulting, govcontracts …
  label              VARCHAR(100) NOT NULL,
  icon               VARCHAR(10),
  category           VARCHAR(50),
  accent_color       VARCHAR(7),
  description        TEXT,
  target_types       JSONB        NOT NULL DEFAULT '[]',
  prompt_context     TEXT,
  is_gov_mode        BOOLEAN      NOT NULL DEFAULT FALSE,
  is_active          BOOLEAN      NOT NULL DEFAULT TRUE,
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 3. USERS (tenants) ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS users (
  id                 UUID         PRIMARY KEY DEFAULT uuid_generate_v4(),
  email              VARCHAR(255) NOT NULL UNIQUE,
  password_hash      VARCHAR(255) NOT NULL,
  first_name         VARCHAR(100),
  last_name          VARCHAR(100),
  company_name       VARCHAR(200),
  phone              VARCHAR(30),
  role               VARCHAR(20)  NOT NULL DEFAULT 'client',  -- admin | client
  plan_id            INT          REFERENCES plans(id),
  niche_id           INT          REFERENCES niches(id),
  is_active          BOOLEAN      NOT NULL DEFAULT TRUE,
  email_verified     BOOLEAN      NOT NULL DEFAULT FALSE,
  last_login         TIMESTAMPTZ,
  meta               JSONB        NOT NULL DEFAULT '{}',
  created_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS users_email_idx    ON users (email);
CREATE INDEX IF NOT EXISTS users_plan_idx     ON users (plan_id);
CREATE INDEX IF NOT EXISTS users_niche_idx    ON users (niche_id);

-- ── 4. REFRESH TOKENS ───────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS refresh_tokens (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash  VARCHAR(255) NOT NULL UNIQUE,
  expires_at  TIMESTAMPTZ NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS rt_user_idx ON refresh_tokens (user_id);

-- ── 5. LEAD GENERATION RUNS ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS lead_runs (
  id              UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id         UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  niche_id        INT         REFERENCES niches(id),
  source          VARCHAR(20) NOT NULL DEFAULT 'ai',   -- ai | samgov
  filters         JSONB       NOT NULL DEFAULT '{}',   -- the criteria used
  leads_requested INT         NOT NULL DEFAULT 5,
  leads_returned  INT         NOT NULL DEFAULT 0,
  tokens_used     INT         NOT NULL DEFAULT 0,
  cost_usd        NUMERIC(8,6) NOT NULL DEFAULT 0,
  status          VARCHAR(20) NOT NULL DEFAULT 'pending',  -- pending | complete | failed
  error_message   TEXT,
  duration_ms     INT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS runs_user_idx  ON lead_runs (user_id);
CREATE INDEX IF NOT EXISTS runs_date_idx  ON lead_runs (created_at DESC);

-- ── 6. LEADS ────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS leads (
  id               UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id          UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  run_id           UUID        REFERENCES lead_runs(id) ON DELETE SET NULL,
  niche_id         INT         REFERENCES niches(id),
  -- Core identity
  company_name     VARCHAR(200),
  contact_name     VARCHAR(150),
  contact_title    VARCHAR(150),
  email            VARCHAR(255),
  phone            VARCHAR(30),
  website          VARCHAR(255),
  location         VARCHAR(200),
  company_size     VARCHAR(50),
  industry         VARCHAR(100),
  -- Scoring & status
  score            SMALLINT     NOT NULL DEFAULT 50 CHECK (score BETWEEN 0 AND 100),
  status           VARCHAR(20)  NOT NULL DEFAULT 'new',   -- new | qualified | contacted | proposal | won | lost | disqualified
  priority         VARCHAR(10)  NOT NULL DEFAULT 'warm',  -- hot | warm | cold
  -- Financial
  estimated_value  NUMERIC(12,2),
  -- AI-enriched fields
  pain_points      TEXT[],
  next_action      TEXT,
  qualification_notes TEXT,
  ai_summary       TEXT,
  -- Gov-specific
  solicitation_number VARCHAR(100),
  naics_code       VARCHAR(10),
  set_aside        VARCHAR(50),
  due_date         DATE,
  contract_vehicle VARCHAR(50),
  agency_name      VARCHAR(200),
  -- Raw data blob (full AI response)
  raw_data         JSONB        NOT NULL DEFAULT '{}',
  -- Audit
  source           VARCHAR(20)  NOT NULL DEFAULT 'ai',
  saved_at         TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
  archived_at      TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS leads_user_idx    ON leads (user_id);
CREATE INDEX IF NOT EXISTS leads_status_idx  ON leads (user_id, status);
CREATE INDEX IF NOT EXISTS leads_score_idx   ON leads (user_id, score DESC);
CREATE INDEX IF NOT EXISTS leads_niche_idx   ON leads (niche_id);
-- Full-text search
CREATE INDEX IF NOT EXISTS leads_fts_idx     ON leads USING GIN (
  to_tsvector('english', coalesce(company_name,'') || ' ' || coalesce(contact_name,'') || ' ' || coalesce(industry,''))
);

-- ── 7. PIPELINE STAGES ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS pipeline_stages (
  id          SERIAL      PRIMARY KEY,
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(100) NOT NULL,
  color       VARCHAR(7)   NOT NULL DEFAULT '#6366f1',
  position    INT          NOT NULL DEFAULT 0,
  is_default  BOOLEAN      NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

-- ── 8. ACTIVITIES / AUDIT LOG ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS activities (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  lead_id     UUID        REFERENCES leads(id) ON DELETE SET NULL,
  type        VARCHAR(50) NOT NULL,  -- email_draft | call_log | status_change | note | lead_saved
  title       VARCHAR(255),
  body        TEXT,
  meta        JSONB       NOT NULL DEFAULT '{}',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS act_user_idx ON activities (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS act_lead_idx ON activities (lead_id);

-- ── 9. USAGE / BILLING ──────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS usage_ledger (
  id           UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id      UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  period_start DATE        NOT NULL,  -- first day of billing month
  runs_used    INT         NOT NULL DEFAULT 0,
  tokens_used  INT         NOT NULL DEFAULT 0,
  cost_usd     NUMERIC(8,4) NOT NULL DEFAULT 0,
  overage_usd  NUMERIC(8,4) NOT NULL DEFAULT 0,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, period_start)
);

-- ── 10. API KEYS (for future integrations) ──────────────────────────
CREATE TABLE IF NOT EXISTS api_keys (
  id          UUID        PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id     UUID        NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        VARCHAR(100) NOT NULL,
  key_hash    VARCHAR(255) NOT NULL UNIQUE,
  key_prefix  VARCHAR(20)  NOT NULL,   -- first 8 chars for display
  service     VARCHAR(50)  NOT NULL,   -- samgov | anthropic | hubspot | stripe
  is_active   BOOLEAN      NOT NULL DEFAULT TRUE,
  last_used   TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ── UPDATED_AT TRIGGERS ─────────────────────────────────────────────
CREATE OR REPLACE FUNCTION set_updated_at()
RETURNS TRIGGER AS $$
BEGIN NEW.updated_at = NOW(); RETURN NEW; END;
$$ LANGUAGE plpgsql;

DO $$ DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['plans','users','leads','usage_ledger']
  LOOP
    EXECUTE format('DROP TRIGGER IF EXISTS trg_updated_at ON %I', t);
    EXECUTE format('CREATE TRIGGER trg_updated_at BEFORE UPDATE ON %I FOR EACH ROW EXECUTE FUNCTION set_updated_at()', t);
  END LOOP;
END $$;

-- ── MONTHLY USAGE VIEW ──────────────────────────────────────────────
CREATE OR REPLACE VIEW v_monthly_usage AS
  SELECT
    u.id            AS user_id,
    u.email,
    u.company_name,
    p.name          AS plan_name,
    p.runs_per_month,
    p.token_budget_month,
    DATE_TRUNC('month', r.created_at)::DATE AS month,
    COUNT(r.id)     AS runs_used,
    SUM(r.tokens_used) AS tokens_used,
    SUM(r.cost_usd)    AS cost_usd
  FROM users u
  JOIN plans p ON p.id = u.plan_id
  LEFT JOIN lead_runs r ON r.user_id = u.id
  GROUP BY u.id, u.email, u.company_name, p.name, p.runs_per_month, p.token_budget_month, DATE_TRUNC('month', r.created_at);

-- ── LEAD PIPELINE SUMMARY VIEW ──────────────────────────────────────
CREATE OR REPLACE VIEW v_pipeline_summary AS
  SELECT
    user_id,
    status,
    COUNT(*)                              AS lead_count,
    SUM(estimated_value)                  AS total_value,
    AVG(score)::NUMERIC(5,1)              AS avg_score,
    COUNT(*) FILTER (WHERE priority='hot') AS hot_count
  FROM leads
  WHERE archived_at IS NULL
  GROUP BY user_id, status;
