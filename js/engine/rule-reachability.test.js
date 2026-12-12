/* A safety rule that exists but cannot be reached is worse than no rule, because the code
   reads as though the client is protected.
   Run:  node js/engine/rule-reachability.test.js

   What happened. applyLimitationRxCaps() was wired in at session-builders.js reading
   `spec.limitations`. Nothing in js/ has ever written that key: every spec builder emits
   `injuries` (generation.js cloneSpec, forms.js, readiness-progress.js) and the rest of the
   engine reads `injuries` too. So the function was handed undefined on every call,
   limitationRirFloor(undefined) returned null, and the prescription came back untouched.
   A hypertrophy client tagged `lowintensity` - the tag that exists for cleared cardiac and
   deconditioned clients - was prescribed RIR [1,2], "RPE 8-9 · last set within 1-2 of
   failure", byte-identical to an untagged client. The rule, its rirFloor and its note were
   all correct and all unreachable.

   The whole suite passed throughout, because every test of that rule called the helper
   directly instead of going through buildSession. These tests go through buildSession. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const eng = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const renderingSrc = fs.readFileSync(path.join(root, "js", "app", "rendering.js"), "utf8");
const grab = (re, label) => {
  const m = renderingSrc.match(re);
  if (!m) throw new Error("rule-reachability harness lost its dependency: " + label);
  return m[0];
};
const ZONES = ["cardio","platform","rack","crossfit","dumbbell","machine","cable","bodyweight","band","kettlebell","household","outdoor"];
const api = new Function(
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" +
  "function loadProfiles(){return [];}\nfunction loadProgress(){return [];}\n" +
  grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs") + "\n" +
  grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups") + "\n" +
  grab(/function eligibleFor\(spec\)[\s\S]*?\n\}/, "eligibleFor") + "\n" +
  ["exercise-library.js","session-engine.js","programming-context.js","session-builders.js","personalization.js"].map(eng).join("\n") +
  "; return { buildSession, LIMITATION_RULES, limitationRirFloor, MOVEMENT_RESTRICTIONS };")();

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* The spec shape REAL callers build. injuries, not limitations. */
const spec = (o) => Object.assign({
  client: "T", profileId: "p1", goal: "hypertrophy", goals: ["hypertrophy"], experience: 3,
  age: 30, minutes: 45, muscles: [], injuries: [], zones: ZONES, availableDays: 3,
  trainingStyle: "auto", trainingPhase: "general", exercisePreferences: {},
  exercisePrescriptions: {}, exerciseSubstitutions: {}, limitationAssessments: {},
  phaseCompoundAnchors: {}, coachingPriorities: [], fitnessInterests: [],
}, o);
const rxFor = (o) => api.buildSession(spec(o)).prescription;

/* ---------- the engine reads the key the spec actually carries ---------- */
t("the limitation effort cap is reachable through spec.injuries",
  Number(rxFor({ injuries: ["lowintensity"] }).rirFloor), 4);
t("and an untagged client is not capped",
  rxFor({}).rirFloor === undefined || rxFor({}).rirFloor === null, true);
t("the tag actually changes what the client is told to do",
  rxFor({ injuries: ["lowintensity"] }).rpe === rxFor({}).rpe, false);
t("a capped client is held at RPE 6 or easier, not sent to near-failure",
  (() => { const r = rxFor({ injuries: ["lowintensity"] }).rir; return r[0] >= 4; })(), true);
t("nothing tells a capped client to go to failure",
  /failure/i.test(String(rxFor({ injuries: ["lowintensity"] }).note || "")), false);
t("session-builders no longer reads a key no spec writes",
  /applyLimitationRxCaps\([^)]*spec\.limitations\s*\)/.test(eng("session-builders.js")), false);

/* ---------- every rule carrying an effort cap must be reachable the same way ---------- */
const capped = Object.keys(api.LIMITATION_RULES || {})
  .filter((tag) => Number.isFinite(Number((api.LIMITATION_RULES[tag] || {}).rirFloor)));
t("at least one limitation rule carries an effort cap", capped.length > 0, true);
t("EVERY rule with an rirFloor reaches the prescription through spec.injuries",
  capped.filter((tag) => {
    const want = Number(api.LIMITATION_RULES[tag].rirFloor);
    const got = Number(rxFor({ injuries: [tag] }).rirFloor);
    return !(got >= want);
  }), []);
t("and each one is honoured at its own strength, not a weaker shared default",
  capped.map((tag) => [tag, Number(rxFor({ injuries: [tag] }).rirFloor)]),
  capped.map((tag) => [tag, Number(api.LIMITATION_RULES[tag].rirFloor)]));

/* ---------- the tag vocabulary the UI can set is the one the engine honours ---------- */
t("every movement restriction the UI can set is a real rule",
  (api.MOVEMENT_RESTRICTIONS || []).filter((tag) => !api.LIMITATION_RULES[tag]), []);

/* ---------- a rule still cannot be overridden by a programming wish ---------- */
t("the cap survives the goal that pushes hardest",
  ["strength", "hypertrophy", "athletic"].map((goal) =>
    Number(rxFor({ goal, goals: [goal], injuries: ["lowintensity"] }).rirFloor) >= 4), [true, true, true]);
t("the cap survives every experience level",
  [1, 2, 3].map((experience) =>
    Number(rxFor({ experience, injuries: ["lowintensity"] }).rirFloor) >= 4), [true, true, true]);
t("the cap survives a short session, where the engine compresses everything else",
  [30, 45, 60].map((minutes) =>
    Number(rxFor({ minutes, injuries: ["lowintensity"] }).rirFloor) >= 4), [true, true, true]);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
