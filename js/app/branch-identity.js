/* ---------- per-branch app identity ----------
   Home-screen icon, app label and manifest. Default is Of Our Making.
   A branch overrides both by setting icon / iconMaskable in brand_config.
   Existing installs keep the icon they were installed with - iOS bakes it at
   install and apple-touch-icon outranks the manifest. Nothing here changes that. */

const BRANCH_DEFAULT_IDENTITY = Object.freeze({
  name: "Of Our Making",
  shortName: "Of Our Making",
  icon: "theme-assets/oom-mark-512.png",
  iconSmall: "theme-assets/oom-mark-192.png",
  iconMaskable: "theme-assets/oom-mark-maskable-512.png",
});

/* currentGymBrand()'s branch-neutral fallback. Not a real branch name. */
const BRANCH_UNSET_NAME = "Training Portal";

let branchManifestUrl = "";
let branchIdentityApplied = "";

/* The gate's dress, set on <html> before first paint. "branch" only when this load's
   URL named one - a cached brand is not a reason to wear somebody else's gym. */
function gateIdentityMode() {
  try {
    const attr = document.documentElement && document.documentElement.getAttribute("data-gate-identity");
    if (attr === "branch" || attr === "platform") return attr;
  } catch (_) {}
  try {
    const gym = new URLSearchParams(window.location.search || "").get("gym");
    return gym && String(gym).trim() ? "branch" : "platform";
  } catch (_) { return "platform"; }
}

/* A resolved membership is the only authority for a branch. */
function membershipResolved() {
  try { return Boolean(window.fit4lifeCloudOrganizationId); } catch (_) { return false; }
}

/* Pre-auth on a bare URL the cached brand must not name the installed app, or the
   platform gate itself installs as the last branch this device happened to resolve. */
function identityBrandSource(brand) {
  if (membershipResolved()) return brand;
  if (gateIdentityMode() === "branch") return brand;
  return null;
}

function absoluteAssetUrl(path) {
  try { return new URL(String(path || ""), window.location.origin + "/").href; }
  catch (_) { return String(path || ""); }
}

function assetMimeType(path) {
  const value = String(path || "").toLowerCase();
  if (value.endsWith(".svg")) return "image/svg+xml";
  if (value.endsWith(".jpg") || value.endsWith(".jpeg")) return "image/jpeg";
  if (value.endsWith(".webp")) return "image/webp";
  return "image/png";
}

/* Branch name wins for the label; branch icon wins only when it set one. */
function branchIdentityFor(brand) {
  const row = brand && typeof brand === "object" ? brand : {};
  const named = String(row.name || "").trim();
  const name = named && named !== BRANCH_UNSET_NAME ? named : BRANCH_DEFAULT_IDENTITY.name;
  const icon = String(row.icon || "").trim();
  const maskable = String(row.iconMaskable || "").trim();
  return {
    name,
    shortName: String(row.shortName || "").trim() || name,
    icon: icon || BRANCH_DEFAULT_IDENTITY.icon,
    iconSmall: icon || BRANCH_DEFAULT_IDENTITY.iconSmall,
    iconMaskable: maskable || (icon ? icon : BRANCH_DEFAULT_IDENTITY.iconMaskable),
    custom: Boolean(icon),
  };
}

function setIdentityLink(rel, href, type) {
  if (!document.head) return null;
  let link = document.head.querySelector('link[rel="' + rel + '"]');
  if (!link) { link = document.createElement("link"); link.setAttribute("rel", rel); document.head.appendChild(link); }
  if (link.getAttribute("href") !== href) link.setAttribute("href", href);
  if (type) link.setAttribute("type", type); else link.removeAttribute("type");
  return link;
}

/* Relative paths do not resolve against a blob: manifest, so every url is absolute. */
function branchManifestJson(identity) {
  return JSON.stringify({
    name: identity.name,
    short_name: identity.shortName,
    description: "Trainer-led workouts, progress, check-ins, and coaching feedback.",
    start_url: absoluteAssetUrl("/"),
    scope: absoluteAssetUrl("/"),
    display: "standalone",
    background_color: "#08090c",
    theme_color: "#0c0c0f",
    orientation: "any",
    icons: [
      { src: absoluteAssetUrl(identity.iconSmall), sizes: "192x192", type: assetMimeType(identity.iconSmall), purpose: "any" },
      { src: absoluteAssetUrl(identity.icon), sizes: "512x512", type: assetMimeType(identity.icon), purpose: "any" },
      { src: absoluteAssetUrl(identity.iconMaskable), sizes: "512x512", type: assetMimeType(identity.iconMaskable), purpose: "maskable" },
    ],
  });
}

function applyBranchIdentity(brand) {
  if (typeof document === "undefined" || !document.head) return null;
  const identity = branchIdentityFor(identityBrandSource(brand));
  const signature = [identity.name, identity.shortName, identity.icon, identity.iconMaskable].join("|");
  if (signature === branchIdentityApplied) return identity;
  branchIdentityApplied = signature;

  setIdentityLink("icon", identity.icon, assetMimeType(identity.icon));
  /* The one iOS actually reads. No type attribute - WebKit ignores it here. */
  setIdentityLink("apple-touch-icon", identity.icon, "");

  try {
    const blob = new Blob([branchManifestJson(identity)], { type: "application/manifest+json" });
    const next = URL.createObjectURL(blob);
    setIdentityLink("manifest", next, "");
    if (branchManifestUrl) URL.revokeObjectURL(branchManifestUrl);
    branchManifestUrl = next;
  } catch (_) { /* no Blob or no URL: the static manifest stays, icons still swapped */ }

  return identity;
}
