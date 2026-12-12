/* Run: node js/app/exercise-bank-preserve.test.js

   saveExerciseBankEntry built its record from the form inputs alone, and a saved edit
   REPLACES the built-in entry wholesale (applyExerciseLibraryEdits). So every field the
   form has no input for vanished the moment a trainer saved any edit at all: family,
   rank, loadability, failureMode, skillDemand, systemicCost, depth, repCeiling, boneLoad,
   stretchType, targetJoints. 326 movements carry family, 325 rank, 324 the next four.
   The generator reads all of them, so correcting one typo in a cue quietly degraded that
   movement everywhere - and nothing told anyone.

   The fix carries the previous record underneath and lets the form win on top. The two
   halves are pinned here: a field the form knows nothing about SURVIVES, and a field the
   form does own can still be CLEARED. A blind spread would pass the first and fail the
   second, which is why both are here. */

const fs = require("fs"), path = require("path");
const pa = fs.readFileSync(path.join(__dirname, "program-app.js"), "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got  " + JSON.stringify(got) + "\n        want  " + JSON.stringify(want)));
};
const grab = (re, label) => { const m = pa.match(re); if (!m) throw new Error("exercise-bank-preserve harness lost " + label); return m[0]; };

const src = [
  grab(/const EXERCISE_ROLE_FIELDS = \[[^\]]*\];/, "EXERCISE_ROLE_FIELDS"),
  grab(/function saveExerciseBankEntry\(\) \{[\s\S]*?\n\}/, "saveExerciseBankEntry"),
].join("\n");

/* A built-in entry as the library really holds one: the form knows about name, cue,
   muscles, aliases and the rest; it has no input at all for the fields after `cue`. */
const BUILT_IN = {
  bankId: "barbell-bench-press", bankSource: "built-in", name: "Barbell bench press",
  zone: "rack", pattern: "h_push", region: "push", exp: 2, impact: 2, unilateral: false,
  avoid: ["shoulder"], muscles: ["chest"], assists: ["frontdelt", "triceps"],
  aliases: ["bench", "bench press"], demands: ["supine"], cue: "Old cue.",
  safetyReviewed: true, safetySource: "inferred",
  family: "h_push", rank: 14, loadability: "fine", failureMode: "traps",
  skillDemand: 2, systemicCost: 3, depth: "full", repCeiling: 12,
  boneLoad: { axial: false, sites: ["shoulder"], grfClass: 0 },
};
const SILENT = ["family","rank","loadability","failureMode","skillDemand","systemicCost","depth","repCeiling","boneLoad"];

function save(form, previous) {
  const library = previous ? [JSON.parse(JSON.stringify(previous))] : [];
  const fields = Object.assign({
    exerciseBankId: previous ? previous.bankId : "", exerciseBankName: "Barbell bench press",
    exerciseBankAliases: "bench, bench press", exerciseBankZone: "rack", exerciseBankPattern: "h_push",
    exerciseBankRegion: "push", exerciseBankExperience: "2", exerciseBankImpact: "2",
    exerciseBankCue: "New cue.", exerciseBankInstructions: "", exerciseBankVideo: "",
    exerciseBankRegression: "", exerciseBankProgression: "", exerciseBankCardio: "",
    exerciseBankRole: "standard", exerciseBankFinisherType: "pump",
    exerciseBankUnilateral: false, exerciseBankSafetyReviewed: true,
  }, form.fields || {});
  const selected = Object.assign({
    exerciseBankMuscles: ["chest"], exerciseBankAssists: ["frontdelt","triceps"],
    exerciseBankAvoid: ["shoulder"], exerciseBankDemands: ["supine"], exerciseBankPreps: [],
  }, form.selected || {});
  let written = null;
  const api = new Function("byId","selectedOptionValues","fillSelectOptions","LIBRARY","BASE_LIBRARY",
    "loadExerciseLibraryEdits","writeExerciseLibraryEdits","applyExerciseLibraryEdits","closeExerciseEditor",
    "renderCoachModule","showToast","currentAccountIdentity","ownerOnlyMutation","practiceBlocksBankEdit",
    "normalizeExerciseSafetyMetadata","inferExerciseDemands","exerciseBankId","capture",
    src + "\nreturn saveExerciseBankEntry;")(
      (id) => ({ get value() { return String(fields[id] == null ? "" : fields[id]); },
                 set value(v) { fields[id] = v; },
                 get checked() { return Boolean(fields[id]); },
                 set checked(v) { fields[id] = v; } }),
      (id) => (selected[id] || []).slice(),
      () => {}, library, [{ bankId: "barbell-bench-press", name: "Barbell bench press" }],
      () => [], (edits) => { written = edits; return true; }, () => {}, () => {}, () => {}, () => {},
      () => ({ displayName: "Owner" }), () => true, () => false,
      (exercise) => exercise, () => ["supine"],
      (item) => item && item.bankId || "barbell-bench-press",
      null);
  const result = api();
  return { result, stored: written && written[0] && written[0].exercise };
}

