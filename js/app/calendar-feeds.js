/* Outside calendars (Google, Outlook, Apple, Canvas) as a read-only layer on the
   operational calendar. Feeds and their events stay on this device: the keys are not in
   cloud-sync's upload list, and the fit4life_ prefix means a branch switch wipes them. */
const CALENDAR_FEEDS_KEY = "fit4life_calendar_feeds_v1";
const CALENDAR_FEED_CACHE_KEY = "fit4life_calendar_feed_cache_v1";
const CALENDAR_FEED_REFRESH_MS = 15 * 60000;
const CALENDAR_FEED_WINDOW = { back: 60, ahead: 240, maxPerEvent: 800, maxSpanDays: 14 };
/* Outlook writes Windows zone names, which Intl does not know. */
const ICS_WINDOWS_ZONES = {
  "Mountain Standard Time":"America/Denver", "US Mountain Standard Time":"America/Phoenix",
  "Pacific Standard Time":"America/Los_Angeles", "Central Standard Time":"America/Chicago",
  "Eastern Standard Time":"America/New_York", "Alaskan Standard Time":"America/Anchorage",
  "Hawaiian Standard Time":"Pacific/Honolulu", "GMT Standard Time":"Europe/London", "UTC":"UTC",
};
let calendarFeedRefreshing = null;

function loadCalendarFeeds() { try { return JSON.parse(localStorage.getItem(CALENDAR_FEEDS_KEY) || "[]") || []; } catch (_) { return []; } }
function saveCalendarFeeds(list) { localStorage.setItem(CALENDAR_FEEDS_KEY, JSON.stringify(list || [])); }
function loadCalendarFeedCache() { try { return JSON.parse(localStorage.getItem(CALENDAR_FEED_CACHE_KEY) || "{}") || {}; } catch (_) { return {}; } }
function saveCalendarFeedCache(cache) { try { localStorage.setItem(CALENDAR_FEED_CACHE_KEY, JSON.stringify(cache || {})); } catch (_) {} }

/* ---------- parsing ---------- */
function icsUnfold(text) { return String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n").replace(/\n[ \t]/g, "").split("\n"); }
function icsUnescape(value) { return String(value || "").replace(/\\n/gi, "\n").replace(/\\([,;\\])/g, "$1"); }
function icsProperty(line) {
  const colon = (() => { let quoted = false; for (let i = 0; i < line.length; i += 1) { const c = line[i]; if (c === '"') quoted = !quoted; else if (c === ":" && !quoted) return i; } return -1; })();
  if (colon < 0) return null;
  const head = line.slice(0, colon).split(";"), params = {};
  head.slice(1).forEach((part) => { const eq = part.indexOf("="); if (eq > 0) params[part.slice(0, eq).toUpperCase()] = part.slice(eq + 1).replace(/^"|"$/g, ""); });
  return { name: head[0].toUpperCase(), params, value: line.slice(colon + 1) };
}
function icsZoneOffsetMinutes(utcMs, zone) {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(utcMs));
  const get = (type) => Number((parts.find((p) => p.type === type) || {}).value);
  return (Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second")) - utcMs) / 60000;
}
/* Returns { at: Date, allDay } in this device's local time, or null. */
function icsParseDate(prop) {
  if (!prop) return null;
  const m = String(prop.value).trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})(\d{2})?(Z)?)?$/);
  if (!m) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]) - 1, Number(m[3])];
  if (!m[4] || prop.params.VALUE === "DATE") return { at: new Date(y, mo, d, 12, 0, 0), allDay: true };
  const [h, mi, s] = [Number(m[4]), Number(m[5]), Number(m[6] || 0)];
  if (m[7]) return { at: new Date(Date.UTC(y, mo, d, h, mi, s)), allDay: false };
  const zone = prop.params.TZID ? (ICS_WINDOWS_ZONES[prop.params.TZID] || prop.params.TZID) : "";
  if (zone) {
    try {
      const guess = Date.UTC(y, mo, d, h, mi, s);
      let ms = guess - icsZoneOffsetMinutes(guess, zone) * 60000;
      ms = guess - icsZoneOffsetMinutes(ms, zone) * 60000;
      return { at: new Date(ms), allDay: false };
    } catch (_) { /* unknown zone: read as floating local time */ }
  }
  return { at: new Date(y, mo, d, h, mi, s), allDay: false };
}
function icsParseRule(value) {
  const rule = {};
  String(value || "").split(";").forEach((part) => { const [k, v] = part.split("="); if (k && v) rule[k.toUpperCase()] = v; });
  return rule;
}
function parseIcsEvents(text) {
  const events = []; let current = null, depth = 0;
  icsUnfold(text).forEach((line) => {
    if (/^BEGIN:VEVENT$/i.test(line)) { current = { exdates: [] }; depth = 0; return; }
    if (!current) return;
    if (/^BEGIN:/i.test(line)) { depth += 1; return; }
    if (/^END:VEVENT$/i.test(line)) { events.push(current); current = null; return; }
    if (/^END:/i.test(line)) { depth = Math.max(0, depth - 1); return; }
    if (depth) return; // inside a VALARM
    const prop = icsProperty(line); if (!prop) return;
    if (prop.name === "UID") current.uid = prop.value;
    else if (prop.name === "SUMMARY") current.title = icsUnescape(prop.value);
    else if (prop.name === "LOCATION") current.location = icsUnescape(prop.value);
    else if (prop.name === "STATUS") current.status = prop.value.toUpperCase();
    else if (prop.name === "DTSTART") current.start = icsParseDate(prop);
    else if (prop.name === "DTEND") current.end = icsParseDate(prop);
    else if (prop.name === "DURATION") current.duration = prop.value;
    else if (prop.name === "RRULE") current.rule = icsParseRule(prop.value);
    else if (prop.name === "RECURRENCE-ID") current.recurrenceId = icsParseDate(prop);
    else if (prop.name === "EXDATE") prop.value.split(",").forEach((v) => { const d = icsParseDate({ params: prop.params, value: v }); if (d) current.exdates.push(d.at.getTime()); });
  });
  return events.filter((e) => e.start && e.status !== "CANCELLED");
}
function icsDurationMs(value) {
  const m = String(value || "").match(/^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/);
  if (!m) return null;
  return ((Number(m[2] || 0) * 7 + Number(m[3] || 0)) * 86400 + Number(m[4] || 0) * 3600 + Number(m[5] || 0) * 60 + Number(m[6] || 0)) * 1000;
}

