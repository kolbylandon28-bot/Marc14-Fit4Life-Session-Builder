/* The weekly check-in must not answer its own questions.
   Pain level and workouts-completed are claims about the client's body and their week.
   A <select> whose first option is "Green - No pain" submits "no pain" for a client who
   never looked at it, and the pain field sat inside a collapsed <details>. The same form
   claimed "All" planned workouts completed. Both now open unanswered and the submit
   refuses until they are answered, so no fabricated claim can reach a trainer.

   Also pinned here: Number(null) === 0, which made a missing value read as the worst
   possible one in two places that score a client. */

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const html = fs.readFileSync(path.join(ROOT, "index.html"), "utf8");
const coachSrc = fs.readFileSync(path.join(ROOT, "js", "trainer", "coaching-support.js"), "utf8");

let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed++; console.log("  PASS  " + name.padEnd(70)); }
  else { failed++; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}

/* Regex extraction, not a copy: a rename or a deletion fails here instead of passing. */
function grab(src, name) {
  const re = new RegExp("(^|\\n)(?:function\\s+" + name + "\\s*\\(|(?:const|let|var)\\s+" + name + "\\s*=\\s*(?:async\\s*)?(?:function)?\\s*\\()");
  const found = re.exec(src);
  if (!found) throw new Error("gone from the source: " + name);
  const start = found.index + found[1].length;
  let depth = 0, i = src.indexOf("{", start);
  for (; i < src.length; i++) {
    if (src[i] === "{") depth++;
    else if (src[i] === "}") { depth--; if (!depth) break; }
  }
  return src.slice(start, i + 1);
}

function grabConst(src, name) {
  const marker = "const " + name + " = ";
  const start = src.indexOf(marker);
  if (start < 0) throw new Error("gone from the source: " + name);
  const end = src.indexOf(";\n", start);
  return src.slice(start, end + 1);
}

/* ---------- 1. the markup itself ---------- */

function firstOption(selectId) {
  const re = new RegExp('<select id="' + selectId + '"[^>]*>\\s*(<option[^>]*>[^<]*<\\/option>)');
  const match = html.match(re);
  return match ? match[1] : "";
}

t("the pain select's first option is blank and preselected",
  /value=""/.test(firstOption("checkInPain")) && /selected/.test(firstOption("checkInPain")), true);
t("so is the adherence select's",
  /value=""/.test(firstOption("checkInAdherence")) && /selected/.test(firstOption("checkInAdherence")), true);
t("the blank option is not silently labelled a real answer",
  /Not answered/.test(firstOption("checkInPain")), true);
t("Green is still reachable, just not the default",
  /<option value="0">Green/.test(html), true);

/* A refusal that points at a collapsed section is not a refusal the client can act on. */
const painSection = html.match(/<details class="editor-section"( open)?>\s*<summary>2 · Pain/);
t("the pain section is open on load", Boolean(painSection && painSection[1]), true);

/* ---------- 2. the reset ---------- */

const openSrc = grab(coachSrc, "openClientCheckIn");
t("opening the form clears pain rather than setting Green",
  /byId\("checkInPain"\)\.value = "";/.test(openSrc), true);
t("and it no longer sets it to \"0\"",
  /byId\("checkInPain"\)\.value = "0"/.test(openSrc), false);
t("the reset of the scales is called from the open path",
  /resetCheckInScales\(\)/.test(openSrc), true);

const SCALE_DEFAULTS = eval("(" + grabConst(coachSrc, "CHECKIN_SCALE_DEFAULTS").replace(/^const [A-Z_]+ = /, "").replace(/;$/, "") + ")");
const SCALE_IDS = ["checkInSleep", "checkInStress", "checkInSoreness", "checkInEnergy", "checkInConfidence", "checkInMotivation"];
t("the reset leaves adherence unanswered", SCALE_DEFAULTS.checkInAdherence, "");
t("and leaves the six 1-5 scales unanswered as well",
  [SCALE_DEFAULTS.checkInSleep, SCALE_DEFAULTS.checkInStress, SCALE_DEFAULTS.checkInSoreness,
   SCALE_DEFAULTS.checkInEnergy, SCALE_DEFAULTS.checkInConfidence, SCALE_DEFAULTS.checkInMotivation],
  ["", "", "", "", "", ""]);
