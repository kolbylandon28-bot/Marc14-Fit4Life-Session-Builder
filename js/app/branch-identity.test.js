/* Per-branch app icon, label and manifest.
   Run:  node js/app/branch-identity.test.js

   The default identity is Of Our Making. A branch overrides it with brand_config.icon.
   These tests go through applyBranchIdentity against a stub DOM, because the thing worth
   pinning is which href lands on which link element - not what the helper returns. */
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "branch-identity.js"), "utf8");

function makeDom() {
  const links = [];
  const head = {
    querySelector(sel) {
      const m = String(sel).match(/rel="([^"]+)"/);
      return (m && links.find((l) => l.rel === m[1])) || null;
    },
    appendChild(node) { links.push(node); return node; },
  };
  const document = {
    head,
    documentElement: { attr: null, getAttribute(k) { return k === "data-gate-identity" ? document.documentElement.attr : null; } },
    createElement() {
      const node = {
        rel: "", attrs: {},
        setAttribute(k, v) { if (k === "rel") node.rel = v; node.attrs[k] = v; },
        getAttribute(k) { return k === "rel" ? node.rel : (k in node.attrs ? node.attrs[k] : null); },
        removeAttribute(k) { delete node.attrs[k]; },
      };
      return node;
    },
  };
  return { document, links, setGateAttr(v) { document.documentElement.attr = v; } };
}

const revoked = [];
/* opts.search sets the query string, opts.orgId stands in for a resolved membership.
   Both default to the bare-URL signed-out case, which is the one that must stay platform. */
function load(dom, opts) {
  const o = opts || {};
  let n = 0;
  const blobs = [];
  /* URL must stay a real constructor here. A stub carrying only the two static methods
     shadows the global one, new URL() throws, absoluteAssetUrl falls into its catch and
     every manifest url silently comes back relative - which is exactly the defect these
     tests exist to catch, so the harness must not manufacture it. */
  const UrlStub = function (input, base) { return new URL(input, base); };
  UrlStub.createObjectURL = () => "blob:url-" + (++n);
  UrlStub.revokeObjectURL = (u) => revoked.push(u);
  const api = new Function("document", "window", "Blob", "URL",
    src + "\n;return { applyBranchIdentity, branchIdentityFor, BRANCH_DEFAULT_IDENTITY, gateIdentityMode, identityBrandSource, blobs:null };"
  )(dom.document,
    { location: { origin: "https://app.ofourmaking.com", search: o.search || "" },
      fit4lifeCloudOrganizationId: o.orgId || "" },
    function Blob(parts) { this.text = parts.join(""); blobs.push(this.text); },
    UrlStub);
  api.blobs = blobs;
  return api;
}

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
const href = (dom, rel) => { const l = dom.links.find((x) => x.rel === rel); return l ? l.getAttribute("href") : null; };

/* ---------- the default is Of Our Making, not the vendor name ---------- */
let dom = makeDom(), api = load(dom);
api.applyBranchIdentity(null);
t("an unresolved branch gets the Of Our Making icon",
  href(dom, "icon"), "theme-assets/oom-mark-512.png");
t("and iOS gets it too, on the link iOS actually reads",
  href(dom, "apple-touch-icon"), "theme-assets/oom-mark-512.png");
t("the app label is Of Our Making, never the neutral placeholder",
  JSON.parse(api.blobs[0]).name, "Of Our Making");
t("currentGymBrand's branch-neutral fallback never reaches the home screen",
  api.branchIdentityFor({ name: "Training Portal" }).name, "Of Our Making");

/* ---------- a branch with its own icon overrides both links ---------- */
/* ?gym= is what earns branch dress, so the scenario has to name one. */
dom = makeDom(); api = load(dom, { search: "?gym=fit-4-life" });
api.applyBranchIdentity({ name: "FIT4LIFE", icon: "fit4life-icon.svg" });
t("a branch icon replaces the default", href(dom, "icon"), "fit4life-icon.svg");
t("and replaces the apple-touch-icon as well", href(dom, "apple-touch-icon"), "fit4life-icon.svg");
t("the label follows the branch", JSON.parse(api.blobs[0]).name, "FIT4LIFE");
t("an svg branch icon is typed as svg, not png",
  dom.links.find((l) => l.rel === "icon").getAttribute("type"), "image/svg+xml");

