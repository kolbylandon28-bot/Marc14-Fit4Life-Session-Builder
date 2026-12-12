/* A card may not tell a client two opposite things. The generator is the UNSUPERVISED path -
   nobody is standing there - so anything it prints has to agree with the effort number
   PRESCRIBE_RIR_MIN clamps.
   Run:  node js/engine/supervised-methods.test.js

   What happened. burnout, drop set and to-failure carried auto:true, so expandWithModifiers()
   fed them to the generator. Over 7,560 generated sessions, 1,129 (14.9%) contained one and
   the card read:

       Machine shoulder press burnout
       Go to failure, cut the load, straight back in. Stop when the rep quality goes.
       2-3 x 15-20 | 20-30 sec | RPE 8-9 - leave 1-2 in reserve, stop one rep short of failure

   The cue is authored effort text that never went through the primitive. Nothing gated it:
   a 75-year-old drew one as often as a 22-year-old (189 vs 187), a beginner as often as an
   advanced lifter (378 vs 378), and a shoulder-limitation client MORE often than an untagged
   one (319 vs 270). Second defect: modRx is merged only on the trainer path, so a generated
   "drop set" was prescribed 2-3 x 15-20 straight sets - a drop set in name and cue only.

   These tests go through buildSession and read what the card renders (rendering.js:617 prints
   ex.cue), not what a helper returns. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const eng = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const renderingSrc = fs.readFileSync(path.join(root, "js", "app", "rendering.js"), "utf8");
const grab = (re, label) => {
  const m = renderingSrc.match(re);
  if (!m) throw new Error("supervised-methods harness lost its dependency: " + label);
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
  "; return { buildSession, MODIFIERS, MODIFIER_BY_KEY, applyModifier, expandWithModifiers, LIBRARY, PRESCRIBE_RIR_MIN };")();

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
const show = (arr, n) => arr.slice(0, n || 4).concat(arr.length > (n || 4) ? ["+" + (arr.length - (n || 4)) + " more"] : []);

const spec = (o) => Object.assign({
  client: "T", profileId: "p1", goal: "hypertrophy", goals: ["hypertrophy"], experience: 3,
  age: 30, minutes: 45, muscles: [], injuries: [], zones: ZONES, availableDays: 3,
  trainingStyle: "auto", trainingPhase: "general", exercisePreferences: {},
  exercisePrescriptions: {}, exerciseSubstitutions: {}, limitationAssessments: {},
  phaseCompoundAnchors: {}, coachingPriorities: [], fitnessInterests: [],
}, o);

/* The three methods whose definition IS a prescription PRESCRIBE_RIR_MIN forbids. */
const SUPERVISED = ["burnout", "dropset", "tofailure"];
/* What a failure instruction looks like in a cue, however it is worded. */
const INSTRUCTS_FAILURE = /\bfail(ure|s|ing)?\b|every rep you own|strip roughly|cut the load|until you cannot|till you drop|empty the tank|nothing left in/i;

/* ---------- the flag, where the generator reads it ---------- */
t("the supervised methods are not auto",
  SUPERVISED.filter((k) => api.MODIFIER_BY_KEY[k] && api.MODIFIER_BY_KEY[k].auto !== false), []);
t("every supervised method still exists for a trainer to apply",
  SUPERVISED.filter((k) => !api.MODIFIER_BY_KEY[k]), []);
t("the trainer-only set is exactly what it should be",
  api.MODIFIERS.filter((m) => m.auto === false).map((m) => m.key).sort(),
  ["burnout", "dropset", "isohold", "pause", "tempo", "tofailure"].sort());

/* ---------- no auto modifier may instruct failure ---------- */
t("no auto modifier carries a failure cue",
  show(api.MODIFIERS.filter((m) => m.auto && INSTRUCTS_FAILURE.test(String(m.cue || ""))).map((m) => m.key)), []);
