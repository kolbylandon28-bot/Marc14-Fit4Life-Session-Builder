/* Locks and the scope preview — spec sections 10, 12 and 16.
   Behavioural: the real functions are lifted out of their files and run. The lock predicates and
   the scope funnels live in rendering.js; the toggles and the enforcement in multiweek-programs.js. */
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const rendering = read("../app/rendering.js"), multiweek = read("multiweek-programs.js"), engine = read("session-engine.js");

const grab = (src, re, label) => {
  const m = src.match(re);
  if (!m) throw new Error("program-locks harness lost its dependency: " + label);
  return m[0];
};
const lifted = [
  grab(engine, /function programDayIsLocked\(day\)[^\n]*/, "programDayIsLocked"),
  grab(engine, /function programExerciseIsLocked\(day,exercise\)[^\n]*/, "programExerciseIsLocked"),
  grab(engine, /function programBlockIsLocked\(day,block\) \{[\s\S]*?\n\}/, "programBlockIsLocked"),
  grab(engine, /function programWeekIsLocked\(week\) \{[\s\S]*?\n\}/, "programWeekIsLocked"),
  grab(engine, /function programLockedCount\(program\) \{[\s\S]*?\n\}/, "programLockedCount"),
  grab(rendering, /function programWeekIndexesForScope\(startWeek,scope,dayIndex\) \{[\s\S]*?\n\}/, "programWeekIndexesForScope"),
  grab(rendering, /function programExerciseTargets\(context,scope\) \{[\s\S]*?\n\}/, "programExerciseTargets"),
  grab(rendering, /function programScopeImpact\(context,scope,kind\) \{[\s\S]*?\n\}/, "programScopeImpact"),
  grab(rendering, /function programScopeImpactText\(context,scope,kind\) \{[\s\S]*?\n\}/, "programScopeImpactText"),
  grab(multiweek, /function toggleProgramExerciseLock\([\s\S]*?\n\}/, "toggleProgramExerciseLock"),
  grab(multiweek, /function toggleProgramBlockLock\([\s\S]*?\n\}/, "toggleProgramBlockLock"),
  grab(multiweek, /function toggleProgramDayLock\([\s\S]*?\n\}/, "toggleProgramDayLock"),
  grab(multiweek, /function toggleProgramWeekLock\([\s\S]*?\n\}/, "toggleProgramWeekLock"),
].join("\n");

const api = new Function(`
  let currentProgram = null, toasts = [], renders = 0;
  const showToast = (m) => { toasts.push(m); };
  const renderProgram = () => { renders += 1; };
  ${lifted}
  return {
    set program(v){ currentProgram = v; }, get program(){ return currentProgram; },
    get toasts(){ return toasts; }, get renders(){ return renders; }, reset(){ toasts.length = 0; },
    programDayIsLocked, programExerciseIsLocked, programBlockIsLocked, programWeekIsLocked, programLockedCount,
    programWeekIndexesForScope, programExerciseTargets, programScopeImpact, programScopeImpactText,
    toggleProgramExerciseLock, toggleProgramBlockLock, toggleProgramDayLock, toggleProgramWeekLock,
  };`)();

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(70) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

const ex = (name, locked) => ({ name, zone:"rack", pattern:"squat", rx:{ sets:"3", reps:"8" }, ...(locked ? { locked:true } : {}) });
const day = (name) => ({ name, session:{ spec:{ goal:"strength" }, prescription:{}, blocks:[
  { key:"strength", title:"Main", rx:{ sets:"3", reps:"8" }, items:[ex("Back squat"), ex("Row")], groups:[] },
  { key:"accessory", title:"Accessory", rx:{ sets:"3", reps:"12" }, items:[ex("Curl")], groups:[] },
] } });
const prog = (weeks) => ({ id:"p1", weeks:Array.from({ length:weeks }, (_,i) => ({ number:i + 1, phase:{ name:"W" + (i + 1) }, days:[day("Day 1"), day("Day 2")] })) });
const dayAt = (w, d) => api.program.weeks[w].days[d];
const exAt = (w, d, b, e) => dayAt(w, d).session.blocks[b].items[e];

