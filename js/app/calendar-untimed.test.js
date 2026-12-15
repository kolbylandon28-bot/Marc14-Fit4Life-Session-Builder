/* Untimed workouts: one shared band per grid, labelled, and present on the main calendar. */
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "action-calendar.js"), "utf8");
const fn = (name) => { const i = src.indexOf("function " + name); return src.slice(i, src.indexOf("\n}", i) + 2); };
let passed = 0, failed = 0;
const check = (name, f) => { try { f(); passed += 1; console.log("  PASS  " + name); } catch (e) { failed += 1; console.log("  FAIL  " + name + "\n          " + e.message); } };
const minutes = (t) => t ? Number(t.split(":")[0]) * 60 + Number(t.split(":")[1]) : null;
const slots = new Function("calendarMinutes", "CALENDAR_ALLDAY_MAX", fn("calendarAllDaySlots") + "return calendarAllDaySlots;")(minutes, 3);
const ev = (date, type, startTime) => ({ date, type, startTime: startTime || "" });

check("the band is as tall as the busiest day", () => assert.strictEqual(slots(["a", "b"], [ev("a", "workout"), ev("b", "workout"), ev("b", "workout")], ["workout"]), 2));
check("timed items do not take band space", () => assert.strictEqual(slots(["a"], [ev("a", "workout", "09:00")], ["workout"]), 0));
check("the band never grows past three", () => assert.strictEqual(slots(["a"], Array(9).fill(ev("a", "workout")), ["workout"]), 3));
check("no untimed work, no band", () => assert.strictEqual(slots(["a"], [], ["workout"]), 0));
check("the hour column labels the band instead of leaving 5am beside it", () => assert.ok(/calendar-hours-allday">No time/.test(fn("calendarHourColumnHtml"))));
check("every grid passes the same band height to every day", () => {
  assert.strictEqual((src.match(/allDaySlots:(slots|dayViewSlots|clientWeekSlots)/g) || []).length, 3);
  assert.strictEqual((src.match(/calendarHourColumnHtml\((slots|dayViewSlots|clientWeekSlots)\)/g) || []).length, 3);
});
check("the main calendar includes solo workouts", () => {
  assert.ok(/CALENDAR_MAIN_TYPES = CALENDAR_PLACED_TYPES\.concat\(\["workout"\]\)/.test(src));
  assert.strictEqual((src.match(/types:CALENDAR_MAIN_TYPES/g) || []).length, 2, "day and week views");
});
check("on shared grids each chip says whose workout it is", () => assert.strictEqual((src.match(/showClient:true/g) || []).length, 2));
check("a busy day ends in +N more, not an overflowing column", () => assert.ok(/calendar-allday-more/.test(fn("calendarDayColumnHtml"))));
check("untimed chips open like any other block", () => assert.ok(/closest\("\.calendar-slot, \.calendar-allday\[data-calendar-open\]"\)/.test(fn("calendarSlotClick"))));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
