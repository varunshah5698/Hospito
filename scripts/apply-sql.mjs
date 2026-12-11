#!/usr/bin/env node
/**
 * Loads generated seed SQL into the hosted Supabase project via the Management
 * API query endpoint. Used because the generated geometry payloads are large.
 *
 * Requires SUPABASE_ACCESS_TOKEN (personal access token) in the environment.
 * Usage: node scripts/apply-sql.mjs <file.sql> [<file.sql> ...]
 */
import { readFileSync } from "node:fs";

const PROJECT_REF = process.env.SUPABASE_PROJECT_REF || "cjjanuffrtxgbxhaqhta";
const TOKEN = process.env.SUPABASE_ACCESS_TOKEN;
if (!TOKEN) {
  console.error("SUPABASE_ACCESS_TOKEN is required");
  process.exit(1);
}

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error("usage: node scripts/apply-sql.mjs <file.sql> ...");
  process.exit(1);
}

for (const file of files) {
  const sql = readFileSync(file, "utf8");
  const res = await fetch(
    `https://api.supabase.com/v1/projects/${PROJECT_REF}/database/query`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ query: sql }),
    },
  );
  const text = await res.text();
  console.log(`${file}: ${res.status} ${text.slice(0, 400)}`);
  if (!res.ok) process.exit(1);
}
