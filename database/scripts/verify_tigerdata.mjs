#!/usr/bin/env node
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dbRoot = path.resolve(__dirname, '..');

dotenv.config({ path: path.join(dbRoot, '.env') });

const databaseUrl = process.env.TIGERDATA_DATABASE_URL || process.env.DATABASE_URL;
if (!databaseUrl) {
  console.error('❌ Missing TIGERDATA_DATABASE_URL.');
  process.exit(1);
}

const useSsl =
  process.env.TIGERDATA_SSL === 'true' ||
  databaseUrl.includes('sslmode=require') ||
  databaseUrl.includes('timescale.com') ||
  databaseUrl.includes('tigerdata.com');

const client = new pg.Client({
  connectionString: databaseUrl,
  ssl: useSsl ? { rejectUnauthorized: false } : false,
});

async function main() {
  await client.connect();
  try {
    const ext = await client.query(`
      SELECT extname, extversion
      FROM pg_extension
      WHERE extname IN ('timescaledb', 'timescaledb_toolkit', 'pgcrypto')
      ORDER BY extname;
    `);
    console.log('🔌 Extensions:', ext.rows);

    const hypertables = await client.query(`
      SELECT hypertable_name, num_chunks, compression_enabled
      FROM timescaledb_information.hypertables
      ORDER BY hypertable_name;
    `);
    console.log('📊 Hypertables:', hypertables.rows);

    const users = await client.query(`
      SELECT role, COUNT(*)::int AS total FROM users GROUP BY role ORDER BY role;
    `);
    console.log('👥 Users by role:', users.rows);

    const toolkit = await client.query(`
      SELECT
        bucket::date AS day,
        total_inspections,
        critical_tires,
        ROUND(average(tread_stats)::numeric, 2) AS avg_tread_mm,
        ROUND(approx_percentile(0.95, latency_pct)::numeric, 1) AS p95_ai_latency_ms
      FROM daily_workshop_inspections
      ORDER BY day DESC
      LIMIT 5;
    `);
    console.log('🧰 TimescaleDB Toolkit Analytics:', toolkit.rows);
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('❌ Verification failed:', err);
  process.exit(1);
});
