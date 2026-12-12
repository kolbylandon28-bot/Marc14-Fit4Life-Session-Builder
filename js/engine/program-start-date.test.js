/* Run: node js/engine/program-start-date.test.js

   Two things, both from a live client on 2026-12-11.

   1. A programme assigned mid-week landed on days that had already gone. He built a
      3-week Mon/Tue/Thu/Sat programme on a FRIDAY and week 1 kept that week's Monday, so
      Monday, Tuesday and Thursday were published into the past and showed as missed
      workouts before she had seen any of them.

   2. Nothing let him choose when a programme starts, and the automatic answer was wrong.
      His rule: she starts on her next training day that has not happened yet. Today is a
      Friday and she trains Mon/Tue/Thu/Sat, so she starts TOMORROW -- not next Monday, and
      not the next occurrence of her first training day. Waiting for Monday throws away a
      day she could train.

   Starting partway through a week does not rotate the programme. Every day keeps the
   weekday he gave it, because he chose those muscles for those days with recovery spacing
   in mind. So the days left in that week come across as LEAD-IN days -- copies of week 1's
   same weekday, sitting in front -- and week 1 itself then runs complete from the following
   Monday. His case: one lead-in Saturday, then three full weeks. */

const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const multi = fs.readFileSync(path.join(root, "js", "engine", "multiweek-programs.js"), "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(70) + (ok ? "" : "\n         got  " + JSON.stringify(got) + "\n        want  " + JSON.stringify(want)));
};
const body = (src, name) => {
  const found = new RegExp("(^|\\n)function\\s+" + name + "\\s*\\(").exec(src);
  if (!found) throw new Error("gone from the source: " + name);
  const start = found.index + found[1].length;
  let depth = 0, i = src.indexOf("{", start);
  for (; i < src.length; i++) { if (src[i] === "{") depth++; else if (src[i] === "}") { depth--; if (!depth) break; } }
  return src.slice(start, i + 1);
};

const calendarDateKey = (value) => {
  const date = value instanceof Date ? value : new Date(value);
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
};
const PURE = ["programWeekdayOf", "programSortedTrainingDays", "programDefaultStartDate",
  "programStartChoice", "scheduledDateForProgram", "programFirstWorkoutDate", "programScheduleBase"];
const capSource = /const LEAD_IN_MAX = (\d+);/.exec(multi);
if (!capSource) throw new Error("LEAD_IN_MAX was renamed or moved");
const LEAD_IN_MAX = Number(capSource[1]);
const api = new Function("calendarDateKey", "const LEAD_IN_MAX = " + LEAD_IN_MAX + ";\n"
  + PURE.map((name) => body(multi, name)).join("\n")
  + "\nreturn { " + PURE.join(", ") + " };")(calendarDateKey);

const HERS = [1, 2, 4, 6];                      // Mon / Tue / Thu / Sat, his cousin's week
const day = (key) => new Date(key + "T12:00:00");
const startsFrom = (days, from) => api.programDefaultStartDate(days, day(from));
const choice = (days, key) => api.programStartChoice(days, key);
const week1Of = (days, key) => api.programFirstWorkoutDate(choice(days, key).base, days);

/* ---------- 1. the default is her next training day ---------- */

t("the Friday it happened on: she starts tomorrow, not next Monday",
  startsFrom(HERS, "2026-12-11"), "2026-12-12");
t("and that Saturday is a day she actually trains",
  HERS.includes(api.programWeekdayOf(day(startsFrom(HERS, "2026-12-11")))), true);

[["2026-12-07", "2026-12-07"],   // Monday: she trains today, so today
 ["2026-12-08", "2026-12-08"],   // Tuesday: also a training day
 ["2026-12-09", "2026-12-10"],   // Wednesday is not, so Thursday
 ["2026-12-10", "2026-12-10"],
 ["2026-12-11", "2026-12-12"],   // Friday is not, so Saturday
 ["2026-12-12", "2026-12-12"],
 ["2026-12-13", "2026-12-14"]].forEach(([from, want]) => {
  t("built on " + from + ", she starts " + want, startsFrom(HERS, from), want);
});
t("a Sunday does not walk backwards into last week",
  startsFrom(HERS, "2026-12-13") > "2026-12-13", true);
t("the default never lands on a day already past",
  ["2026-12-07","2026-12-08","2026-12-09","2026-12-10","2026-12-11","2026-12-12","2026-12-13"]
    .filter((from) => startsFrom(HERS, from) < from), []);
t("a client who trains once a week waits for that day",
  startsFrom([3], "2026-12-11"), "2026-12-16");