/* ---------- recurrence ---------- */
const ICS_DAYS = ["SU","MO","TU","WE","TH","FR","SA"];
function icsSameTimeOn(base, y, mo, d) { const out = new Date(base); out.setFullYear(y, mo, d); return out; }
/* Every occurrence start (ms) from first to the window end, measured from the original date
   so month-end clamping never sticks. */
function icsOccurrences(event, fromMs, toMs) {
  const first = event.start.at, rule = event.rule;
  if (!rule) return [first.getTime()];
  const interval = Math.max(1, Number(rule.INTERVAL || 1)), count = rule.COUNT ? Number(rule.COUNT) : Infinity;
  const until = rule.UNTIL ? (icsParseDate({ params: {}, value: rule.UNTIL }) || {}).at : null;
  const limit = Math.min(toMs, until ? until.getTime() + (event.start.allDay ? 86399999 : 0) : Infinity);
  const out = []; let made = 0;
  const take = (date) => {
    const ms = date.getTime();
    if (ms < first.getTime() || ms > limit || made >= count) return false;
    made += 1; if (ms + 86400000 * CALENDAR_FEED_WINDOW.maxSpanDays >= fromMs) out.push(ms); return true;
  };
  const freq = rule.FREQ, byDay = rule.BYDAY ? rule.BYDAY.split(",") : null;
  /* Without COUNT nothing before the window matters, so skip straight to it. */
  const periodDays = freq === "DAILY" ? interval : freq === "WEEKLY" ? 7 * interval : 0;
  const startStep = periodDays && !Number.isFinite(count) ? Math.max(0, Math.floor((fromMs - first.getTime()) / (periodDays * 86400000)) - CALENDAR_FEED_WINDOW.maxSpanDays) : 0;
  for (let step = startStep; step < startStep + 5000 && made < count && out.length < CALENDAR_FEED_WINDOW.maxPerEvent; step += 1) {
    let batch = [];
    if (freq === "DAILY") { const d = new Date(first); d.setDate(first.getDate() + step * interval); batch = [d]; }
    else if (freq === "WEEKLY") {
      const weekStart = new Date(first); weekStart.setDate(first.getDate() - first.getDay() + step * 7 * interval);
      const days = byDay ? byDay.map((code) => ICS_DAYS.indexOf(code.slice(-2))).filter((i) => i >= 0) : [first.getDay()];
      batch = days.sort((a, b) => a - b).map((i) => { const d = new Date(weekStart); d.setDate(weekStart.getDate() + i); return d; });
    } else if (freq === "MONTHLY") {
      const y = first.getFullYear(), mo = first.getMonth() + step * interval;
      const nth = byDay && byDay[0].match(/^([+-]?\d)?(SU|MO|TU|WE|TH|FR|SA)$/);
      if (nth && nth[1]) {
        const want = ICS_DAYS.indexOf(nth[2]), n = Number(nth[1]);
        const month = new Date(y, mo, 1), lastDay = new Date(y, mo + 1, 0).getDate(), days = [];
        for (let d = 1; d <= lastDay; d += 1) if (new Date(month.getFullYear(), month.getMonth(), d).getDay() === want) days.push(d);
        const pick = n > 0 ? days[n - 1] : days[days.length + n];
        if (pick) batch = [icsSameTimeOn(first, month.getFullYear(), month.getMonth(), pick)];
      } else {
        const target = new Date(y, mo, 1), lastDay = new Date(target.getFullYear(), target.getMonth() + 1, 0).getDate();
        if (first.getDate() <= lastDay) batch = [icsSameTimeOn(first, target.getFullYear(), target.getMonth(), first.getDate())];
      }
    } else if (freq === "YEARLY") {
      const y = first.getFullYear() + step * interval;
      if (new Date(y, first.getMonth() + 1, 0).getDate() >= first.getDate()) batch = [icsSameTimeOn(first, y, first.getMonth(), first.getDate())];
    } else return [first.getTime()];
    let past = false;
    batch.forEach((d) => { if (d.getTime() > limit) past = true; else take(d); });
    if (past) break;
  }
  return out;
}

