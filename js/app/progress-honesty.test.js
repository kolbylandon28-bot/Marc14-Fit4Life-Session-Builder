/* Run: node js/app/progress-honesty.test.js

   Freezes the refusals that make the numbers on a client's Progress tab trustworthy.
   Every assertion here guards something that was decided deliberately and that a
   well-meaning edit would quietly undo.

   Why prose is an anchor in three places: the app's position on scoring people is not
   expressed in code, it is expressed to the reader. The three refusal sentences are the
   only artifact of the decision that this app shows evidence and never a percentile,
   diagnosis, or composite score. Delete the sentence and nothing breaks, which is
   exactly why it needs a test. Each is matched on a short distinctive fragment.

   The pain field's own refusals live in js/app/checkin-honesty.test.js; this file does
   not duplicate them. The client bottom nav carries no badge element yet, so there is
   no badge-key assertion to make - styles.css defines .client-nav-badge and nothing
   renders it. That is a phase 3 item, not a silent gap. */

const fs = require("fs");
const path = require("path");

const ROOT = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(ROOT, p), "utf8");

const programSrc = read("js/app/program-app.js");
const hubSrc = read("js/trainer/trainer-hub.js");
const reportsSrc = read("js/app/workout-feedback-reports.js");
const readinessSrc = read("js/app/readiness-progress.js");
const navSrc = read("js/app/navigation.js");

let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed++; console.log("  PASS  " + name.padEnd(70)); }
  else { failed++; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}

function body(src, name) {
  const re = new RegExp("(^|\\n)function\\s+" + name + "\\s*\\(");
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

function stripComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/(^|\n)\s*\/\/[^\n]*/g, "$1");
}

/* ---------- 1. the three refusal sentences ---------- */

t("the client Progress tab still refuses to show a percentile",
  programSrc.includes("never as a percentile or unexplained composite score"), true);
/* CORRECTION. This file first asserted that the trainer-side refusal sentence was
   present in trainer-hub.js. It is - inside summaryOverviewContent, which has zero
   callers anywhere in js/, so the sentence never reaches a trainer and the assertion
   guarded nothing. The two assertions below replace it: the sentence is still there,
   AND the panel is still unreachable. The day somebody wires the panel back in, the
   second assertion fails and whoever does it has to re-point this guard at the live
   render - which is the only way this stays a real guard rather than a comfort. */
t("the trainer refusal sentence still exists in the source",
  hubSrc.includes("No percentile, diagnosis, or hidden composite score is used"), true);
t("KNOWN GAP: but its panel is still unreachable, so no trainer reads it",
  (hubSrc.match(/summaryOverviewContent/g) || []).length, 1);
t("the coach reports view still refuses an invented readiness score",
  reportsSrc.includes("No percentile or invented readiness score is used"), true);
t("body composition is still stated as secondary, not a target",
  programSrc.includes("secondary to training quality and health"), true);

/* ---------- 2. estimatedOneRm refuses rather than guessing ---------- */

const oneRm = body(hubSrc, "estimatedOneRm");
t("estimatedOneRm still refuses bodyweight and missing data",
  /if \(!data \|\| data\.unit === "bodyweight"\) return null;/.test(oneRm), true);
t("and still refuses a non-finite or non-positive load, or reps below one",
  /if \(!Number\.isFinite\(load\) \|\| load <= 0 \|\| !Number\.isFinite\(reps\) \|\| reps < 1\) return null;/.test(oneRm), true);
t("it has at least two refusal paths before any arithmetic",
  (oneRm.match(/return null;/g) || []).length >= 2, true);

/* ---------- 3. a client reads their own records, nobody else's ---------- */

const entriesFor = body(hubSrc, "trainerEntriesFor");
t("trainerEntriesFor takes an optional profile", /function trainerEntriesFor\(client,profile\)/.test(entriesFor), true);
t("and matches on it through the id-first matcher",
  /profile \? progressEntryBelongsToClient\(entry,profile\)/.test(entriesFor), true);
t("falling back to name only when no profile was given",
  /: clientMatches\(entry\.client, client\)/.test(entriesFor), true);

const belongs = body(programSrc, "progressEntryBelongsToClient");
t("the matcher prefers the profile id", /entry\.profileId === profile\.id/.test(belongs), true);
t("and uses the name only for an entry that carries no id",
  /!entry\.profileId && clientMatches\(entry\.client,profile\.name\)/.test(belongs), true);

const clientProgress = body(programSrc, "renderClientProgress");
t("THE DEFECT: the client's Progress tab passes its own profile, not just a name",
  /trainerAnalysisData\(profile\.name,profile\)/.test(clientProgress), true);
t("and so does its direct entry read", /trainerEntriesFor\(profile\.name,profile\)/.test(clientProgress), true);
t("no bare-name read is left in it",
  /trainer(AnalysisData|EntriesFor)\(profile\.name\)/.test(clientProgress), false);

