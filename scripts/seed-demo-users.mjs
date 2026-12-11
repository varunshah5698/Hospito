#!/usr/bin/env node
/**
 * Sets (or rotates) the demo account passwords.
 *
 * Demo passwords are never stored in the repository. Run this once after
 * seeding, and again whenever you want to rotate them.
 *
 *   SUPABASE_DB_URL="postgresql://postgres:...@db.<ref>.supabase.co:5432/postgres" \
 *   DEMO_PASSWORD="your-strong-password" \
 *   node scripts/seed-demo-users.mjs
 *
 * Get SUPABASE_DB_URL from Supabase → Project Settings → Database → Connection string.
 */
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);

const DB_URL = process.env.SUPABASE_DB_URL;
const PASSWORD = process.env.DEMO_PASSWORD;

if (!DB_URL || !PASSWORD) {
  console.error("SUPABASE_DB_URL and DEMO_PASSWORD are required.");
  process.exit(1);
}
if (PASSWORD.length < 12) {
  console.error("Use a password of at least 12 characters.");
  process.exit(1);
}

let pg;
try {
  pg = require("pg");
} catch {
  console.error("Install the postgres client first: npm install -D pg");
  process.exit(1);
}

const client = new pg.Client({ connectionString: DB_URL, ssl: { rejectUnauthorized: false } });

await client.connect();
const res = await client.query(
  `update auth.users
      set encrypted_password = extensions.crypt($1, extensions.gen_salt('bf')),
          email_confirmed_at = coalesce(email_confirmed_at, now()),
          updated_at = now()
    where email like '%@goldenhour.demo'
    returning email`,
  [PASSWORD],
);
console.log(`Updated ${res.rowCount} demo accounts:`);
for (const row of res.rows) console.log("  ·", row.email);
await client.end();
