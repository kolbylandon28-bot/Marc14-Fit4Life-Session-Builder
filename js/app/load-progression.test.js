/* Tests the load recommender and the solo-day supervision chain.
   Run:  node js/app/load-progression.test.js

   recommendedLoadFor is the ONE place the app already reads a client's logged sets back and
   acts on them. It was wired toward overreach on both of its inputs. plannedRepTarget takes
   the FIRST integer, so finishing 12 of a prescribed "8-12" read as a four-rep overshoot and
   multiplied the load. Then a skipped effort dropdown is stored as null, Number(null) is 0,
   and 0 <= 7 matched the "easy" branch and added a further 2.5%. Measured end to end on the
   shipped code: 100lb became 210lb in six sessions, for a client doing exactly what the
   prescription asked. Logging an honest RPE 8 the whole way still reached 180lb.

   Separately: a programme assignment never carried `supervision`, so
   activeAssignmentSupervision() fell through to "trainer" and the in-session pain stop
   (`supervision !== "trainer" && pain >= orange`) was false on every programmed day - while
   soloTrainingDays() places those days only where NO trainer is booked. */
const fs = require("fs"), path = require("path");
const app = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const engine = (f) => fs.readFileSync(path.join(__dirname, "..", "engine", f), "utf8");
const rendering = app("rendering.js"), programApp = app("program-app.js");
const generation = engine("generation.js"), multiweek = engine("multiweek-programs.js");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(64) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* ---------- the real recommendedLoadFor, with its four dependencies stubbed ---------- */
function harness(entries, rx, exercise) {
  const grab = (re, label) => {
    const m = rendering.match(re);
    if (!m) throw new Error("load-progression harness lost its dependency: " + label);
    return m[0];
  };
  const src = [
    grab(/const TIMED_PRESCRIPTION = [^\n]*/, "TIMED_PRESCRIPTION"),
    grab(/function repsArePrescribedInTime\(rx\)[\s\S]*?\n\}/, "repsArePrescribedInTime"),
    grab(/function authoredRepCeiling\(exercise\)[\s\S]*?\n\}/, "authoredRepCeiling"),
    grab(/function plannedRepTarget\(rx, exercise\)[\s\S]*?\n\}/, "plannedRepTarget"),
    grab(/function plannedRepCeiling\(rx, exercise\)[\s\S]*?\n\}/, "plannedRepCeiling"),
    grab(/function recommendedLoadFor\(client, exercise, rx\)[\s\S]*?\n\}/, "recommendedLoadFor"),
  ].join("\n");
  const fn = new Function("loadProgress", "clientMatches", "loadProfiles", "baselineCanTailor",
    src + "\nreturn { recommendedLoadFor, plannedRepTarget, plannedRepCeiling };");
  const api = fn(() => entries, (a, b) => String(a) === String(b), () => [], () => false);
  harness.readers = api;
  return api.recommendedLoadFor("Sam", exercise || { name: "Barbell back squat" }, rx);
}
const readers = () => { harness([], { reps: "8\u201312" }); return harness.readers; };
const setEntry = (load, reps, rpe) => ([{ type: "set", client: "Sam", label: "Barbell back squat",
  data: { load, reps, rpe, unit: "lb" } }]);

/* Six sessions of the same performance, feeding each result back in. */
function sixSessions(reps, rpe, rx, exercise, start) {
  let load = start || 100; const seen = [];
  for (let i = 0; i < 6; i++) {
    load = harness([{ type: "set", client: "Sam", label: (exercise || {}).name || "Barbell back squat",
      data: { load, reps, rpe, unit: "lb" } }], rx, exercise).load;
    seen.push(load);
  }
  return seen;
}
const RANGE = { reps: "8–12" };

t("the rep ceiling reads the top of the range, not the bottom",
  harness(setEntry(100, 12, 7), RANGE).load > 100, true);
t("perfect compliance with no effort logged does not move the load",
  sixSessions(12, null, RANGE), [100, 100, 100, 100, 100, 100]);
t("an empty-string effort is treated the same as a skipped one",
  sixSessions(12, "", RANGE), [100, 100, 100, 100, 100, 100]);
t("topping the range at RPE 7 earns weight",
  sixSessions(12, 7, RANGE)[5] > 100, true);
