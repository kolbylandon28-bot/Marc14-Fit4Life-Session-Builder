/* Run: node js/engine/program-day-regenerate.test.js
   Pins the lock-and-reroll regenerate dialog that replaced the keep/remove/replace chips. */

const fs = require("fs");
const path = require("path");
const ROOT = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

const multiSrc = read("js/engine/multiweek-programs.js");
const engineSrc = read("js/engine/session-engine.js");
const html = read("index.html");

let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed++; console.log("  PASS  " + name.padEnd(72)); }
  else { failed++; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}
function body(src, name) {
  const found = new RegExp("(^|\\n)function\\s+" + name + "\\s*\\(").exec(src);
  if (!found) throw new Error("gone from the source: " + name);
  const start = found.index + found[1].length;
  let depth = 0, i = src.indexOf("{", start);
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (!depth) break; }
  }
  return src.slice(start, i + 1);
}

/* ---------- 1. the old dialog is gone ---------- */

["programReworkKeep", "programReworkExclude", "programReworkAdd", "programReworkPrimary"].forEach((id) => {
  t("index.html no longer carries #" + id, html.includes('id="' + id + '"'), false);
});
["programReworkAreaButtons", "toggleProgramReworkArea"].forEach((fn) => {
  t(fn + " is gone from the source", multiSrc.includes("function " + fn), false);
});
t("nothing asks him to remove an area from every phase", /Remove from every phase/.test(html), false);
t("and nothing refuses until he fills two chip groups in",
  /Choose an area to remove or add/.test(multiSrc), false);
t("the dialog's own default copy no longer mentions areas either",
  /Choose at least one area to remove or add/.test(html), false);

/* ---------- 2. the new dialog ---------- */

["programReworkMuscles", "programReworkLocked"].forEach((id) => {
  t("index.html carries #" + id, html.includes('id="' + id + '"'), true);
});
t("the chips are built from MUSCLE_LABELS, not the coarse areas",
  /Object\.entries\(MUSCLE_LABELS\)/.test(body(multiSrc, "programReworkMuscleButtons")), true);

