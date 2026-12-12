/* The client view was reordered so the thing she touches comes first. Most of these are CSS
   or template order, which no other test would notice if someone undid them. */
const fs = require("fs");
let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed += 1; console.log("  PASS  " + name); }
  else { failed += 1; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}
const read = (p) => fs.readFileSync(__dirname + "/../../" + p, "utf8");
const css = read("styles.css"), app = read("js/app/program-app.js"), timers = read("js/app/calculations-timers.js");

/* ---- the set row must arrive above the fold on a phone ---- */
t("the exercise list is ordered after the current exercise",
  /\.active-current-stage\{order:1\}/.test(css) && /\.active-workout-queue\{order:2\}/.test(css), true);
t("the card is a column so its children can be ordered",
  /\.active-exercise-card\{display:flex;flex-direction:column\}/.test(css), true);
t("the set list comes before the cue and last session's numbers",
  /\.active-set-list\{order:3\}/.test(css) && /\.active-cue\{order:4\}/.test(css) && /\.active-previous\{order:5\}/.test(css), true);
t("the prescription still comes first, since it carries the target",
  /\.active-prescription\{order:2\}/.test(css), true);
t("Start is lifted out of the bottom of the workout preview",
  /\.workout-preview \.secondary-actions\{order:-1/.test(css), true);

/* ---- two cards I shipped with no styling at all ---- */
t("the lead-in card has a rule", /\.client-card\.lead-in\{/.test(css), true);
t("the rest-today strip has a rule", /\.client-card\.rest-today\{/.test(css), true);
t("the blocked-start notice has a rule", /\.hero-blocked\{/.test(css), true);

/* ---- her Workout tab must not contradict her Home ---- */
t("the Workout tab checks for a rest day",
  /restDayForClientToday\(profile\.id\)/.test(app), true);
t("and renders the strip before everything else",
  /out\.innerHTML = restStrip \+ leadInCard/.test(app), true);

/* ---- Start tells the truth before she taps ---- */
t("the read-only block notice exists",
  /function clientWorkoutBlockNotice\(profile,session\)/.test(app), true);
t("it covers all three refusals the gate makes",
  /unresolvedClientSafetyHold/.test(app) && /clientHealthScreeningHold/.test(app)
    && /sessionSafetyConflictsForProfile/.test(app), true);
t("it never writes, so rendering cannot create a safety_hold record",
  /function clientWorkoutBlockNotice[\s\S]{0,900}?addProgressEntry/.test(app), false);
t("the hero swaps the button for the notice",
  /blockNotice \? '<div class="hero-blocked">/.test(app), true);
t("and offers her a way to reach her coach",
  /openClientTab\(\\'coach\\'\)">Message your coach/.test(app), true);

/* ---- hierarchy on Home ---- */
t("her coach's message is built before the goal prompt",
  app.indexOf("Coach message") < app.indexOf('goalContractClientHtml(profile,"home")'), true);

/* ---- the screen stays on while she trains ---- */
t("the wake lock covers the workout, not just a running timer",
  /currentView === "active-workout"/.test(timers), true);
t("and it is tied to the visible screen, not to an unfinished workout",
  /restTimer\.running \|\| intervalTimer\.running;/.test(timers), false);

/* ---- his two decisions, 2026-12-12 ---- */
/* The owner was offered a stable recommendation and chose set-to-set response instead: beat
   the rep target and the next set is recommended heavier. I had briefly excluded the current
   session, which removed exactly that, and reverted it on his instruction. These assertions
   exist so a later pass reads the drift as intended rather than as the bug it looks like. */
const rend = read("js/app/rendering.js");
t("the recommendation still reads today's own sets, by his decision",
  /item\.sessionId !== liveSessionId/.test(rend), false);
t("nothing filters the live session out again",
  /liveSessionId/.test(rend), false);
t("and the reason is recorded where someone would try to fix it",
  /next set is recommended heavier/.test(rend), true);
t("beating the rep ceiling still raises the load",
  /completedReps >= \(repCeiling \|\| repFloor\) && ratedRpe != null\) load \*= 1\.025/.test(rend), true);
t("and falling short still lowers it",
  /completedReps < repFloor\) load \*= 0\.95/.test(rend), true);

t("come back to this exists", /function deferCurrentActiveExercise\(\)/.test(app), true);
t("it is offered in the tools row",
  /data-wt="defer-exercise" onclick="deferCurrentActiveExercise\(\)">Come back to this/.test(app), true);
t("it records nothing for the trainer, unlike a skip",
  /function deferCurrentActiveExercise[\s\S]{0,1200}?addProgressEntry/.test(app), false);
t("it does not mark the exercise skipped",
  /function deferCurrentActiveExercise[\s\S]{0,1200}?skippedExercises/.test(app), false);
t("her list says Come back, not Passed",
  /deferred \? "Come back" : "Passed"/.test(app), true);
t("a skip still reads as Skipped for the trainer",
  /skipped \? "Skipped" : "Done"/.test(app), true);

/* ---- one theme, both sides (his mockup + "both sides", 2026-12-12) ---- */
const gateBright = /html\[data-gate-identity[\s\S]{0,600}?--blue-bright:(#[0-9A-Fa-f]{6})/.exec(css);
t("the signed-out gate is still the source of the greyscale", gateBright && gateBright[1], "#D8DEE6");
t("the app-wide accent now matches the gate, not the old blue",
  /ONE THEME, BOTH SIDES[\s\S]{0,1600}?--blue-bright:#D8DEE6/.test(css), true);
t("the primary button is light with dark text, as the mockup has it",
  /ONE THEME, BOTH SIDES[\s\S]{0,1600}?--on-brand:#0B0D11/.test(css), true);
t("the grounds are neutral, not purple-tinted",
  /ONE THEME, BOTH SIDES[\s\S]{0,900}?--app-bg:#07070A/.test(css), true);
t("it is a bare :root, so the light theme and practice mode still beat it",
  /ONE THEME, BOTH SIDES[\s\S]{0,1200}?\n:root\{/.test(css), true);
t("the light theme is still more specific", /html\[data-theme="light"\]\{/.test(css), true);
t("practice mode is still more specific", /body\.sandbox-on\{/.test(css), true);
t("the pain colour is still set from code, not frozen here",
  /ONE THEME, BOTH SIDES[\s\S]{0,1600}?--pain-color/.test(css), false);

/* the hero hard-coded its own blue-tinted ground, so the palette could not reach it */
t("the hero draws its ground from tokens now",
  /linear-gradient\(145deg,var\(--slate-2\),var\(--slate-0\)\)/.test(css), true);
t("and no hard-coded blue-grey survives in it",
  /#151a23|#0e0f14/.test(css), false);

/* ---- structure merged from his mockup, 2026-12-12 ---- */
t("the week strip fits seven days on a phone instead of scrolling",
  /\.day-grid\{grid-template-columns:repeat\(7,minmax\(0,1fr\)\)/.test(css), true);
t("each day keeps a state mark now its text is compact",
  /\.day-card\.completed::after\{background:var\(--blue-bright\)/.test(css), true);
t("today reads as a filled pill, as the reference has it",
  /\.day-card\.today\{background:var\(--grad\)/.test(css), true);
t("and its letter flips to dark so it stays legible",
  /\.day-card\.today b\{color:var\(--on-brand\)/.test(css), true);

t("the dead readiness tile is gone", /Latest readiness/.test(app), false);
t("replaced by a number the check-in actually collects",
  /function latestClientEnergyLabel\(profile\)/.test(app), true);
t("read by profile id, not by name",
  /checkInsForProfile\(profile\.id\)/.test(app), true);
t("and it still shows a dash when she has not checked in",
  /return scored \? Number\(scored\.energy\) \+ " \/ 5" : "\\u2014"/.test(app), true);

t("the preview names the week and day",
  /Week ' \+ assignment\.programWeek \+ ' \\u00b7 Day '/.test(app), true);
t("a lead-in day is labelled as such rather than Week 0",
  /Number\(assignment\.programWeek\) === 0 \? 'Before week 1'/.test(app), true);
t("the exercise list has the mockup's header row",
  /<div class="preview-list-head"><b>Exercises \(/.test(app), true);
t("with the prescription column named",
  /Sets \\u00d7 Reps/.test(app), true);

t("bright edges go on the hero, the primary action and today",
  /BRIGHT EDGES, SPARINGLY/.test(css), true);
t("the hero gets a lit rim",
  /\.client-hero\{box-shadow:inset 0 1px 0 rgba\(255,255,255,\.10\)/.test(css), true);
t("ordinary cards keep their flat border",
  /\.client-card\{box-shadow:inset 0 1px 0 rgba\(255,255,255,\.38\)/.test(css), false);

/* ---- the action leads the tab; the queue opens in any order (owner, 2026-12-12) ---- */
t("the Start button is built as its own card, not buried in Session options",
  /function clientWorkoutActionHtml\(profile,session,assignment\)/.test(app), true);
t("and it is rendered before the program card, not after the exercise list",
  app.indexOf("clientWorkoutActionHtml(profile,session,selectedAssignment)")
    < app.indexOf('client-section-label">Current program'), true);
t("the Session options aside no longer carries the primary action",
  /secondary-actions"><button class="small-btn primary"/.test(app), false);
t("it still carries the shortened workout",
  /secondary-actions"><button class="small-btn" ' \+ \(ready/.test(app), true);
t("the walkthrough's hook survives the move, exactly once",
  (app.match(/data-wt="client-start-workout"/g) || []).length, 1);

/* this path never checked the safety hold, so a client Home was blocking could start here */
t("the tab's Start now gates on the same hold Home uses",
  /clientWorkoutBlockNotice\(profile,session\) : ""/.test(app), true);
t("and offers the coach instead of a live button when held",
  /notice\s*\n?\s*\? '<div class="hero-blocked">/.test(app), true);

t("every exercise in the queue is reachable", /canOpen = true;/.test(app), true);
t("the old reached-only rule is gone",
  /canOpen = index <= activeWorkout\.unitIndex/.test(app), false);
t("and a forward jump is no longer refused",
  /Log or skip the current work before moving ahead/.test(app), false);
t("a jump still stashes what was typed",
  /stashActiveSetDraft\(\); activeWorkout\.unitIndex = target;/.test(app), true);
t("and anything stepped over is still labelled, not silently dropped",
  /index < activeWorkout\.unitIndex \? \(deferred \? "Come back" : "Passed"\)/.test(app), true);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
