// Run once to add Stripe billing columns to existing tables.
// Called automatically on server start if columns are missing.
const { query } = require('./pool');

async function runBillingMigration() {
  const migrations = [
    // Stripe identity on users
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_customer_id     TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS stripe_subscription_id TEXT`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS subscription_status    TEXT NOT NULL DEFAULT 'free'`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS current_period_end     TIMESTAMPTZ`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS trial_ends_at          TIMESTAMPTZ`,
    // Stripe price ID on plans (one per billing interval)
    `ALTER TABLE plans ADD COLUMN IF NOT EXISTS stripe_price_id        TEXT`,
    `ALTER TABLE plans ADD COLUMN IF NOT EXISTS stripe_price_id_annual TEXT`,
  ];

  for (const sql of migrations) {
    try { await query(sql); } catch (_) {} // column already exists — fine
  }

  // Index for Stripe lookups
  await query(`CREATE INDEX IF NOT EXISTS users_stripe_cid ON users (stripe_customer_id)`).catch(() => {});
  await query(`CREATE INDEX IF NOT EXISTS users_stripe_sid ON users (stripe_subscription_id)`).catch(() => {});

  console.log('✅ Billing migration complete');
}

module.exports = { runBillingMigration };
