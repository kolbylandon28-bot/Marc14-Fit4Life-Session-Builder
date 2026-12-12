/* His call 2026-12-11: a programme is any length from one week to nine, in every mode.
   Starter and return were pinned at three and the length select was DISABLED for them, so the two
   phase tables were shaped for exactly three weeks: week 1, week 2, and "anything else" - which was
   the completion week carrying a transition review. These assertions pin the shape at every length
   the coach can now pick, and pin the three-week case to exactly what it produced before. */
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const engine = read("session-engine.js"), multiweek = read("multiweek-programs.js");
const html = read("../../index.html");

const grab = (src, re, label) => {
  const m = src.match(re);
  if (!m) throw new Error("program-length harness lost its dependency: " + label);
  return m[0];
};
const api = new Function(`
  const byId = () => null;
  ${engine}
  ${grab(multiweek, /function programPhase\(week\) \{[\s\S]*?\n\}/, "programPhase")}
  ${grab(multiweek, /\/\* These two were shaped[\s\S]*?function starterProgramPhase\(week, weeks\) \{[\s\S]*?\n\}/, "starterProgramPhase")}
  ${grab(multiweek, /function returnProgramPhase\(week, weeks\) \{[\s\S]*?\n\}/, "returnProgramPhase")}
  ${grab(multiweek, /function programPhaseForSetup\(setup, week\) \{[\s\S]*?\n\}/, "programPhaseForSetup")}
  ${grab(multiweek, /function programWeeksWord\(value, capital\) \{[\s\S]*?\n\}/, "programWeeksWord")}
  ${grab(multiweek, /function programWeeksMiddleCopy\(value, what\) \{[\s\S]*?\n\}/, "programWeeksMiddleCopy")}
  ${grab(multiweek, /function programWeeksLastCopy\(value, what\) \{[\s\S]*?\n\}/, "programWeeksLastCopy")}
  ${grab(multiweek, /function programWeeksNote\(title, parts\) \{[\s\S]*?\n\}/, "programWeeksNote")}
  return { PROGRAMMING_POLICY, programWeeksInRange, programPhase, starterProgramPhase,
    returnProgramPhase, programPhaseForSetup, programWeeksWord, programWeeksMiddleCopy,
    programWeeksLastCopy, programWeeksNote };`)();

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(74) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
const block = (mode, n) => Array.from({ length:n }, (_, i) =>
  api.programPhaseForSetup({ programMode:mode, weeks:n, goal:"general", trainingStyle:"resistance" }, i + 1));

/* ---------- the bounds are policy, not a literal scattered through the code ---------- */
t("one week is the floor", api.PROGRAMMING_POLICY.programWeeksMin, 1);
t("nine weeks is the ceiling he asked for", api.PROGRAMMING_POLICY.programWeeksMax, 9);
t("every length in between is accepted",
  [1,2,3,4,5,6,7,8,9].map((n) => api.programWeeksInRange(n, 3)), [1,2,3,4,5,6,7,8,9]);
t("ten is clamped rather than generated", api.programWeeksInRange(10, 3), 9);
t("zero and negatives fall back rather than making an empty programme",
  [api.programWeeksInRange(0, 3), api.programWeeksInRange(-4, 3)], [3, 3]);
t("a blank select falls back", api.programWeeksInRange("", 3), 3);
t("a string from a select is read as a number", api.programWeeksInRange("7", 3), 7);
t("a fraction is rounded, not floored into nothing", api.programWeeksInRange(2.6, 3), 3);
t("nonsense falls back", api.programWeeksInRange("six weeks", 3), 3);

/* ---------- the three-week case must be EXACTLY what it was before ---------- */
t("a three-week starter still ramps effort 3-4, 3-3, 2-3",
  block("starter", 3).map((p) => p.rirTarget), [[3,4],[3,3],[2,3]]);