t("and a client who trains every day starts today",
  startsFrom([1,2,3,4,5,6,7], "2026-12-11"), "2026-12-11");
t("no training days at all still returns a date",
  typeof startsFrom([], "2026-12-11"), "string");

/* the bug that started it: the old rule tested the LAST training day of the week */
const oldRule = (days, from) => {
  const origin = day(from), weekday = origin.getDay(), monday = new Date(origin);
  monday.setHours(12, 0, 0, 0);
  monday.setDate(origin.getDate() - (weekday === 0 ? 6 : weekday - 1));
  const latest = new Date(monday); latest.setDate(monday.getDate() + Math.max.apply(null, days) - 1);
  const floor = new Date(origin); floor.setHours(0, 0, 0, 0);
  if (latest < floor) monday.setDate(monday.getDate() + 7);
  return api.programFirstWorkoutDate(monday, days);
};
t("the old rule really did publish his cousin's week into the past",
  oldRule(HERS, "2026-12-11"), "2026-12-07");
t("and three of her four days were already gone when it did",
  HERS.filter((weekday) => {
    const d = day("2026-12-07"); d.setDate(d.getDate() + weekday - 1);
    return calendarDateKey(d) < "2026-12-11";
  }).length, 3);

/* ---------- 2. her weekdays never move ---------- */

t("starting on a Saturday does not make Saturday day 1",
  choice(HERS, "2026-12-12").leadIn, [6]);
t("week 1 begins on the Monday after it, complete",
  week1Of(HERS, "2026-12-12"), "2026-12-14");
t("and week 1 still runs on her own four days",
  HERS.map((weekday) => api.scheduledDateForProgram(choice(HERS, "2026-12-12").base, 1, weekday)),
  ["2026-12-14", "2026-12-15", "2026-12-17", "2026-12-19"]);
t("starting on her first training day needs no lead-in at all",
  choice(HERS, "2026-12-14").leadIn, []);
t("...and week 1 starts that very day", week1Of(HERS, "2026-12-14"), "2026-12-14");
t("a date she does not train on starts her on the next day she does",
  choice(HERS, "2026-12-30").leadIn, [4, 6]);

/* ---------- the cap: two days in front, never more ---------- */
/* Three left is a training week in disguise -- she would train three times before week 1
   began, which is the bookkeeping this feature exists to remove. The cliff at three is
   deliberate: taking the last two of three would silently drop the first, which cannot be
   explained to a trainer. The picker means the default only has to be the explainable one. */

t("the cap is two", LEAD_IN_MAX, 2);
t("one day left gives one lead-in", choice(HERS, "2026-12-12").leadIn.length, 1);
t("two days left give two", choice(HERS, "2026-12-10").leadIn, [4, 6]);
t("three days left give none at all", choice(HERS, "2026-12-15").leadIn, []);
t("...and week 1 then takes the following week whole",
  week1Of(HERS, "2026-12-15"), "2026-12-21");
t("...and he is told how many were left, so the silence is explained",
  choice(HERS, "2026-12-15").capped, 3);
t("a start that is not capped reports nothing to explain",
  choice(HERS, "2026-12-12").capped, 0);
t("four days left give none either",
  choice([1, 2, 4, 6], "2026-12-06").leadIn.length <= LEAD_IN_MAX, true);

/* The regression risk the cap introduces: a week where NOTHING has passed must still be
   week 1 itself, not a week of lead-ins. */
t("nothing passed yet: week 1 owns this week rather than leading into it",
  choice(HERS, "2026-12-14").leadIn, []);
t("...and week 1 is that very week, not the next one",
  week1Of(HERS, "2026-12-14"), "2026-12-14");
t("...and it is not reported as capped, because nothing was suppressed",
  choice(HERS, "2026-12-14").capped, 0);
t("a five-day client starting on her first day still owns the week",
  week1Of([1, 2, 3, 4, 5], "2026-12-14"), "2026-12-14");
t("...but starting on her second day waits, with no lead-ins, since four are left",
  [choice([1, 2, 3, 4, 5], "2026-12-15").leadIn, week1Of([1, 2, 3, 4, 5], "2026-12-15")],
  [[], "2026-12-21"]);
t("every lead-in day is one she actually trains on",
  ["2026-12-10", "2026-12-12", "2026-12-30"]
    .flatMap((key) => choice(HERS, key).leadIn).filter((weekday) => !HERS.includes(weekday)), []);
t("a Sunday start is already the end of its week, so week 1 begins next day",
  week1Of(HERS, "2026-12-13"), "2026-12-14");
t("a midweek schedule keeps its own first day",
  choice([3, 5], "2026-12-14").leadIn, []);
