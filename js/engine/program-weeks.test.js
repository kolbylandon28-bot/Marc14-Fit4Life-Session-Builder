/* Week copy and paste, and the two progressSession defects that had to be fixed before a
   progressed paste was safe. Behavioural: the real engine source is loaded and run, not grepped.
   Spec sections 9, 11 and 17. */
const fs = require("fs"), path = require("path");
const src = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");

/* The functions under test call into the app shell. These stubs stand in for it and are also
   how the test observes what happened - toasts, renders and the assignment store. */
const stubs = `
  let toasts = [], renders = 0, assignmentsStore = [], draftReasons = [];
  const showToast = (m) => { toasts.push(m); };
  const byId = () => ({ disabled:false, hidden:false, value:"", setAttribute(){} });
  const requireTrainerMutation = () => true;
  const loadAssignedWorkouts = () => assignmentsStore;
  const assignmentStatus = (a) => (a && a.status) || "assigned";
  const loadProfiles = () => [];
  const escapeHtml = (v) => String(v == null ? "" : v).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;");
`;
const api = new Function(stubs + src("session-engine.js") + src("multiweek-programs.js") + `
  /* renderProgram is a real function in multiweek-programs.js and paints the DOM. Replaced after
     load so the tests count calls instead of needing a document. */
  ; renderProgram = function(){ renders += 1; };
  return {
    get toasts(){return toasts}, get renders(){return renders},
    set assignments(v){assignmentsStore = v},
    get program(){return currentProgram}, set program(v){currentProgram = v},
    set clipboard(v){programWeekClipboard = v}, get clipboard(){return programWeekClipboard},
    copyProgramWeek, pasteProgramWeek, clearProgramWeekClipboard,
    programBlockHtml, programBlockExercisesHtml, toggleProgramDayLock, toggleProgramExerciseLock,
    programProgressionDelta, programWeekLockReason, programWeekToolbarHtml,
    progressSession, progressRx, preserveBlockGroups, sameRx,
    reset(){ toasts.length = 0; assignmentsStore = []; programWeekClipboard = null; },
  };`)();

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(70) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* ---------- fixtures ---------- */
const ex = (name, rx) => ({ name, zone:"rack", pattern:"squat", rx:rx ? { ...rx } : null });
const BLOCK_RX = { sets:"3", reps:"8", rest:"120s", rir:[2,3], reserve:true, note:"" };
const day = (name) => ({ name, session:{
  spec:{ goal:"strength", client:"Test", minutes:60 },
  prescription:{ ...BLOCK_RX },
  blocks:[
    { key:"warmup", title:"Warm-up", rx:{ sets:"2", reps:"6", rir:[5,6], reserve:true, note:"" },
      items:[ex("Leg swings", { sets:"2", reps:"6", rir:[5,6], reserve:true, note:"" })], groups:[] },
    { key:"strength", title:"Main", rx:{ ...BLOCK_RX },
      items:[ex("Back squat", { ...BLOCK_RX }), ex("Row", { ...BLOCK_RX }), ex("Curl", { ...BLOCK_RX })],
      groups:[{ type:"superset", items:[{ name:"Row" }, { name:"Curl" }], station:"rack" }] },
  ],
}});
const PHASE_1 = { name:"Foundation", setDelta:0, rirShift:0, deload:false };
const PHASE_2 = { name:"Build", setDelta:1, rirShift:-1, deload:false };
const PHASE_3 = { name:"Overload", setDelta:2, rirShift:-2, deload:false };
const PHASE_DELOAD = { name:"Deload", setDelta:-1, rirShift:2, deload:true };
const program = (phases) => ({ id:"p1", weeks:phases.map((phase,i) => ({ number:i + 1, phase, days:[day("Day 1")] })),
  setup:{ minutes:60, days:1 }, approval:{ status:"draft", required:true } });
const main = (prog, week) => prog.weeks[week].days[0].session.blocks[1];

