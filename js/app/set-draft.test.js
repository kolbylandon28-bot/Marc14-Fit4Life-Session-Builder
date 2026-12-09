/* Tests that an in-progress set draft can only land on the exercise it was typed for.
   Run:  node js/app/set-draft.test.js

   UX-005: 4 typed into a Rower "Minutes" box was recorded as 4 REPS on the next exercise.
   renderActiveWorkout() stashes the live inputs first, because fifteen redraw paths would
   otherwise wipe what the client typed. saveActiveSet advances pairIndex/unitIndex BEFORE
   re-rendering, so the stash resolved the NEXT exercise while the inputs still held the
   previous one's values - and drafts are keyed by exercise name. The render now tags the
   reps input with the exercise and set it belongs to, and the stash bails on a mismatch. */
const fs = require("fs"), path = require("path");
const pa = fs.readFileSync(path.join(__dirname, "program-app.js"), "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(66) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* The real stash, with its five dependencies stubbed. */
const grab = (re, label) => { const m = pa.match(re); if (!m) throw new Error("set-draft harness lost " + label); return m[0]; };
const src = [
  grab(/function activeDraftKey\(exerciseName,setNumber\)[^\n]*/, "activeDraftKey"),
  grab(/function stashActiveSetDraft\(\) \{[\s\S]*?\n\}/, "stashActiveSetDraft"),
].join("\n");
const input = (value, draftKey) => ({ value, dataset: draftKey == null ? {} : { draftKey } });
function harness(options) {
  const activeWorkout = { unitIndex: options.unitIndex, pairIndex: options.pairIndex || 0, shortened: false, draftSets: {} };
  const fn = new Function("activeAssignmentAndSession", "activeWorkoutUnits", "activeWorkout", "byId", "nextActiveSetNumber",
    src + "\nreturn { stashActiveSetDraft, activeDraftKey };");
  const api = fn(
    () => ({ session: { sessionId: "s1" }, profile: { id: "p1", name: "Client" } }),
    () => options.units,
    activeWorkout,
    (id) => options.dom[id] || null,
    () => options.setNumber,
  );
  api.stashActiveSetDraft();
  return { draftSets: activeWorkout.draftSets, activeDraftKey: api.activeDraftKey };
}
const ROWER = { name: "Rower easy pace", zone: "cardio" }, BANDED = { name: "Banded shoulder external rotation", zone: "shoulders" };
const units = [{ type: "straight", items: [ROWER], block: { title: "Cardio", rx: {} } },
               { type: "straight", items: [BANDED], block: { title: "Shoulders", rx: {} } }];

/* The reported defect: indices already on exercise 2, inputs still holding exercise 1. */
const crossed = harness({
  units, unitIndex: 1, setNumber: 1,
  dom: { activeSetReps: input("4", "Rower easy pace::1"), activeSetEffort: input("", "") },
});
t("a typed value never lands on the next exercise", crossed.draftSets[BANDED.name], undefined);
t("and nothing at all is stashed from stale inputs", Object.keys(crossed.draftSets), []);

/* The reason the stash is in the render at all: a redraw must not lose typed numbers. */
const samePage = harness({
  units, unitIndex: 1, setNumber: 2,
  dom: { activeSetLoad: input("95", null), activeSetReps: input("8", "Banded shoulder external rotation::2"), activeSetEffort: input("7", null) },
});
t("a redraw on the same exercise still saves the draft",
  samePage.draftSets[BANDED.name] && samePage.draftSets[BANDED.name][2], { load: "95", reps: "8", rpe: "7" });

/* Same exercise, but the row on screen is a different set than the one the indices want. */
const wrongSet = harness({
  units, unitIndex: 1, setNumber: 3,
  dom: { activeSetReps: input("8", "Banded shoulder external rotation::1"), activeSetEffort: input("", null) },
});
t("a stale set number does not write onto another set", Object.keys(wrongSet.draftSets), []);

/* Pre-v196 markup, or no row rendered at all. */
const untagged = harness({
  units, unitIndex: 0, setNumber: 1,
  dom: { activeSetReps: input("4", null) },
});
t("an untagged input is treated as stale", Object.keys(untagged.draftSets), []);
t("no reps input on screen is a no-op", Object.keys(harness({ units, unitIndex: 0, setNumber: 1, dom: {} }).draftSets), []);

/* Empty boxes are not a draft, and never were. */
const empty = harness({
  units, unitIndex: 0, setNumber: 1,
  dom: { activeSetReps: input("", "Rower easy pace::1"), activeSetEffort: input("", null) },
});
t("an empty row is not stashed", Object.keys(empty.draftSets), []);

/* The tag the render writes has to be the key the stash compares. */
t("the key is exercise plus set", harness({ units, unitIndex: 0, setNumber: 1, dom: {} }).activeDraftKey("Rower easy pace", 1), "Rower easy pace::1");

/* Both logging rows tag their reps box, and the paths that move the indices stash BEFORE
   they move, so the guard cannot cost a client their typed numbers. */
t("the primary row tags its reps input",
  /reps\.id = 'activeSetReps';[^\n]*reps\.dataset\.draftKey = activeDraftKey\(exercise\.name,nextUnset\)/.test(pa), true);
t("the superset partner row tags its reps input",
  /reps\.id = 'activeSetRepsB';[^\n]*reps\.dataset\.draftKey = activeDraftKey\(partner\.name,nextUnset\)/.test(pa), true);
t("selectActiveUnit stashes before moving", /stashActiveSetDraft\(\); activeWorkout\.unitIndex = target/.test(pa), true);
t("moveActiveUnit stashes before moving", /stashActiveSetDraft\(\); activeWorkout\.unitIndex = Math\.max\(0,Math\.min\(units\.length - 1/.test(pa), true);
t("the superset toggle stashes before resetting the pair",
  /function setActiveSupersetMode\(enabled\) \{ stashActiveSetDraft\(\);/.test(pa), true);
t("setActivePair still stashes first", /function setActivePair\(index\) \{ stashActiveSetDraft\(\);/.test(pa), true);
t("the render still stashes first", /function renderActiveWorkout\(\) \{\n  stashActiveSetDraft\(\);/.test(pa), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
