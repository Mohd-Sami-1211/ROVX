import { after } from "next/server";

const sender = "bagspackgo01@gmail.com";
const messages = {
  receipt: {
    subject: "ROVX registration received",
    headline: "You’re on the grid.",
    body: "We’ve received your application for ROVX–Bhaderwah 26. Our team will review your details and email you once a decision is made.",
    next: "Keep your reference handy for any questions about your application.",
  },
  accepted: {
    subject: "You’re in! Your ROVX application was accepted",
    headline: "See you at the start.",
    body: "Your application for ROVX–Bhaderwah 26 has been accepted. We’re looking forward to seeing you and your machine in Bhaderwah.",
    next: "Watch your inbox for reporting instructions and event details from the organizing team.",
  },
  rejected: {
    subject: "An update on your ROVX application",
    headline: "Thank you for applying.",
    body: "After reviewing your application for ROVX–Bhaderwah 26, we’re unable to offer you a race entry for this edition.",
    next: "We appreciate your interest in ROVX and hope to see you at a future edition.",
  },
};

export function gmailConfigured() {
  return Boolean(process.env.ROVX_GMAIL_CLIENT_ID && process.env.ROVX_GMAIL_CLIENT_SECRET && process.env.ROVX_GMAIL_REFRESH_TOKEN);
}

const escapeHtml = value => value.replace(/[&<>"']/g, character => ({
  "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
}[character]));
const encodeBody = value => Buffer.from(value).toString("base64").match(/.{1,76}/g).join("\r\n");

export function buildRegistrationEmail(job) {
  const { subject, headline, body, next } = messages[job.kind];
  const name = job.fullName.trim().split(/\s+/)[0];
  const text = [headline, `Hi ${name},`, body, `Application reference: ${job.reference}`, next, "ROVX · 13 December 2026 · Bhaderwah"].join("\n\n");
  const html = `<!doctype html><html lang="en"><body style="margin:0;background:#101014;font:16px Arial,sans-serif;color:#f4eff0">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#101014"><tr><td align="center" style="padding:28px 12px">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:580px;background:#1d191e;border:1px solid #45343d;border-radius:20px;overflow:hidden">
  <tr><td style="background:#32131c;padding:26px 30px;border-bottom:4px solid #f52432"><strong style="color:#fff;font-size:30px;letter-spacing:4px">ROVX</strong><p style="margin:8px 0 0;color:#ffc3c8;font-size:12px;letter-spacing:2px">BHADERWAH / 2026</p></td></tr>
  <tr><td style="padding:30px"><h1 style="margin:0 0 22px;color:#fff;font-size:34px;line-height:1.08">${headline}</h1>
  <p style="line-height:1.65;color:#f4eff0">Hi ${escapeHtml(name)},</p><p style="line-height:1.65;color:#f4eff0">${body}</p>
  <p style="padding:16px;border-left:3px solid #f52432;background:#2d222a;color:#fff"><span style="color:#e4b4bf;font-size:12px;text-transform:uppercase">Application reference</span><br><strong style="line-height:1.8">${escapeHtml(job.reference)}</strong></p>
  <p style="line-height:1.65;color:#f4eff0">${next}</p></td></tr>
  <tr><td style="padding:20px 30px;background:#151216;color:#d4bfc6;font-size:12px">13 December 2026 · Bhaderwah<br>Presented by bagspackgo</td></tr>
  </table></td></tr></table></body></html>`;
  const boundary = `rovx-${crypto.randomUUID()}`;
  const headers = [
    `From: ROVX <${sender}>`, `To: ${job.email}`,
    `Subject: =?UTF-8?B?${Buffer.from(subject).toString("base64")}?=`,
    `Message-ID: <${job.id.replaceAll(":", ".")}@bagspackgo.com>`,
    "MIME-Version: 1.0", `Content-Type: multipart/alternative; boundary="${boundary}"`, "",
  ];
  return Buffer.from([
    ...headers, `--${boundary}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", encodeBody(text),
    `--${boundary}`, "Content-Type: text/html; charset=UTF-8", "Content-Transfer-Encoding: base64", "", encodeBody(html), `--${boundary}--`, "",
  ].join("\r\n")).toString("base64url");
}

async function getGmailToken() {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    body: new URLSearchParams({
      client_id: process.env.ROVX_GMAIL_CLIENT_ID,
      client_secret: process.env.ROVX_GMAIL_CLIENT_SECRET,
      refresh_token: process.env.ROVX_GMAIL_REFRESH_TOKEN,
      grant_type: "refresh_token",
    }),
    signal: AbortSignal.timeout(6000),
  });
  if (!response.ok) throw new Error(`Gmail authorization returned HTTP ${response.status}.`);
  const data = await response.json();
  if (typeof data.access_token !== "string") throw new Error("Gmail authorization returned no token.");
  return data.access_token;
}

async function sendEmail(job, token) {
  const response = await fetch(`https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(sender)}/messages/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw: buildRegistrationEmail(job) }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) throw new Error(`Gmail delivery returned HTTP ${response.status}.`);
}

export function scheduleRegistrationEmails(store, reference = null) {
  if (!gmailConfigured()) return;
  after(async () => {
    const admin = (await store()).admin;
    const jobs = await admin.pendingEmails(reference, reference ? 3 : 4);
    let accessToken;
    for (const job of jobs) {
      const claim = crypto.randomUUID();
      if (!await admin.claimEmail(job.id, claim)) continue;
      let error = null;
      try {
        accessToken ||= await getGmailToken();
        await sendEmail(job, accessToken);
      } catch (failure) {
        error = failure instanceof Error && failure.message.startsWith("Gmail ") ? failure.message : "Gmail request failed. Retry delivery.";
      }
      await admin.finishEmail(job.id, claim, error);
      if (error) break;
    }
  });
}