t("...and only sheds days once its first day has gone",
  choice([3, 5], "2026-12-17").leadIn, [5]);

/* ---------- 3. he can start it whenever he likes ---------- */

t("a date two weeks out is honoured", week1Of(HERS, "2026-12-28"), "2026-12-28");
t("...with nothing in front of it", choice(HERS, "2026-12-28").leadIn, []);
t("a date three months out is honoured too", week1Of(HERS, "2027-03-01"), "2027-03-01");
t("week 2 is exactly seven days after week 1",
  api.scheduledDateForProgram(choice(HERS, "2026-12-28").base, 2, 1), "2027-01-04");

/* ---------- 4. the control and the apply path ---------- */

const applyBody = body(multi, "applyProgramScheduleStart");
t("a start date in the past is refused outright", /if \(picked < today\) \{ showToast/.test(applyBody), true);
t("he sees what moves before anything is re-dated", /window\.confirm\(warning\)/.test(applyBody), true);
t("the confirm names the lead-in days by workout name",
  /leadIn\.map\(\(entry\) => entry\.day\.name\)\.join\(", "\)/.test(applyBody), true);
t("...and the date week 1 itself begins", /Week 1 itself then begins "\s*\+\s*programReadableDate\(week1\)/.test(applyBody), true);
t("...and how many pending workouts will move", /pending workout/.test(applyBody), true);
t("...and that started or finished work keeps its date", /keep their original dates/.test(applyBody), true);
t("the date he picked is what gets stored", /currentProgram\.startsOn = picked;/.test(applyBody), true);
t("the week-1 anchor is derived from it, not typed twice",
  /currentProgram\.scheduleStart = calendarDateKey\(choice\.base\);/.test(applyBody), true);
t("only weeks already assigned are re-assigned", /if \(impact\.weeks\.length\) \{/.test(applyBody), true);

const ctrl = body(multi, "programScheduleControlHtml");
t("the picker is offered wherever he assigns the program",
  /const scheduleControl = \(p\.weeks && p\.weeks\.length\) \? programScheduleControlHtml\(p\) : '';/.test(multi), true);
t("...and before approval too, so he can set the date while building",
  /const scheduleControl = approved \?/.test(multi), false);
t("the cap is explained where he picks the date", /training days are left this week/.test(ctrl), true);
t("capped is always a number, never undefined, whatever date it is handed",
  ["2026-12-07","2026-12-08","2026-12-09","2026-12-10","2026-12-11","2026-12-12","2026-12-13","2026-12-14"]
    .filter((key) => typeof choice(HERS, key).capped !== "number"), []);
t("it is a primary button, not a quiet one", /class="small-btn primary" onclick="applyProgramScheduleStart\(\)"/.test(ctrl), true);
t("it shows the date in force", /programReadableDate\(starts\)/.test(ctrl), true);
t("it says when days are sitting in front and when week 1 begins",
  /lead-in day/.test(ctrl) && /week 1 from/.test(ctrl), true);
t("it cannot offer a past date", /min="' \+ escapeHtml\(today\) \+ '"/.test(ctrl), true);
t("a start already in the past is called out", /This program starts in the past/.test(ctrl), true);
t("timezone drift is dodged on every date these parse",
  (body(multi, "programStartChoice").match(/T12:00:00/g) || []).length >= 1
  && (body(multi, "programStartKeyFor").match(/T12:00:00/g) || []).length >= 1, true);

/* ---------- 5. lead-ins cannot be mistaken for week 1 ---------- */

const assign = body(multi, "assignProgramWeeks");
t("a lead-in is published on week 0", /programWeek:0,programDay:entry\.dayIndex \+ 1/.test(assign), true);
t("and is flagged as one", /status:"assigned",leadIn:true/.test(assign), true);
t("the obsolete sweep leaves week 0 alone", /selectedWeek && Number\(item\.programWeek\) > 0 &&/.test(assign), true);
t("lead-ins are rebuilt whenever week 1 is",
  /if \(weekNumbers\.includes\(1\) \|\| weekNumbers\.includes\(0\)\) \{/.test(assign), true);
t("a lead-in she has already started is not rebuilt under her",
  (assign.match(/\["in_progress","completed","reviewed"\]\.includes\(assignmentStatus/g) || []).length >= 2, true);
t("a rest day is never copied forward as a lead-in",
  /if \(!day \|\| programDayIsRest\(day\)\) return null;/.test(body(multi, "programLeadInPlan")), true);
t("a lead-in re-syncs from week 1 when the program is edited",
  /Number\(assignment\.programWeek\) === 0 \? 1 : Number\(assignment\.programWeek\)/.test(body(multi, "syncApprovedProgramToAssignments")), true);
t("...and keeps its own phase label rather than week 1's",
  /assignment\.leadIn \? "Lead-in"/.test(body(multi, "syncApprovedProgramToAssignments")), true);

const other = fs.readFileSync(path.join(root, "js", "app", "program-app.js"), "utf8");
t("the week-1 review gate counts week 1 only, so a lead-in cannot satisfy it",
  /item\.programId === program\.id && Number\(item\.programWeek\) === 1/.test(other), true);
const track = fs.readFileSync(path.join(root, "js", "trainer", "client-phase-track.js"), "utf8");
t("phase progression skips a falsy programWeek, so a lead-in carries none",
  /if \(!item\.scheduledDate \|\| !item\.programWeek\) return;/.test(track), true);

/* The 48-hour same-muscle check needs nothing new. It already wraps around the week with
   min(raw, 7-raw), and a lead-in is a copy of the SAME weekday, so the only adjacency it
   creates -- its own weekday against week 1's days -- is the pair the week template
   already evaluates. */
t("the rest check already wraps around the week",
  /const raw = Math\.abs\(other - own\), gap = Math\.min\(raw,7 - raw\);/.test(body(multi, "programRestWarnings")), true);

/* ---------- 6. the whole thing, actually run ---------- */
/* Everything above reads the source. This BOOTS assignProgramWeeks with stubs and plays
   out his week: build on Friday 11 Dec for a Mon/Tue/Thu/Sat client, assign, then move the
   start and re-assign with one workout already completed. */

const STORE = { rows: [] };
const env = {
  loadProfiles: () => [{ id: "p1", name: "Casey", trainingDays: HERS }],
  clientMatches: () => true,
  unresolvedClientSafetyHold: () => false,
  clientHealthScreeningHold: () => null,
  programDayIsRest: (d) => Boolean(d.rest),
  sessionSafetyConflictsForProfile: () => [],
  inferredTrainingDays: (profile) => profile.trainingDays,
  loadAssignedWorkouts: () => JSON.parse(JSON.stringify(STORE.rows)),
  writeAssignedWorkouts: (rows) => { STORE.rows = JSON.parse(JSON.stringify(rows)); return true; },
  assignmentStatus: (item) => item.status === "assigned" ? "assigned" : item.status,
  assignSessionIds: () => {},
  programAssignmentFailure: (msg) => { throw new Error("assign refused: " + msg); },
  programTrainingDaysFor: () => HERS,
  calendarDateKey,
};
const keys = Object.keys(env);
const NEEDED = ["programWeekdayOf", "programSortedTrainingDays", "programStartChoice",
  "programDefaultStartDate", "programFirstWorkoutDate", "scheduledDateForProgram",
  "programScheduleBase", "programStartKeyFor", "programLeadInPlan", "assignProgramWeeks"];
const runAssign = new Function(...keys, "let programAssignmentNotice = '';\nconst LEAD_IN_MAX = " + LEAD_IN_MAX + ";\n"
  + NEEDED.map((name) => body(multi, name)).join("\n") + "\nreturn assignProgramWeeks;")(...keys.map((k) => env[k]));

const mkWeek = (n) => ({ number: n, phase: { name: "Base" }, days: [
  { name: "Lower", session: { spec: {} } }, { name: "Upper", session: { spec: {} } },
  { name: "Push", session: { spec: {} } }, { name: "Conditioning", session: { spec: {} } }] });
const program = { id: "prog1", profileId: "p1", setup: { client: "Casey", days: 4 },
  startsOn: "2026-12-12", scheduleStart: calendarDateKey(choice(HERS, "2026-12-12").base),
  weeks: [mkWeek(1), mkWeek(2), mkWeek(3)] };

const rowsFor = () => STORE.rows.filter((r) => r.programId === "prog1")
  .sort((a, b) => a.programWeek - b.programWeek || a.programDay - b.programDay);

runAssign(program, [1, 2, 3]);
const leadRows = rowsFor().filter((r) => r.leadIn);
t("twelve programme days plus one lead-in went out", STORE.rows.length, 13);
t("the lead-in is the Saturday she can still train", leadRows.map((r) => r.scheduledDate), ["2026-12-12"]);
t("it is a copy of week 1's Saturday, not of day 1", leadRows[0].programDayName, "Conditioning");
t("it sits on week 0 so it can never be week 1 day 4", leadRows[0].programWeek, 0);
t("it carries the day index of the weekday it copies", leadRows[0].programDay, 4);
t("it is labelled as a lead-in rather than borrowing week 1's phase", leadRows[0].phaseName, "Lead-in");
t("week 1 is complete and begins the Monday after",
  rowsFor().filter((r) => r.programWeek === 1).map((r) => r.scheduledDate),
  ["2026-12-14", "2026-12-15", "2026-12-17", "2026-12-19"]);
t("nothing at all is scheduled before the day he started her on",
  STORE.rows.filter((r) => r.scheduledDate < "2026-12-12").length, 0);
t("she gets three full weeks, not a first week with one workout in it",
  [1, 2, 3].map((n) => rowsFor().filter((r) => r.programWeek === n).length), [4, 4, 4]);

/* she does the lead-in, then he pushes the whole thing two weeks out */
const leadId = leadRows[0].id, pendingId = rowsFor().find((r) => r.programWeek === 2 && r.programDay === 1).id;
STORE.rows.find((r) => r.id === leadId).status = "completed";
program.startsOn = "2026-12-28";
program.scheduleStart = calendarDateKey(choice(HERS, "2026-12-28").base);
runAssign(program, [0, 1, 2, 3]);

t("the lead-in she already finished is left exactly where it was",
  STORE.rows.find((r) => r.id === leadId).scheduledDate, "2026-12-12");
t("...and is still marked completed", STORE.rows.find((r) => r.id === leadId).status, "completed");
t("every pending workout moved to the new start",
  rowsFor().filter((r) => r.programWeek === 1).map((r) => r.scheduledDate),
  ["2026-12-28", "2026-12-29", "2026-12-31", "2027-01-02"]);
t("a pending row kept its id rather than being replaced",
  STORE.rows.find((r) => r.id === pendingId).scheduledDate, "2027-01-04");
t("no new lead-in was invented, because the new start is her first training day",
  rowsFor().filter((r) => r.leadIn && r.status === "assigned").length, 0);
t("no pending row is stranded behind the new start",
  STORE.rows.filter((r) => r.status === "assigned" && r.scheduledDate < "2026-12-28").length, 0);

/* a Tuesday start: three days left, so the cap suppresses them entirely and week 1 simply
   takes the following week. Nothing is published in front at all. */
STORE.rows = [];
program.startsOn = "2026-12-15";
program.scheduleStart = calendarDateKey(choice(HERS, "2026-12-15").base);
runAssign(program, [1, 2, 3]);
t("a Tuesday start publishes no lead-in days, because three is a week in disguise",
  rowsFor().filter((r) => r.leadIn).length, 0);
t("...and nothing at all is scheduled in that part-week",
  STORE.rows.filter((r) => r.scheduledDate < "2026-12-21").length, 0);
t("...and week 1 runs complete from the Monday after",
  rowsFor().filter((r) => r.programWeek === 1).map((r) => r.scheduledDate),
  ["2026-12-21", "2026-12-22", "2026-12-24", "2026-12-26"]);

/* two days left, which the cap allows: both are published and both copy their own weekday */
STORE.rows = [];
program.startsOn = "2026-12-10";
program.scheduleStart = calendarDateKey(choice(HERS, "2026-12-10").base);
runAssign(program, [1, 2, 3]);
t("a Thursday start puts exactly two days in front",
  rowsFor().filter((r) => r.leadIn).map((r) => r.scheduledDate), ["2026-12-10", "2026-12-12"]);
t("each one copies the week-1 workout for that same weekday",
  rowsFor().filter((r) => r.leadIn).map((r) => r.programDayName), ["Push", "Conditioning"]);
t("and week 1 still runs complete from the Monday after",
  rowsFor().filter((r) => r.programWeek === 1).map((r) => r.scheduledDate),
  ["2026-12-14", "2026-12-15", "2026-12-17", "2026-12-19"]);
t("a lead-in never collides with a week-1 row",
  rowsFor().filter((r) => r.leadIn).filter((lead) =>
    rowsFor().some((other) => !other.leadIn && other.programWeek === 1 && other.programDay === lead.programDay && other.scheduledDate === lead.scheduledDate)), []);

/* a rest day on a lead-in weekday is not copied forward */
STORE.rows = [];
const restProgram = JSON.parse(JSON.stringify(program));
restProgram.weeks[0].days[3] = { name: "Rest / check-in", rest: true, session: null };
restProgram.startsOn = "2026-12-12";
restProgram.scheduleStart = calendarDateKey(choice(HERS, "2026-12-12").base);
runAssign(restProgram, [1]);
t("a rest day is not published as a lead-in workout",
  STORE.rows.filter((r) => r.leadIn).length, 0);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