/* ---------- to calendar rows ---------- */
function icsHm(date) { return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0"); }
function calendarFeedRows(feed, text, now) {
  const today = now ? new Date(now) : new Date();
  const fromMs = today.getTime() - CALENDAR_FEED_WINDOW.back * 86400000, toMs = today.getTime() + CALENDAR_FEED_WINDOW.ahead * 86400000;
  const parsed = parseIcsEvents(text), overrides = new Map();
  parsed.filter((e) => e.recurrenceId).forEach((e) => {
    const list = overrides.get(e.uid) || []; list.push(e.recurrenceId.at.getTime()); overrides.set(e.uid, list);
  });
  const rows = [];
  parsed.forEach((event) => {
    const skip = new Set(event.exdates.concat(event.recurrenceId ? [] : (overrides.get(event.uid) || [])));
    const fromDuration = icsDurationMs(event.duration);
    const length = event.end ? event.end.at - event.start.at : fromDuration != null ? fromDuration : (event.start.allDay ? 86400000 : 3600000);
    icsOccurrences(event, fromMs, toMs).forEach((startMs) => {
      if (skip.has(startMs)) return;
      const start = new Date(startMs), end = new Date(startMs + Math.max(0, length));
      const base = { source: "external", sourceId: event.uid || "", type: "external", title: event.title || "Busy",
        client: "", profileId: "", trainerId: "", trainerName: "", areaKey: "", status: "scheduled",
        location: event.location || "", notes: "", tier: "", feedId: feed.id, feedName: feed.name || "Calendar" };
      if (event.start.allDay) {
        const days = Math.min(CALENDAR_FEED_WINDOW.maxSpanDays, Math.max(1, Math.round(length / 86400000)));
        for (let i = 0; i < days; i += 1) {
          const d = new Date(start); d.setDate(start.getDate() + i); const key = calendarDateKey(d);
          rows.push({ ...base, id: "external:" + feed.id + ":" + (event.uid || event.title) + ":" + key, date: key, startTime: "", endTime: "" });
        }
      } else {
        const key = calendarDateKey(start), sameDay = calendarDateKey(end) === key;
        rows.push({ ...base, id: "external:" + feed.id + ":" + (event.uid || event.title) + ":" + key + ":" + icsHm(start),
          date: key, startTime: icsHm(start), endTime: sameDay ? icsHm(end) : "23:59" });
      }
    });
  });
  return rows.filter((row) => { const t = calendarDate(row.date).getTime(); return t >= fromMs - 86400000 && t <= toMs; });
}

/* What the operational calendar draws. Reads the cache only; refreshing is separate. */
function externalCalendarEvents() {
  const cache = loadCalendarFeedCache();
  return loadCalendarFeeds().filter((feed) => feed.on !== false).flatMap((feed) => (cache[feed.id] && cache[feed.id].rows) || []);
}

/* ---------- fetching ---------- */
async function refreshCalendarFeeds(force) {
  if (calendarFeedRefreshing) return calendarFeedRefreshing;
  const feeds = loadCalendarFeeds(), cache = loadCalendarFeedCache(), now = Date.now();
  const due = feeds.filter((feed) => feed.on !== false && (force || !cache[feed.id] || now - (cache[feed.id].at || 0) > CALENDAR_FEED_REFRESH_MS));
  if (!due.length) return false;
  calendarFeedRefreshing = (async () => {
    const token = typeof window.fit4lifeCloudAccessToken === "function" ? await window.fit4lifeCloudAccessToken().catch(() => "") : "";
    for (const feed of due) {
      try {
        if (!token) throw new Error("Sign in to load outside calendars.");
        const res = await fetch("/api/calendar-feed", { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + token }, body: JSON.stringify({ url: feed.url }) });
        const text = await res.text();
        if (!res.ok) { let msg = "Could not load"; try { msg = JSON.parse(text).error || msg; } catch (_) {} throw new Error(msg); }
        cache[feed.id] = { at: Date.now(), rows: calendarFeedRows(feed, text), error: "" };
      } catch (error) {
        cache[feed.id] = { ...(cache[feed.id] || {}), at: Date.now(), error: (error && error.message) || "Could not load" };
      }
    }
    saveCalendarFeedCache(cache);
    return true;
  })().finally(() => { calendarFeedRefreshing = null; });
  return calendarFeedRefreshing;
}
/* Called each time the calendar draws: redraws once if anything new arrived. */
function refreshCalendarFeedsThenRedraw() {
  if (!loadCalendarFeeds().length) return;
  refreshCalendarFeeds(false).then((changed) => {
    if (changed && byId("coachModuleContent") && document.querySelector(".operational-calendar")) renderCoachCalendarModule();
    if (changed && byId("calendarFeedsModal") && byId("calendarFeedsModal").classList.contains("open")) renderCalendarFeedsList();
  });
}

