const crypto = require("crypto");
/* Sends an alert to the other side when something happens: a message, a check-in, a pain
   report, a workout request, or a new workout. The caller's own sign-in proves they can see
   the item and are the right person to have made it. Alerts name the kind of event only:
   no client names, no health details. */

const PUSH_HOSTS = /(^|\.)(fcm\.googleapis\.com|push\.services\.mozilla\.com|web\.push\.apple\.com|notify\.windows\.com)$/;
// record + list hold the item; from = who may send it.
const KINDS = {
  message:    { record: "client_activity", list: "messages",        from: "either" },
  checkin:    { record: "client_activity", list: "checkIns",        from: "client", title: "New check-in",   body: "A client sent a check-in." },
  pain:       { record: "client_activity", list: "progress",        from: "client", title: "Pain reported",  body: "A client reported pain. Open the app to review it.", match: (i) => i.type === "pain" },
  request:    { record: "client_activity", list: "workoutRequests", from: "client", title: "Workout request", body: "A client is ready for their next workout." },
  assignment: { record: "client_plan",     list: "assignments",     from: "staff",  title: "New workout",    body: "Your trainer assigned you a workout." },
};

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
// RFC 8291 (aes128gcm): only the receiving device can read the alert text.
function encryptPayload(text, p256dh, authSecret) {
  const uaPublic = fromB64url(p256dh), auth = fromB64url(authSecret);
  if (uaPublic.length !== 65 || auth.length !== 16) return null;
  const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey(), shared = ecdh.computeSecret(uaPublic);
  const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, auth, Buffer.concat([Buffer.from("WebPush: info\0"), uaPublic, asPublic]), 32));
  const salt = crypto.randomBytes(16);
  const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
  const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
  const cipher = crypto.createCipheriv("aes-128-gcm", cek, nonce);
  const sealed = Buffer.concat([cipher.update(Buffer.concat([Buffer.from(text), Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]);
  const rs = Buffer.alloc(4); rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([65]), asPublic, sealed]);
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
  const kindName = String(body && body.kind || "message"), kind = KINDS[kindName];
  const profileId = String(body && body.profileId || ""), itemId = String(body && (body.itemId || body.messageId) || "");
  const orgId = String(body && body.organizationId || ""), trainerHint = String(body && body.trainerHint || "");
  if (!kind) return bad(response, 400, "Unknown alert");
  if (!/^[\w:.-]{1,120}$/.test(profileId) || !/^[\w:.-]{1,120}$/.test(itemId) || !/^[0-9a-f-]{36}$/i.test(orgId)) return bad(response, 400, "Missing item");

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
    let item = null;
    for (let attempt = 0; attempt < 4 && !item; attempt += 1) {
      if (attempt) await new Promise((r) => setTimeout(r, 1500));
      const rows = await get("/rest/v1/sync_records?select=payload&client_id=eq." + q(client.id) + "&record_type=eq." + kind.record + "&record_key=eq.main&limit=1", asUser);
      const list = rows[0] && rows[0].payload && Array.isArray(rows[0].payload[kind.list]) ? rows[0].payload[kind.list] : [];
      item = list.find((i) => i && String(i.id) === itemId && (!kind.match || kind.match(i))) || null;
    }
    if (!item) return bad(response, 404, "Not saved yet");

    const staff = (await get("/rest/v1/memberships?select=user_id&organization_id=eq." + q(orgId) + "&is_active=eq.true&role=in.(owner,trainer)", asServer)).map((m) => m.user_id);
    const callerIsClient = client.auth_user_id === me.id, callerIsStaff = staff.includes(me.id);
    let from = kind.from;
    if (from === "either") {
      from = (item.senderRole || (item.from === "coach" ? "trainer" : "client")) === "client" ? "client" : "staff";
      if (item.senderUserId && item.senderUserId !== me.id) return bad(response, 403, "Not yours");
    }
    if (from === "client" ? !callerIsClient : !callerIsStaff) return bad(response, 403, "Not yours");

    // One alert per item.
    const claim = await fetch(url + "/rest/v1/push_sent", { method: "POST", headers: { ...asServer, "Content-Type": "application/json", Prefer: "return=minimal" }, body: JSON.stringify({ message_id: orgId + ":" + kindName + ":" + itemId }) });
    if (claim.status === 409) return response.status(200).json({ ok: true, sent: 0, repeat: true });
    if (!claim.ok) throw new Error("Supabase " + claim.status);

    let recipients;
    if (from === "client") {
      const named = kindName === "message" ? item.recipientUserId : trainerHint;
      recipients = named && staff.includes(named) ? [named] : staff;
    } else recipients = client.auth_user_id ? [client.auth_user_id] : [];
    recipients = recipients.filter((id) => id && id !== me.id);
    if (!recipients.length) return response.status(200).json({ ok: true, sent: 0 });

    const text = kindName === "message"
      ? { title: "New message", body: from === "client" ? "A client sent you a message." : "Your trainer replied." }
      : { title: kind.title, body: kind.body };
    const payload = JSON.stringify({ kind: kindName, title: text.title, body: text.body });

    const subs = await get("/rest/v1/push_subscriptions?select=id,endpoint,p256dh,auth&user_id=in.(" + recipients.map(q).join(",") + ")", asServer);
    const key = vapidKey(publicKey, privateKey);
    let sent = 0;
    await Promise.all(subs.map(async (sub) => {
      let host = ""; try { const u = new URL(sub.endpoint); host = u.protocol === "https:" ? u.hostname : ""; } catch (_) {}
      if (!PUSH_HOSTS.test(host)) return;
      const sealed = sub.p256dh && sub.auth ? encryptPayload(payload, sub.p256dh, sub.auth) : null;
      const headers = { Authorization: vapidHeader(sub.endpoint, publicKey, key), TTL: "86400", Urgency: kindName === "pain" ? "high" : "normal" };
      if (sealed) { headers["Content-Encoding"] = "aes128gcm"; headers["Content-Type"] = "application/octet-stream"; } else headers["Content-Length"] = "0";
      const r = await fetch(sub.endpoint, { method: "POST", headers, body: sealed || undefined }).catch(() => null);
      if (r && (r.status === 404 || r.status === 410)) {
        await fetch(url + "/rest/v1/push_subscriptions?id=eq." + q(sub.id), { method: "DELETE", headers: asServer }).catch(() => null);
      } else if (r && r.ok) sent += 1;
    }));
    return response.status(200).json({ ok: true, sent });
  } catch (error) {
    return bad(response, 502, (error && error.message) || "Alert could not be sent");
  }
};
