process.env.TZ = "America/Denver";
const fs = require("fs"), path = require("path");
let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed += 1; console.log("  PASS  " + name); }
  else { failed += 1; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}
const cal = fs.readFileSync(path.join(__dirname, "action-calendar.js"), "utf8");
const lift = (start) => { const i = cal.indexOf(start); return cal.slice(i, cal.indexOf("\n}", i) + 2); };
const src = fs.readFileSync(path.join(__dirname, "calendar-feeds.js"), "utf8");
const store = {};
global.localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = String(v); } };
const api = new Function(lift("function calendarDateKey(value) {") + "\n" + lift("function calendarDate(") + "\n" + src
  + "\nreturn { parseIcsEvents, calendarFeedRows, icsParseDate, externalCalendarEvents, saveCalendarFeeds, saveCalendarFeedCache };")();
const NOW = "2026-12-14T12:00:00";
const ics = (...events) => "BEGIN:VCALENDAR\r\nVERSION:2.0\r\n" + events.map((e) => "BEGIN:VEVENT\r\n" + e.join("\r\n") + "\r\nEND:VEVENT\r\n").join("") + "END:VCALENDAR\r\n";
const rows = (text) => api.calendarFeedRows({ id: "f1", name: "Personal" }, text, NOW);
const when = (list) => list.map((r) => r.date + (r.startTime ? " " + r.startTime + "-" + r.endTime : " all-day"));

t("Google zone format lands at the local wall time",
  when(rows(ics(["UID:a", "SUMMARY:Lecture", "DTSTART;TZID=America/Denver:20261215T090000", "DTEND;TZID=America/Denver:20261215T101500"]))),
  ["2026-12-15 09:00-10:15"]);
t("a UTC time converts to Mountain time",
  when(rows(ics(["UID:b", "SUMMARY:Call", "DTSTART:20261215T160000Z", "DTEND:20261215T163000Z"]))), ["2026-12-15 09:00-09:30"]);
t("an Eastern-zone event shows two hours earlier here",
  when(rows(ics(["UID:c", "SUMMARY:x", "DTSTART;TZID=America/New_York:20261215T120000", "DTEND;TZID=America/New_York:20261215T130000"]))), ["2026-12-15 10:00-11:00"]);
t("Outlook's Windows zone name is understood",
  when(rows(ics(["UID:d", "SUMMARY:x", "DTSTART;TZID=Eastern Standard Time:20261215T120000", "DTEND;TZID=Eastern Standard Time:20261215T130000"]))), ["2026-12-15 10:00-11:00"]);
t("summer time is handled across the change",
  when(rows(ics(["UID:e", "SUMMARY:x", "DTSTART;TZID=America/Denver:20270615T090000", "DTEND;TZID=America/Denver:20270615T100000"]))), ["2027-06-15 09:00-10:00"]);
t("a three-day all-day event fills each day with no time",
  when(rows(ics(["UID:f", "SUMMARY:Trip", "DTSTART;VALUE=DATE:20261218", "DTEND;VALUE=DATE:20261221"]))),
  ["2026-12-18 all-day", "2026-12-19 all-day", "2026-12-20 all-day"]);
t("weekly Mon/Wed with an until date",
  when(rows(ics(["UID:g", "SUMMARY:Class", "DTSTART;TZID=America/Denver:20261214T080000", "DTEND;TZID=America/Denver:20261214T090000",
    "RRULE:FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20261224T065959Z"]))).map((s) => s.slice(0, 10)),
  ["2026-12-14", "2026-12-16", "2026-12-21", "2026-12-23"]);
t("a skipped date is skipped, and a moved one appears once at its new time",
  when(rows(ics(
    ["UID:h", "SUMMARY:Shift", "DTSTART;TZID=America/Denver:20261214T170000", "DTEND;TZID=America/Denver:20261214T180000",
     "RRULE:FREQ=DAILY;COUNT=4", "EXDATE;TZID=America/Denver:20261215T170000"],
    ["UID:h", "SUMMARY:Shift", "RECURRENCE-ID;TZID=America/Denver:20261216T170000", "DTSTART;TZID=America/Denver:20261216T190000", "DTEND;TZID=America/Denver:20261216T200000"]))).sort(),
  ["2026-12-14 17:00-18:00", "2026-12-16 19:00-20:00", "2026-12-17 17:00-18:00"]);
t("second Tuesday monthly",
  when(rows(ics(["UID:i", "SUMMARY:Board", "DTSTART;TZID=America/Denver:20261208T120000", "DTEND;TZID=America/Denver:20261208T130000", "RRULE:FREQ=MONTHLY;BYDAY=2TU;COUNT=3"]))).map((s) => s.slice(0, 10)),
  ["2026-12-08", "2027-01-12", "2027-02-09"]);
t("the 31st monthly skips short months rather than drifting",
  when(rows(ics(["UID:j", "SUMMARY:Rent", "DTSTART;VALUE=DATE:20261231", "RRULE:FREQ=MONTHLY;COUNT=3"]))),
  ["2026-12-31 all-day", "2027-01-31 all-day", "2027-03-31 all-day"]);
t("cancelled events are dropped",
  rows(ics(["UID:k", "STATUS:CANCELLED", "SUMMARY:x", "DTSTART:20261215T160000Z"])).length, 0);
