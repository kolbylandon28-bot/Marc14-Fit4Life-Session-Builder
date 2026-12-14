/* One convention for "which day is it".  Run: node js/app/date-keys.test.js

   The app used to build YYYY-MM-DD two ways: local date parts, and toISOString().slice(0,10),
   which is the UTC day. Three files used both, so from late afternoon in a western timezone a
   workout could be stamped tomorrow while the calendar looked for today. Local won:
   a trainer's "today" is their local day. These tests keep UTC out and pin the helper. */
const fs = require("fs"), path = require("path");

const JS_ROOT = path.join(__dirname, "..");
const CAL = path.join(__dirname, "action-calendar.js");

let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; console.log("  PASS  " + name); }
  catch (err) { failed++; console.log("  FAIL  " + name + "\n          " + err.message); }
}
function eq(got, want, what) {
  if (got !== want) throw new Error((what || "") + " got " + JSON.stringify(got) + ", want " + JSON.stringify(want));
}

/* The real helper, lifted out of the shipped file rather than retyped, so a rename or a
   rewrite is caught here instead of passing against a stale copy. */
const lift = (src, sig) => { const b = src.slice(src.indexOf(sig)); return b.slice(0, b.indexOf("\n}") + 2); };
const calSrc = fs.readFileSync(CAL, "utf8");
const calendarDateKeySrc = lift(calSrc, "function calendarDateKey(value) {");
if (!calendarDateKeySrc.includes("getFullYear")) throw new Error("could not lift calendarDateKey from action-calendar.js");
const calendarDateKey = new Function("return " + calendarDateKeySrc)();

/* ---------- the regression guard that matters most ---------- */

const sources = [];
(function walk(dir) {
  fs.readdirSync(dir, { withFileTypes: true }).forEach((entry) => {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) { walk(full); return; }
    if (entry.name.endsWith(".js") && !entry.name.endsWith(".test.js")) sources.push(full);
  });
})(JS_ROOT);

