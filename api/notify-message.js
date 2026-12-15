const crypto = require("crypto");
/* Sends a "New message" alert to the other side of a conversation.
   The caller's own sign-in proves they can see the message and that they sent it.
   Alerts carry no text, so nothing about the message leaves Supabase. */

const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|notify\.windows\.com)$/;

function bad(response, status, message) {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  return response.status(status).json({ ok: false, error: message });
}
const b64url = (buf) => Buffer.from(buf).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
const fromB64url = (s) => Buffer.from(String(s).replace(/-/g, "+").replace(/_/g, "/"), "base64");

function vapidKey(publicKey, privateKey) {
  const pub = fromB64url(publicKey);
  if (pub.length !== 65 || pub[0] !== 4) throw new Error("VAPID_PUBLIC_KEY is not a P-256 key");
  return crypto.createPrivateKey({ format: "jwk", key: { kty: "EC", crv: "P-256", x: b64url(pub.subarray(1, 33)), y: b64url(pub.subarray(33, 65)), d: privateKey } });
}
function vapidHeader(endpoint, publicKey, key) {
  const aud = new URL(endpoint).origin;
  const head = b64url(JSON.stringify({ typ: "JWT", alg: "ES256" }));
  const body = b64url(JSON.stringify({ aud, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: "https://app.ofourmaking.com" }));
  const sig = crypto.sign("sha256", Buffer.from(head + "." + body), { key, dsaEncoding: "ieee-p1363" });
  return "vapid t=" + head + "." + body + "." + b64url(sig) + ", k=" + publicKey;
}

module.exports = async function notifyMessage(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST") return bad(response, 405, "POST only");
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  const publicKey = process.env.VAPID_PUBLIC_KEY || "", privateKey = process.env.VAPID_PRIVATE_KEY || "";
  if (!url || !anonKey || !serviceKey) return bad(response, 503, "Supabase is not configured on this deployment.");
  if (!publicKey || !privateKey) return bad(response, 503, "Alert keys are not set on this deployment.");

  const token = String(request.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return bad(response, 401, "Sign in first");
  let body = request.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (_) { return bad(response, 400, "Body was not JSON"); } }
  const profileId = String(body && body.profileId || ""), messageId = String(body && body.messageId || "");
  const orgId = String(body && body.organizationId || "");
  if (!/^[\w:.-]{1,120}$/.test(profileId) || !/^[\w:.-]{1,120}$/.test(messageId) || !/^[0-9a-f-]{36}$/i.test(orgId)) return bad(response, 400, "Missing message");

  const asUser = { apikey: anonKey, Authorization: "Bearer " + token };
  const asServer = { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  const get = async (path, headers) => { const r = await fetch(url + path, { headers }); if (!r.ok) throw new Error("Supabase " + r.status); return r.json(); };
  const q = encodeURIComponent;

  try {
    const me = await fetch(url + "/auth/v1/user", { headers: asUser }).then((r) => (r.ok ? r.json() : null));
    if (!me || !me.id) return bad(response, 401, "Sign in first");

    // Read through the caller's own permissions: no access, no alert.
    const clients = await get("/rest/v1/client_profiles?select=id,auth_user_id&organization_id=eq." + q(orgId) + "&external_id=eq." + q(profileId) + "&limit=1", asUser);
    const client = clients[0]; if (!client) return bad(response, 404, "No such client");
    let message = null;
    for (let attempt = 0; attempt < 4 && !message; attempt += 1) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500));
      const rows = await get("/rest/v1/sync_records?select=payload&client_id=eq." + q(client.id) + "&record_type=eq.client_activity&record_key=eq.main&limit=1", asUser);
      const list = rows[0] && rows[0].payload && Array.isArray(rows[0].payload.messages) ? rows[0].payload.messages : [];
      message = list.find((m) => m && m.id === messageId) || null;
    }
    if (!message) return bad(response, 404, "Message not saved yet");
    if (message.senderUserId && message.senderUserId !== me.id) return bad(response, 403, "Not your message");

    // One alert per message.
    const claim = await fetch(url + "/rest/v1/push_sent", { method: "POST", headers: { ...asServer, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ message_id: orgId + ":" + messageId }) });
    if (claim.status === 409) return response.status(200).json({ ok: true, sent: 0, repeat: true });
    if (!claim.ok) throw new Error("Supabase " + claim.status);

    const fromClient = (message.senderRole || (message.from === "coach" ? "trainer" : "client")) === "client";
    let recipients = [];
    if (fromClient) {
      const staff = await get("/rest/v1/memberships?select=user_id&organization_id=eq." + q(orgId) + "&is_active=eq.true&role=in.(owner,trainer)", asServer);
      const ids = staff.map((m) => m.user_id);
      recipients = message.recipientUserId && ids.includes(message.recipientUserId) ? [message.recipientUserId] : ids;
    } else if (client.auth_user_id) recipients = [client.auth_user_id];
    recipients = recipients.filter((id) => id && id !== me.id);
    if (!recipients.length) return response.status(200).json({ ok: true, sent: 0 });

    const subs = await get("/rest/v1/push_subscriptions?select=id,endpoint&user_id=in.(" + recipients.map(q).join(",") + ")", asServer);
    const key = vapidKey(publicKey, privateKey);
    let sent = 0;
    await Promise.all(subs.map(async (sub) => {
      let host = ""; try { const u = new URL(sub.endpoint); host = u.protocol === "https:" ? u.hostname : ""; } catch (_) {}
      if (!PUSH_HOSTS.test(host)) return;
      const r = await fetch(sub.endpoint, { method: "POST", headers: { Authorization: vapidHeader(sub.endpoint, publicKey, key), TTL: "86400", Urgency: "high", "Content-Length": "0" } }).catch(() => null);
      if (r && (r.status === 404 || r.status === 410)) {
        await fetch(url + "/rest/v1/push_subscriptions?id=eq." + q(sub.id), { method: "DELETE", headers: asServer }).catch(() => null);
      } else if (r && r.ok) sent += 1;
    }));
    return response.status(200).json({ ok: true, sent });
  } catch (error) {
    return bad(response, 502, (error && error.message) || "Alert could not be sent");
  }
};
