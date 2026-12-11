/* Nothing covered this toolbar before: a grep for programStarterBtn, programApproveBtn,
   programSaveBtn or paintProgramEntryButtons across the test tree returned no files. That is why
   eight buttons drifted into four greyed ones, two ways to pick a rhythm, and two primaries. */
const assert = require("assert");
const fs = require("fs");

const src = fs.readFileSync(__dirname + "/multiweek-programs.js", "utf8");
const markup = fs.readFileSync(__dirname + "/../../index.html", "utf8");
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; }
  catch (error) { failed++; console.log("FAIL: " + name + "\n  " + error.message); }
}

function body(name) {
  const i = src.indexOf("function " + name);
  assert.ok(i > -1, name + " is gone");
  return src.slice(i, src.indexOf("\n}", i));
}

/* ---------- a control that cannot act is not shown ---------- */

check("buttons are hidden, not greyed", () => {
  assert.ok(/button\.hidden = !shown;/.test(body("showProgramButton")),
    "a greyed button still asks to be read and crowds out the one that matters");
});

check("hiding also disables, so the keyboard cannot reach it", () => {
  const b = body("showProgramButton");
  assert.ok(/button\.disabled = !shown;/.test(b), "hidden alone still leaves it focusable in some engines");
});

check("coach approve appears only once a programme exists", () => {
  assert.ok(/showProgramButton\(approve, hasProgram && !approved\)/.test(body("syncProgramActionControls")));
});

check("and goes away again once approved", () => {
  assert.ok(/hasProgram && !approved/.test(body("syncProgramActionControls")),
    "approving twice is not a thing");
});

check("saving appears only after approval", () => {
  const b = body("syncProgramActionControls");
  assert.ok(/showProgramButton\(assign, approved\)/.test(b));
  assert.ok(/showProgramButton\(saveOnly, approved\)/.test(b));
});

/* ---------- one way to choose a rhythm, not two ---------- */

check("the starter button appears only when the dropdown says starter", () => {
  assert.ok(/showProgramButton\(starter, mode === "starter"\)/.test(body("paintProgramEntryButtons")));
});

check("same for return", () => {
  assert.ok(/showProgramButton\(returning, mode === "return"\)/.test(body("paintProgramEntryButtons")));
});

check("the tailored button is always there", () => {
  assert.ok(/build\.hidden = false/.test(body("paintProgramEntryButtons")),
    "owner's call: starter and return come and go, the tailored build does not");
});

check("a rhythm shortcut never takes the primary from the build", () => {
  const b = body("paintProgramEntryButtons");
  assert.ok(!/mode === "starter" \? "programStarterBtn"/.test(b),
    "the tailored button is the build whatever the type is");
});

check("changing the dropdown repaints the buttons", () => {
  assert.ok(/paintProgramEntryButtons\(\)/.test(body("chooseProgramMode")),
    "without this the buttons describe the previous choice");
});

/* ---------- exactly one primary, and it moves ---------- */

check("the markup ships no primary in this toolbar", () => {
  const i = markup.indexOf('id="programStarterBtn"');
  const toolbar = markup.slice(markup.lastIndexOf("<div", i), markup.indexOf("</div>", markup.indexOf('id="programSaveOnlyBtn"')));
  assert.ok(!/small-btn primary/.test(toolbar), "a static primary fights the one the stage picks");
});

check("the primary follows the stage", () => {
  const b = body("paintProgramEntryButtons");
  assert.ok(/approved \? "programSaveBtn"/.test(b), "approved -> save");
  assert.ok(/hasProgram \? "programApproveBtn"/.test(b), "built -> approve");
  assert.ok(/: "programBuildBtn";/.test(b), "nothing yet -> build");
});

check("every other button is cleared, so only one is ever lit", () => {
  assert.ok(/classList\.toggle\("primary", id === next\)/.test(body("paintProgramEntryButtons")));
});

check("all eight are in the sweep", () => {
  const b = body("paintProgramEntryButtons");
  ["programStarterBtn","programReturnBtn","programBuildBtn","programCalibrationBtn",
   "programApproveBtn","programPrintBtn","programSaveBtn","programSaveOnlyBtn"]
    .forEach((id) => assert.ok(b.includes(id), id + " is not swept, so it can keep a stale primary"));
});

console.log("suite: " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
