import { getRegistrationStore } from "@rovx/registration-store";

export const dynamic = "force-dynamic";

export async function GET(request) {
  const headers = { "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" };
  try {
    const { admin } = getRegistrationStore();
    const logo = new URL(request.url).searchParams.get("logo");
    if (logo === null) return Response.json({ sponsors: await admin.listSponsors() }, { headers });
    const file = /^[a-f0-9-]{36}$/.test(logo) ? await admin.sponsorLogo(logo) : null;
    if (!file || !["image/jpeg", "image/png", "image/webp"].includes(file.type)) return new Response(null, { status: 404, headers });
    return new Response(new Uint8Array(file.data), { headers: { ...headers, "Content-Type": file.type } });
  } catch {
    return Response.json({ error: "Sponsors are temporarily unavailable." }, { status: 503, headers });
  }
}
