const fs   = require('fs');
const path = require('path');
const { pool } = require('./pool');
require('dotenv').config({ path: path.join(__dirname, '../../.env') });

async function migrate() {
  console.log('🔄 Running LeadForge migrations...');
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  try {
    await pool.query(sql);
    console.log('✅ Schema applied successfully.');
  } catch (err) {
    console.error('❌ Migration error:', err.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

migrate();
