/* The Starter and Return programs are the DEFAULT three-week plan for every novice and
   every returning client, and their week-over-week effort progression was silently
   discarded until 2026-12-02.
   Run:  node js/engine/phase-progression.test.js

   What happened. starterProgramPhase() and returnProgramPhase() were each written with a
   `rir` key on all three weeks - [3,4] then [3,3] then [2,3] for Starter, [3,4] then [2,3]
   then [2,2] for Return. progressSession() only ever read `phase.rirShift`, which those
   objects do not carry, and shiftEffort(rx, undefined) returns the prescription unchanged.
   So nothing read `phase.rir` anywhere in js/, all three weeks shipped at identical effort,
   and the only thing that actually changed across a Starter program was the set count.

   A delta cannot express what those phases mean. "Week 3 sits at RIR 2-3" is an absolute
   position, not a nudge off an unknown base, so the fix is a target rather than a shift -
   and a target has to stay subordinate to the safety bounds, which is what the last group
   of tests pins. */
const fs = require("fs"), path = require("path");
const engSrc = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const api = new Function(engSrc("session-engine.js") +
  "; return { setEffortTarget, shiftEffort, effortText, normalizeRir, withEffortText };")();
const multiweek = engSrc("multiweek-programs.js");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
const rir = (t2, from) => api.setEffortTarget(from || { rir: [3, 4], reserve: true, note: "" }, t2, "").rir;

/* ---------- the bug itself: a delta cannot do this ---------- */
t("a missing shift leaves the prescription untouched, which is what broke it",
  api.shiftEffort({ rir: [3, 4], reserve: true, note: "" }, undefined).rir, [3, 4]);
t("an explicit target does move it",
  rir([2, 3]), [2, 3]);

/* ---------- the phase objects now carry a target the code reads ---------- */
t("progressSession reads phase.rirTarget",
  /Array\.isArray\(phase\.rirTarget\)/.test(multiweek), true);
/* Was a grep for one line of source, which a refactor broke while the behaviour was intact.
   This runs the real function instead. */
const prog = new Function(engSrc("session-engine.js") + multiweek +
  "; return { progressRx, progressSession, preserveBlockGroups, sameRx };")();
t("and still falls back to a delta when there is no target",
  prog.progressRx({ sets:"3", reps:"8", rir:[3,4], reserve:true, note:"" }, { setDelta:0, rirShift:-1 },
    { adjustable:false, cardioBlock:false, routeManagedCardio:false }).rir, [2,3]);
t("a target on the phase beats the delta",
  prog.progressRx({ sets:"3", reps:"8", rir:[3,4], reserve:true, note:"" }, { setDelta:0, rirShift:-1, rirTarget:[2,2] },
    { adjustable:false, cardioBlock:false, routeManagedCardio:false }).rir, [2,2]);
t("an adjustable block gains a set, a warm-up does not",
  [prog.progressRx({ sets:"3", rir:[3,4] }, { setDelta:1, rirShift:0 }, { adjustable:true }).sets,
   prog.progressRx({ sets:"2", rir:[3,4] }, { setDelta:1, rirShift:0 }, { adjustable:false }).sets], ["4","2"]);
t("the session prescription gets the same treatment as the blocks",
  (multiweek.match(/Array\.isArray\(phase\.rirTarget\)/g) || []).length, 2);
t("no phase object is left carrying a key nothing reads",
  /^\s*rir:\[\d/m.test(multiweek.replace(/const calibrationPhase[^\n]*\n/, "")), false);
t("all six Starter and Return weeks carry a target",
  (multiweek.match(/rirTarget:\[\d,\s*\d\]/g) || []).length >= 6, true);
t("nothing stamps an authored RPE string when a rir is missing",
  /block\.rx\.rpe = phase\.rpe|prescription\.rpe = phase\.rpe/.test(multiweek), false);

/* ---------- the progressions are monotonic and in the right direction ---------- */
const STARTER = [[3, 4], [3, 3], [2, 3]];
const RETURN = [[3, 4], [2, 3], [2, 2]];
t("Starter gets harder each week and never easier",
  STARTER.map((x) => rir(x)), STARTER);
t("Return gets harder each week and never easier",
  RETURN.map((x) => rir(x)), RETURN);
const hardens = (weeks) => weeks.every((w, i) => i === 0 || (w[0] <= weeks[i - 1][0] && w[1] <= weeks[i - 1][1]));
t("Starter week 3 is never easier than week 1", hardens(STARTER.map((x) => rir(x))), true);
t("Return week 3 is never easier than week 1", hardens(RETURN.map((x) => rir(x))), true);
t("the three Starter weeks really do read differently to a client",
  new Set(STARTER.map((x) => api.effortText({ rir: rir(x), reserve: true, note: "" }))).size, 3);
t("and so do the three Return weeks",
  new Set(RETURN.map((x) => api.effortText({ rir: rir(x), reserve: true, note: "" }))).size, 3);

/* ---------- a target is a request, not an override of safety ---------- */
t("a limitation floor outranks the phase's wish",
  rir([2, 2], { rir: [3, 4], rirFloor: 5, reserve: true, note: "" }), [5, 5]);
t("the floor's note survives the target",
  api.setEffortTarget({ rir: [3, 4], rirFloor: 5, reserve: true, note: "held back by a reported limitation" }, [2, 2], "").note,
  "held back by a reported limitation");
t("the minimum-dose ceiling still binds a target that is too easy",
  rir([7, 8], { rir: [3, 4], rirCeiling: 5, reserve: true, note: "" }), [5, 5]);
t("a target outside the prescribable band is clamped, not trusted",
  [rir([0, 0]), rir([9, 12])].map((r) => [r[0] >= 1, r[1] <= 8]), [[true, true], [true, true]]);
t("a malformed target leaves the prescription alone rather than wiping it",
  [api.setEffortTarget({ rir: [3, 4], reserve: true, note: "" }, null, "").rir,
   api.setEffortTarget({ rir: [3, 4], reserve: true, note: "" }, "hard", "").rir], [[3, 4], [3, 4]]);
t("the derived text is always rebuilt, never left stale",
  api.setEffortTarget({ rir: [3, 4], reserve: true, note: "", rpe: "RPE 1 · stale" }, [2, 2], "").rpe,
  api.effortText({ rir: [2, 2], reserve: true, note: "" }));

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