t("and still drops a set in week 1 only",
  block("starter", 3).map((p) => p.setDelta), [-1,0,0]);
t("and still names the three weeks the same",
  block("starter", 3).map((p) => p.name), ["Learn the rhythm","Repeat with confidence","Own the routine"]);
t("a three-week return still ramps 3-4, 2-3, 2-2",
  block("return", 3).map((p) => p.rirTarget), [[3,4],[2,3],[2,2]]);
t("and still names its weeks the same",
  block("return", 3).map((p) => p.name), ["Find today's numbers","Rebuild","Consolidate"]);
t("a three-week starter still reviews after week 1 and at the end",
  block("starter", 3).map((p) => p.reviewType || ""), ["starter_week_1","","starter_completion"]);
t("a three-week return likewise",
  block("return", 3).map((p) => p.reviewType || ""), ["return_week_1","","return_completion"]);

/* ---------- a one-week block opens on the learning week, not the completion week ---------- */
t("a one-week starter is the LEARNING week",
  block("starter", 1).map((p) => p.name), ["Learn the rhythm"]);
t("not the completion week it has not earned",
  block("starter", 1)[0].reviewType, "starter_week_1");
t("a one-week return measures rather than consolidates",
  block("return", 1).map((p) => p.name), ["Find today's numbers"]);
t("and holds reps in reserve", block("return", 1)[0].rirTarget, [3,4]);
t("a one-week progressive is the foundation week", block("progressive", 1).map((p) => p.name), ["Foundation"]);

/* ---------- a two-week block is first then last, with no middle ---------- */
t("a two-week starter learns then completes",
  block("starter", 2).map((p) => p.name), ["Learn the rhythm","Own the routine"]);
t("and carries both reviews",
  block("starter", 2).map((p) => p.reviewType || ""), ["starter_week_1","starter_completion"]);
t("a two-week return measures then consolidates",
  block("return", 2).map((p) => p.name), ["Find today's numbers","Consolidate"]);

/* ---------- the shape holds at every length he can pick ---------- */
[1,2,3,4,5,6,7,8,9].forEach((n) => {
  ["starter","return"].forEach((mode) => {
    const weeks = block(mode, n);
    t(`a ${n}-week ${mode} block has ${n} week${n === 1 ? "" : "s"}`, weeks.length, n);
    t(`  its week 1 is the opening week`, weeks[0].reviewType, mode + "_week_1");
    const reviews = weeks.filter((p) => p.reviewRequired).length;
    t(`  it carries ${n === 1 ? 1 : 2} review${n === 1 ? "" : "s"}, never one per week`, reviews, n === 1 ? 1 : 2);
    t(`  only the last week can be the completion week`,
      weeks.map((p) => p.reviewType === mode + "_completion").lastIndexOf(true), n === 1 ? -1 : n - 1);
    t(`  no middle week nags for a review`,
      weeks.slice(1, -1).filter((p) => p.reviewRequired).length, 0);
    t(`  every week holds reps in reserve`, weeks.every((p) => p.reserve === true), true);
    t(`  every week carries a directive the client can read`,
      weeks.every((p) => typeof p.directive === "string" && p.directive.length > 30), true);
    t(`  no week asks for failure`, weeks.every((p) => Math.min.apply(null, p.rirTarget) >= 2), true);
    t(`  only week 1 drops a set`, weeks.filter((p) => p.setDelta < 0).length, 1);
    t(`  and the one that drops it is week 1`, weeks[0].setDelta, -1);
    /* At one week the last week IS week 1, which drops a set by design. */
    t(`  the last week never adds volume of its own`, weeks[weeks.length - 1].setDelta, n === 1 ? -1 : 0);
    /* His call 2026-12-11: the middle climbs. So assert the SHAPE of a climb rather than a
       fixed array - volume only ever goes on, never comes off again mid-block, and effort
       only ever tightens. A flat middle would pass these too; the nine-week case below is
       what pins the actual rungs. */
    const mid = weeks.slice(1, -1);
    t(`  the middle only ever adds volume`, mid.every((p) => p.setDelta === 0 || p.setDelta === 1), true);
    t(`  and it never takes that volume back`,
      mid.every((p, i) => i === 0 || p.setDelta >= mid[i - 1].setDelta), true);
    t(`  the middle's effort only tightens, never slackens`,
      mid.every((p, i) => i === 0 || (p.rirTarget[0] <= mid[i - 1].rirTarget[0] && p.rirTarget[1] <= mid[i - 1].rirTarget[1])), true);
    t(`  and no middle week is harder than the week that completes the block`,
      mid.every((p) => p.rirTarget[0] >= weeks[weeks.length - 1].rirTarget[0]), true);
  });
  const prog = block("progressive", n);
  t(`a ${n}-week progressive block has ${n} week${n === 1 ? "" : "s"}`, prog.length, n);
  t(`  it deloads on week 4 and 8 only`,
    prog.map((p, i) => p.name === "Deload" ? i + 1 : 0).filter(Boolean), [4,8].filter((w) => w <= n));
});