/* ---------- a branch that names itself but sets no icon ---------- */
dom = makeDom(); api = load(dom, { search: "?gym=journey" });
api.applyBranchIdentity({ name: "Journey" });
t("a named branch with no icon keeps the default icon",
  href(dom, "icon"), "theme-assets/oom-mark-512.png");
t("but still carries its own name on the home screen",
  JSON.parse(api.blobs[0]).short_name, "Journey");

/* ---------- the manifest a blob: url serves must be fully absolute ---------- */
dom = makeDom(); api = load(dom, { search: "?gym=of-our-making" });
api.applyBranchIdentity({ name: "Of Our Making" });
const manifest = JSON.parse(api.blobs[0]);
t("every manifest icon url is absolute, since relative paths do not resolve in a blob manifest",
  manifest.icons.map((i) => i.src.startsWith("https://app.ofourmaking.com/")), [true, true, true]);
t("start_url and scope are absolute too",
  [manifest.start_url, manifest.scope], ["https://app.ofourmaking.com/", "https://app.ofourmaking.com/"]);
t("a maskable icon is declared, so Android does not letterbox the mark",
  manifest.icons.filter((i) => i.purpose === "maskable").length, 1);
t("the three declared sizes are the ones that exist on disk",
  manifest.icons.map((i) => i.sizes), ["192x192", "512x512", "512x512"]);

/* ---------- maskable falls back to the branch's own icon, never to OOM's ---------- */
t("a branch that sets only an icon does not borrow Of Our Making's maskable",
  api.branchIdentityFor({ icon: "journey.png" }).iconMaskable, "journey.png");
t("and a branch that sets neither gets both defaults",
  [api.branchIdentityFor({}).icon, api.branchIdentityFor({}).iconMaskable],
  ["theme-assets/oom-mark-512.png", "theme-assets/oom-mark-maskable-512.png"]);

/* ---------- re-applying the same brand must not churn blob urls ---------- */
dom = makeDom(); api = load(dom, { search: "?gym=journey" });
api.applyBranchIdentity({ name: "Journey", icon: "j.png" });
api.applyBranchIdentity({ name: "Journey", icon: "j.png" });
t("applying the same identity twice builds one manifest, not two", api.blobs.length, 1);
api.applyBranchIdentity({ name: "Journey", icon: "j2.png" });
t("a real change does build a new one", api.blobs.length, 2);
t("and the superseded blob url is revoked rather than leaked", revoked.length > 0, true);

/* ---------- the asset actually referenced has to exist ---------- */
const root = path.join(__dirname, "..", "..");
t("every default icon this file names is a real file in the repo",
  ["theme-assets/oom-mark-512.png", "theme-assets/oom-mark-192.png", "theme-assets/oom-mark-maskable-512.png"]
    .filter((p) => !fs.existsSync(path.join(root, p))), []);
t("the static manifest points at the same default icons the script does",
  JSON.parse(fs.readFileSync(path.join(root, "manifest.webmanifest"), "utf8")).icons.map((i) => i.src),
  ["/theme-assets/oom-mark-192.png", "/theme-assets/oom-mark-512.png", "/theme-assets/oom-mark-maskable-512.png"]);
t("and index.html ships the same default before any branch resolves",
  /<link rel="apple-touch-icon" href="theme-assets\/oom-mark-512\.png">/.test(fs.readFileSync(path.join(root, "index.html"), "utf8")), true);

/* ---------- THE DEFECT: a cached branch must not dress a bare visit ---------- */
/* This is what the owner saw -- fit-4-life cached in localStorage, painted at a bare URL. */
dom = makeDom(); api = load(dom);
api.applyBranchIdentity({ name: "FIT4LIFE", sub: "BYU-Idaho Trainer Tools", icon: "fit4life-icon.svg" });
t("a cached branch brand cannot name the app at a bare url",
  JSON.parse(api.blobs[0]).name, "Of Our Making");
t("and cannot supply the icon either",
  href(dom, "icon"), "theme-assets/oom-mark-512.png");
t("nor the apple-touch-icon iOS actually bakes in",
  href(dom, "apple-touch-icon"), "theme-assets/oom-mark-512.png");
t("the short_name on the home screen is the platform's, not the cached branch's",
  JSON.parse(api.blobs[0]).short_name, "Of Our Making");

