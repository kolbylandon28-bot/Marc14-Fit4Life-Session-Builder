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
function harness(entries, rx) {
  const grab = (re) => (rendering.match(re) || [""])[0];
  const src = [
    grab(/function plannedRepTarget\(rx\)[\s\S]*?\n\}/),
    grab(/function plannedRepCeiling\(rx\)[\s\S]*?\n\}/),
    grab(/function recommendedLoadFor\(client, exercise, rx\)[\s\S]*?\n\}/),
  ].join("\n");
  const fn = new Function("loadProgress", "clientMatches", "loadProfiles", "baselineCanTailor",
    src + "\nreturn recommendedLoadFor;");
  const recommend = fn(() => entries, (a, b) => String(a) === String(b), () => [], () => false);
  return recommend("Sam", { name: "Barbell back squat" }, rx);
}
const setEntry = (load, reps, rpe) => ([{ type: "set", client: "Sam", label: "Barbell back squat",
  data: { load, reps, rpe, unit: "lb" } }]);

/* Six sessions of the same performance, feeding each result back in. */
function sixSessions(reps, rpe, rx) {
  let load = 100; const seen = [];
  for (let i = 0; i < 6; i++) { load = harness(setEntry(load, reps, rpe), rx).load; seen.push(load); }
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
t("topping the range at RPE 8 holds",
  sixSessions(12, 8, RANGE), [100, 100, 100, 100, 100, 100]);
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
