import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { splitAttachments } from "./registration-attachments.js";
import { createAdminStore } from "./admin-store.js";
import { expireRateBuckets, findReceipt, incrementRateBucket, insertRegistration, registrationValues } from "./registration-statements.js";
import { getRegistrationStore as getD1RestStore } from "./registration-store.d1-rest.js";

export function registrationDatabasePath() {
  return resolve(process.env.ROVX_SQLITE_PATH || ".data/rovx.sqlite");
}

/** Native Next.js storage. This module is excluded from the Cloudflare bundle. */
export function openRegistrationStore(databasePath) {
  if (!existsSync(databasePath)) throw new Error("Run npm run db:migrate:local before accepting applications.");
  const db = new DatabaseSync(databasePath);
  db.exec("PRAGMA busy_timeout = 5000; PRAGMA journal_mode = WAL;");
  let find, insert, insertPart, expire, rate;
  try {
    find = db.prepare(findReceipt);
    insert = db.prepare(insertRegistration);
    insertPart = db.prepare("INSERT INTO registration_attachment_parts (registration_id, kind, part, data) VALUES (?, ?, ?, ?)");
    expire = db.prepare(expireRateBuckets);
    rate = db.prepare(incrementRateBucket);
  } catch (error) {
    db.close();
    throw error;
  }
  return {
    admin: createAdminStore({
      all: (sql, ...values) => db.prepare(sql).all(...values.map(asSqliteValue)),
      get: (sql, ...values) => db.prepare(sql).get(...values.map(asSqliteValue)),
      run: (sql, ...values) => db.prepare(sql).run(...values.map(asSqliteValue)),
    }),
    findByKey(key) { return find.get(key) || null; },
    create(application) {
      let row;
      db.exec("BEGIN IMMEDIATE");
      try {
        row = insert.get(...registrationValues(application));
        if (row) {
          for (const { kind, part, data } of splitAttachments(application.identityProof, application.vehiclePhoto)) {
            insertPart.run(application.id, kind, part, new Uint8Array(data));
          }
        }
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
      if (row) return { ...row, created: true };
      const existing = find.get(application.idempotencyKey);
      if (!existing) throw new Error("Unable to persist the application.");
      return { ...existing, created: false };
    },
    consumeRateLimit(bucket, expiresAt, timestamp) {
      db.exec("BEGIN IMMEDIATE");
      try {
        expire.run(timestamp);
        const result = rate.get(bucket, expiresAt);
        db.exec("COMMIT");
        return result.attempts;
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
    close() { db.close(); },
  };
}

// A hot reload must use statements that include the attachment columns.
const asSqliteValue = value => value instanceof ArrayBuffer ? new Uint8Array(value) : value;
const cacheKey = Symbol.for("rovx.node.registration-stores.admin");
export function getRegistrationStore() {
  if (process.env.VERCEL === "1" || process.env.CLOUDFLARE_D1_DATABASE_ID) return getD1RestStore();
  const databasePath = registrationDatabasePath();
  const stores = globalThis[cacheKey] ||= new Map();
  if (!stores.has(databasePath)) stores.set(databasePath, openRegistrationStore(databasePath));
  return stores.get(databasePath);
}