t("alarms inside an event do not overwrite its fields",
  rows(ics(["UID:l", "SUMMARY:Dentist", "DTSTART:20261215T160000Z", "DTEND:20261215T170000Z", "BEGIN:VALARM", "ACTION:DISPLAY", "SUMMARY:Reminder", "END:VALARM"]))[0].title, "Dentist");
t("folded lines and escaped commas are read correctly",
  rows("BEGIN:VCALENDAR\r\nBEGIN:VEVENT\r\nUID:m\r\nSUMMARY:Lunch with Sam\\, Alex\r\n  and Jo\r\nDTSTART:20261215T190000Z\r\nEND:VEVENT\r\nEND:VCALENDAR")[0].title, "Lunch with Sam, Alex and Jo");
t("an event past midnight stops at the end of its day",
  when(rows(ics(["UID:n", "SUMMARY:Late", "DTSTART;TZID=America/Denver:20261215T230000", "DTEND;TZID=America/Denver:20261216T010000"]))), ["2026-12-15 23:00-23:59"]);
t("a repeat that started years ago is not expanded from the beginning",
  rows(ics(["UID:o", "SUMMARY:Gym", "DTSTART;TZID=America/Denver:20200106T060000", "DTEND;TZID=America/Denver:20200106T070000", "RRULE:FREQ=DAILY"])).length <= 301, true);
t("a daily repeat from 2005 still reaches today",
  rows(ics(["UID:q", "SUMMARY:Walk", "DTSTART;TZID=America/Denver:20050103T070000", "DTEND;TZID=America/Denver:20050103T073000", "RRULE:FREQ=DAILY"])).some((x) => x.date === "2026-12-14"), true);
t("a weekly repeat from 2005 lands on the right weekday today",
  when(rows(ics(["UID:s", "SUMMARY:Choir", "DTSTART;TZID=America/Denver:20050103T190000", "DTEND;TZID=America/Denver:20050103T200000", "RRULE:FREQ=WEEKLY"])).filter((x) => x.date >= "2026-12-14" && x.date <= "2026-12-20")),
  ["2026-12-14 19:00-20:00"]);
const r = rows(ics(["UID:p", "SUMMARY:x", "DTSTART:20261215T160000Z"]))[0];
t("rows are read-only and carry no client", [r.source, r.type, r.profileId, r.trainerId, r.id.indexOf("external:") === 0], ["external", "external", "", "", true]);

api.saveCalendarFeeds([{ id: "on", name: "A", url: "https://x", on: true }, { id: "off", name: "B", url: "https://y", on: false }]);
api.saveCalendarFeedCache({ on: { rows: [{ id: "external:on:1" }] }, off: { rows: [{ id: "external:off:1" }] } });
t("a hidden calendar is not drawn", api.externalCalendarEvents().map((e) => e.id), ["external:on:1"]);

const sync = fs.readFileSync(path.join(__dirname, "../../cloud-sync.js"), "utf8");
t("personal calendars are never in the cloud upload list", /calendar_feed/.test(/const CLOUD_KEYS = \{[\s\S]*?\};/.exec(sync)[0]), false);
t("the drag code refuses outside events", /event\.source === "external"\) return false/.test(cal), true);
t("the time grid is allowed to place them", /CALENDAR_PLACED_TYPES = [^\n]*"external"/.test(cal), true);
t("its date keys still come from calendarDateKey", (src.match(/calendarDateKey\(/g) || []).length >= 2 && !/padStart\(2, "0"\) \+ "-"/.test(src), true);
t("both click paths open the read-only view", (cal.match(/indexOf\("external:"\) === 0\) return openExternalCalendarEvent/g) || []).length, 2);
t("only the operational calendar draws them, not the rota or session counts",
  /function allCoachCalendarEvents[\s\S]*?\n}/.exec(cal)[0].indexOf("externalCalendarEvents") < 0 && /allCoachCalendarEvents\(\)\.concat\(typeof externalCalendarEvents/.test(cal), true);

/* server: the proxy must not be an open door */
(async () => {
  const handler = require(path.join(__dirname, "../../api/calendar-feed.js"));
  const call = async (opts) => {
    let status = 0, body = "";
    const res = { setHeader() {}, status(s) { status = s; return this; }, json(o) { body = o; return this; }, send(x) { body = x; return this; } };
    await handler({ method: "POST", headers: opts.headers || {}, body: opts.body || {} }, res);
    return { status, body };
  };
  const realFetch = global.fetch;
  process.env.SUPABASE_URL = "https://example.supabase.co"; process.env.SUPABASE_ANON_KEY = "anon";
  global.fetch = async (url) => ({ ok: String(url).includes("/auth/v1/user") });
  t("no sign-in, no fetch", (await call({ body: { url: "https://calendar.google.com/x.ics" } })).status, 401);
  const signed = { authorization: "Bearer good" };
  for (const [label, url] of [["plain http", "http://calendar.google.com/a.ics"], ["localhost", "https://localhost/a.ics"],
    ["an IP address", "https://169.254.169.254/latest"], ["a private IP", "https://10.0.0.5/a.ics"], ["an odd port", "https://calendar.google.com:8443/a.ics"],
    ["credentials in the link", "https://user:pw@calendar.google.com/a.ics"], ["not a URL", "calendar please"]]) {
    t("refuses " + label, (await call({ headers: signed, body: { url } })).status, 400);
  }
  global.fetch = realFetch;
  console.log("\n" + passed + " passed, " + failed + " failed");
  process.exit(failed ? 1 : 0);
})();
