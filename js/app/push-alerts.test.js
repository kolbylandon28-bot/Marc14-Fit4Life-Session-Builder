/* Alerts: who gets one, who doesn't, and that the signed key is valid.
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
    if (u.includes("/rest/v1/client_profiles") && h.apikey === "service") return json((o.clients || []).filter((c) => u.includes("auth_user_id=eq." + c.auth_user_id)));
    if (u.includes("/rest/v1/client_profiles")) return json(o.clients);
    if (u.includes("/rest/v1/registration_requests")) return json((o.regs || []).filter((x) => u.includes("id=eq." + x.id) && u.includes("user_id=eq." + x.user_id) && x.status === "pending"));
    if (u.includes("/rest/v1/sync_records")) return json([{ payload: u.includes("client_plan") ? { assignments: o.assignments || [] } : { messages: o.messages, checkIns: o.checkIns || [], progress: o.progress || [], workoutRequests: o.requests || [], assignmentStates: o.states || [], clientConsultation: o.consult || {} } }]);
    if (u.includes("/rest/v1/push_sent")) { const id = JSON.parse(init.body).message_id; if (state.claimed.has(id)) return json({}, 409); state.claimed.add(id); return json({}, 201); }
    if (u.includes("/rest/v1/memberships")) { assert.strictEqual(h.apikey, "service"); return json(o.staff); }
    if (u.includes("/rest/v1/push_subscriptions") && init.method === "DELETE") { state.deleted.push(u); return json({}, 204); }
    if (u.includes("/rest/v1/push_subscriptions")) { const ids = decodeURIComponent(u.split("user_id=in.(")[1]).replace(")", "").split(","); return json(o.subs.filter((s) => ids.includes(s.user))); }
    state.pushes.push({ u, h: init.headers, body: init.body }); return json({}, o.pushStatus || 201);
  };
  return state;
}
async function send(o, token = "good", extra = {}) {
  const state = world(o); let status = 0, out = null;
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(b) { out = b; return this; } };
  delete require.cache[require.resolve(path.join(root, "api/notify-message.js"))];
  await require(path.join(root, "api/notify-message.js"))({ method: "POST", headers: { authorization: "Bearer " + token }, body: { profileId: "p1", messageId: "m1", organizationId: ORG, ...extra } }, res);
  return { status, out, state };
}
const base = () => ({
  me: "client-user", clients: [{ id: "c1", auth_user_id: "client-user" }],
  messages: [{ id: "m1", senderRole: "client", senderUserId: "client-user", recipientUserId: "trainer-a" }],
  staff: [{ user_id: "trainer-a", role: "trainer" }, { user_id: "owner-b", role: "owner" }],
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
  await check("a device without lock keys gets a blank alert", async () => {
    const r = await send(base()); assert.strictEqual(r.state.pushes[0].body, undefined); assert.strictEqual(r.state.pushes[0].h["Content-Length"], "0");
  });
  const phone = () => { const ecdh = crypto.createECDH("prime256v1"); ecdh.generateKeys(); const auth = crypto.randomBytes(16); return { ecdh, auth, p256dh: b64url(ecdh.getPublicKey()), authB: b64url(auth) }; };
  const open = (dev, buf) => {  // what the phone's browser does (RFC 8291)
    const salt = buf.subarray(0, 16), idlen = buf[20], asPub = buf.subarray(21, 21 + idlen), ct = buf.subarray(21 + idlen);
    const shared = dev.ecdh.computeSecret(asPub), ua = dev.ecdh.getPublicKey();
    const ikm = Buffer.from(crypto.hkdfSync("sha256", shared, dev.auth, Buffer.concat([Buffer.from("WebPush: info\0"), ua, asPub]), 32));
    const cek = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: aes128gcm\0"), 16));
    const nonce = Buffer.from(crypto.hkdfSync("sha256", ikm, salt, Buffer.from("Content-Encoding: nonce\0"), 12));
    const d = crypto.createDecipheriv("aes-128-gcm", cek, nonce); d.setAuthTag(ct.subarray(ct.length - 16));
    const plain = Buffer.concat([d.update(ct.subarray(0, ct.length - 16)), d.final()]);
    return JSON.parse(plain.subarray(0, plain.lastIndexOf(2)).toString());
  };
  const withKeys = (o, who) => { const dev = phone(); o.subs = [{ id: "k1", user: who, endpoint: "https://fcm.googleapis.com/fcm/send/k", p256dh: dev.p256dh, auth: dev.authB }]; return dev; };
  await check("the phone can read the alert, and it names no one", async () => {
    const o = base(); const dev = withKeys(o, "trainer-a"); const r = await send(o);
    assert.strictEqual(r.state.pushes[0].h["Content-Encoding"], "aes128gcm");
    const note = open(dev, r.state.pushes[0].body); assert.strictEqual(note.title, "New message"); assert.ok(!/client-user|c1|p1/.test(JSON.stringify(note)));
  });
  await check("a pain report alerts the client's trainer, marked urgent", async () => {
    const o = base(); o.progress = [{ id: "m1", type: "pain" }]; const dev = withKeys(o, "trainer-a");
    const r = await send(o, "good", { kind: "pain", trainerHint: "trainer-a" });
    assert.strictEqual(r.state.pushes.length, 1); assert.strictEqual(r.state.pushes[0].h.Urgency, "high"); assert.strictEqual(open(dev, r.state.pushes[0].body).title, "Pain reported");
  });
  await check("a logged set is not a pain report", async () => { const o = base(); o.progress = [{ id: "m1", type: "set" }]; withKeys(o, "trainer-a"); const r = await send(o, "good", { kind: "pain" }); assert.strictEqual(r.status, 404); });
  await check("check-ins and workout requests reach trainers", async () => {
    for (const [kind, field, title] of [["checkin", "checkIns", "New check-in"], ["request", "requests", "Workout request"]]) {
      const o = base(); o[field] = [{ id: "m1" }]; const dev = withKeys(o, "owner-b"); const r = await send(o, "good", { kind });
      assert.strictEqual(open(dev, r.state.pushes[0].body).title, title, kind);
    }
  });
  await check("a new workout alerts the client", async () => {
    const o = base(); o.me = "trainer-a"; o.assignments = [{ id: "m1" }]; const dev = withKeys(o, "client-user");
    const r = await send(o, "good", { kind: "assignment" }); assert.strictEqual(open(dev, r.state.pushes[0].body).title, "New workout");
  });
  await check("a client can't fake a workout alert; a trainer can't fake a pain report", async () => {
    const a = base(); a.assignments = [{ id: "m1" }]; assert.strictEqual((await send(a, "good", { kind: "assignment" })).status, 403);
    const b = base(); b.me = "trainer-a"; b.progress = [{ id: "m1", type: "pain" }]; assert.strictEqual((await send(b, "good", { kind: "pain" })).status, 403);
  });
  const titleFor = async (o, extra, who = "trainer-a") => { const dev = withKeys(o, who); const r = await send(o, "good", extra); assert.strictEqual(r.status, 200, JSON.stringify(r.out)); return r.state.pushes[0] ? open(dev, r.state.pushes[0].body) : null; };
  await check("a rough check-in is flagged; a normal one is not", async () => {
    const a = base(); a.checkIns = [{ id: "m1", sleep: 1, stress: 2, energy: 3 }]; assert.strictEqual((await titleFor(a, { kind: "checkin" })).title, "Check-in needs a look");
    const b = base(); b.checkIns = [{ id: "m1", sleep: 4, stress: 2, energy: 4 }]; assert.strictEqual((await titleFor(b, { kind: "checkin" })).title, "New check-in");
    const c = base(); c.checkIns = [{ id: "m1", sleep: null, stress: null, energy: 1 }]; assert.strictEqual((await titleFor(c, { kind: "checkin" })).title, "New check-in");
  });
  await check("a finished workout alerts; a personal best says so", async () => {
    const a = base(); a.states = [{ id: "m1", status: "completed" }]; assert.strictEqual((await titleFor(a, { kind: "finished" })).title, "Workout finished");
    const b = base(); b.states = [{ id: "m1", status: "completed", clientReview: { personalRecords: ["Back squat"] } }]; const t = await titleFor(b, { kind: "finished" });
    assert.strictEqual(t.title, "New personal best"); assert.ok(!/squat/i.test(JSON.stringify(t)));
    const c = base(); c.states = [{ id: "m1", status: "in_progress" }]; withKeys(c, "trainer-a"); assert.strictEqual((await send(c, "good", { kind: "finished" })).status, 404);
  });
  await check("a submitted questionnaire alerts the trainer", async () => {
    const o = base(); o.consult = { lastClientSubmittedAt: "2026-12-15T10:00:00.000Z" }; assert.strictEqual((await titleFor(o, { kind: "health", itemId: "2026-12-15T10:00:00.000Z" })).title, "Health details updated");
    const p = base(); p.consult = { lastClientSubmittedAt: "2026-12-14T10:00:00.000Z" }; withKeys(p, "trainer-a"); assert.strictEqual((await send(p, "good", { kind: "health", itemId: "2026-12-15T10:00:00.000Z" })).status, 404);
  });
  await check("an access request alerts staff, no name or email in it", async () => {
    const o = base(); o.me = "new-person"; o.regs = [{ id: "req1", user_id: "new-person", status: "pending", requested_role: "client" }];
    const t = await titleFor(o, { kind: "access", itemId: "req1", profileId: "" }); assert.strictEqual(t.title, "Access request"); assert.ok(!/new-person|@/.test(JSON.stringify(t)));
  });
  await check("a trainer access request goes to owners only", async () => {
    const o = base(); o.me = "new-person"; o.regs = [{ id: "req1", user_id: "new-person", status: "pending", requested_role: "trainer" }];
    const r1 = await send(o, "good", { kind: "access", itemId: "req1" }); assert.deepStrictEqual(r1.state.pushes.map((p) => p.u), ["https://web.push.apple.com/xyz"]);
  });
  await check("someone else's access request: no alert", async () => {
    const o = base(); o.me = "intruder"; o.regs = [{ id: "req1", user_id: "new-person", status: "pending" }]; assert.strictEqual((await send(o, "good", { kind: "access", itemId: "req1" })).status, 404);
  });
  await check("a new client joining alerts staff once", async () => {
    const o = base(); const t = await titleFor(o, { kind: "joined", itemId: "", profileId: "" }); assert.strictEqual(t.title, "New client joined");
    const again = base(); again.claimed = [ORG + ":joined:c1"]; assert.strictEqual((await send(again, "good", { kind: "joined" })).out.repeat, true);
    const nobody = base(); nobody.me = "stranger"; assert.strictEqual((await send(nobody, "good", { kind: "joined" })).status, 404);
  });
  await check("the same item never alerts twice, per kind", async () => {
    const o = base(); o.checkIns = [{ id: "m1" }]; o.claimed = [ORG + ":checkin:m1"]; const r = await send(o, "good", { kind: "checkin" }); assert.strictEqual(r.out.repeat, true);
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
  await check("the same message never alerts twice", async () => { const o = base(); o.claimed = [ORG + ":message:m1"]; const r = await send(o); assert.strictEqual(r.out.repeat, true); assert.strictEqual(r.state.pushes.length, 0); });
  await check("a device that turned alerts off is removed", async () => { const o = base(); o.pushStatus = 410; const r = await send(o); assert.strictEqual(r.state.deleted.length, 1); });
  await check("only real push services are ever called", async () => { const o = base(); o.subs[0].endpoint = "https://evil.example/hook"; const r = await send(o); assert.strictEqual(r.state.pushes.length, 0); });
  await check("the background worker shows a text-free alert and opens the app", () => {
    const sw = read("sw.js"); assert.ok(/addEventListener\("push"/.test(sw)); assert.ok(/"New message"/.test(sw)); assert.ok(/event\.data\.json\(\)/.test(sw)); assert.ok(/addEventListener\("notificationclick"/.test(sw));
  });
  await check("the alert script is loaded and cached offline", () => { assert.ok(/js\/app\/push-alerts\.js\?v=/.test(read("index.html"))); assert.ok(/\/js\/app\/push-alerts\.js\?v=/.test(read("sw.js"))); });
  await check("both send buttons ask for an alert", () => { const app = read("js/app/program-app.js"); assert.strictEqual((app.match(/notifyMessageSent\(profile\.id,/g) || []).length, 2); });
  await check("pain, check-in, request and new workouts each ask for an alert", () => {
    assert.ok(/notifyEvent\("pain"/.test(read("js/app/program-app.js"))); assert.ok(/notifyEvent\("checkin"/.test(read("js/trainer/coaching-support.js")));
    assert.ok(/notifyEvent\("request"/.test(read("js/app/action-calendar.js"))); assert.ok(/notifyNewAssignments\(before,items\)/.test(read("js/app/navigation.js")));
    assert.ok(/notifyEvent\("health"/.test(read("js/app/client-consultation.js"))); const cs = read("cloud-sync.js");
    assert.ok(/kind: "access"/.test(cs)); assert.ok(/kind: "joined"/.test(cs)); assert.ok(/don't match an account/.test(cs));
  });
  await check("new workouts: one alert per client, only fresh ones, trainers only", () => {
    const calls = []; const ctx = { window: { fit4lifeCloudRole: "trainer" }, notifyEvent: (...a) => calls.push(a) };
    const src = read("js/app/push-alerts.js"); const fn = new Function("window", "notifyEvent", src.slice(src.indexOf("function cloudRoleForAlerts")).replace(/async function notifyEvent[\s\S]*?\n}\n/, "") + "; return notifyNewAssignments;")(ctx.window, ctx.notifyEvent);
    const now = new Date().toISOString(), old = new Date(Date.now() - 3 * 3600e3).toISOString();
    fn([{ id: "a0" }], [{ id: "a0", status: "assigned", profileId: "p1", assignedAt: now }, { id: "a1", status: "assigned", profileId: "p1", assignedAt: now }, { id: "a2", status: "assigned", profileId: "p1", assignedAt: now }, { id: "a3", status: "assigned", profileId: "p2", assignedAt: old }, { id: "a4", status: "completed", profileId: "p3", assignedAt: now }]);
    assert.deepStrictEqual(calls, [["assignment", "p1", "a1"]]);
    ctx.window.fit4lifeCloudRole = "client"; calls.length = 0; fn([], [{ id: "b1", status: "assigned", profileId: "p1", assignedAt: now }]); assert.strictEqual(calls.length, 0);
    fn([{ id: "b1", status: "in_progress" }, { id: "b2", status: "completed" }], [{ id: "b1", status: "completed", profileId: "p1" }, { id: "b2", status: "completed", profileId: "p1" }]);
    assert.deepStrictEqual(calls, [["finished", "p1", "b1", ""]]);
  });
  await check("the Supabase file stores no email or phone", () => {
    const sql = read("RUN-THIS-IN-SUPABASE-PUSH-ALERTS.sql"); const table = sql.slice(sql.indexOf("create table if not exists public.push_subscriptions"), sql.indexOf(");"));
    assert.ok(!/email|phone/i.test(table)); assert.ok(/enable row level security/.test(sql));
  });
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
