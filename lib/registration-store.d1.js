import { eq, lt, sql } from "drizzle-orm";
import { getDb } from "../db/index.js";
import { registrations, registrationAttachmentParts, registrationRateLimits } from "../db/schema.js";
import { splitAttachments } from "./registration-attachments.js";
import { createAdminStore } from "./admin-store.js";

export function getRegistrationStore() {
  const db = getDb();
  const receiptColumns = { reference: registrations.reference, payloadHash: registrations.payloadHash };
  async function findByKey(key) {
    const rows = await db.select(receiptColumns).from(registrations)
      .where(eq(registrations.idempotencyKey, key)).limit(1);
    return rows[0] || null;
  }
  return {
    admin: createAdminStore({
      all: async (statement, ...values) => (await db.$client.prepare(statement).bind(...values).all()).results,
      get: (statement, ...values) => db.$client.prepare(statement).bind(...values).first(),
      run: (statement, ...values) => db.$client.prepare(statement).bind(...values).run(),
    }),
    findByKey,
    async create(application) {
      const { identityProof, vehiclePhoto, ...details } = application;
      const insert = db.insert(registrations).values(details)
        .onConflictDoNothing({ target: registrations.idempotencyKey }).returning(receiptColumns);
      // A concurrent retry that loses the insert has no row with this ID and adds no parts.
      const attachments = splitAttachments(identityProof, vehiclePhoto).map(({ kind, part, data }) =>
        db.insert(registrationAttachmentParts).select(db.select({
          registrationId: registrations.id, kind: sql`${kind}`, part: sql`${part}`, data: sql`${data}`,
        }).from(registrations).where(eq(registrations.id, details.id)))
      );
      const [rows] = await db.batch([insert, ...attachments]);
      if (rows[0]) return { ...rows[0], created: true };
      const existing = await findByKey(application.idempotencyKey);
      if (!existing) throw new Error("Unable to persist the application.");
      return { ...existing, created: false };
    },
    async consumeRateLimit(bucket, expiresAt, timestamp) {
      const results = await db.batch([
        db.delete(registrationRateLimits).where(lt(registrationRateLimits.expiresAt, timestamp)),
        db.insert(registrationRateLimits).values({ bucket, attempts: 1, expiresAt })
          .onConflictDoUpdate({ target: registrationRateLimits.bucket, set: { attempts: sql`${registrationRateLimits.attempts} + 1` } })
          .returning({ attempts: registrationRateLimits.attempts }),
      ]);
      return results[1][0].attempts;
    },
  };
}
