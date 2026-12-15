/* The front door resolves nobody.
   Run:  node js/app/front-door.test.js

   V192 stopped the sign-in gate from SHOWING a customer's brand. It still RESOLVED one:
   a slug pinned on an earlier visit re-resolved fit-4-life on a bare url, cached its
   brand_config AND equipment_config to disk, and left portalOrganizationId pointing at it -
   so a stranger who opened app.ofourmaking.com was scoped to BYU-Idaho, checked against
   BYU-Idaho's roster, and would have joined BYU-Idaho.

   These drive the real loadPortalContext against a stubbed RPC rather than grepping source,
   because the thing worth pinning is which branch comes back, not how the code reads. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const src = fs.readFileSync(path.join(root, "cloud-sync.js"), "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(70) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
/* By regex, so renaming any of these fails loudly instead of silently testing nothing. */
const grab = (name, kind) => {
  const m = src.match(new RegExp("(?:async )?function " + name + "\\([\\s\\S]*?\\n  \\}"));
  if (!m) throw new Error("could not find " + (kind || "function") + " " + name);
  return m[0];
};

const F4L = { organization_id: "org-f4l", slug: "fit-4-life", name: "FIT4LIFE",
  brand_config: { name: "FIT4LIFE", primary: "#3E6BE0" }, equipment_config: { zones: ["byui"] },
  public_registration_enabled: true };

/* opts.pin is what is already on disk; opts.search is this load's url; opts.host the hostname;
   opts.rows what the database would answer. */
function run(opts) {
  const o = opts || {};
  const store = {};
  if (o.pin !== undefined) store["fit4life_portal_slug_v1"] = o.pin;
  if (o.brandCached) store["fit4life_gym_brand_v1"] = JSON.stringify(F4L.brand_config);
  if (o.equipCached) store["fit4life_gym_equipment_v1"] = JSON.stringify(F4L.equipment_config);
  if (o.signedInBranch) store["fit4life_active_branch_v1"] = o.signedInBranch;

  const localStorage = {
    getItem: (k) => (k in store ? store[k] : null),
    setItem: (k, v) => { store[k] = String(v); },
    removeItem: (k) => { delete store[k]; },
  };
  const asked = [];
  const cloudClient = { rpc: async (fn, args) => { asked.push({ fn, args }); return { data: o.rows === undefined ? [F4L] : o.rows, error: null }; } };
  const applied = [];
  const win = { location: { search: o.search || "", hostname: o.host || "app.ofourmaking.com" },
    fit4lifeCanonicalSiteUrl: "https://app.ofourmaking.com/" };
  const hidden = [];
  /* The three real entry points: the Create account tab, the client link, the trainer link. */
  const NODES = [{ "data-auth-mode": "signup" }, { "data-branch-signup": "", onclick: "fit4lifeCloudShowAuthMode('signup')" },
    { "data-branch-signup": "", onclick: "fit4lifeCloudShowAuthMode('trainer_signup')" }];
  const doc = { querySelectorAll: () => ({ forEach: (f) => NODES.forEach((attrs) => {
    const n = { style: {}, getAttribute: (k) => (k in attrs ? attrs[k] : null) }; f(n); hidden.push(n.style.display); }) }) };

  const body = [
    "let portalOrganizationId = " + JSON.stringify(o.seedOrgId || ""), ";",
    "let portalOrganizationSlug = ''; let portalOrganizationName = ''; let frontDoorEarnedBranch = false;",
    "const PORTAL_SLUG_KEY = 'fit4life_portal_slug_v1';",
    "const ACTIVE_BRANCH_KEY = 'fit4life_active_branch_v1';",
    "const CLOUD_KEYS = { gymBrand:'fit4life_gym_brand_v1', gymEquipment:'fit4life_gym_equipment_v1' };",
    "function applyGymBrand(){ return null; }",
    "function applyPortalContext(c){ applied.push(c); portalOrganizationId = c.organization_id; portalOrganizationSlug = c.slug; portalOrganizationName = c.name;",
    "  if (c.brand_config) localStorage.setItem(CLOUD_KEYS.gymBrand, JSON.stringify(c.brand_config));",
    "  if (c.equipment_config) localStorage.setItem(CLOUD_KEYS.gymEquipment, JSON.stringify(c.equipment_config)); return c; }",
    grab("storedBranchId"), grab("requestedPortalSlug"), grab("storedPortalSlug"), grab("rememberPortalSlug"),
    grab("syncFrontDoorSignupVisibility"), grab("frontDoorHostname"), grab("clearUnresolvedPortalBrand"), grab("loadPortalContext"),
    "; return { loadPortalContext, state: () => ({ portalOrganizationId, portalOrganizationSlug, portalOrganizationName, frontDoorEarnedBranch }) };",
  ].join("\n");

  const api = new Function("localStorage", "cloudClient", "window", "document", "applied", "URLSearchParams", "URL", body)(
    localStorage, cloudClient, win, doc, applied, URLSearchParams, URL);
  return api.loadPortalContext().then(() => ({
    asked, applied, store, hidden, ...api.state(),
    brandOnDisk: store["fit4life_gym_brand_v1"] || null,
    equipOnDisk: store["fit4life_gym_equipment_v1"] || null,
    pinOnDisk: store["fit4life_portal_slug_v1"] || null,
  }));
}

