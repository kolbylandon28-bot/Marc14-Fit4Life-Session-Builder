/* ---------- V6 action center + operational calendar ---------- */
const CALENDAR_EVENTS_KEY = "fit4life_calendar_events_v1";
const CALENDAR_AUDIT_KEY = "fit4life_calendar_audit_v1";
const CALENDAR_NOTICES_KEY = "fit4life_calendar_notices_v1";
const WORKOUT_REQUESTS_KEY = "fit4life_workout_requests_v1";

const ACTION_CATEGORY_LABELS = {
  all:"All actions", safety:"Safety", messages:"Messages", workouts:"Workouts",
  schedule:"Schedule", access:"Access", approvals:"Owner approval", followup:"Follow-up"
};
const CALENDAR_TYPE_LABELS = { external:"Personal", appointment:"Training session", consultation:"Consultation", workout:"Workout", followup:"Follow-up", admin:"Team task",
  shift:"Trainer shift", lesson:"Lesson", clinic:"Clinic", training:"Staff training", meeting:"Meeting", cleaning:"Cleaning", closure:"Closed", event:"Event", volunteer:"Volunteers" }
/* Two switches rather than a long list, because the question is almost always "who is
   working" or "who is coming in", and the rest is noise either way. */
const CALENDAR_SHIFT_TYPES = ["shift"];
const CALENDAR_CLIENT_TYPES = ["appointment", "consultation", "workout", "followup", "lesson", "clinic"];
/* Meetings, cleanings, closures and staff training belong to the building rather than to
   either switch, so they stay on screen whichever way the switches are set. */
// Types that draw down a client's weekly session entitlement.
const BILLABLE_CALENDAR_TYPES = ["appointment"]
// Types a workout can hang off. A consultation is a conversation, not a session,
// so it must never claim a workout or warn about missing one.
const WORKOUT_BEARING_TYPES = ["appointment"];
/* Rooms, rosters and area calendars belong to a facility. A private practice has none. */
const CALENDAR_FACILITY_TYPES = ["shift","lesson","clinic","training","meeting","cleaning","closure","event","volunteer"];
/* Unknown context means on, so nothing regresses before the branch lands. */
function calendarModuleOn(name) { return typeof window.fit4lifeModuleEnabled !== "function" || window.fit4lifeModuleEnabled(name); }
function calendarUsesTiers() { return typeof branchUsesTiers !== "function" || branchUsesTiers(); }
const CALENDAR_STATUS_LABELS = { scheduled:"Scheduled", in_progress:"In progress", completed:"Completed", cancelled:"Cancelled", missed:"Missed", rescheduled:"Rescheduled" };
const coachActionCenterState = { category:"all", ownership:"all", query:"" };
const coachCalendarState = { view:"week", viewChosen:false, anchor:calendarDateKey(new Date()), client:"", trainer:"", type:"", status:"", tier:"", time:"",
  hideShifts:false, hideClients:false, area:"" };
window.coachActionCenterState = coachActionCenterState;
window.coachCalendarState = coachCalendarState;