/* ---------- read-only detail ---------- */
function openExternalCalendarEvent(eventId) {
  const event = externalCalendarEvents().find((item) => item.id === eventId); if (!event) return;
  const modal = ensureCalendarSummaryDialog();
  byId("calendarSummaryTitle").textContent = event.title;
  byId("calendarSummaryWhen").textContent = [event.feedName, calendarDateLabel(event.date, { weekday: "long", month: "short", day: "numeric" }),
    event.startTime ? calendarFormatTime(event.startTime) + (event.endTime ? " – " + calendarFormatTime(event.endTime) : "") : "All day"].join(" · ");
  byId("calendarSummaryBody").innerHTML = (event.location ? calendarSummaryRow("Where", event.location) : "")
    + '<p class="calendar-feed-note">From your ' + escapeHtml(event.feedName) + ' calendar. Change it there; it updates here within 15 minutes.</p>';
  byId("calendarSummaryActions").innerHTML = '<button class="small-btn" onclick="closeCalendarSummary()">Close</button>';
  modal.classList.add("open"); modal.setAttribute("aria-hidden", "false");
}

/* ---------- connect dialog ---------- */
function ensureCalendarFeedsDialog() {
  let modal = byId("calendarFeedsModal"); if (modal) return modal;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = '<div id="calendarFeedsModal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="calendarFeedsTitle" aria-hidden="true">'
    + '<div class="review-dialog calendar-feeds-dialog">'
    + '<h2 id="calendarFeedsTitle">Your other calendars</h2>'
    + '<p class="calendar-feed-note">Show your personal, school or work calendar here, read-only. It stays on this device and is never shared with clients or staff.</p>'
    + '<div id="calendarFeedsList"></div>'
    + '<div class="calendar-feed-form">'
    + '<label for="calendarFeedName">Name</label><input id="calendarFeedName" placeholder="Personal, School, Work">'
    + '<label for="calendarFeedUrl">Private calendar address</label><input id="calendarFeedUrl" inputmode="url" autocomplete="off" placeholder="https://calendar.google.com/calendar/ical/…/basic.ics">'
    + '<details class="calendar-feed-help"><summary>Where do I find this?</summary><ol>'
    + '<li><b>Google:</b> on a computer, open Google Calendar, then Settings. Under "Settings for my calendars" pick the calendar, then "Integrate calendar". Copy <b>Secret address in iCal format</b>.</li>'
    + '<li><b>Outlook:</b> Settings, Calendar, Shared calendars, Publish a calendar. Copy the <b>ICS</b> link.</li>'
    + '<li><b>Apple iCloud:</b> in the Calendar app, share the calendar as a Public Calendar and copy the link.</li>'
    + '<li><b>Canvas:</b> Calendar, then "Calendar Feed" at the bottom right.</li>'
    + '</ol><p>Treat the address like a password: anyone with it can read that calendar.</p></details>'
    + '<p id="calendarFeedFeedback" class="calendar-feed-note" role="status"></p>'
    + '</div>'
    + '<div class="tool-actions"><button class="small-btn primary" onclick="addCalendarFeed()">Add calendar</button>'
    + '<button class="small-btn" onclick="closeCalendarFeeds()">Done</button></div>'
    + '</div></div>';
  modal = wrapper.firstElementChild; document.body.appendChild(modal); return modal;
}
function openCalendarFeeds() {
  const modal = ensureCalendarFeedsDialog(); renderCalendarFeedsList();
  modal.classList.add("open"); modal.setAttribute("aria-hidden", "false");
}
function closeCalendarFeeds() {
  const modal = byId("calendarFeedsModal");
  if (modal) { modal.classList.remove("open"); modal.setAttribute("aria-hidden", "true"); }
  if (typeof renderCoachCalendarModule === "function" && document.querySelector(".operational-calendar")) renderCoachCalendarModule();
}
function calendarFeedMaskedUrl(url) { try { const u = new URL(String(url).replace(/^webcal:/i, "https:")); return u.hostname + "/…"; } catch (_) { return "…"; } }
function renderCalendarFeedsList() {
  const list = byId("calendarFeedsList"); if (!list) return;
  const feeds = loadCalendarFeeds(), cache = loadCalendarFeedCache();
  list.innerHTML = feeds.length ? '<ul class="calendar-feed-list">' + feeds.map((feed) => {
    const state = cache[feed.id] || {};
    const status = state.error ? '<span class="calendar-feed-error">' + escapeHtml(state.error) + '</span>'
      : state.rows ? (state.rows.length + ' events · updated ' + new Date(state.at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })) : "Loading…";
    return '<li><div><b>' + escapeHtml(feed.name) + '</b><small>' + escapeHtml(calendarFeedMaskedUrl(feed.url)) + ' · ' + status + '</small></div>'
      + '<button class="mini-btn" onclick="toggleCalendarFeed(' + calendarJsArg(feed.id) + ')">' + (feed.on === false ? "Show" : "Hide") + '</button>'
      + '<button class="mini-btn" onclick="removeCalendarFeed(' + calendarJsArg(feed.id) + ')">Remove</button></li>';
  }).join("") + '</ul><button class="mini-btn" onclick="refreshCalendarFeeds(true).then(renderCalendarFeedsList)">Refresh now</button>'
    : '<p class="calendar-feed-note">No calendars connected yet.</p>';
}
function addCalendarFeed() {
  const name = (byId("calendarFeedName").value || "").trim() || "Calendar";
  const url = (byId("calendarFeedUrl").value || "").trim().replace(/^webcal:\/\//i, "https://");
  const say = (text) => { byId("calendarFeedFeedback").textContent = text; };
  if (!/^https:\/\/\S+$/i.test(url)) return say("Paste the full https:// or webcal:// address.");
  if (/calendar\.google\.com\/calendar\/(u\/\d+\/)?r\b|\/embed\?/i.test(url)) return say("That is the page you view, not the feed. Copy the \"Secret address in iCal format\" instead.");
  const feeds = loadCalendarFeeds();
  if (feeds.some((feed) => feed.url === url)) return say("That calendar is already connected.");
  const feed = { id: "feed_" + Date.now().toString(36), name, url, on: true };
  feeds.push(feed); saveCalendarFeeds(feeds);
  byId("calendarFeedName").value = ""; byId("calendarFeedUrl").value = ""; say("Loading " + name + "…");
  renderCalendarFeedsList();
  refreshCalendarFeeds(true).then(() => {
    const state = loadCalendarFeedCache()[feed.id] || {};
    say(state.error ? name + ": " + state.error : name + " added. " + (state.rows || []).length + " events loaded.");
    renderCalendarFeedsList();
  });
}
function toggleCalendarFeed(id) {
  saveCalendarFeeds(loadCalendarFeeds().map((feed) => feed.id === id ? { ...feed, on: feed.on === false } : feed));
  renderCalendarFeedsList(); refreshCalendarFeedsThenRedraw();
}
function removeCalendarFeed(id) {
  saveCalendarFeeds(loadCalendarFeeds().filter((feed) => feed.id !== id));
  const cache = loadCalendarFeedCache(); delete cache[id]; saveCalendarFeedCache(cache);
  renderCalendarFeedsList();
}