/* A pre-answered 3 was the pain field's defect one column over: a skipped row reached the
   trainer as a measurement. Carrying last week's answers forward would be worse still. */
SCALE_IDS.forEach((id) => {
  t(id + " opens unanswered", /value=""/.test(firstOption(id)) && /selected/.test(firstOption(id)), true);
  t("nothing else in " + id + " is preselected", (html.match(new RegExp('<select id="' + id + '"[^>]*>(?:<option[^>]*>[^<]*</option>)+')) || [""])[0].split("selected").length - 1, 1);
  t("3 is still reachable in " + id, new RegExp('<select id="' + id + '"[^>]*>(?:<option[^>]*>[^<]*</option>)*<option value="3">').test(html), true);
});
t("every scale on the form is covered by the reset",
  (html.match(/<select id="(checkIn(?:Adherence|Sleep|Stress|Soreness|Energy|Confidence|Motivation))"/g) || []).length,
  Object.keys(SCALE_DEFAULTS).length);

/* ---------- 2b. the Week 1 starter review's three fields ---------- */

/* Same mechanic as the pain field, one surface over: these three asked whether the
   starter plan was too hard, unclear or too long, and all three pre-answered "fine". */
const STARTER_DEFAULTS = eval("(" + grabConst(coachSrc, "CHECKIN_STARTER_DEFAULTS").replace(/^const [A-Z_]+ = /, "").replace(/;$/, "") + ")");
["checkInWorkoutFit", "checkInExerciseClarity", "checkInSessionFit"].forEach((id) => {
  t(id + " opens unanswered", /value=""/.test(firstOption(id)) && /selected/.test(firstOption(id)), true);
  t("and nothing else in it is preselected", (html.match(new RegExp('<select id="' + id + '"[^>]*>(?:<option[^>]*>[^<]*</option>)+')) || [""])[0].split("selected").length - 1, 1);
  t(id + " is cleared by the reset", STARTER_DEFAULTS[id], "");
});
t("the reset covers exactly the three starter fields", Object.keys(STARTER_DEFAULTS).length, 3);

/* ---------- 3. driving the real save ---------- */

