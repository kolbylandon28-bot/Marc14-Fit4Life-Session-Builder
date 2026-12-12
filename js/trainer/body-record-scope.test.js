/* InBody scans and body goals were stored under a client NAME with no profile id, so two
   clients with the same name shared weight, body fat and skeletal muscle. */
const fs = require("fs");
let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed += 1; console.log("  PASS  " + name); }
  else { failed += 1; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}
const read = (p) => fs.readFileSync(__dirname + "/../../" + p, "utf8");
const hub = read("js/trainer/trainer-hub.js"), app = read("js/app/program-app.js"), rp = read("js/app/readiness-progress.js");
const body = (src, name) => {
  const at = src.indexOf("function " + name + "(");
  if (at < 0) throw new Error("no " + name);
  let depth = 0;
  for (let j = src.indexOf("{", at); j < src.length; j++) {
    if (src[j] === "{") depth += 1;
    else if (src[j] === "}") { depth -= 1; if (!depth) return src.slice(at, j + 1); }
  }
  throw new Error("unbalanced " + name);
};

let ROWS = [];
const scansFor = new Function("getRows",
  'const clientMatches = (a,b) => String(a||"").trim().toLowerCase() === String(b||"").trim().toLowerCase();'
  + "\nconst loadInBodyScans = () => getRows();"
  + "\nreturn " + body(hub, "inBodyScansFor") + ";")(() => ROWS);

ROWS = [
  { id: "a", client: "Sam Reed", profileId: "p1", date: "2026-12-01", weight: 180 },
  { id: "b", client: "Sam Reed", profileId: "p2", date: "2026-12-02", weight: 230 },
];
t("the first client sees only their own scan, not the namesake's",
  scansFor("Sam Reed", { id: "p1" }).map((r) => r.id), ["a"]);
t("and the namesake sees only theirs",
  scansFor("Sam Reed", { id: "p2" }).map((r) => r.id), ["b"]);
t("before this, the same name returned both",
  scansFor("Sam Reed").map((r) => r.id).length, 2);

ROWS = [{ id: "legacy", client: "Sam Reed", date: "2026-11-01", weight: 999 }];
t("a scan written before the fix still resolves by name",
  scansFor("Sam Reed", { id: "p1" }).map((r) => r.id), ["legacy"]);
t("and is not handed to a different name",
  scansFor("Dana Fox", { id: "p9" }).length, 0);

ROWS = [
  { id: "new", client: "Sam Reed", profileId: "p1", date: "2026-12-02" },
  { id: "old", client: "Sam Reed", date: "2026-11-01" },
];
/* The honest limit of this fix: an untagged record still matches on name, so where a
   namesake exists an OLD scan can still appear for the wrong person. New scans cannot.
   This asserts the residual risk rather than pretending it is gone -- it closes only when
   old scans are re-saved. */
t("an untagged record still comes through on name, alongside the tagged one",
  scansFor("Sam Reed", { id: "p1" }).map((r) => r.id), ["new", "old"]);

t("new scans are written with a profile id",
  /profileId: \(loadProfiles\(\)\.find\(\(item\) => clientMatches\(item\.name, selectedTrainerClient\)\) \|\| \{\}\)\.id/.test(hub), true);
t("body goals are scoped the same way",
  /function bodyGoalFor\(client, profile\)/.test(hub), true);
t("the client's own Body tab passes its profile",
  /inBodyScansFor\(profile\.name,profile\), goal = bodyGoalFor\(profile\.name,profile\)/.test(app), true);
t("so does the goal-contract evidence read",
  /inBodyScansFor\(profile\.name,profile\)\[0\]/.test(rp), true);
t("no client-side caller passes a bare name any more",
  /inBodyScansFor\(profile\.name\)[^,]/.test(app + rp), false);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
