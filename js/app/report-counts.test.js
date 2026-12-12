/* A rest day and a lead-in day are published as dated assignment rows. The Coach Reports screen
   counted every row, so both quietly lowered her completion rate -- and a skipped lead-in showed
   as a missed workout. The owner's requirement for rest days was explicit: no penalty. */
const fs = require("fs");
let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed += 1; console.log("  PASS  " + name); }
  else { failed += 1; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}
const read = (p) => fs.readFileSync(__dirname + "/../../" + p, "utf8");
const src = read("js/app/workout-feedback-reports.js");

const body = (name) => {
  const at = src.indexOf("function " + name + "(");
  if (at < 0) throw new Error("no function " + name);
  let depth = 0;
  for (let j = src.indexOf("{", at); j < src.length; j++) {
    if (src[j] === "{") depth += 1;
    else if (src[j] === "}") { depth -= 1; if (!depth) return src.slice(at, j + 1); }
  }
  throw new Error("unbalanced");
};
const countable = new Function("return " + body("reportCountableAssignments"))();

const rows = [
  { id: "w1", status: "completed" },
  { id: "w2", status: "assigned" },
  { id: "rest", restDay: true, status: "assigned" },
  { id: "lead", leadIn: true, status: "assigned" },
];
t("a rest day is not a workout she was asked to do",
  countable(rows).map((r) => r.id), ["w1", "w2"]);
t("nor is a lead-in day", countable([rows[3]]), []);
t("real workouts are untouched", countable([rows[0], rows[1]]).length, 2);
t("an empty list is safe", countable([]), []);
t("so is nothing at all", countable(null), []);

/* the counts themselves must read the filtered list, not the raw one */
t("Assignments counts only real workouts",
  /const counted = reportCountableAssignments\(assignments\), assigned = counted\.length/.test(src), true);
t("Completed counts only real workouts",
  /completed = counted\.filter/.test(src), true);
t("Missed counts only real workouts",
  /missed = counted\.filter/.test(src), true);
t("and nothing still counts the raw list",
  /assigned = assignments\.length/.test(src), false);

/* the completion rate divides by assigned, which is why the denominator mattered */
t("the completion rate divides by the filtered count",
  /assigned \? Math\.round\(completed \/ assigned \* 100\)/.test(src), true);

/* The fifth tile. A rest day can never produce this -- it has no session to review -- but a
   lead-in can: she does it, he reviews it, and "Coach reviewed 1" sat beside "Completed 0"
   on the same row of tiles. Every one of the five now counts the same rows. */
t("the coach-reviewed tile counts the filtered rows too, like the other four",
  /reviewed = counted\.filter\(\(item\) => Boolean\(item\.coachReviewedAt\)\)\.length;/.test(src), true);
t("no tile is still computed from the unfiltered list",
  /= assignments\.filter\(\(item\) => Boolean\(item\.coachReviewedAt\)\)/.test(src), false);

/* ---- there are THREE percentages, not one. Each was found only after fixing the last. ---- */
t("the trends panel counts the filtered rows too",
  /const countedRows = reportCountableAssignments\(assignments\);/.test(src), true);
t("and its total is the filtered length",
  /total = countedRows\.length/.test(src), true);
t("no percentage in this file still divides by a raw row count",
  /total = assignments\.length/.test(src), false);

const client = read("js/app/program-app.js");
t("her own screen drops rest days from the denominator",
  /\(item\.days \|\| \[\]\)\.filter\(restFree\)\.length/.test(client), true);
t("so she can actually reach 100%",
  /const restFree = \(day\) =>/.test(client), true);
t("and a finished lead-in cannot push her past it",
  /item\.programId === program\.id && !item\.restDay && !item\.leadIn/.test(client), true);
t("her denominator no longer counts every day in the week",
  /total = program\.weeks\.reduce\(\(sum,item\) => sum \+ \(item\.days \|\| \[\]\)\.length,0\)/.test(client), false);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
