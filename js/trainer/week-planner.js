/* Cross-client week planner. Coach destination "planner", renders into coach-module.
   Read side comes straight from assignment.scheduledDate - no new store. */

const WEEK_PLANNER_DAYS = [[1,"Mon"],[2,"Tue"],[3,"Wed"],[4,"Thu"],[5,"Fri"],[6,"Sat"]];
const weekPlannerState = { offset:0, selected:[] };

/* Secondary check, not the gate. The real one is openCoachDestination (program-app.js:1313),
   which returns on !trainerIsUnlocked() before any coach destination renders; a client never
   reaches this file. This is here because the surface paints the whole roster at once, and
   because five places already re-render a module directly on a data change
   (program-app.js:1739, action-calendar.js:153/287, role-governance.js:197,
   workout-feedback-reports.js:483). Those are safe today - each tests
   openCoachDestination.current, which is only set after the gate - but .current survives a
   role change without a reload. Cheap to hold that case closed. */
const WEEK_PLANNER_ROLES = ["owner", "trainer"];
function weekPlannerAllowed(role) {
  const actual = role === undefined ? (typeof window !== "undefined" && window.fit4lifeCloudRole) : role;
  return WEEK_PLANNER_ROLES.includes(actual || "");
}

/* Local components, not toISOString: noon-UTC conversion shifts the day east of UTC+12. */
function weekPlannerDateKey(date) {
  const m = String(date.getMonth() + 1).padStart(2,"0"), d = String(date.getDate()).padStart(2,"0");
  return date.getFullYear() + "-" + m + "-" + d;
}

function weekPlannerWeek(offset, today) {
  const base = today ? new Date(today) : new Date();
  base.setHours(12,0,0,0);
  const monday = new Date(base);
  monday.setDate(base.getDate() - (base.getDay() === 0 ? 6 : base.getDay() - 1) + (Number(offset) || 0) * 7);
  return WEEK_PLANNER_DAYS.map(([weekday,label]) => {
    const date = new Date(monday); date.setDate(monday.getDate() + weekday - 1);
    return { weekday, label, dateKey:weekPlannerDateKey(date), day:date.getDate() };
  });
}

/* One row per client, one cell per day. */
function weekPlannerRows(profiles, assignments, days) {
  const keys = days.map((day) => day.dateKey);
  return (profiles || []).map((profile) => {
    const mine = (assignments || []).filter((item) => item && item.profileId === profile.id);
    const cells = keys.map((dateKey) => ({
      dateKey,
      items: mine.filter((item) => String(item.scheduledDate || "").slice(0,10) === dateKey)
    }));
    const total = cells.reduce((sum,cell) => sum + cell.items.length, 0);
    return { profileId:profile.id, name:profile.name || "Client", cells, total, empty:total === 0 };
  });
}

/* Move inside the shown week only, so programWeek and programDay never drift. */
function weekPlannerMove(assignments, ids, target) {
  const wanted = new Set(ids || []); let moved = 0;
  const next = (assignments || []).map((item) => {
    if (!item || !wanted.has(item.id)) return item;
    if (String(item.scheduledDate || "").slice(0,10) === target.dateKey) return item;
    moved++;
    /* cloud-sync mergeRecords is last-write-wins on updatedAt. Without one, a stale copy
       from another device can silently undo the move. */
    return { ...item, scheduledDate:target.dateKey, scheduledWeekday:target.weekday,
      updatedAt:(target.now || new Date().toISOString()) };
  });
  return { next, moved };
}

/* Only a session nobody has started. Anything in progress, done or reviewed is history. */
function weekPlannerClearable(assignments, ids) {
  const wanted = new Set(ids || []);
  return (assignments || [])
    .filter((item) => item && wanted.has(item.id) && (item.status || "assigned") === "assigned")
    .map((item) => item.id);
}

function weekPlannerRemove(assignments, ids) {
  const drop = new Set(ids || []);
  return (assignments || []).filter((item) => !item || !drop.has(item.id));
}