/* ---------- the predicates read upward ---------- */
{
  api.program = prog(3);
  t("nothing is locked to begin with", api.programDayIsLocked(dayAt(0,0)), false);
  dayAt(0,0).locked = true;
  t("a locked workout locks its exercises", api.programExerciseIsLocked(dayAt(0,0), exAt(0,0,0,0)), true);
  t("and its phases", api.programBlockIsLocked(dayAt(0,0), dayAt(0,0).session.blocks[0]), true);
  dayAt(0,0).locked = false;
  exAt(0,0,0,0).locked = true;
  t("one locked exercise does not lock its phase", api.programBlockIsLocked(dayAt(0,0), dayAt(0,0).session.blocks[0]), false);
  exAt(0,0,0,1).locked = true;
  t("every exercise locked means the phase is locked", api.programBlockIsLocked(dayAt(0,0), dayAt(0,0).session.blocks[0]), true);
  t("a week is locked only when every workout in it is", api.programWeekIsLocked(api.program.weeks[0]), false);
  api.program.weeks[0].days.forEach((d) => { d.locked = true; });
  t("and then it is", api.programWeekIsLocked(api.program.weeks[0]), true);
  t("an empty phase is not silently locked", api.programBlockIsLocked(dayAt(1,0), { items:[] }), false);
}
/* ---------- the toggles ---------- */
{
  api.program = prog(3); api.reset();
  t("locking one exercise works", api.toggleProgramExerciseLock(0,0,0,0), true);
  t("and it is locked", exAt(0,0,0,0).locked, true);
  t("and he is told what it means", /regeneration will leave it alone/.test(api.toasts.join(" ")), true);
  api.toggleProgramExerciseLock(0,0,0,0);
  t("toggling again unlocks it", Boolean(exAt(0,0,0,0).locked), false);
  api.toggleProgramBlockLock(0,0,0);
  t("locking a phase locks each of its exercises",
    dayAt(0,0).session.blocks[0].items.map((e) => Boolean(e.locked)), [true,true]);
  t("and leaves the other phase alone", Boolean(exAt(0,0,1,0).locked), false);
  api.toggleProgramBlockLock(0,0,0);
  t("unlocking a phase unlocks each of its exercises",
    dayAt(0,0).session.blocks[0].items.map((e) => Boolean(e.locked)), [false,false]);
  api.toggleProgramDayLock(0,0);
  t("locking a workout sets the flag on the workout", dayAt(0,0).locked, true);
  api.reset();
  t("and a single exercise cannot then be toggled under it", api.toggleProgramExerciseLock(0,0,0,0), false);
  t("the refusal explains the order", /whole workout is locked/.test(api.toasts.join(" ")), true);
  api.toggleProgramWeekLock(1);
  t("locking a week locks every workout in it",
    api.program.weeks[1].days.map((d) => Boolean(d.locked)), [true,true]);
  t("and only that week", Boolean(dayAt(2,0).locked), false);
  t("locking never touches approval", api.program.approval, undefined);
}
/* ---------- a lock keeps a sweep out of other weeks, never out of the one he is in ---------- */
{
  api.program = prog(4); api.reset();
  t("with nothing locked an all-weeks sweep reaches every week",
    api.programWeekIndexesForScope(0,"all",0), [0,1,2,3]);
  dayAt(2,0).locked = true;
  t("a locked workout is skipped", api.programWeekIndexesForScope(0,"all",0), [0,1,3]);
  t("the other program day in that week is untouched", api.programWeekIndexesForScope(0,"all",1), [0,1,2,3]);
  dayAt(0,0).locked = true;
  t("the week he is looking at is never filtered out of his own edit",
    api.programWeekIndexesForScope(0,"all",0), [0,1,3]);
  t("future still means after this one", api.programWeekIndexesForScope(1,"future",0), [3]);
  t("single is still just this one", api.programWeekIndexesForScope(2,"single",0), [2]);
  t("with no day index given nothing is filtered", api.programWeekIndexesForScope(0,"all"), [0,1,2,3]);
}
/* ---------- a locked exercise is skipped by a scoped exercise edit ---------- */
{
  api.program = prog(3); api.reset();
  const context = { weekIndex:0, dayIndex:0, blockIndex:0, ei:0, block:dayAt(0,0).session.blocks[0] };
  t("an all-weeks prescription edit reaches all three",
    api.programExerciseTargets(context,"all").map((r) => r.weekIndex), [0,1,2]);
  exAt(1,0,0,0).locked = true;
  t("a locked exercise in another week is left alone",
    api.programExerciseTargets(context,"all").map((r) => r.weekIndex), [0,2]);
  exAt(0,0,0,0).locked = true;
  t("the one he clicked is still edited even when locked",
    api.programExerciseTargets(context,"all").map((r) => r.weekIndex), [0,2]);
}
/* ---------- the preview says what will happen before he clicks ---------- */
{
  api.program = prog(4); api.reset();
  const context = { weekIndex:0, dayIndex:0, blockIndex:0, ei:0, block:dayAt(0,0).session.blocks[0] };
  t("a four-week program, nothing locked", api.programScopeImpact(context,"all","exercise").count, 4);
  t("and it names the weeks", api.programScopeImpact(context,"all","exercise").touched, ["Week 1","Week 2","Week 3","Week 4"]);
  exAt(2,0,0,0).locked = true;
  const impact = api.programScopeImpact(context,"all","exercise");
  t("a locked exercise shows up as skipped, not as missing", [impact.count, impact.locked, impact.missing], [3, ["Week 3"], []]);
  t("the sentence he reads says both numbers",
    api.programScopeImpactText(context,"all","exercise"),
    "Changes 3 workouts: Week 1, Week 2, Week 4 · Week 3 locked, left alone");
  t("single scope reads as one workout",
    api.programScopeImpactText(context,"single","exercise"), "Changes 1 workout: Week 1");
  dayAt(3,0).locked = true;
  t("a locked workout is counted too",
    api.programScopeImpact(context,"all","exercise").locked, ["Week 3","Week 4"]);
  t("a day-level edit uses the same funnel",
    api.programScopeImpact({ weekIndex:0, dayIndex:0 },"all","day").count, 3);
  t("a context with no week index renders nothing rather than guessing",
    api.programScopeImpactText({ dayIndex:0 },"all","day"), "");
}
/* ---------- an exercise missing from a week is reported as missing, not as locked ---------- */
{
  api.program = prog(3); api.reset();
  const context = { weekIndex:0, dayIndex:0, blockIndex:0, ei:0, block:dayAt(0,0).session.blocks[0] };
  dayAt(2,0).session.blocks[0].items = [ex("Front squat")];
  const impact = api.programScopeImpact(context,"all","exercise");
  t("a week that does not have the exercise is reported as missing", [impact.count, impact.locked, impact.missing], [2, [], ["Week 3"]]);
  t("and the sentence says so", /not in Week 3/.test(api.programScopeImpactText(context,"all","exercise")), true);
}
/* ---------- the counter the toolbar shows ---------- */
{
  api.program = prog(3); api.reset();
  t("nothing locked reads as nothing", api.programLockedCount(api.program), { days:0, exercises:0 });
  exAt(0,0,0,0).locked = true; exAt(1,1,1,0).locked = true;
  t("two locked exercises", api.programLockedCount(api.program), { days:0, exercises:2 });
  dayAt(0,0).locked = true;
  t("a locked workout is counted once, not per exercise", api.programLockedCount(api.program), { days:1, exercises:1 });
}
/* ---------- the enforcement points exist where they are claimed ---------- */
t("accessory rotation skips a locked exercise",
  /if \(exercise && exercise\.locked\) return;/.test(multiweek), true);
t("regeneration preserves a locked exercise and a lock outranks a removal",
  /exercise\.locked \|\| exercise\.baselineRequired[\s\S]{0,220}exercise\.locked \|\| !programReworkMatchesAny\(exercise,state\.exclude\)/.test(multiweek), true);
t("a locked workout is skipped by a regeneration sweep",
  /if \(programDayIsLocked\(day\)\) \{ skippedLocked\.push/.test(multiweek), true);
t("a locked workout survives a week paste",
  /if \(programDayIsLocked\(existing\)\) \{ lockedDays\.push/.test(multiweek), true);
t("every scoped sweep passes the day index so one function enforces the day lock",
  (rendering + multiweek).split("programWeekIndexesForScope(context.weekIndex,scope,context.dayIndex)").length - 1, 6);
t("no sweep is left calling the two-argument form",
  /programWeekIndexesForScope\(context\.weekIndex,scope\)[^,]/.test(rendering + multiweek), false);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
