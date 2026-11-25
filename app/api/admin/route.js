import { z } from "zod";
import { getRegistrationStore } from "@rovx/registration-store";
import { adminConfigured, authenticated, checkPassword, newSession, sessionCookie } from "../../../lib/admin-auth.js";
import { boundedBody, detectType, isSameOrigin, RequestError } from "../../../lib/registration.js";
import { gmailConfigured, scheduleRegistrationEmails } from "../../../lib/registration-email.js";
import { MAX_SPONSOR_LOGO_BYTES, SPONSOR_LOGO_TYPES } from "../../../lib/sponsor-fields.js";
import { sponsorSchema } from "../../../lib/sponsors.js";

export const dynamic = "force-dynamic";

const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff", "X-Robots-Tag": "noindex, nofollow" };
const json = (body, status = 200, extra = {}) => Response.json(body, { status, headers: { ...headers, ...extra } });
const adminFailure = () => json({ error: "The dashboard is temporarily unavailable. Check the database and migrations." }, 503);
const sponsorSizeError = "The sponsor logo exceeds 500 KB after preparation. Please choose a smaller image.";
const id = z.string().uuid();
const commands = z.discriminatedUnion("action", [
  z.object({ action: z.literal("login"), password: z.string().min(1).max(512) }),
  z.object({ action: z.literal("logout") }),
  z.object({ action: z.literal("review"), id, reviewed: z.boolean() }),
  z.object({ action: z.literal("decision"), id, decision: z.enum(["accepted", "rejected", "waitlisted"]), version: z.number().int().nonnegative() }),
  z.object({ action: z.literal("delete-sponsor"), id }),
  z.object({ action: z.literal("retry-email") }),
]);

export async function GET(request) {
  if (!adminConfigured()) return json({ error: "Configure the administrator password and session secret to enable sign-in." }, 503);
  if (!await authenticated(request)) return json({ error: "Sign in to continue." }, 401);
  try {
    const { admin } = getRegistrationStore();
    const params = new URL(request.url).searchParams;
    if (params.has("attachment")) {
      const application = id.safeParse(params.get("id"));
      const kind = z.enum(["identity_proof", "vehicle_photo"]).safeParse(params.get("attachment"));
      if (!application.success || !kind.success) return json({ error: "Attachment not found." }, 404);
      const file = await admin.getAttachment(application.data, kind.data);
      const extensions = { "application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
      if (!file || !extensions[file.type]) return json({ error: "Attachment not found." }, 404);
      return new Response(new Blob(file.parts), { headers: {
        ...headers, "Content-Type": file.type,
        "Content-Disposition": `attachment; filename="${kind.data}.${extensions[file.type]}"`,
      } });
    }
    const section = params.get("section");
    if (section === "applications") return json({ applications: await admin.listApplications() });
    if (section === "sponsors") return json({ sponsors: await admin.listSponsors() });
    if (section === "email") return json({ emails: await admin.listEmails(), emailConfigured: gmailConfigured() });
    if (section !== null) return json({ error: "Unknown dashboard section." }, 400);
    const [applications, sponsors, emails] = await Promise.all([admin.listApplications(), admin.listSponsors(), admin.listEmails()]);
    return json({ applications, sponsors, emails, emailConfigured: gmailConfigured() });
  } catch { return adminFailure(); }
}

async function saveSponsor(request, contentType) {
  if (!await authenticated(request)) return json({ error: "Sign in to continue." }, 401);
  const stream = boundedBody(request, MAX_SPONSOR_LOGO_BYTES + 24_000);
  const form = await new Response(stream, { headers: { "Content-Type": contentType } }).formData();
  const raw = form.get("sponsor");
  if (typeof raw !== "string" || raw.length > 10_000) return json({ error: "Enter valid sponsor details." }, 400);
  const parsed = sponsorSchema.safeParse(JSON.parse(raw));
  if (!parsed.success) return json({ error: parsed.error.issues[0].message }, 400);
  const file = form.get("logo");
  let logo;
  if (file && typeof file !== "string" && file.size > 0) {
    if (file.size > MAX_SPONSOR_LOGO_BYTES) return json({ error: sponsorSizeError }, 413);
    const data = await file.arrayBuffer();
    const type = detectType(new Uint8Array(data));
    if (!SPONSOR_LOGO_TYPES.includes(type)) return json({ error: "Upload a JPEG, PNG or WebP logo." }, 400);
    logo = { data, type };
  }
  if (!parsed.data.id && !logo) return json({ error: "Upload a sponsor logo." }, 400);
  const result = await getRegistrationStore().admin.saveSponsor(parsed.data, logo);
  return result ? json({ ...parsed.data, id: result.id }) : json({ error: "Sponsor not found." }, 404);
}

export async function POST(request) {
  if (!isSameOrigin(request, request.headers.get("origin"))) return json({ error: "Use the ROVX dashboard to make changes." }, 403);
  if (!adminConfigured()) return json({ error: "Configure the administrator password and session secret to enable sign-in." }, 503);
  const contentType = request.headers.get("content-type") || "";
  try {
    if (contentType.startsWith("multipart/form-data")) return await saveSponsor(request, contentType);
    if (!contentType.startsWith("application/json")) return json({ error: "Unsupported request." }, 415);
    const parsed = commands.safeParse(await new Response(boundedBody(request, 4096)).json());
    if (!parsed.success) return json({ error: "Enter a valid dashboard action." }, 400);
    const command = parsed.data;
    if (command.action === "login") {
      const store = getRegistrationStore();
      const now = Date.now();
      const window = 15 * 60 * 1000;
      const bucket = `admin-login:${Math.floor(now / window)}`;
      if (await store.consumeRateLimit(bucket, (Math.floor(now / window) + 1) * window, now) > 20) {
        return json({ error: "Too many sign-in attempts. Try again in 15 minutes." }, 429);
      }
      if (!await checkPassword(command.password)) return json({ error: "Incorrect password." }, 401);
      const [session, applications] = await Promise.all([newSession(), store.admin.listApplications()]);
      return json({ signedIn: true, applications }, 200, { "Set-Cookie": sessionCookie(request, session) });
    }
    if (!await authenticated(request)) return json({ error: "Sign in to continue." }, 401);
    if (command.action === "logout") return json({ signedIn: false }, 200, { "Set-Cookie": sessionCookie(request) });
    const { admin } = getRegistrationStore();
    if (command.action === "review") {
      const result = await admin.setReviewed(command.id, command.reviewed);
      return result ? json(result) : json({ error: "Application not found." }, 404);
    }
    if (command.action === "decision") {
      const result = await admin.setDecision(command.id, command.decision, command.version);
      if (!result) return json({ error: "This decision changed in another session. Reload and try again." }, 409);
      scheduleRegistrationEmails(getRegistrationStore, result.reference);
      return json(result);
    }
    if (command.action === "retry-email") {
      if (!gmailConfigured()) return json({ error: "Connect Gmail before retrying email delivery." }, 409);
      scheduleRegistrationEmails(getRegistrationStore);
      return json({ queued: true });
    }
    return await admin.deleteSponsor(command.id) ? json({ deleted: true }) : json({ error: "Sponsor not found." }, 404);
  } catch (error) {
    if (error instanceof RequestError) {
      const largeSponsor = error.status === 413 && contentType.startsWith("multipart/form-data");
      return json({ error: largeSponsor ? sponsorSizeError : error.message }, error.status);
    }
    if (error instanceof SyntaxError) return json({ error: "Enter valid dashboard details." }, 400);
    return adminFailure();
  }
}