/* ---------- view ---------- */

function weekPlannerSelectedIds() { return weekPlannerState.selected.slice(); }

function weekPlannerToggle(id) {
  const at = weekPlannerState.selected.indexOf(id);
  if (at < 0) weekPlannerState.selected.push(id); else weekPlannerState.selected.splice(at,1);
  renderWeekPlanner();
}

function weekPlannerClearSelection() { weekPlannerState.selected = []; renderWeekPlanner(); }

function weekPlannerShiftWeek(by) {
  weekPlannerState.offset += by; weekPlannerState.selected = []; renderWeekPlanner();
}

function weekPlannerLabel(item) {
  return item.programDayName || item.phaseName || "Session";
}

function renderWeekPlanner() {
  const out = typeof byId === "function" && byId("coachModuleContent"); if (!out) return;
  if (!weekPlannerAllowed()) {
    out.innerHTML = '<section class="coach-module-card" style="grid-column:1/-1">'
      + '<p class="storage-note">The week planner is only open to trainers.</p></section>';
    if (typeof showToast === "function") showToast("Only a trainer can open the week planner");
    return;
  }
  const days = weekPlannerWeek(weekPlannerState.offset);
  const profiles = typeof loadProfiles === "function" ? loadProfiles() : [];
  const assignments = typeof loadAssignedWorkouts === "function" ? loadAssignedWorkouts() : [];
  const rows = weekPlannerRows(profiles, assignments, days);
  const live = new Set(rows.flatMap((row) => row.cells.flatMap((cell) => cell.items.map((item) => item.id))));
  weekPlannerState.selected = weekPlannerState.selected.filter((id) => live.has(id));
  const selected = weekPlannerState.selected.length;
  const esc = typeof escapeHtml === "function" ? escapeHtml : ((value) => String(value));
  const gaps = rows.filter((row) => row.empty).length;
  const range = days[0].dateKey + " to " + days[days.length - 1].dateKey;

  const head = '<div class="planner-head">'
    + '<button class="small-btn" onclick="weekPlannerShiftWeek(-1)" aria-label="Previous week">&larr;</button>'
    + '<div class="planner-range"><b>' + esc(range) + '</b>'
    + '<span>' + rows.length + ' clients · ' + (gaps ? gaps + ' with nothing booked' : 'everyone booked') + '</span></div>'
    + '<button class="small-btn" onclick="weekPlannerShiftWeek(1)" aria-label="Next week">&rarr;</button>'
    + (weekPlannerState.offset ? '<button class="small-btn" onclick="weekPlannerShiftWeek(' + (-weekPlannerState.offset) + ')">This week</button>' : '')
    + '</div>';

  if (!rows.length) {
    out.innerHTML = '<section class="coach-module-card" style="grid-column:1/-1">' + head
      + '<p class="storage-note">No saved clients yet. Add a client and their sessions appear here.</p></section>';
    return;
  }

  const header = '<div class="planner-row planner-row-head"><span class="planner-name"></span>'
    + days.map((day) => '<span class="planner-col">' + day.label + '<i>' + day.day + '</i></span>').join("") + '</div>';

  const body = rows.map((row) => '<div class="planner-row' + (row.empty ? ' is-gap' : '') + '">'
    + '<span class="planner-name" title="' + esc(row.name) + '">' + esc(row.name) + '</span>'
    + row.cells.map((cell) => {
        /* One slot per day whatever it holds, or two sessions break the grid. */
        if (!cell.items.length) {
          return '<div class="planner-slot"><button class="planner-cell is-empty" onclick="weekPlannerBuildFor(\'' + esc(row.profileId) + '\')"'
            + ' aria-label="Nothing on ' + esc(cell.dateKey) + ' for ' + esc(row.name) + '. Build a workout.">&middot;</button></div>';
        }
        return '<div class="planner-slot">' + cell.items.map((item) => {
          const on = weekPlannerState.selected.includes(item.id);
          const status = (item.status || "assigned");
          return '<button class="planner-cell has st-' + esc(status) + (on ? ' sel' : '') + '"'
            + ' aria-pressed="' + (on ? 'true' : 'false') + '"'
            + ' onclick="weekPlannerToggle(\'' + esc(item.id) + '\')"'
            + ' title="' + esc(row.name) + ' \u00b7 ' + esc(weekPlannerLabel(item)) + ' \u00b7 ' + esc(status) + '">'
            + esc(weekPlannerLabel(item)) + '</button>';
        }).join("") + '</div>';
      }).join("")
    + '</div>').join("");

  const moveTargets = days.map((day) =>
    '<button class="small-btn" onclick="weekPlannerMoveSelected(\'' + day.dateKey + '\',' + day.weekday + ')">' + day.label + '</button>').join("");

  const bar = selected
    ? '<div class="planner-bar"><b>' + selected + ' selected</b>'
      + '<span class="planner-move-label">Move to</span>' + moveTargets
      + '<button class="small-btn danger" onclick="weekPlannerClearSelected()">Unassign</button>'
      + '<button class="small-btn" onclick="weekPlannerClearSelection()">Cancel</button></div>'
    : '<div class="planner-bar is-idle"><span>Tap sessions to select them. Tap an empty day to build one.</span></div>';

  out.innerHTML = '<section class="coach-module-card planner-card" style="grid-column:1/-1">'
    + head + '<div class="planner-grid" role="group" aria-label="Week planner">' + header + body + '</div>' + bar + '</section>';
}