// Every way of taking the first ten characters of a UTC timestamp, not just the common one.
const UTC_DAY = /toISOString\(\)\s*\.\s*(?:slice|substring|substr)\(\s*0\s*,\s*10\s*\)|toISOString\(\)\s*\.\s*split\(\s*["'`]T["'`]\s*\)/;

check("the guard is actually reading the app, not an empty list", () => {
  if (sources.length < 25) throw new Error("only found " + sources.length + " source files under js/");
});

check("no UTC date key survives anywhere under js/", () => {
  const offenders = [];
  sources.forEach((file) => {
    fs.readFileSync(file, "utf8").split("\n").forEach((line, i) => {
      if (UTC_DAY.test(line)) offenders.push(path.relative(JS_ROOT, file) + ":" + (i + 1));
    });
  });
  if (offenders.length) {
    throw new Error("a UTC day key came back. Use calendarDateKey(value) instead:\n          " + offenders.join("\n          "));
  }
});

check("calendarDateKey is still where the rest of the app expects it", () => {
  if (!/function calendarDateKey\(value\) \{/.test(calSrc)) throw new Error("calendarDateKey was renamed or moved");
});

/* ---------- the helper itself ---------- */

/* An instant whose UTC day is NOT its local day. Built with a stand-in Date rather than the
   machine clock, so the case is the same on a laptop in Idaho and a server at UTC. */
function stubbedEvening() {
  function D() {}
  D.prototype.getTime = () => 1765517400000;
  D.prototype.getFullYear = () => 2026;   // local: Fri 11 Dec 2026, 23:30
  D.prototype.getMonth = () => 11;
  D.prototype.getDate = () => 11;
  D.prototype.toISOString = () => "2026-12-12T06:30:00.000Z";  // UTC has already rolled over
  return { Date: D, value: new D() };
}

check("late evening: the key is the local day, not the UTC day that already rolled over", () => {
  const stub = stubbedEvening();
  const fn = new Function("Date", "return " + calendarDateKeySrc)(stub.Date);
  eq(fn(stub.value), "2026-12-11", "the trainer's own Friday evening");
  eq(stub.value.toISOString().slice(0, 10), "2026-12-12", "the old convention, kept here to show the gap");
});

check("and the same instant read the old way is a different day, which is the whole bug", () => {
  const stub = stubbedEvening();
  const fn = new Function("Date", "return " + calendarDateKeySrc)(stub.Date);
  if (fn(stub.value) === stub.value.toISOString().slice(0, 10)) {
    throw new Error("the stub no longer straddles midnight, so this test proves nothing");
  }
});

check("a real Date always matches its own local parts", () => {
  const pad = (n) => String(n).padStart(2, "0");
  [new Date(2026, 11, 11, 23, 59, 59), new Date(2026, 0, 1, 0, 0, 0), new Date(2026, 6, 4, 17, 1, 0), new Date()]
    .forEach((date) => {
      eq(calendarDateKey(date), date.getFullYear() + "-" + pad(date.getMonth() + 1) + "-" + pad(date.getDate()),
        "local parts for " + date.toString());
    });
});

check("an invalid date is an empty key, never a wrong one", () => {
  eq(calendarDateKey("not a date"), "", "unparseable string");
  eq(calendarDateKey(new Date(NaN)), "", "invalid Date");
  eq(calendarDateKey("2026-13-45"), "", "a date that does not exist");
});

check("a YYYY-MM-DD key read back comes out unchanged", () => {
  // Round tripping matters: stored keys are re-parsed to drive the calendar's week and month views.
  eq(calendarDateKey(new Date(2026, 11, 11, 12, 0, 0)), "2026-12-11");
});

check("midnight and one second to midnight are the same day", () => {
  eq(calendarDateKey(new Date(2026, 11, 11, 0, 0, 0)), calendarDateKey(new Date(2026, 11, 11, 23, 59, 59)));
});

/* ---------- the two helpers that deliberately stay separate ---------- */

/* reportDateKey is called while its own file is still loading, and weekPlannerDateKey is
   require()d into node by its own test, so neither delegates to calendarDateKey. They are
   pinned here instead: duplication is only safe while it cannot drift. */

check("reportDateKey still agrees with calendarDateKey", () => {
  const src = fs.readFileSync(path.join(__dirname, "workout-feedback-reports.js"), "utf8");
  // It sits inside an IIFE, so its closing brace is indented and the plain lift overshoots.
  const b = src.slice(src.indexOf("function reportDateKey(value) {"));
  const fn = new Function("return " + b.slice(0, b.indexOf("\n  }") + 4))();
  [new Date(2026, 11, 11, 23, 59), new Date(2026, 0, 1, 0, 0), new Date(2026, 6, 4, 18, 30)]
    .forEach((date) => eq(fn(date), calendarDateKey(date), "reportDateKey drifted on " + date.toString()));
  eq(fn("not a date"), "", "and it must still refuse an invalid value");
});

check("weekPlannerDateKey still agrees with calendarDateKey", () => {
  const planner = require(path.join(__dirname, "..", "trainer", "week-planner.js"));
  [new Date(2026, 11, 11, 23, 59), new Date(2026, 0, 1, 0, 0), new Date(2026, 8, 5, 12, 0)]
    .forEach((date) => eq(planner.weekPlannerDateKey(date), calendarDateKey(date),
      "weekPlannerDateKey drifted on " + date.toString()));
});

check("no other file builds a date key of its own", () => {
  // Two are accounted for above. A third copy means someone reimplemented the helper again.
  const copies = [];
  sources.forEach((file) => {
    const text = fs.readFileSync(file, "utf8");
    if (/getFullYear\(\)[\s\S]{0,120}?getMonth\(\)[\s\S]{0,120}?getDate\(\)/.test(text)) copies.push(path.relative(JS_ROOT, file));
  });
  // calendar-feeds.js reads year/month/day for repeat rules (2nd Tuesday), not to build a key.
  const allowed = ["app/action-calendar.js", "app/workout-feedback-reports.js", "trainer/week-planner.js", "app/calendar-feeds.js"];
  const extra = copies.filter((file) => !allowed.includes(file));
  if (extra.length) throw new Error("call calendarDateKey instead of building a key here:\n          " + extra.join("\n          "));
});

console.log("suite: " + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