/* ---------- defect 1: a progressed week used to overwrite every per-exercise edit ---------- */
{
  const base = day("Day 1").session;
  base.blocks[1].items[0].rx = { ...BLOCK_RX, sets:"5", reps:"3", note:"coach: heavy triple" };
  const out = api.progressSession(base, PHASE_2);
  t("a prescription the coach set by hand survives a progression",
    out.blocks[1].items[0].rx.reps, "3");
  t("and the progression is applied to it, not thrown away",
    out.blocks[1].items[0].rx.sets, "6");
  t("the coach's own note is still there",
    out.blocks[1].items[0].rx.note, "coach: heavy triple");
  t("an exercise that was only inheriting still inherits the block",
    [out.blocks[1].items[1].rx.sets, out.blocks[1].rx.sets], ["4","4"]);
  t("effort shifts on the edited exercise too",
    out.blocks[1].items[0].rx.rir, [1,2]);
}
/* ---------- defect 2: supersets were flattened on every single generated week ---------- */
{
  const out = api.progressSession(day("Day 1").session, PHASE_2);
  t("the superset survives a progression",
    out.blocks[1].groups.map((g) => g.type), ["straight","superset"]);
  t("its two exercises are still paired, in order",
    out.blocks[1].groups[1].items.map((e) => e.name), ["Row","Curl"]);
  t("the paired exercises are the real items, not stale copies",
    out.blocks[1].groups[1].items[0] === out.blocks[1].items[1], true);
  t("a block with no groups still gets one straight set per exercise",
    out.blocks[0].groups.map((g) => [g.type, g.items.length]), [["straight",1]]);
}
/* ---------- a superset that loses a partner drops to a straight set ---------- */
{
  const block = { key:"strength", rx:{ ...BLOCK_RX }, items:[ex("Row", BLOCK_RX)],
    groups:[{ type:"superset", items:[{ name:"Row" }, { name:"Curl" }], station:"rack" }] };
  api.preserveBlockGroups(block);
  t("a half-empty superset becomes a straight set", block.groups.map((g) => g.type), ["straight"]);
  t("and loses the station label that no longer describes it", block.groups[0].station, undefined);
}
/* ---------- the delta: week1 + (phase2 - phase1) lands where base + phase2 lands ---------- */
{
  const base = day("Day 1").session;
  const direct = api.progressSession(base, PHASE_2);
  const viaDelta = api.progressSession(api.progressSession(base, PHASE_1), api.programProgressionDelta(PHASE_1, PHASE_2));
  t("a progressed paste from week 1 reaches the same sets as generating week 2",
    viaDelta.blocks[1].rx.sets, direct.blocks[1].rx.sets);
  t("and the same effort",
    viaDelta.blocks[1].rx.rir, direct.blocks[1].rx.rir);
  const w2 = api.progressSession(base, PHASE_2);
  const w3direct = api.progressSession(base, PHASE_3);
  const w3delta = api.progressSession(w2, api.programProgressionDelta(PHASE_2, PHASE_3));
  t("the same holds pasting week 2 into week 3", w3delta.blocks[1].rx.sets, w3direct.blocks[1].rx.sets);
  t("including the effort target", w3delta.blocks[1].rx.rir, w3direct.blocks[1].rx.rir);
}
/* ---------- the delta's absolute fields ---------- */
t("a deload target is absolute, so a deload source is not cut twice",
  api.programProgressionDelta(PHASE_DELOAD, PHASE_DELOAD).deload, false);
t("a deload target from a normal week does deload",
  api.programProgressionDelta(PHASE_1, PHASE_DELOAD).deload, true);
t("an absolute effort target passes through and the shift is dropped",
  api.programProgressionDelta({ setDelta:0, rirShift:0 }, { setDelta:1, rirShift:-3, rirTarget:[2,3] }),
  { setDelta:1, rirShift:0, note:"", deload:false, rirTarget:[2,3] });
t("a missing phase is read as no change",
  api.programProgressionDelta(null, null), { setDelta:0, rirShift:0, note:"", deload:false });