function weekPlannerMoveSelected(dateKey, weekday) {
  if (!weekPlannerAllowed()) return;
  const ids = weekPlannerSelectedIds(); if (!ids.length) return;
  const assignments = loadAssignedWorkouts();
  const { next, moved } = weekPlannerMove(assignments, ids, { dateKey, weekday });
  if (!moved) { showToast("Those sessions are already on that day"); return; }
  if (!writeAssignedWorkouts(next)) return;
  weekPlannerState.selected = [];
  renderWeekPlanner();
  showToast(moved + (moved === 1 ? " session moved" : " sessions moved"));
}

function weekPlannerClearSelected() {
  if (!weekPlannerAllowed()) return;
  const ids = weekPlannerSelectedIds(); if (!ids.length) return;
  const assignments = loadAssignedWorkouts();
  const clearable = weekPlannerClearable(assignments, ids);
  if (!clearable.length) { showToast("Only sessions nobody has started yet can be unassigned"); return; }
  const skipped = ids.length - clearable.length;
  const message = "Unassign " + clearable.length + (clearable.length === 1 ? " session" : " sessions") + "?"
    + (skipped ? " " + skipped + " already started and will be kept." : "") + " This cannot be undone.";
  if (!window.confirm(message)) return;
  if (!writeAssignedWorkouts(weekPlannerRemove(assignments, clearable))) return;
  weekPlannerState.selected = [];
  renderWeekPlanner();
  showToast(clearable.length + " unassigned");
}

/* Existing opener, so the gates in show() still decide. */
function weekPlannerBuildFor(profileId) {
  const profile = (typeof loadProfiles === "function" ? loadProfiles() : []).find((item) => item.id === profileId);
  if (!profile) { showToast("That client is no longer saved"); return; }
  if (typeof openCalendarClient === "function") { openCalendarClient(profileId, "workout"); return; }
  if (typeof openBuilder === "function") openBuilder();
}

if (typeof module !== "undefined" && module.exports) {
  module.exports = { WEEK_PLANNER_DAYS, WEEK_PLANNER_ROLES, weekPlannerAllowed, weekPlannerDateKey,
    weekPlannerWeek, weekPlannerRows, weekPlannerMove, weekPlannerClearable, weekPlannerRemove };
}
