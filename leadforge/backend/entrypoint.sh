#!/bin/sh
set -e

echo "⚡ Running database migration..."
node src/db/migrate.js

echo "⚡ Checking if seed is needed..."
USER_COUNT=$(node -e "
const { pool } = require('./src/db/pool');
pool.query('SELECT COUNT(*) FROM users').then(r => {
  console.log(r.rows[0].count);
  pool.end();
}).catch(() => { console.log('0'); process.exit(0); });
")

if [ "$USER_COUNT" = "0" ]; then
  echo "⚡ Seeding database (first boot)..."
  node src/db/seed.js
else
  echo "⚡ Database already seeded ($USER_COUNT users) — skipping seed."
fi

echo "⚡ Starting LeadForge backend on port ${PORT:-3001}..."
exec node src/server.js
