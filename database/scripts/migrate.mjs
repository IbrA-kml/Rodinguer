#!/usr/bin/env node
import fs from 'node:fs';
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
  console.error('❌ Missing TIGERDATA_DATABASE_URL. Copy database/.env.example to database/.env first.');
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

async function ensureMigrationsTable() {
  await client.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename   TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    );
  `);
}

async function runMigrations() {
  const migrationsDir = path.join(dbRoot, 'migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  const { rows } = await client.query('SELECT filename FROM schema_migrations');
  const applied = new Set(rows.map((r) => r.filename));

  for (const file of files) {
    if (applied.has(file)) {
      console.log(`↷ Skipping already applied migration: ${file}`);
      continue;
    }
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    console.log(`→ Applying TigerData migration: ${file}`);
    // Note: continuous aggregates cannot run inside an explicit transaction block
    await client.query(sql);
    await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [file]);
    console.log(`✓ Applied: ${file}`);
  }
}

async function runSeed() {
  const seedFile = path.join(dbRoot, 'seeds', 'seed_dev_data.sql');
  console.log('→ Seeding development data...');
  const sql = fs.readFileSync(seedFile, 'utf8');
  await client.query(sql);

  // Refresh continuous aggregates so analytics queries return data immediately
  try {
    await client.query(`CALL refresh_continuous_aggregate('daily_workshop_inspections', NOW() - INTERVAL '90 days', NOW());`);
    await client.query(`CALL refresh_continuous_aggregate('hourly_auth_activity', NOW() - INTERVAL '7 days', NOW());`);
  } catch (err) {
    console.warn('⚠ Continuous aggregate refresh skipped:', err.message);
  }
  console.log('✓ Seed completed.');
}

async function main() {
  const shouldSeed = process.argv.includes('--seed');
  await client.connect();
  try {
    await ensureMigrationsTable();
    await runMigrations();
    if (shouldSeed) {
      await runSeed();
    }
    console.log('🐯 TigerData database ready!');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error('❌ Migration failed:', err);
  process.exit(1);
});
