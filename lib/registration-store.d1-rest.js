import { createAdminStore } from "./admin-store.js";
import { splitAttachments } from "./registration-attachments.js";
import { expireRateBuckets, findReceipt, incrementRateBucket, insertRegistration, registrationValues } from "./registration-statements.js";

// The REST endpoint accepts string parameters. Keep user input bound and let
// SQLite recover the original storage types from the string representation.
function statement(sql, ...values) {
  const params = [];
  let index = 0;
  const bound = sql.replace(/\?/g, () => {
    const value = values[index++];
    if (value === null) return "NULL";
    if (typeof value === "string") {
      params.push(value);
      return "?";
    }
    if (Number.isSafeInteger(value)) {
      params.push(String(value));
      return "CAST(? AS INTEGER)";
    }
    if (value instanceof ArrayBuffer) {
      params.push(Buffer.from(value).toString("hex"));
      return "unhex(?)";
    }
    throw new Error("Unsupported D1 parameter type.");
  });
  if (index !== values.length) throw new Error("Incorrect number of D1 parameters.");
  return { sql: bound, params };
}

export function createD1RestStore({ accountId, databaseId, token, fetchImpl = fetch }) {
  if (!/^[0-9a-f]{32}$/i.test(accountId ?? "") ||
      !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(databaseId ?? "") || !token) {
    throw new Error("Configure the Cloudflare account ID, D1 database ID, and API token.");
  }
  const url = `https://api.cloudflare.com/client/v4/accounts/${accountId}/d1/database/${databaseId}/query`;

  async function query(batch) {
    const response = await fetchImpl(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify(batch.length === 1 ? batch[0] : { batch }),
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
    const payload = response.ok ? await response.json() : null;
    if (!payload?.success || !Array.isArray(payload.result) || payload.result.length !== batch.length ||
        payload.result.some(result => !result.success)) {
      // API errors can include bound values. Keep credentials and participant details out of logs.
      throw new Error(`Cloudflare D1 query failed (HTTP ${response.status}).`);
    }
    return payload.result.map(item => item.results ?? []);
  }

  const all = async (sql, ...values) => (await query([statement(sql, ...values)]))[0];
  const get = async (sql, ...values) => (await all(sql, ...values))[0] ?? null;
  const findByKey = key => get(findReceipt, key);

  return {
    admin: createAdminStore({
      all,
      get,
      run: all,
      selectBytes: column => `hex(${column})`,
      decodeBytes: value => Buffer.from(value, "hex"),
    }),
    findByKey,
    async create(application) {
      // Each encoded value stays well below D1's per-value limit, even at the upload cap.
      const parts = splitAttachments(application.identityProof, application.vehiclePhoto, 500_000);
      const [rows] = await query([
        statement(insertRegistration, ...registrationValues(application)),
        ...parts.map(({ kind, part, data }) => statement(`
          INSERT INTO registration_attachment_parts (registration_id, kind, part, data)
          SELECT id, ?, ?, ? FROM registrations WHERE id = ?`, kind, part, data, application.id)),
      ]);
      if (rows[0]) return { ...rows[0], created: true };
      // A racing replay has a distinct generated ID, so its attachment statements insert no rows.
      const existing = await findByKey(application.idempotencyKey);
      if (!existing) throw new Error("Unable to persist the application.");
      return { ...existing, created: false };
    },
    async consumeRateLimit(bucket, expiresAt, timestamp) {
      const [, rows] = await query([
        statement(expireRateBuckets, timestamp),
        statement(incrementRateBucket, bucket, expiresAt),
      ]);
      return rows[0].attempts;
    },
  };
}

export function getRegistrationStore() {
  return createD1RestStore({
    accountId: process.env.CLOUDFLARE_ACCOUNT_ID,
    databaseId: process.env.CLOUDFLARE_D1_DATABASE_ID,
    token: process.env.CLOUDFLARE_API_TOKEN,
  });
}