function harness(opts) {
  const o = opts || {};
  const fields = {
    checkInProfileId: { value: "p1" },
    checkInPain: { value: "pain" in o ? o.pain : "1" },
    checkInAdherence: { value: "adherence" in o ? o.adherence : "75" },
    checkInPainArea: { value: "painArea" in o ? o.painArea : "knee" },
    checkInPainMovement: { value: o.movement || "no" },
    checkInSleep: { value: "sleep" in o ? o.sleep : "3" }, checkInStress: { value: "3" },
    checkInSoreness: { value: "soreness" in o ? o.soreness : "3" },
    checkInEnergy: { value: "3" }, checkInConfidence: { value: "3" }, checkInMotivation: { value: "motivation" in o ? o.motivation : "3" },
    checkInWin: { value: "" }, checkInChallenge: { value: "" }, checkInSchedule: { value: "" }, checkInQuestion: { value: "" },
    checkInWorkoutFit: { value: "workoutFit" in o ? o.workoutFit : "right" },
    checkInExerciseClarity: { value: "exerciseClarity" in o ? o.exerciseClarity : "clear" },
    checkInSessionFit: { value: "sessionFit" in o ? o.sessionFit : "right" },
    checkInRecoveryNote: { value: "" }, checkInPainTrend: { value: "none" }, checkInNextReadiness: { value: "yes" },
    checkInRecovery: { value: "4" }, checkInRecoverySoreness: { value: "2" },
    checkInConfirmation: { style: {}, textContent: "" },
    checkInSubmitBtn: { disabled: false, textContent: "Send weekly check-in" },
  };
  const opened = [], focused = [], toasts = [], written = [];
  Object.keys(fields).forEach((id) => {
    const node = fields[id];
    node.closest = () => ({ set open(v) { opened.push(id); }, get open() { return false; } });
    node.focus = () => { focused.push(id); };
    node.scrollIntoView = () => {};
  });

  const deps = {
    byId: (id) => fields[id] || null,
    showToast: (text) => { toasts.push(text); },
    loadProfiles: () => [{ id: "p1", name: "Test Client", assignedTrainerName: "Coach" }],
    savedProgramFor: () => null,
    assignmentsForClient: () => [],
    recoveryFollowUpsForProfile: () => [],
    assignmentSessionIds: () => [],
    normalizePainLevel: (n) => "level" + n,
    loadCheckIns: () => [],
    writeCheckIns: (items) => { written.push(items.length); return true; },
    runAutomations: () => {},
    renderTrainerAttention: () => {},
    openClientTab: () => {},
    setTimeout: () => 0,
    selectedCheckInReviewType: o.reviewType || "weekly",
    CHECKIN_STARTER_DEFAULTS: STARTER_DEFAULTS,
    CHECKIN_SCALE_DEFAULTS: SCALE_DEFAULTS,
    setClientCheckInMode: () => {},
    selectedRecoveryAssignmentId: "",
    console,
    Date, Math, String, Number, Boolean, Object, JSON,
  };

  const body = grab(coachSrc, "focusCheckInField") + "\n" + grab(coachSrc, "setCheckInSubmitSent")
    + "\n" + grab(coachSrc, "saveClientCheckIn") + "\nreturn saveClientCheckIn();";
  const names = Object.keys(deps);
  const result = new Function(...names, body)(...names.map((n) => deps[n]));
  return { result, toasts, focused, opened, written, button: fields.checkInSubmitBtn, confirmation: fields.checkInConfirmation };
}

const blankPain = harness({ pain: "" });
t("THE DEFECT: an untouched pain field cannot be submitted", blankPain.result, null);
t("nothing was written", blankPain.written, []);
t("the client is told which question to answer", blankPain.toasts, ["Answer the pain question before sending"]);
t("and the field is focused", blankPain.focused, ["checkInPain"]);
t("its collapsible is opened so the field is visible", blankPain.opened, ["checkInPain"]);

const blankAdherence = harness({ adherence: "" });
t("an untouched workouts-completed field cannot be submitted either", blankAdherence.result, null);
t("nothing was written for that one either", blankAdherence.written, []);
t("with its own message", blankAdherence.toasts, ["Choose how many planned workouts you completed"]);
t("and its own field focused", blankAdherence.focused, ["checkInAdherence"]);

/* The refusals must not have made the form unsubmittable. */
const answered = harness({});
t("an answered check-in still saves", Boolean(answered.result), true);
t("exactly one record written", answered.written, [1]);
t("the real pain answer is what gets stored", answered.result.pain, 1);
t("and the real adherence answer", answered.result.adherence, 75);
t("Green is a real answer, not a missing one", harness({ pain: "0", painArea: "" }).result.pain, 0);

/* UX-010: the same refusal for the six scales, whichever one was skipped. */
const blankScale = harness({ sleep: "" });
t("THE DEFECT: an untouched 1-5 scale cannot be submitted", blankScale.result, null);
t("nothing was written for a skipped scale", blankScale.written, []);
t("the client is told what is left", blankScale.toasts, ["Answer the remaining 1-5 questions before sending"]);
t("and the skipped scale is focused", blankScale.focused, ["checkInSleep"]);
t("a scale further down the form is caught too", harness({ motivation: "" }).focused, ["checkInMotivation"]);
t("the real scale answer is what gets stored", harness({ soreness: "5" }).result.soreness, 5);

