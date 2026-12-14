/* The phone behaviour the big calendars share. These were the two reasons the calendar
   felt broken on a phone: a touch on empty space opened the editor, and a touch on an
   event started a drag and blocked scrolling. */
const fs = require("fs"), path = require("path"), assert = require("assert");
const src = fs.readFileSync(path.join(__dirname, "action-calendar.js"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "../../styles.css"), "utf8");
const fn = (name) => { const i = src.indexOf("function " + name); return src.slice(i, src.indexOf("\n}", i)); };
let passed = 0, failed = 0;
const check = (name, f) => { try { f(); passed += 1; console.log("  PASS  " + name); } catch (e) { failed += 1; console.log("  FAIL  " + name + "\n          " + e.message); } };

check("touching empty space does not open the editor", () => assert.ok(!/openCalendarSlotCreator/.test(fn("calendarPointerDown"))));
check("a still tap on empty space does", () => assert.ok(/openCalendarSlotCreator/.test(fn("calendarPointerUp"))));
check("moving the finger first makes it a scroll", () => assert.ok(/CALENDAR_TAP_SLOP_PX[\s\S]*calendarClearPress\(\)/.test(fn("calendarPointerMove"))));
check("a finger needs a long press to pick an event up", () => {
  const down = fn("calendarPointerDown");
  assert.ok(/setTimeout\([\s\S]*CALENDAR_LONG_PRESS_MS/.test(down));
  assert.ok(/pointerType === "mouse"[\s\S]*calendarStartDrag/.test(down), "a mouse still drags at once");
});
check("events no longer block scrolling", () => {
  const rule = (css.match(/\.calendar-slot\{[^}]*touch-action:[^;}]*/g) || []).pop();
  assert.ok(/touch-action:auto/.test(rule), "last .calendar-slot touch-action rule: " + rule);
});
check("scroll is blocked only while something is lifted", () => assert.ok(/if \(calendarDrag\) touchEvent\.preventDefault\(\)/.test(src)));
check("one tap opens one dialog", () => {
  assert.ok(!/bindDataHandlers\(out,"\[data-calendar-open\]"/.test(src), "the second click handler is back");
  assert.ok(/addEventListener\("click", calendarSlotClick\)/.test(src));
});
check("finishing a drag does not also open the event", () => assert.ok(/calendarSuppressClickUntil = Date\.now\(\)/.test(fn("calendarPointerUp")) && /Date\.now\(\) < calendarSuppressClickUntil/.test(fn("calendarSlotClick"))));
check("today's column has a now line", () => assert.ok(/class="calendar-now"/.test(fn("calendarDayColumnHtml"))));
check("it opens near the current time, not at 5am", () => assert.ok(/calendarNowMinutes\(\) - 60/.test(fn("calendarAfterRender"))));
check("there is a Today button", () => assert.ok(/calendar-today-btn[^>]*setCoachCalendarAnchor\(calendarDateKey\(new Date\(\)\)\)/.test(src)));

const swipe = new Function(fn("calendarSwipeDirection") + "\n}\nreturn calendarSwipeDirection;")();
check("swipe left goes forward, right goes back", () => assert.deepStrictEqual([swipe(-120, 10, 300), swipe(120, 10, 300)], [1, -1]));
check("a mostly vertical scroll is not a swipe", () => assert.strictEqual(swipe(-70, 60, 300), 0));
check("a short or slow drag is not a swipe", () => assert.deepStrictEqual([swipe(-40, 0, 200), swipe(-150, 0, 1200)], [0, 0]));

const clash = new Function("externalCalendarEvents", "calendarMinutes",
  fn("calendarExternalClashes") + "\n}\nreturn calendarExternalClashes;")(
  () => [{ date: "2026-12-15", startTime: "09:00", endTime: "10:15", title: "Lecture" }, { date: "2026-12-15", startTime: "", title: "Trip" }],
  (t) => t ? Number(t.split(":")[0]) * 60 + Number(t.split(":")[1]) : null);
check("booking over a lecture is flagged", () => assert.deepStrictEqual(clash("2026-12-15", "09:30", "10:30").map((e) => e.title), ["Lecture"]));
check("back-to-back is not a clash", () => assert.strictEqual(clash("2026-12-15", "10:15", "11:00").length, 0));
check("an all-day item never clashes with a time", () => assert.strictEqual(clash("2026-12-15", "06:00", "07:00").length, 0));

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
