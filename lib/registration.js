import { z } from "zod";
import { MAX_UPLOAD_BYTES, MAX_VEHICLE_NUMBER_LENGTH, UPLOAD_LIMIT_LABEL, uploadFields, vehicleCategories, vehicleNumberPattern } from "./registration-fields.js";

export const MAX_BODY_BYTES = 12 * 1024;
const MAX_MULTIPART_BYTES = 2 * MAX_UPLOAD_BYTES + MAX_BODY_BYTES;
export const RATE_WINDOW_MS = 15 * 60 * 1000;
export const MAX_APPLICATIONS_PER_WINDOW = 10;

const shortText = (label, minimum = 1, maximum = 100) => z.string({ required_error: `${label} is required.` })
  .trim().min(minimum, `${label} is too short.`).max(maximum, `${label} is too long.`)
  .refine((value) => !/[\u0000-\u001f\u007f]/u.test(value), `${label} contains unsupported characters.`);

const legacySchema = z.object({
  fullName: shortText("Full name", 2),
  email: z.string().trim().email("Enter a valid email address.").max(254).toLowerCase(),
  phone: z.string().trim().min(8).max(30)
    .regex(/^\+?[0-9() .-]+$/, "Enter a valid phone number.")
    .refine((value) => { const count = value.replace(/\D/g, "").length; return count >= 8 && count <= 15; }, "Phone number must contain 8–15 digits.")
    .transform((value) => value.replace(/[() .-]/g, "")),
  city: shortText("City", 2),
  vehicleMake: shortText("Vehicle make", 1, 80),
  vehicleModel: shortText("Vehicle model", 1, 80),
  vehicleYear: z.union([z.number(), z.string().regex(/^\d{4}$/, "Enter a four-digit year.").transform(Number)])
    .pipe(z.number().int().min(1950, "Vehicle year must be 1950 or later.").max(2027, "Enter a valid vehicle year.")),
  driveType: z.enum(["4x4", "AWD", "2WD"], { errorMap: () => ({ message: "Select your vehicle's drive type." }) }),
  experience: z.enum(["first-timer", "enthusiast", "experienced"], { errorMap: () => ({ message: "Select your experience level." }) }),
  teamName: shortText("Team name", 0).optional().default(""),
  notes: z.string().trim().max(1200, "Notes must be 1,200 characters or fewer.")
    .refine((value) => !/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(value), "Notes contain unsupported characters.").optional().default(""),
  consent: z.literal(true, { errorMap: () => ({ message: "Please agree before submitting your application." }) }),
  website: z.string().max(0, "Unable to submit this application.").optional().default(""),
  idempotencyKey: z.string().uuid("Refresh the page and try again."),
}).strict();

export const registrationSchema = legacySchema.omit({ driveType: true }).extend({
  vehicleCategory: z.enum(vehicleCategories.map(({ value }) => value), {
    errorMap: () => ({ message: "Select your vehicle category." }),
  }),
  optingForStay: z.boolean().optional().default(false),
  // Omit this value for replays of applications submitted before the field existed.
  vehicleNumber: z.string().trim().min(3, "Enter your vehicle registration number.")
    .max(MAX_VEHICLE_NUMBER_LENGTH, "Your vehicle registration number is too long.")
    .regex(new RegExp(`^${vehicleNumberPattern}$`), "Use letters and numbers separated by spaces or hyphens.")
    .toUpperCase().optional(),
});

export class RequestError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}

function json(body, status, extraHeaders = {}) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", ...extraHeaders },
  });
}

export function boundedBody(request, limit) {
  const declaredLength = request.headers.get("content-length");
  if (declaredLength !== null && !/^\d+$/.test(declaredLength)) throw new RequestError(400, "Invalid request size.");
  if (declaredLength !== null && Number(declaredLength) > limit) throw new RequestError(413, "Your application is too large.");
  if (!request.body) throw new RequestError(400, "Your application is empty.");
  let length = 0;
  return request.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      length += chunk.byteLength;
      if (length > limit) throw new RequestError(413, "Your application is too large.");
      controller.enqueue(chunk);
    },
  }));
}

