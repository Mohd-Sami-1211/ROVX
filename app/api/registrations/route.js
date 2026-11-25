import { getRegistrationStore } from "@rovx/registration-store";
import { createRegistrationHandler } from "../../../lib/registration.js";
import { scheduleRegistrationEmails } from "../../../lib/registration-email.js";

export const dynamic = "force-dynamic";

export const POST = createRegistrationHandler(getRegistrationStore, {
  onSaved: reference => {
    try { scheduleRegistrationEmails(getRegistrationStore, reference); }
    catch { /* The durable email remains available for retry in the dashboard. */ }
  },
});

// Participant information is intentionally unavailable through public read APIs.
export function GET() {
  return Response.json({ error: "This endpoint accepts participant applications only." }, {
    status: 405,
    headers: { Allow: "POST", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" },
  });
}
