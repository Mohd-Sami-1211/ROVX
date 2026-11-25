import { blob, index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";

// Applications are private records. Receiving one does not approve a race entry.
export const registrations = sqliteTable("registrations", {
  id: text("id").primaryKey(),
  reference: text("reference").notNull(),
  idempotencyKey: text("idempotency_key").notNull(),
  payloadHash: text("payload_hash").notNull(),
  event: text("event").notNull().default("rovx-bhaderwah-26"),
  status: text("status").notNull().default("application_received"),
  decision: text("decision").notNull().default("pending"),
  decisionVersion: integer("decision_version").notNull().default(0),
  reviewedAt: integer("reviewed_at"),
  fullName: text("full_name").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  city: text("city").notNull(),
  vehicleMake: text("vehicle_make").notNull(),
  vehicleModel: text("vehicle_model").notNull(),
  vehicleYear: integer("vehicle_year").notNull(),
  driveType: text("drive_type").notNull(),
  vehicleCategory: text("vehicle_category"),
  vehicleNumber: text("vehicle_number"),
  optingForStay: integer("opting_for_stay", { mode: "boolean" }).notNull().default(false),
  identityProof: blob("identity_proof"),
  identityProofType: text("identity_proof_type"),
  vehiclePhoto: blob("vehicle_photo"),
  vehiclePhotoType: text("vehicle_photo_type"),
  experience: text("experience").notNull(),
  teamName: text("team_name").notNull().default(""),
  notes: text("notes").notNull().default(""),
  consent: integer("consent", { mode: "boolean" }).notNull(),
  consentVersion: text("consent_version").notNull().default("2026-10-15"),
  createdAt: integer("created_at").notNull(),
}, (table) => [
  uniqueIndex("registrations_idempotency_idx").on(table.idempotencyKey),
  uniqueIndex("registrations_reference_idx").on(table.reference),
  index("registrations_created_at_idx").on(table.createdAt),
]);

export const registrationEmails = sqliteTable("registration_emails", {
  id: text("id").primaryKey(),
  registrationId: text("registration_id").notNull().references(() => registrations.id, { onDelete: "cascade" }),
  kind: text("kind").notNull(),
  decisionVersion: integer("decision_version").notNull().default(0),
  createdAt: integer("created_at").notNull(),
  attempts: integer("attempts").notNull().default(0),
  claimToken: text("claim_token"),
  leaseUntil: integer("lease_until"),
  sentAt: integer("sent_at"),
  lastError: text("last_error"),
}, table => [index("registration_emails_registration_idx").on(table.registrationId)]);

export const sponsors = sqliteTable("sponsors", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  tier: text("tier").notNull(),
  heading: text("heading").notNull(),
  about: text("about").notNull(),
  address: text("address").notNull(),
  email: text("email").notNull(),
  phone: text("phone").notNull(),
  website: text("website").notNull(),
  socials: text("socials").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  logo: blob("logo").notNull(),
  logoType: text("logo_type").notNull(),
});

export const registrationAttachmentParts = sqliteTable("registration_attachment_parts", {
  registrationId: text("registration_id").notNull().references(() => registrations.id, { onDelete: "cascade" }),
  kind: text("kind", { enum: ["identity_proof", "vehicle_photo"] }).notNull(),
  part: integer("part").notNull(),
  data: blob("data").notNull(),
}, (table) => [primaryKey({ columns: [table.registrationId, table.kind, table.part] })]);

// Short-lived, one-way hashes only: never store visitors' raw IP addresses.
export const registrationRateLimits = sqliteTable("registration_rate_limits", {
  bucket: text("bucket").primaryKey(),
  attempts: integer("attempts").notNull().default(1),
  expiresAt: integer("expires_at").notNull(),
}, (table) => [index("registration_rate_limits_expiry_idx").on(table.expiresAt)]);
