// Run after creating products in Stripe dashboard.
// Reads price IDs from env vars and writes them into the plans table.
require('dotenv').config();
const { query, pool } = require('./pool');

const PRICE_MAP = [
  { name: 'starter',      month: process.env.STRIPE_PRICE_STARTER_MONTH,      year: process.env.STRIPE_PRICE_STARTER_YEAR },
  { name: 'growth',       month: process.env.STRIPE_PRICE_GROWTH_MONTH,        year: process.env.STRIPE_PRICE_GROWTH_YEAR },
  { name: 'professional', month: process.env.STRIPE_PRICE_PROFESSIONAL_MONTH,  year: process.env.STRIPE_PRICE_PROFESSIONAL_YEAR },
  { name: 'enterprise',   month: process.env.STRIPE_PRICE_ENTERPRISE_MONTH,    year: process.env.STRIPE_PRICE_ENTERPRISE_YEAR },
];

async function seedStripePrices() {
  for (const { name, month, year } of PRICE_MAP) {
    if (!month && !year) { console.log(`  ⚠  ${name}: no price IDs in env — skipping`); continue; }
    await query(
      `UPDATE plans SET stripe_price_id=$1, stripe_price_id_annual=$2 WHERE name=$3`,
      [month || null, year || null, name]
    );
    console.log(`  ✅ ${name}: month=${month || '—'} year=${year || '—'}`);
  }
  console.log('\nDone. Run `npm run migrate` first if tables are missing.');
  pool.end();
}

seedStripePrices().catch(err => { console.error(err); process.exit(1); });