t("and does so gradually, not explosively",
  sixSessions(12, 7, RANGE)[5] <= 140, true);
/* This used to assert [100,100,100,100,100,100] and it passed on the shipped code - but it
   was pinning a rounding artifact, not the design. The arithmetic adds 2.5% here
   (completedReps >= repCeiling && ratedRpe != null), and 2.5% of 100 lb is 2.5, less than
   half the 5 lb step, so Math.round put it straight back to 100. Double progression is the
   stated design two comments up - "inside the range the load holds and the reps climb" -
   so topping the range EARNS weight; reporting RPE 8 means hard, not too hard. The old
   expectation described what the rounding did, not what the engine decided. */
t("topping the range at RPE 8 earns weight, one step at a time",
  sixSessions(12, 8, RANGE), [105, 110, 115, 120, 125, 130]);
t("and RPE 9 at the ceiling still takes weight off",
  sixSessions(12, 9, RANGE)[0] < 100, true);
t("RPE 9 takes weight off",
  sixSessions(12, 9, RANGE)[0] < 100, true);
t("the middle of the range holds the load - reps climb first",
  sixSessions(10, null, RANGE), [100, 100, 100, 100, 100, 100]);
t("the bottom of the range is compliance, not failure",
  sixSessions(8, null, RANGE), [100, 100, 100, 100, 100, 100]);
t("missing the range takes weight off even with no effort logged",
  sixSessions(5, null, RANGE)[0] < 100, true);
/* The regression itself. On the shipped code this read 210. */
t("the runaway is gone: six sessions of 12 reps, effort blank, never doubles",
  sixSessions(12, null, RANGE)[5] < 150, true);
t("no single session moves more than 10%",
  (() => { const r = harness(setEntry(100, 20, 6), { reps: "5" }); return r.load <= 110; })(), true);
t("a single prescribed number still works as its own floor and ceiling",
  typeof harness(setEntry(100, 5, 7), { reps: "5" }).load, "number");
t("no logged history still asks for a baseline rather than guessing",
  harness([], RANGE).label, "Establish a baseline");

/* ---------- a clock reading is not a rep count (V189) ---------- */
/* Both readers pulled digits out of a sentence with no idea what they measured.
   "30-45 sec or 10-12 per side" gave floor 30 and ceiling 12 - a floor above its own
   ceiling - and `completedReps < repFloor` reads as "too hard, take weight off". A client
   logging an honest 12 per side walked DOWN 5% a session. Measured over 7,560 generated
   sessions: 3,747 items carried an inverted pair. */
const TIMED = [
  "30\u201345 sec or 10\u201312 per side",
  "30\u201345s hold or 8\u201310 slow",
  "3\u20135 min easy",
  "30 sec fast",
  "12\u201318 min continuous",
  "10\u201315 (or 40s work)",
  "30\u201340 sec hard / 20\u201330 sec easy",
];
const REPS_ONLY = ["8\u201312", "10\u201312", "5\u20136", "3\u20135 per side", "6\u20138 controlled per side", "8\u201312 quality reps", "5"];
t("a timed prescription yields no rep floor",
  TIMED.filter((reps) => readers().plannedRepTarget({ reps }) !== null), []);
t("a timed prescription yields no rep ceiling",
  TIMED.filter((reps) => readers().plannedRepCeiling({ reps }) !== null), []);
t("a rep prescription still reads as reps",
  REPS_ONLY.filter((reps) => readers().plannedRepTarget({ reps }) == null), []);
t("no prescription the engine emits reads as floor-above-ceiling",
  TIMED.concat(REPS_ONLY).filter((reps) => {
    const f = readers().plannedRepTarget({ reps }), c = readers().plannedRepCeiling({ reps });
    return f != null && c != null && f > c;
  }), []);
/* The decay this closes, end to end. On the shipped code: 100 -> 70 in six sessions. */
t("honest compliance with a timed core movement no longer walks the load down",
  sixSessions(12, 8, { reps: "30\u201345 sec or 10\u201312 per side" }, { name: "Pallof press", repCeiling: null }),
  [100, 100, 100, 100, 100, 100]);
t("nor does a timed hold",
  sixSessions(10, 8, { reps: "30\u201345s hold or 8\u201310 slow" }, { name: "Easy outdoor walk", repCeiling: null }),
  [100, 100, 100, 100, 100, 100]);

