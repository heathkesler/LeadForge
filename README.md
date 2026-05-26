# ⚡ LeadForge AI — Full Stack Setup Guide

## Architecture

```
leadforge/
├── backend/
│   ├── src/
│   │   ├── server.js          # Express entry point
│   │   ├── db/
│   │   │   ├── pool.js        # PostgreSQL connection pool
│   │   │   ├── schema.sql     # All tables + views + triggers
│   │   │   ├── migrate.js     # Run schema
│   │   │   └── seed.js        # Heath Kesler + all plans/niches
│   │   ├── middleware/
│   │   │   └── auth.js        # JWT authentication middleware
│   │   ├── routes/
│   │   │   ├── auth.js        # Login, register, /me
│   │   │   ├── leads.js       # CRUD for leads
│   │   │   ├── generate.js    # AI + SAM.gov generation
│   │   │   └── misc.js        # Dashboard, niches, plans, admin
│   │   └── services/
│   │       └── ai.js          # Claude AI + SAM.gov + usage tracking
│   ├── .env.example
│   └── package.json
└── frontend/
    └── leadforge-ui.jsx       # Full React UI (Claude artifact)
```

## Database Tables (PostgreSQL)

| Table            | Purpose                                      |
|------------------|----------------------------------------------|
| `plans`          | Starter/Growth/Pro/Enterprise tiers          |
| `niches`         | All 12 industry verticals                    |
| `users`          | Tenants — each locked to one niche + plan    |
| `refresh_tokens` | JWT refresh token storage                    |
| `lead_runs`      | Each AI/SAM.gov generation session           |
| `leads`          | All saved lead records with full enrichment  |
| `pipeline_stages`| Per-user Kanban stage config                 |
| `activities`     | Audit log — status changes, saves, notes     |
| `usage_ledger`   | Monthly token/run usage per user             |
| `api_keys`       | Third-party API key storage (SAM.gov, etc.)  |

**Views:**
- `v_monthly_usage` — usage aggregated per user per month
- `v_pipeline_summary` — pipeline value grouped by status

---

## Step-by-Step Setup

### 1. PostgreSQL

```bash
# Install PostgreSQL (macOS)
brew install postgresql@15
brew services start postgresql@15

# Create database
psql postgres -c "CREATE DATABASE leadforge;"
psql postgres -c "CREATE USER leadforge_user WITH PASSWORD 'yourpassword';"
psql postgres -c "GRANT ALL PRIVILEGES ON DATABASE leadforge TO leadforge_user;"
```

### 2. Backend

```bash
cd backend
cp .env.example .env
# Edit .env with your DB credentials and JWT secret

npm install
npm run migrate    # Creates all tables
npm run seed       # Inserts plans, niches, Heath Kesler + 8 AI leads
npm run dev        # Start dev server on :3001
```

### 3. Frontend (Claude Artifact)

The `leadforge-ui.jsx` file is a self-contained React artifact.
Open it in Claude.ai as an artifact. It connects to `http://localhost:3001/api`.

**Login credentials (seeded):**
- Email: `heath.kesler@leadforge.ai`
- Password: `LeadForge2026!`

---

## API Endpoints

### Auth
| Method | Endpoint          | Description         |
|--------|-------------------|---------------------|
| POST   | /api/auth/login   | Sign in → JWT token |
| POST   | /api/auth/register| Create account      |
| GET    | /api/auth/me      | Get current user    |

### Leads
| Method | Endpoint          | Description              |
|--------|-------------------|--------------------------|
| GET    | /api/leads        | List leads (filterable)  |
| GET    | /api/leads/pipeline| Grouped by status       |
| GET    | /api/leads/:id    | Single lead detail       |
| POST   | /api/leads        | Save a lead              |
| PATCH  | /api/leads/:id    | Update status/notes      |
| DELETE | /api/leads/:id    | Soft archive             |

### Generation
| Method | Endpoint            | Description                      |
|--------|---------------------|----------------------------------|
| POST   | /api/generate       | Generate leads (AI or SAM.gov)   |
| GET    | /api/generate/usage | Monthly usage stats              |

### Misc (Auth required)
| Method | Endpoint           | Description           |
|--------|--------------------|-----------------------|
| GET    | /api/dashboard     | Stats + recent leads  |
| GET    | /api/niches        | All active niches     |
| GET    | /api/plans         | All pricing plans     |
| GET    | /api/activities    | Activity log          |
| GET    | /api/admin/users   | All clients (admin)   |
| GET    | /api/admin/mrr     | Revenue summary       |

---

## Heath Kesler — First Client

Pre-seeded with:
- **Plan:** Professional ($299/mo, 50 leads/run, 200 runs/month)
- **Niche:** AI Consulting & Infrastructure
- **Role:** Admin (can see all client data)
- **8 pre-built leads** spanning:
  - Meridian Health Partners (Hot, $180K) — Healthcare AI
  - Vantage Financial Group (Hot, $240K) — FinTech compliance AI
  - Crestview Manufacturing Co. (Hot, $95K) — Manufacturing AI
  - Luminary Retail Partners (Warm, $65K) — Retail AI
  - Apex Legal Group (Warm, $48K) — Legal AI docs
  - BridgePoint Logistics (Hot, $135K — Proposal stage)
  - NexGen Software Solutions (Warm, $55K) — SaaS AI
  - Cascade Education Network (Cold, $38K) — EdTech AI

**Total seeded pipeline: $856,000**

---

## Adding New Clients

1. Sign up via `/api/auth/register` with `nicheSlug` and `planName`
2. Or insert directly via admin panel (coming: Stripe integration)
3. Each client is isolated by `user_id` — PostgreSQL RLS-style queries enforce this

---

## Scaling / Production

- Add `DB_SSL=true` for managed Postgres (Railway, Supabase, Neon, RDS)
- Set `NODE_ENV=production` to switch Morgan to combined logging
- Deploy backend to Railway, Render, or Fly.io
- Set `FRONTEND_URL` to your production domain for CORS
- Add Redis for session caching on high-volume plans
- Stripe webhooks for plan upgrades (next phase)
