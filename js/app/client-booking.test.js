/* Booking from a client's own week: the grid has to be a real calendar surface, it has to say
   whose it is, and the editor has to open already knowing the client. */
const assert = require("assert");
const fs = require("fs");

const source = fs.readFileSync(__dirname + "/action-calendar.js", "utf8");
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; }
  catch (error) { failed++; console.log("FAIL: " + name + "\n  " + error.message); }
}

/* ---------- the markup the grid has to carry ---------- */

check("the client's week does not borrow the main calendar's chrome", () => {
  const i = source.indexOf("function clientWeekCalendarHtml");
  const body = source.slice(i, source.indexOf("\n}", i));
  assert.ok(!/calendar-canvas/.test(body),
    ".calendar-canvas carries a border and background this panel does not want");
});

check("the grid says which client it belongs to", () => {
  const i = source.indexOf("function clientWeekCalendarHtml");
  const body = source.slice(i, source.indexOf("\n}", i));
  assert.ok(/data-calendar-profile="' \+ escapeHtml\(profile\.id\)/.test(body),
    "the id is what spares the trainer naming the client again");
});

check("the id is escaped into the attribute", () => {
  const i = source.indexOf("function clientWeekCalendarHtml");
  const body = source.slice(i, source.indexOf("\n}", i));
  assert.ok(!/data-calendar-profile="' \+ profile\.id/.test(body), "an unescaped id breaks the attribute");
});

/* ---------- binding every grid, not just the first ---------- */

check("every grid on the page gets bound", () => {
  const i = source.indexOf("function bindCalendarGrid");
  const body = source.slice(i, source.indexOf("\n}\n", i));
  assert.ok(/querySelectorAll\("\.calendar-canvas, \[data-calendar-profile\]"\)/.test(body),
    "querySelector binds whichever rendered first and leaves the other one dead");
});

check("a grid already bound is not bound twice", () => {
  const i = source.indexOf("function bindCalendarGrid");
  const body = source.slice(i, source.indexOf("\n}\n", i));
  assert.ok(/dataset\.dragBound/.test(body), "re-binding would fire every handler twice per click");
});

check("the binder runs after the client page renders", () => {
  const hub = fs.readFileSync(__dirname + "/../trainer/trainer-hub.js", "utf8");
  const i = hub.indexOf("function renderTrainerAnalysis");
  assert.ok(/bindCalendarGrid\(\)/.test(hub.slice(i, hub.indexOf("\n}", i))),
    "the grid draws on this page but nothing else binds it");
});

/* ---------- the editor opening with the client already set ---------- */

function creator() {
  const i = source.indexOf("function openCalendarSlotCreator");
  return source.slice(i, source.indexOf("\n}", i));
}

check("the slot creator accepts a client", () => {
  assert.ok(/function openCalendarSlotCreator\(dayKeyValue, startMinutes, profileId\)/.test(creator()));
});

check("a client that is really in the list is selected", () => {
  assert.ok(/client\.value = profileId/.test(creator()));
});

check("a client that is NOT in the list is left alone", () => {
  assert.ok(/options\)\.some\(\(option\) => option\.value === profileId\)/.test(creator()),
    "setting an absent value silently selects nothing, which reads as the picker clearing itself");
});

check("selecting the client also fills in their trainer", () => {
  assert.ok(/calendarEventClientChanged\(\)/.test(creator()),
    "the picker does this on change; opening pre-filled should not skip it");
});

check("the permission check still runs before anything opens", () => {
  const body = creator();
  assert.ok(body.indexOf("You cannot add to this calendar") < body.indexOf("openCalendarEventEditor"),
    "the gate must come first, not after the editor is already up");
});

/* ---------- the click path carries the client through ---------- */

const pressFn = (name) => { const i = source.indexOf("function " + name); return source.slice(i, source.indexOf("\n}", i)); };
check("a click inside a client's grid passes that client on", () => {
  /* Captured on press, used on release: a tap, not a touch, creates. */
  assert.ok(/owner: pointerEvent\.target\.closest\("\[data-calendar-profile\]"\)/.test(pressFn("calendarPointerDown")));
  assert.ok(/openCalendarSlotCreator\(day, calendarMinutesFromTop\(top\), press\.owner/.test(pressFn("calendarPointerUp")));
});

check("a click on the main calendar passes no client", () => {
  assert.ok(/press\.owner \? press\.owner\.dataset\.calendarProfile : ""/.test(pressFn("calendarPointerUp")),
    "the main grid has no owner, and must not inherit a stale one");
});

/* ---------- the two calendars stay one calendar ---------- */

check("the client's week reads the same store as the main calendar", () => {
  const i = source.indexOf("function clientWeekCalendarHtml");
  const body = source.slice(i, source.indexOf("\n}", i));
  assert.ok(/allCoachCalendarEvents\(\)/.test(body),
    "a separate store is how the two views drift apart");
});

check("the client's week shows only that client", () => {
  const i = source.indexOf("function clientWeekCalendarHtml");
  const body = source.slice(i, source.indexOf("\n}", i));
  assert.ok(/event\.profileId === profile\.id/.test(body), "other clients must not leak onto this page");
});

console.log("suite: " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