/* ---------- 1. a field the form knows nothing about survives a save ---------- */

const edited = save({ fields: { exerciseBankCue: "New cue." } }, BUILT_IN);
t("the edit actually saved", Boolean(edited.stored), true);
t("the cue he typed is what got stored", edited.stored && edited.stored.cue, "New cue.");
SILENT.forEach((key) => {
  t(key + " survives an unrelated edit", JSON.stringify(edited.stored && edited.stored[key]), JSON.stringify(BUILT_IN[key]));
});
t("nothing the form never sees is dropped",
  SILENT.filter((key) => edited.stored[key] === undefined), []);
t("the stored record does not claim to be built-in",
  edited.stored && edited.stored.bankSource, undefined);

/* ---------- 2. a field the form DOES own can still be cleared ---------- */
/* A blind spread of the previous record would make these impossible. */

const cleared = save({
  fields: { exerciseBankAliases: "", exerciseBankCue: "", exerciseBankRegion: "cardio", exerciseBankCardio: "bike" },
  selected: { exerciseBankMuscles: [], exerciseBankAssists: [], exerciseBankAvoid: [] },
}, BUILT_IN);
t("a muscle can be removed", cleared.stored && cleared.stored.muscles, []);
t("an assistance muscle can be removed", cleared.stored && cleared.stored.assists, []);
t("an injury exclusion can be removed", cleared.stored && cleared.stored.avoid, []);
t("every alias can be removed", cleared.stored && cleared.stored.aliases, []);
t("a cue can be emptied", cleared.stored && cleared.stored.cue, "");
t("...while the silent fields still survive the same save",
  cleared.stored && cleared.stored.family, BUILT_IN.family);

/* ---------- 3. the role dropdown still owns the role ---------- */
/* Carrying the previous record forward must not make a role change impossible. */

const wasPrimary = Object.assign({}, BUILT_IN, { primary: true });
const demoted = save({ fields: { exerciseBankRole: "standard" } }, wasPrimary);
t("a movement demoted from primary stops being an anchor lift",
  demoted.stored && demoted.stored.primary, undefined);
t("...and keeps its silent fields", demoted.stored && demoted.stored.rank, BUILT_IN.rank);

const wasFinisher = Object.assign({}, BUILT_IN, { finisher: true, ftype: "pump", fmuscles: ["chest"] });
const unfinished = save({ fields: { exerciseBankRole: "standard" } }, wasFinisher);
t("a movement that stops being a finisher loses finisher",
  unfinished.stored && unfinished.stored.finisher, undefined);
t("...and loses ftype", unfinished.stored && unfinished.stored.ftype, undefined);
t("...and loses fmuscles", unfinished.stored && unfinished.stored.fmuscles, undefined);

const wasWarmup = Object.assign({}, BUILT_IN, { preps: ["upper"] });
const notWarmup = save({ fields: { exerciseBankRole: "standard" } }, wasWarmup);
t("a movement that stops being a warm-up loses its preps",
  notWarmup.stored && notWarmup.stored.preps, undefined);

const promoted = save({ fields: { exerciseBankRole: "primary" } }, BUILT_IN);
t("a movement promoted to primary becomes an anchor lift",
  promoted.stored && promoted.stored.primary, true);

/* ---------- 4. a brand-new exercise still works with no previous record ---------- */

const fresh = save({ fields: { exerciseBankId: "", exerciseBankName: "Dumbbell JM press" } }, null);
t("a new exercise saves with no previous record", Boolean(fresh.stored), true);
t("...and carries no invented fields",
  SILENT.filter((key) => fresh.stored[key] !== undefined), []);
t("...and still has what the form gave it", fresh.stored && fresh.stored.muscles, ["chest"]);

t("every role field is cleared before the role is applied",
  /EXERCISE_ROLE_FIELDS\.forEach\(\(key\) => \{ delete exercise\[key\]; \}\);/.test(pa), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
