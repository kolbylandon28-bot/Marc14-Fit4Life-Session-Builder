const dns = require("dns").promises;
const net = require("net");
/* Fetches one iCal feed (Google, Outlook, Apple, Canvas) for a signed-in user, because
   browsers cannot read those addresses directly. Read-only, nothing stored. */
const MAX_BYTES = 2 * 1024 * 1024, TIMEOUT_MS = 8000;

function bad(response, status, message) {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  return response.status(status).json({ ok: false, error: message });
}
function privateAddress(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    return a === 10 || a === 127 || a === 0 || a >= 224 || (a === 169 && b === 254)
      || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127);
  }
  const v = ip.toLowerCase();
  if (v.startsWith("::ffff:")) return privateAddress(v.slice(7));
  return v === "::1" || v === "::" || v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe80");
}
async function safeTarget(raw) {
  let url;
  try { url = new URL(String(raw || "").trim().replace(/^webcal:\/\//i, "https://")); } catch (_) { return null; }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  if (url.port && url.port !== "443") return null;
  if (net.isIP(url.hostname) || /^localhost$|\.local$|\.internal$/i.test(url.hostname)) return null;
  const found = await dns.lookup(url.hostname, { all: true }).catch(() => []);
  if (!found.length || found.some((entry) => privateAddress(entry.address))) return null;
  return url;
}
async function signedIn(request) {
  const header = String(request.headers.authorization || "");
  const token = header.startsWith("Bearer ") ? header.slice(7) : "";
  const env = process.env;
  const base = env.SUPABASE_URL || env.NEXT_PUBLIC_SUPABASE_URL || env.STORAGE_URL || env.STORAGE_SUPABASE_URL
    || env.STORAGE_NEXT_PUBLIC_SUPABASE_URL || "";
  const key = env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.SUPABASE_PUBLISHABLE_KEY || env.NEXT_PUBLIC_SUPABASE_ANON_KEY
    || env.SUPABASE_ANON_KEY || env.STORAGE_PUBLISHABLE_KEY || env.STORAGE_SUPABASE_PUBLISHABLE_KEY
    || env.STORAGE_NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || env.STORAGE_ANON_KEY || env.STORAGE_SUPABASE_ANON_KEY
    || env.STORAGE_NEXT_PUBLIC_SUPABASE_ANON_KEY || "";
  if (!token || !base || !key) return false;
  const res = await fetch(base.replace(/\/$/, "") + "/auth/v1/user", { headers: { apikey: key, Authorization: "Bearer " + token } }).catch(() => null);
  return Boolean(res && res.ok);
}

module.exports = async function calendarFeed(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST") return bad(response, 405, "POST only");
  if (!(await signedIn(request))) return bad(response, 401, "Sign in first");
  let body = request.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (_) { return bad(response, 400, "Body was not JSON"); } }
  const target = await safeTarget(body && body.url);
  if (!target) return bad(response, 400, "That is not a calendar address this can read. Use the https or webcal link.");

  const controller = new AbortController(), timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    // No redirects: a redirect could point at an address the check above refused.
    const res = await fetch(target, { redirect: "manual", signal: controller.signal, headers: { Accept: "text/calendar" } });
    if (res.status >= 300 && res.status < 400) return bad(response, 502, "That calendar address redirects. Copy the final link instead.");
    if (!res.ok) return bad(response, 502, "The calendar service answered " + res.status + ". Check the link is the private iCal address.");
    const reader = res.body.getReader(), chunks = []; let size = 0;
    for (;;) {
      const { done, value } = await reader.read(); if (done) break;
      size += value.length; if (size > MAX_BYTES) { controller.abort(); return bad(response, 413, "That calendar is too large to read here."); }
      chunks.push(Buffer.from(value));
    }
    const text = Buffer.concat(chunks).toString("utf8");
    if (!/^\s*BEGIN:VCALENDAR/i.test(text)) return bad(response, 422, "That link is a web page, not a calendar feed. Use the iCal address.");
    response.setHeader("Content-Type", "text/calendar; charset=utf-8");
    return response.status(200).send(text);
  } catch (error) {
    return bad(response, 504, error && error.name === "AbortError" ? "The calendar service took too long." : "The calendar could not be fetched.");
  } finally { clearTimeout(timer); }
};
