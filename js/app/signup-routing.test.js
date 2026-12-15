/* Plain-address client sign-up finds the one branch whose trainer put this email on file. */
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "../../cloud-sync.js"), "utf8");
const grab = (name) => { const i = src.indexOf("async function " + name); return src.slice(i, src.indexOf("\n  }\n", i) + 4); };
let passed = 0, failed = 0;
const t = (name, got, want) => { const ok = JSON.stringify(got) === JSON.stringify(want);
  ok ? passed++ : failed++; console.log((ok ? "  PASS  " : "  FAIL  ") + name + (ok ? "" : "\n          got " + JSON.stringify(got) + " want " + JSON.stringify(want))); };
const slugList = /const ROUTABLE_BRANCH_SLUGS = (\[[^\]]*\])/.exec(src)[1];

async function run(onFile, startOrg) {
  const asked = [];
  const cloudClient = { rpc: async (fn, args) => { asked.push({ fn, args });
    if (fn === "resolve_gym_portal") return { data: [{ organization_id: "org-" + args.requested_slug, slug: args.requested_slug, public_registration_enabled: false }], error: null };
    if (fn === "fit4life_email_is_preapproved") return { data: onFile.includes(args.target_organization), error: null };
    return { data: null, error: { message: "unexpected" } }; } };
  const api = new Function("cloudClient", "let portalOrganizationId = " + JSON.stringify(startOrg || "") + ", portalOrganizationSlug = '', portalPublicRegistrationEnabled = true;\n"
    + "const ROUTABLE_BRANCH_SLUGS = " + slugList + ";\n" + grab("routeSignupByEmail")
    + "\nreturn async (e) => ({ result: await routeSignupByEmail(e), org: portalOrganizationId, slug: portalOrganizationSlug, open: portalPublicRegistrationEnabled });")(cloudClient);
  return { ...(await api("a@b.com")), asked };
}
(async () => {
  const f4l = await run(["org-fit-4-life"]);
  t("on file at Fit4Life only: goes to Fit4Life", [f4l.result.routed, f4l.org, f4l.slug], [true, "org-fit-4-life", "fit-4-life"]);
  t("and inherits that branch's own registration setting", f4l.open, false);
  const oom = await run(["org-of-our-making"]);
  t("on file at Of Our Making only: goes there", oom.org, "org-of-our-making");
  const none = await run([]);
  t("on file nowhere: refused, no branch chosen", [none.result, none.org], [{ routed: false, matches: 0 }, ""]);
  const both = await run(["org-fit-4-life", "org-of-our-making"]);
  t("on file at both: refused rather than guessed", [both.result, both.org], [{ routed: false, matches: 2 }, ""]);
  t("never asks the search-every-branch form", f4l.asked.filter((a) => a.fn === "fit4life_email_is_preapproved").every((a) => a.args.target_organization), true);
  const linked = await run(["org-of-our-making"], "org-already");
  t("a branch link still wins; nothing is looked up", [linked.org, linked.asked.length], ["org-already", 0]);
  t("routing sets the branch but not its branding", /applyPortalContext/.test(grab("routeSignupByEmail")), false);
  t("the sign-up form asks for routing only when no branch is known",
    /if \(!portalOrganizationId\) \{\s*authMessage\("Finding your trainer/.test(src), true);
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