function calendarDateKey(value) {
  const date = value instanceof Date ? value : new Date(value || Date.now());
  if (Number.isNaN(date.getTime())) return "";
  return [date.getFullYear(),String(date.getMonth() + 1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
}
function calendarDate(dateKey,time) {
  const parts = String(dateKey || "").split("-").map(Number);
  if (parts.length !== 3 || !parts.every(Number.isFinite)) return new Date(NaN);
  const clock = String(time || "12:00").split(":").map(Number);
  return new Date(parts[0],parts[1] - 1,parts[2],clock[0] || 0,clock[1] || 0,0,0);
}
function calendarAddDays(value,days) { const date = value instanceof Date ? new Date(value) : calendarDate(value); date.setDate(date.getDate() + Number(days || 0)); return date; }
function calendarStartOfWeek(value) { const date = value instanceof Date ? new Date(value) : calendarDate(value); const day = date.getDay() || 7; date.setDate(date.getDate() - day + 1); date.setHours(12,0,0,0); return date; }
function calendarFormatTime(value) {
  if (!value) return "All day";
  const [hour,minute] = String(value).split(":").map(Number), date = new Date(2020,0,1,hour || 0,minute || 0);
  return date.toLocaleTimeString([],{hour:"numeric",minute:"2-digit"});
}
function calendarDateLabel(dateKey,options) { const date = calendarDate(dateKey); return Number.isNaN(date.getTime()) ? "No date" : date.toLocaleDateString([],options || {weekday:"short",month:"short",day:"numeric"}); }
function calendarJsArg(value) {
  // The JSON string is written inside a double-quoted HTML attribute. Escape it
  // for HTML as well as JavaScript so the first argument cannot terminate the
  // onclick attribute before Handle/Tomorrow receive the complete command.
  return escapeHtml(JSON.stringify(String(value == null ? "" : value)).replace(/</g,"\\u003c"));
}
function loadCalendarEvents() { return loadLocalArray(CALENDAR_EVENTS_KEY); }

/* ---------- repeats ----------
   One master event carries the rule; occurrences are worked out when the calendar is drawn and
   never stored. Storing a row per occurrence is the classic mistake - a weekly event kept for a
   few years becomes hundreds of rows that all have to be migrated when the series changes.
   A skipped date goes in exdates (the iCalendar EXDATE idea) so one week can be dropped without
   breaking the series, and a changed occurrence is saved as its own event that overrides the
   master for that date. */
const CALENDAR_REPEATS = {
  weekly:      { label:"Every week",     days: 7 },
  fortnightly: { label:"Every 2 weeks",  days: 14 },
  monthly:     { label:"Every month",    months: 1 },
  bimonthly:   { label:"Every 2 months", months: 2 }
};
/* Bounded on purpose: enough for any view the app has (agenda reaches 60 days out, month view a
   month) without ever walking an open-ended series. */
const CALENDAR_REPEAT_BACK_DAYS = 120, CALENDAR_REPEAT_FORWARD_DAYS = 400;

/* Which occurrence the editor currently has open, so saving knows what "this one" means. */
let calendarEditingOccurrence = null;

/* Saving inside a series. The three scopes are the ones every calendar app offers, because any
   one of them alone is wrong somewhere: "one" for a single week moved, "future" for a standing
   slot that changes from now on, "all" for a detail that was always wrong. */
function calendarApplySeriesSave(events, next, scope) {
  const freq = byId("calendarEventRepeat") && byId("calendarEventRepeat").value || "";
  const until = byId("calendarEventRepeatUntil") && byId("calendarEventRepeatUntil").value || "";
  const editing = calendarEditingOccurrence;
  const master = editing ? events.find((item) => item.id === editing.masterId) : null;
  const keptExdates = master && master.recurrence && Array.isArray(master.recurrence.exdates)
    ? master.recurrence.exdates.slice() : [];
  const rule = freq ? { freq, until, exdates: keptExdates } : null;

  if (!editing || !master) {
    next.id = String(next.id).split("@")[0];
    next.recurrence = rule;
    const at = events.findIndex((item) => item.id === next.id);
    if (at >= 0) events[at] = next; else events.unshift(next);
    return events;
  }

  if (scope === "one") {
    /* Kept as its own event that overrides the generated one for that date, so the series is
       untouched and the week can be put back by deleting this override. */
    next.id = master.id + "@" + editing.date;
    next.recurrenceParentId = master.id;
    next.recurrence = null;
    const at = events.findIndex((item) => item.id === next.id);
    if (at >= 0) events[at] = next; else events.unshift(next);
    return events;
  }

  if (scope === "future") {
    /* The original series stops the day before, and a new one starts here. Splitting this way
       keeps every past occurrence exactly as it was. */
    const stop = calendarDateKey(calendarAddDays(calendarDate(editing.date), -1));
    master.recurrence = Object.assign({}, master.recurrence || { freq, exdates: [] }, { until: stop });
    next.id = "calendar-event-" + Date.now() + "-" + Math.random().toString(16).slice(2);
    next.recurrenceParentId = "";
    next.recurrence = rule;
    events.unshift(next);
    return events;
  }

  /* "all": the series itself changes. Its id is kept so overrides still point at it. */
  next.id = master.id;
  next.recurrenceParentId = "";
  next.recurrence = rule;
  const at = events.findIndex((item) => item.id === master.id);
  if (at >= 0) events[at] = next; else events.unshift(next);
  return events;
}

function syncCalendarRepeatFields() {
  const select = byId("calendarEventRepeat"), wrap = document.querySelector("[data-calendar-repeat]");
  if (wrap) wrap.hidden = !(select && select.value);
}

function calendarRepeatRule(event) {
  const rule = event && event.recurrence;
  if (!rule || !rule.freq || !CALENDAR_REPEATS[rule.freq]) return null;
  return rule;
}

function calendarAddMonths(dateKey, count) {
  const date = calendarDate(dateKey), day = date.getDate();
  date.setDate(1);
  date.setMonth(date.getMonth() + count);
  /* 31 Jan + 1 month has no 31 Feb. Clamp to the last day rather than rolling into March, which
     is what every calendar app does and what a trainer expects. */
  const lastDay = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
  date.setDate(Math.min(day, lastDay));
  return calendarDateKey(date);
}

function calendarExpandRecurrence(event, fromKey, toKey) {
  const rule = calendarRepeatRule(event);
  if (!rule) return [event];
  const step = CALENDAR_REPEATS[rule.freq];
  const skipped = new Set(Array.isArray(rule.exdates) ? rule.exdates : []);
  const stopAt = rule.until && rule.until < toKey ? rule.until : toKey;
  const out = [];
  /* Every occurrence is measured from the ORIGINAL date, never from the one before it. Stepping
     month by month makes the end-of-month clamp stick: 31 Jan would give 28 Feb, then 28 Mar and
     28 Apr for ever. Anchoring to the start gives 31 Jan, 28 Feb, 31 Mar, 30 Apr. */
  for (let n = 0; n < 600; n += 1) {
    const key = step.days ? calendarDateKey(calendarAddDays(calendarDate(event.date), step.days * n))
      : calendarAddMonths(event.date, step.months * n);
    if (!key || key > stopAt) break;
    if (key >= fromKey && !skipped.has(key)) {
      out.push(n === 0 ? event
        : { ...event, id: event.id + "@" + key, date: key, recurrenceParentId: event.id, recurrenceDate: key });
    }
  }
  return out;
}

/* fromOverride/toOverride let a caller ask about a window of its own. The action centre needs
   what is due around TODAY, not around whatever month the trainer happens to be looking at. */
function calendarExpandAll(events, fromOverride, toOverride) {
  const anchor = coachCalendarState && coachCalendarState.anchor ? calendarDate(coachCalendarState.anchor) : new Date();
  const fromKey = fromOverride || calendarDateKey(calendarAddDays(anchor, -CALENDAR_REPEAT_BACK_DAYS));
  const toKey = toOverride || calendarDateKey(calendarAddDays(anchor, CALENDAR_REPEAT_FORWARD_DAYS));
  /* An occurrence edited on its own is saved as a normal event on that date; it must replace the
     generated one rather than sit beside it as a duplicate. */
  const overrides = new Set((events || [])
    .filter((item) => item && item.recurrenceParentId && item.date)
    .map((item) => item.recurrenceParentId + "@" + item.date));
  const out = [];
  (events || []).forEach((event) => {
    if (!event) return;
    if (event.recurrenceParentId) { out.push(event); return; }
    calendarExpandRecurrence(event, fromKey, toKey).forEach((item) => {
      if (!overrides.has(event.id + "@" + item.date)) out.push(item);
    });
  });
  return out;
}

function loadCalendarAudit() { return loadLocalArray(CALENDAR_AUDIT_KEY); }
function loadCalendarNotices() { return loadLocalArray(CALENDAR_NOTICES_KEY); }
function loadWorkoutRequests() { return loadLocalArray(WORKOUT_REQUESTS_KEY); }
function calendarProfile(profileId) { return loadProfiles().find((profile) => profile.id === profileId) || null; }
/* A client group is who pays or where they come from (Journey, a future employer).
   Free text, matched case-blind, so a new employer needs no code. */
function clientGroupName(value) { return String(value || "").trim().replace(/\s+/g, " ").slice(0, 40); }
function clientGroupNames() {
  const seen = new Map();
  loadProfiles().forEach((p) => { const name = clientGroupName(p.clientGroup); if (name && !seen.has(name.toLowerCase())) seen.set(name.toLowerCase(), name); });
  return [...seen.values()].sort((a,b) => a.localeCompare(b));
}
function calendarTier(profile) { return membershipTierId(profile) || "unset"; }
function calendarTierLabel(tierId) { return tierId && MEMBERSHIP_TIERS[tierId] ? MEMBERSHIP_TIERS[tierId].label : "No tier set"; }
function calendarTierShort(tierId) { return tierId && MEMBERSHIP_TIERS[tierId] ? MEMBERSHIP_TIERS[tierId].short : "\u2014"; }
function calendarIdentity() { const identity = currentAccountIdentity(); return {id:identity.id || "",name:identity.displayName || identity.email || "Staff",role:identity.role || window.fit4lifeCloudRole || "trainer"}; }

function calendarTrainerOptions() {
  const seen = new Map(), add = (id,name) => { const label = String(name || "").trim(); if (label) seen.set(String(id || label),{id:String(id || ""),name:label}); };
  (window.fit4lifeCloudTrainers || []).filter((trainer) => trainer.is_active !== false).forEach((trainer) => add(trainer.user_id,trainer.display_name || trainer.email));
  loadProfiles().forEach((profile) => add(profile.assignedTrainerId,profile.assignedTrainerName));
  const identity = calendarIdentity(); if (["owner","trainer"].includes(identity.role)) add(identity.id,identity.name);
  return [...seen.values()].sort((a,b) => a.name.localeCompare(b.name));
}
function assignmentCalendarStatus(assignment) {
  const status = assignmentStatus(assignment);
  if (["completed","reviewed"].includes(status)) return "completed";
  if (status === "cancelled" || status === "superseded") return "cancelled";
  if (status === "in_progress") return "in_progress";
  if (assignment.restDay) return "rest";
  if (assignment.scheduledDate && calendarDate(assignment.scheduledDate) < calendarDate(calendarDateKey(new Date()))) return "missed";
  return "scheduled";
}
function allCoachCalendarEvents() {
  const profiles = loadProfiles(), profileMap = new Map(profiles.map((profile) => [profile.id,profile]));
  const workouts = loadAssignedWorkouts().filter((assignment) => assignment.scheduledDate).map((assignment) => {
    const profile = profileMap.get(assignment.profileId) || profiles.find((item) => clientMatches(item.name,assignment.client));
    return {id:"assignment:" + assignment.id,source:"assignment",sourceId:assignment.id,type:"workout",title:assignment.programDayName || assignment.session && assignment.session.data && assignment.session.data.goalLabel || "Assigned workout",profileId:profile && profile.id || assignment.profileId || "",client:profile && profile.name || assignment.client || "Client",trainerId:profile && profile.assignedTrainerId || "",trainerName:profile && profile.assignedTrainerName || "Coaching team",tier:calendarTier(profile),date:assignment.scheduledDate,startTime:assignment.scheduledTime || "",endTime:"",status:assignmentCalendarStatus(assignment),location:"",notes:"Workout status is controlled by assignment and client logging.",scheduleHandledAt:assignment.scheduleHandledAt || "",updatedAt:assignment.updatedAt || assignment.assignedAt};
  });
  const custom = calendarExpandAll(loadCalendarEvents()).map((event) => ({source:"calendar",tier:calendarTier(profileMap.get(event.profileId)),...event}));
  const localTime = (value) => { const d = value ? new Date(value) : null; return d && !isNaN(d) ? String(d.getHours()).padStart(2,"0") + ":" + String(d.getMinutes()).padStart(2,"0") : ""; };
  const localDay = (value) => { const d = value ? new Date(value) : null; return d && !isNaN(d) ? calendarDateKey(d) : ""; };
  const shifts = (window.fit4lifeShifts || []).map((shift) => ({
    id:"shift:" + shift.id, source:"shift", sourceId:shift.id, type:"shift",
    title:(shift.staff_name || (typeof peopleName === "function" ? peopleName(shift.user_id) : "Staff")),
    client:"", profileId:"", trainerId:shift.user_id || "", trainerName:shift.staff_name || "",
    areaKey:shift.area_key || "", date:localDay(shift.starts_at), startTime:localTime(shift.starts_at),
    endTime:localTime(shift.ends_at), status:"scheduled", location:typeof workAreaName === "function" ? workAreaName(shift.area_key) : "",
    notes:shift.note || "", tier:""
  })).filter((row) => row.date);
  const areaEvents = (window.fit4lifeAreaEvents || []).map((row) => ({
    id:"area-event:" + row.id, source:"area-event", sourceId:row.id, type:row.kind || "event",
    title:row.title, client:"", profileId:"", trainerId:row.lead_user_id || "", trainerName:row.lead_name || "",
    areaKey:row.area_key || "", date:localDay(row.starts_at), startTime:localTime(row.starts_at),
    endTime:localTime(row.ends_at), status:"scheduled", location:row.location || "", notes:row.note || "", tier:""
  })).filter((row) => row.date);
  // The appointment is the anchor and the workout hangs off it. Without this, booking a
  // session and building its workout produced two chips for one real event, and a coach
  // had to work out which was which.
  const volunteers = (calendarModuleOn("volunteers") ? (window.fit4lifeVolunteerShifts || []) : []).map((row, index) => ({
    id:"volunteer:" + index, source:"volunteer-sheet", sourceId:"", type:"volunteer",
    title:(row.names || []).join(", ") || "Volunteers", client:"", profileId:"",
    trainerId:"", trainerName:"", areaKey:row.area_key || "gym",
    date:localDay(row.starts_at), startTime:localTime(row.starts_at), endTime:localTime(row.ends_at),
    status:"scheduled", location:"", notes:row.open_spots ? row.open_spots + " open" : "", tier:""
  })).filter((row) => row.date);
  const fromAreas = shifts.concat(areaEvents).concat(volunteers);
  const claimed = new Set();
  const anchored = custom.map((event) => {
    if (!WORKOUT_BEARING_TYPES.includes(event.type) || !event.profileId) return event;
    let match = event.assignmentId ? workouts.find((item) => item.sourceId === event.assignmentId && !claimed.has(item.sourceId)) : null;
    // Fall back to same client, same day. Explicit links win so a deliberate pairing
    // is never stolen by a coincidental one.
    if (!match) match = workouts.find((item) => item.profileId === event.profileId && item.date === event.date && !claimed.has(item.sourceId));
    if (!match) return {...event,workout:null};
    claimed.add(match.sourceId);
    return {...event,workout:{assignmentId:match.sourceId,title:match.title,status:match.status}};
  });
  // A dated workout with no appointment still deserves a place; it just is not anchored.
  const unanchored = workouts.filter((item) => !claimed.has(item.sourceId));
  return anchored.concat(unanchored).concat(fromAreas).sort((a,b) => String(a.date).localeCompare(String(b.date)) || String(a.startTime || "99:99").localeCompare(String(b.startTime || "99:99")) || String(a.title).localeCompare(String(b.title)));
}
function calendarEventById(eventId) { return allCoachCalendarEvents().find((event) => event.id === eventId) || null; }
function appendCalendarAudit(eventId,action,before,after,reason) {
  const identity = calendarIdentity(), audit = loadCalendarAudit();
  audit.unshift({id:"calendar-audit-" + Date.now() + "-" + Math.random().toString(16).slice(2),eventId,action,before:before || null,after:after || null,reason:String(reason || ""),actorId:identity.id,actorName:identity.name,actorRole:identity.role,createdAt:new Date().toISOString()});
  writeLocalArray(CALENDAR_AUDIT_KEY,audit,2000);
}
function createCalendarNotice(event,before,reason,requiresAction,copy) {
  const changed = before && (before.date !== event.date || before.startTime !== event.startTime), statusChanged = before && before.status !== event.status;
  const label = copy && copy.label || (changed ? "Schedule changed" : statusChanged ? "Schedule status changed" : "New calendar item");
  const detail = copy && copy.detail || (changed ? calendarDateLabel(before.date) + " → " + calendarDateLabel(event.date) + (event.startTime ? " at " + calendarFormatTime(event.startTime) : "") : (CALENDAR_STATUS_LABELS[event.status] || event.status) + (reason ? " · " + reason : ""));
  const notices = loadCalendarNotices();
  notices.unshift({id:"calendar-notice-" + Date.now() + "-" + Math.random().toString(16).slice(2),eventId:event.id,profileId:event.profileId || "",client:event.client || "Workspace",kind:"calendar_notice",label,detail,reason:String(reason || ""),requiresAction:Boolean(requiresAction),createdAt:new Date().toISOString(),resolvedAt:""});
  writeLocalArray(CALENDAR_NOTICES_KEY,notices,1000);
}
function resolveCalendarNotice(noticeId) {
  const notices = loadCalendarNotices(), notice = notices.find((item) => item.id === noticeId); if (!notice) return false;
  notice.resolvedAt = new Date().toISOString(); notice.resolvedBy = calendarIdentity().name;
  writeLocalArray(CALENDAR_NOTICES_KEY,notices,1000); releaseCoachTask("calendar-notice:" + notice.id); renderTrainerAttention();
  if (openCoachDestination.current === "actions") renderCoachModule("actions");
  showToast("Schedule update acknowledged"); return true;
}
function resolveCalendarNoticesForEvent(eventId) {
  const notices = loadCalendarNotices(); let changed = false;
  notices.forEach((notice) => { if (notice.eventId === eventId && !notice.resolvedAt) { notice.resolvedAt = new Date().toISOString(); notice.resolvedBy = calendarIdentity().name; changed = true; } });
  return !changed || writeLocalArray(CALENDAR_NOTICES_KEY,notices,1000);
}

function actionCategoryForKind(kind) {
  if (["pain","readiness"].includes(kind)) return "safety";
  if (["message","recognition"].includes(kind)) return "messages";
  if (["workout","workout_request","checkin","program","baseline","receipt_weekly","receipt_formal","consultation"].includes(kind)) return "workouts";
  if (["calendar_event","calendar_notice","session_unprepared","consult_questionnaire"].includes(kind)) return "schedule";
  if (kind === "follow_up") return "followup";
  if (["trainer_request","account_request"].includes(kind)) return "access";
  if (kind === "owner_request") return "approvals";
  return "followup";
}
function actionSourceIsResolved(item) {
  if (!item) return true;
  if (item.kind === "workout_request") {
    const request = loadWorkoutRequests().find((entry) => "workout-request:" + entry.id === item.id);
    if (!request || request.status !== "pending") return true;
    return loadAssignedWorkouts().some((assignment) => assignment.profileId === request.profileId && new Date(assignment.assignedAt || assignment.updatedAt || 0) > new Date(request.createdAt || 0));
  }
  if (item.kind === "calendar_notice") { const notice = loadCalendarNotices().find((entry) => "calendar-notice:" + entry.id === item.id); return !notice || Boolean(notice.resolvedAt); }
  if (item.kind === "calendar_event") {
    const event = calendarEventById(item.eventId);
    if (!event || ["completed","cancelled"].includes(event.status)) return true;
    return event.source === "assignment" && event.status === "missed" && Boolean(event.scheduleHandledAt);
  }
  if (item.kind === "consultation") {
    const profile = loadProfiles().find((entry) => entry.id === item.profileId), consultation = profile && profile.consultation;
    if (!consultation || consultation.status !== "submitted") return true;
    return Boolean(consultation.reviewedAt && new Date(consultation.reviewedAt) >= new Date(consultation.lastClientSubmittedAt || consultation.submittedAt || 0));
  }
  return false;
}

function reconcileWorkoutRequests() {
  const requests = loadWorkoutRequests(), assignments = loadAssignedWorkouts(); let changed = false;
  requests.forEach((request) => {
    if (request.status !== "pending") return;
    const assignment = assignments.filter((item) => item.profileId === request.profileId).sort((a,b) => String(b.assignedAt || b.updatedAt || "").localeCompare(String(a.assignedAt || a.updatedAt || "")))[0];
    if (assignment && new Date(assignment.assignedAt || assignment.updatedAt || 0) > new Date(request.createdAt || 0)) { request.status = "fulfilled"; request.resolvedAt = assignment.assignedAt || assignment.updatedAt || new Date().toISOString(); request.assignmentId = assignment.id; changed = true; }
  });
  if (changed) writeLocalArray(WORKOUT_REQUESTS_KEY,requests,500);
  return requests;
}

const legacyAttentionItemIsVisible = window.attentionItemIsVisible;
window.attentionItemIsVisible = function v6AttentionItemIsVisible(item,state) {
  const saved = state && state[item.id];
  if (!saved) return true;
  if (saved.status === "snoozed" && new Date(saved.until || 0).getTime() > Date.now()) return false;
  // Derived actions close only when their underlying message, review, request, or event is actually resolved.
  return saved.status !== "done" || !actionSourceIsResolved(item);
};

const legacyTrainerAttentionSnapshot = window.trainerAttentionSnapshot;
window.trainerAttentionSnapshot = function v6TrainerAttentionSnapshot() {
  const snapshot = legacyTrainerAttentionSnapshot(), profiles = loadProfiles(), profileMap = new Map(profiles.map((profile) => [profile.id,profile])), additions = [];
  reconcileWorkoutRequests().filter((request) => request.status === "pending").forEach((request) => {
    const profile = profileMap.get(request.profileId), alreadyAssigned = loadAssignedWorkouts().some((assignment) => assignment.profileId === request.profileId && new Date(assignment.assignedAt || assignment.updatedAt || 0) > new Date(request.createdAt || 0));
    if (!profile || alreadyAssigned) return;
    additions.push({id:"workout-request:" + request.id,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"workout_request",urgency:"high",rank:1,createdAt:request.createdAt,label:"Workout requested",detail:request.note || "Client is ready for the next coach-assigned workout.",primaryCoach:Boolean(profile.assignedTrainerId && profile.assignedTrainerId === calendarIdentity().id)});
  });
  (window.fit4lifeCloudRegistrationRequests || []).filter((request) => request.requested_role !== "trainer" && request.status === "pending").forEach((request) => additions.push({id:"account-request:" + request.id,profileId:"",client:request.full_name || request.email || "New client",trainer:"Coaching team",kind:"account_request",urgency:"normal",rank:3,createdAt:request.created_at,label:"Client access request",detail:"Verify and connect this client account before assigning work."}));
  loadCalendarNotices().filter((notice) => notice.requiresAction && !notice.resolvedAt).forEach((notice) => additions.push({id:"calendar-notice:" + notice.id,eventId:notice.eventId,profileId:notice.profileId || "",client:notice.client || "Workspace",trainer:"Coaching team",kind:"calendar_notice",urgency:"high",rank:1,createdAt:notice.createdAt,label:notice.label || "Schedule update",detail:notice.detail || notice.reason || "Review this schedule change."}));
  profiles.filter((profile) => {
    const consultation = profile.consultation;
    return consultation && consultation.status === "submitted" && (!consultation.reviewedAt || new Date(consultation.reviewedAt) < new Date(consultation.lastClientSubmittedAt || consultation.submittedAt || 0));
  }).forEach((profile) => {
    const consultation = profile.consultation, limitations = consultation.limitations && consultation.limitations.hasLimitations === "yes";
    additions.push({id:"consultation:" + profile.id + ":" + Number(consultation.revision || 1),profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"consultation",urgency:limitations ? "high" : "normal",rank:limitations ? 1 : 2,createdAt:consultation.lastClientSubmittedAt || consultation.submittedAt,label:limitations ? "Consultation limitation review" : "Trainer Consultation submitted",detail:limitations ? "Review the client-reported limitation and confirm the conservative profile filters." : "Review goals, experience, exercise preferences, and requested coaching support.",primaryCoach:Boolean(profile.assignedTrainerId && profile.assignedTrainerId === calendarIdentity().id)});
  });
  allCoachCalendarEvents().filter((event) => event.status === "missed" || event.source === "calendar" && event.type === "followup" && ["scheduled","rescheduled"].includes(event.status) && calendarDate(event.date) <= calendarDate(calendarDateKey(new Date()))).forEach((event) => additions.push({id:"calendar-event:" + event.id,eventId:event.id,profileId:event.profileId || "",client:event.client || "Workspace",trainer:event.trainerName || "Coaching team",kind:"calendar_event",urgency:event.status === "missed" ? "high" : "normal",rank:event.status === "missed" ? 1 : 3,createdAt:event.updatedAt || event.createdAt || event.date,label:event.status === "missed" ? (event.type === "workout" ? "Missed workout follow-up" : "Missed appointment follow-up") : "Scheduled follow-up due",detail:event.title + " · " + calendarDateLabel(event.date) + (event.startTime ? " at " + calendarFormatTime(event.startTime) : "")}));
  const state = loadAttentionState(), map = new Map(), messages = loadLocalArray(CLIENT_MESSAGES_KEY);
  snapshot.items.concat(additions).filter((item) => {
    if (["intake","readiness","baseline","program"].includes(item.kind)) return false;
    if (!attentionItemIsVisible(item,state) || actionSourceIsResolved(item)) return false;
    if (item.kind === "inactive" && messages.some((message) => message.profileId === item.profileId && messageSenderRole(message) !== "client" && new Date(message.createdAt || 0) > new Date(item.createdAt || 0))) return false;
    return true;
  }).forEach((item) => {
    const normalized = {...item,category:actionCategoryForKind(item.kind)};
    const existing = map.get(normalized.id); if (!existing || Number(normalized.rank || 9) < Number(existing.rank || 9)) map.set(normalized.id,normalized);
  });
  snapshot.items = [...map.values()].sort((a,b) => Number(a.rank || 9) - Number(b.rank || 9) || Number(b.primaryCoach) - Number(a.primaryCoach) || new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  snapshot.categoryCounts = Object.keys(ACTION_CATEGORY_LABELS).reduce((counts,key) => { counts[key] = key === "all" ? snapshot.items.length : snapshot.items.filter((item) => item.category === key).length; return counts; },{});
  snapshot.schedule = snapshot.categoryCounts.schedule || 0;
  return snapshot;
};

const legacyOpenCoachAttentionItem = window.openCoachAttentionItem;
window.openCoachAttentionItem = function v6OpenCoachAttentionItem(profileId,kind,itemId) {
  // Land on the tab that actually resolves this, not just on the client. The consultation
  // card lives on Client details, so dropping the coach on Overview left them hunting.
  if (kind === "consultation") {
    const profile = calendarProfile(profileId);
    if (!profile) { openCoachDestination("clients"); return; }
    openCoachDestination.current = "clients";
    selectedTrainerClient = profile.name;
    selectedInBodyScanId = "";
    trainerSummaryState = newTrainerSummaryState();
    trainerSummaryState.tab = attentionTabForKind("consultation");
    show("trainer");
    renderTrainerHub(profile.name);
    setTimeout(() => openTrainerConsultationReview(profileId),30);
    return;
  }
  if (kind === "calendar_notice") { const notice = loadCalendarNotices().find((entry) => "calendar-notice:" + entry.id === itemId); openCoachDestination("calendar"); if (notice) setTimeout(() => openCalendarEventEditor(notice.eventId),30); return; }
  if (kind === "calendar_event") { openCoachDestination("calendar"); setTimeout(() => openCalendarEventEditor(String(itemId).replace(/^calendar-event:/,"")),30); return; }
  if (kind === "workout_request") {
    const profile = calendarProfile(profileId);
    if (!profile) { openCoachDestination("clients"); return; }
    selectedTrainerClient = profile.name;
    selectedInBodyScanId = "";
    trainerSummaryState = newTrainerSummaryState();
    trainerSummaryState.tab = "workouts";
    show("trainer");
    renderTrainerHub(profile.name);
    setTimeout(() => openSelectedClientSession(),30);
    return;
  }
  if (kind === "account_request") { openCoachDestination("clients"); return; }
  legacyOpenCoachAttentionItem(profileId,kind,itemId);
};

window.updateCoachAttentionItem = function v6UpdateCoachAttentionItem(id,status) {
  const state = loadAttentionState();
  if (status === "snoozed") {
    state[id] = {status:"snoozed",until:new Date(Date.now() + 86400000).toISOString(),updatedAt:new Date().toISOString(),updatedBy:calendarIdentity().name};
    writeLocalObject(ATTENTION_STATE_KEY,state); releaseCoachTask(id); renderTrainerAttention();
    if (openCoachDestination.current === "actions") renderCoachModule("actions");
    showToast("Reminder snoozed until tomorrow"); return true;
  }
  showToast("Finish this in its source workflow; the action will close automatically");
  return false;
};

function actionQueueFilteredItems() {
  const identity = calendarIdentity(), query = coachActionCenterState.query.toLowerCase();
  return trainerAttentionSnapshot().items.filter((item) => (coachActionCenterState.category === "all" || item.category === coachActionCenterState.category)
    && (coachActionCenterState.ownership !== "mine" || item.primaryCoach || activeCoachTaskClaim(item.id) && activeCoachTaskClaim(item.id).handlerUserId === identity.id)
    && (!query || [item.client,item.trainer,item.label,item.detail].join(" ").toLowerCase().includes(query)));
}
function actionQueueRowsHtml(items,limit) {
  const shown = limit ? items.slice(0,limit) : items;
  return shown.map((item) => {
    const claim = activeCoachTaskClaim(item.id), mine = claim && claim.handlerUserId === calendarIdentity().id, claimCopy = coachTaskClaimText(item.id), canAcknowledge = item.kind === "calendar_notice";
    return '<article class="action-center-row ' + escapeHtml(item.urgency || "normal") + '"><div class="action-center-priority"><i></i><span>' + escapeHtml(ACTION_CATEGORY_LABELS[item.category] || "Follow-up") + '</span></div><div class="action-center-person"><b>' + escapeHtml(item.client || "Workspace") + (item.primaryCoach ? ' <small>Primary</small>' : '') + '</b><span>' + escapeHtml(item.trainer || "Coaching team") + ' · waiting ' + escapeHtml(attentionWaitingLabel(item.createdAt)) + '</span>' + (claimCopy ? '<em>' + escapeHtml(claimCopy) + '</em>' : '') + '</div><div class="action-center-reason"><b>' + escapeHtml(item.label) + '</b><span>' + escapeHtml(item.detail) + '</span></div><div class="action-center-actions"><button class="mini-btn primary" onclick="claimCoachTask(' + calendarJsArg(item.id) + ',' + calendarJsArg(item.profileId || "") + ',' + calendarJsArg(item.kind) + ',' + calendarJsArg(item.client || "") + ',true)">' + (claim ? mine ? "Open" : "Take over" : "Handle") + '</button><button class="mini-btn" onclick="updateCoachAttentionItem(' + calendarJsArg(item.id) + ',\'snoozed\')">Tomorrow</button>' + (canAcknowledge ? '<button class="mini-btn" onclick="resolveCalendarNotice(' + calendarJsArg(String(item.id).replace(/^calendar-notice:/,"")) + ')">Acknowledge</button>' : '<span class="action-auto-close">Auto-closes when complete</span>') + '</div></article>';
  }).join("") || '<div class="attention-empty"><b>Nothing needs action in this view.</b><br>New work appears here from the original message, workout, request, safety report, or schedule record.</div>';
}
function actionSummaryCardsHtml(attention) {
  return [
    ["safety","Safety",attention.categoryCounts.safety,"Pain and movement-changing reports"],
    ["messages","Messages",attention.categoryCounts.messages,"Client replies and recognition"],
    ["workouts","Workout work",attention.categoryCounts.workouts,"Requests, reviews, and next plans"],
    ["schedule","Schedule",attention.categoryCounts.schedule,"Missed visits and schedule changes"],
    ["approvals",window.fit4lifeCloudRole === "owner" ? "Owner approvals" : "My requests",attention.categoryCounts.approvals,"Restricted changes with an audit trail"],
    ["access","Access",attention.categoryCounts.access,"Pending client or trainer access"]
  ].map(([key,label,count,copy]) => '<button class="action-summary-card ' + (count ? "needs-action" : "") + '" onclick="openActionCenter(\'' + key + '\')"><span>' + escapeHtml(label) + '</span><b>' + Number(count || 0) + '</b><p>' + escapeHtml(copy) + '</p></button>').join("");
}
function openActionCenter(category) { coachActionCenterState.category = category || "all"; openCoachDestination("actions"); }
function setActionCenterFilter(kind,value) { coachActionCenterState[kind] = value; renderActionCenterModule(); }
function renderActionCenterModule() {
  const out = byId("coachModuleContent"), attention = trainerAttentionSnapshot(); if (!out) return;
  const categoryButtons = Object.entries(ACTION_CATEGORY_LABELS).map(([key,label]) => '<button class="action-filter-chip ' + (coachActionCenterState.category === key ? "on" : "") + '" onclick="setActionCenterFilter(\'category\',\'' + key + '\')">' + escapeHtml(label) + '<span>' + Number(attention.categoryCounts[key] || 0) + '</span></button>').join("");
  out.innerHTML = '<section class="coach-module-card action-center-shell"><div class="action-center-heading"><div><h3>One queue, tied to the real work</h3><p>Claiming prevents duplicate effort. Snoozing only delays the reminder. An item disappears after the underlying reply, review, approval, assignment, or schedule action is actually complete.</p></div><span class="attention-command-count">' + attention.items.length + '</span></div><div class="action-filter-row">' + categoryButtons + '</div><div class="action-search-row"><input class="swap-search" value="' + escapeHtml(coachActionCenterState.query) + '" placeholder="Search client, trainer, or action…" oninput="coachActionCenterState.query=this.value;renderActionCenterList()"><select onchange="setActionCenterFilter(\'ownership\',this.value)"><option value="all"' + (coachActionCenterState.ownership === "all" ? " selected" : "") + '>All shared work</option><option value="mine"' + (coachActionCenterState.ownership === "mine" ? " selected" : "") + '>Primary or claimed by me</option></select></div><div id="actionCenterList" class="action-center-list">' + actionQueueRowsHtml(actionQueueFilteredItems()) + '</div></section>'
    + (typeof renderAutomationsModule === "function"
      ? '<section class="coach-module-card" style="grid-column:1/-1"><h3>Alerts and rules</h3>'
        + '<p class="storage-note">What puts an item in the queue above.</p>' + renderAutomationsModule() + '</section>'
      : '');
}
function renderActionCenterList() { const out = byId("actionCenterList"); if (out) out.innerHTML = actionQueueRowsHtml(actionQueueFilteredItems()); }

window.renderTrainerAttention = function v6RenderTrainerAttention() {
  const attention = trainerAttentionSnapshot(), panel = byId("trainerAttentionPanel");
  if (typeof syncCoachMoreBadge === "function") setTimeout(syncCoachMoreBadge,0);
  // The Trainer Access badge used to count client account requests as well as trainer
  // ones, because both share the "access" category - so it showed a number that page
  // could never clear. Client requests are approved from the Clients directory, so they
  // are counted there instead. Categories are unchanged; only who displays them is.
  const kindCount = (kind) => attention.items.filter((item) => item.kind === kind).length;
  document.querySelectorAll("[data-attention-badge]").forEach((badge) => {
    const key = badge.dataset.attentionBadge;
    const count = key === "messages" ? attention.categoryCounts.messages
      : key === "schedule" ? attention.categoryCounts.schedule
      : key === "actions" ? attention.items.length
      : key === "access" ? kindCount("trainer_request")
      : key === "client_requests" ? kindCount("account_request")
      : attention.categoryCounts[key] || 0;
    badge.textContent = count > 99 ? "99+" : String(count); badge.classList.toggle("show",count > 0);
  });
  if (typeof syncRoleGovernanceControls === "function") syncRoleGovernanceControls();
  if (!panel) return attention;
  panel.innerHTML = '<div class="action-summary-grid">' + actionSummaryCardsHtml(attention) + '</div><section class="attention-command"><div class="attention-command-head"><div><h3>Who needs me next?</h3><p>Urgent safety and unanswered communication rise first. Every task opens the exact client and workflow that created it.</p></div><button class="small-btn primary" onclick="openActionCenter(\'all\')">Open all ' + attention.items.length + '</button></div><div class="action-center-list compact">' + actionQueueRowsHtml(attention.items,8) + '</div></section>';
  return attention;
};

function requestNextWorkout(note) {
  const profile = activeClientProfile(); if (!profile || trainerClientPreviewActive()) return showToast("Client workout requests are available from a signed-in client account");
  const pending = loadWorkoutRequests().find((request) => request.profileId === profile.id && request.status === "pending");
  if (pending) return showToast("Your coaching team already has this workout request");
  const requestId = "request-" + Date.now(), requests = loadWorkoutRequests(); requests.unshift({id:requestId,profileId:profile.id,client:profile.name,note:String(note || "I am ready for my next workout."),status:"pending",createdAt:new Date().toISOString()});
  writeLocalArray(WORKOUT_REQUESTS_KEY,requests,500);
  if (typeof notifyEvent === "function" && window.fit4lifeCloudRole === "client") notifyEvent("request",profile.id,requestId,profile.assignedTrainerId);
  renderClientProgram(profile); renderTrainerAttention(); showToast("Workout request sent to " + (profile.assignedTrainerName || "your coaching team"));
}

function ensureCalendarEventDialog() {
  let modal = byId("calendarEventModal"); if (modal) return modal;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = `<div id="calendarEventModal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="calendarEventTitle" aria-describedby="calendarEventGuidance calendarEventFeedback" aria-hidden="true">
    <div class="review-dialog calendar-event-dialog">
      <div class="calendar-modal-head"><div><span id="calendarEventSource" class="client-section-label">Calendar item</span><h2 id="calendarEventTitle">Schedule coaching work</h2><p id="calendarEventGuidance" class="calendar-modal-guidance">Every visible field below can be changed.</p></div><button class="icon-close" type="button" onclick="closeCalendarEventEditor()" aria-label="Close calendar editor">×</button></div>
      <input id="calendarEventId" type="hidden"><input id="calendarEventSourceId" type="hidden">
      <div id="calendarAssignmentSummary" class="calendar-assignment-summary" hidden></div>
      <div class="calendar-event-form">
        <div class="compact-field wide" data-calendar-assignment hidden><label for="calendarAssignmentAction">What are you doing?</label><select id="calendarAssignmentAction" onchange="syncCalendarAssignmentAction()"><option value="reschedule">Reschedule this workout</option><option value="followup">Record missed-workout follow-up</option><option value="cancel">Cancel assigned workout</option></select><span id="calendarAssignmentActionHelp" class="calendar-field-help"></span></div>
        <div class="compact-field" data-calendar-custom><label for="calendarEventType">Type</label><select id="calendarEventType"><option value="appointment">Training session</option><option value="consultation">Consultation</option><option value="followup">Follow-up</option><option value="admin">Team task</option></select></div>
        <div class="compact-field" data-calendar-custom><label for="calendarEventStatus">Status</label><select id="calendarEventStatus" onchange="syncCalendarCancelFields()"><option value="scheduled">Scheduled</option><option value="rescheduled">Rescheduled</option><option value="completed">Completed</option><option value="cancelled">Cancelled</option><option value="missed">Missed</option></select></div><div class="compact-field" data-calendar-custom id="calendarCancelWrap" style="display:none"><label for="calendarEventCancelledBy">Who cancelled?</label><select id="calendarEventCancelledBy" onchange="syncCalendarCancelFields()"><option value="client">The client</option><option value="trainer">The gym or trainer</option></select><span class="storage-note" id="calendarCancelOutcome"></span></div>
        <div class="compact-field wide" data-calendar-custom><label for="calendarEventTitleInput">Title</label><input id="calendarEventTitleInput" maxlength="100" placeholder="Training appointment or follow-up"></div>
        <div class="compact-field" data-calendar-custom><label for="calendarEventClient">Client</label><select id="calendarEventClient" onchange="calendarEventClientChanged()"></select></div><div class="compact-field" data-calendar-custom><label for="calendarEventPartner">Partner client <span style="font-weight:400;text-transform:none;letter-spacing:0">(optional)</span></label><select id="calendarEventPartner"></select></div>
        <div class="compact-field" data-calendar-custom><label for="calendarEventTrainer">Trainer</label><select id="calendarEventTrainer"></select></div>
        <div class="compact-field" data-calendar-custom data-module="facility"><label for="calendarEventArea">Area</label><select id="calendarEventArea"></select></div>
        <div class="compact-field" data-calendar-schedule><label for="calendarEventDate">Date</label><input id="calendarEventDate" type="date"></div>
        <div class="compact-field" data-calendar-schedule><label for="calendarEventStart">Start time <span class="calendar-optional">optional</span></label><input id="calendarEventStart" type="time"></div>
        <div class="compact-field" data-calendar-custom><label for="calendarEventEnd">End</label><input id="calendarEventEnd" type="time"></div> <div class="compact-field" data-calendar-custom><label for="calendarEventRepeat">Repeats</label><select id="calendarEventRepeat" onchange="syncCalendarRepeatFields()"><option value="">Does not repeat</option><option value="weekly">Every week</option><option value="fortnightly">Every 2 weeks</option><option value="monthly">Every month</option><option value="bimonthly">Every 2 months</option></select></div> <div class="compact-field" data-calendar-custom data-calendar-repeat hidden><label for="calendarEventRepeatUntil">Repeat until <span class="calendar-optional">optional</span></label><input id="calendarEventRepeatUntil" type="date"></div> <div class="compact-field wide" data-calendar-series hidden><label for="calendarEventScope">Apply this change to</label><select id="calendarEventScope"><option value="one">This event only</option><option value="future">This and all later events</option><option value="all">Every event in the series</option></select></div>
        <div class="compact-field wide" data-calendar-custom><label for="calendarEventLocation">Location</label><input id="calendarEventLocation" maxlength="100" placeholder="Gym, office, phone, or video"></div>
        <div class="compact-field wide" data-calendar-custom><label for="calendarEventNotes">Internal details</label><textarea id="calendarEventNotes" rows="3" placeholder="Preparation or coaching context"></textarea></div>
        <div class="compact-field wide"><label id="calendarEventReasonLabel" for="calendarEventReason">Reason for this schedule change</label><textarea id="calendarEventReason" rows="2" placeholder="Briefly explain why the date or time is changing"></textarea></div>
        <label class="calendar-notify-check"><input id="calendarEventNotify" type="checkbox" checked> Record a client/team schedule notice</label>
      </div>
      <div id="calendarConflictNote" class="calendar-policy-note" hidden></div>
      <div id="calendarClashNote" class="calendar-clash-note" role="status" aria-live="polite" hidden></div>
      <div id="calendarEventFeedback" class="calendar-save-feedback" role="status" aria-live="polite" hidden></div>
      <div class="tool-actions"><button id="calendarEventSaveBtn" class="small-btn primary" type="button" onclick="saveCalendarEvent()">Save calendar item</button><button class="small-btn" type="button" onclick="closeCalendarEventEditor()">Cancel</button></div>
      <details class="formal-review-box" id="calendarAuditBox"><summary>Change history</summary><div id="calendarEventAudit" class="calendar-audit-list"></div></details>
    </div>
  </div>`;
  modal = wrapper.firstElementChild; document.body.appendChild(modal);
  ["input","change"].forEach((type) => modal.addEventListener(type, (e) => { if (/^calendarEvent(Date|Start|End)$/.test(e.target.id || "")) calendarUpdateClashNote(); }));
  return modal;
}
function calendarSelectOptions() {
  const profiles = loadProfiles(), trainers = calendarTrainerOptions();
  byId("calendarEventPartner").innerHTML = '<option value="">No partner</option>' + profiles.map((profile) => '<option value="' + escapeHtml(profile.id) + '">' + escapeHtml(profile.name) + '</option>').join("");
  byId("calendarEventClient").innerHTML = '<option value="">No specific client</option>' + profiles.map((profile) => '<option value="' + escapeHtml(profile.id) + '">' + escapeHtml(profile.name) + (profile.assignedTrainerName ? ' · ' + escapeHtml(profile.assignedTrainerName) : ' · Shared') + '</option>').join("");
  byId("calendarEventTrainer").innerHTML = '<option value="">Coaching team / unassigned</option>' + trainers.map((trainer) => '<option value="' + escapeHtml(trainer.id) + '" data-name="' + escapeHtml(trainer.name) + '">' + escapeHtml(trainer.name) + '</option>').join("");
  const areaSelect = byId("calendarEventArea");
  if (areaSelect) {
    const areas = typeof workAreas === "function" ? workAreas() : [];
    areaSelect.innerHTML = '<option value="">Whole building</option>' + areas.map((area) => '<option value="' + escapeHtml(area.area_key) + '">' + escapeHtml(area.name) + '</option>').join("");
  }
}
function calendarSetFeedback(message,tone) {
  const feedback = byId("calendarEventFeedback");
  if (!feedback) { if (message) showToast(message); return false; }
  feedback.textContent = String(message || "");
  feedback.className = "calendar-save-feedback" + (tone ? " " + tone : "");
  feedback.hidden = !message;
  if (message) showToast(message);
  return Boolean(message);
}
function syncCalendarAssignmentAction() {
  const select = byId("calendarAssignmentAction"); if (!select) return;
  const action = select.value || "reschedule", rescheduling = action === "reschedule";
  document.querySelectorAll("#calendarEventModal [data-calendar-schedule]").forEach((field) => { field.hidden = !rescheduling; });
  const help = byId("calendarAssignmentActionHelp"), label = byId("calendarEventReasonLabel"), reason = byId("calendarEventReason"), guidance = byId("calendarEventGuidance"), save = byId("calendarEventSaveBtn");
  if (action === "followup") {
    help.textContent = "Use this when the workout remains missed and you want to document what happened and the next step.";
    label.textContent = "Missed-workout follow-up"; reason.placeholder = "What happened and what is the next step?";
    guidance.textContent = "Record the missed-workout follow-up without moving or deleting the assigned workout.";
    save.textContent = "Save missed-workout follow-up";
  } else if (action === "cancel") {
    help.textContent = "This closes the assignment without deleting its history.";
    label.textContent = "Reason for cancelling"; reason.placeholder = "Why is this assigned workout being cancelled?";
    guidance.textContent = "Cancel the assignment while preserving its client and audit history.";
    save.textContent = "Cancel assigned workout";
  } else {
    help.textContent = "Choose a new date or start time and explain the change.";
    label.textContent = "Reason for this schedule change"; reason.placeholder = "Briefly explain why the date or time is changing";
    guidance.textContent = "The workout stays connected to the client. Change its date or optional start time and record why.";
    save.textContent = "Save workout schedule";
  }
  calendarSetFeedback("");
}
function calendarEventClientChanged() {
  const profile = calendarProfile(byId("calendarEventClient") && byId("calendarEventClient").value), trainer = byId("calendarEventTrainer");
  if (!profile || !trainer || !profile.assignedTrainerId) return;
  if ([...trainer.options].some((option) => option.value === profile.assignedTrainerId)) trainer.value = profile.assignedTrainerId;
}
function calendarEventAuditHtml(eventId) {
  return loadCalendarAudit().filter((entry) => entry.eventId === eventId).slice(0,30).map((entry) => '<div class="calendar-audit-row"><b>' + escapeHtml(entry.action) + '</b><span>' + new Date(entry.createdAt).toLocaleString() + ' · ' + escapeHtml(entry.actorName || "Staff") + '</span>' + (entry.reason ? '<p>' + escapeHtml(entry.reason) + '</p>' : '') + '</div>').join("") || '<div class="empty-state">No earlier changes.</div>';
}
function openCalendarEventEditor(eventId,dateKey,type) {
  if (String(eventId || "").indexOf("external:") === 0) return openExternalCalendarEvent(eventId);
  const modal = ensureCalendarEventDialog(), event = eventId ? calendarEventById(eventId) : null; calendarSelectOptions();
  const identity = calendarIdentity(), sourceAssignment = event && event.source === "assignment";
  modal.classList.toggle("assignment-mode",Boolean(sourceAssignment));
  modal.querySelectorAll("[data-calendar-custom]").forEach((field) => { field.hidden = Boolean(sourceAssignment); });
  modal.querySelectorAll("[data-calendar-assignment]").forEach((field) => { field.hidden = !sourceAssignment; });
  modal.querySelectorAll("[data-calendar-schedule]").forEach((field) => { field.hidden = false; });
  // Last, because the three sweeps above unhide by mode alone. No building, no room to pick.
  modal.querySelectorAll("[data-module]").forEach((field) => { if (!calendarModuleOn(field.dataset.module)) field.hidden = true; });
  byId("calendarEventId").value = event && event.id || ""; byId("calendarEventSourceId").value = sourceAssignment ? event.sourceId : "";
  byId("calendarEventSource").textContent = sourceAssignment ? "Assigned workout · schedule" : event ? "Calendar item" : "New calendar item";
  byId("calendarEventTitle").textContent = sourceAssignment ? "Update assigned workout" : event ? "Edit " + event.title : "Schedule coaching work";
  byId("calendarEventGuidance").textContent = sourceAssignment ? "Choose the action you need, then complete the fields shown below." : "Every visible field below can be changed and saved.";
  const assignmentSummary = byId("calendarAssignmentSummary");
  assignmentSummary.hidden = !sourceAssignment;
  assignmentSummary.innerHTML = sourceAssignment ? '<div><span>Workout</span><b>' + escapeHtml(event.title || "Assigned workout") + '</b></div><div><span>Client</span><b>' + escapeHtml(event.client || "Client") + '</b></div><div><span>Coach</span><b>' + escapeHtml(event.trainerName || "Coaching team") + '</b></div><div><span>Current status</span><b>' + escapeHtml(CALENDAR_STATUS_LABELS[event.status] || event.status || "Scheduled") + '</b></div>' : "";
  byId("calendarEventType").value = sourceAssignment ? "appointment" : event && event.type || type || "appointment";
  byId("calendarEventType").disabled = false; byId("calendarEventStatus").value = event && event.status || "scheduled"; byId("calendarEventStatus").disabled = false;
  byId("calendarEventTitleInput").value = event && event.title || (type === "followup" ? "Client follow-up" : "Training appointment"); byId("calendarEventTitleInput").disabled = false;
  byId("calendarEventClient").value = event && event.profileId || ""; byId("calendarEventClient").disabled = false;
  if (byId("calendarEventPartner")) byId("calendarEventPartner").value = event && event.partnerProfileId || "";
  if (byId("calendarEventCancelledBy")) byId("calendarEventCancelledBy").value = event && event.cancelledBy || "client";
  syncCalendarCancelFields();
  byId("calendarEventTrainer").value = event ? (event.trainerId || "") : (identity.id || ""); byId("calendarEventTrainer").disabled = false;
  byId("calendarEventDate").value = event && event.date || dateKey || coachCalendarState.anchor; byId("calendarEventStart").value = event && event.startTime || ""; byId("calendarEventEnd").value = event && event.endTime || "";
  byId("calendarEventStart").disabled = false; byId("calendarEventEnd").disabled = false;
  /* An occurrence shows the series' rule, because that is what editing it will change. */
  const repeatSource = event && event.recurrenceParentId
    ? loadCalendarEvents().find((item) => item.id === event.recurrenceParentId) || event : event;
  const repeatRule = calendarRepeatRule(repeatSource);
  byId("calendarEventRepeat").value = repeatRule ? repeatRule.freq : "";
  byId("calendarEventRepeatUntil").value = repeatRule && repeatRule.until || "";
  syncCalendarRepeatFields();
  /* Only a date already inside a series can be scoped; a brand-new repeat has nothing to scope. */
  const seriesWrap = document.querySelector("[data-calendar-series]");
  const inSeries = Boolean(repeatRule && event);
  if (seriesWrap) seriesWrap.hidden = !inSeries;
  if (inSeries) byId("calendarEventScope").value = "one";
  calendarEditingOccurrence = inSeries
    ? { masterId: (event && event.recurrenceParentId) || event.id, date: event && event.date || "" } : null;
  byId("calendarEventLocation").value = event && event.location || ""; byId("calendarEventLocation").disabled = false;
  // A session booked while standing in the Pool is a Pool session until someone says otherwise.
  if (byId("calendarEventArea")) byId("calendarEventArea").value = event ? (event.areaKey || "")
    : (coachCalendarState.area || (typeof activeWorkArea === "function" ? activeWorkArea() : "") || "");
  byId("calendarEventNotes").value = event && event.notes || ""; byId("calendarEventNotes").disabled = false; byId("calendarEventReason").value = "";
  byId("calendarEventNotify").checked = true; byId("calendarEventNotify").disabled = false;
  byId("calendarAssignmentAction").value = sourceAssignment && event.status === "missed" ? "followup" : "reschedule";
  byId("calendarEventReasonLabel").textContent = "Reason for this schedule change"; byId("calendarEventReason").placeholder = "Briefly explain why the date or time is changing";
  byId("calendarEventSaveBtn").textContent = "Save calendar item"; calendarSetFeedback("");
  if (sourceAssignment) syncCalendarAssignmentAction();
  byId("calendarEventAudit").innerHTML = event ? calendarEventAuditHtml(event.id) : '<div class="empty-state">History begins after this item is saved.</div>';
  byId("calendarAuditBox").hidden = !event; calendarUpdateClashNote(); modal.classList.add("open"); modal.setAttribute("aria-hidden","false"); setTimeout(() => byId(sourceAssignment ? "calendarAssignmentAction" : "calendarEventTitleInput").focus(),20);
}
function closeCalendarEventEditor() { const modal = byId("calendarEventModal"); if (modal) { modal.classList.remove("open"); modal.setAttribute("aria-hidden","true"); } }
function calendarOverlap(event,events) {
  if (!event.trainerId || !event.startTime || ["cancelled","completed"].includes(event.status)) return null;
  const start = calendarDate(event.date,event.startTime).getTime(), end = calendarDate(event.date,event.endTime || event.startTime).getTime() + (event.endTime ? 0 : 60 * 60000);
  return events.find((candidate) => candidate.id !== event.id && candidate.date === event.date && candidate.trainerId === event.trainerId && candidate.startTime && !["cancelled","completed"].includes(candidate.status) && calendarDate(candidate.date,candidate.startTime).getTime() < end && (calendarDate(candidate.date,candidate.endTime || candidate.startTime).getTime() + (candidate.endTime ? 0 : 60 * 60000)) > start) || null;
}
// When the gym cancels, the client is owed that session back. Offering the rebooking
// immediately is the difference between a session that gets replaced and one that
// quietly disappears from the week.
function offerCancellationReschedule(event,outcome) {
  if (!outcome || !outcome.offerReschedule || !event || !event.profileId) return;
  const client = event.client || "this client";
  if (!window.confirm("That session is returned to " + client + ". Rebook their trainer day now?")) return;
  window.setTimeout(() => {
    openCalendarEventEditor("", event.date, event.type || "appointment");
    const clientSelect = byId("calendarEventClient");
    if (clientSelect) { clientSelect.value = event.profileId; calendarEventClientChanged(); }
    const title = byId("calendarEventTitleInput");
    if (title && !title.value) title.value = event.title || "Training session";
    const start = byId("calendarEventStart");
    if (start && event.startTime) start.value = event.startTime;
    calendarSetFeedback("Rebooking the session cancelled on " + calendarDateLabel(event.date,{month:"short",day:"numeric"}) + ". Choose the new date and time.","info");
  },0);
}
function syncCalendarCancelFields() {
  const wrap = byId("calendarCancelWrap"), status = byId("calendarEventStatus");
  if (!wrap || !status) return;
  const cancelled = status.value === "cancelled";
  wrap.style.display = cancelled ? "" : "none";
  if (!cancelled) return;
  const note = byId("calendarCancelOutcome"), by = byId("calendarEventCancelledBy");
  if (!note || !by) return;
  // Show the consequence before it is saved, so nobody has to remember the rule.
  const draft = { profileId:byId("calendarEventClient").value, date:byId("calendarEventDate").value, startTime:byId("calendarEventStart").value };
  note.textContent = cancellationSummaryText(draft, by.value);
}
function saveCalendarEvent() {
  if (!isFit4LifeStaff()) { calendarSetFeedback("Only approved staff can save calendar changes.","error"); return false; }
  const eventId = byId("calendarEventId").value, sourceId = byId("calendarEventSourceId").value, existing = eventId ? calendarEventById(eventId) : null, reason = byId("calendarEventReason").value.trim(), date = byId("calendarEventDate").value, startTime = byId("calendarEventStart").value;
  if (sourceId) {
    const action = byId("calendarAssignmentAction") && byId("calendarAssignmentAction").value || "reschedule", assignments = loadAssignedWorkouts(), assignment = assignments.find((item) => item.id === sourceId);
    if (!assignment) { calendarSetFeedback("This assigned workout could not be found. Refresh the page and try again.","error"); return false; }
    if (!reason) {
      calendarSetFeedback(action === "followup" ? "Add what happened and the next coaching step." : action === "cancel" ? "Add the reason for cancelling this assigned workout." : "Add the reason for changing this workout schedule.","error");
      return false;
    }
    const identity = calendarIdentity(), now = new Date().toISOString(), dateChanged = String(assignment.scheduledDate || "") !== date, timeChanged = String(assignment.scheduledTime || "") !== startTime;
    if (action === "reschedule") {
      if (!date) { calendarSetFeedback("Choose the new workout date.","error"); return false; }
      if (!dateChanged && !timeChanged) { calendarSetFeedback("Choose a different date or start time, or select “Record missed-workout follow-up” above.","error"); return false; }
      assignment.scheduledDate = date; assignment.scheduledTime = startTime; assignment.updatedAt = now; assignment.updatedBy = identity.name;
      delete assignment.scheduleHandledAt; delete assignment.scheduleHandledBy; delete assignment.scheduleFollowUpReason;
      if (!writeAssignedWorkouts(assignments)) { calendarSetFeedback("The workout schedule could not be saved. Check the browser connection and try again.","error"); return false; }
      const afterEvent = allCoachCalendarEvents().find((item) => item.id === eventId); appendCalendarAudit(eventId,"Workout rescheduled",existing,afterEvent,reason); if (byId("calendarEventNotify").checked) createCalendarNotice(afterEvent,existing,reason,true);
      closeCalendarEventEditor(); coachCalendarState.anchor = date; renderCoachCalendarModule(); renderTrainerAttention(); showToast("Workout schedule updated and recorded"); return true;
    }
    if (action === "cancel") {
      assignment.status = "cancelled"; assignment.cancelledAt = now; assignment.cancelledBy = identity.name; assignment.cancellationReason = reason; assignment.updatedAt = now; assignment.updatedBy = identity.name;
      if (!writeAssignedWorkouts(assignments)) { calendarSetFeedback("The assigned workout could not be cancelled. Check the browser connection and try again.","error"); return false; }
      resolveCalendarNoticesForEvent(eventId);
      const afterEvent = allCoachCalendarEvents().find((item) => item.id === eventId); appendCalendarAudit(eventId,"Assigned workout cancelled",existing,afterEvent,reason); if (byId("calendarEventNotify").checked) createCalendarNotice(afterEvent,existing,reason,false,{label:"Assigned workout cancelled",detail:reason});
      closeCalendarEventEditor(); renderCoachCalendarModule(); renderTrainerAttention(); showToast("Assigned workout cancelled and recorded"); return true;
    }
    assignment.scheduleHandledAt = now; assignment.scheduleHandledBy = identity.name; assignment.scheduleFollowUpReason = reason; assignment.updatedAt = now; assignment.updatedBy = identity.name;
    if (!writeAssignedWorkouts(assignments)) { calendarSetFeedback("The missed-workout follow-up could not be saved. Check the browser connection and try again.","error"); return false; }
    resolveCalendarNoticesForEvent(eventId);
    const afterEvent = allCoachCalendarEvents().find((item) => item.id === eventId); appendCalendarAudit(eventId,"Missed workout follow-up recorded",existing,afterEvent,reason); if (byId("calendarEventNotify").checked) createCalendarNotice(afterEvent,existing,reason,false,{label:"Missed workout follow-up recorded",detail:reason});
    closeCalendarEventEditor(); renderCoachCalendarModule(); renderTrainerAttention(); showToast("Missed-workout follow-up saved"); return true;
  }
  if (!date) { calendarSetFeedback("Choose a calendar date.","error"); return false; }
  const profileId = byId("calendarEventClient").value, profile = calendarProfile(profileId), trainerSelect = byId("calendarEventTrainer"), trainerOption = trainerSelect.options[trainerSelect.selectedIndex];
  const statusValue = byId("calendarEventStatus").value;
  const cancelledBy = statusValue === "cancelled" ? (byId("calendarEventCancelledBy") ? byId("calendarEventCancelledBy").value : "client") : "";
  const cancelOutcome = cancelledBy ? cancellationOutcome({ profileId, date, startTime:byId("calendarEventStart").value }, cancelledBy) : null;
  const partnerSelect = byId("calendarEventPartner"), partnerProfile = partnerSelect && partnerSelect.value ? loadProfiles().find((item) => item.id === partnerSelect.value) : null;
  const next = {id:eventId || "calendar-event-" + Date.now() + "-" + Math.random().toString(16).slice(2),source:"calendar",type:byId("calendarEventType").value,title:byId("calendarEventTitleInput").value.trim(),profileId,client:profile && profile.name || "",trainerId:trainerSelect.value,trainerName:trainerOption && trainerOption.dataset.name || trainerOption && trainerOption.textContent || "Coaching team",date,startTime:byId("calendarEventStart").value,endTime:byId("calendarEventEnd").value,status:byId("calendarEventStatus").value,location:byId("calendarEventLocation").value.trim(),areaKey:byId("calendarEventArea") ? byId("calendarEventArea").value : (existing && existing.areaKey || ""),notes:byId("calendarEventNotes").value.trim(),cancelledBy:cancelledBy,cancelRollsOver:cancelOutcome ? cancelOutcome.rollsOver : undefined,partnerProfileId:partnerProfile && partnerProfile.id || "",partnerClient:partnerProfile && partnerProfile.name || "",assignmentId:existing && existing.assignmentId || "",createdAt:existing && existing.createdAt || new Date().toISOString(),updatedAt:new Date().toISOString(),updatedBy:calendarIdentity().name};
  if (!next.title) { calendarSetFeedback("Add a clear calendar title.","error"); return false; }
  if (next.startTime && next.endTime && calendarDate(next.date,next.endTime) <= calendarDate(next.date,next.startTime)) { calendarSetFeedback("End time must be after start time.","error"); return false; }
  // endTime, title and notes left this list deliberately: making something longer or
  // rewording it is not the kind of change anyone comes back asking about.
  const changed = existing && ["date","startTime","status","trainerId","profileId"].some((key) => String(existing[key] || "") !== String(next[key] || ""));
  if (changed && !reason) { calendarSetFeedback("Add the reason for this schedule or status change.","error"); return false; }
  if (existing && (existing.date !== next.date || existing.startTime !== next.startTime) && next.status === "scheduled") next.status = "rescheduled";
  const conflict = calendarOverlap(next,allCoachCalendarEvents());
  if (conflict && !window.confirm((next.trainerName || "This trainer") + " already has “" + conflict.title + "” at that time. Save anyway?")) return false;
  const seriesWrap = document.querySelector("[data-calendar-series]");
  const scope = seriesWrap && !seriesWrap.hidden && byId("calendarEventScope") ? byId("calendarEventScope").value : "all";
  const events = calendarApplySeriesSave(loadCalendarEvents(), next, scope);
  if (!writeLocalArray(CALENDAR_EVENTS_KEY,events,2000)) { calendarSetFeedback("The calendar item could not be saved. Check the browser connection and try again.","error"); return false; }
  const action = !existing ? "Created" : existing.date !== next.date || existing.startTime !== next.startTime ? "Rescheduled" : existing.status !== next.status ? "Status changed" : "Updated";
  appendCalendarAudit(next.id,action,existing,next,reason);
  if (byId("calendarEventNotify").checked) createCalendarNotice(next,existing,reason,Boolean(existing && (next.status === "missed" || next.status === "cancelled" || existing.date !== next.date || existing.startTime !== next.startTime)));
  if (next.status === "completed") {
    const notices = loadCalendarNotices(); notices.forEach((notice) => { if (notice.eventId === next.id && !notice.resolvedAt) notice.resolvedAt = new Date().toISOString(); }); writeLocalArray(CALENDAR_NOTICES_KEY,notices,1000);
  }
  closeCalendarEventEditor(); coachCalendarState.anchor = next.date; offerCancellationReschedule(next,cancelOutcome); renderCoachCalendarModule(); renderTrainerAttention(); showToast(action === "Created" ? "Calendar item created" : "Calendar change saved with history"); return true;
}

/* Who is working and who is coming in, as two switches, plus which room. */
function volunteerSyncNoteHtml() {
  if (!calendarModuleOn("volunteers")) return "";
  const state = window.fit4lifeVolunteerSync;
  if (!state || !state.last_synced_at) return "";
  const minutes = Math.round((Date.now() - new Date(state.last_synced_at).getTime()) / 60000);
  // Half an hour is well past the fifteen-minute sweep, so something has stopped.
  const stale = minutes > 30;
  if (!stale) return "";
  return '<p class="calendar-sync-warning">Volunteer sheet last read '
    + (minutes < 90 ? minutes + " minutes ago" : Math.round(minutes / 60) + " hours ago")
    + '. What you see may be out of date.</p>';
}

function calendarScopeBarHtml() {
  const areas = typeof workAreas === "function" ? workAreas() : [];
  const chip = (on, label, onclick) => '<button type="button" class="chip' + (on ? " on" : "") + '" onclick="' + onclick + '">' + escapeHtml(label) + '</button>';
  return '<div class="calendar-scope">'
    + '<div class="chips">'
    + chip(!coachCalendarState.hideShifts, "Trainer shifts", "toggleCalendarLayer('shifts')")
    + chip(!coachCalendarState.hideClients, "Client schedule", "toggleCalendarLayer('clients')")
    + (calendarIdentity().id ? chip(coachCalendarState.trainer === calendarIdentity().id, "Only mine", "toggleCalendarLayer('mine')") : "")
    + (typeof loadCalendarFeeds === "function" && loadCalendarFeeds().length ? chip(!coachCalendarState.hideExternal, "My calendars", "toggleCalendarLayer('external')") : "")
    + (typeof openCalendarFeeds === "function" ? '<button type="button" class="chip calendar-connect" onclick="openCalendarFeeds()">+ Connect a calendar</button>' : "")
    + '</div>'
    + (areas.length > 1 ? '<div class="chips">'
      + chip(!coachCalendarState.area, "All areas", "setCalendarArea('')")
      + areas.map((area) => chip(coachCalendarState.area === area.area_key, area.name, "setCalendarArea('" + escapeHtml(area.area_key) + "')")).join('')
      + '</div>' : '')
    + '</div>';
}

function toggleCalendarLayer(which) {
  if (which === "shifts") coachCalendarState.hideShifts = !coachCalendarState.hideShifts;
  else if (which === "external") coachCalendarState.hideExternal = !coachCalendarState.hideExternal;
  else if (which === "mine") { const me = calendarIdentity().id; coachCalendarState.trainer = coachCalendarState.trainer === me ? "" : me; }
  else coachCalendarState.hideClients = !coachCalendarState.hideClients;
  renderCoachCalendarModule();
}

function setCalendarArea(key) {
  coachCalendarState.areaChosen = true;
  coachCalendarState.area = coachCalendarState.area === key ? "" : key;
  renderCoachCalendarModule();
}

/* Which side of the building an event belongs to. A stamp on the event wins; failing
   that the client's own areas decide, so a gym-only client's session never lands on the
   pool calendar. Nothing known shows everywhere - the same choice as the roster, because
   an appointment nobody can see is worse than one on an extra screen. */
function calendarEventAreas(event, profile) {
  if (!event) return [];
  if (event.areaKey) return [String(event.areaKey)];
  const who = profile === undefined && event.profileId && typeof calendarProfile === "function"
    ? calendarProfile(event.profileId) : profile;
  const areas = who && Array.isArray(who.areas) ? who.areas : [];
  return areas.filter(Boolean).map(String);
}
function calendarEventInArea(event, areaKey, profile) {
  if (!areaKey) return true;
  const areas = calendarEventAreas(event, profile);
  return !areas.length || areas.indexOf(String(areaKey)) >= 0;
}
// Everything the area you are looking at should see. One profile lookup for the whole
// list rather than one per event.
function calendarEventsHere(events) {
  const source = Array.isArray(events) ? events : allCoachCalendarEvents();
  const key = coachCalendarState.area;
  if (!key) return source;
  const people = new Map(loadProfiles().map((profile) => [profile.id, profile]));
  return source.filter((event) => calendarEventInArea(event, key, event.profileId ? (people.get(event.profileId) || null) : null));
}
function calendarGroupMatches(event, profile) {
  const want = coachCalendarState.group; if (!want) return true;
  /* Shifts and outside calendars belong to no client group; they stay visible. */
  if (!event.profileId) return true;
  const group = clientGroupName(profile && profile.clientGroup).toLowerCase();
  return want === "__none" ? !group : group === want.toLowerCase();
}
function calendarEventMatches(event) {
  const profile = calendarProfile(event.profileId);
  const hour = event.startTime ? Number(String(event.startTime).split(":")[0]) : -1;
  const timeMatches = !coachCalendarState.time || coachCalendarState.time === "all_day" && hour < 0 || coachCalendarState.time === "morning" && hour >= 0 && hour < 12 || coachCalendarState.time === "afternoon" && hour >= 12 && hour < 17 || coachCalendarState.time === "evening" && hour >= 17;
  // Two switches on top of the existing filters: the rota, and the people coming in.
  if (coachCalendarState.hideShifts && CALENDAR_SHIFT_TYPES.includes(event.type)) return false;
  if (coachCalendarState.hideExternal && event.source === "external") return false;
  if (coachCalendarState.hideClients && CALENDAR_CLIENT_TYPES.includes(event.type)) return false;
  if (!calendarEventInArea(event, coachCalendarState.area, profile)) return false;
  return (!coachCalendarState.client || event.profileId === coachCalendarState.client)
    && (!coachCalendarState.trainer || event.source === "external" || (coachCalendarState.trainer === "__shared" ? !event.trainerId : event.trainerId === coachCalendarState.trainer))
    && (!coachCalendarState.type || event.type === coachCalendarState.type)
    && (!coachCalendarState.status || event.status === coachCalendarState.status)
    && (!coachCalendarState.tier || calendarTier(profile) === coachCalendarState.tier)
    && calendarGroupMatches(event, profile)
    && timeMatches;
}
/* ---------- solo-day follow-up ---------- */
// Trainers already know they should check in; writing thirty personal messages is what
// does not happen. So the app does the remembering AND the first draft, built from the
// client's own logged data, and the trainer sends it in one tap after a glance.
//
// Triggered by exception, never by the calendar. A task per solo day would be sixty
// items a week for a full roster, which is how a queue stops being read.
const FOLLOW_UP_SILENCE_DAYS = 5;
function lastCoachContactAt(profileId) {
  const messages = loadLocalArray(CLIENT_MESSAGES_KEY)
    .filter((message) => message.profileId === profileId && messageSenderRole(message) !== "client")
    .sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  return messages.length ? messages[0].createdAt : "";
}
function soloWorkoutsAwaitingFollowUp(profile) {
  if (!profile) return [];
  const lastContact = lastCoachContactAt(profile.id);
  return assignmentsForClient(profile.id).filter((assignment) => {
    if (!["completed","reviewed"].includes(assignmentStatus(assignment)) || !assignment.completedAt) return false;
    if (assignment.followUpSentAt) return false;
    // Only sessions the client ran alone; a trainer day was already a conversation.
    if (assignment.scheduledDate && isTrainerDay(profile.id,assignment.scheduledDate)) return false;
    return !lastContact || new Date(assignment.completedAt) > new Date(lastContact);
  }).sort((a,b) => String(b.completedAt).localeCompare(String(a.completedAt)));
}
// Why this client, right now. Returns null when nothing warrants contact.
function followUpReasonFor(profile) {
  const pending = soloWorkoutsAwaitingFollowUp(profile);
  if (!pending.length) return null;
  const latest = pending[0], review = latest.clientReview || {};
  const painful = painLevelInfo(review.painLevel || review.pain,review.movementChanged).rank > PAIN_LEVELS.green.rank;
  if (painful) return { key:"pain", urgency:"urgent", rank:1, assignment:latest, label:"Reported discomfort training alone" };
  if (Number(review.difficulty) >= 9) return { key:"hard", urgency:"high", rank:2, assignment:latest, label:"Found their solo session very hard" };
  if (Number(review.energy) <= 2) return { key:"flat", urgency:"high", rank:2, assignment:latest, label:"Low energy on their solo session" };
  if (review.completion === "stopped") return { key:"stopped", urgency:"high", rank:2, assignment:latest, label:"Stopped their solo session early" };
  const lastContact = lastCoachContactAt(profile.id);
  const quietDays = lastContact ? (Date.now() - new Date(lastContact).getTime()) / 86400000 : Infinity;
  if (quietDays >= FOLLOW_UP_SILENCE_DAYS) return { key:"quiet", urgency:"normal", rank:4, assignment:latest, label:"Trained alone and has not heard from a coach" };
  return null;
}
// The draft is the whole point: specific enough that sending it unedited is reasonable.
function draftFollowUpMessage(profile,reason) {
  if (!profile || !reason) return "";
  const first = String(profile.name || "there").trim().split(/\s+/)[0];
  const assignment = reason.assignment || {}, review = assignment.clientReview || {};
  const data = assignment.session && assignment.session.data;
  const title = (data && data.goalLabel) || "your last workout";
  const when = assignment.completedAt ? new Date(assignment.completedAt).toLocaleDateString([], {weekday:"long"}) : "recently";
  // Name something they actually did, so it reads as a coach who was paying attention.
  const logged = loadProgress()
    .filter((entry) => entry && entry.type === "set" && entry.sessionId && assignment.session && entry.sessionId === assignment.session.sessionId)
    .map((entry) => entry.label).filter(Boolean);
  const movement = logged[0] || (data && data.blocks && data.blocks[0] && data.blocks[0].items && data.blocks[0].items[0] && data.blocks[0].items[0].name) || "";
  const did = movement ? " Nice work getting through the " + String(movement).toLowerCase() + "." : "";
  const bodies = {
    pain: "Hi " + first + " — I saw you flagged some discomfort during " + title + " on " + when + ". Before your next session, can you tell me where it was and whether it changed how the movement felt? We'll adjust the plan around it.",
    hard: "Hi " + first + " — " + title + " on " + when + " looked like a tough one." + did + " Was it the load, the pace, or just a rough day? I can dial it in either way.",
    flat: "Hi " + first + " — you logged low energy on " + when + "." + did + " How's sleep and food been this week? Worth adjusting the next one if you're running on empty.",
    stopped: "Hi " + first + " — looks like " + title + " on " + when + " got cut short. No problem at all; tell me what happened and we'll pick it back up.",
    quiet: "Hi " + first + " — checking in after your solo session on " + when + "." + did + " How did it feel, and is anything getting in the way this week?"
  };
  return bodies[reason.key] || bodies.quiet;
}
function followUpCandidates() {
  return loadProfiles().map((profile) => {
    const reason = followUpReasonFor(profile);
    return reason ? { profile, reason, draft:draftFollowUpMessage(profile,reason) } : null;
  }).filter(Boolean).sort((a,b) => (a.reason.rank || 9) - (b.reason.rank || 9));
}
// Surfaced through the Action Center like every other piece of coaching work.
function followUpAttentionItems() {
  return followUpCandidates().map((item) => ({
    id:"follow_up:" + item.reason.key + ":" + (item.reason.assignment && item.reason.assignment.id || item.profile.id),
    profileId:item.profile.id, client:item.profile.name,
    trainer:item.profile.assignedTrainerName || "Coaching team",
    kind:"follow_up", urgency:item.reason.urgency, rank:item.reason.rank,
    createdAt:(item.reason.assignment && item.reason.assignment.completedAt) || new Date().toISOString(),
    label:item.reason.label, detail:"A message is drafted and ready to send."
  }));
}
function sendDraftedFollowUp(profileId) {
  if (!requireTrainerMutation("message a client")) return null;
  const profile = loadProfiles().find((item) => item.id === profileId); if (!profile) return null;
  const reason = followUpReasonFor(profile); if (!reason) { showToast("Nothing needs a follow-up for " + profile.name); return null; }
  const box = byId("followUpDraftBody");
  const body = (box && box.value.trim()) || draftFollowUpMessage(profile,reason);
  if (!body) return null;
  const identity = currentAccountIdentity(), messages = loadLocalArray(CLIENT_MESSAGES_KEY);
  messages.unshift({ id:"message-" + Date.now(), profileId:profile.id, client:profile.name, from:"coach",
    senderRole:identity.role === "owner" ? "owner" : "trainer", senderUserId:identity.id || "",
    senderName:identity.displayName, recipientRole:"client", recipientName:profile.name,
    body, createdAt:new Date().toISOString(), followUpReason:reason.key });
  if (!writeLocalArray(CLIENT_MESSAGES_KEY,messages,1000)) return null;
  // Mark the workout so the same session never prompts twice.
  if (reason.assignment && reason.assignment.id) {
    const assignments = loadAssignedWorkouts(), index = assignments.findIndex((item) => item.id === reason.assignment.id);
    if (index >= 0) { assignments[index] = { ...assignments[index],followUpSentAt:new Date().toISOString() }; writeAssignedWorkouts(assignments); }
  }
  closeFollowUpDraft(); renderTrainerAttention();
  showToast("Follow-up sent to " + profile.name);
  return true;
}
function openFollowUpDraft(profileId) {
  const profile = loadProfiles().find((item) => item.id === profileId); if (!profile) return;
  const reason = followUpReasonFor(profile); if (!reason) { showToast("Nothing needs a follow-up for " + profile.name); return; }
  let modal = byId("followUpModal");
  if (!modal) {
    const wrapper = document.createElement("div");
    wrapper.innerHTML = '<div id="followUpModal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="followUpTitle" aria-hidden="true">'
      + '<div class="review-dialog follow-up-dialog"><h2 id="followUpTitle">Follow-up</h2>'
      + '<p id="followUpWhy" class="calendar-summary-when"></p>'
      + '<textarea id="followUpDraftBody" rows="6"></textarea>'
      + '<span class="storage-note">Edit anything before sending. It arrives in the client\'s messages.</span>'
      + '<div class="tool-actions"><button class="small-btn primary" id="followUpSendBtn">Send</button>'
      + '<button class="small-btn" onclick="closeFollowUpDraft()">Cancel</button></div></div></div>';
    modal = wrapper.firstElementChild; document.body.appendChild(modal);
  }
  byId("followUpTitle").textContent = profile.name;
  byId("followUpWhy").textContent = reason.label;
  byId("followUpDraftBody").value = draftFollowUpMessage(profile,reason);
  const send = byId("followUpSendBtn");
  send.onclick = () => sendDraftedFollowUp(profile.id);
  modal.classList.add("open"); modal.setAttribute("aria-hidden","false");
}
function closeFollowUpDraft() {
  const modal = byId("followUpModal");
  if (modal) { modal.classList.remove("open"); modal.setAttribute("aria-hidden","true"); }
}
/* ---------- trainer days vs solo days ---------- */
// A trainer day is simply a day the client has a booked session. Everything else they
// have been programmed is a day they train alone - which is a different workout, not
// just a different label.
function isTrainerDay(profileId,dateKey,events) {
  if (!profileId || !dateKey) return false;
  const source = Array.isArray(events) ? events : allCoachCalendarEvents();
  return source.some((event) => (event.profileId === profileId || event.partnerProfileId === profileId)
    && event.date === dateKey && BILLABLE_CALENDAR_TYPES.includes(event.type) && event.status !== "cancelled");
}
/* ---------- cancellations ---------- */
// Whether a cancelled session returns to the client's weekly balance depends on who
// cancelled and how much notice there was. Getting this wrong costs a client a session
// they paid for, so the rules are explicit rather than inferred.
const CANCEL_NOTICE_HOURS = 12;
function cancellationHoursNotice(event) {
  if (!event || !event.date) return null;
  const when = calendarDate(event.date, event.startTime || "23:59");
  if (Number.isNaN(when.getTime())) return null;
  return (when.getTime() - Date.now()) / 3600000;
}
// Returns whether the session rolls over (returns to the balance) and why.
function cancellationOutcome(event, cancelledBy) {
  const meta = membershipTierMeta(loadProfiles().find((item) => item.id === (event && event.profileId)));
  const hours = cancellationHoursNotice(event);
  if (cancelledBy === "trainer") {
    // Flex clients are not assigned a fixed trainer - their coach is whoever is on the
    // floor - so "the trainer cancelled" is not a thing that can happen to them.
    if (meta.family === "flex") {
      return { rollsOver:hours == null || hours >= CANCEL_NOTICE_HOURS, reason:"Flex sessions follow the client-notice rule; there is no assigned trainer to cancel.", offerReschedule:false };
    }
    return { rollsOver:true, reason:"Cancelled by the gym, so the session is returned to the client.", offerReschedule:true };
  }
  if (hours == null) return { rollsOver:true, reason:"No session time recorded, so the client keeps the session.", offerReschedule:false };
  if (hours >= CANCEL_NOTICE_HOURS) {
    return { rollsOver:true, reason:"Cancelled with more than " + CANCEL_NOTICE_HOURS + " hours' notice.", offerReschedule:false };
  }
  return { rollsOver:false, reason:"Cancelled inside " + CANCEL_NOTICE_HOURS + " hours, so the session is used.", offerReschedule:false };
}
function cancellationSummaryText(event, cancelledBy) {
  const outcome = cancellationOutcome(event, cancelledBy);
  return (outcome.rollsOver ? "Session returns to their week. " : "Session counts as used. ") + outcome.reason;
}
/* ---------- weekly session balance (booked vs owed) ---------- */
// The calendar's real job is not "what is booked" but "what is booked versus what
// this client paid for". A Premium client at 2 of 3 booked is a session the gym owes
// and has not delivered, which is invisible on an ordinary calendar.
function sessionsBookedForWeek(profileId,weekStartKey,events) {
  if (!profileId || !weekStartKey) return 0;
  const source = Array.isArray(events) ? events : allCoachCalendarEvents();
  return source.filter((event) => {
    // A partner session is one slot booked by two people, and it draws down the
    // entitlement of both. Counting only the primary client would leave every partner
    // permanently showing as unbooked.
    if (event.profileId !== profileId && event.partnerProfileId !== profileId) return false;
    if (!BILLABLE_CALENDAR_TYPES.includes(event.type)) return false;
    // A cancellation only frees the session up if it rolled over. A late client
    // cancellation is a session the gym held open, so it still counts against the week.
    if (event.status === "cancelled" && event.cancelRollsOver !== false) return false;
    return membershipWeekStartKey(event.date) === weekStartKey;
  }).length;
}
function weeklySessionBalance(profile,weekStartKey,events) {
  const entitled = entitledSessionsPerWeek(profile);
  const booked = sessionsBookedForWeek(profile && profile.id,weekStartKey,events);
  const gap = Math.max(0,entitled - booked);
  const meta = membershipTierMeta(profile);
  // Pay-as-you-go and unset tiers have no weekly cadence, so they cannot be short.
  const tracked = entitled > 0;
  return { profileId:profile && profile.id || "", client:profile && profile.name || "", tier:meta.id, tierLabel:meta.label, tierShort:meta.short,
           entitled, booked, gap, tracked, status: !tracked ? "untracked" : gap === 0 ? "met" : booked === 0 ? "none" : "short" };
}
function weeklySessionBalances(weekStartKey,events) {
  const source = calendarEventsHere(events);
  const here = coachCalendarState.area && typeof profileInArea === "function"
    ? loadProfiles().filter((profile) => profileInArea(profile, coachCalendarState.area)) : loadProfiles();
  return here.map((profile) => weeklySessionBalance(profile,weekStartKey,source))
    .filter((row) => row.tracked)
    .sort((a,b) => (b.gap - a.gap) || String(a.client).localeCompare(String(b.client)));
}
function weeklyBalancePanelHtml(weekStartKey,events) {
  const rows = weeklySessionBalances(weekStartKey,events), owed = rows.filter((row) => row.gap > 0);
  const total = owed.reduce((sum,row) => sum + row.gap,0);
  const head = '<div class="balance-head"><b>Sessions owed this week</b><span>' + (total ? total + ' unbooked across ' + owed.length + ' client' + (owed.length === 1 ? '' : 's') : 'Every tracked client is fully booked') + '</span></div>';
  if (!owed.length) return '<section class="coach-module-card weekly-balance good">' + head + '</section>';
  const list = owed.slice(0,12).map((row) => '<button type="button" class="balance-row" onclick="openCalendarClient(' + calendarJsArg(row.profileId) + ',\'workout\')">'
    + (calendarUsesTiers() ? '<span class="tier-badge tier-' + escapeHtml(row.tier || 'unset') + '">' + escapeHtml(row.tierShort) + '</span>' : '')
    + '<b>' + escapeHtml(row.client) + '</b>'
    + '<span class="balance-count' + (row.booked === 0 ? ' none' : '') + '">' + row.booked + ' of ' + row.entitled + '</span></button>').join("");
  return '<section class="coach-module-card weekly-balance">' + head + '<div class="balance-list">' + list + '</div>'
    + (owed.length > 12 ? '<p class="storage-note">' + (owed.length - 12) + ' more not shown.</p>' : '') + '</section>';
}
/* ---------- session readiness signals ---------- */
// These feed the EXISTING Action Center rather than adding another alert surface.
// The calendar answers "when is it"; the Action Center answers "what needs me". Same
// data, two questions - so the signal is generated once, here, and routed there.
function calendarDayOffsetKey(offset) {
  const date = new Date(); date.setHours(12,0,0,0); date.setDate(date.getDate() + offset);
  return calendarDateKey(date);
}
// A booked session with nothing built, close enough that it matters today.
function upcomingSessionAttentionItems() {
  const horizon = [calendarDayOffsetKey(0),calendarDayOffsetKey(1)];
  const events = allCoachCalendarEvents(), profiles = loadProfiles(), items = [];
  events.forEach((event) => {
    if (!event.profileId || !horizon.includes(event.date)) return;
    if (["cancelled","completed","missed"].includes(event.status)) return;
    const profile = profiles.find((item) => item.id === event.profileId); if (!profile) return;
    const when = event.date === horizon[0] ? "today" : "tomorrow";
    if (WORKOUT_BEARING_TYPES.includes(event.type) && !event.workout) {
      items.push({ id:"session_unprepared:" + event.id, profileId:profile.id, client:profile.name,
        trainer:event.trainerName || profile.assignedTrainerName || "Coaching team",
        kind:"session_unprepared", urgency:when === "today" ? "urgent" : "high", rank:when === "today" ? 1 : 2,
        createdAt:event.date, label:"Session " + when + " has no workout",
        detail:(event.startTime ? calendarFormatTime(event.startTime) + " · " : "") + "Build the workout before this session starts." });
    }
    if (event.type === "consultation" && !clientConsultationComplete(profile)) {
      items.push({ id:"consult_questionnaire:" + event.id, profileId:profile.id, client:profile.name,
        trainer:event.trainerName || profile.assignedTrainerName || "Coaching team",
        kind:"consult_questionnaire", urgency:"high", rank:2, createdAt:event.date,
        label:"Consultation " + when + ", questionnaire not submitted",
        detail:"Chase the questionnaire before the consultation so the session is useful." });
    }
  });
  return items;
}
/* ---------- daily prep ---------- */
// The same data asked the way a coach actually starts the day.
function dailyPrepSummary(dateKey) {
  const events = calendarEventsHere().filter((event) => event.date === dateKey && !["cancelled"].includes(event.status));
  const sessions = events.filter((event) => WORKOUT_BEARING_TYPES.includes(event.type));
  return { dateKey, total:events.length, sessions:sessions.length,
           unprepared:sessions.filter((event) => !event.workout).length,
           consults:events.filter((event) => event.type === "consultation").length };
}
function dailyPrepRowHtml(label,dateKey) {
  const prep = dailyPrepSummary(dateKey);
  if (!prep.total) return '<button type="button" class="prep-row quiet" onclick="setCoachCalendarAnchor(' + calendarJsArg(dateKey) + ',\'day\')"><b>' + escapeHtml(label) + '</b><span>Nothing scheduled</span></button>';
  const bits = [prep.sessions + ' session' + (prep.sessions === 1 ? '' : 's')];
  if (prep.consults) bits.push(prep.consults + ' consultation' + (prep.consults === 1 ? '' : 's'));
  return '<button type="button" class="prep-row' + (prep.unprepared ? ' needs' : '') + '" onclick="setCoachCalendarAnchor(' + calendarJsArg(dateKey) + ',\'day\')">'
    + '<b>' + escapeHtml(label) + '</b><span>' + escapeHtml(bits.join(' · ')) + '</span>'
    + (prep.unprepared ? '<em>' + prep.unprepared + ' without a workout</em>' : '<em class="ready">All prepared</em>') + '</button>';
}
function dailyPrepPanelHtml() {
  return '<section class="coach-module-card daily-prep"><div class="balance-head"><b>Prep</b><span>What needs building before it happens</span></div>'
    + '<div class="prep-list">' + dailyPrepRowHtml("Today",calendarDayOffsetKey(0)) + dailyPrepRowHtml("Tomorrow",calendarDayOffsetKey(1)) + '</div></section>';
}
/* ---------- one badge per client ---------- */
// A cluster of dots recreates the noise problem on a smaller surface, so a client shows
// only their single highest-priority open item.
const CLIENT_BADGE_TONES = { urgent:"urgent", high:"soon", normal:"info" };
function clientAttentionBadge(profileId) {
  if (!profileId || typeof trainerAttentionSnapshot !== "function") return null;
  let snapshot; try { snapshot = trainerAttentionSnapshot(); } catch (error) { return null; }
  const mine = (snapshot.items || []).filter((item) => item.profileId === profileId);
  if (!mine.length) return null;
  const order = { urgent:0, high:1, normal:2 };
  const top = mine.slice().sort((a,b) => (order[a.urgency] == null ? 3 : order[a.urgency]) - (order[b.urgency] == null ? 3 : order[b.urgency])
    || (Number(a.rank) || 9) - (Number(b.rank) || 9))[0];
  // Informational items do not earn a badge; they live in the record until they matter.
  if (!["urgent","high"].includes(top.urgency)) return null;
  return { tone:CLIENT_BADGE_TONES[top.urgency] || "info", label:top.label || "Needs attention", count:mine.length };
}
function clientAttentionBadgeHtml(profileId) {
  const badge = clientAttentionBadge(profileId); if (!badge) return "";
  return '<span class="client-alert-badge ' + escapeHtml(badge.tone) + '" title="' + escapeHtml(badge.label) + '">' + escapeHtml(badge.label) + '</span>';
}
/* ---------- session summary popover ---------- */
// Tapping a session used to open the full edit form. What a coach actually needs first
// is a short answer to "what is this and is it ready?" - with the one action that
// closes the gap. Editing stays one tap further in.
let pendingCalendarAppointment = null;
function ensureCalendarSummaryDialog() {
  let modal = byId("calendarSummaryModal"); if (modal) return modal;
  const wrapper = document.createElement("div");
  wrapper.innerHTML = '<div id="calendarSummaryModal" class="modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="calendarSummaryTitle" aria-hidden="true">'
    + '<div class="review-dialog calendar-summary-dialog">'
    + '<h2 id="calendarSummaryTitle">Session</h2>'
    + '<p id="calendarSummaryWhen" class="calendar-summary-when"></p>'
    + '<div id="calendarSummaryBody"></div>'
    + '<div class="tool-actions" id="calendarSummaryActions"></div>'
    + '</div></div>';
  modal = wrapper.firstElementChild;
  document.body.appendChild(modal);
  return modal;
}
function calendarSummaryRow(label,value,tone) {
  return '<div class="summary-row' + (tone ? " " + tone : "") + '"><span>' + escapeHtml(label) + '</span><b>' + escapeHtml(value) + '</b></div>';
}
function calendarLastSessionSummary(profile) {
  if (!profile) return "";
  const done = assignmentsForClient(profile.id)
    .filter((item) => ["completed","reviewed"].includes(assignmentStatus(item)) && item.completedAt)
    .sort((a,b) => String(b.completedAt).localeCompare(String(a.completedAt)))[0];
  if (!done) return "";
  const review = done.clientReview || {}, bits = [];
  if (review.difficulty) bits.push("Difficulty " + review.difficulty + "/10");
  if (review.energy) bits.push("Energy " + review.energy + "/5");
  if (!bits.length) return "";
  const painful = painLevelInfo(review.painLevel || review.pain,review.movementChanged).rank > PAIN_LEVELS.green.rank;
  return calendarSummaryRow("Last session",bits.join(" · "),painful ? "warn" : "");
}
function openCalendarSessionSummary(eventId) {
  if (String(eventId || "").indexOf("external:") === 0) return openExternalCalendarEvent(eventId);
  const event = calendarEventById(eventId); if (!event) return;
  // A workout with no appointment has nothing to summarise; go straight to its record.
  if (event.source === "assignment") { openCalendarEventEditor(eventId); return; }
  const modal = ensureCalendarSummaryDialog();
  const profile = event.profileId ? loadProfiles().find((item) => item.id === event.profileId) : null;
  const who = event.partnerClient ? event.client + " + " + event.partnerClient : event.client || "No client";
  byId("calendarSummaryTitle").textContent = who;
  byId("calendarSummaryWhen").textContent = [CALENDAR_TYPE_LABELS[event.type] || "Session",
    calendarDateLabel(event.date,{weekday:"long",month:"short",day:"numeric"}),
    event.startTime ? calendarFormatTime(event.startTime) : ""].filter(Boolean).join(" · ");

  let body = "";
  // Safety comes first and is never softened.
  const hold = profile && typeof unresolvedClientSafetyHold === "function" ? unresolvedClientSafetyHold(profile) : null;
  if (hold) body += '<div class="summary-alert">Unresolved pain or discomfort needs trainer review before this session.</div>';

  if (event.type === "consultation") {
    body += calendarSummaryRow("Questionnaire",
      profile && clientConsultationComplete(profile) ? clientConsultationStatusLabel(profile) : "Not submitted yet",
      profile && clientConsultationComplete(profile) ? "" : "warn");
  } else if (WORKOUT_BEARING_TYPES.includes(event.type)) {
    if (event.workout) {
      const assignment = loadAssignedWorkouts().find((item) => item.id === event.workout.assignmentId);
      body += calendarSummaryRow("Workout",event.workout.title,"");
      body += calendarSummaryRow("Status",assignmentStatusLabel(assignment || {status:event.workout.status}),"");
      const lifts = assignment ? clientSessionExercises(assignment.session && assignment.session.data).map((entry) => entry.exercise.name) : [];
      if (lifts.length) body += calendarSummaryRow("Main work",lifts.slice(0,3).join(" · ") + (lifts.length > 3 ? " +" + (lifts.length - 3) : ""),"");
    } else {
      body += '<div class="summary-alert soft">No workout has been built for this session yet.</div>';
    }
  }

  if (profile) {
    if (WORKOUT_BEARING_TYPES.includes(event.type)) body += calendarSummaryRow("Session type","With a trainer","");
    const baseline = baselineStateForProfile(profile);
    if (baseline.missing && baseline.missing.length) {
      body += calendarSummaryRow("Still needs baseline",baseline.missing.map((domain) => BASELINE_DOMAIN_LABELS[domain] || domain).join(" · "),"");
    }
    body += calendarLastSessionSummary(profile);
  }
  byId("calendarSummaryBody").innerHTML = body || '<div class="empty-state">Nothing else to show for this item.</div>';

  const actions = [];
  if (WORKOUT_BEARING_TYPES.includes(event.type) && profile && !event.workout) {
    actions.push('<button class="small-btn primary" onclick="calendarBuildWorkoutFor(' + calendarJsArg(event.id) + ')">Build a workout</button>');
  }
  if (profile) actions.push('<button class="small-btn" onclick="closeCalendarSummary();openCalendarClient(' + calendarJsArg(profile.id) + ',\'overview\')">Open client</button>');
  actions.push('<button class="small-btn" onclick="closeCalendarSummary();openCalendarEventEditor(' + calendarJsArg(event.id) + ')">Edit details</button>');
  actions.push('<button class="small-btn" onclick="closeCalendarSummary()">Close</button>');
  byId("calendarSummaryActions").innerHTML = actions.join("");

  modal.classList.add("open"); modal.setAttribute("aria-hidden","false");
}
function closeCalendarSummary() {
  const modal = byId("calendarSummaryModal");
  if (modal) { modal.classList.remove("open"); modal.setAttribute("aria-hidden","true"); }
}
// One tap from an empty session to a prefilled builder. The appointment is remembered
// so the workout that gets assigned lands on this date and links back to this booking,
// rather than the coach having to reschedule it afterwards.
function calendarBuildWorkoutFor(eventId) {
  const event = calendarEventById(eventId); if (!event || !event.profileId) return;
  const profile = loadProfiles().find((item) => item.id === event.profileId); if (!profile) return;
  pendingCalendarAppointment = { eventId:event.id, profileId:profile.id, date:event.date };
  // Built from a booked session, so a coach is present for it.
  if (state && state.solo) state.solo.soloDay = false;
  closeCalendarSummary();
  selectedTrainerClient = profile.name;
  if (typeof openSelectedClientSession === "function") openSelectedClientSession();
  showToast("Building for " + profile.name + " · " + calendarDateLabel(event.date,{month:"short",day:"numeric"}));
}
// Called after a workout is assigned, to attach it to the appointment it was built for.
function linkPendingAppointment(assignment) {
  if (!pendingCalendarAppointment || !assignment) return;
  if (assignment.profileId !== pendingCalendarAppointment.profileId) return;
  assignment.scheduledDate = pendingCalendarAppointment.date;
  const events = loadCalendarEvents(), index = events.findIndex((item) => item.id === pendingCalendarAppointment.eventId);
  if (index >= 0) { events[index] = {...events[index],assignmentId:assignment.id}; writeLocalArray(CALENDAR_EVENTS_KEY,events,2000); }
  pendingCalendarAppointment = null;
}
function calendarEventChip(event) {
  const tier = event.tier || "unset";
  // A partner session is one slot with two names on it, not two bookings.
  const who = event.partnerClient ? event.client + " + " + event.partnerClient : event.client;
  const heading = who ? who + " \u00b7 " + event.title : event.title;
  // Only a session that can carry a workout reports whether one is attached. A
  // consultation showing "no workout" would be noise, not a warning.
  const carries = WORKOUT_BEARING_TYPES.includes(event.type);
  // An unanchored workout is one the client runs on their own.
  const soloTag = event.source === "assignment" && event.profileId && !isTrainerDay(event.profileId,event.date)
    ? '<span class="chip-solo">On their own</span>' : '';
  const workoutTag = !carries ? ''
    : event.workout ? '<span class="chip-workout ready">' + escapeHtml(event.workout.title) + '</span>'
    : '<span class="chip-workout missing">No workout yet</span>';
  return '<button class="calendar-event-chip ' + escapeHtml(event.type) + ' ' + escapeHtml(event.status) + ' tier-' + escapeHtml(tier) + (carries && !event.workout ? ' needs-workout' : '') + '" onclick="openCalendarSessionSummary(\'' + escapeHtml(event.id) + '\')"><span>' + escapeHtml(event.startTime ? calendarFormatTime(event.startTime) : event.type === "workout" ? "Workout" : "All day") + '</span><b>' + escapeHtml(heading) + '</b><em class="chip-foot">' + (calendarUsesTiers() ? '<span class="tier-badge tier-' + escapeHtml(tier) + '">' + escapeHtml(calendarTierShort(event.tier)) + '</span>' : '') + workoutTag + soloTag + escapeHtml(event.trainerName || "Shared team") + '</em></button>';
}
function calendarRangeLabel() {
  const anchor = calendarDate(coachCalendarState.anchor);
  if (coachCalendarState.view === "day") return anchor.toLocaleDateString([],{weekday:"long",month:"long",day:"numeric",year:"numeric"});
  if (coachCalendarState.view === "month") return anchor.toLocaleDateString([],{month:"long",year:"numeric"});
  if (coachCalendarState.view === "agenda") return "Upcoming and recent schedule";
  const start = calendarStartOfWeek(anchor), end = calendarAddDays(start,6); return start.toLocaleDateString([],{month:"short",day:"numeric"}) + " – " + end.toLocaleDateString([],{month:"short",day:"numeric",year:"numeric"});
}
// A real time grid: an hour column with events positioned by their clock time, rather than
// a list that happens to be sorted. Only trainer-attended items are placed - sessions and
// consultations - because the main calendar is "who is coming in", and programmed workouts
// a client does alone would bury that.
const CALENDAR_GRID_START_HOUR = 5;
const CALENDAR_GRID_END_HOUR = 23;
const CALENDAR_ATTENDED_TYPES = ["appointment","consultation"];
/* Everything the grid draws a block for. Attended types stay their own list because the
   weekly session count is about clients turning up, not about who was rostered. */
const CALENDAR_PLACED_TYPES = CALENDAR_ATTENDED_TYPES.concat(["shift","lesson","clinic","training","meeting","cleaning","closure","event","external"]);
/* Volunteers shade the background rather than taking a block, because they are cover
   rather than an appointment. */
const CALENDAR_BAND_TYPES = ["volunteer"];
function calendarMinutes(value) {
  const match = String(value || "").match(/^(\d{1,2}):(\d{2})$/);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function calendarAttendedEvents(events) {
  return (events || []).filter((event) => CALENDAR_PLACED_TYPES.includes(event.type) && calendarMinutes(event.startTime) != null);
}
function calendarHourColumnHtml(allDaySlots) {
  let rows = allDaySlots ? '<div class="calendar-hours-allday">No time</div>' : "";
  for (let hour = CALENDAR_GRID_START_HOUR; hour <= CALENDAR_GRID_END_HOUR; hour++) {
    const label = (hour % 12 === 0 ? 12 : hour % 12) + (hour < 12 ? "am" : "pm");
    rows += '<div class="calendar-hour"><span>' + label + '</span></div>';
  }
  return '<div class="calendar-hours">' + rows + '</div>';
}
/* ---------- the bands behind the blocks ----------
   Two questions a block cannot answer: is this room staffed right now, and are the
   volunteers in. Staffed shades itself from the shifts, because asking anyone to enter
   their own cover twice is how it stops being true. */
/* One hour on the grid. The stylesheet draws the lines from --calendar-hour-h and this
   positions the events; the two must stay equal or every event sits off its line. It was
   written as a bare 44 in five places AND declared here as a constant nothing used. */
const CALENDAR_PIXELS_PER_HOUR = 44;

const calendarTopFor = (minutes) => ((minutes - CALENDAR_GRID_START_HOUR * 60) / 60) * CALENDAR_PIXELS_PER_HOUR;

function calendarMergeSpans(spans) {
  const sorted = spans.filter((span) => span && span.end > span.start).sort((a, b) => a.start - b.start);
  const merged = [];
  sorted.forEach((span) => {
    const last = merged[merged.length - 1];
    if (last && span.start <= last.end) last.end = Math.max(last.end, span.end);
    else merged.push({ start: span.start, end: span.end });
  });
  return merged;
}

function calendarBandsHtml(dateKey, events) {
  const onDay = (events || []).filter((event) => event.date === dateKey && calendarMinutes(event.startTime) != null);
  const spanOf = (event) => ({ start: calendarMinutes(event.startTime), end: calendarMinutes(event.endTime) || calendarMinutes(event.startTime) + 60 });
  const staffed = calendarMergeSpans(onDay.filter((event) => event.type === "shift").map(spanOf));
  const volunteers = calendarModuleOn("volunteers")
    ? calendarMergeSpans(onDay.filter((event) => event.type === "volunteer").map(spanOf)) : [];
  const band = (span, kind, label) => {
    const top = calendarTopFor(span.start), height = ((span.end - span.start) / 60) * CALENDAR_PIXELS_PER_HOUR;
    if (height <= 0) return "";
    return '<div class="calendar-band band-' + kind + '" style="top:' + top.toFixed(1) + 'px;height:' + height.toFixed(1) + 'px"'
      + ' aria-hidden="true"><span>' + escapeHtml(label) + '</span></div>';
  };
  return staffed.map((span) => band(span, "staffed", "Staffed")).join("")
    + volunteers.map((span) => band(span, "volunteer", "Volunteers in")).join("");
}

/* Events sharing an hour must sit side by side. Without a column for each, every block is drawn
   at the same coordinates and the last one painted hides the rest outright: a double-booked 06:00
   shows one client, and the others cannot be seen or clicked at all. */
function calendarLayoutColumns(events) {
  const spans = (events || []).map((event) => {
    const start = calendarMinutes(event.startTime), end = calendarMinutes(event.endTime);
    return { event, start, end: end != null && end > start ? end : start + 60 };
  }).sort((a, b) => a.start - b.start || a.end - b.end);
  const out = [];
  let cluster = [], clusterEnd = -1;
  const flush = () => {
    if (!cluster.length) return;
    const ends = [];
    cluster.forEach((span) => {
      let index = ends.findIndex((free) => free <= span.start);
      if (index < 0) { ends.push(span.end); index = ends.length - 1; } else ends[index] = span.end;
      span.col = index;
    });
    cluster.forEach((span) => out.push({ event: span.event, col: span.col, cols: ends.length }));
    cluster = []; clusterEnd = -1;
  };
  spans.forEach((span) => {
    if (cluster.length && span.start >= clusterEnd) flush();
    cluster.push(span);
    clusterEnd = Math.max(clusterEnd, span.end);
  });
  flush();
  return out;
}

function calendarPlacedEventHtml(event, layout) {
  const start = calendarMinutes(event.startTime);
  const end = calendarMinutes(event.endTime);
  const top = ((start - CALENDAR_GRID_START_HOUR * 60) / 60) * CALENDAR_PIXELS_PER_HOUR;
  // A missing or backwards end time still gets a readable block rather than a sliver.
  const minutes = end != null && end > start ? end - start : 60;
  const height = Math.max(22, (minutes / 60) * CALENDAR_PIXELS_PER_HOUR);
  const tier = typeof calendarTier === "function" ? calendarTier(loadProfiles().find((p) => p.id === event.profileId)) : "unset";
  const cols = layout && layout.cols > 1 ? layout.cols : 1, col = layout && layout.col || 0;
  const place = cols > 1
    ? "left:" + (col * (100 / cols)).toFixed(2) + "%;width:calc(" + (100 / cols).toFixed(2) + "% - 4px);right:auto;"
    : "";
  // The type decides the colour, and every block says what it is in words too, because a
  // trainer who cannot tell the green from the red still has to read the schedule.
  const typeLabel = event.feedName || CALENDAR_TYPE_LABELS[event.type] || "";
  return '<button class="calendar-slot kind-' + escapeHtml(event.type || "event") + ' tier-' + escapeHtml(tier) + ' status-' + escapeHtml(event.status || "scheduled")
    + '" style="' + place + 'top:' + top.toFixed(1) + 'px;height:' + height.toFixed(1) + 'px" data-calendar-open="' + escapeHtml(event.id) + '"'
    + ' title="' + escapeHtml((event.client || event.title) + " \u00b7 " + typeLabel + " \u00b7 " + (event.startTime || "")) + '">'
    + (event.type === "closure" ? '<b class="closed-stamp">CLOSED</b>' : '<b>' + escapeHtml(event.client || event.title) + '</b>')
    + '<small>' + escapeHtml(event.startTime || "") + (typeLabel ? " \u00b7 " + typeLabel : "")
    + (event.workout ? " \u00b7 \u25b8 " + escapeHtml(event.workout.title || "workout ready") : "") + '</small></button>';
}
/* How many untimed slots the tallest day needs: at most 3, the last one becoming "+N more". */
const CALENDAR_ALLDAY_MAX = 3, CALENDAR_ALLDAY_CHIP_PX = 30;
function calendarAllDaySlots(dateKeys, events, types) {
  const most = Math.max(0, ...dateKeys.map((key) => (events || []).filter((event) => event.date === key
    && types.includes(event.type) && calendarMinutes(event.startTime) == null).length));
  return Math.min(CALENDAR_ALLDAY_MAX, most);
}
function calendarAllDayStyle(slots) { return slots ? ' style="--calendar-allday-h:' + (slots * CALENDAR_ALLDAY_CHIP_PX + 8) + 'px"' : ''; }
/* The main calendar also shows solo workouts, as untimed items only: a workout has a
   day, not an hour, so it never takes a slot in the grid. */
const CALENDAR_MAIN_TYPES = CALENDAR_PLACED_TYPES.concat(["workout"]);
function calendarDayColumnHtml(dateKey, events, label, options) {
  const settings = options || {};
  const types = settings.types || CALENDAR_PLACED_TYPES;
  const pool = (events || []).filter((event) => event.date === dateKey && types.includes(event.type));
  // A programmed workout carries no clock time - it is "do this today", not "be here at
  // four". Timed things are placed in the grid; untimed ones sit as a chip above the day,
  // which is the only honest way to show something with a date but no hour.
  const timed = pool.filter((event) => calendarMinutes(event.startTime) != null)
    .sort((a, b) => calendarMinutes(a.startTime) - calendarMinutes(b.startTime));
  const untimed = pool.filter((event) => calendarMinutes(event.startTime) == null);
  const height = (CALENDAR_GRID_END_HOUR - CALENDAR_GRID_START_HOUR + 1) * CALENDAR_PIXELS_PER_HOUR;
  const slots = Number(settings.allDaySlots) || 0;
  const shown = slots && untimed.length > slots ? untimed.slice(0, slots - 1) : untimed;
  const chipText = (event) => (settings.showClient && event.client ? event.client + " \u00b7 " : "") + (event.title || "Workout");
  const chips = shown.map((event) => '<button type="button" class="calendar-allday type-' + escapeHtml(event.type)
    + '" data-calendar-open="' + escapeHtml(event.id) + '" title="' + escapeHtml(chipText(event)) + '">' + escapeHtml(chipText(event)) + '</button>').join("")
    + (shown.length < untimed.length ? '<button type="button" class="calendar-allday calendar-allday-more" onclick="setCoachCalendarAnchor(\'' + escapeHtml(dateKey) + '\',\'agenda\')">+'
      + (untimed.length - shown.length) + ' more</button>' : '');
  return '<div class="calendar-daycol">' + (label ? '<div class="calendar-daycol-head">' + label + '</div>' : '')
    /* Opt-out, not opt-in: a caller that forgets this silently drops every dated-but-untimed
       workout, which is what the trainer week and day views were doing. */
    /* Every day in a grid gets the same band height, so 9am is level across the week and
       nothing untimed sits beside the 5am label. */
    + (settings.allDayRow !== false && slots ? '<div class="calendar-allday-row">' + chips + '</div>' : '')
    + '<div class="calendar-daycol-body" style="height:' + height + 'px" data-calendar-day="' + escapeHtml(dateKey) + '">'
    + calendarBandsHtml(dateKey, events)
    + (dateKey === calendarDateKey(new Date()) ? '<div class="calendar-now" aria-hidden="true" style="top:' + calendarTopFor(calendarNowMinutes()).toFixed(1) + 'px"></div>' : '')
    + calendarLayoutColumns(timed).map((item) => calendarPlacedEventHtml(item.event, item)).join("")
    + (pool.length ? "" : '<span class="calendar-daycol-empty">' + escapeHtml(settings.emptyLabel || "Nobody booked") + '</span>') + '</div></div>';
}

/* ---------- one client's own week ---------- */
// The main calendar deliberately shows only trainer-attended sessions, because volume. At
// one-client scale there is no volume problem, so this view adds the workouts they are
// meant to do on their own - which is the question a coach actually asks of a client page.
const CLIENT_CALENDAR_TYPES = ["appointment","consultation","workout"];
let clientCalendarAnchor = "";
function shiftClientCalendar(days) {
  clientCalendarAnchor = calendarDateKey(calendarAddDays(calendarDate(clientCalendarAnchor || calendarDateKey(new Date())), days));
  if (typeof renderTrainerHub === "function") renderTrainerHub(selectedTrainerClient || "");
  return false;
}
let clientWeekSlots = 0;
function clientWeekCalendarHtml(profile) {
  if (!profile) return "";
  const anchor = calendarDate(clientCalendarAnchor || calendarDateKey(new Date()));
  const start = calendarStartOfWeek(anchor), today = calendarDateKey(new Date());
  const days = Array.from({length:7},(_,index) => calendarAddDays(start,index));
  const mine = allCoachCalendarEvents().filter((event) => event.profileId === profile.id);
  const week = mine.filter((event) => days.some((date) => calendarDateKey(date) === event.date));
  const sessions = week.filter((event) => CALENDAR_ATTENDED_TYPES.includes(event.type)).length;
  const workouts = week.filter((event) => event.type === "workout").length;
  return '<section class="analysis-panel client-week-calendar"><div class="analysis-panel-head">'
    + '<div><h4 class="analysis-section-title">This client\u2019s week</h4>'
    + '<p>' + sessions + ' with a trainer \u00b7 ' + workouts + ' to do on their own</p></div>'
    + '<div class="tool-actions"><button class="mini-btn" onclick="return shiftClientCalendar(-7)">\u2039</button>'
    + '<button class="mini-btn" onclick="return shiftClientCalendar(0)">This week</button>'
    + '<button class="mini-btn" onclick="return shiftClientCalendar(7)">\u203a</button></div></div>'
    + (() => { const keys = days.map(calendarDateKey); clientWeekSlots = calendarAllDaySlots(keys, week, CLIENT_CALENDAR_TYPES); return ""; })()
    + '<div class="calendar-timegrid week client" data-calendar-profile="' + escapeHtml(profile.id) + '"><div class="calendar-timegrid-body"' + calendarAllDayStyle(clientWeekSlots) + '>' + calendarHourColumnHtml(clientWeekSlots)
    + days.map((date) => { const key = calendarDateKey(date);
        return calendarDayColumnHtml(key,week,'<span' + (key === today ? ' class="is-today"' : '') + '>'
          + escapeHtml(date.toLocaleDateString([],{weekday:"short"})) + ' ' + date.getDate() + '</span>',
          { types:CLIENT_CALENDAR_TYPES, emptyLabel:"\u2014", allDaySlots:clientWeekSlots }); }).join("")
    + '</div></div></section>';
}
let dayViewSlots = 0;
function calendarGridHtml(events) {
  const anchor = calendarDate(coachCalendarState.anchor), today = calendarDateKey(new Date());
  if (coachCalendarState.view === "day") {
    const dateKey = calendarDateKey(anchor);
    return '<section class="calendar-timegrid"><div class="calendar-timegrid-head"><b>'
      + escapeHtml(calendarDateLabel(dateKey,{weekday:"long",month:"long",day:"numeric"})) + '</b>'
      + '<button class="mini-btn" onclick="openCalendarEventEditor(\'\',\'' + dateKey + '\')">+ Schedule</button></div>'
      + (() => { dayViewSlots = calendarAllDaySlots([dateKey], events, CALENDAR_MAIN_TYPES); return ""; })()
      + '<div class="calendar-timegrid-body"' + calendarAllDayStyle(dayViewSlots) + '>' + calendarHourColumnHtml(dayViewSlots)
      + calendarDayColumnHtml(dateKey,events,"",{ types:CALENDAR_MAIN_TYPES, allDaySlots:dayViewSlots, showClient:true }) + '</div></section>';
  }
  if (coachCalendarState.view === "legacyday") {
    const dateKey = calendarDateKey(anchor), dayEvents = events.filter((event) => event.date === dateKey);
    return '<section class="calendar-day-view"><div class="calendar-day-heading"><b>' + calendarDateLabel(dateKey,{weekday:"long",month:"long",day:"numeric"}) + '</b><button class="mini-btn" onclick="openCalendarEventEditor(\'\',\'' + dateKey + '\')">+ Add here</button></div><div class="calendar-day-events">' + (dayEvents.map(calendarEventChip).join("") || '<div class="calendar-empty">No scheduled work.</div>') + '</div></section>';
  }
  if (coachCalendarState.view === "agenda") {
    const floor = calendarAddDays(anchor,-14), ceiling = calendarAddDays(anchor,60), visible = events.filter((event) => calendarDate(event.date) >= floor && calendarDate(event.date) <= ceiling), groups = new Map();
    visible.forEach((event) => { if (!groups.has(event.date)) groups.set(event.date,[]); groups.get(event.date).push(event); });
    return '<section class="calendar-agenda">' + ([...groups.entries()].map(([dateKey,items]) => '<div class="calendar-agenda-day"><div><b>' + calendarDateLabel(dateKey,{weekday:"short",month:"short",day:"numeric"}) + '</b><span>' + items.length + ' item' + (items.length === 1 ? '' : 's') + '</span></div><section>' + items.map(calendarEventChip).join("") + '</section></div>').join("") || '<div class="calendar-empty">No schedule items in the next 60 days.</div>') + '</section>';
  }
  if (coachCalendarState.view === "month") {
    const first = new Date(anchor.getFullYear(),anchor.getMonth(),1,12), start = calendarStartOfWeek(first), days = Array.from({length:42},(_,index) => calendarAddDays(start,index));
    return '<div class="calendar-month-head">' + ["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map((day) => '<span>' + day + '</span>').join("") + '</div><div class="calendar-month-grid">' + days.map((date) => { const dateKey = calendarDateKey(date), dayEvents = events.filter((event) => event.date === dateKey), outside = date.getMonth() !== anchor.getMonth(); return '<section class="calendar-month-day' + (dateKey === today ? ' today' : '') + (outside ? ' outside' : '') + (dayEvents.length ? ' has-events' : '') + '"><button class="calendar-day-number" onclick="setCoachCalendarAnchor(\'' + dateKey + '\',\'day\')">' + date.getDate() + '</button>' + dayEvents.slice(0,3).map(calendarEventChip).join("") + (dayEvents.length > 3 ? '<button class="calendar-more" onclick="setCoachCalendarAnchor(\'' + dateKey + '\',\'day\')">+' + (dayEvents.length - 3) + ' more</button>' : '') + '</section>'; }).join("") + '</div>';
  }
  if (coachCalendarState.view === "week") {
    const weekStart = calendarStartOfWeek(anchor);
    const weekDays = Array.from({length:7},(_,index) => calendarAddDays(weekStart,index));
    const slots = calendarAllDaySlots(weekDays.map(calendarDateKey), events, CALENDAR_MAIN_TYPES);
    return '<section class="calendar-timegrid week"><div class="calendar-timegrid-body"' + calendarAllDayStyle(slots) + '>' + calendarHourColumnHtml(slots)
      + weekDays.map((date) => { const key = calendarDateKey(date);
          return calendarDayColumnHtml(key,events,'<span' + (key === today ? ' class="is-today"' : '') + '>'
            + escapeHtml(date.toLocaleDateString([],{weekday:"short"})) + ' ' + date.getDate() + '</span>',
            { types:CALENDAR_MAIN_TYPES, allDaySlots:slots, showClient:true }); }).join("")
      + '</div></section>';
  }
  const start = calendarStartOfWeek(anchor), days = Array.from({length:7},(_,index) => calendarAddDays(start,index));
  return '<div class="calendar-week-grid">' + days.map((date) => { const dateKey = calendarDateKey(date), dayEvents = events.filter((event) => event.date === dateKey); return '<section class="calendar-week-day' + (dateKey === today ? ' today' : '') + '"><div class="calendar-week-head"><button onclick="setCoachCalendarAnchor(\'' + dateKey + '\',\'day\')"><span>' + date.toLocaleDateString([],{weekday:"short"}) + '</span><b>' + date.getDate() + '</b></button><button class="mini-btn" onclick="openCalendarEventEditor(\'\',\'' + dateKey + '\')">+</button></div><div>' + (dayEvents.map(calendarEventChip).join("") || '<span class="calendar-empty">Open</span>') + '</div></section>'; }).join("") + '</div>';
}
function setCoachCalendarView(view) { coachCalendarState.view = view; coachCalendarState.viewChosen = true; renderCoachCalendarModule(); }
function setCoachCalendarAnchor(dateKey,view) { coachCalendarState.anchor = dateKey; if (view) coachCalendarState.view = view; renderCoachCalendarModule(); }
function moveCoachCalendar(direction) {
  const anchor = calendarDate(coachCalendarState.anchor), amount = coachCalendarState.view === "month" ? 1 : coachCalendarState.view === "week" ? 7 : 1;
  if (coachCalendarState.view === "month") anchor.setMonth(anchor.getMonth() + direction); else anchor.setDate(anchor.getDate() + amount * direction);
  coachCalendarState.anchor = calendarDateKey(anchor); renderCoachCalendarModule();
}
function setCalendarFilter(key,value) { coachCalendarState[key] = value; renderCoachCalendarModule(); }
/* Only the kinds this branch can actually have. */
function calendarTypeFilterEntries() {
  return Object.entries(CALENDAR_TYPE_LABELS).filter(([type]) => {
    if (type === "volunteer") return calendarModuleOn("facility") && calendarModuleOn("volunteers");
    return CALENDAR_FACILITY_TYPES.includes(type) ? calendarModuleOn("facility") : true;
  });
}
function calendarFilterSelect(id,label,key,options) { return '<label class="calendar-filter"><span>' + escapeHtml(label) + '</span><select id="' + id + '" onchange="setCalendarFilter(\'' + key + '\',this.value)"><option value="">All ' + escapeHtml(label.toLowerCase()) + '</option>' + options.map(([value,text]) => '<option value="' + escapeHtml(value) + '"' + (coachCalendarState[key] === value ? ' selected' : '') + '>' + escapeHtml(text) + '</option>').join("") + '</select></label>'; }
// A seven-column week grid cannot work at phone width - it needs roughly 1085px.
// Rather than shrinking it into something unreadable, phones open on the agenda,
// which is a vertical list and the right shape for a small screen. A trainer who
// picks another view keeps it; this only changes the starting point.
function calendarIsNarrowViewport() {
  return typeof window !== "undefined" && typeof window.matchMedia === "function"
    ? window.matchMedia("(max-width: 767px)").matches
    : false;
}
function applyCalendarViewportDefault() {
  if (coachCalendarState.viewChosen) return;
  /* Day, not agenda: agenda has no time columns, so drag-to-move and drag-to-resize do not
     exist there. Day is the only single-column view that keeps them. */
  if (calendarIsNarrowViewport() && ["week","agenda"].includes(coachCalendarState.view)) coachCalendarState.view = "day";
  else if (!calendarIsNarrowViewport() && ["day","agenda"].includes(coachCalendarState.view)) coachCalendarState.view = "week";
}
/* ---------- what the big calendars do on open ---------- */
function calendarNowMinutes() { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); }
/* Open at the hour that matters (an hour before now, or 7am on another day), then keep
   wherever the trainer scrolled to across redraws. */
function calendarAfterRender(root) {
  const body = root && root.querySelector(".operational-calendar .calendar-timegrid-body");
  if (body) {
    const viewKey = coachCalendarState.view + ":" + coachCalendarState.anchor;
    const showsToday = !!body.querySelector(".calendar-now");
    body.scrollTop = coachCalendarState.scrollKey === viewKey && coachCalendarState.scrollTop != null
      ? coachCalendarState.scrollTop
      : Math.max(0, calendarTopFor(showsToday ? calendarNowMinutes() - 60 : 7 * 60));
    coachCalendarState.scrollKey = viewKey; coachCalendarState.scrollTop = body.scrollTop;
    body.addEventListener("scroll", () => { coachCalendarState.scrollTop = body.scrollTop; }, { passive: true });
  }
  calendarBindSwipe(root && root.querySelector(".operational-calendar"));
  if (!window.calendarNowTicker) window.calendarNowTicker = setInterval(() => {
    document.querySelectorAll(".calendar-now").forEach((line) => { line.style.top = calendarTopFor(calendarNowMinutes()).toFixed(1) + "px"; });
  }, 60000);
}
/* Swipe sideways to the next or previous day or week, unless the grid itself scrolls
   sideways there, or an event is being dragged. */
function calendarSwipeDirection(dx, dy, ms) {
  return Math.abs(dx) >= 60 && Math.abs(dy) < Math.abs(dx) * 0.5 && ms < 700 ? (dx < 0 ? 1 : -1) : 0;
}
function calendarBindSwipe(card) {
  if (!card || card.dataset.swipeBound) return;
  card.dataset.swipeBound = "yes";
  let start = null;
  card.addEventListener("touchstart", (e) => {
    if (e.touches.length !== 1) { start = null; return; }
    let el = e.target, sideways = false;
    while (el && el !== card) { if (el.scrollWidth > el.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(el).overflowX)) { sideways = true; break; } el = el.parentElement; }
    start = sideways || e.target.closest("input,select,textarea,.modal-backdrop") ? null : { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
  }, { passive: true });
  card.addEventListener("touchend", (e) => {
    if (!start || calendarDrag) { start = null; return; }
    const t = e.changedTouches[0], dir = calendarSwipeDirection(t.clientX - start.x, t.clientY - start.y, Date.now() - start.t);
    start = null;
    if (dir) { calendarSuppressClickUntil = Date.now() + 400; moveCoachCalendar(dir); }
  }, { passive: true });
}
/* Booking over a lecture or a dentist visit is the mistake a merged calendar exists to
   stop. A warning, not a block: he may be skipping it. */
function calendarExternalClashes(dateKey, startTime, endTime) {
  if (!dateKey || !startTime || typeof externalCalendarEvents !== "function") return [];
  const s0 = calendarMinutes(startTime), e0 = calendarMinutes(endTime) || s0 + 60;
  return externalCalendarEvents().filter((ev) => ev.date === dateKey).filter((ev) => {
    if (!ev.startTime) return false;
    const s1 = calendarMinutes(ev.startTime), e1 = calendarMinutes(ev.endTime) || s1 + 60;
    return s0 < e1 && s1 < e0;
  });
}
function calendarUpdateClashNote() {
  const note = byId("calendarClashNote"); if (!note) return;
  const val = (id) => (byId(id) && byId(id).value) || "";
  const clashes = calendarExternalClashes(val("calendarEventDate"), val("calendarEventStart"), val("calendarEventEnd"));
  note.hidden = !clashes.length;
  note.textContent = clashes.length ? "Clashes with " + clashes.slice(0, 2).map((ev) => ev.title + " (" + ev.feedName + ", "
    + calendarFormatTime(ev.startTime) + ")").join(" and ") + (clashes.length > 2 ? " and " + (clashes.length - 2) + " more" : "") + "." : "";
}

function renderCoachCalendarModule() {
  const out = byId("coachModuleContent"); if (!out) return;
  applyCalendarViewportDefault();
  const profiles = loadProfiles(), trainers = calendarTrainerOptions(), tiers = [...new Set(profiles.map(calendarTier))].filter(Boolean).sort((a,b) => calendarTierLabel(a).localeCompare(calendarTierLabel(b))), allEvents = allCoachCalendarEvents().concat(typeof externalCalendarEvents === "function" ? externalCalendarEvents() : []), events = allEvents.filter(calendarEventMatches);
  const upcoming = events.filter((event) => calendarDate(event.date) >= calendarDate(calendarDateKey(new Date())) && !["cancelled","completed"].includes(event.status)).length, missed = events.filter((event) => event.status === "missed").length;
  const views = ["day","week","month","agenda"].map((view) => '<button class="calendar-view-btn ' + (coachCalendarState.view === view ? "on" : "") + '" onclick="setCoachCalendarView(\'' + view + '\')">' + view[0].toUpperCase() + view.slice(1) + '</button>').join("");
  out.innerHTML = '<section class="coach-module-card operational-calendar"><div class="calendar-topbar"><div><span class="client-section-label">Operational calendar</span><h3>' + escapeHtml(calendarRangeLabel()) + '</h3><p>Appointments, assigned workouts, and coaching follow-ups share one schedule. Shared clients remain visible to every approved trainer.</p></div><div class="tool-actions"><button class="small-btn" onclick="setCoachCalendarAnchor(\'' + calendarDateKey(new Date()) + '\')">Today</button><button class="small-btn primary" onclick="openCalendarEventEditor()">+ Schedule</button></div></div><div class="calendar-stats"><div><b>' + upcoming + '</b><span>Upcoming</span></div><div><b>' + missed + '</b><span>Missed / follow-up</span></div><div><b>' + events.filter((event) => event.type === "workout").length + '</b><span>Assigned workouts</span></div><div><b>' + events.filter((event) => event.type === "appointment").length + '</b><span>Appointments</span></div></div><div class="calendar-controls"><div class="calendar-range-controls"><button onclick="moveCoachCalendar(-1)" aria-label="Previous">‹</button><button onclick="moveCoachCalendar(1)" aria-label="Next">›</button><button class="calendar-today-btn" onclick="setCoachCalendarAnchor(calendarDateKey(new Date()))">Today</button><strong>' + escapeHtml(calendarRangeLabel()) + '</strong></div><div class="calendar-view-toggle">' + views + '</div></div><div class="calendar-filters">' + calendarFilterSelect("calendarClientFilter","Clients","client",profiles.map((profile) => [profile.id,profile.name])) + calendarFilterSelect("calendarTrainerFilter","Trainers","trainer",[["__shared","Coaching team / unassigned"],...trainers.map((trainer) => [trainer.id,trainer.name])]) + calendarFilterSelect("calendarTypeFilter","Types","type",calendarTypeFilterEntries()) + calendarFilterSelect("calendarStatusFilter","Statuses","status",Object.entries(CALENDAR_STATUS_LABELS)) + (calendarUsesTiers() ? calendarFilterSelect("calendarTierFilter","Tiers","tier",tiers.map((tier) => [tier,calendarTierLabel(tier)])) : '') + (clientGroupNames().length ? calendarFilterSelect("calendarGroupFilter","Groups","group",clientGroupNames().map((name) => [name,name]).concat([["__none","No group"]])) : '') + calendarFilterSelect("calendarTimeFilter","Times","time",[["all_day","All-day items"],["morning","Morning · before noon"],["afternoon","Afternoon · noon–5 PM"],["evening","Evening · after 5 PM"]]) + '</div>' + calendarScopeBarHtml() + volunteerSyncNoteHtml() + '<div class="calendar-canvas">' + dailyPrepPanelHtml() + weeklyBalancePanelHtml(membershipWeekStartKey(coachCalendarState.anchor),allEvents) + calendarGridHtml(events) + '</div></section>';
  bindCalendarGrid();
  // Slots carry the event id in a data attribute rather than an inline handler.
  /* Blocks open through bindCalendarGrid's one click handler; a second one here opened two dialogs. */
  calendarAfterRender(out);
  if (typeof refreshCalendarFeedsThenRedraw === "function") refreshCalendarFeedsThenRedraw();
}

function enhanceClientSchedule(profile) {
  const out = byId("clientCoachContent"); if (!out) return;
  const label = [...out.querySelectorAll(".client-section-label")].find((node) => node.textContent.trim() === "Appointments"), card = label && label.closest(".client-card"); if (!card) return;
  const today = calendarDate(calendarDateKey(new Date())), events = allCoachCalendarEvents().filter((event) => event.profileId === profile.id && calendarDate(event.date) >= today && !["cancelled","completed"].includes(event.status)).slice(0,4);
  card.innerHTML = '<div class="client-section-label">Upcoming schedule</div>' + (events.length ? events.map((event) => '<div class="client-schedule-row"><b>' + escapeHtml(event.title) + '</b><span>' + calendarDateLabel(event.date) + (event.startTime ? ' · ' + calendarFormatTime(event.startTime) : '') + ' · ' + escapeHtml(CALENDAR_STATUS_LABELS[event.status] || event.status) + ' · ' + escapeHtml(event.trainerName || "Coaching team") + '</span></div>').join("") : '<h3>No appointment scheduled</h3><p>Your next appointment or dated workout will appear here.</p>');
}

const legacyRenderClientCoach = window.renderClientCoach;
window.renderClientCoach = function v6RenderClientCoach(profile) { legacyRenderClientCoach(profile); enhanceClientSchedule(profile); };
const legacyRenderClientProgram = window.renderClientProgram;
window.renderClientProgram = function v6RenderClientProgram(profile) {
  legacyRenderClientProgram(profile); if (trainerClientPreviewActive()) return;
  const out = byId("clientProgramContent"), active = assignmentsForClient(profile.id).find((assignment) => ["assigned","in_progress"].includes(assignmentStatus(assignment))), pending = loadWorkoutRequests().find((request) => request.profileId === profile.id && request.status === "pending"); if (!out || active) return;
  out.insertAdjacentHTML("beforeend",'<section class="client-card workout-request-card"><div class="client-section-label">Need your next workout?</div><h3>' + (pending ? 'Request sent' : 'Tell the coaching team you are ready') + '</h3><p>' + (pending ? 'Your request stays in the shared trainer action queue until a new workout is assigned.' : 'This sends one clear request to every approved trainer. You will not create duplicate requests by tapping again.') + '</p><div class="tool-actions"><button class="small-btn primary" ' + (pending ? 'disabled' : '') + ' onclick="requestNextWorkout()">' + (pending ? 'Waiting on coaching team' : 'Request next workout') + '</button></div></section>');
};

const legacyRenderCoachModule = window.renderCoachModule;
window.renderCoachModule = function v6RenderCoachModule(destination) {
  const title = byId("coachModuleTitle"), eyebrow = byId("coachModuleEyebrow"), copy = byId("coachModuleCopy");
  if (destination === "actions") { if (title) title.textContent = "Action Center"; if (eyebrow) eyebrow.textContent = "Coach workspace"; if (copy) copy.textContent = "One shared queue that opens the exact source and closes only when the work is complete."; renderActionCenterModule(); return; }
  if (destination === "calendar" && !coachCalendarState.areaChosen) {
    // Standing in the Pool means the Pool's calendar, until you say otherwise.
    const here = typeof activeWorkArea === "function" ? activeWorkArea() : "";
    if (here) coachCalendarState.area = here;
  }
  if (destination === "calendar" && typeof window.fit4lifeCloudListShifts === "function" && !window.fit4lifeShiftsLoadedForCalendar) {
    // The rota is a calendar source now, so it loads with the calendar rather than only
    // when someone walks into an area.
    window.fit4lifeShiftsLoadedForCalendar = true;
    Promise.all([
      window.fit4lifeCloudListShifts(null, null, null),
      typeof window.fit4lifeCloudListAreaEvents === "function" ? window.fit4lifeCloudListAreaEvents(null, null, null) : null,
      calendarModuleOn("volunteers") && typeof window.fit4lifeCloudListVolunteerShifts === "function" ? window.fit4lifeCloudListVolunteerShifts(null, null) : null
    ]).then(() => renderCoachCalendarModule()).catch(() => { window.fit4lifeShiftsLoadedForCalendar = false; });
  }
  if (destination === "team") { if (title) title.textContent = "Team"; if (eyebrow) eyebrow.textContent = "Coach workspace"; if (copy) copy.textContent = "Who is coaching whom, how the work is spread, and the workouts your colleagues have saved."; renderTeamModule(); return; }
  if (destination === "calendar") { if (title) title.textContent = "Calendar"; if (eyebrow) eyebrow.textContent = "Coach workspace"; if (copy) copy.textContent = "Appointments, workouts, and follow-ups with clear ownership, status, and history."; renderCoachCalendarModule(); return; }
  legacyRenderCoachModule(destination);
};

/* ---------- putting something on the grid, and moving it ----------
   Click empty space to add at that time. Drag a block to move it, drag its lower edge to
   change how long it is. Everything snaps to a quarter of an hour, everything checks the
   same permission gate the server checks, and everything offers one undo. */
const CALENDAR_SNAP_MINUTES = 15;

let calendarUndo = null;

const calendarSnap = (minutes) => Math.max(CALENDAR_GRID_START_HOUR * 60,
  Math.min((CALENDAR_GRID_END_HOUR + 1) * 60, Math.round(minutes / CALENDAR_SNAP_MINUTES) * CALENDAR_SNAP_MINUTES));
const calendarMinutesFromTop = (px) => calendarSnap(CALENDAR_GRID_START_HOUR * 60 + (px / CALENDAR_PIXELS_PER_HOUR) * 60);
const calendarHhMm = (minutes) => String(Math.floor(minutes / 60)).padStart(2, "0") + ":" + String(minutes % 60).padStart(2, "0");

function calendarCanEdit(event) {
  if (!event) return false;
  /* Imported from the volunteer sheet. Nothing here owns it, so dragging could never save. */
  if (event.source === "volunteer-sheet") return false;
  /* Read from an outside calendar; it is changed there. */
  if (event.source === "external") return false;
  if (typeof fit4lifeCan !== "function") return false;
  if (event.type === "shift") return fit4lifeCan("shifts.edit.any", event.areaKey);
  if (event.source === "area-event") return fit4lifeCan("shifts.create", event.areaKey);
  return typeof trainerIsUnlocked === "function" ? trainerIsUnlocked() : false;
}

async function calendarPersistTimes(event, startMinutes, endMinutes) {
  const day = event.date;
  const iso = (minutes) => {
    const date = calendarDate(day);
    date.setHours(Math.floor(minutes / 60), minutes % 60, 0, 0);
    return date.toISOString();
  };
  if (event.type === "shift" && typeof window.fit4lifeCloudSaveShift === "function") {
    const result = await window.fit4lifeCloudSaveShift(event.areaKey, event.trainerId || null, event.trainerName || event.title,
      iso(startMinutes), iso(endMinutes), event.notes || "", event.sourceId);
    return Boolean(result && result.ok);
  }
  if (event.source === "calendar") {
    const events = loadCalendarEvents(), index = events.findIndex((item) => item.id === event.id);
    if (index < 0) return false;
    const before = { ...events[index] };
    events[index] = { ...events[index], startTime: calendarHhMm(startMinutes), endTime: calendarHhMm(endMinutes),
      updatedAt: new Date().toISOString() };
    if (!writeLocalArray(CALENDAR_EVENTS_KEY, events, 2000)) return false;
    appendCalendarAudit(event.id, "Rescheduled", before, events[index], "Moved on the calendar");
    return true;
  }
  if (event.source === "area-event" && typeof window.fit4lifeCloudSaveAreaEvent === "function") {
    const result = await window.fit4lifeCloudSaveAreaEvent(event.areaKey, event.title, event.type,
      iso(startMinutes), iso(endMinutes), event.location || "", "", event.trainerId || "", event.trainerName || "",
      event.notes || "", event.sourceId);
    return Boolean(result && result.ok);
  }
  return false;
}

async function calendarApplyMove(eventId, startMinutes, endMinutes, silent) {
  const event = calendarEventById(eventId);
  if (!event || !calendarCanEdit(event)) { showToast("You cannot change that one"); return false; }
  const was = { start: calendarMinutes(event.startTime), end: calendarMinutes(event.endTime) };
  /* Rescheduling a client's assigned workout records a reason and who did it. A drag must not
     slip past that, so it opens the editor at the dragged time instead of saving silently. */
  if (event.source === "assignment") {
    renderCoachCalendarModule();
    openCalendarEventEditor(eventId);
    const startField = byId("calendarEventStart");
    if (startField) startField.value = calendarHhMm(startMinutes);
    showToast("Say why this workout is moving, then save");
    return false;
  }
  const ok = await calendarPersistTimes(event, startMinutes, endMinutes);
  if (!ok) { showToast("That could not be saved"); renderCoachCalendarModule(); return false; }
  await calendarReloadSources();
  if (!silent) {
    calendarUndo = { eventId, start: was.start, end: was.end };
    showToast((event.title || "Moved") + " → " + calendarFormatTime(calendarHhMm(startMinutes)),
      { label: "Undo", onClick: undoCalendarMove });
  }
  renderCoachCalendarModule();
  return true;
}

async function undoCalendarMove() {
  if (!calendarUndo) return;
  const { eventId, start, end } = calendarUndo;
  calendarUndo = null;
  await calendarApplyMove(eventId, start, end, true);
  showToast("Put back");
}

async function calendarReloadSources() {
  const jobs = [];
  if (typeof window.fit4lifeCloudListShifts === "function") jobs.push(window.fit4lifeCloudListShifts(null, null, null));
  if (typeof window.fit4lifeCloudListAreaEvents === "function") jobs.push(window.fit4lifeCloudListAreaEvents(null, null, null));
  try { await Promise.all(jobs); } catch (_) { /* a stale grid is better than a broken one */ }
}

/* One listener on the grid rather than one per block, so a re-render cannot leave a
   half-attached drag behind. */
let calendarDrag = null;
/* Touch follows the big calendars: finger movement is a scroll, a still tap opens or
   creates, and only a long press picks an event up. A mouse still drags at once. */
const CALENDAR_LONG_PRESS_MS = 420, CALENDAR_TAP_SLOP_PX = 8;
let calendarPress = null, calendarSuppressClickUntil = 0;

function calendarBlockTouchScroll(touchEvent) { if (calendarDrag) touchEvent.preventDefault(); }
function calendarStartDrag(press) {
  const event = calendarEventById(press.slot.getAttribute("data-calendar-open"));
  if (!event || !calendarCanEdit(event)) return false;
  const box = press.slot.getBoundingClientRect();
  calendarDrag = {
    id: event.id, slot: press.slot, column: press.column,
    resizing: press.pointerType === "mouse" && press.y > box.bottom - 10,
    grabOffset: press.y - box.top,
    start: calendarMinutes(event.startTime),
    end: calendarMinutes(event.endTime) || calendarMinutes(event.startTime) + 60,
    moved: false
  };
  press.slot.classList.add("dragging");
  try { press.slot.setPointerCapture(press.pointerId); } catch (_) {}
  document.addEventListener("touchmove", calendarBlockTouchScroll, { passive: false });
  if (press.pointerType !== "mouse" && navigator.vibrate) navigator.vibrate(12);
  return true;
}
function calendarEndDrag() {
  document.removeEventListener("touchmove", calendarBlockTouchScroll);
  const drag = calendarDrag; calendarDrag = null;
  if (drag) drag.slot.classList.remove("dragging");
  return drag;
}
function calendarClearPress() { if (calendarPress && calendarPress.timer) clearTimeout(calendarPress.timer); calendarPress = null; }

function calendarPointerDown(pointerEvent) {
  if (pointerEvent.button > 0) return;
  const column = pointerEvent.target.closest(".calendar-daycol-body");
  if (!column) return;
  calendarClearPress();
  const slot = pointerEvent.target.closest(".calendar-slot");
  calendarPress = { x: pointerEvent.clientX, y: pointerEvent.clientY, slot, column, pointerId: pointerEvent.pointerId,
    pointerType: pointerEvent.pointerType || "mouse", owner: pointerEvent.target.closest("[data-calendar-profile]") };
  if (!slot) return;
  if (calendarPress.pointerType === "mouse") {
    if (calendarStartDrag(calendarPress)) pointerEvent.preventDefault();
  } else {
    const press = calendarPress;
    press.timer = setTimeout(() => { if (calendarPress === press && calendarStartDrag(press)) press.lifted = true; }, CALENDAR_LONG_PRESS_MS);
  }
}

function calendarPointerMove(pointerEvent) {
  if (calendarPress && !calendarDrag) {
    if (Math.abs(pointerEvent.clientX - calendarPress.x) > CALENDAR_TAP_SLOP_PX || Math.abs(pointerEvent.clientY - calendarPress.y) > CALENDAR_TAP_SLOP_PX) calendarClearPress();
    return;
  }
  if (!calendarDrag) return;
  const columnTop = calendarDrag.column.getBoundingClientRect().top;
  const length = calendarDrag.end - calendarDrag.start;
  if (calendarDrag.resizing) {
    const end = calendarMinutesFromTop(pointerEvent.clientY - columnTop);
    calendarDrag.nextEnd = Math.max(calendarDrag.start + CALENDAR_SNAP_MINUTES, end);
    calendarDrag.nextStart = calendarDrag.start;
  } else {
    const start = calendarMinutesFromTop(pointerEvent.clientY - columnTop - calendarDrag.grabOffset);
    calendarDrag.nextStart = start;
    calendarDrag.nextEnd = start + length;
  }
  calendarDrag.moved = true;
  calendarDrag.slot.style.top = calendarTopFor(calendarDrag.nextStart).toFixed(1) + "px";
  calendarDrag.slot.style.height = Math.max(22, ((calendarDrag.nextEnd - calendarDrag.nextStart) / 60) * CALENDAR_PIXELS_PER_HOUR).toFixed(1) + "px";
}

function calendarPointerUp(pointerEvent) {
  const press = calendarPress; calendarClearPress();
  const drag = calendarEndDrag();
  if (drag) {
    const moved = drag.moved && !(drag.nextStart === drag.start && drag.nextEnd === drag.end);
    /* A long press that never moved still means "open it". */
    if (moved) { calendarSuppressClickUntil = Date.now() + 500; calendarApplyMove(drag.id, drag.nextStart, drag.nextEnd); }
    else if (press && press.lifted) { calendarSuppressClickUntil = Date.now() + 500; openCalendarSessionSummary(drag.id); }
    return;
  }
  /* Empty space, still finger: create here. Events open through the click handler. */
  if (!press || press.slot || (pointerEvent && pointerEvent.type === "pointercancel")) return;
  const day = press.column.getAttribute("data-calendar-day");
  const top = press.y - press.column.getBoundingClientRect().top;
  openCalendarSlotCreator(day, calendarMinutesFromTop(top), press.owner ? press.owner.dataset.calendarProfile : "");
}
function calendarPointerCancel() {
  calendarClearPress();
  if (calendarEndDrag()) renderCoachCalendarModule();
}
/* One click path for every block: tap, mouse click and keyboard Enter all land here. */
function calendarSlotClick(clickEvent) {
  const slot = clickEvent.target.closest(".calendar-slot, .calendar-allday[data-calendar-open]"); if (!slot) return;
  clickEvent.preventDefault();
  if (Date.now() < calendarSuppressClickUntil) return;
  openCalendarSessionSummary(slot.getAttribute("data-calendar-open"));
}

function bindCalendarGrid() {
  /* Every grid on the page, not just the first. The client's own week is a second one.
     It is matched by its attribute, not the canvas class, which carries the main border. */
  document.querySelectorAll(".calendar-canvas, [data-calendar-profile]").forEach((canvas) => {
    if (canvas.dataset.dragBound) return;
    canvas.dataset.dragBound = "yes";
    canvas.addEventListener("pointerdown", calendarPointerDown);
    canvas.addEventListener("pointermove", calendarPointerMove);
    canvas.addEventListener("pointerup", calendarPointerUp);
    canvas.addEventListener("pointercancel", calendarPointerCancel);
    canvas.addEventListener("click", calendarSlotClick);
    canvas.addEventListener("contextmenu", (e) => { if (e.target.closest(".calendar-slot")) e.preventDefault(); });
  });
}

/* Clicking empty space is the fastest way to add something, so it opens the editor with
   the day and the time already set rather than making you type what you just pointed at. */
function openCalendarSlotCreator(dayKeyValue, startMinutes, profileId) {
  if (typeof fit4lifeCan === "function" && !fit4lifeCan("shifts.create", coachCalendarState.area)
      && !(typeof trainerIsUnlocked === "function" && trainerIsUnlocked())) {
    showToast("You cannot add to this calendar");
    return;
  }
  if (typeof openCalendarEventEditor !== "function") return;
  openCalendarEventEditor("", dayKeyValue);
  setTimeout(() => {
    const start = byId("calendarEventStart"), end = byId("calendarEventEnd");
    if (start) start.value = calendarHhMm(startMinutes);
    if (end) end.value = calendarHhMm(Math.min((CALENDAR_GRID_END_HOUR + 1) * 60, startMinutes + 60));
    calendarUpdateClashNote();
    const client = profileId && byId("calendarEventClient");
    if (!client) return;
    /* Only if that client is really in the list. Setting an absent value silently selects
       nothing, which would look like the picker had cleared itself. */
    if (!Array.from(client.options).some((option) => option.value === profileId)) return;
    client.value = profileId;
    /* The same call the picker makes, so the client's own trainer is filled in too. */
    if (typeof calendarEventClientChanged === "function") calendarEventClientChanged();
  }, 30);
}
