/* Run: node js/trainer/program-tab-wired.test.js

   He asked to be able to look at a client's ongoing programme. It was already built:
   trainerProgramTab renders every week, every day, what is assigned, and the version
   history. It had ZERO callers. "program" had been folded into the "workouts" tab as an
   alias at some point and the panel went with it, so the function ran for nobody.

   This pins the wiring, because an alias is exactly the kind of thing that gets folded
   back in during the next tab consolidation. */

const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const hub = fs.readFileSync(path.join(root, "js", "trainer", "trainer-hub.js"), "utf8");
const css = fs.readFileSync(path.join(root, "styles.css"), "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got  " + JSON.stringify(got) + "\n        want  " + JSON.stringify(want)));
};

/* ---------- the panel is reachable ---------- */

t("trainerProgramTab still exists", /function trainerProgramTab\(profile\) \{/.test(hub), true);
const callers = (hub.match(/trainerProgramTab\(profile\)/g) || []).length;
t("and something other than its own definition calls it", callers >= 2, true);
t("the client workspace routes the program tab to it",
  /trainerSummaryState\.tab === "program"\) content = trainerProgramTab\(profile\);/.test(hub), true);

/* ---------- it is a tab, not an alias for another one ---------- */

const normalize = /function normalizeTrainerSummaryTab\(tab\) \{[\s\S]*?\n\}/.exec(hub);
if (!normalize) throw new Error("normalizeTrainerSummaryTab was renamed or moved");
t("program is an allowed tab", /"overview","program","workouts"/.test(normalize[0]), true);
t("and is no longer redirected to workouts", /program:"workouts"/.test(normalize[0]), false);

const tabs = /const tabs = \[(\[[^\n]*?)\];/.exec(hub);
if (!tabs) throw new Error("the client workspace tab list was renamed or moved");
const keys = [...tabs[1].matchAll(/\["([a-z]+)","/g)].map((m) => m[1]);
t("the workspace offers it as a button", keys.includes("program"), true);
t("it sits beside Overview rather than at the end", keys.indexOf("program"), 1);
t("no tab is listed twice", keys.length, new Set(keys).size);
t("every tab the list offers is one normalize accepts",
  keys.filter((key) => !new RegExp('"' + key + '"').test(normalize[0])), []);

/* ---------- a programme day can be opened ---------- */
/* It reaches the calendar's own editor, where rescheduling, follow-up and the audit trail
   already live, rather than a second path that would have to repeat all three. */

const tab = /function trainerProgramTab\(profile\) \{[\s\S]*?\n\}/.exec(hub);
t("a day row carries the clickable class", /trainer-program-day' \+ open/.test(tab[0]), true);
t("an assigned day opens the calendar editor for that assignment",
  /onclick="openCalendarEventEditor\(\\'assignment:' \+ item\.id/.test(tab[0]), true);
t("it is keyboard reachable", /tabindex="0"/.test(tab[0]) && /role="button"/.test(tab[0]), true);
t("Enter and Space activate it the way a click does",
  /event\.key===\\'Enter\\'\|\|event\.key===\\' \\'/.test(tab[0]), true);
t("the style for it was already in the sheet, so this needed no CSS",
  /\.trainer-program-day\.clickable\{cursor:pointer\}/.test(css), true);
t("and it has a visible hover and focus state",
  /\.trainer-program-day\.clickable:hover,\.trainer-program-day\.clickable:focus-visible/.test(css), true);

/* ---------- lead-in days are visible to the trainer ---------- */
/* A lead-in sits on week 0, so it is not in program.weeks and the week loop never draws it.
   He set the start date; he has to be able to see what it produced. */

t("week-0 rows are collected", /programAssignments\.filter\(\(item\) => Number\(item\.programWeek\) === 0\)/.test(tab[0]), true);
t("they are drawn in front of week 1", /leadInBlock \+ schedule/.test(hub), true);
t("the block says how many days are in front",
  /' day' \+ \(leadInRows\.length === 1 \? '' : 's'\) \+ ' before week 1/.test(tab[0]), true);
t("it says where the workout came from", /Copied from week 1/.test(tab[0]), true);
t("a lead-in row opens the same calendar editor as any other day",
  /onclick="openCalendarEventEditor\(\\'assignment:' \+ item\.id/.test(tab[0].split("leadInRows.map")[1] || ""), true);
t("nothing is drawn when there are no lead-in days", /leadInRows\.length \? '<details/.test(tab[0]), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
