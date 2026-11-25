import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative } from "node:path";
import { DatabaseSync } from "node:sqlite";
import test from "node:test";
import { migrateLocalDatabase } from "../db/migrate-local.js";
import { MAX_UPLOAD_BYTES } from "../lib/registration-fields.js";
import { createD1RestStore } from "../lib/registration-store.d1-rest.js";
import { createRegistrationHandler } from "../lib/registration.js";
import { photoBytes, proofBytes, registrationBody } from "./helpers/registration-fixture.js";

const credentials = { accountId: "a".repeat(32), databaseId: "a0000000-0000-4000-8000-000000000000", token: "test-token" };

function fixture(t) {
  const temporaryDirectory = tmpdir();
  const scratch = mkdtempSync(join(temporaryDirectory, "rovx-d1-test-"));
  const path = join(scratch, "db.sqlite");
  migrateLocalDatabase(path);
  const db = new DatabaseSync(path);
  t.after(() => {
    db.close();
    assert.match(relative(temporaryDirectory, scratch), /^rovx-d1-test-[a-z0-9]+$/i);
    rmSync(scratch, { recursive: true });
  });
  const store = createD1RestStore({
    ...credentials,
    async fetchImpl(url, options) {
      assert.equal(url, `https://api.cloudflare.com/client/v4/accounts/${credentials.accountId}/d1/database/${credentials.databaseId}/query`);
      assert.equal(options.headers.Authorization, "Bearer test-token");
      assert.equal(options.cache, "no-store");
      const body = JSON.parse(options.body);
      const batch = body.batch ?? [body];
      assert.ok(Buffer.byteLength(options.body) < 9_000_000);
      db.exec("BEGIN");
      try {
        const result = batch.map(({ sql, params }) => {
          assert.ok(params.every(value => typeof value === "string" && value.length <= 1_000_000));
          return { success: true, results: db.prepare(sql).all(...params) };
        });
        db.exec("COMMIT");
        return Response.json({ success: true, result });
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  });
  return { db, store };
}

test("Vercel adapter saves two full-size BLOB uploads, replays once, and exposes them through the admin store", async t => {
  const { db, store } = fixture(t);
  const handler = createRegistrationHandler(() => store);
  const origin = "https://rovx.example.test";
  const applicant = {
    fullName: "First ? Driver", email: "first@example.test", phone: "+919000000001", city: "Bhaderwah",
    vehicleMake: "Hero", vehicleModel: "Xpulse", vehicleYear: 2024, vehicleNumber: "JK02 AB 1234",
    vehicleCategory: "2-wheeler", experience: "enthusiast", consent: true, idempotencyKey: crypto.randomUUID(),
  };
  function upload(bytes, filename, type) {
    const fullSize = Buffer.alloc(MAX_UPLOAD_BYTES, 0xfc);
    bytes.copy(fullSize);
    return new File([fullSize], filename, { type });
  }
  const identityProof = upload(proofBytes, "proof.pdf", "application/pdf");
  const vehiclePhoto = upload(photoBytes, "photo.png", "image/png");
  const post = body => handler(new Request(origin + "/api/registrations", {
    method: "POST", headers: { origin }, body: registrationBody(body, { identityProof, vehiclePhoto }),
  }));
  const responses = await Promise.all([post(applicant), post(applicant)]);
  assert.deepEqual(responses.map(response => response.status).sort(), [200, 201]);
  assert.equal((await post({ ...applicant, city: "Jammu" })).status, 409);
  const [application] = await store.admin.listApplications();
  assert.equal(application.fullName, applicant.fullName);
  assert.equal(application.vehicleYear, 2024);
  assert.equal(application.reviewedAt, null);
  assert.equal(db.prepare("SELECT count(*) AS total FROM registration_attachment_parts").get().total, 8);
  for (const [kind, original] of [["identity_proof", identityProof], ["vehicle_photo", vehiclePhoto]]) {
    const attachment = await store.admin.getAttachment(application.id, kind);
    assert.equal(attachment.type, original.type);
    assert.deepEqual(Buffer.concat(attachment.parts), Buffer.from(await original.arrayBuffer()));
  }
  assert.ok((await store.admin.setReviewed(application.id, true)).reviewedAt);
  assert.equal((await store.admin.setReviewed(application.id, false)).reviewedAt, null);
  assert.equal((await store.admin.setDecision(application.id, "accepted", 0)).decisionVersion, 1);
  assert.equal(await store.admin.setDecision(application.id, "rejected", 0), null);
  const emails = await store.admin.pendingEmails(null, 5);
  assert.deepEqual(emails.map(email => email.kind).sort(), ["accepted", "receipt"]);
  assert.ok(await store.admin.claimEmail(emails[0].id, "first"));
  assert.equal(await store.admin.claimEmail(emails[0].id, "second"), null);
  await store.admin.finishEmail(emails[0].id, "first", null);
  assert.equal((await store.admin.pendingEmails(application.reference, 5)).length, 1);
});

test("Vercel adapter handles sponsor BLOBs, optional values, and rate limits", async t => {
  const { db, store } = fixture(t);
  const logo = { data: new Uint8Array(photoBytes).buffer, type: "image/png" };
  const fields = {
    id: "", name: "Trail Partner", tier: "normal", heading: "", about: "Local sponsor ?", address: "",
    email: "", phone: "", website: "", socials: {}, sortOrder: 0,
  };
  const { id } = await store.admin.saveSponsor(fields, logo);
  await store.admin.saveSponsor({ ...fields, id, name: "Updated Trail Partner" });
  assert.equal((await store.admin.listSponsors())[0].name, "Updated Trail Partner");
  assert.deepEqual((await store.admin.sponsorLogo(id)).data, photoBytes);
  assert.ok(await store.admin.deleteSponsor(id));
  assert.equal(await store.admin.sponsorLogo(id), null);
  assert.equal(await store.consumeRateLimit("test", 20, 10), 1);
  assert.equal(await store.consumeRateLimit("test", 20, 19), 2);
  assert.equal(await store.consumeRateLimit("test", 30, 20), 1);
  assert.equal(db.prepare("SELECT expires_at FROM registration_rate_limits").get().expires_at, 30);
});

test("Vercel adapter rejects missing credentials and hides D1 failure details", async () => {
  assert.throws(() => createD1RestStore({}), /Configure the Cloudflare/);
  const store = createD1RestStore({
    ...credentials,
    fetchImpl: async () => Response.json({ success: false, errors: [{ message: "private values" }] }),
  });
  await assert.rejects(store.findByKey("key"), { message: "Cloudflare D1 query failed (HTTP 200)." });
});