/* ---------- the library's own ceiling outranks a goal-driven range ---------- */
/* A Nordic hamstring curl is useful to 8 reps; the hypertrophy range asked 10-15, so the
   prescribed FLOOR sat above the movement's ceiling and the same decay fired on compliant
   work. 213 items had a floor over the authored ceiling, 185 a ceiling over it. */
t("the authored ceiling clamps a floor prescribed above it",
  readers().plannedRepTarget({ reps: "10\u201315" }, { repCeiling: 8 }), 8);
t("and clamps a ceiling prescribed above it",
  readers().plannedRepCeiling({ reps: "10\u201315" }, { repCeiling: 12 }), 12);
t("a null repCeiling means no ceiling to apply, not no reps",
  readers().plannedRepTarget({ reps: "10\u201315" }, { repCeiling: null }), 10);
t("an absent repCeiling leaves the scraped range alone",
  [readers().plannedRepTarget({ reps: "10\u201315" }, { name: "x" }),
   readers().plannedRepCeiling({ reps: "10\u201315" }, { name: "x" })], [10, 15]);
t("clamping never inverts the pair",
  [8, 10, 12, 15, 20, 25, 30].filter((cap) => {
    const ex = { repCeiling: cap };
    return REPS_ONLY.some((reps) => {
      const f = readers().plannedRepTarget({ reps }, ex), c = readers().plannedRepCeiling({ reps }, ex);
      return f != null && c != null && f > c;
    });
  }), []);
t("a Nordic at the hypertrophy range no longer decays on 10 honest reps",
  sixSessions(10, 8, { reps: "10\u201315" }, { name: "Nordic hamstring curl", repCeiling: 8 })[5] >= 100, true);

/* ---------- a decided move must survive the rounding step (V189) ---------- */
/* Measured across every load from 2.5 to 400 lb on the shipped code, which move was a no-op:
   +2.5% up to 100 lb, -5% up to 25 lb, +5.06% up to 22.5 lb, -9.75% up to 12.5 lb. The
   up-move died over four times the range the down-move did, so load came off more readily
   than it went on at every load under 100 lb - most accessory work. */
const STARTS = [5, 10, 20, 25, 40, 52.5, 55, 70, 80, 100, 115, 135, 185, 225];
t("meeting the rep ceiling earns weight at every load, not just heavy ones",
  STARTS.filter((start) => sixSessions(12, 8, RANGE, { name: "Row", repCeiling: 12 }, start)[0] <= start), []);
t("missing the rep floor takes weight off at every load",
  STARTS.filter((start) => start > 2.5 && sixSessions(6, 8, RANGE, { name: "Row", repCeiling: 12 }, start)[0] >= start), []);
t("the load never goes below the smallest plate",
  sixSessions(6, 9, RANGE, { name: "Row", repCeiling: 12 }, 5).filter((v) => v < 2.5), []);
/* The 10% rule loses to the equipment's own granularity, on purpose: there is no 2.5% option
   on a 20 lb dumbbell, and one step beats a decision that evaporates. Above 50 lb, where a
   step is 5 lb, the 10% rule is never breached. */
t("above 50 lb no single session still moves more than 10%",
  STARTS.filter((start) => start > 50).filter((start) => {
    const next = sixSessions(12, 7, RANGE, { name: "Row", repCeiling: 12 }, start)[0];
    return next > start * 1.1001;
  }), []);
t("a hold is still a hold: nothing moves when effort is blank and reps are mid-range",
  sixSessions(10, null, RANGE, { name: "Row", repCeiling: 12 }, 80), [80, 80, 80, 80, 80, 80]);

/* ---------- the supervision chain ---------- */
t("cloneSpec carries soloDay, so the generator can see it",
  /soloDay:Boolean\(p\.soloDay\)/.test(generation), true);
t("programme assignments declare their supervision",
  /supervision:"solo",session:workout\}/.test(multiweek), true);
t("unknown supervision fails to solo, not to trainer",
  /\? value : "solo";/.test(programApp), true);
t("and the catch does too",
  /catch \(_\) \{ return "solo"; \}/.test(programApp), true);
t("the pain stop still keys off supervision",
  /safetyHold:activeAssignmentSupervision\(\) !== "trainer"/.test(programApp), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