/* ---------- copy and paste ---------- */
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2, PHASE_3]);
  api.copyProgramWeek(0);
  t("copying a week puts it on the clipboard", api.clipboard.number, 1);
  t("and says so", /Week 1 copied/.test(api.toasts.join(" ")), true);
  /* The clipboard must be a snapshot. Editing the source week afterwards must not change it. */
  main(api.program, 0).items[0].name = "Front squat";
  t("the clipboard is a snapshot, not a live reference",
    api.clipboard.days[0].session.blocks[1].items[0].name, "Back squat");
}
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2, PHASE_3]);
  main(api.program, 0).items[0].rx = { ...BLOCK_RX, sets:"5", reps:"3" };
  api.copyProgramWeek(0);
  t("an exact paste is accepted", api.pasteProgramWeek(1, "exact"), true);
  t("and the pasted week carries the coach's own numbers unchanged",
    [main(api.program, 1).items[0].rx.sets, main(api.program, 1).items[0].rx.reps], ["5","3"]);
  t("week 2 still knows it is week 2", api.program.weeks[1].number, 2);
  t("and still carries its own phase, not the source week's", api.program.weeks[1].phase.name, "Build");
  t("the program is pushed back to draft", api.program.approval.status, "draft");
  t("and the reason names both weeks",
    /Week 1 into Week 2/.test(api.program.approval.changeReason), true);
}
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2, PHASE_3]);
  main(api.program, 0).items[0].rx = { ...BLOCK_RX, sets:"5", reps:"3" };
  api.copyProgramWeek(0);
  api.pasteProgramWeek(1, "progressed");
  t("a progressed paste keeps the coach's rep scheme",
    main(api.program, 1).items[0].rx.reps, "3");
  t("and adds the week's set progression on top",
    main(api.program, 1).items[0].rx.sets, "6");
  t("and lays the week's effort on top",
    main(api.program, 1).items[0].rx.rir, [1,2]);
  t("the paste is recorded on the session so it is not mistaken for generated work",
    api.program.weeks[1].days[0].session.pastedFrom, { week:1, mode:"progressed" });
}
/* ---------- section 17: finished work is never rewritten ---------- */
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2, PHASE_3]);
  api.assignments = [{ programId:"p1", programWeek:2, programDay:1, status:"completed" }];
  api.copyProgramWeek(0);
  t("a week the client has finished is locked", api.pasteProgramWeek(1, "exact"), false);
  t("and the refusal says why", /already been trained/.test(api.toasts.join(" ")), true);
  t("the locked week is untouched", main(api.program, 1).items.length, 3);
  t("an unstarted week is still open", api.pasteProgramWeek(2, "exact"), true);
}
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2, PHASE_3]);
  api.assignments = [{ programId:"p1", programWeek:2, programDay:1, status:"in_progress" }];
  t("a week in progress is locked too", api.programWeekLockReason(1) !== "", true);
  api.assignments = [{ programId:"p1", programWeek:2, programDay:1, status:"assigned" }];
  t("a week only assigned is not", api.programWeekLockReason(1), "");
  api.assignments = [{ programId:"other", programWeek:2, programDay:1, status:"completed" }];
  t("another program's history does not lock this one", api.programWeekLockReason(1), "");
}
/* ---------- refusals ---------- */
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2]);
  t("pasting with an empty clipboard is refused", api.pasteProgramWeek(1, "exact"), false);
  t("and asks for a copy first", /Copy a week first/.test(api.toasts.join(" ")), true);
  api.copyProgramWeek(0);
  t("pasting a week into itself is refused", api.pasteProgramWeek(0, "exact"), false);
  t("pasting into a week that does not exist is refused", api.pasteProgramWeek(9, "exact"), false);
  api.clearProgramWeekClipboard();
  t("clearing empties the clipboard", api.clipboard, null);
}
/* ---------- a coach's own day name in the target week is not overwritten ---------- */
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2]);
  api.program.weeks[1].days[0].name = "Push B";
  api.program.weeks[1].days[0].renamedByCoach = true;
  api.copyProgramWeek(0);
  api.pasteProgramWeek(1, "exact");
  t("a day the coach renamed keeps its name", api.program.weeks[1].days[0].name, "Push B");
  t("but its contents came from the paste", main(api.program, 1).items.length, 3);
}
/* ---------- the toolbar ---------- */
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2]);
  const empty = api.programWeekToolbarHtml(api.program, 0);
  t("with nothing copied the toolbar offers only copy",
    [/Copy Week 1/.test(empty), /Paste/.test(empty)], [true, false]);
  api.copyProgramWeek(0);
  const onSource = api.programWeekToolbarHtml(api.program, 0);
  t("the week you copied offers no paste into itself", /Paste/.test(onSource), false);
  const onTarget = api.programWeekToolbarHtml(api.program, 1);
  t("another week offers both pastes",
    [/Paste exact into Week 2/.test(onTarget), /Paste with progression/.test(onTarget)], [true, true]);
  api.assignments = [{ programId:"p1", programWeek:2, programDay:1, status:"completed" }];
  const locked = api.programWeekToolbarHtml(api.program, 1);
  t("a trained week shows no paste button at all", /Paste/.test(locked), false);
  t("and is marked as locked", /program-week-tools locked/.test(locked), true);
}
/* ---------- the render paths still render, with and without a lock ---------- */
/* A ReferenceError in one of these takes the whole program view down, and only the browser would
   have found it. These call the real HTML builders. */
{
  api.reset();
  api.program = program([PHASE_1, PHASE_2]);
  const rows = (html) => (html.match(/class="program-ex"/g) || []).length + (html.match(/class="program-ex locked"/g) || []).length;
  const lockedRows = (html) => (html.match(/class="program-ex locked"/g) || []).length;
  const plain = api.programBlockHtml(main(api.program, 0), 0, 0, 1);
  t("a phase renders and offers a lock", [/Lock phase/.test(plain), /focused-program-phase locked/.test(plain)], [true, false]);
  t("each exercise row offers its own lock", (plain.match(/toggleProgramExerciseLock\(/g) || []).length, 3);
  /* The fixture's groups cover Row and Curl but not Back squat, which is exactly the shape that
     used to make an exercise vanish from the card. */
  t("an exercise no group covers is still rendered", rows(plain), 3);
  api.toggleProgramExerciseLock(0, 0, 1, 0);
  const oneLocked = api.programBlockHtml(main(api.program, 0), 0, 0, 1);
  t("a locked exercise row is marked", lockedRows(oneLocked), 1);
  t("and reads Unlock", /Unlock<\/button>/.test(oneLocked), true);
  t("the phase is not locked by one of three", /focused-program-phase locked/.test(oneLocked), false);
  api.toggleProgramDayLock(0, 0);
  const dayLocked = api.programBlockHtml(main(api.program, 0), 0, 0, 1);
  t("a locked workout hides the per-exercise and per-phase lock buttons",
    [/toggleProgramExerciseLock\(/.test(dayLocked), /toggleProgramBlockLock\(/.test(dayLocked)], [false, false]);
  t("but every row still reads as locked", lockedRows(dayLocked), 3);
}
/* ---------- the clipboard does not survive a new program ---------- */
t("generateProgram clears the clipboard",
  /programWeekClipboard = null;\s*\n\s*renderProgram\(\);/.test(src("multiweek-programs.js")), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
