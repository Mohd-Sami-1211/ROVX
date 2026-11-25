import { spawnSync } from "node:child_process";
import { mkdtempSync, rmdirSync, unlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const [databaseId, ...extra] = process.argv.slice(2);
if (!/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(databaseId ?? "") || extra.length) {
  console.error("Usage: npm run db:migrate:d1 -- <D1 database UUID>");
  process.exit(1);
}

const directory = mkdtempSync(join(tmpdir(), "rovx-d1-"));
const config = join(directory, "wrangler.json");
try {
  writeFileSync(config, JSON.stringify({
    name: "rovx-d1-migrations",
    compatibility_date: "2026-05-15",
    d1_databases: [{
      binding: "DB",
      database_name: "rovx-registrations",
      database_id: databaseId,
      migrations_dir: fileURLToPath(new URL("../drizzle", import.meta.url)),
    }],
  }));
  const wrangler = fileURLToPath(new URL("../node_modules/wrangler/bin/wrangler.js", import.meta.url));
  const result = spawnSync(process.execPath, [wrangler, "d1", "migrations", "apply", "DB", "--remote", "--config", config], {
    stdio: "inherit",
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  unlinkSync(config);
  rmdirSync(directory);
}
