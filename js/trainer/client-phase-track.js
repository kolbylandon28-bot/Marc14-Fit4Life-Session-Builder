/* The client's programme as phases over time.
   This is the SECOND calendar, and it answers a different question from the operational one:
   not "who is coming in today" but "where is this person in their block".
   A phase is an INTERVAL (it has a start and an end); a session is a POINT. Drawing a phase as
   another appointment chip would be the mistake the time-visualisation literature warns about,
   so phases render as bands and sessions as ticks inside them.
   Progress is carried by position and length, never by colour intensity - position is the most
   accurate thing the eye judges, colour saturation is near the bottom. */

const PHASE_TRACK_STATUS = {
  completed: { glyph: "✓", label: "Completed" },
  reviewed:  { glyph: "✓", label: "Reviewed" },
  missed:    { glyph: "✗", label: "Missed" },
  assigned:  { glyph: "•", label: "Scheduled" },
  in_progress:{ glyph: "▸", label: "Started" },
  rest:      { glyph: "",  label: "Rest day" }
};

function phaseTrackStatusFor(assignment) {
  if (!assignment || assignment.restDay) return "rest";
  /* assignmentCalendarStatus is the one place that works out "missed" from the date. */
  const derived = typeof assignmentCalendarStatus === "function" ? assignmentCalendarStatus(assignment) : "";
  if (derived === "missed") return "missed";
  const status = typeof assignmentStatus === "function" ? assignmentStatus(assignment) : assignment.status;
  return PHASE_TRACK_STATUS[status] ? status : "assigned";
}

/* Consecutive weeks sharing a phase name are one band. That grouping IS the interval. */
function phaseTrackBands(weeks) {
  const bands = [];
  (weeks || []).forEach((week) => {
    const name = week && week.phase && week.phase.name || "Training";
    const last = bands[bands.length - 1];
    if (last && last.name === name) { last.span += 1; last.weeks.push(week); return; }
    bands.push({ name, span: 1, weeks: [week], deload: Boolean(week && week.phase && week.phase.deload) });
  });
  return bands;
}

function phaseTrackCurrentWeek(program, assignments) {
  const todayKey = calendarDateKey(new Date());
  let current = 0;
  (assignments || []).forEach((item) => {
    if (!item.scheduledDate || !item.programWeek) return;
    if (item.scheduledDate <= todayKey && Number(item.programWeek) > current) current = Number(item.programWeek);
  });
  if (current) return current;
  /* No assignment has come due yet, so count from the programme's own start date. */
  const start = program && program.scheduleStart;
  if (!start || todayKey < start) return 1;
  const days = Math.floor((calendarDate(todayKey) - calendarDate(start)) / 86400000);
  return Math.min((program.weeks || []).length || 1, Math.floor(days / 7) + 1);
}

/* The Monday a programme week begins. An assignment's own date is better evidence than
   arithmetic off the start date, because a week that slipped keeps its real dates. */
function phaseTrackWeekDate(program, assignments, number) {
  const mine = (assignments || []).filter((item) => Number(item.programWeek) === number && item.scheduledDate);
  if (mine.length) return mine.map((item) => item.scheduledDate).sort()[0];
  const start = program && program.scheduleStart;
  if (!start) return "";
  return calendarDateKey(calendarAddDays(calendarDate(start), (Number(number) - 1) * 7));
}

/* Jumping from "where they are in the block" to "what that week actually looks like".
   Holding the two views in your head is the cost of splitting them; this is what pays it back. */
function openProgrammeWeekOnCalendar(dateKey) {
  if (!dateKey) return;
  if (typeof setCoachCalendarAnchor === "function") setCoachCalendarAnchor(dateKey, "week");
  if (typeof openCoachDestination === "function") openCoachDestination("calendar");
}

