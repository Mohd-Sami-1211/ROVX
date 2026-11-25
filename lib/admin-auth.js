const encoder = new TextEncoder();
const cookieName = "rovx_admin";
const sessionSeconds = 8 * 60 * 60;

export function adminConfigured() {
  return (process.env.ROVX_ADMIN_PASSWORD?.length ?? 0) >= 16 &&
    (process.env.ROVX_ADMIN_SESSION_SECRET?.length ?? 0) >= 32;
}

async function hash(value) {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

export async function checkPassword(password) {
  const [actual, expected] = await Promise.all([hash(password), hash(process.env.ROVX_ADMIN_PASSWORD)]);
  let difference = 0;
  for (let index = 0; index < actual.length; index++) difference |= actual[index] ^ expected[index];
  return difference === 0;
}

async function sessionKey() {
  const bytes = await hash(JSON.stringify([process.env.ROVX_ADMIN_SESSION_SECRET, process.env.ROVX_ADMIN_PASSWORD]));
  return crypto.subtle.importKey("raw", bytes, { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
}

export async function newSession() {
  const expires = Math.floor(Date.now() / 1000) + sessionSeconds;
  const data = `${expires}.${crypto.randomUUID()}`;
  const signature = await crypto.subtle.sign("HMAC", await sessionKey(), encoder.encode(data));
  return `${data}.${Buffer.from(signature).toString("base64url")}`;
}

export async function authenticated(request) {
  if (!adminConfigured()) return false;
  const cookie = request.headers.get("cookie")?.split(";").map(value => value.trim())
    .find(value => value.startsWith(`${cookieName}=`))?.slice(cookieName.length + 1);
  if (!cookie || !/^\d{10}\.[0-9a-f-]{36}\.[A-Za-z0-9_-]{43}$/.test(cookie)) return false;
  const [expires, nonce, signature] = cookie.split(".");
  if (Number(expires) <= Date.now() / 1000) return false;
  return crypto.subtle.verify("HMAC", await sessionKey(), Buffer.from(signature, "base64url"), encoder.encode(`${expires}.${nonce}`));
}

export function sessionCookie(request, value = "") {
  const secure = new URL(request.url).protocol === "https:" ? "; Secure" : "";
  return `${cookieName}=${value}; Path=/api/admin; Max-Age=${value ? sessionSeconds : 0}; HttpOnly; SameSite=Strict${secure}`;
}