t("no auto modifier carries failure in its sets, reps or rest",
  show(api.MODIFIERS.filter((m) => m.auto && INSTRUCTS_FAILURE.test(
    [m.rx && m.rx.sets, m.rx && m.rx.reps, m.rx && m.rx.rest].join(" "))).map((m) => m.key)), []);
t("no library movement carries a failure cue of its own",
  show(api.LIBRARY.filter((ex) => INSTRUCTS_FAILURE.test(String(ex.cue || ""))).map((ex) => ex.name)), []);

/* ---------- the expansion the generator actually sees ---------- */
t("expandWithModifiers invents no supervised variant",
  show(api.expandWithModifiers(api.LIBRARY).filter((ex) => SUPERVISED.includes(ex.modifier)).map((ex) => ex.name)), []);
t("the expansion still invents the unsupervised ones",
  [...new Set(api.expandWithModifiers(api.LIBRARY).map((ex) => ex.modifier).filter(Boolean))].sort(),
  ["21s", "circuit", "finisher", "intervals", "sprints"]);

/* ---------- the sweep: what a real client reads ---------- */
const GOALS = ["strength","hypertrophy","fatloss","athletic","conditioning","recovery","general"];
const EXPS = [1,2,3], AGES = [22,48,75], MINS = [30,45,60];
const INJ = [[], ["shoulder"], ["knee"], ["lowintensity"]];
const EQ = [ZONES, ["dumbbell","bodyweight"], ["machine","cable"], ["bodyweight"]];
let built = 0, items = 0, withFinisher = 0;
const failureCues = [], supervisedItems = [], emptyFinishers = [], threw = [];
for (const goal of GOALS) for (const experience of EXPS) for (const age of AGES)
for (const minutes of MINS) for (const injuries of INJ) for (const zones of EQ) {
  let s;
  try { s = api.buildSession(spec({ goal, goals:[goal], experience, age, minutes, injuries, zones })); }
  catch (err) { threw.push(goal + "/" + age + "/" + experience + ": " + err.message); continue; }
  if (!s || !Array.isArray(s.blocks)) { threw.push(goal + "/" + age + ": no blocks"); continue; }
  built++;
  const fin = s.blocks.find((b) => b.key === "finisher");
  if (fin) {
    withFinisher++;
    if (!fin.items || !fin.items.length) emptyFinishers.push(goal + "/" + age + "/" + experience + "/" + minutes);
  }
  for (const b of s.blocks) for (const it of (b.items || [])) {
    items++;
    if (INSTRUCTS_FAILURE.test(String(it.cue || ""))) failureCues.push(it.name + " :: " + it.cue);
    if (SUPERVISED.includes(it.modifier)) supervisedItems.push(it.name);
  }
}
t("the sweep built every spec", show(threw), []);
t("no generated card instructs failure", show(failureCues, 3), []);
t("no generated session carries a supervised method", show(supervisedItems), []);
t("taking them out left no finisher block empty", show(emptyFinishers), []);

/* The counts are the point: a passing assertion on an empty sweep proves nothing. */
t("the sweep is the size it claims", [built > 2000, items > 15000, withFinisher > 500], [true, true, true]);

/* ---------- the trainer path keeps the structure the generator could not deliver ---------- */
const curl = api.LIBRARY.find((ex) => api.MODIFIER_BY_KEY.dropset.fits(ex));
t("a drop set is still applicable to something", !!curl, true);
if (curl) {
  const applied = api.applyModifier(curl, "dropset");
  t("applying it renames the movement for the client", applied.name, curl.name + " drop set");
  t("applying it carries the drop-set structure, which the generator never merged",
    applied.modRx && applied.modRx.reps, "3 drops, no rest");
  t("applying it keeps the base name so history still resolves", applied.baseName, curl.name);
}

console.log("\n" + pass + " passed, " + fail + " failed");
console.log("sweep: " + built + " sessions, " + items + " items, " + withFinisher + " with a finisher block");
process.exitCode = fail ? 1 : 0;
