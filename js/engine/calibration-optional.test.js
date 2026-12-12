/* Calibration is offered, never required; the trainer's program-type pick stands; an assigned
   workout carries a date so the calendar can see it.  Owner's calls, 2026-12-10.
   Run:  node js/engine/calibration-optional.test.js */
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "..");
const read = (rel) => fs.readFileSync(path.join(root, rel), "utf8");
const mw = read("engine/multiweek-programs.js");
const app = read("app/program-app.js");
const support = read("trainer/coaching-support.js");
const html = fs.readFileSync(path.join(root, "..", "index.html"), "utf8");

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; }
  catch (err) { failed++; console.log("FAIL " + name + "\n     " + err.message); }
}
function lift(src, signature) {
  const body = src.slice(src.indexOf(signature));
  return body.slice(0, body.indexOf("\n}") + 2);
}

/* ---------- calibration is no longer a wall ---------- */

check("an unmeasured client can still have a programme built", () => {
  assert.ok(!/baselineCanTailor\(selectedProfile\)\)\s*\{[^}]*return null/.test(mw),
    "building still refuses a client without a verified baseline");
});

check("approval is not blocked by a missing baseline", () => {
  assert.ok(!/!baselineCanTailor\(intakeProfile\)\)\s*\{[^}]*return false/.test(mw),
    "approval still refuses");
});

check("assignment is not blocked by a missing baseline", () => {
  assert.ok(!/!baselineCanTailor\(profile\)\) return programAssignmentFailure/.test(mw),
    "assignment still refuses");
});

check("the real safety holds are untouched", () => {
  assert.ok(/unresolvedClientSafetyHold\(profile\)\) return programAssignmentFailure/.test(mw),
    "the pain-review hold must survive: it is a safety gate, not a calibration gate");
  assert.ok(/clientHealthScreeningHold/.test(mw), "the health-screening hold must survive");
});

check("calibration itself still exists for anyone who wants it", () => {
  assert.ok(/calibrationProtocolFor/.test(mw), "the protocol was removed, not just the gate");
  assert.ok(mw.split("calibration").length - 1 > 40, "the calibration subsystem should be intact");
});

/* ---------- the trainer's program type is a choice, not a verdict ---------- */

check("all three program types are offered", () => {
  const block = html.slice(html.indexOf('id="programMode"'), html.indexOf('id="programMode"') + 420);
  ["starter", "return", "progressive"].forEach((value) => {
    assert.ok(block.includes('value="' + value + '"'), value + " is not offered");
  });
});

check("picking a type is recorded as deliberate", () => {
  assert.ok(/onchange="chooseProgramMode\(\)"/.test(html), "the select does not record a choice");
  assert.ok(/function chooseProgramMode\(\)/.test(mw), "no chooseProgramMode");
  assert.ok(/programModeChosen = true/.test(mw), "a pick is not remembered");
});

check("a deliberate pick is not overwritten when the client loads", () => {
  const fn = lift(mw, "function loadProgramProfile() {");
  assert.ok(/if \(!programModeChosen\) byId\("programMode"\)\.value = mode/.test(fn),
    "loading a profile still stamps over the trainer's choice");
});

check("choosing a client starts the decision fresh", () => {
  const fn = lift(mw, "function loadProgramProfile() {");
  assert.ok(/programModeChosen = false/.test(fn), "the flag never resets, so it would stick across clients");
});

check("applying a template cannot destroy a return-rhythm pick", () => {
  /* The guard is what protects a deliberate pick. It used to be the only protection, because the
     line it guarded could only ever produce starter or progressive. */
  assert.ok(/if \(typeof programModeChosen === "undefined" \|\| !programModeChosen\) byId\("programMode"\)\.value =/.test(support),
    "the template path no longer guards a deliberate mode pick");
});

check("a template can now ask for the return rhythm itself", () => {
  assert.ok(/byId\("programMode"\)\.value = item\.programMode \|\| \(weeks === 3 \? "starter" : "progressive"\)/.test(support),
    "a declared programMode does not take precedence over the week-count guess");
  assert.ok(/programMode:"return"/.test(support),
    "no preset actually declares the return rhythm, so the capability is unexercised");
});

check("the return rhythm actually reaches the engine", () => {
  assert.ok(/programMode === "return" \? returnProgramPhase\(week, total\)/.test(mw), "return is not routed");
  assert.ok(/const total = programWeeksInRange\(setup\.weeks, 3\)/.test(mw), "the phase table is not told how long the block is");
  assert.ok(/function returnProgramPhase\(/.test(mw), "returnProgramPhase does not exist");
});

/* ---------- an assigned workout reaches the calendar ---------- */

check("an assigned workout carries a scheduledDate", () => {
  const fn = app.slice(app.indexOf("async function assignCurrentWorkout"));
  const body = fn.slice(0, fn.indexOf("\n}") + 2);
  assert.ok(/scheduledDate: scheduledDate \|\| ""/.test(body),
    "without this field the calendar filter at action-calendar.js:88 can never see it");
});

check("the trainer is asked when it is for, not told", () => {
  const fn = app.slice(app.indexOf("async function assignCurrentWorkout"));
  const body = fn.slice(0, fn.indexOf("\n}") + 2);
  assert.ok(/When is this workout for\?/.test(body), "no date is asked for");
  assert.ok(/Not scheduled yet/.test(body), "there must be a way to assign without a date");
  assert.ok(/if \(scheduledDate === null\) return null/.test(body), "cancelling the prompt must abort");
});

check("the date it writes is the shape the calendar filters on", () => {
  const cal = read("app/action-calendar.js");
  const keyFn = lift(cal, "function calendarDateKey(value) {");
  const calendarDateKey = new Function(keyFn + "\nreturn calendarDateKey;")();
  const key = calendarDateKey(new Date(2026, 11, 10));
  assert.strictEqual(key, "2026-12-10", "got " + key);
  assert.ok(/filter\(\(assignment\) => assignment\.scheduledDate\)/.test(cal),
    "the calendar no longer filters on scheduledDate; this test is out of date");
});

console.log("suite: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