function phaseTrackWeekHtml(week, assignments, currentWeek, totalWeeks, program) {
  const number = Number(week && week.number) || 0;
  const mine = (assignments || []).filter((item) => Number(item.programWeek) === number);
  const planned = (week && week.days || []).length;
  /* A week with no assignments still shows its planned days, so an unassigned block is visible
     as empty rather than missing. */
  const ticks = [];
  for (let day = 1; day <= Math.max(planned, mine.length); day += 1) {
    const assignment = mine.find((item) => Number(item.programDay) === day) || (planned ? null : mine[day - 1]);
    const key = phaseTrackStatusFor(assignment);
    const meta = PHASE_TRACK_STATUS[key] || PHASE_TRACK_STATUS.assigned;
    const dayName = assignment && assignment.programDayName || (week.days && week.days[day - 1] && week.days[day - 1].name) || "Session";
    ticks.push('<li class="phase-tick ' + key + '"><span aria-hidden="true">' + (meta.glyph || "·") + '</span>'
      + '<span class="sr-only">' + escapeHtml(dayName + " — " + meta.label) + '</span></li>');
  }
  const state = number < currentWeek ? "done" : number === currentWeek ? "now" : "ahead";
  const stateWord = state === "done" ? "Finished" : state === "now" ? "This week" : "Still to come";
  const weekDate = phaseTrackWeekDate(program, assignments, number);
  const inner = '<span class="phase-week-no">W' + number + '</span>'
    + '<span class="sr-only">Week ' + number + ' of ' + totalWeeks + ", " + stateWord
    + (weekDate ? ". Show this week on the calendar" : "") + '. </span>'
    + '<ol class="phase-ticks">' + ticks.join("") + '</ol>';
  return '<li class="phase-week ' + state + '"' + (state === "now" ? ' aria-current="step"' : '') + '>'
    + (weekDate
      ? '<button type="button" class="phase-week-open" onclick="openProgrammeWeekOnCalendar(\'' + weekDate + '\')">' + inner + '</button>'
      : inner)
    + '</li>';
}

function clientPhaseTrackHtml(profile) {
  if (!profile || typeof savedProgramFor !== "function") return "";
  const program = savedProgramFor(profile);
  const weeks = program && Array.isArray(program.weeks) ? program.weeks : [];
  if (!weeks.length) return "";
  const assignments = typeof assignmentsForClient === "function" ? assignmentsForClient(profile.id) : [];
  const total = weeks.length, current = Math.min(total, Math.max(1, phaseTrackCurrentWeek(program, assignments)));
  const currentWeek = weeks.find((week) => Number(week.number) === current) || weeks[0];
  const phaseName = currentWeek && currentWeek.phase && currentWeek.phase.name || "Training";
  const directive = currentWeek && currentWeek.phase && currentWeek.phase.directive || "";
  const bands = phaseTrackBands(weeks);

  /* "Week 2 of 4" in words, not only as a drawing: a position marker alone cannot be read out,
     and people prefer an explicit count even when a bar is present. */
  const heading = 'Week ' + current + ' of ' + total + ' · ' + escapeHtml(phaseName);

  const bandRow = bands.map((band) => '<li class="phase-band' + (band.deload ? " deload" : "")
    + '" style="flex:' + band.span + '"><span>' + escapeHtml(band.name) + '</span></li>').join("");

  return '<section class="analysis-panel phase-track-panel" aria-labelledby="phaseTrackHead">'
    + '<div class="analysis-panel-head"><div><h4 class="analysis-panel-title" id="phaseTrackHead">Programme</h4>'
    + '<p class="phase-track-now">' + heading + '</p></div></div>'
    + '<ol class="phase-bands">' + bandRow + '</ol>'
    + '<ol class="phase-weeks">' + weeks.map((week) => phaseTrackWeekHtml(week, assignments, current, total, program)).join("") + '</ol>'
    + (directive ? '<p class="phase-track-directive">' + escapeHtml(directive) + '</p>' : '')
    + '</section>';
}
