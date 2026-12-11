/* The 2026-12-10 pass turned every calibration refusal into a toast, but missed the one that
   mattered most: the disabled attribute on the tailored-draft button. It survived because
   calibration-optional.test.js reads multiweek-programs.js, program-app.js, coaching-support.js
   and index.html - never personalization.js. This file is that missing reader. */
const assert = require("assert");
const fs = require("fs");

const personalization = fs.readFileSync(__dirname + "/personalization.js", "utf8");
const markup = fs.readFileSync(__dirname + "/../../index.html", "utf8");
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; }
  catch (error) { failed++; console.log("FAIL: " + name + "\n  " + error.message); }
}

function gate() {
  const i = personalization.indexOf("function renderProgramBaselineGate");
  return personalization.slice(i, personalization.indexOf("\n  }\n", i) + 4);
}

/* ---------- the gate itself ---------- */

check("a missing baseline never disables the tailored draft", () => {
  assert.ok(!/build\.disabled = !established/.test(personalization),
    "calibration is offered, never required - this is the owner's call of 2026-12-10");
});

check("the build button is enabled once a client is chosen", () => {
  assert.ok(/if \(build\) build\.disabled = false;/.test(personalization));
});

check("with no client chosen it is still disabled", () => {
  assert.ok(/if \(build\) build\.disabled = true;/.test(personalization),
    "there is nothing to build a programme for");
});

check("the calibration button is still hidden once a baseline is verified", () => {
  assert.ok(/if \(calibration\) calibration\.disabled = established;/.test(personalization),
    "rebuilding calibration for an already-verified client is the one thing still worth blocking");
});

check("the gate no longer promises an unlock that does not exist", () => {
  assert.ok(!/Tailored programming unlocks after/.test(personalization),
    "copy that describes a gate which is gone teaches the trainer something false");
});

check("the markup ships the button enabled", () => {
  const i = markup.indexOf('id="programBuildBtn"');
  const tag = markup.slice(markup.lastIndexOf("<button", i), markup.indexOf(">", i) + 1);
  assert.ok(!/\sdisabled/.test(tag), "the static markup must not re-introduce the gate");
});

/* ---------- the safety valve that makes unlocking safe ---------- */

check("no verified baseline means the generator is handed nothing", () => {
  const i = personalization.indexOf("function baselineGeneratorContext");
  const body = personalization.slice(i, personalization.indexOf("\n  }", i));
  assert.ok(/if \(!baselineCanTailor\(profile\)\) return null;/.test(body),
    "this null is why an un-calibrated client cannot be personalised with absent data");
});

check("personalization bails when nothing was ever verified", () => {
  assert.ok(/if \(!context \|\| !context\.verifiedAt\) return session;/.test(personalization),
    "the second half of the same valve");
});

check("baselineCanTailor still exists under that exact name", () => {
  assert.ok(/function baselineCanTailor\(profile\)/.test(personalization),
    "load-progression.test.js injects it by name into a compiled Function; renaming it fails there, not here");
});

/* ---------- what we deliberately did NOT relax ---------- */

check("approving a baseline still requires the evidence", () => {
  const i = personalization.indexOf("function establishClientBaseline");
  const body = personalization.slice(i, personalization.indexOf("\n  }", i));
  assert.ok(/state\.missing\.length/.test(body),
    "verifiedAt is stamped unconditionally, and the personalization guard trusts verifiedAt alone - "
    + "so a zero-evidence approval would feed real programming with nothing behind it");
});

console.log("suite: " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
