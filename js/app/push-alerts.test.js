/* Message alerts: who gets one, who doesn't, and that the signed key is valid.
   Run:  node js/app/push-alerts.test.js */
const fs = require("fs"), path = require("path"), assert = require("assert"), crypto = require("crypto");
const root = path.join(__dirname, "../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let passed = 0, failed = 0;
const check = async (n, f) => { try { await f(); passed++; console.log("  PASS  " + n); } catch (e) { failed++; console.log("  FAIL  " + n + "\n          " + e.message); } };
const b64url = (b) => Buffer.from(b).toString("base64").replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");

const { publicKey: pubObj, privateKey: privObj } = crypto.generateKeyPairSync("ec", { namedCurve: "P-256" });
const jwk = privObj.export({ format: "jwk" });
const pubRaw = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, "base64"), Buffer.from(jwk.y, "base64")]);
Object.assign(process.env, { SUPABASE_URL: "https://db.test", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service", VAPID_PUBLIC_KEY: b64url(pubRaw), VAPID_PRIVATE_KEY: jwk.d });
const ORG = "11111111-1111-1111-1111-111111111111";

function world(o) {
  const state = { pushes: [], claimed: new Set(o.claimed || []), deleted: [] };
  global.fetch = async (u, init = {}) => {
    const h = init.headers || {}, json = (b, s = 200) => ({ ok: s < 300, status: s, json: async () => b, text: async () => JSON.stringify(b) });
    if (u.startsWith("https://db.test/auth/v1/user")) return h.Authorization === "Bearer good" ? json({ id: o.me }) : json({}, 401);
    if (u.includes("/rest/v1/client_profiles")) return json(h.apikey === "anon" ? o.clients : []);
    if (u.includes("/rest/v1/sync_records")) return json([{ payload: { messages: o.messages } }]);
    if (u.includes("/rest/v1/push_sent")) { const id = JSON.parse(init.body).message_id; if (state.claimed.has(id)) return json({}, 409); state.claimed.add(id); return json({}, 201); }
    if (u.includes("/rest/v1/memberships")) { assert.strictEqual(h.apikey, "service"); return json(o.staff); }
    if (u.includes("/rest/v1/push_subscriptions") && init.method === "DELETE") { state.deleted.push(u); return json({}, 204); }
    if (u.includes("/rest/v1/push_subscriptions")) { const ids = decodeURIComponent(u.split("user_id=in.(")[1]).replace(")", "").split(","); return json(o.subs.filter((s) => ids.includes(s.user))); }
    state.pushes.push({ u, h: init.headers, body: init.body }); return json({}, o.pushStatus || 201);
  };
  return state;
}
async function send(o, token = "good") {
  const state = world(o); let status = 0, out = null;
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(b) { out = b; return this; } };
  delete require.cache[require.resolve(path.join(root, "api/notify-message.js"))];
  await require(path.join(root, "api/notify-message.js"))({ method: "POST", headers: { authorization: "Bearer " + token }, body: { profileId: "p1", messageId: "m1", organizationId: ORG } }, res);
  return { status, out, state };
}
const base = () => ({
  me: "client-user", clients: [{ id: "c1", auth_user_id: "client-user" }],
  messages: [{ id: "m1", senderRole: "client", senderUserId: "client-user", recipientUserId: "trainer-a" }],
  staff: [{ user_id: "trainer-a" }, { user_id: "owner-b" }],
  subs: [{ id: "s1", user: "trainer-a", endpoint: "https://fcm.googleapis.com/fcm/send/abc" }, { id: "s2", user: "owner-b", endpoint: "https://web.push.apple.com/xyz" }, { id: "s3", user: "client-user", endpoint: "https://fcm.googleapis.com/fcm/send/mine" }],
});

(async () => {
  await check("a client message alerts their own trainer only", async () => {
    const r = await send(base()); assert.strictEqual(r.status, 200); assert.strictEqual(r.out.sent, 1);
    assert.deepStrictEqual(r.state.pushes.map((p) => p.u), ["https://fcm.googleapis.com/fcm/send/abc"]);
  });
  await check("no assigned trainer: every trainer and owner, never the sender", async () => {
    const o = base(); o.messages[0].recipientUserId = ""; const r = await send(o);
    assert.deepStrictEqual(r.state.pushes.map((p) => p.u).sort(), ["https://fcm.googleapis.com/fcm/send/abc", "https://web.push.apple.com/xyz"]);
  });
  await check("a trainer reply alerts the client", async () => {
    const o = base(); o.me = "trainer-a"; o.messages = [{ id: "m1", senderRole: "trainer", senderUserId: "trainer-a" }];
    const r = await send(o); assert.deepStrictEqual(r.state.pushes.map((p) => p.u), ["https://fcm.googleapis.com/fcm/send/mine"]);
  });
  await check("the alert carries no message text", async () => {
    const r = await send(base()); assert.strictEqual(r.state.pushes[0].body, undefined); assert.strictEqual(r.state.pushes[0].h["Content-Length"], "0");
  });
  await check("the signed key verifies against the public key", async () => {
    const r = await send(base()); const m = /^vapid t=([^,]+), k=(.+)$/.exec(r.state.pushes[0].h.Authorization);
    const [h, b, s] = m[1].split("."); const claims = JSON.parse(Buffer.from(b, "base64").toString());
    assert.strictEqual(claims.aud, "https://fcm.googleapis.com"); assert.strictEqual(m[2], process.env.VAPID_PUBLIC_KEY);
    assert.ok(crypto.verify("sha256", Buffer.from(h + "." + b), { key: pubObj, dsaEncoding: "ieee-p1363" }, Buffer.from(s.replace(/-/g, "+").replace(/_/g, "/"), "base64")));
  });
  await check("signed out: refused", async () => { const r = await send(base(), "bad"); assert.strictEqual(r.status, 401); assert.strictEqual(r.state.pushes.length, 0); });
  await check("someone else's message: refused", async () => { const o = base(); o.me = "intruder"; const r = await send(o); assert.strictEqual(r.status, 403); assert.strictEqual(r.state.pushes.length, 0); });
  await check("a client the caller cannot see: refused", async () => { const o = base(); o.clients = []; const r = await send(o); assert.strictEqual(r.status, 404); });
  await check("the same message never alerts twice", async () => { const o = base(); o.claimed = [ORG + ":m1"]; const r = await send(o); assert.strictEqual(r.out.repeat, true); assert.strictEqual(r.state.pushes.length, 0); });
  await check("a device that turned alerts off is removed", async () => { const o = base(); o.pushStatus = 410; const r = await send(o); assert.strictEqual(r.state.deleted.length, 1); });
  await check("only real push services are ever called", async () => { const o = base(); o.subs[0].endpoint = "https://evil.example/hook"; const r = await send(o); assert.strictEqual(r.state.pushes.length, 0); });
  await check("the background worker shows a text-free alert and opens the app", () => {
    const sw = read("sw.js"); assert.ok(/addEventListener\("push"/.test(sw)); assert.ok(/showNotification\("New message"/.test(sw)); assert.ok(/addEventListener\("notificationclick"/.test(sw));
  });
  await check("the alert script is loaded and cached offline", () => { assert.ok(/js\/app\/push-alerts\.js\?v=/.test(read("index.html"))); assert.ok(/\/js\/app\/push-alerts\.js\?v=/.test(read("sw.js"))); });
  await check("both send buttons ask for an alert", () => { const app = read("js/app/program-app.js"); assert.strictEqual((app.match(/notifyMessageSent\(profile\.id,/g) || []).length, 2); });
  await check("the Supabase file stores no email or phone", () => {
    const sql = read("RUN-THIS-IN-SUPABASE-PUSH-ALERTS.sql"); const table = sql.slice(sql.indexOf("create table if not exists public.push_subscriptions"), sql.indexOf(");"));
    assert.ok(!/email|phone/i.test(table)); assert.ok(/enable row level security/.test(sql));
  });
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