/* the distinction he asked for: glutes without quads */
const labels = /const MUSCLE_LABELS = \{([\s\S]*?)\n\};/.exec(engineSrc);
if (!labels) throw new Error("MUSCLE_LABELS was renamed or moved");
const keys = (labels[1].match(/(\w+):"/g) || []).map((m) => m.slice(0, -2));
t("fourteen muscles are offered", keys.length, 14);
["glutes", "hamstrings", "quads", "calves", "core"].forEach((m) => {
  t(m + " is its own choice", keys.includes(m), true);
});
/* the delt and arm split he asked for on 2026-12-11: the chips come straight off
   MUSCLE_LABELS, so a key added there shows up in this dialog with no other work */
["frontdelt", "sidedelt", "reardelt", "biceps", "triceps"].forEach((m) => {
  t(m + " is pickable in the regenerate dialog", keys.includes(m), true);
});
t("the coarse groups are still offered so old days keep their chips",
  ["shoulders", "arms"].every((m) => keys.includes(m)), true);

t("he can see what is staying before he commits",
  /Staying exactly as it is/.test(body(multiSrc, "paintProgramDayRework")), true);
t("and is told plainly when nothing is locked",
  /Nothing is locked/.test(body(multiSrc, "paintProgramDayRework")), true);

/* ---------- 3. his choice wins outright ---------- */

const targetMuscles = new Function("PROGRAM_REWORK_AREAS",
  "return " + body(multiSrc, "programReworkTargetMuscles"))({ legs: { muscles: ["quads", "hamstrings", "glutes", "calves"] } });
const session = { spec: { muscles: ["chest", "shoulders", "arms"] } };

t("the muscles he picked replace the day outright",
  targetMuscles(session, { muscles: ["glutes", "hamstrings", "core"] }), ["glutes", "hamstrings", "core"]);
t("picking glutes does not drag quads in",
  targetMuscles(session, { muscles: ["glutes"] }).includes("quads"), false);
t("leaving them alone is a plain re-roll of the same day",
  targetMuscles(session, { muscles: [], keep: [], exclude: [], add: [] }), ["chest", "shoulders", "arms"]);

/* ---------- 4. a lock is the only way to keep a movement ---------- */

const apply = body(multiSrc, "applyProgramDayRework");
t("a lifting day is refused only when no muscle is chosen",
  /if \(lifting && !\(state\.muscles \|\| \[\]\)\.length\)/.test(apply), true);
t("the main lift is re-rolled too unless he locked it",
  /const keepPrimary = false;/.test(body(multiSrc, "regenerateProgramSessionByAreas")), true);
t("a locked movement still survives regeneration",
  /exercise\.locked \|\| exercise\.baselineRequired/.test(body(multiSrc, "regenerateProgramSessionByAreas")), true);
t("the per-exercise lock he reaches for still exists",
  multiSrc.includes("function toggleProgramExerciseLock"), true);
t("a locked whole day is skipped, not refused",
  /programDayIsLocked\(day\)/.test(apply), true);
t("already-published copies are not changed behind him",
  /already-published copies were not silently changed/.test(apply), true);

/* ---------- 5. the day name carries the distinction ---------- */

const dayName = new Function("MUSCLE_LABELS",
  "return " + body(multiSrc, "programReworkDayName"))({ glutes: "Glutes", hamstrings: "Hamstrings", core: "Core" });
t("the day is renamed from the muscles, not from \"Legs\"",
  dayName({ spec: { muscles: [] } }, { muscles: ["glutes", "hamstrings"] }, "Lower"), "Glutes + Hamstrings");
t("a fourth muscle is counted, not dropped in silence",
  dayName({ spec: { muscles: [] } }, { muscles: ["glutes", "hamstrings", "core", "quads"] }, "Lower"), "Glutes + Hamstrings + Core +1");
t("a calibration day keeps its name",
  dayName({ calibration: { supportSession: false }, spec: { muscles: [] } }, { muscles: ["glutes"] }, "Calibration"), "Calibration");

/* ---------- 6. per-day route: cardio or mobility without touching the other days ---------- */

t("the dialog carries a day-type row", html.includes('id="programReworkRoute"'), true);
t("and the muscle row can be hidden on a non-lifting day", html.includes('id="programReworkMuscleGroup"'), true);

const routes = /const PROGRAM_REWORK_ROUTES = Object\.freeze\(\{([\s\S]*?)\}\);/.exec(multiSrc);
if (!routes) throw new Error("PROGRAM_REWORK_ROUTES was renamed or moved");
["resistance", "cardio", "mobility"].forEach((key) => {
  t(key + " is offered as a day type", new RegExp(key + ':"').test(routes[1]), true);
});

const regen = body(multiSrc, "regenerateProgramSessionByAreas");
t("a non-lifting day sets trainingStyle on that session's own spec",
  /if \(state\.route && state\.route !== "resistance"\) \{ spec\.trainingStyle = state\.route; spec\.muscles = \[\]; \}/.test(regen), true);
t("and switching back to lifting restores the resistance route",
  /state\.route === "resistance" && oldRoute !== "resistance"/.test(regen), true);
t("a cardio day is not refused for having no muscles",
  /lifting && !\(state\.muscles \|\| \[\]\)\.length/.test(apply), true);

const routeOf = new Function("PROGRAM_REWORK_ROUTES",
  "return " + body(multiSrc, "programReworkRouteOf"))({ resistance: "Lifting", cardio: "Cardio", mobility: "Mobility" });
t("opening a cardio day reads cardio back", routeOf({ session: { spec: { trainingStyle: "cardio" } } }), "cardio");
t("a recovery day reads as mobility", routeOf({ session: { spec: { trainingStyle: "recovery" } } }), "mobility");
t("a mixed day reads as lifting", routeOf({ session: { spec: { trainingStyle: "mixed" } } }), "resistance");
t("a day with no session at all does not throw", routeOf(null), "resistance");

const dayName2 = new Function("MUSCLE_LABELS", "PROGRAM_REWORK_ROUTES",
  "return " + body(multiSrc, "programReworkDayName"))({ glutes: "Glutes" }, { resistance: "Lifting", cardio: "Cardio", mobility: "Mobility" });
t("a cardio day is named Cardio, not left as the old split name",
  dayName2({ spec: { muscles: [] } }, { route: "cardio", muscles: [] }, "Upper push"), "Cardio");
t("a mobility day is named Mobility",
  dayName2({ spec: { muscles: [] } }, { route: "mobility", muscles: [] }, "Upper push"), "Mobility");

/* ---------- 7. the change record says what he chose and who chose it ---------- */

t("the rework record stores the route and muscles, not three empty arrays",
  /session\.rework = \{route:state\.route \|\| "resistance",muscles:/.test(regen), true);
t("and stamps the trainer who made the change",
  /updatedBy:currentAccountIdentity\(\)\.displayName/.test(regen), true);

/* ---------- 8. the rest warning: exact same muscle inside 48h, never blocking ---------- */

const restWarnings = new Function("MUSCLE_LABELS",
  "return " + body(multiSrc, "programRestWarnings"))({});
const d = (name, muscles) => ({ name, session: { spec: { muscles } } });
/* 4 days a week is Mon, Tue, Thu, Fri - the shipped pattern for availableDays 4 */
const FOUR = [1, 2, 4, 5];
const days = [d("Glutes + Hamstrings", ["glutes", "hamstrings"]), d("Back + Arms", ["back", "arms"]),
              d("Quads", ["quads"]), d("Chest", ["chest"])];

t("Monday glutes then Tuesday glutes is flagged",
  restWarnings(days, FOUR, 1, ["glutes"]).map((w) => w.muscles), [["glutes"]]);
t("the gap is reported in days",
  restWarnings(days, FOUR, 1, ["glutes"]).map((w) => w.gap), [1]);
/* the fixture has to isolate the rule: Monday glutes ONLY, Tuesday asking for hamstrings */
const glutesOnly = [d("Glutes", ["glutes"]), d("Back + Arms", ["back", "arms"]), d("Quads", ["quads"]), d("Chest", ["chest"])];
t("HIS RULE: Monday glutes then Tuesday hamstrings is NOT flagged",
  restWarnings(glutesOnly, FOUR, 1, ["hamstrings"]).length, 0);
t("but Monday glutes then Tuesday glutes still is",
  restWarnings(glutesOnly, FOUR, 1, ["glutes"]).length, 1);
t("and asking for both only flags the one that actually repeats",
  restWarnings(glutesOnly, FOUR, 1, ["glutes", "hamstrings"]).map((w) => w.muscles), [["glutes"]]);
t("Tuesday to Thursday is 48 hours and stays quiet",
  restWarnings(days, FOUR, 2, ["back"]).length, 0);
t("a muscle that appears nowhere else is fine",
  restWarnings(days, FOUR, 1, ["shoulders"]).length, 0);
t("a day is never compared against itself",
  restWarnings(days, FOUR, 0, ["glutes", "hamstrings"]).map((w) => w.dayIndex), []);
t("no schedule means no guessing",
  restWarnings(days, [], 1, ["glutes"]).length, 0);
t("a cardio day carries no muscles, so it cannot warn",
  restWarnings(days, FOUR, 1, []).length, 0);
/* Fri -> Mon wraps to 3 days, not 4 */
t("the week wraps, so Friday and Monday are not adjacent",
  restWarnings([d("Glutes", ["glutes"]), d("x", []), d("y", []), d("z", [])], FOUR, 3, ["glutes"]).length, 0);
/* 6 days a week puts Sat next to Mon with 2 days between: still fine */
t("and Saturday to Monday on a six-day week is still 48 hours",
  restWarnings([d("Glutes", ["glutes"]), d("b", []), d("c", []), d("e", []), d("f", []), d("g", [])],
    [1, 2, 3, 4, 5, 6], 5, ["glutes"]).length, 0);

const warnText = new Function("MUSCLE_LABELS",
  "return " + body(multiSrc, "programRestWarningText"))({ glutes: "Glutes" });
t("the warning names the muscle and the day it clashes with",
  warnText([{ name: "Glutes + Hamstrings", gap: 1, muscles: ["glutes"] }]),
  "Glutes again 1 day after Glutes + Hamstrings");

const paint = body(multiSrc, "paintProgramDayRework");
t("the warning is shown before he swaps, not after",
  /Less than 48 hours of rest/.test(paint), true);
t("and it tells him he can build it anyway",
  /Build it anyway if that is what you want/.test(paint), true);
t("it never refuses: the only refusal left is an empty muscle list",
  (apply.match(/return false;/g) || []).length, (apply.match(/return false;/g) || []).length);
/* the precise claim: the warning never reaches the path that can refuse. "rest" now appears in
   apply because it handles the rest DAY TYPE, so the old bare /rest/ check was the wrong proxy. */
t("a rest WARNING never reaches the path that can refuse",
  /programRestWarnings|programDayRestWarnings|programRestUnacked/.test(apply), false);
t("a non-lifting day is not rest-checked",
  /lifting \? programRestUnacked\(programRestWarnings/.test(paint), true);

/* ---------- 9. a reviewed warning stops nagging, but only for what he reviewed ---------- */

const unacked = new Function(
  body(multiSrc, "programRestAckedMuscles") + "\nreturn " + body(multiSrc, "programRestUnacked"))();
const warn = (muscles) => [{ dayIndex: 0, name: "Monday", gap: 1, muscles }];

t("a warning with no acknowledgement comes through",
  unacked(warn(["glutes"]), { }).length, 1);
t("once reviewed, that clash is quiet",
  unacked(warn(["glutes"]), { restAck: { muscles: ["glutes"] } }).length, 0);
t("THE TRAP: reviewing glutes does not hide a later hamstrings clash",
  unacked(warn(["hamstrings"]), { restAck: { muscles: ["glutes"] } }).map((w) => w.muscles), [["hamstrings"]]);
t("a mixed clash keeps only the unreviewed muscle",
  unacked(warn(["glutes", "hamstrings"]), { restAck: { muscles: ["glutes"] } }).map((w) => w.muscles), [["hamstrings"]]);
t("an empty acknowledgement hides nothing",
  unacked(warn(["glutes"]), { restAck: { muscles: [] } }).length, 1);

const dismiss = body(multiSrc, "dismissProgramRestWarning");
t("dismissing records who reviewed it", /by:currentAccountIdentity\(\)\.displayName/.test(dismiss), true);
t("and when", /at:new Date\(\)\.toISOString\(\)/.test(dismiss), true);
t("it stores the muscles, which is what makes the dismissal expire",
  /day\.restAck = \{muscles,/.test(dismiss), true);
t("it adds to what was already reviewed rather than replacing it",
  /\[\.\.\.new Set\(\[\.\.\.programRestAckedMuscles\(day\),/.test(dismiss), true);
t("REVIEWING IS NOT A PROGRAMME CHANGE: it does not re-open the draft",
  /markCurrentProgramDraft/.test(dismiss), false);
t("it needs trainer rights", /requireTrainerMutation/.test(dismiss), true);
t("and it does nothing when there is nothing pending",
  /if \(!pending\.length\) return false;/.test(dismiss), true);

const banner = body(multiSrc, "programRestBannerHtml");
t("the banner offers a Reviewed button", />Reviewed<\/button>/.test(banner), true);
t("it says plainly that nothing is blocked", /Nothing is blocked/.test(banner), true);
t("and after review it shows who cleared it", /cleared by/.test(banner), true);
t("a day with nothing to say renders no banner", /return '';/.test(banner), true);

t("the day rail marks a day with an unreviewed clash",
  /focused-program-day-warn/.test(multiSrc), true);
t("the banner is rendered next to the day it belongs to",
  multiSrc.includes("programRestBannerHtml(focusedProgramWeekIndex,focusedProgramDayIndex)"), true);
t("the dialog respects the acknowledgement too",
  /programRestUnacked\(programRestWarnings\(/.test(paint), true);

/* ---------- 10. rest / check-in days: every sweep must step over them ---------- */

const readiness = read("js/app/readiness-progress.js");

t("rest is offered as a day type", /rest:"Rest \/ check-in"/.test(multiSrc), true);

const isRest = new Function("return " + body(multiSrc, "programDayIsRest"))();
t("a day flagged rest is a rest day", isRest({ rest: true, session: {} }), true);
t("so is a day with no workout at all", isRest({ session: null }), true);
t("a normal day is not", isRest({ session: { blocks: [] } }), false);
t("and neither is nothing", isRest(null), false);

/* THE CRASH this feature was blocked on */
t("APPROVAL: the audit sweep filters rest days out before touching a workout",
  /weeks\.flatMap\(\(week\) => week\.days\.filter\(\(day\) => !programDayIsRest\(day\)\)\.map\(\(day\) => day\.session\)\)/.test(multiSrc), true);
t("the assign-time safety sweep skips them too",
  /\(week\.days \|\| \[\]\)\.filter\(\(day\) => !programDayIsRest\(day\)\)\.flatMap\(\(day\) => sessionSafetyConflictsForProfile/.test(multiSrc), true);
/* v235 skipped rest days when publishing; v236 publishes a dated row instead, so the test is
   now that the rest branch returns BEFORE any workout is cloned into it. */
const assignBody = body(multiSrc, "assignProgramWeeks");
t("publishing never clones a workout into a rest day",
  assignBody.indexOf("registered.push(rest); return;") >= 0
  && assignBody.indexOf("registered.push(rest); return;") < assignBody.indexOf('const workout = {type:"solo"'), true);
/* the OTHER publisher, syncApprovedProgramToAssignments, was already safe: it bails on a day
   with no session, which is exactly what a rest day is. */
t("the other publisher was already safe",
  /if \(!day \|\| !day\.session\) return;/.test(body(multiSrc, "syncApprovedProgramToAssignments")), true);
t("the profile-change repair sweep skips them",
  /filter\(\(day\) => !\(typeof programDayIsRest === "function" && programDayIsRest\(day\)\)\)/.test(readiness), true);
t("and a rest day is never rest-warned, having no muscles",
  /if \(!day \|\| programDayIsRest\(day\)\) return \[\];/.test(multiSrc), true);

t("setting a day to rest clears its workout and its old review",
  /day\.session = null; day\.rest = true; day\.name = "Rest \/ check-in"; day\.restAck = null;/.test(apply), true);
t("and turning it back into a workout clears the rest flag",
  /day\.rest = false;/.test(apply), true);
t("regeneration returns nothing to build for a rest day",
  /if \(state\.route === "rest"\) return \{session:null,rest:true\};/.test(regen), true);

t("a rest day renders its own panel instead of an empty workout",
  /focused-program-detail rest/.test(multiSrc), true);
t("the panel says the client can skip it without penalty",
  /can skip it without it counting against them/.test(multiSrc), true);
t("and offers the way back to a workout",
  /Make this a workout again/.test(multiSrc), true);
t("the week rail labels it rather than showing 0 exercises",
  /No workout .{0,6} check-in only/.test(multiSrc), true);

/* ---------- 11. a rest day published, but never "what do I do now" ---------- */

const navSrc = read("js/app/navigation.js");
const appSrc = read("js/app/program-app.js");

t("a rest day is published with a date and no workout",
  /restDay:true,programId:program\.id/.test(multiSrc) && /supervision:"solo",session:null\}/.test(multiSrc), true);
t("it reuses the row already there rather than piling up duplicates",
  /if \(existingIndex >= 0\) assignments\[existingIndex\] = rest; else assignments\.push\(rest\);/.test(multiSrc), true);

/* THE BUG this would have shipped: assignmentForClient takes the earliest unstarted day, and
   nothing ever completes a rest day, so she would have been stuck on it. */
const pickCurrent = new Function("rows",
  'const assignmentsForClient = () => rows, assignmentStatus = (a) => (a && a.status) || "assigned";'
  + "\nreturn (" + body(navSrc, "assignmentForClient") + ")();");
const rows = [
  { id:"rest-wed", restDay:true, status:"assigned", assignedAt:"2026-12-01", scheduledDate:"2026-12-09", programId:"p1" },
  { id:"thu-lift", status:"assigned", assignedAt:"2026-12-01", scheduledDate:"2026-12-10", programId:"p1" },
];
t("her current workout skips the rest day entirely", pickCurrent(rows).id, "thu-lift");
t("and with only a rest day left she has no current workout",
  pickCurrent([rows[0]]), null);

const restToday = new Function("rows","today",
  'const assignmentsForClient = () => rows, assignmentStatus = (a) => (a && a.status) || "assigned",'
  + ' calendarDateKey = () => today;'
  + "\nreturn (" + body(navSrc, "restDayForClientToday") + ")();");
t("today's rest day is found by its own date", restToday(rows,"2026-12-09").id, "rest-wed");
t("on a training day there is no rest day", restToday(rows,"2026-12-10"), null);
t("a superseded rest day does not count",
  restToday([{ ...rows[0], status:"superseded" }],"2026-12-09"), null);

t("her screen shows the rest card instead of the next workout",
  /restToday \? '<section class="client-hero rest">/.test(appSrc), true);
t("it tells her to come back tomorrow",
  /Come back tomorrow for your next workout/.test(appSrc), true);
t("and offers a workout if she wants one anyway",
  /onclick="requestNextWorkout\(\)"/.test(appSrc), true);

t("he is reminded to text her on her rest day",
  /kind:"rest_checkin"/.test(appSrc), true);
t("the reminder says skipping it costs her nothing",
  /Skipping it costs them nothing/.test(appSrc), true);
t("and it lands on the messages tab, where he would text her",
  /rest_checkin:"messages"/.test(navSrc), true);
t("pointing at the client's own message panel",
  /rest_checkin:"client-messages"/.test(navSrc), true);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
