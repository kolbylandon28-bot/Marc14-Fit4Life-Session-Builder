/* After a trainer rejects an access request: remove the request and the person's sign-in.
   Only runs on a request already marked rejected by the reject step, and never deletes an
   account that belongs to any branch, is linked to a client, or asked another branch. */
function bad(response, status, message) {
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  return response.status(status).json({ ok: false, error: message });
}

module.exports = async function deleteRejectedAccount(request, response) {
  response.setHeader("Cache-Control", "no-store");
  if (request.method !== "POST") return bad(response, 405, "POST only");
  const url = (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || "").replace(/\/$/, "");
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.SUPABASE_PUBLISHABLE_KEY
    || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || "";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || "";
  if (!url || !anonKey || !serviceKey) return bad(response, 503, "Supabase is not configured on this deployment.");

  const token = String(request.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return bad(response, 401, "Sign in first");
  let body = request.body;
  if (typeof body === "string") { try { body = JSON.parse(body); } catch (_) { return bad(response, 400, "Body was not JSON"); } }
  const requestId = String(body && body.requestId || "");
  if (!/^[\w-]{1,80}$/.test(requestId)) return bad(response, 400, "Missing request");

  const asServer = { apikey: serviceKey, Authorization: "Bearer " + serviceKey };
  const get = async (path) => { const r = await fetch(url + path, { headers: asServer }); if (!r.ok) throw new Error("Supabase " + r.status); return r.json(); };
  const q = encodeURIComponent;

  try {
    const me = await fetch(url + "/auth/v1/user", { headers: { apikey: anonKey, Authorization: "Bearer " + token } }).then((r) => (r.ok ? r.json() : null));
    if (!me || !me.id) return bad(response, 401, "Sign in first");

    const req = (await get("/rest/v1/registration_requests?select=id,user_id,organization_id,requested_role,status&id=eq." + q(requestId) + "&limit=1"))[0];
    if (!req) return bad(response, 404, "No such request");
    if (req.status !== "rejected") return bad(response, 409, "Reject the request first");

    // Same rule as rejecting: trainers handle client requests, owners handle trainer requests.
    const mine = await get("/rest/v1/memberships?select=role&user_id=eq." + q(me.id) + "&organization_id=eq." + q(req.organization_id) + "&is_active=eq.true");
    const roles = mine.map((m) => m.role);
    const allowed = req.requested_role === "trainer" ? roles.includes("owner") : roles.includes("owner") || roles.includes("trainer");
    if (!allowed) return bad(response, 403, "Not allowed");
    const target = req.user_id;
    if (!target || target === me.id) return bad(response, 400, "That account can't be removed here");

    // Anything tying this person to the app keeps the account.
    const [memberships, clients, otherRequests] = await Promise.all([
      get("/rest/v1/memberships?select=organization_id&user_id=eq." + q(target) + "&limit=1"),
      get("/rest/v1/client_profiles?select=id&auth_user_id=eq." + q(target) + "&limit=1"),
      get("/rest/v1/registration_requests?select=id&user_id=eq." + q(target) + "&organization_id=neq." + q(req.organization_id) + "&limit=1"),
    ]);
    const keep = memberships.length || clients.length || otherRequests.length;

    const del = await fetch(url + "/rest/v1/registration_requests?user_id=eq." + q(target) + "&organization_id=eq." + q(req.organization_id) + "&status=eq.rejected", { method: "DELETE", headers: { ...asServer, Prefer: "return=minimal" } });
    if (!del.ok) throw new Error("Supabase " + del.status);
    if (keep) return response.status(200).json({ ok: true, requestRemoved: true, accountRemoved: false, reason: "linked" });

    const gone = await fetch(url + "/auth/v1/admin/users/" + q(target), { method: "DELETE", headers: asServer });
    if (!gone.ok && gone.status !== 404) return response.status(200).json({ ok: true, requestRemoved: true, accountRemoved: false, reason: "refused" });
    return response.status(200).json({ ok: true, requestRemoved: true, accountRemoved: true });
  } catch (error) {
    return bad(response, 502, (error && error.message) || "Could not remove the account");
  }
};
