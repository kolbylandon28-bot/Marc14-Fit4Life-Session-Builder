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
  return { document, links };
}

const revoked = [];
function load(dom) {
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
    src + "\n;return { applyBranchIdentity, branchIdentityFor, BRANCH_DEFAULT_IDENTITY, blobs:null };"
  )(dom.document,
    { location: { origin: "https://app.ofourmaking.com" } },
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
dom = makeDom(); api = load(dom);
api.applyBranchIdentity({ name: "FIT4LIFE", icon: "fit4life-icon.svg" });
t("a branch icon replaces the default", href(dom, "icon"), "fit4life-icon.svg");
t("and replaces the apple-touch-icon as well", href(dom, "apple-touch-icon"), "fit4life-icon.svg");
t("the label follows the branch", JSON.parse(api.blobs[0]).name, "FIT4LIFE");
t("an svg branch icon is typed as svg, not png",
  dom.links.find((l) => l.rel === "icon").getAttribute("type"), "image/svg+xml");

/* ---------- a branch that names itself but sets no icon ---------- */
dom = makeDom(); api = load(dom);
api.applyBranchIdentity({ name: "Journey" });
t("a named branch with no icon keeps the default icon",
  href(dom, "icon"), "theme-assets/oom-mark-512.png");
t("but still carries its own name on the home screen",
  JSON.parse(api.blobs[0]).short_name, "Journey");

/* ---------- the manifest a blob: url serves must be fully absolute ---------- */
dom = makeDom(); api = load(dom);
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
dom = makeDom(); api = load(dom);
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

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
