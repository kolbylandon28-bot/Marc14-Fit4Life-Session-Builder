/* Run: node js/app/effort-log-range.test.js

   The engine can prescribe down to RPE 2 -- PRESCRIBE_RIR_MAX is 8 and rpeRangeFromRir
   returns 10 - rir -- but the manual effort log offered 6 to 10 only. A client told to
   work at RPE 3 had no way to record that she did, so the entry went in blank and every
   average built on data.rpe silently excluded her easiest sessions.

   The invariant is computed from the engine's own constants, not from a copied number,
   so moving PRESCRIBE_RIR_MAX fails this test instead of quietly reopening the gap.

   effortSelect in js/app/rendering.js -- the control the client uses DURING a workout --
   had the same floor, and is now covered here too. Its 6-10 wording is unchanged because
   clients have already logged against those words; only 1-5 are new, and they use recovery
   vocabulary rather than weaker synonyms for "easy". */

const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
const engine = fs.readFileSync(path.join(root, "js", "engine", "session-engine.js"), "utf8");
const rendering = fs.readFileSync(path.join(root, "js", "app", "rendering.js"), "utf8");
const readiness = fs.readFileSync(path.join(root, "js", "app", "readiness-progress.js"), "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got  " + JSON.stringify(got) + "\n        want  " + JSON.stringify(want)));
};

/* ---------- what the engine can actually prescribe ---------- */

const bounds = /const PRESCRIBE_RIR_MIN = (\d+), PRESCRIBE_RIR_MAX = (\d+);/.exec(engine);
if (!bounds) throw new Error("PRESCRIBE_RIR_MIN / PRESCRIBE_RIR_MAX were renamed or moved");
const rirMin = Number(bounds[1]), rirMax = Number(bounds[2]);
t("rpe is still derived as 10 minus reps in reserve",
  /return r \? \[10 - r\[1\], 10 - r\[0\]\] : null;/.test(engine), true);
const lowestPrescribable = 10 - rirMax, highestPrescribable = 10 - rirMin;
t("the engine can prescribe down to RPE 2", lowestPrescribable, 2);

/* ---------- what the manual log accepts ---------- */

const select = /<select id="logRpe">([\s\S]*?)<\/select>/.exec(html);
if (!select) throw new Error("#logRpe was renamed or moved");
const options = [...select[1].matchAll(/<option value="([^"]*)">([^<]*)<\/option>/g)].map((m) => [m[1], m[2]]);
t("the first option is still the blank one", options[0], ["", "Not recorded"]);
t("and nothing else is preselected, so blank stays the default",
  /selected/.test(select[1]), false);
const values = options.slice(1).map(([value]) => Number(value));
t("the log runs the whole 1-10 scale", values, [1,2,3,4,5,6,7,8,9,10]);

const missing = [];
for (let rpe = lowestPrescribable; rpe <= highestPrescribable; rpe++) if (!values.includes(rpe)) missing.push(rpe);
t("every effort the engine can prescribe can be recorded", missing, []);

/* ---------- no reader treats a low effort as a missing one ---------- */
/* There is no 0 option, and 1 is truthy, so the two falsy reads in program-app.js are
   safe. This pins that there is no 0 option, which is what makes them safe. */
t("there is no zero option for a falsy read to swallow", values.includes(0), false);
t("the save path only nulls an empty string, never a low number",
  /rpe: rpe === "" \? null : Number\(rpe\)/.test(readiness), true);
t("the review screen nulls on empty and null only",
  /last\.rpe == null \|\| last\.rpe === "" \? null : Number\(last\.rpe\)/.test(rendering), true);

/* ---------- the in-workout control, same scale ---------- */

const inWorkout = /function effortSelect\(exerciseName, value\) \{[\s\S]*?\n\}/.exec(rendering);
if (!inWorkout) throw new Error("effortSelect was renamed or moved");
const inWorkoutOptions = [...inWorkout[0].matchAll(/\[(\d+),"((?:[^"\\]|\\.)*)"\]/g)].map((m) => [Number(m[1]), m[2]]);
const inWorkoutValues = inWorkoutOptions.map(([value]) => value);
t("the in-workout control runs the whole 1-10 scale", inWorkoutValues, [1,2,3,4,5,6,7,8,9,10]);
t("it offers exactly what the manual log offers", inWorkoutValues, values);

const inWorkoutMissing = [];
for (let rpe = lowestPrescribable; rpe <= highestPrescribable; rpe++) if (!inWorkoutValues.includes(rpe)) inWorkoutMissing.push(rpe);
t("every effort the engine can prescribe can be logged mid-workout", inWorkoutMissing, []);

t("Optional is still first, so blank is still the default",
  /\[\["","Optional"\]/.test(inWorkout[0]), true);
t("the values are still numbers, not strings, so stored entries still match",
  /\["","Optional"\],\[1,/.test(inWorkout[0].replace(/\s+/g, "")), true);
t("there is no zero option here either", inWorkoutValues.includes(0), false);

/* His own words from 6 up. Clients have logged against these; renaming them would change
   what past entries mean. */
const wordFor = Object.fromEntries(inWorkoutOptions);
[[6, "Easy"], [7, "Moderate"], [8, "Hard"], [9, "Very hard"]].forEach(([value, word]) => {
  t("RPE " + value + " is still his word, " + word, wordFor[value], value + " \\u00b7 " + word);
});
t("RPE 10 keeps its two-part wording", wordFor[10], "10 \\u00b7 Maximum \\u00b7 nothing left");

/* The reason 1-5 could not simply be "less easy than easy": no comparative under "Easy"
   reads as sense. These are recovery words instead, and none of them repeats a word from
   the levels above. */
const lowWords = [1,2,3,4,5].map((value) => wordFor[value]);
t("none of the new low levels uses the word easy",
  lowWords.filter((text) => /easy/i.test(text)), []);
t("none of them repeats a word from his existing scale",
  lowWords.filter((text) => /moderate|hard|maximum/i.test(text)), []);
t("every option leads with its own number, so the digit carries the order",
  inWorkoutOptions.filter(([value, text]) => !text.startsWith(value + " \\u00b7")), []);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
