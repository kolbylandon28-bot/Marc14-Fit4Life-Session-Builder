/* Builds REAL sessions and asserts on what a trainer and a client would actually read.
   Run:  node js/engine/session-snapshot.test.js

   Every other engine test asserts on source text. This one runs buildSession and looks at the
   output, which is the only way to catch a defect that lives in the interaction between two
   correct-looking functions. The rest double-scale was exactly that: session-builders.js:45
   scaled mainRx.rest once, blockRx handed the already-scaled string straight back for the
   "strength" case, and session-builders.js stamped the block rx after scaling it a SECOND
   time. Both lines read correctly on their own. The result was a 1-minute rest on a heavy
   barbell squat at 30 minutes, and a trainer's card that said 2 min over a client's row that
   said 1. Integer rounding absorbed the second pass at 45 and 60 minutes, which is why it
   survived. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const eng = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const renderingSrc = fs.readFileSync(path.join(root, "js", "app", "rendering.js"), "utf8");
const grab = (re, label) => {
  const m = renderingSrc.match(re);
  if (!m) throw new Error("session-snapshot harness lost its dependency: " + label);
  return m[0];
};

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(66) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

const ZONES = ["cardio","platform","rack","crossfit","dumbbell","machine","cable","bodyweight","band","kettlebell","household","outdoor"];
const api = new Function(
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" +
  "function loadProfiles(){return [];}\nfunction loadProgress(){return [];}\n" +
  /* The engine calls back into three rendering.js helpers. They are pulled in by name so a
     rename fails loudly here instead of silently skipping a test. */
  grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs") + "\n" +
  grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups") + "\n" +
  grab(/function eligibleFor\(spec\)[\s\S]*?\n\}/, "eligibleFor") + "\n" +
  ["exercise-library.js","session-engine.js","programming-context.js","session-builders.js","personalization.js"].map(eng).join("\n") +
  "; return { buildSession, parseRestSeconds: null };")();

const spec = (o) => Object.assign({
  client: "T", profileId: "p1", goal: "strength", goals: ["strength"], experience: 2, age: 30,
  minutes: 30, muscles: [], injuries: [], zones: ZONES, availableDays: 3, trainingStyle: "auto",
  trainingPhase: "general", exercisePreferences: {}, exercisePrescriptions: {},
  exerciseSubstitutions: {}, limitationAssessments: {}, phaseCompoundAnchors: {},
  coachingPriorities: [], fitnessInterests: [],
}, o);
const build = (o) => api.buildSession(spec(o));
const blockOf = (s, key) => (s.blocks || []).find((b) => b.key === key);
const firstRx = (s, key) => { const b = blockOf(s, key); return b && b.items && b.items[0] && b.items[0].rx; };

t("a session builds at all", typeof build({}).prescription, "object");

/* ---------- the trainer's card and the client's row are the same prescription ---------- */
const agrees = (o) => {
  const s = build(o), rx = firstRx(s, "strength");
  return !rx || s.prescription.rest === rx.rest;
};
t("30 min: card rest and client row agree", agrees({}), true);
t("30 min advanced: card rest and client row agree", agrees({ experience: 3 }), true);
t("45 min: card rest and client row agree", agrees({ minutes: 45 }), true);
t("60 min: card rest and client row agree", agrees({ minutes: 60 }), true);
t("age 58 at 30 min: card rest and client row agree", agrees({ age: 58 }), true);
t("hypertrophy at 30 min: card rest and client row agree",
  agrees({ goal: "hypertrophy", goals: ["hypertrophy"] }), true);

/* A heavy compound must not be compressed below the evidence floor by time pressure alone.
   restToMinutes is the engine's own reader, so this asserts in the engine's own units. */
const restMinutes = new Function(
  ["exercise-library.js","session-engine.js"].map(eng).join("\n") + "; return restToMinutes;")();
t("a 30-minute strength session keeps at least 2 minutes on the main lift",
  restMinutes(build({}).prescription.rest) >= 2, true);
t("and the client's own row says the same thing",
  restMinutes((firstRx(build({}), "strength") || build({}).prescription).rest) >= 2, true);

/* ---------- no block prescribes the same dose twice ---------- */
const doubled = (o) => {
  const s = build(o), seen = {};
  (s.blocks || []).forEach((b) => { seen[b.key] = (seen[b.key] || 0) + 1; });
  return Object.keys(seen).filter((k) => seen[k] > 1 && k === "conditioning");
};
t("fat loss does not get two conditioning blocks",
  doubled({ goal: "fatloss", goals: ["fatloss"], minutes: 45 }), []);
t("the conditioning goal does not get two conditioning blocks",
  doubled({ goal: "conditioning", goals: ["conditioning"], minutes: 45 }), []);

/* ---------- a full-body day actually trains the whole body ---------- */
const musclesTrained = (o) => {
  const s = build(o), hit = new Set();
  (s.blocks || []).forEach((b) => (b.items || []).forEach((ex) => (ex.muscles || []).forEach((m) => hit.add(m))));
  return hit;
};
const upper = ["chest", "back", "shoulders", "arms"];
t("a 60-minute full-body session trains at least one upper-body muscle",
  upper.some((m) => musclesTrained({ minutes: 60 }).has(m)), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