async function readBody(request, limit) {
  const reader = boundedBody(request, limit).getReader();
  const chunks = [];
  let length = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) { bytes.set(chunk, offset); offset += chunk.byteLength; }
  return bytes;
}

async function sha256(value) {
  const bytes = await crypto.subtle.digest("SHA-256", typeof value === "string" ? new TextEncoder().encode(value) : value);
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

function parseJson(value) {
  try {
    return JSON.parse(typeof value === "string" ? value : new TextDecoder("utf-8", { fatal: true }).decode(value));
  } catch {
    throw new RequestError(400, "Send valid application details.");
  }
}

async function readMultipart(request, contentType) {
  const body = boundedBody(request, MAX_MULTIPART_BYTES);
  let form;
  try {
    form = await new Response(body, { headers: { "Content-Type": contentType } }).formData();
  } catch (error) {
    if (error instanceof RequestError) throw error;
    throw new RequestError(400, "Send a valid application with attachments.");
  }
  const details = form.get("application");
  if (typeof details !== "string" || new TextEncoder().encode(details).length > MAX_BODY_BYTES) {
    throw new RequestError(400, "Send valid application details.");
  }
  return { details: parseJson(details), form };
}

export function detectType(bytes) {
  const startsWith = (signature, offset = 0) => signature.every((byte, index) => bytes[offset + index] === byte);
  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  if (startsWith([0x25, 0x50, 0x44, 0x46, 0x2d])) return "application/pdf";
  return null;
}

async function readUpload(form, name, errors) {
  const files = form.getAll(name);
  const file = files[0];
  const { label, types, formats } = uploadFields[name];
  if (files.length === 0 && name === "vehiclePhoto") return null;
  if (files.length !== 1 || typeof file === "string" || !file.size) {
    errors[name] = `Upload one file for ${label.toLowerCase()}.`;
    return null;
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    errors[name] = `${label} must be ${UPLOAD_LIMIT_LABEL} or smaller.`;
    return null;
  }
  const bytes = await file.arrayBuffer();
  const type = detectType(new Uint8Array(bytes));
  if (!types.includes(type)) {
    errors[name] = `Upload ${formats} for ${label.toLowerCase()}.`;
    return null;
  }
  return { bytes, type };
}

const receipt = (reference, replayed) => ({
  reference,
  status: "application_received",
  replayed,
  message: "Your application has been received. Race entry is subject to organizer review; no payment has been collected.",
});

export function isSameOrigin(request, origin) {
  const destination = new URL(request.url);
  const host = request.headers.get("host");
  // NextURL normalizes loopback addresses to localhost and may use its internal
  // listener hostname. The HTTP Host still identifies the actual destination.
  if (host && /[/?#@\\\s,]/.test(host)) return false;
  try {
    const expected = host ? new URL(`${destination.protocol}//${host}`).origin : destination.origin;
    return origin === expected;
  } catch {
    return false;
  }
}

/**
 * Storage is injected so validation is independent of the deployment provider.
 * create() must atomically insert or return the existing idempotency-key record.
 */
export function createRegistrationHandler(getStore, { now = Date.now, onSaved } = {}) {
  return async function handleRegistration(request) {
    try {
      const origin = request.headers.get("origin");
      const fetchSite = request.headers.get("sec-fetch-site");
      if (!isSameOrigin(request, origin) || (fetchSite && fetchSite !== "same-origin" && fetchSite !== "none")) {
        return json({ error: "Please submit the form from the ROVX website." }, 403);
      }
      const contentType = request.headers.get("content-type");
      const mediaType = contentType?.split(";")[0].trim().toLowerCase();
      const legacy = mediaType === "application/json";
      if (!legacy && mediaType !== "multipart/form-data") {
        return json({ error: "Send your application using the ROVX registration form." }, 415);
      }
      const { details, form } = legacy
        ? { details: parseJson(await readBody(request, MAX_BODY_BYTES)) }
        : await readMultipart(request, contentType);
      const parsed = (legacy ? legacySchema : registrationSchema).safeParse(details);
      if (!parsed.success) {
        const fieldErrors = {};
        for (const issue of parsed.error.issues) {
          const field = issue.path[0] || "form";
          if (!fieldErrors[field]) fieldErrors[field] = issue.message;
        }
        return json({ error: "Please check the highlighted fields.", fieldErrors }, 400);
      }

      const { idempotencyKey, ...application } = parsed.data;
      delete application.website;
      const uploadErrors = {};
      const identityProof = form ? await readUpload(form, "identityProof", uploadErrors) : null;
      const vehiclePhoto = form ? await readUpload(form, "vehiclePhoto", uploadErrors) : null;
      if (Object.keys(uploadErrors).length) {
        return json({ error: "Please check the highlighted fields.", fieldErrors: uploadErrors }, 400);
      }
      let payload = application;
      if (!legacy) {
        const [proofHash, photoHash] = await Promise.all([
          sha256(identityProof.bytes), vehiclePhoto && sha256(vehiclePhoto.bytes),
        ]);
        payload = {
          ...application,
          identityProof: [identityProof.type, proofHash],
          vehiclePhoto: vehiclePhoto && [vehiclePhoto.type, photoHash],
        };
      }
      const payloadHash = await sha256(JSON.stringify(payload));
      const store = await getStore();
      const existing = await store.findByKey(idempotencyKey);
      if (existing) {
        if (existing.payloadHash !== payloadHash) return json({ error: "This submission key was already used for a different application. Start a new application to make changes." }, 409);
        onSaved?.(existing.reference);
        return json(receipt(existing.reference, true), 200);
      }
      // Requests saved before uploads were introduced can still retrieve their receipts.
      if (legacy) {
        return json({
          error: "Use the registration form to submit a vehicle category and proof of identity.",
          fieldErrors: { vehicleCategory: "Select your vehicle category.", identityProof: "Upload proof of identity." },
        }, 400);
      }
      if (!application.vehicleNumber) {
        return json({
          error: "Please check the highlighted fields.",
          fieldErrors: { vehicleNumber: "Enter your vehicle registration number." },
        }, 400);
      }

      const timestamp = now();
      // Use the client address supplied by the deployment edge. No raw address is stored.
      const ip = request.headers.get(process.env.VERCEL === "1" ? "x-vercel-forwarded-for" : "cf-connecting-ip");
      if (ip && ip.length <= 64 && store.consumeRateLimit) {
        const window = Math.floor(timestamp / RATE_WINDOW_MS);
        const expiresAt = (window + 1) * RATE_WINDOW_MS;
        const bucket = await sha256(`${window}:${ip}`);
        const attempts = await store.consumeRateLimit(bucket, expiresAt, timestamp);
        if (attempts > MAX_APPLICATIONS_PER_WINDOW) {
          return json({ error: "Too many applications were submitted recently. Please try again in a few minutes." }, 429, { "Retry-After": String(Math.max(1, Math.ceil((expiresAt - timestamp) / 1000))) });
        }
      }

      const result = await store.create({
        ...application,
        driveType: { "2-wheeler": "2-wheeler", "4-wheeler-4x2": "2WD", "4-wheeler-4x4": "4x4" }[application.vehicleCategory],
        identityProof: identityProof.bytes,
        identityProofType: identityProof.type,
        vehiclePhoto: vehiclePhoto?.bytes ?? null,
        vehiclePhotoType: vehiclePhoto?.type ?? null,
        id: crypto.randomUUID(),
        reference: `ROVX-26-${crypto.randomUUID().replaceAll("-", "").slice(0, 12).toUpperCase()}`,
        idempotencyKey,
        payloadHash,
        event: "rovx-bhaderwah-26",
        status: "application_received",
        consentVersion: "2026-11-24",
        createdAt: timestamp,
      });
      // Also enforce the payload match after a concurrent insert wins the race.
      if (result.payloadHash !== payloadHash) return json({ error: "This submission key was already used for a different application. Start a new application to make changes." }, 409);
      onSaved?.(result.reference);
      return json(receipt(result.reference, !result.created), result.created ? 201 : 200);
    } catch (error) {
      if (error instanceof RequestError) return json({ error: error.message }, error.status);
      // Do not expose database errors, request contents, or participant details.
      return json({ error: "Registration is temporarily unavailable. Please retry shortly; keep this page open to avoid a duplicate application." }, 503, { "Retry-After": "30" });
    }
  };
}
