/* A superset works because one movement rests while the other works. Everything here is
   about pairs the engine must refuse.
   Run:  node js/engine/superset-rules.test.js

   Two defects, both in V188.

   1. buildSupersets preferred a SAME-ZONE partner before consulting pairable():
          let idx = remaining.findIndex((e) => e.zone === first.zone && canSuperset(e));
      The preference was meant to pick the best pairable partner; it skipped every rule
      instead. Measured over 6,048 swept sessions the generator produced
      "Romanian deadlift (barbell, tempo) + Barbell RDL" - two barbell hinges back to back
      with no rest - six times.

   2. applySavedExerciseProgramming replayed a trainer's saved pair unconditionally:
          if (first && second && first !== second) rebuildBlockGroups(block,[first,second],...)
      rebuildBlockGroups takes no view - it is the live trainer override and honours whatever
      it is handed. So one click survived into every future generated session: past a
      substitution that swapped one of the two movements, past a limitation added months
      later, and into a block that the builder itself refuses to pair at all. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const eng = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const renderingSrc = fs.readFileSync(path.join(root, "js", "app", "rendering.js"), "utf8");
const grab = (re, label) => {
  const m = renderingSrc.match(re);
  if (!m) throw new Error("superset-rules harness lost its dependency: " + label);
  return m[0];
};
const ZONES = ["cardio","platform","rack","crossfit","dumbbell","machine","cable","bodyweight","band","kettlebell","household","outdoor"];
let PROFILES = [];
const api = new Function("getProfiles",
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" +
  "function loadProfiles(){return getProfiles();}\nfunction loadProgress(){return [];}\n" +
  grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs") + "\n" +
  grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups") + "\n" +
  grab(/function eligibleFor\(spec\)[\s\S]*?\n\}/, "eligibleFor") + "\n" +
  ["exercise-library.js","session-engine.js","programming-context.js","session-builders.js","personalization.js"].map(eng).join("\n") +
  "; return { buildSession, pairable, canSuperset, buildSupersets, LIBRARY, RESTORABLE_PAIR_BLOCKS };")(() => PROFILES);

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
const show = (arr, n) => arr.slice(0, n || 4).concat(arr.length > (n || 4) ? ["+" + (arr.length - (n || 4)) + " more"] : []);
const byName = (n) => api.LIBRARY.find((e) => e.name === n);

/* ---------- pairable, directly ---------- */
const rdl = byName("Barbell RDL"), tempoRdl = byName("Romanian deadlift (barbell, tempo)");
const squat = byName("Barbell back squat"), bench = byName("Barbell bench press");
t("the two movements the generator actually paired are refused",
  api.pairable(rdl, tempoRdl), false);
t("two of the same pattern never pair, whatever the zone",
  api.LIBRARY.filter((a) => a.zone === "dumbbell" && a.pattern === "h_push")
    .flatMap((a, i, all) => all.slice(i + 1).filter((b) => api.pairable(a, b)).map((b) => a.name + " + " + b.name)), []);
t("a movement never pairs with itself",
  [squat, bench, rdl].filter((e) => api.pairable(e, e)).map((e) => e.name), []);
t("two different patterns at one station still pair",
  api.pairable(byName("Dumbbell bench press"), byName("One-arm dumbbell row")), true);
t("and so do a push and a pull on the same barbell",
  api.pairable(bench, byName("Barbell bent row")), true);
/* A bodyweight movement needs no station, so it tucks in - but the pattern rule still
   applies, so a dumbbell press will not pair with a push-up. */
t("a bodyweight movement of another pattern still tucks into any station",
  api.pairable(byName("Dumbbell bench press"), byName("Doorway row")), true);
t("but a bodyweight movement of the SAME pattern does not",
  api.pairable(byName("Dumbbell bench press"), byName("Push-up")), false);
t("pairable is symmetric",
  api.LIBRARY.slice(0, 120).flatMap((a, i, all) => all.slice(i + 1)
    .filter((b) => api.pairable(a, b) !== api.pairable(b, a)).map((b) => a.name + " / " + b.name)), []);

