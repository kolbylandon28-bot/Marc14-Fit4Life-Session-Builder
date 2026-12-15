/* Guards against one customer's data reaching another customer's screen.
   Run:  node js/app/no-branch-leak.test.js

   This has now happened three times, each through a DIFFERENT mechanism:
     1. V161 - the local cache was keyed on the user, not the user-in-a-branch.
     2. V162 - 33 database functions resolved "which org am I in" by guessing.
     3. V172 - 10 MORE functions guessed, using a third pattern the V162 sweep did not
        look for: they inlined their own `order by created_at asc limit 1`, which is the
        caller's OLDEST membership. BYU-Idaho was created first, so every one of them
        returned BYU-Idaho no matter which branch the user was standing in. That put
        BYU-Idaho trainer usernames in another customer's dropdown.
     Plus: the invite EMAIL link carried no branch, so an invited client landed on the
     default branch and was greeted by a different customer's name.

   The lesson is that "I fixed the patterns I knew about" is not a defence. This file
   enumerates every way the code can decide which organization it is looking at, and fails
   on anything that is not the single approved chokepoint. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const listSql = (dir) => {
  const full = path.join(root, dir);
  return fs.existsSync(full) ? fs.readdirSync(full).filter((f) => f.endsWith(".sql")) : [];
};

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(62) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* ---------- 1. the database ---------- */

/* Every way a function can pick an organization for itself. Add to this list, never remove. */
const UNSAFE = [
  [/fit4life_my_org\(\)/i,                                   "calls fit4life_my_org()"],
  [/organization_id\s+in\s*\(\s*select/i,                     "loose: every org the caller belongs to"],
  [/order\s+by\s+\w*\.?created_at\s+asc[\s\S]{0,120}?limit\s+1/i, "the caller's OLDEST membership"],
  [/select\s+\w*\.?organization_id\s+into\s+\w+[\s\S]{0,400}?limit\s+1/i, "inlines its own limit 1"],
  /* Pattern four, found 2026-11-11: an existence check against memberships with NO
     organization filter - "is this person staff ANYWHERE". The owner belongs to three
     branches, so it answers yes from inside any of them. */
  [/from\s+public\.memberships[\s\S]{0,260}?(?!.*organization_id)\)/i, null],
];
/* Checked separately because it needs a negative match across the whole predicate. */
function unfilteredMembershipLookup(chunk) {
  const blocks = chunk.match(/from\s+public\.memberships\b[\s\S]{0,300}?(?=\n\s*(?:if|then|return|raise|;|end)|$)/gi) || [];
  return blocks.some((b) => /user_id\s*=/.test(b) && !/organization_id/.test(b));
}

/* Functions redefined by a migration are judged on the migration, which is what is live. */
const migrated = new Set();
listSql("supabase/migrations").forEach((f) => {
  const body = read("supabase/migrations/" + f);
  (body.match(/create or replace function public\.(\w+)/gi) || []).forEach((m) => {
    migrated.add(m.split(".").pop());
  });
});
t("migrations exist and redefine functions", migrated.size > 0, true);