const analysis = body(hubSrc, "trainerAnalysisData");
t("trainerAnalysisData threads the profile through without shadowing its own",
  /function trainerAnalysisData\(client,ownerProfile\)/.test(analysis)
  && /const profile = ownerProfile \|\| trainerProfileFor\(client\)/.test(analysis), true);
/* Was 2 until v220. The second reader was renderCoachInsights, which is gone along with the
   seven insight cards it drew; the roster row is the one that has to keep reading by name,
   because a history-only client has no profile to read by. */
t("the roster row still reads by name, for clients with no profile",
  (hubSrc.match(/trainerEntriesFor\(name\)/g) || []).length, 1);

/* Without this stamp a workout review is matchable only by name forever after. */
t("the workout-review writer stamps the profile id",
  /type: "workout", client: session\.spec\.client \|\| chosen\.label, profileId:session\.spec\.profileId \|\| "", sessionId/.test(readinessSrc), true);
t("as its two sibling writers already did",
  (readinessSrc.match(/profileId:session\.spec\.profileId \|\| ""/g) || []).length >= 2, true);

/* ---------- 4. the hero and the Workout tab tell the truth about the date ---------- */

const home = body(programSrc, "renderClientHome");
t("THE DEFECT: the hero kicker is no longer the hardcoded words “Today’s workout”",
  /hero-kicker">Today’s workout</.test(home), false);
t("it is computed from the assignment", /clientHeroKicker\(assignment\)/.test(home), true);

const kicker = body(programSrc, "clientHeroKicker");
t("an undated assignment keeps the status wording rather than claiming a day",
  /if \(!raw\) return clientWorkoutStatusLabel\(assignment\);/.test(kicker), true);
t("an unparseable date does too", /if \(isNaN\(scheduled\.getTime\(\)\)\) return clientWorkoutStatusLabel/.test(kicker), true);
t("a past session is labelled still open, not today's",
  /still open/.test(kicker), true);
t("and no assignment at all does not claim a workout",
  /if \(!assignment\) return "Your workouts";/.test(kicker), true);

const program = body(programSrc, "renderClientProgram");
t("THE DEFECT: the Workout tab no longer opens on program day 1 regardless of the date",
  /Number\(renderClientProgram\.selectedDay \|\| 0\)/.test(program), false);
t("it seeds the selection from today", /todaysProgramDayIndex\(scheduledByWeekday,todayIndex\)/.test(program), true);
t("only when the client has not tapped a day", /storedDay == null \?/.test(program), true);
t("and never inherits the previous client's tap",
  /renderClientProgram\.selectedFor !== profile\.id/.test(program), true);

const seed = body(programSrc, "todaysProgramDayIndex");
t("the seed falls forward through the week", /step < 7/.test(seed), true);
t("and lands on the first training day when nothing is scheduled", /return 0;/.test(seed), true);

t("the hero's Start button launches the assignment the hero painted",
  /startActiveWorkout\(\\'' \+ escapeHtml\(profile\.id\) \+ '\\',false,\\'' \+ escapeHtml\(assignment && assignment\.id \|\| ''\)/.test(home), true);

/* ---------- 5. the deleted habit tracker stays deleted ---------- */

const deleted = ["clientDailyState", "toggleClientHabit", "renderClientMoreLegacy", "openClientMoreSection"];
deleted.forEach((name) => {
  t("the dead habit tracker's " + name + " is not back",
    new RegExp("function\\s+" + name + "\\s*\\(").test(programSrc), false);
});
t("nor its markup", programSrc.includes("client-more-habits"), false);
/* Stripped: the note left at the deletion site names what it deleted. */
t("nor its counter", /Today’s habits/.test(stripComments(programSrc)), false);
/* Removing the key from the sync map is a separate data decision - see the note at the
   deletion site. A restore that silently drops a key is worse than a dead key. */
t("but its storage key stays declared", /const CLIENT_DAILY_KEY = "fit4life_client_daily_v1";/.test(navSrc), true);

/* ---------- 6. no client surface ranks or scores a person ---------- */

const CLIENT_RENDERERS = ["renderClientHome", "renderClientProgress", "renderClientProgram", "clientHeroKicker"];
const FORBIDDEN = [
  ["leaderboard", /\bleaderboards?\b/i],
  ["trophy", /\btroph(y|ies)\b/i],
  ["streak", /\bstreaks?\b/i],
  ["percentile", /\bpercentiles?\b/i],
  /* rank: as a word shown to a person. rank: 0 is the trainer queue's sort order. */
  ["rank", /\brank(ed|ing|ings)?\b(?!\s*:)/i],
];
CLIENT_RENDERERS.forEach((name) => {
  let src = stripComments(body(programSrc, name));
  /* The refusal sentence names the thing it refuses; that is the point of it. */
  src = src.replace(/never as a percentile or unexplained composite score/g, " ");
  FORBIDDEN.forEach(([word, re]) => {
    t(name + " does not show the client a " + word, re.test(src), false);
  });
});

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