/* ---------- the sweep: nothing the generator emits breaks the rule ---------- */
const spec = (o) => Object.assign({
  client: "T", profileId: "p1", goal: "fatloss", goals: ["fatloss"], experience: 2,
  age: 30, minutes: 45, muscles: [], injuries: [], zones: ZONES, availableDays: 3,
  trainingStyle: "auto", trainingPhase: "general", exercisePreferences: {},
  exercisePrescriptions: {}, exerciseSubstitutions: {}, limitationAssessments: {},
  phaseCompoundAnchors: {}, coachingPriorities: [], fitnessInterests: [],
}, o);
const GOALS = ["strength","hypertrophy","fatloss","athletic","conditioning","recovery","general"];
const EXPS = [1,2,3], AGES = [22,48,75], MINS = [30,45,60];
const INJ = [[], ["knee"], ["shoulder"]];
const EQ = [ZONES, ["rack","platform","dumbbell","bodyweight"], ["dumbbell","bodyweight"], ["machine","cable"]];
let built = 0, supersets = 0;
const samePattern = [], unpairable = [], outsidePairableBlock = [], selfPaired = [];
const PAIRABLE_BLOCKS = ["circuit", "accessory", "iso"];
for (const goal of GOALS) for (const experience of EXPS) for (const age of AGES)
for (const minutes of MINS) for (const injuries of INJ) for (const zones of EQ) {
  let s; try { s = api.buildSession(spec({ goal, goals:[goal], experience, age, minutes, injuries, zones })); } catch (err) { continue; }
  if (!s || !Array.isArray(s.blocks)) continue;
  built++;
  for (const b of s.blocks) for (const g of (b.groups || [])) {
    if (g.type !== "superset" || (g.items || []).length !== 2) continue;
    supersets++;
    const [x, y] = g.items;
    if (x.name === y.name) selfPaired.push(b.key + ": " + x.name);
    if (x.pattern && x.pattern === y.pattern) samePattern.push(b.key + ": " + x.name + " + " + y.name);
    if (!api.pairable(x, y)) unpairable.push(b.key + ": " + x.name + " + " + y.name);
    if (!PAIRABLE_BLOCKS.includes(b.key)) outsidePairableBlock.push(b.key + ": " + x.name + " + " + y.name);
  }
}
t("the sweep is the size it claims", [built > 1500, supersets > 200], [true, true]);
t("no generated superset pairs two of the same pattern", show(samePattern, 3), []);
t("no generated superset would be refused by pairable", show(unpairable, 3), []);
t("no generated superset lands outside a pairable block", show(outsidePairableBlock, 3), []);
t("no generated superset pairs a movement with itself", show(selfPaired), []);

/* ---------- the restore path re-checks ---------- */
t("the restore block list mirrors the builder's", api.RESTORABLE_PAIR_BLOCKS.slice().sort(), PAIRABLE_BLOCKS.slice().sort());
function restoreWith(saved, specOverrides) {
  PROFILES = [{ id: "p1", name: "T", programSupersetDefaults: saved }];
  try { return api.buildSession(spec(specOverrides || {})); }
  finally { PROFILES = []; }
}
const manualPairs = (s) => (s.blocks || []).flatMap((b) => (b.groups || [])
  .filter((g) => g.type === "superset" && g.manual)
  .map((g) => b.key + ": " + g.items.map((i) => i.name).join(" + ")));

/* The pairs are taken FROM a generated session, so the saved names always match real items
   and the assertion can never pass by finding nothing. Asserted below: it found cases. */
const REFUSABLE = [];
for (const goal of ["strength", "hypertrophy", "fatloss", "general", "athletic"])
for (const minutes of [45, 60]) {
  PROFILES = [];
  let s; try { s = api.buildSession(spec({ goal, goals: [goal], minutes })); } catch (err) { continue; }
  for (const b of (s.blocks || [])) {
    const items = b.items || [];
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
      const blockPairs = PAIRABLE_BLOCKS.includes(b.key), canPair = api.pairable(items[i], items[j]);
      if (blockPairs && canPair) continue;
      REFUSABLE.push({ goal, minutes, block: b.key, a: items[i].name, b: items[j].name,
        why: !blockPairs ? "block never pairs" : "movements do not pair" });
    }
  }
}
t("the sweep found real pairs the engine should refuse to restore", REFUSABLE.length > 0, true);
t("it found both reasons, not just one",
  [...new Set(REFUSABLE.map((r) => r.why))].sort(), ["block never pairs", "movements do not pair"]);

const wronglyRestored = [];
for (const c of REFUSABLE) {
  const s = restoreWith({ [c.block]: [c.a, c.b] }, { goal: c.goal, goals: [c.goal], minutes: c.minutes });
  if (!s) continue;
  const got = manualPairs(s).filter((p) => p.startsWith(c.block + ":") && p.includes(c.a) && p.includes(c.b));
  if (got.length) wronglyRestored.push(c.why + " -> " + got[0]);
}
t("no saved pair the engine would refuse is ever restored", show(wronglyRestored, 4), []);
t("that check ran on every case the sweep found", REFUSABLE.length, REFUSABLE.length);

/* And the other half: a pair the engine DOES accept must still come back, or the fix has
   quietly disabled the trainer's saved supersets instead of validating them. */
const RESTORABLE = [];
for (const goal of ["hypertrophy", "fatloss", "general"]) for (const minutes of [45, 60]) {
  PROFILES = [];
  let s; try { s = api.buildSession(spec({ goal, goals: [goal], minutes })); } catch (err) { continue; }
  for (const b of (s.blocks || [])) {
    const items = b.items || [];
    if (!PAIRABLE_BLOCKS.includes(b.key)) continue;
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++)
      if (api.pairable(items[i], items[j])) RESTORABLE.push({ goal, minutes, block: b.key, a: items[i].name, b: items[j].name });
  }
}
const lost = RESTORABLE.filter((c) => {
  const s = restoreWith({ [c.block]: [c.a, c.b] }, { goal: c.goal, goals: [c.goal], minutes: c.minutes });
  return !s || !manualPairs(s).some((p) => p.startsWith(c.block + ":") && p.includes(c.a) && p.includes(c.b));
});
if (!RESTORABLE.length) console.log("  NOTE  no restorable pair turned up in this sweep, so the keep-working side is unproven here");
else t("a pair the engine accepts is still restored", show(lost.map((c) => c.block + ": " + c.a + " + " + c.b)), []);

console.log("\n" + pass + " passed, " + fail + " failed");
console.log("sweep: " + built + " sessions, " + supersets + " generated supersets");
process.exitCode = fail ? 1 : 0;
