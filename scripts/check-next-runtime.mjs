import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { setTimeout as delay } from "node:timers/promises";
import { migrateLocalDatabase } from "../db/migrate-local.js";
import { MAX_UPLOAD_BYTES } from "../lib/registration-fields.js";
import { photoBytes, proofBytes, registrationBody } from "../tests/helpers/registration-fixture.js";

const scratchRoot = resolve("work/runtime-checks");
mkdirSync(scratchRoot, { recursive: true });
const directory = mkdtempSync(join(scratchRoot, "next-"));
const databasePath = join(directory, "registrations.sqlite");
migrateLocalDatabase(databasePath);
const probe = createServer();
await new Promise((resolve, reject) => { probe.once("error", reject); probe.listen(0, "127.0.0.1", resolve); });
const port = probe.address().port;
await new Promise((resolve) => probe.close(resolve));
const origin = `http://127.0.0.1:${port}`;
const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
  cwd: process.cwd(), windowsHide: true,
  env: { ...process.env, ROVX_SQLITE_PATH: databasePath, NEXT_TELEMETRY_DISABLED: "1" },
  stdio: ["ignore", "pipe", "pipe"],
});
let logs = "";
child.stdout.on("data", (chunk) => { logs += chunk.toString(); });
child.stderr.on("data", (chunk) => { logs += chunk.toString(); });
let exited = false;
const closed = new Promise((resolve) => child.once("close", () => { exited = true; resolve(); }));
const fullProof = Buffer.alloc(MAX_UPLOAD_BYTES, 0x20);
const fullPhoto = Buffer.alloc(MAX_UPLOAD_BYTES, 0x20);
proofBytes.copy(fullProof);
photoBytes.copy(fullPhoto);
const identityProof = new File([fullProof], "proof.pdf", { type: "application/pdf" });
const vehiclePhoto = new File([fullPhoto], "vehicle.png", { type: "image/png" });
const post = (application, uploads = { vehiclePhoto, identityProof }) => fetch(`${origin}/api/registrations`, {
  method: "POST", headers: { origin }, body: registrationBody(application, uploads), signal: AbortSignal.timeout(10000),
});

try {
  let ready = false;
  for (let attempt = 0; attempt < 100 && !exited; attempt++) {
    try {
      const response = await fetch(origin, { signal: AbortSignal.timeout(2000) });
      if (response.ok) { assert.match(await response.text(), /ROVX/i); ready = true; break; }
    } catch { /* The child may still be starting. */ }
    await delay(250);
  }
  assert.ok(ready, `Native Next server did not become ready.\n${logs.slice(-3000)}`);
  const payload = {
    fullName: "Runtime Test Driver", email: "runtime-check@example.test", phone: "+919000000002", city: "Bhaderwah",
    vehicleMake: "Test", vehicleModel: "Test vehicle", vehicleYear: 2024, vehicleCategory: "2-wheeler", vehicleNumber: "jk02 ab 1234",
    experience: "enthusiast", consent: true, optingForStay: true, idempotencyKey: crypto.randomUUID(),
  };
  const created = await post(payload);
  assert.equal(created.status, 201, await created.clone().text());
  const receipt = await created.json();
  const retry = await post(payload);
  assert.equal(retry.status, 200);
  assert.equal((await retry.json()).reference, receipt.reference);
  assert.equal((await post({ ...payload, city: "Jammu" })).status, 409);
  assert.equal((await post({ ...payload, consent: false })).status, 400);
  assert.equal((await post(payload, { identityProof: null })).status, 400);
  assert.equal((await fetch(`${origin}/api/registrations`)).status, 405);
  const db = new DatabaseSync(databasePath);
  try {
    const rows = db.prepare("SELECT vehicle_category, vehicle_number, opting_for_stay FROM registrations").all();
    assert.equal(rows.length, 1);
    assert.equal(rows[0].vehicle_category, "2-wheeler");
    assert.equal(rows[0].vehicle_number, "JK02 AB 1234");
    assert.equal(rows[0].opting_for_stay, 1);
    const parts = db.prepare("SELECT data FROM registration_attachment_parts WHERE kind = ? ORDER BY part");
    assert.deepEqual(Buffer.concat(parts.all("identity_proof").map(row => row.data)), fullProof);
    assert.deepEqual(Buffer.concat(parts.all("vehicle_photo").map(row => row.data)), fullPhoto);
  }
  finally { db.close(); }
  console.log("Native Next runtime passed: two 2 MB attachments, vehicle number, replay, conflict, validation, and private GET.");
} finally {
  if (!exited) child.kill();
  await Promise.race([closed, delay(5000)]);
  if (!exited) throw new Error("Temporary Next server did not exit; scratch database retained.");
  assert.ok(directory.startsWith(scratchRoot + "\\") || directory.startsWith(scratchRoot + "/"));
  rmSync(directory, { recursive: true, force: true });
}