function offenders(dir, only) {
  const out = [];
  listSql(dir).forEach((file) => {
    const body = read(dir + "/" + file);
    (body.split(/(?=create or replace function)/i)).forEach((chunk) => {
      const m = chunk.match(/create or replace function public\.(\w+)/i);
      if (!m) return;
      const name = m[1];
      if (name === "fit4life_active_org" || name === "fit4life_my_org") return;
      if (only && !only(name)) return;
      /* A function that merely MENTIONS the chokepoint used to pass, even if it also
         resolved the org a second way elsewhere in its body. Only skip when the unsafe
         patterns are absent too, which the checks below decide. */
      /* Refinement 2026-11-16, after this test produced four false positives. Two of the
         patterns describe a function that resolves the org LOOSELY. They are not a leak
         when the org is already PINNED by an equality against the chokepoint in the same
         body — there the subquery is a permission check that can only narrow. Pinning does
         NOT excuse fit4life_my_org() or an inlined limit 1: those ARE a second, competing
         answer to "which org", which is the thing that broke three times. */
      const pinned = /organization_id\s*=\s*public\.fit4life_active_org\s*\(/i.test(chunk);
      const NARROWING_ONLY = new Set(["loose: every org the caller belongs to"]);
      UNSAFE.forEach(([re, why]) => {
        if (!why || !re.test(chunk)) return;
        if (pinned && NARROWING_ONLY.has(why)) return;
        out.push(name + " — " + why);
      });
      if (!pinned && unfilteredMembershipLookup(chunk)) out.push(name + " — asks \"is this person staff ANYWHERE\"");
    });
  });
  return [...new Set(out)];
}

/* FLAW FIXED 2026-11-16: this used to judge "what is live" by reading
   supabase/migrations. A migration is an INTENTION. v172 sat written-and-unapplied for a
   week while this test read it and reported green, and V178 was applied while this test
   could not see it at all. The authority is supabase/live-functions/ — one file per
   function, verbatim pg_get_functiondef output from the real database. Writing a migration
   can no longer turn the alarm green; only applying one and re-dumping can. */
const liveOffenders = offenders("supabase/live-functions");
t("no live function guesses its organization", liveOffenders, []);

/* The dump has to exist and be plausible, or the check above passes on an empty folder. */
t("the live dump is present", listSql("supabase/live-functions").length > 50, true);

/* Anything written but not yet applied is a backlog item, not a pass. */
const unapplied = [...migrated].filter((n) => !listSql("supabase/live-functions").includes(n + ".sql"));
t("every migrated function reached the database", unapplied, []);

/* ---------- 2. the browser ---------- */
const cs = read("cloud-sync.js");

t("the chokepoint exists", /function fit4life_active_org|fit4life_active_org\(requested uuid/.test(
  listSql("supabase/migrations").map((f) => read("supabase/migrations/" + f)).join("\n")), true);

t("the cache is keyed on user AND branch",
  /const scope = String\(userId \|\| ""\) \+ "\|" \+ String\(organizationId \|\| ""\)/.test(cs), true);
t("area RPCs send the branch", /payload\.org_id = cloudOrganizationId/.test(cs), true);

/* The ?gym= parameter is deleted by the branch switcher, so it can never be the source of
   truth for anything a signed-in person does. */
t("a trainer-sent invite is stamped from the active branch",
  /function invitingOrganizationSlug\(\)[\s\S]{0,200}cloudOrganizationSlug \|\| portalOrganizationSlug/.test(cs), true);
t("the emailed link carries the active branch",
  /function authRedirectUrl\(\)[\s\S]{0,700}const gym = cloudOrganizationSlug \|\| requestedPortalSlug\(\)/.test(cs), true);
/* A bare count said nothing about WHICH sites, so a legitimate new reader looked identical
   to a leak. The three callers are named instead, and the count stays as the tripwire for a
   fourth appearing unreviewed. */
t("the invite link is one of the three callers",
  /const gym = cloudOrganizationSlug \|\| requestedPortalSlug\(\)/.test(cs), true);
t("the pre-sign-in portal load is another",
  /const requested = requestedPortalSlug\(\);/.test(cs), true);
/* pickMembership reads it to NARROW trust: a remembered slug resolved an org id, and that
   id was picking the branch. Only a link on this load may. */
t("pickMembership gates the portal tiebreaker on a link present this load",
  /if \(portalOrganizationId && requestedPortalSlug\(\)\) \{/.test(cs), true);
t("and nothing else reads the URL parameter",
  (cs.match(/requestedPortalSlug\(\)/g) || []).length, 4);

/* ---- the front door resolves nobody ----
   V192 stopped the gate SHOWING a customer. It still RESOLVED one: a slug pinned on an
   earlier visit re-resolved fit-4-life, cached its brand and equipment, and pointed
   portalOrganizationId at it - so a stranger on the bare url joined BYU-Idaho. */
t("the is_default retry is gone, so no row can be the front door",
  /requested_slug: null, requested_hostname: null/.test(cs), false);
/* Third site: sign-up routing, which names each branch slug outright (never the hostname). */
t("only three resolve_gym_portal call sites remain",
  (cs.match(/rpc\("resolve_gym_portal"/g) || []).length, 3);
t("sign-up routing resolves named branches only, never by hostname",
  /rpc\("resolve_gym_portal", \{ requested_slug: slug, requested_hostname: null \}\)[\s\S]{0,400}target_organization: context\.organization_id/.test(cs), true);
t("the hostname is sent only when it is not the front door",
  /requested_hostname: askHostname \? hostname : null/.test(cs), true);
t("a front-door host is never asked to resolve a branch",
  /const askHostname = !requested && !frontDoorHostname\(hostname\)/.test(cs), true);
t("localhost and preview builds count as the front door",
  /name === "localhost"[\s\S]{0,160}vercel\\.app/.test(cs), true);
t("nothing resolved means nothing kept",
  /if \(!frontDoorEarnedBranch\) return clearUnresolvedPortalBrand\(\)/.test(cs), true);
t("and a slug that names nothing is not a branch either",
  /if \(!context\) return clearUnresolvedPortalBrand\(\)/.test(cs), true);
t("only an explicit link pins the install",
  /if \(requested\) rememberPortalSlug\(context\.slug \|\| requested\)/.test(cs), true);
t("the pin carries proof it was earned, so pre-rule pins are ignored once",
  /row && row\.earned === true/.test(cs), true);
t("public registration is closed until a branch opens it",
  /let portalPublicRegistrationEnabled = false;/.test(cs), true);
/* fit4life_email_is_preapproved is SECURITY DEFINER, granted to anon, and reads a null
   target_organization as "search every organization". */
{ const signup = cs.slice(cs.indexOf("window.fit4lifeCloudSignUp = async function"));
  t("the roster oracle is refused before it is asked, not after",
    signup.indexOf('if (!portalOrganizationId) {') > -1 && signup.indexOf('if (!portalOrganizationId) {') < signup.indexOf('rpc("fit4life_email_is_preapproved"'), true); }
t("and is never asked with a null organization",
  /target_organization: portalOrganizationId \|\| null/.test(cs), false);
t("the stale-settings refresh does not re-resolve the front door every minute",
  /if \(cloudClient && frontDoorEarnedBranch\) loadPortalContext\(\)/.test(cs), true);
t("signing out drops the branch the device was standing in",
  /rememberBranchId\(""\);\s*\n\s*rememberPortalSlug\(""\);/.test(cs), true);


/* A mismatched slug must never be displayed over another branch's data. */
t("a mismatched ?gym= is dropped", /portalOrganizationId !== membership\.organization_id/.test(cs), true);
t("the app refuses to pick a branch for a multi-branch account", /branchChoiceNeeded = true/.test(cs), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
