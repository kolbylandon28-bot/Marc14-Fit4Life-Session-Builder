/* Rejecting an access request deletes the sign-in, but only when nothing ties it to the app.
   Run:  node js/app/delete-rejected-account.test.js */
const path = require("path"), assert = require("assert");
const root = path.join(__dirname, "../..");
Object.assign(process.env, { SUPABASE_URL: "https://db.test", SUPABASE_ANON_KEY: "anon", SUPABASE_SERVICE_ROLE_KEY: "service" });
let passed = 0, failed = 0;
const check = async (n, f) => { try { await f(); passed++; console.log("  PASS  " + n); } catch (e) { failed++; console.log("  FAIL  " + n + "\n          " + e.message); } };
const ORG = "11111111-1111-1111-1111-111111111111", OTHER = "22222222-2222-2222-2222-222222222222";

async function run(o) {
  const state = { deletedRequests: 0, deletedUsers: [] };
  global.fetch = async (u, init = {}) => {
    const json = (b, s = 200) => ({ ok: s < 300, status: s, json: async () => b });
    if (u.includes("/auth/v1/user")) return json({ id: o.me });
    if (u.includes("/auth/v1/admin/users/")) { state.deletedUsers.push(decodeURIComponent(u.split("/users/")[1])); return json({}, o.adminStatus || 200); }
    if (u.includes("/rest/v1/registration_requests") && init.method === "DELETE") { state.deletedRequests++; return json({}, 204); }
    if (u.includes("/rest/v1/registration_requests?select=id,user_id")) return json(o.req ? [o.req] : []);
    if (u.includes("/rest/v1/registration_requests")) return json(o.otherOrgRequest ? [{ id: "x" }] : []);
    if (u.includes("/rest/v1/memberships") && u.includes("user_id=eq." + o.me)) return json(o.myRoles.map((role) => ({ role })));
    if (u.includes("/rest/v1/memberships")) return json(o.targetMember ? [{ organization_id: OTHER }] : []);
    if (u.includes("/rest/v1/client_profiles")) return json(o.targetClient ? [{ id: "c1" }] : []);
    throw new Error("unexpected " + u);
  };
  let status = 0, out = null;
  const res = { setHeader() {}, status(s) { status = s; return this; }, json(b) { out = b; return this; } };
  delete require.cache[require.resolve(path.join(root, "api/delete-rejected-account.js"))];
  await require(path.join(root, "api/delete-rejected-account.js"))({ method: "POST", headers: { authorization: "Bearer t" }, body: { requestId: "req1" } }, res);
  return { status, out, state };
}
const base = () => ({ me: "trainer-a", myRoles: ["trainer"], req: { id: "req1", user_id: "stranger", organization_id: ORG, requested_role: "client", status: "rejected" } });

(async () => {
  await check("a rejected stranger: request and sign-in both deleted", async () => {
    const r = await run(base()); assert.strictEqual(r.out.accountRemoved, true); assert.deepStrictEqual(r.state.deletedUsers, ["stranger"]); assert.strictEqual(r.state.deletedRequests, 1);
  });
  await check("not rejected yet: nothing deleted", async () => {
    const o = base(); o.req.status = "pending"; const r = await run(o); assert.strictEqual(r.status, 409); assert.strictEqual(r.state.deletedUsers.length + r.state.deletedRequests, 0);
  });
  await check("a client account cannot delete anyone", async () => {
    const o = base(); o.myRoles = ["client"]; const r = await run(o); assert.strictEqual(r.status, 403); assert.strictEqual(r.state.deletedUsers.length, 0);
  });
  await check("a trainer cannot delete a trainer request; an owner can", async () => {
    const o = base(); o.req.requested_role = "trainer"; assert.strictEqual((await run(o)).status, 403);
    o.myRoles = ["owner"]; assert.strictEqual((await run(o)).out.accountRemoved, true);
  });
  await check("a member of any branch keeps their account", async () => {
    const o = base(); o.targetMember = true; const r = await run(o); assert.strictEqual(r.out.accountRemoved, false); assert.strictEqual(r.state.deletedUsers.length, 0); assert.strictEqual(r.state.deletedRequests, 1);
  });
  await check("someone linked to a client profile keeps their account", async () => {
    const o = base(); o.targetClient = true; const r = await run(o); assert.strictEqual(r.out.accountRemoved, false); assert.strictEqual(r.state.deletedUsers.length, 0);
  });
  await check("someone who asked another branch keeps their account", async () => {
    const o = base(); o.otherOrgRequest = true; const r = await run(o); assert.strictEqual(r.out.accountRemoved, false); assert.strictEqual(r.state.deletedUsers.length, 0);
  });
  await check("you can never delete yourself", async () => {
    const o = base(); o.req.user_id = "trainer-a"; const r = await run(o); assert.strictEqual(r.status, 400); assert.strictEqual(r.state.deletedUsers.length, 0);
  });
  await check("a request from another branch: not allowed", async () => {
    const o = base(); o.myRoles = []; const r = await run(o); assert.strictEqual(r.status, 403);
  });
  await check("both reject buttons warn that it can't be undone", () => {
    const fs = require("fs"); const cs = fs.readFileSync(path.join(root, "cloud-sync.js"), "utf8"), app = fs.readFileSync(path.join(root, "js/app/program-app.js"), "utf8");
    assert.ok(/delete their sign-in\? This can't be undone/.test(cs)); assert.ok(/Their sign-in is deleted too/.test(app)); assert.ok(/removeRejectedAccount\(requestId\)/.test(cs));
  });
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
