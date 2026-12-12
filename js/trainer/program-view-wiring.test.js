/* trainerProgramTab rendered a client's whole programme and had ZERO callers, which is why the
   owner could not view an ongoing programme. Its day rows were also plain divs. */
const fs = require("fs");
let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed += 1; console.log("  PASS  " + name); }
  else { failed += 1; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}
const read = (p) => fs.readFileSync(__dirname + "/../../" + p, "utf8");
const hub = read("js/trainer/trainer-hub.js"), css = read("styles.css");

/* The programme view belongs in its own Program tab (program-tab-wired.test.js owns that
   routing). It was briefly ALSO called from trainerClientOverviewContent, which rendered the
   whole programme twice on one screen. This pins that there is exactly one caller. */
t("the programme view has exactly one caller",
  (hub.match(/(?<!function )trainerProgramTab\(profile\)/g) || []).length, 1);
t("and that caller is the Program tab, not the overview",
  /trainerSummaryState\.tab === "program"\) content = trainerProgramTab\(profile\)/.test(hub), true);
t("the overview does not render it as well",
  /typeof trainerProgramTab === "function" \? trainerProgramTab\(profile\) : ""/.test(hub), false);
t("and it is still only defined once",
  (hub.match(/^function trainerProgramTab\(/gm) || []).length, 1);

t("a day with an assignment opens the existing calendar editor",
  /onclick="openCalendarEventEditor\(\\'assignment:/.test(hub), true);
t("it passes the day's own date through",
  /\(item\.scheduledDate \|\| ''\)/.test(hub), true);
t("a day with NO assignment stays plain, with no dead handler",
  /const open = item \? ' clickable"/.test(hub) && /: '"';/.test(hub), true);
t("it is reachable by keyboard, not mouse only",
  /role="button" tabindex="0"/.test(hub) && /onkeydown=/.test(hub), true);
t("Enter and Space both activate it",
  /event\.key===\\'Enter\\'\|\|event\.key===\\' \\'/.test(hub), true);
t("and the default scroll on Space is suppressed",
  /event\.preventDefault\(\);this\.click\(\)/.test(hub), true);

t("only a clickable day gets the pointer cursor",
  /\.trainer-program-day\.clickable\{cursor:pointer\}/.test(css), true);
t("and it shows a focus state, not just hover",
  /\.trainer-program-day\.clickable:hover,\.trainer-program-day\.clickable:focus-visible/.test(css), true);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