/* UX-011: a second tap wrote a second record, and the confirmation sat below the fold. */
const sent = harness({});
t("the Send button locks after a successful write", sent.button.disabled, true);
t("and says so", sent.button.textContent, "Check-in sent");
t("the confirmation is shown", sent.confirmation.style.display, "block");
t("and brought on screen", /confirmation\.scrollIntoView\(\{ block:"center" \}\)/.test(coachSrc), true);
t("a refused submit leaves the button live", blankScale.button.disabled, false);
/* Reopening the form, or picking another profile, is the only way back to a live button. */
t("the open path unlocks it", /setCheckInSubmitSent\(false\)/.test(grab(coachSrc, "openClientCheckIn")), true);
t("so does picking a profile", /setCheckInSubmitSent\(false\)/.test(grab(coachSrc, "selectCheckInProfile")), true);

/* The pre-existing pain-area guard must still bite, now via the same helper. */
const noArea = harness({ pain: "2", painArea: "" });
t("pain with no location is still refused", noArea.result, null);
t("pointing at the location field", noArea.focused, ["checkInPainArea"]);

/* Movement-changed escalates pain before the guard reads it, so "yes" is an answer. */
const escalated = harness({ pain: "", movement: "yes" });
t("movement changed counts as answering the pain question", Boolean(escalated.result), true);
t("and escalates to orange", escalated.result.pain, 2);

const starterBlank = harness({ reviewType: "starter_week_1", workoutFit: "" });
t("THE DEFECT: an unanswered first-week review cannot be submitted", starterBlank.result, null);
t("with a message naming all three", starterBlank.toasts, ["Answer all three first-week questions before sending"]);
t("and nothing written", starterBlank.written, []);
const starterAnswered = harness({ reviewType: "starter_week_1" });
t("an answered first-week review still saves", Boolean(starterAnswered.result), true);
t("and stores the real answer", starterAnswered.result.workoutFit, "right");

/* ---------- 4. Number(null) === 0 ---------- */

const numberAverage = new Function("Number", "return " + grab(coachSrc, "numberAverage").replace(/^function numberAverage/, "function"))(Number);

t("a real average is unchanged", numberAverage([{ a: 100 }, { a: 50 }], "a"), 75);
t("THE DEFECT: a null does not read as a zero", numberAverage([{ a: 100 }, { a: null }], "a"), 100);
t("nor does an empty string", numberAverage([{ a: 100 }, { a: "" }], "a"), 100);
t("nor a missing key", numberAverage([{ a: 100 }, {}], "a"), 100);
t("no values at all is null, not zero", numberAverage([{ a: null }], "a"), null);
t("a genuine zero still counts", numberAverage([{ a: 0 }, { a: 100 }], "a"), 50);

const automationMatch = grab(coachSrc, "automationMatch");
/* The real function, with only its data sources stubbed - no rewriting of its logic. */
function matchAdherence(checkin, threshold) {
  const deps = {
    weeklyCheckInsForProfile: () => (checkin ? [checkin] : []),
    checkInsForProfile: () => (checkin ? [checkin] : []),
    assignmentForClient: () => null,
    workloadSnapshot: () => ({ plateaus: [] }),
    assignmentStatus: () => "",
    Number, Boolean, String, Math, Array,
  };
  const names = Object.keys(deps);
  const body = automationMatch.replace(/^function automationMatch/, "function")
  const fn = new Function(...names, "return " + body)(...names.map((n) => deps[n]));
  return fn({ trigger: "checkin_adherence", threshold: threshold }, { id: "p1" });
}

t("a genuinely low adherence fires the automation", matchAdherence({ adherence: 25 }, 50), true);
t("a healthy one does not", matchAdherence({ adherence: 100 }, 50), false);
t("THE DEFECT: a null adherence does not fire a low-adherence alert", matchAdherence({ adherence: null }, 50), false);
t("nor an empty one", matchAdherence({ adherence: "" }, 50), false);
t("nor a missing one", matchAdherence({}, 50), false);
t("no check-in at all does not fire", matchAdherence(null, 50), false);
t("a real zero still fires", matchAdherence({ adherence: 0 }, 50), true);

console.log("\n" + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