/* ---------- but a resolved membership IS authority, bare url or not ---------- */
dom = makeDom(); api = load(dom, { orgId: "11111111-2222-3333-4444-555555555555" });
api.applyBranchIdentity({ name: "FIT4LIFE", icon: "fit4life-icon.svg" });
t("a signed-in member still gets their own branch with no gym parameter",
  JSON.parse(api.blobs[0]).name, "FIT4LIFE");
t("and their branch icon as well", href(dom, "icon"), "fit4life-icon.svg");

/* ---------- the mode itself ---------- */
dom = makeDom(); api = load(dom);
t("a bare url is platform", api.gateIdentityMode(), "platform");
dom = makeDom(); api = load(dom, { search: "?gym=fit-4-life" });
t("a gym parameter is branch", api.gateIdentityMode(), "branch");
dom = makeDom(); api = load(dom, { search: "?gym=" });
t("an empty gym parameter is still platform", api.gateIdentityMode(), "platform");
dom = makeDom(); api = load(dom, { search: "?other=1&gym=journey" });
t("gym is found alongside other parameters", api.gateIdentityMode(), "branch");

/* The head script runs before any of this, so its attribute is the authority. */
dom = makeDom(); dom.setGateAttr("branch"); api = load(dom, { search: "" });
t("the pre-paint attribute outranks the query string", api.gateIdentityMode(), "branch");
dom = makeDom(); dom.setGateAttr("platform"); api = load(dom, { search: "?gym=fit-4-life" });
t("and does so in both directions", api.gateIdentityMode(), "platform");
dom = makeDom(); dom.setGateAttr("nonsense"); api = load(dom, { search: "?gym=journey" });
t("a junk attribute falls back to the url rather than trusting it", api.gateIdentityMode(), "branch");

/* ---------- identityBrandSource is the seam, so pin it directly ---------- */
dom = makeDom(); api = load(dom);
t("a bare signed-out visit sources no brand at all", api.identityBrandSource({ name: "FIT4LIFE" }), null);
dom = makeDom(); api = load(dom, { search: "?gym=fit-4-life" });
t("a branch link sources the brand it was handed", api.identityBrandSource({ name: "FIT4LIFE" }).name, "FIT4LIFE");

/* ---------- the shipped files have to agree with all of the above ---------- */
const htmlSrc = fs.readFileSync(path.join(root, "index.html"), "utf8");
t("index.html sets the gate dress before first paint",
  /data-gate-identity/.test(htmlSrc) && /new URLSearchParams\(location\.search\)\.get\("gym"\)/.test(htmlSrc), true);
t("the gate ships the platform wordmark as static markup",
  /class="cloud-auth-platform"><img src="theme-assets\/oom-wordmark\.png"/.test(htmlSrc), true);
t("the static gate wordmark is the platform's, so first paint is never a customer's",
  /<div class="cloud-auth-brand" data-gate-brand>OF OUR MAKING<\/div>/.test(htmlSrc), true);
t("the tab title no longer ships a neutral placeholder",
  /<title>Of Our Making — Training Platform<\/title>/.test(htmlSrc), true);

const cssSrc = fs.readFileSync(path.join(root, "styles.css"), "utf8");
t("the platform rule is scoped to the gate subtree, not :root, because applyGymBrand writes inline on <html>",
  /html\[data-gate-identity="platform"\] \.cloud-auth-gate\{/.test(cssSrc), true);
t("the cached lettermark watermark is switched off on the platform gate",
  /html\[data-gate-identity="platform"\] \.cloud-auth-gate::after\{content:none\}/.test(cssSrc), true);
t("the platform gate overrides the focus ring too, or it paints Fit4Life blue",
  /html\[data-gate-identity="platform"\] \.cloud-auth-gate\{[^}]*--blue-glow:/.test(cssSrc), true);
t("and the button gradient, which is composed from --blue-bright",
  /html\[data-gate-identity="platform"\] \.cloud-auth-gate\{[^}]*--grad:/.test(cssSrc), true);
/* Not a name-equality check: a migration sets an organizations row called "Of Our Making"
   byte-identical to the platform constant, so comparing names would pass on the real leak. */
t("every platform gate value is a css literal, never read from a brand variable",
  /--brand-|var\(--brand/.test((cssSrc.match(/html\[data-gate-identity="platform"\] \.cloud-auth-gate\{[^}]*\}/) || [""])[0]), false);


console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