/* ---------- a nine-week starter, spelled out, because it was the broken case ---------- */
{
  const nine = block("starter", 9);
  t("a nine-week starter learns, then climbs through three rungs, then completes",
    nine.map((p) => p.name),
    ["Learn the rhythm","Repeat with confidence","Repeat with confidence","Repeat with confidence",
     "Add a working set","Add a working set","Tighten the effort","Tighten the effort","Own the routine"]);
  t("the nine-week climb puts volume on before it tightens effort",
    nine.map((p) => p.setDelta), [-1,0,0,0,1,1,1,1,0]);
  t("and its effort walks 3-4 down to 2-3, one rung at a time",
    nine.map((p) => p.rirTarget.join("-")),
    ["3-4","3-3","3-3","3-3","3-3","3-3","2-3","2-3","2-3"]);
  const nineReturn = block("return", 9);
  t("a nine-week return rebuilds, then rebuilds volume, then closes the gap",
    nineReturn.map((p) => p.name),
    ["Find today's numbers","Rebuild","Rebuild","Rebuild","Rebuild the volume","Rebuild the volume",
     "Close the gap","Close the gap","Consolidate"]);
  t("and the return block never asks for a rep past the last one in reserve",
    nineReturn.every((p) => p.rirTarget[0] >= 2), true);
  t("a four-week starter reaches the second rung but not the third",
    block("starter", 4).map((p) => p.name),
    ["Learn the rhythm","Repeat with confidence","Add a working set","Own the routine"]);
  t("a five-week starter reaches all three rungs",
    block("starter", 5).map((p) => p.name),
    ["Learn the rhythm","Repeat with confidence","Add a working set","Tighten the effort","Own the routine"]);
  t("it fires the transition review ONCE, not seven times",
    nine.filter((p) => p.reviewType === "starter_completion").length, 1);
  t("and the transition review is on week 9",
    nine.findIndex((p) => p.reviewType === "starter_completion") + 1, 9);
}
/* ---------- the copy the coach reads tells the truth about the length ---------- */
t("one week reads as one week, singular", api.programWeeksWord(1), "one week");
t("and the rest are plural", [2,3,9].map((n) => api.programWeeksWord(n)), ["two weeks","three weeks","nine weeks"]);
t("a sentence can start with it", api.programWeeksWord(6, true), "Six weeks");
t("a three-week block still describes week 2 by name", api.programWeeksMiddleCopy(3, "repeat it"), "Week 2 repeat it.");
t("a longer block names the whole middle", api.programWeeksMiddleCopy(9, "repeat it"), "Weeks 2 to 8 repeat it.");
t("a one- or two-week block has no middle to describe",
  [api.programWeeksMiddleCopy(1, "x"), api.programWeeksMiddleCopy(2, "x")], ["", ""]);