(async () => {

/* ---------- the defect itself ---------- */
const bare = await run({ pin: "fit-4-life", brandCached: true, equipCached: true });
t("a bare visit asks the database nothing at all", bare.asked.length, 0);
t("no branch is resolved", bare.portalOrganizationId, "");
t("a customer's brand is not left on disk for init.js to paint", bare.brandOnDisk, null);
t("nor their equipment, which decides what the engine may prescribe", bare.equipOnDisk, null);
t("and the pre-rule pin is dropped exactly once", bare.pinOnDisk, null);
/* Client sign-up now routes itself by email on the plain address; trainer requests still need a link. */
t("with no branch, client sign-up shows and trainer requests stay hidden", bare.hidden, ["", "", "none"]);

/* ---------- a link still works, end to end ---------- */
const link = await run({ search: "?gym=fit-4-life" });
t("an explicit link resolves its branch", link.portalOrganizationId, "org-f4l");
t("and asks the database with the slug, never the hostname",
  [link.asked[0].args.requested_slug, link.asked[0].args.requested_hostname], ["fit-4-life", null]);
t("the branch's brand is cached, because this load earned it", JSON.parse(link.brandOnDisk).name, "FIT4LIFE");
t("the link pins the install", JSON.parse(link.pinOnDisk), { slug: "fit-4-life", earned: true });
t("signup opens for a branch you can actually join", link.hidden.every((d) => d === ""), true);

/* ---------- an earned pin survives a relaunch with no ?gym= ---------- */
const relaunch = await run({ pin: JSON.stringify({ slug: "fit-4-life", earned: true }) });
t("an EARNED pin still resolves on a bare relaunch, so installed branch apps keep working",
  relaunch.portalOrganizationId, "org-f4l");
const prerule = await run({ pin: "fit-4-life" });
t("a bare-string pin from before the rule does not", prerule.portalOrganizationId, "");

/* ---------- the hostname arm ---------- */
const branchHost = await run({ host: "fit4life.byui.edu" });
t("a branch's own hostname earns its branch", branchHost.portalOrganizationId, "org-f4l");
t("and is the thing asked for", branchHost.asked[0].args.requested_hostname, "fit4life.byui.edu");
const canonical = await run({ host: "app.ofourmaking.com", pin: "fit-4-life" });
t("the canonical host is the front door and resolves nobody", canonical.asked.length, 0);
const dev = await run({ host: "localhost" });
t("a dev machine is the front door too", dev.asked.length, 0);
const preview = await run({ host: "fit4life-abc123.vercel.app" });
t("so is a preview build", preview.asked.length, 0);

/* ---------- a slug that names nothing ---------- */
const typo = await run({ search: "?gym=fit4life", rows: [] });
t("a typo'd slug resolves nobody rather than falling back", typo.portalOrganizationId, "");
t("and leaves no pin behind", typo.pinOnDisk, null);

/* ---------- a device that has signed somebody in keeps its own brand ---------- */
const member = await run({ pin: "fit-4-life", brandCached: true, signedInBranch: "org-f4l" });
t("a signed-in device's own brand is not wiped by the front door",
  JSON.parse(member.brandOnDisk).name, "FIT4LIFE");
t("but it still resolves no branch pre-auth", member.portalOrganizationId, "");

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
})();