/* I got this wrong twice while writing it: the note promised a transition review at one week,
   which the engine does not schedule there, and an empty middle left a double space. */
t("a one-week block does not promise a last week", api.programWeeksLastCopy(1, "wraps up"), "");
t("every longer one does", api.programWeeksLastCopy(2, "wraps up"), "The last week wraps up.");
t("an empty middle leaves no double space",
  api.programWeeksNote("T", ["One.", "", "Three."]), "<b>T</b>One. Three.");
t("the sentences are spaced once each",
  api.programWeeksNote("T", ["a.", "b.", "c."]), "<b>T</b>a. b. c.");
{
  const note = (n) => api.programWeeksNote("Starter", [
    "Two recognizable workouts repeat for " + api.programWeeksWord(n) + ".",
    "Week 1 learns the plan and carries a client review.",
    api.programWeeksMiddleCopy(n,"repeat it"),
    api.programWeeksLastCopy(n,"builds confidence and carries a transition review"),
  ]);
  t("the one-week note stops after the review it actually schedules",
    note(1), "<b>Starter</b>Two recognizable workouts repeat for one week. Week 1 learns the plan and carries a client review.");
  t("the two-week note has a last week but no middle",
    note(2), "<b>Starter</b>Two recognizable workouts repeat for two weeks. Week 1 learns the plan and carries a client review. The last week builds confidence and carries a transition review.");
  t("the nine-week note names the middle span",
    /Weeks 2 to 8 repeat it\./.test(note(9)), true);
  t("no note anywhere doubles a space", [1,2,3,9].every((n) => !/  /.test(note(n))), true);
}

/* ---------- the UI offers what the engine accepts ---------- */
{
  const sel = html.match(/<select id="programWeeks"[\s\S]*?<\/select>/)[0];
  const offered = [...sel.matchAll(/value="(\d+)"/g)].map((m) => Number(m[1]));
  t("the length select offers exactly one through nine", offered, [1,2,3,4,5,6,7,8,9]);
  t("and is no longer disabled, which is what pinned starter and return to three",
    /disabled/.test(sel), false);
  t("picking a length is recorded, so a mode switch cannot overwrite it",
    /setProgramWeeksChosen\(\)/.test(sel), true);
  const market = html.match(/<select id="marketTemplateWeeks"[\s\S]*?<\/select>/)[0];
  t("a preset's own length select offers the same range",
    [...market.matchAll(/value="(\d+)"/g)].map((m) => Number(m[1])), [1,2,3,4,5,6,7,8,9]);
  t("every offered length is one the engine accepts unchanged",
    offered.filter((n) => api.programWeeksInRange(n, 3) !== n), []);
}
/* ---------- the sites that used to pin it ---------- */
t("the generator reads the select in every mode rather than forcing three",
  /weeks: programWeeksInRange\(byId\("programWeeks"\)\.value, 3\)/.test(multiweek), true);
t("no mode forces the length select any more",
  /weeks\.value = "3"; weeks\.disabled = true/.test(multiweek), false);
t("a saved programme's length is restored in every mode, not only progressive",
  /if \(savedWeeks\) \{ byId\("programWeeks"\)\.value = String\(programWeeksInRange\(savedWeeks,3\)\)/.test(multiweek), true);
t("and choosing a client starts the length decision fresh",
  /programModeChosen = false; programWeeksModeTouched = false;/.test(multiweek), true);
t("the mode notes read the length that is set rather than claiming three weeks",
  (multiweek.match(/programWeeksWord\(weeks\.value/g) || []).length, 3);
t("and no note still hardcodes three weeks as a fact",
  /(Three weeks|three weeks|for three weeks) to|repeat for three weeks/.test(multiweek), false);
t("both staged notes are built through the joiner",
  (multiweek.match(/note\.innerHTML = programWeeksNote\(/g) || []).length, 2);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
