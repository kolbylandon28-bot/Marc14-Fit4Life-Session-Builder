/* ---------- program-led client app ---------- */
let clientProgressSection = "overview";
let clientProgramWeek = 1;
let activeWorkout = null;
/* The three sub-tab choices were plain variables, so a reload emptied the room the client
   left something in. sessionStorage, not the URL: the day is keyed to a profile id and no
   client identifier belongs in an address bar. */
const CLIENT_SUBTAB_KEY = "fit4life_client_subtab_v1";
function readClientSubTabState() { try { const value = JSON.parse(sessionStorage.getItem(CLIENT_SUBTAB_KEY) || "{}"); return value && typeof value === "object" ? value : {}; } catch (_) { return {}; } }
function writeClientSubTabState(patch) { try { sessionStorage.setItem(CLIENT_SUBTAB_KEY,JSON.stringify(Object.assign(readClientSubTabState(),patch))); } catch (_) {} }
function restoreClientSubTabState(profile) {
  if (restoreClientSubTabState.done) return; restoreClientSubTabState.done = true;
  const saved = readClientSubTabState();
  if (["overview","performance","body","goals"].includes(saved.progressSection)) {
    clientProgressSection = saved.progressSection;
    document.querySelectorAll('[data-client-progress]').forEach((button) => button.classList.toggle('on',button.dataset.clientProgress === clientProgressSection));
  }
  if (Number(saved.programWeek) > 0) clientProgramWeek = Number(saved.programWeek);
  if (profile && saved.selectedFor === profile.id && saved.selectedDay != null) { renderClientProgram.selectedFor = profile.id; renderClientProgram.selectedDay = Number(saved.selectedDay) || 0; }
}
function clientAssignedSession(assignment,profile) {
  if (!assignment || !assignment.session) return null;
  const plans = workoutPlans(assignment.session), match = plans.find((plan) => plan.session && plan.session.spec && (plan.session.spec.profileId === profile.id || clientMatches(plan.session.spec.client,profile.name)));
  return (match || plans[0] || {}).session || null;
}
function clientInitials(profile) { return String(profile && profile.name || "FL").split(/\s+/).filter(Boolean).slice(0,2).map((part) => part[0]).join("").toUpperCase(); }
function clientSessionExercises(session) { return session ? (session.blocks || []).flatMap((block) => (block.items || []).map((exercise) => ({ exercise,block }))) : []; }
function clientSessionEquipment(session) { return [...new Set(clientSessionExercises(session).map((item) => ZONE_LABELS[item.exercise.zone] || item.exercise.zone).filter(Boolean))]; }
function latestClientEntry(profile,type) { return loadProgress().find((entry) => entry.type === type && (entry.profileId === profile.id || clientMatches(entry.client,profile.name))) || null; }
/* The daily-habit tracker was deleted here: three checkboxes under a “Today’s habits · N/3”
   counter, plus clientDailyState / toggleClientHabit / openClientMoreSection / renderClientMoreLegacy.
   It had zero callers - renderClientAppView dispatches to renderClientMore - so it rendered nowhere,
   and a daily-streak surface was one grep away from shipping without anyone deciding to.
   CLIENT_DAILY_KEY stays declared and stays in backup/restore: dropping it from the sync map is a
   separate data decision, and doing both at once is how a restore breaks silently. */
function clientWorkoutStatusLabel(assignment) { return assignment ? assignmentStatusLabel(assignment) : "Waiting for your coach"; }
function clientPurpose(session) {
  if (!session) return "Your coach has not assigned the next session yet.";
  const goal = session.goalLabel || (session.spec && GOALS[session.spec.goal] && GOALS[session.spec.goal].label) || "Training";
  const focus = session.spec && session.spec.muscles && session.spec.muscles.length ? session.spec.muscles.map((muscle) => MUSCLE_LABELS[muscle] || muscle).join(", ") : "full-body balance";
  return goal + " session built around " + focus + ". Complete the quality work first and keep every movement inside a pain-free range.";
}
function starterReviewStatus(profile) {
  const program = savedProgramFor(profile);
  if (!program || !(program.starter || program.setup && program.setup.programMode === "starter") || !program.weeks || !program.weeks.length) return { active:false };
  const reviews = checkInsForProfile(profile.id), completed = reviews.find((item) => item.reviewType === "starter_week_1" && (!item.programId || item.programId === program.id));
  const start = new Date(program.savedAt || program.createdAt || Date.now()), dueAt = new Date(start.getTime() + 7 * 86400000), firstWeek = program.weeks[0];
  const firstWeekAssignments = assignmentsForClient(profile.id).filter((item) => item.programId === program.id && Number(item.programWeek) === 1);
  const weekComplete = Boolean(firstWeek && firstWeek.days && firstWeek.days.length && firstWeekAssignments.length >= firstWeek.days.length && firstWeekAssignments.every((item) => ["completed","reviewed"].includes(assignmentStatus(item))));
  return { active:true,program,programId:program.id || "",completed,dueAt,due:!completed && (weekComplete || Date.now() >= dueAt.getTime()) };
}
function recoveryFollowUpsForProfile(profileId) {
  return checkInsForProfile(profileId).filter((item) => item.reviewType === "recovery_24_48");
}
function weeklyCheckInsForProfile(profileId) {
  return checkInsForProfile(profileId).filter((item) => item.reviewType !== "recovery_24_48");
}
function recoveryFollowUpRequired(profile,assignment,completedAssignments) {
  if (!profile || !assignment || !assignment.completedAt) return false;
  const review = assignment.clientReview || {}, completedTime = new Date(assignment.completedAt).getTime();
  const earlier = (completedAssignments || []).filter((item) => new Date(item.completedAt || 0).getTime() < completedTime);
  if (earlier.length < 3) return true;
  if (painLevelInfo(review.painLevel || review.pain,review.movementChanged).rank > PAIN_LEVELS.green.rank) return true;
  if (Number(review.difficulty) >= 9 || (review.energy != null && Number(review.energy) <= 2) || review.completion === "stopped") return true;
  const completedDate = new Date(completedTime), day = completedDate.getDay() || 7, weekStart = new Date(completedDate); weekStart.setHours(0,0,0,0); weekStart.setDate(weekStart.getDate() - day + 1);
  const weekEnd = new Date(weekStart.getTime() + 7 * 86400000);
  return !earlier.some((item) => { const time = new Date(item.completedAt || 0).getTime(); return time >= weekStart.getTime() && time < weekEnd.getTime(); });
}
// The 24-48h recovery pulse was retired at the user's request: check-ins now happen in
// person. Historical submissions are deliberately left in storage rather than deleted,
// and weeklyCheckInsForProfile still filters them out so old entries never resurface as
// weekly check-ins. Every consumer branches on status.active, so reporting permanently
// inactive removes the prompts, cards, badges and queue entries in one place. Restoring
// the feature later means restoring this function, not rebuilding the wiring.
function recoveryFollowUpStatus(profile) {
  return { active:false, retired:true, latest:null };
}
function updateClientRecoveryReminder(profile) {
  // Retired with the recovery pulse; kept as a no-op because several screens call it.
  document.querySelectorAll("[data-client-recovery-badge]").forEach((badge) => badge.classList.remove("show"));
  return { active:false };
}
/* Client side: trainer messages newer than the last time this device opened Coach.
   No mark yet: count trainer messages after the client's own last message. */
const MESSAGE_READS_KEY = "fit4life_message_reads_v1";
function messageReadMarks() {
  try { const value = JSON.parse(localStorage.getItem(MESSAGE_READS_KEY) || "{}"); return value && typeof value === "object" ? value : {}; } catch (_) { return {}; }
}
function markClientMessagesRead(profileId) {
  if (!profileId) return; const marks = messageReadMarks(); marks[profileId] = new Date().toISOString();
  try { localStorage.setItem(MESSAGE_READS_KEY,JSON.stringify(marks)); } catch (_) {}
}
function clientUnreadMessageCount(profile) {
  if (!profile) return 0;
  const thread = loadClientMessages(profile.id), mark = messageReadMarks()[profile.id];
  const ownLatest = thread.filter((m) => messageSenderRole(m) === "client").map((m) => String(m.createdAt || ""))[0] || "";
  const since = mark || ownLatest;
  return thread.filter((m) => messageSenderRole(m) !== "client" && String(m.createdAt || "") > since).length;
}
function syncClientMessageBadge(profile) {
  const count = clientUnreadMessageCount(profile);
  document.querySelectorAll("[data-client-message-badge]").forEach((badge) => { badge.textContent = count > 9 ? "9+" : String(count); badge.classList.toggle("show",count > 0); });
  const tab = document.querySelector('[data-client-tab="coach"]');
  if (tab) tab.setAttribute("aria-label",count ? "Coach, " + count + " new message" + (count === 1 ? "" : "s") : "Coach");
  return count;
}
function renderClientAppView(view) {
  const profile = activeClientProfile(); if (!profile) { openClientWorkout(); return; }
  if (view === "client-coach") markClientMessagesRead(profile.id);
  restoreClientSubTabState(profile);
  document.querySelectorAll(".client-avatar-shared").forEach((avatar) => avatar.textContent = clientInitials(profile));
  if (view === "client-home") renderClientHome(profile);
  else if (view === "client-program") renderClientProgram(profile);
  else if (view === "client-progress") renderClientProgress(profile);
  else if (view === "client-coach") renderClientCoach(profile);
  else if (view === "client-more") renderClientMore(profile);
  syncClientMessageBadge(profile);
  updateClientRecoveryReminder(profile);
}
/* The hero said "Today’s workout" whatever the date. assignmentForClient picks the newest
   batch then its EARLIEST scheduled row, so a days-old session was framed as today’s debt.
   An undated assignment keeps the status wording - clientDayState explains why above. */
function clientHeroKicker(assignment) {
  if (!assignment) return "Your workouts";
  const raw = String(assignment.scheduledDate || "");
  if (!raw) return clientWorkoutStatusLabel(assignment);
  const scheduled = new Date(raw + "T12:00:00");
  if (isNaN(scheduled.getTime())) return clientWorkoutStatusLabel(assignment);
  const today = new Date(new Date().toDateString()), day = new Date(scheduled.toDateString());
  const diff = Math.round((day.getTime() - today.getTime()) / 86400000);
  if (!diff) return "Today’s workout";
  const weekday = scheduled.toLocaleDateString(undefined,{ weekday:"long" });
  if (diff < 0) return weekday + "’s session · still open";
  return diff <= 6 ? "Next up · " + weekday : "Next up · " + scheduled.toLocaleDateString();
}

/* Program day 1 is not today. Until the client tapped a day card the tab opened on
   Monday’s workout, with Monday’s Start button, whatever day it actually was.
   Falls forward to the next scheduled weekday, then to the first training day. */
function todaysProgramDayIndex(scheduledByWeekday,todayIndex) {
  for (let step = 0; step < 7; step++) {
    const scheduled = scheduledByWeekday[((Number(todayIndex) || 0) + step) % 7 + 1];
    if (scheduled) return scheduled.dayIndex;
  }
  return 0;
}

/* After submitting the consultation a client landed on a Home that said nothing was
   happening three times over - "Your next plan is coming", "Not scheduled", "Coach
   assignment needed" - above a 62px gradient button that rendered disabled. Everything
   below is read off the profile that already exists. No ETA and no countdown: there is
   no SLA in this codebase and any number here would be invented. */
const FIRST_RUN_PURPOSE = {
  setup: "Your trainer cannot build a safe program without your answers. It takes about ten minutes and you can change them later.",
  submitted: "Your trainer reads your answers, checks anything you flagged, and builds your first workout from them. Nothing is scheduled until they publish it.",
  reviewed: "Your coaching team has read your answers. Your first workout appears here once they publish it.",
};

/* Read-only twin of the three safety checks inside startActiveWorkout, so the Start button
   can say why it will refuse instead of looking live and firing a toast after the tap.
   Deliberately NOT shared with the gate: that path also writes a safety_hold record, and
   the authoritative checks stay exactly where they are. If the two ever drift the gate
   still refuses -- she just loses the early warning, never the protection. */
function clientWorkoutBlockNotice(profile,session) {
  if (!profile) return "";
  if (typeof unresolvedClientSafetyHold === "function" && unresolvedClientSafetyHold(profile)) {
    return "Paused until your trainer reviews your recent pain report";
  }
  const screening = typeof clientHealthScreeningHold === "function" ? clientHealthScreeningHold(profile) : null;
  if (screening) return String(screening);
  const conflicts = session && typeof sessionSafetyConflictsForProfile === "function"
    ? sessionSafetyConflictsForProfile(session,profile) : [];
  if (conflicts.length) return "Paused for trainer review: " + conflicts.slice(0,2).join(" \u00b7 ");
  return "";
}
function clientFirstRunStage(profile) {
  const data = profile && profile.consultation || {};
  if (typeof clientConsultationComplete === "function" && !clientConsultationComplete(profile)) {
    return { stage:"setup", kicker:"Finish your setup", headline:"Your trainer needs your answers first",
      action:'<button class="start-workout-btn" onclick="openClientConsultation(true)">Finish setup</button>' };
  }
  const submitted = data.lastClientSubmittedAt || data.submittedAt || "";
  if (data.reviewedAt && submitted && new Date(data.reviewedAt) >= new Date(submitted)) {
    return { stage:"reviewed", kicker:"Your plan is being built", headline:"Reviewed by your coaching team",
      action:'<button class="start-workout-btn" onclick="openClientTab(\'coach\')">Message your coach</button>' };
  }
  return { stage:"submitted", kicker:"With your trainer", headline:"Your answers are in the review queue",
    action:'<button class="start-workout-btn" onclick="openClientConsultation(false)">Review your answers</button>' };
}

/* The limitation line is not reassurance - a flagged limitation really does move the
   queue item to rank 1 (action-calendar.js). */
function clientFirstRunFacts(profile) {
  const data = profile && profile.consultation || {}, facts = [];
  const trainer = String(profile && profile.assignedTrainerName || "").trim();
  facts.push(trainer ? "With " + trainer : "Waiting for a trainer to be assigned");
  const submitted = data.lastClientSubmittedAt || data.submittedAt || "";
  const days = submitted ? Math.floor((Date.now() - new Date(submitted).getTime()) / 86400000) : null;
  if (days != null && days >= 0 && !isNaN(days)) facts.push(!days ? "Submitted today" : days === 1 ? "Submitted yesterday" : "Submitted " + days + " days ago");
  if (data.limitations && data.limitations.hasLimitations === "yes") facts.push("Limitation flagged for safety review");
  return facts;
}

/* The four answers that actually shape the program, read back so the screen is about the
   client's own work rather than about an absence. Degrades to fewer rows if a label is
   renamed upstream rather than breaking. */
const FIRST_RUN_READBACK = ["Primary goal", "Fitness level", "Exercise interests", "Limitations"];
function clientFirstRunHeroHtml(profile) {
  const stage = clientFirstRunStage(profile), facts = clientFirstRunFacts(profile);
  const allRows = typeof consultationAnswerRows === "function" ? consultationAnswerRows(profile) : [];
  const rows = allRows.filter((row) => FIRST_RUN_READBACK.includes(row[0]));
  const readback = rows.length
    ? '<section class="client-card wide"><div class="client-section-label">What your trainer has from you</div>'
      + rows.map((row) => '<div class="client-action-row"><span><b>' + escapeHtml(String(row[0])) + '</b><span>' + escapeHtml(String(row[1] == null ? "Not recorded" : row[1])) + '</span></span></div>').join("")
      + '<div class="tool-actions"><button class="small-btn" onclick="openClientConsultation(false)">Review or update</button></div></section>'
    : '';
  return '<section class="client-hero"><div class="hero-kicker">' + escapeHtml(stage.kicker) + '</div><h2>' + escapeHtml(stage.headline) + '</h2>'
    + '<div class="hero-meta">' + facts.map((fact) => '<span>' + escapeHtml(fact) + '</span>').join("") + '</div>'
    + '<p class="hero-purpose">' + escapeHtml(FIRST_RUN_PURPOSE[stage.stage] || FIRST_RUN_PURPOSE.submitted) + '</p>'
    + stage.action + '</section>' + readback;
}


function renderClientHome(profile) {
  const out = byId("clientHomeContent"); if (!out) return;
  const assignment = assignmentForClient(profile.id), session = clientAssignedSession(assignment,profile);
  const restToday = typeof restDayForClientToday === "function" ? restDayForClientToday(profile.id) : null;
  const checkins = weeklyCheckInsForProfile(profile.id), lastCheckIn = checkins[0], nextCheck = lastCheckIn ? new Date(new Date(lastCheckIn.createdAt || lastCheckIn.date).getTime() + 7 * 86400000) : new Date();
  const recoveryStatus = recoveryFollowUpStatus(profile), recoveryCard = recoveryStatus.active && recoveryStatus.due
    ? '<section class="client-card wide recovery-reminder ' + (recoveryStatus.overdue ? 'overdue' : '') + '"><div class="client-section-label">' + (recoveryStatus.overdue ? 'Recovery pulse · overdue' : '24–48 hour recovery pulse') + '</div><div class="client-action-row"><span><b>How did your body respond?</b><span>Four quick taps. Your answer goes directly to ' + escapeHtml(profile.assignedTrainerName || 'your coaching team') + ' for review.</span></span><button class="small-btn primary" onclick="openClientRecoveryFollowUp(\'' + escapeHtml(recoveryStatus.assignment.id) + '\')">Check in now</button></div></section>'
    : '';
  const starterReview = starterReviewStatus(profile);
  const checkInCard = starterReview.active && !starterReview.completed
    ? '<section class="client-card wide"><div class="client-section-label">Starter program · Week 1 review</div><div class="client-action-row"><span><b>' + (starterReview.due ? 'Your first-week review is ready' : 'First-week review · ' + starterReview.dueAt.toLocaleDateString()) + '</b><span>' + (starterReview.due ? 'Tell your coach whether the workouts, exercise instructions, difficulty, and session length fit before Week 2.' : 'Keep learning the two repeatable workouts. This review will help your coach tune Week 2 without changing everything at once.') + '</span></span><button class="small-btn primary" ' + (starterReview.due ? '' : 'disabled') + ' onclick="openClientCheckInForActive(\'starter_week_1\')">Open Week 1 review</button></div></section>'
    : '<section class="client-card wide"><div class="client-section-label">Upcoming check-in</div><div class="client-action-row"><span><b>' + (lastCheckIn ? 'Next weekly review · ' + nextCheck.toLocaleDateString() : 'Weekly check-in available') + '</b><span>' + (lastCheckIn ? 'Your last check-in was sent ' + new Date(lastCheckIn.createdAt || lastCheckIn.date).toLocaleDateString() : 'Send the first update when you are ready.') + '</span></span><button class="small-btn primary" onclick="openClientCheckInForActive()">Open check-in</button></div></section>';
  const competition = profile.competitionDate ? '<div class="client-card wide"><div class="client-section-label">Competition</div><h3>' + escapeHtml(profile.sport || 'Athlete event') + '</h3><p>' + new Date(profile.competitionDate + 'T12:00:00').toLocaleDateString() + (profile.sportSchedule ? ' · ' + escapeHtml(profile.sportSchedule) : '') + '</p></div>' : '';
  const review = assignment && assignment.clientReview, completionSummary = review ? '<section class="client-card wide"><div class="client-section-label">Latest workout summary</div><div class="simple-stat-grid"><div class="simple-stat"><b>' + (review.actualDuration || review.duration || '—') + '</b><span>Minutes</span></div><div class="simple-stat"><b>' + (review.loggedSets || 0) + '</b><span>Working sets</span></div><div class="simple-stat"><b>' + review.difficulty + '/10</b><span>Difficulty</span></div><div class="simple-stat"><b>' + ((review.personalRecords || []).length) + '</b><span>Personal records</span></div></div><p style="margin-top:12px">' + (review.pain === 'none' ? 'No pain reported.' : 'Pain or discomfort reported: ' + escapeHtml(review.injuryArea || review.pain) + '.') + ((review.personalRecords || []).length ? ' PRs: ' + escapeHtml(review.personalRecords.join(', ')) + '.' : '') + '</p><div class="review-record-status"><span>' + (assignment.coachReviewedAt ? 'Coach reviewed · saved as part of your permanent workout history' : 'Sent to your coach · you can correct it until the coach finishes the review') + '</span>' + (assignment.coachReviewedAt ? '' : '<button class="small-btn" onclick="openClientSavedWorkoutReview(\'' + escapeHtml(assignment.id) + '\')">Edit my review</button>') + '</div></section>' : '';
  const latestReceipt = latestPublishedProgressReceipt(profile), receiptCard = latestReceipt ? progressReceiptCardHtml(profile,latestReceipt,true) : '';
  const disabled = !assignment || ["completed","reviewed"].includes(assignmentStatus(assignment));
  const blockNotice = disabled ? "" : clientWorkoutBlockNotice(profile,session);
  byId("clientHomeGreeting").textContent = "Hi, " + String(profile.name).split(/\s+/)[0]; byId("clientHomeSubhead").textContent = clientWorkoutStatusLabel(assignment); byId("clientHomeAvatar").textContent = clientInitials(profile);
  out.innerHTML = (restToday ? '<section class="client-hero rest"><div class="hero-kicker">Today</div><h2>Rest day \u2014 take it easy</h2><p>Nothing is scheduled for you today. Come back tomorrow for your next workout.</p><div class="client-action-row"><span>Feeling good and want to train anyway?</span><button class="small-btn" type="button" onclick="requestNextWorkout()">Ask for a workout</button></div></section>' : assignment ? '<section class="client-hero"><div class="hero-kicker">' + escapeHtml(clientHeroKicker(assignment)) + '</div><h2>' + escapeHtml(session ? (assignment && assignment.programDayName) || session.goalLabel || 'Coach-planned session' : 'Your next plan is coming') + '</h2><div class="hero-meta"><span>' + escapeHtml(session ? (session.spec.minutes || 60) + ' min' : 'Not scheduled') + '</span><span>' + escapeHtml(session ? clientSessionEquipment(session).slice(0,3).join(' · ') || 'Bodyweight' : 'Coach assignment needed') + '</span><span>' + escapeHtml(clientWorkoutStatusLabel(assignment)) + '</span></div><p class="hero-purpose">' + escapeHtml(clientPurpose(session)) + '</p>' + (blockNotice ? '<div class="hero-blocked"><b>' + escapeHtml(blockNotice) + '</b><button class="start-workout-btn ghost" onclick="openClientTab(\'coach\')">Message your coach</button></div>' : '<button class="start-workout-btn" ' + (disabled ? 'disabled' : '') + ' onclick="startActiveWorkout(\'' + escapeHtml(profile.id) + '\',false,\'' + escapeHtml(assignment && assignment.id || '') + '\')">' + (assignmentStatus(assignment) === 'in_progress' ? 'Continue workout' : 'Start workout') + '</button>') + '</section>' : clientFirstRunHeroHtml(profile))
    /* Her coach talking to her outranks a prompt to set a goal, so the goal card moves
     below the message rather than holding the slot directly under the hero. */
  + '<div class="client-grid">'
    + (assignment && assignment.coachNote ? '<section class="client-card"><div class="client-section-label">Coach message</div><h3>Update from your coach</h3><p>' + escapeHtml(assignment.coachNote) + '</p><div class="tool-actions"><button class="small-btn" onclick="openClientTab(\'coach\')">Open coach</button></div></section>' : '')
    + goalContractClientHtml(profile,"home")
  + receiptCard + recoveryCard + completionSummary + checkInCard + competition;
}
function openClientCheckInForActive(reviewType) { const profile = activeClientProfile(); openClientCheckIn(reviewType); if (profile) selectCheckInProfile(profile.id); }
function openClientRecoveryFollowUp() {
  // Retired. Kept so any lingering markup cannot call an undefined function.
  showToast("Recovery check-ins now happen in person with your trainer");
}
function clientProgramSource(profile) {
  const saved = savedProgramFor(profile); if (saved && saved.weeks && saved.weeks.length) return saved;
  const assignment = assignmentForClient(profile.id), session = clientAssignedSession(assignment,profile); if (!session) return null;
  return { profileId:profile.id,setup:{client:profile.name,weeks:1,days:1,goals:session.spec.goals || [session.spec.goal],trainingPhase:profile.trainingPhase || 'Current phase'},weeks:[{number:1,phase:{name:profile.trainingPhase || 'Current phase',directive:clientPurpose(session)},days:[{name:session.goalLabel || 'Today',session}]}],synthetic:true };
}
function assignmentForProgramDay(profileId,programId,weekNumber,dayNumber,sessionId) {
  return assignmentsForClient(profileId).find((item) => (programId && item.programId === programId && Number(item.programWeek) === Number(weekNumber) && Number(item.programDay) === Number(dayNumber)) || (sessionId && assignmentSessionIds(item).includes(sessionId))) || null;
}
function clientDayState(profile,assignment,isToday,index) {
  if (!assignment) return 'unscheduled';
  if (["completed","reviewed"].includes(assignmentStatus(assignment))) return 'completed';
  if (assignmentStatus(assignment) === "in_progress" || isToday) return 'scheduled';
  const scheduled = assignment.scheduledDate ? new Date(assignment.scheduledDate + "T12:00:00") : null;
  // An assignment with no date cannot be late - there is no date for today to be past. The day
  // grid pins an undated workout to Monday and this then judged it by GRID INDEX, so a workout
  // assigned on a Wednesday was labelled missed, in red, the moment the client opened it.
  if (!scheduled) return 'scheduled';
  return scheduled < new Date(new Date().toDateString()) ? 'missed' : 'scheduled';
}
function setClientProgramWeek(week) { clientProgramWeek = Number(week) || 1; writeClientSubTabState({programWeek:clientProgramWeek}); const profile = activeClientProfile(); if (profile) renderClientProgram(profile); }
function renderClientProgram(profile) {
  const out = byId("clientProgramContent"), program = clientProgramSource(profile); if (!out) return;
  if (!program) { out.innerHTML = '<div class="empty-state-polished"><b>No program assigned yet</b><p>Your coach-approved workout or multi-week program will appear here when it is ready.</p></div>'; return; }
  clientProgramWeek = Math.max(1,Math.min(clientProgramWeek,program.weeks.length)); const week = program.weeks[clientProgramWeek - 1], assignment = assignmentForClient(profile.id), todayIndex = mondayFirstDayIndex();
  const weekButtons = program.weeks.map((item) => '<button class="week-chip ' + (item.number === clientProgramWeek ? 'on' : '') + '" onclick="setClientProgramWeek(' + item.number + ')"><b>Week ' + item.number + '</b><span>' + escapeHtml(item.phase && item.phase.name || 'Training') + '</span></button>').join('');
  const trainingDays = week.days || [], scheduledByWeekday = {};
  trainingDays.forEach((day,dayIndex) => { const dayAssignment = assignmentForProgramDay(profile.id,program.id,week.number,dayIndex + 1,day.session && day.session.sessionId), weekday = dayAssignment && Number(dayAssignment.scheduledWeekday) || inferredTrainingDays(profile,trainingDays.length)[dayIndex] || dayIndex + 1; scheduledByWeekday[weekday] = {day,dayIndex,assignment:dayAssignment}; });
  const dayCards = Array.from({length:7},(_,index) => { const scheduled = scheduledByWeekday[index + 1], day = scheduled && scheduled.day, stateName = day ? clientDayState(profile,scheduled.assignment,index === todayIndex,index) : 'rest'; return '<button class="day-card ' + stateName + (index === todayIndex ? ' today' : '') + '" ' + (day ? 'onclick="selectClientProgramDay(' + scheduled.dayIndex + ')"' : 'disabled') + '><b>' + ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][index] + '</b><span>' + (day ? escapeHtml(day.name) : 'Rest day') + '</span><span>' + (stateName === 'unscheduled' ? 'not assigned' : stateName.replace('_',' ')) + '</span></button>'; }).join('');
  // A tap is remembered per client; nothing carries over to the next profile rendered.
  if (renderClientProgram.selectedFor !== profile.id) { renderClientProgram.selectedDay = null; renderClientProgram.selectedFor = profile.id; }
  const storedDay = renderClientProgram.selectedDay, seededDay = storedDay == null ? todaysProgramDayIndex(scheduledByWeekday,todayIndex) : storedDay;
  const selectedIndex = Math.min(Math.max(0,Number(seededDay) || 0),Math.max(0,trainingDays.length - 1)), selected = trainingDays[selectedIndex] || trainingDays[0], session = selected && selected.session;
  const selectedAssignment = selected ? assignmentForProgramDay(profile.id,program.id,week.number,selectedIndex + 1,session && session.sessionId) : null;
  const preview = session ? renderClientWorkoutPreview(profile,session,selectedAssignment) : '<div class="empty-state-polished"><b>Rest day</b><p>Recovery is part of the program. Your next scheduled workout is shown above.</p></div>';
  /* Rest days are days in the week but not work she was asked to do, so counting them in the
   denominator capped her own percentage below 100 forever. A finished lead-in is the mirror:
   it is not in the denominator at all, so counting it could push her past 100. */
  const restFree = (day) => typeof programDayIsRest === "function" ? !programDayIsRest(day) : Boolean(day && day.session);
  const programAssignments = assignmentsForClient(profile.id).filter((item) => item.programId === program.id && !item.restDay && !item.leadIn), completed = programAssignments.filter((item) => ["completed","reviewed"].includes(assignmentStatus(item))).length, total = program.weeks.reduce((sum,item) => sum + (item.days || []).filter(restFree).length,0);
  /* Home can be showing a rest hero while this tab shows the next workout with a live
     Start, because todaysProgramDayIndex looks forward. Say so here instead of letting the
     two screens disagree. */
  const restRowToday = typeof restDayForClientToday === "function" ? restDayForClientToday(profile.id) : null;
  const restStrip = restRowToday
    ? '<section class="client-card wide rest-today"><div class="client-section-label">Today</div>'
      + '<h3>Rest day \u2014 nothing scheduled</h3>'
      + '<p>Your next session is below. There is nothing to do today.</p></section>'
    : '';
  const leadInRow = typeof pendingLeadInFor === "function" ? pendingLeadInFor(profile.id,program.id) : null;
  const leadInCard = leadInRow
    ? '<section class="client-card wide lead-in"><div class="client-section-label">Before week 1</div>'
      + '<h3>' + escapeHtml(leadInRow.programDayName || "Extra session") + '</h3>'
      + '<p>You have one session before your program starts, on '
      + escapeHtml(leadInRow.scheduledDate ? new Date(leadInRow.scheduledDate + "T12:00:00").toLocaleDateString(undefined,{weekday:"long",month:"short",day:"numeric"}) : "your next training day")
      + '. Week 1 begins after it.</p></section>'
    : '';
  out.innerHTML = restStrip + leadInCard + clientWorkoutActionHtml(profile,session,selectedAssignment) + '<section class="client-card wide"><div class="client-section-label">Current program</div><h3>' + escapeHtml((program.setup.goals || profile.goals || ['general']).map((goal) => GOALS[goal] ? GOALS[goal].label : goal).join(' + ')) + '</h3><p>' + escapeHtml(week.phase && week.phase.directive || 'Follow the scheduled days and keep the main movements consistent through the phase.') + '</p><div class="hero-meta"><span>' + escapeHtml(week.phase && week.phase.name || program.setup.trainingPhase || 'Current phase') + '</span><span>Week ' + clientProgramWeek + ' of ' + program.weeks.length + '</span><span>' + completed + ' of ' + total + ' workouts complete</span></div><div class="week-strip">' + weekButtons + '</div><div class="day-grid">' + dayCards + '</div></section>' + preview
    + '<div class="client-grid"><section class="client-card"><div class="client-section-label">Upcoming workout</div><h3>' + escapeHtml(trainingDays[selectedIndex + 1] ? trainingDays[selectedIndex + 1].name : 'Next week') + '</h3><p>' + (trainingDays[selectedIndex + 1] ? escapeHtml(clientPurpose(trainingDays[selectedIndex + 1].session)) : 'Your coach will publish the next session when this week is complete.') + '</p></section><section class="client-card"><div class="client-section-label">Program progress</div><h3>' + (total ? Math.round(completed / total * 100) : 0) + '% complete</h3><p>Completed sessions are counted from saved workout sets.</p></section></div>';
}
function selectClientProgramDay(index) { renderClientProgram.selectedDay = Number(index) || 0; const profile = activeClientProfile(); writeClientSubTabState({selectedDay:renderClientProgram.selectedDay,selectedFor:profile ? profile.id : ""}); if (profile) renderClientProgram(profile); }
/* The Start button lived in the "Session options" aside at the END of the preview. On a phone
   the two-column grid collapses, so it landed below the program card AND the whole exercise
   list -- the owner found it at the bottom of the tab. The action leads the tab now and the
   aside keeps only the genuinely secondary choices.
   It also gates on the same safety hold Home uses. It did not before: this path checked only
   whether the day was assigned, so a client Home was blocking could still start here. */
function clientWorkoutActionHtml(profile,session,assignment) {
  if (!profile || !session) return "";
  const items = clientSessionExercises(session), equipment = clientSessionEquipment(session);
  const assignmentId = assignment && assignment.id || "";
  const done = Boolean(assignment) && ["completed","reviewed"].includes(assignmentStatus(assignment));
  const ready = Boolean(assignment) && !done;
  const notice = ready && typeof clientWorkoutBlockNotice === "function" ? clientWorkoutBlockNotice(profile,session) : "";
  const label = ready && assignmentStatus(assignment) === "in_progress" ? "Continue workout" : done ? "Workout complete" : "Start workout";
  const kicker = assignment && assignment.programWeek
    ? (Number(assignment.programWeek) === 0 ? "Before week 1" : "Week " + assignment.programWeek + " \u00b7 Day " + (assignment.programDay || 1))
    : "Next workout";
  return '<section class="client-card wide workout-action">'
    + '<div class="client-section-label">' + escapeHtml(kicker) + '</div>'
    + '<h3>' + escapeHtml((assignment && assignment.programDayName) || session.goalLabel || "Coach-planned workout") + '</h3>'
    + '<div class="hero-meta"><span>' + (session.spec.minutes || 60) + ' min</span><span>'
    + escapeHtml(equipment.slice(0,2).join(" \u00b7 ") || "Bodyweight") + '</span><span>'
    + items.length + ' exercises</span></div>'
    + (notice
      ? '<div class="hero-blocked"><b>' + escapeHtml(notice) + '</b><button class="start-workout-btn ghost" onclick="openClientTab(\'coach\')">Message your coach</button></div>'
      : '<button class="start-workout-btn" data-wt="client-start-workout" ' + (ready ? '' : 'disabled title="Your coach has not assigned this day yet, so this button is off."')
        + ' onclick="startActiveWorkout(\'' + escapeHtml(profile.id) + '\',false,\'' + escapeHtml(assignmentId) + '\')">' + label + '</button>')
    + '</section>';
}
function renderClientWorkoutPreview(profile,session,assignment) {
  const items = clientSessionExercises(session), equipment = clientSessionEquipment(session);
  const assignmentId = assignment && assignment.id || "", ready = assignment && !["completed","reviewed"].includes(assignmentStatus(assignment));
  return '<section class="workout-preview"><article class="client-card"><div class="client-section-label">' + escapeHtml(assignment && assignment.programWeek ? (Number(assignment.programWeek) === 0 ? 'Before week 1' : 'Week ' + assignment.programWeek + ' \u00b7 Day ' + (assignment.programDay || 1)) : 'Workout preview') + '</div><h3>' + escapeHtml((assignment && assignment.programDayName) || session.goalLabel || 'Coach-planned workout') + '</h3><div class="hero-meta"><span>' + (session.spec.minutes || 60) + ' min</span><span>' + escapeHtml(equipment.join(' · ') || 'Bodyweight') + '</span><span>' + items.length + ' exercises</span></div><p>' + escapeHtml(clientPurpose(session)) + '</p><div class="preview-list"><div class="preview-list-head"><b>Exercises (' + items.length + ')</b><span>Sets \u00d7 Reps</span></div>' + items.map((item,index) => '<div class="preview-exercise"><i>' + (index + 1) + '</i><b>' + escapeHtml(item.exercise.name) + '<small style="display:block;color:var(--text-faint);margin-top:3px">' + escapeHtml(item.block.title) + '</small></b><span>' + escapeHtml((item.exercise.rx || item.block.rx).sets + ' × ' + (item.exercise.rx || item.block.rx).reps) + '</span></div>').join('') + '</div></article><aside class="client-card"><div class="client-section-label">Session options</div>' + (!assignment ? '<div class="portal-note">This program day has not been assigned by the trainer yet.</div>' : '') + '<div class="secondary-actions"><button class="small-btn" ' + (ready ? '' : 'disabled') + ' onclick="startActiveWorkout(\'' + escapeHtml(profile.id) + '\',true,\'' + escapeHtml(assignmentId) + '\')">Use shortened workout</button><button class="small-btn" onclick="openClientPainReport()">Report a limitation</button></div><p style="margin-top:12px">Isolation swaps stay inside approved groups. Major compound changes require coach permission.</p></aside></section>';
}
function setClientProgressSection(section) { clientProgressSection = ["overview","performance","body","goals"].includes(section) ? section : "overview"; writeClientSubTabState({progressSection:clientProgressSection}); document.querySelectorAll('[data-client-progress]').forEach((button) => button.classList.toggle('on',button.dataset.clientProgress === clientProgressSection)); const profile = activeClientProfile(); if (profile) renderClientProgress(profile); }
/* The tile here read analysis.readiness, and nothing in the app has ever written a readiness
   entry -- zero writers repo-wide -- so it showed a dash forever. The weekly check-in does
   collect a 1-5 energy score, scoped by profileId, so the slot now carries something real.
   Still a dash when she has not checked in yet, which is honest rather than permanent. */
function latestClientEnergyLabel(profile) {
  if (!profile || typeof checkInsForProfile !== "function") return "\u2014";
  const recent = checkInsForProfile(profile.id) || [];
  const scored = recent.find((item) => Number.isFinite(Number(item && item.energy)) && Number(item.energy) > 0);
  return scored ? Number(scored.energy) + " / 5" : "\u2014";
}
function renderClientProgress(profile) {
  const out = byId("clientProgressContent"); if (!out) return; /* Body scans and body goals stay name-keyed: no writer stamps profileId on either,
     so the Body sub-tab is unchanged by this and still merges same-named clients. */
  /* Pass the profile so a client with a shared name cannot be shown the other person's
     scans or body goal. */
  const analysis = trainerAnalysisData(profile.name,profile), scans = inBodyScansFor(profile.name,profile), goal = bodyGoalFor(profile.name,profile), entries = trainerEntriesFor(profile.name,profile);
  if (clientProgressSection === 'overview') out.innerHTML = clientProgressReceiptsHtml(profile) + (typeof clientInsightsHtml === "function" ? clientInsightsHtml(profile,"client") : "") + '<div class="simple-stat-grid" style="margin-top:14px"><div class="simple-stat"><b>' + escapeHtml(analysis.evidenceLevel) + '</b><span>Data confidence</span></div><div class="simple-stat"><b>' + (analysis.recentWorkouts.length ? analysis.completion + '%' : '—') + '</b><span>Workout completion</span></div><div class="simple-stat"><b>' + (analysis.averageTrend == null ? 'Baseline' : (analysis.averageTrend >= 0 ? '+' : '') + analysis.averageTrend.toFixed(1) + '%') + '</b><span>Comparable-lift trend</span></div><div class="simple-stat"><b>' + escapeHtml(latestClientEnergyLabel(profile)) + '</b><span>Energy, last check-in</span></div></div><section class="client-card wide" style="margin-top:14px"><div class="client-section-label">What this is based on</div><h3>' + escapeHtml(analysis.evidenceDetail) + '</h3><p>Progress is shown only from completed workout reviews and comparable logged exercises—never as a percentile or unexplained composite score.</p></section><section class="client-card wide" style="margin-top:14px"><div class="client-section-label">What matters next</div><h3>From your coach</h3><p>' + escapeHtml(analysis.clientPriority || analysis.priority) + '</p></section>';
  else if (clientProgressSection === 'performance') out.innerHTML = '<section class="client-card wide"><div class="client-section-label">Performance</div><h3>Recent exercise progress</h3><div class="preview-list">' + (analysis.exercises.slice(0,10).map((item,index) => '<div class="preview-exercise"><i>' + (index + 1) + '</i><b>' + escapeHtml(item.label) + '</b><span>' + (item.trend == null ? 'Baseline' : (item.trend >= 0 ? '+' : '') + item.trend.toFixed(1) + '%') + '</span></div>').join('') || '<div class="empty-state-polished"><b>No performance trend yet</b><p>Repeat key exercises across workouts to build a useful comparison.</p></div>') + '</div></section>';
  else if (clientProgressSection === 'body') out.innerHTML = '<section class="client-card wide"><div class="client-section-label">Body</div><h3>' + (scans.length ? scans.length + ' body-composition scan' + (scans.length === 1 ? '' : 's') : 'No body data added') + '</h3><p>' + (scans.length ? 'Latest scan: ' + new Date(scans[0].date + 'T12:00:00').toLocaleDateString() + (scans[0].weight != null ? ' · ' + scans[0].weight + ' ' + scans[0].unit : '') + (scans[0].pbf != null ? ' · ' + scans[0].pbf + '% body fat' : '') : 'Body-composition tracking is optional and stays secondary to training quality and health.') + '</p></section>';
  else out.innerHTML = goalContractClientHtml(profile,"progress") + '<section class="client-card wide" style="margin-top:14px"><div class="client-section-label">Supporting evidence</div><h3>' + escapeHtml((profile.goals || []).map((item) => GOALS[item] ? GOALS[item].label : item).join(' + ') || 'General fitness') + '</h3><p>' + (goal && goal.enabled !== false ? 'Optional body-composition goal is active' + (goal.targetWeight ? ' · target ' + goal.targetWeight + ' ' + goal.unit : '') + (goal.targetPbf ? ' · target ' + goal.targetPbf + '% body fat' : '') + '.' : 'Body-composition goals are optional and separate from the main goal contract.') + '</p><div class="hero-meta"><span>' + entries.filter((entry) => entry.type === 'workout').length + ' reviewed workouts</span><span>' + entries.filter((entry) => entry.type === 'set').length + ' sets logged</span><span>' + entries.filter((entry) => entry.type === 'goal_milestone').length + ' milestones recorded</span></div></section>';
}
function currentAccountIdentity() {
  const identity = window.fit4lifeCloudIdentity || {};
  return { id:identity.id || '',email:identity.email || '',role:identity.role || window.fit4lifeCloudRole || '',displayName:identity.displayName || (identity.email ? identity.email.split('@')[0] : '') || 'Coach' };
}
function messageSenderRole(message) { return message.senderRole || (message.from === 'coach' ? 'trainer' : 'client'); }
function messageIsMine(message,viewerRole) {
  const identity = currentAccountIdentity(), senderRole = messageSenderRole(message);
  if (message.senderUserId && identity.id) return message.senderUserId === identity.id;
  return viewerRole === 'client' ? senderRole === 'client' : senderRole !== 'client';
}
function messageSenderLabel(message,profile,viewerRole) {
  if (messageIsMine(message,viewerRole)) return 'You';
  if (messageSenderRole(message) === 'client') return message.senderName || profile.name;
  return message.senderName || profile.assignedTrainerName || 'Your coach';
}
function messageThreadHtml(messages,profile,viewerRole) {
  if (!messages.length) return '<div class="empty-state-polished"><b>No direct messages yet</b><p>Your conversation with ' + escapeHtml(profile.assignedTrainerName || 'your coaching team') + ' will stay organized here.</p></div>';
  return '<div class="message-thread">' + messages.slice().reverse().map((message) => {
    const mine = messageIsMine(message,viewerRole), recipient = message.recipientName || (messageSenderRole(message) === 'client' ? profile.assignedTrainerName || 'Coaching team' : profile.name);
    return '<div class="message-row ' + (mine ? 'sent' : 'received') + '"><article class="message-bubble"><div class="message-bubble-head"><strong>' + escapeHtml(messageSenderLabel(message,profile,viewerRole)) + '</strong><time>' + new Date(message.createdAt).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}) + '</time></div><div class="message-bubble-body">' + escapeHtml(message.body) + '</div>' + (mine ? '<div class="message-recipient">Sent to ' + escapeHtml(recipient) + '</div>' : '') + '</article></div>';
  }).join('') + '</div>';
}
function loadClientMessages(profileId) { return loadLocalArray(CLIENT_MESSAGES_KEY).filter((item) => item.profileId === profileId).sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt))); }
function loadAttentionState() { return loadLocalObject(ATTENTION_STATE_KEY,{}); }
function attentionWaitingLabel(date) {
  const elapsed = Math.max(0,Date.now() - new Date(date || Date.now()).getTime());
  const minutes = Math.floor(elapsed / 60000);
  if (minutes < 2) return "just now";
  if (minutes < 60) return minutes + " min";
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + " hr";
  const days = Math.floor(hours / 24);
  return days + " day" + (days === 1 ? "" : "s");
}
function attentionItemIsVisible(item,state) {
  const saved = state[item.id];
  if (!saved) return true;
  if (saved.status === "done") return false;
  if (saved.status === "snoozed" && new Date(saved.until || 0).getTime() > Date.now()) return false;
  return true;
}
function trainerAttentionSnapshot() {
  const profiles = loadProfiles(), allMessages = loadLocalArray(CLIENT_MESSAGES_KEY), assignments = loadAssignedWorkouts(), checkins = loadCheckIns(), progress = loadProgress(), automationAlerts = loadAutomationAlerts(), now = Date.now();
  const unanswered = profiles.filter((profile) => {
    const thread = allMessages.filter((message) => message.profileId === profile.id).sort((a,b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    return thread.length && messageSenderRole(thread[thread.length - 1]) === "client";
  });
  const assignmentReviews = assignments.filter((assignment) => assignmentStatus(assignment) === "completed");
  const checkinReviews = checkins.filter((checkin) => !checkin.reviewedAt);
  const intakeReviews = [];
  const recoveryOverdue = profiles.map((profile) => ({profile,status:recoveryFollowUpStatus(profile)})).filter((item) => item.status.active && item.status.overdue);
  const formalReviews = profiles.filter((profile) => formalReviewStatus(profile).due);
  const receiptRequests = profiles.map((profile) => ({profile,status:nextProgressReceiptRequest(profile)})).filter((item) => item.status.due);
  const recognition = profiles.filter((profile) => {
    const recent = progress.filter((entry) => progressEntryBelongsToClient(entry,profile) && ["set","workout"].includes(entry.type) && now - new Date(entry.date || 0).getTime() <= 7 * 86400000).sort((a,b) => String(b.date).localeCompare(String(a.date)))[0];
    if (!recent) return false;
    const latestCoach = allMessages.filter((message) => message.profileId === profile.id && messageSenderRole(message) !== "client").sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
    const reviewedAssignment = assignments.find((assignment) => assignment.profileId === profile.id && assignmentStatus(assignment) === "reviewed" && new Date(assignment.coachReviewedAt || 0) >= new Date(recent.date));
    return !reviewedAssignment && (!latestCoach || new Date(latestCoach.createdAt) < new Date(recent.date));
  });
  const trainerRequests = window.fit4lifeCloudRole === "owner" ? (window.fit4lifeCloudRegistrationRequests || []).filter((request) => request.requested_role === "trainer" && request.status === "pending") : [];
  const ownerRequests = typeof loadOwnerRequests === "function" ? loadOwnerRequests().filter((request) => request.status === "pending" && (window.fit4lifeCloudRole === "owner" || request.requestedByUserId === currentAccountIdentity().id)) : [];
  const items = [];
  const push = (item) => { const profile = profiles.find((candidate) => candidate.id === item.profileId); items.push({urgency:"normal",createdAt:new Date().toISOString(),primaryCoach:Boolean(profile && profile.assignedTrainerId && profile.assignedTrainerId === currentAccountIdentity().id),...item}); };
  profiles.forEach((profile) => {
    const thread = allMessages.filter((message) => message.profileId === profile.id).sort((a,b) => String(a.createdAt).localeCompare(String(b.createdAt)));
    const latestMessage = thread[thread.length - 1];
    if (latestMessage && messageSenderRole(latestMessage) === "client") push({id:"message:" + latestMessage.id,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"message",urgency:"urgent",rank:0,createdAt:latestMessage.createdAt,label:"Unanswered message",detail:latestMessage.body || "Client is waiting for a response."});

    const painEntries = progress.filter((entry) => progressEntryBelongsToClient(entry,profile) && (
      entry.type === "pain"
      || entry.type === "substitution" && entry.data && entry.data.reason === "discomfort"
      || entry.type === "workout" && entry.data && entry.data.pain && entry.data.pain !== "none"
      || entry.type === "readiness" && entry.data && painRequiresSafetyHold(entry.data.painLevel || entry.data.pain,entry.data.movementChanged)
    )).sort((a,b) => String(b.date).localeCompare(String(a.date)));
    const latestPain = painEntries[0], reviewedAt = profile.coachAdjustment && new Date(profile.coachAdjustment.reviewedAt || 0).getTime();
    if (latestPain && new Date(latestPain.date || 0).getTime() > (reviewedAt || 0)) {
      const data = latestPain.data || {}, level = latestPain.type === "substitution" ? "orange" : normalizePainLevel(data.level || data.pain || (latestPain.type === "workout" ? data.painLevel : "yellow"),data.movementChanged), hold = painRequiresSafetyHold(level,data.movementChanged);
      push({id:"pain:" + latestPain.id,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"pain",urgency:hold ? "urgent" : "high",rank:hold ? 0 : 1,createdAt:latestPain.date,label:(PAIN_LEVELS[level] && PAIN_LEVELS[level].label || "Pain report") + (hold ? " · safety review" : " · monitor"),detail:latestPain.note || latestPain.value || "Review the affected movement before the next session."});
    }

    const restCheckIn = typeof restDayForClientToday === "function" ? restDayForClientToday(profile.id) : null;
    if (restCheckIn) push({id:"rest-checkin:" + restCheckIn.id,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"rest_checkin",urgency:"normal",rank:5,createdAt:new Date().toISOString(),label:"Rest day \u2014 check in with " + String(profile.name || "").split(" ")[0],detail:"No workout is scheduled for today. Text them yourself and ask how they are feeling. Skipping it costs them nothing."});
    const intakeStatus = intakeCompletion(profile);
    const baselineState = baselineStateForProfile(profile);
    if (baselineState.status === "provisional") push({id:"baseline-review:" + profile.id + ":" + String((baselineState.evidence[0] && baselineState.evidence[0].entry.date) || "ready"),profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"baseline",urgency:"high",rank:1,createdAt:(baselineState.evidence[0] && baselineState.evidence[0].entry.date) || profile.updatedAt,label:"Baseline evidence ready",detail:"Calibration anchors are complete. Verify pain response, confidence, effort, and exercise fit before tailored programming."});
    else if (["missing","due"].includes(baselineState.status) && intakeStatus.status === "complete") push({id:"baseline-needed:" + profile.id + ":" + baselineState.status,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"baseline",urgency:"normal",rank:4,createdAt:profile.updatedAt,label:baselineState.status === "due" ? "Baseline update needed" : "Calibration plan needed",detail:"Build one useful calibration workout for a once-weekly client or split the goal-specific anchors across two visits."});

    const recoveryDue = recoveryFollowUpStatus(profile);
    if (recoveryDue.active && recoveryDue.overdue) push({id:"recovery-overdue:" + recoveryDue.assignment.id,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"recovery_due",urgency:"high",rank:2,createdAt:recoveryDue.targetEnd.toISOString(),label:"Recovery pulse overdue",detail:"The short 24–48 hour follow-up has not been completed. Send a reminder if this workout needs closer recovery or pain follow-up."});

    const activity = progress.filter((entry) => progressEntryBelongsToClient(entry,profile)).sort((a,b) => String(b.date).localeCompare(String(a.date)))[0];
    const profileAge = now - new Date(profile.updatedAt || profile.createdAt || now).getTime();
    if ((activity && now - new Date(activity.date).getTime() > 21 * 86400000) || (!activity && profileAge > 21 * 86400000 && assignmentsForClient(profile.id).length > 0)) push({id:"inactive:" + profile.id + ":" + String(activity && activity.id || "none"),profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"inactive",rank:6,createdAt:activity && activity.date || profile.updatedAt,label:"Follow-up due",detail:activity ? "No recorded activity for more than 21 days." : "No workout activity has been recorded for this client."});

    const program = savedProgramFor(profile), programAssignments = program ? assignments.filter((item) => item.profileId === profile.id && item.programId === program.id) : [], future = programAssignments.filter((item) => ["assigned","in_progress"].includes(assignmentStatus(item)));
    if (program && programAssignments.length && future.length <= 1) push({id:"program-ending:" + profile.id + ":" + program.id,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"program",urgency:"high",rank:2,createdAt:program.savedAt || program.createdAt,label:"Program running out",detail:future.length ? "Only one published workout remains." : "No published workout remains in the current program."});
  });
  assignmentReviews.forEach((assignment) => {
    const profile = profiles.find((item) => item.id === assignment.profileId) || profiles.find((item) => clientMatches(item.name,assignment.client));
    const review = assignment.clientReview || {}, painHold = painRequiresSafetyHold(review.painLevel || review.pain,review.movementChanged), urgent = Boolean(review.questions || painHold);
    push({id:"workout-review:" + assignment.id,profileId:profile && profile.id || assignment.profileId,client:assignment.client,trainer:profile && profile.assignedTrainerName || "Coaching team",kind:"workout",urgency:urgent ? "urgent" : "high",rank:urgent ? 0 : 1,createdAt:assignment.completedAt || assignment.assignedAt,label:review.questions ? "Client question after workout" : review.pain && review.pain !== "none" ? (painHold ? "Workout pain safety review" : "Workout discomfort review") : "Workout review ready",detail:review.questions ? review.questions : review.pain && review.pain !== "none" ? (review.injuryDetails || "Review the reported " + (INJURY_LABELS[review.injuryArea] || review.injuryArea || "pain") + " before the next workout.") : "Review completion, logged sets, effort, and the client’s note before adjusting the plan."});
  });
  checkinReviews.forEach((checkin) => {
    const profile = profiles.find((item) => item.id === checkin.profileId) || profiles.find((item) => clientMatches(item.name,checkin.client));
    const painHold = painRequiresSafetyHold(checkin.painLevel || checkin.pain,checkin.movementChanged), recovery = checkin.reviewType === "recovery_24_48";
    const recoveryConcern = recovery && (Number(checkin.recovery) <= 2 || Number(checkin.soreness) >= 4 || ["unsure","no"].includes(checkin.nextSessionReadiness) || ["same","worse"].includes(checkin.painTrend));
    const urgent = painHold || recovery && (checkin.painTrend === "worse" || checkin.nextSessionReadiness === "no");
    const high = Boolean(checkin.question || Number(checkin.pain) > 0 || recoveryConcern);
    const recoveryDetail = painHold ? "Pain changed movement or stopped training. Review the affected area before the next workout." : checkin.painTrend === "worse" ? "Discomfort is worse after the workout. Review before the next similar movement." : checkin.nextSessionReadiness === "no" ? "Client does not feel ready for the next planned session." : Number(checkin.soreness) >= 4 ? "Soreness is affecting normal activity; review volume and recovery before the next similar session." : Number(checkin.recovery) <= 2 ? "Client reports poor recovery after the workout." : checkin.note ? "Client note: " + checkin.note : "Recovery looks on track. Review and acknowledge the client’s follow-through.";
    push({id:"checkin:" + checkin.id,profileId:profile && profile.id || checkin.profileId,client:checkin.client,trainer:profile && profile.assignedTrainerName || "Coaching team",kind:recovery ? "recovery" : "checkin",urgency:urgent ? "urgent" : high ? "high" : "normal",rank:urgent ? 0 : high ? 1 : 3,createdAt:checkin.createdAt || checkin.date,label:recovery ? "24–48h recovery pulse ready" : checkin.reviewType === "starter_week_1" ? "First-week review ready" : "Weekly check-in ready",detail:recovery ? recoveryDetail : checkin.question ? "Client question: " + checkin.question : painHold ? "Pain changed movement or stopped training. Review the affected area before the next workout." : Number(checkin.pain) > 0 ? "Mild discomfort reported with movement still normal. Monitor and reply before progression." : "Review adherence, recovery, wins, barriers, and next-week schedule."});
  });
  receiptRequests.forEach(({profile,status}) => push({id:"progress-receipt:" + status.type + ":" + profile.id + ":" + String(status.startAt || ""),profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:status.type === "formal" ? "receipt_formal" : "receipt_weekly",urgency:status.type === "formal" ? "high" : "normal",rank:status.type === "formal" ? 2 : 3,createdAt:status.draft && status.draft.updatedAt || status.dueAt || status.startAt,label:status.type === "formal" ? "Formal progress receipt requested" : "Weekly progress receipt requested",detail:status.reason + " Review the evidence, make the next change specific, and publish it to the client."}));
  recognition.forEach((profile) => {
    const recent = progress.filter((entry) => progressEntryBelongsToClient(entry,profile) && ["set","workout"].includes(entry.type)).sort((a,b) => String(b.date).localeCompare(String(a.date)))[0];
    if (recent) push({id:"recognition:" + recent.id,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"recognition",urgency:"positive",rank:4,createdAt:recent.date,label:"Positive recognition due",detail:"Acknowledge consistency or progress before giving the next correction."});
  });
  automationAlerts.forEach((alert) => {
    const profile = profiles.find((item) => item.id === alert.profileId);
    if (!profile) return;
    push({id:"automation:" + alert.id,profileId:profile.id,client:profile.name,trainer:profile.assignedTrainerName || "Coaching team",kind:"automation",urgency:"high",rank:2,createdAt:alert.createdAt,label:alert.title || "Coach alert",detail:alert.copy || "A saved trainer rule matched this client and needs human review."});
  });
  trainerRequests.forEach((request) => push({id:"trainer-request:" + request.id,profileId:"",client:request.full_name || request.email || "Trainer request",trainer:"Owner confirmation",kind:"trainer_request",urgency:"normal",rank:3,createdAt:request.created_at,label:"Trainer access request",detail:"Owner approval is required before this account can see client records."}));
  ownerRequests.forEach((request) => push({id:"owner-request:" + request.id,profileId:request.profileId || "",client:request.client || "Workspace",trainer:request.requestedByName || "Trainer",kind:"owner_request",urgency:"normal",rank:3,createdAt:request.createdAt,label:ownerRequestLabel(request.type),detail:request.summary}));
  // Session-readiness signals come from the calendar layer, which loads later. Guarded
  // so the snapshot still works if that file is absent.
  if (typeof upcomingSessionAttentionItems === "function") { try { upcomingSessionAttentionItems().forEach(push); } catch (error) {} }
  if (typeof followUpAttentionItems === "function") { try { followUpAttentionItems().forEach(push); } catch (error) {} }
  /* The badge used to count every receipt row that was DUE, not every row the trainer can
     actually see, so a dismissed or snoozed row still showed in the count with nothing
     behind it. Count what survives the filter. */
  /* Follow-ups the trainer put on the calendar. Until 2026-12-10 one sat on its date and chased
     nobody: the Action Centre has had a "followup" category since it was built and nothing in the
     app ever produced an item for it, so the filter was dead. A repeating "review this programme"
     is worth nothing if the trainer has to go looking for it.
     The window is anchored on TODAY, not on the month the calendar is showing. */
  if (typeof loadCalendarEvents === "function" && typeof calendarExpandAll === "function") {
    const todayKey = calendarDateKey(new Date());
    const sinceKey = calendarDateKey(calendarAddDays(new Date(), -90));
    calendarExpandAll(loadCalendarEvents(), sinceKey, todayKey).forEach((event) => {
      if (!event || event.type !== "followup") return;
      if (event.status === "completed" || event.status === "cancelled") return;
      /* The window passed to the expander does not bound a one-off: an event with no repeat rule
         is handed back whatever window is asked for, because the calendar filters by date itself.
         So the bounds are checked here, or a follow-up booked for next month would nag today. */
      if (!event.date || event.date > todayKey || event.date < sinceKey) return;
      const followProfile = profiles.find((candidate) => candidate.id === event.profileId);
      const late = Math.round((calendarDate(todayKey) - calendarDate(event.date)) / 86400000);
      push({id:"calendar-followup:" + event.id,profileId:event.profileId || "",
        client:followProfile && followProfile.name || event.client || "Workspace",
        trainer:event.trainerName || "Coaching team",
        kind:"calendar_followup",category:"followup",
        /* A week past due is the point at which it stops being a plan and starts being a miss. */
        urgency:late >= 7 ? "urgent" : "normal",rank:late >= 7 ? 2 : 5,createdAt:event.date,
        label:event.title || "Follow-up due",
        detail:late <= 0 ? "Due today" : late === 1 ? "1 day overdue" : late + " days overdue"});
    });
  }
  const attentionState = loadAttentionState(), visibleItems = items.filter((item) => attentionItemIsVisible(item,attentionState)).sort((a,b) => Number(a.rank || 9) - Number(b.rank || 9) || Number(b.primaryCoach) - Number(a.primaryCoach) || new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
  const visibleReceiptRequests = visibleItems.filter((item) => ["receipt_formal","receipt_weekly"].includes(item.kind));
  return {unanswered,assignmentReviews,checkinReviews,intakeReviews,recoveryOverdue,formalReviews,receiptRequests,recognition,trainerRequests,ownerRequests,automationAlerts,reviews:intakeReviews.length + assignmentReviews.length + checkinReviews.length + visibleReceiptRequests.length,items:visibleItems};
}
function openCoachAttentionItem(profileId,kind,itemId) {
  if (kind === "trainer_request") { openCoachDestination(window.fit4lifeCloudRole === "owner" ? "access" : "approvals"); return; }
  if (kind === "owner_request") { openCoachDestination("approvals"); return; }
  const profile = loadProfiles().find((item) => item.id === profileId);
  if (!profile) { openCoachDestination(kind === "message" ? "messages" : "clients"); return; }
  selectedTrainerClient = profile.name;
  selectedInBodyScanId = "";
  trainerSummaryState = newTrainerSummaryState();
  trainerSummaryState.tab = attentionTabForKind(kind);
  show("trainer");
  renderTrainerHub(profile.name);
  if (kind === "workout") setTimeout(() => openCoachAdjustment(profile.id),30);
  else if (kind === "baseline") setTimeout(() => openBaselineReview(profile.id),30);
  else if (kind === "pain") setTimeout(() => { const target = byId("client-safety-reports"); if (target) target.scrollIntoView({behavior:"smooth",block:"start"}); },30);
  else if (["checkin","recovery"].includes(kind)) { const checkInId = String(itemId || "").split(":")[1]; if (checkInId) setTimeout(() => replyToClientCheckIn(checkInId),30); }
  else if (["receipt_weekly","receipt_formal"].includes(kind)) setTimeout(() => openProgressReceiptEditor(profile.id,kind === "receipt_formal" ? "formal" : "weekly"),30);
}
function updateCoachAttentionItem(id,status) {
  const state = loadAttentionState();
  state[id] = status === "snoozed"
    ? {status:"snoozed",until:new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),updatedAt:new Date().toISOString(),updatedBy:currentAccountIdentity().displayName}
    : {status:"done",updatedAt:new Date().toISOString(),updatedBy:currentAccountIdentity().displayName};
  if (!writeLocalObject(ATTENTION_STATE_KEY,state)) return false;
  if (status === "done" && typeof releaseCoachTask === "function") releaseCoachTask(id);
  if (status === "done" && String(id).startsWith("automation:")) {
    const alertId = String(id).slice("automation:".length);
    if (!writeLocalArray(AUTOMATION_ALERTS_KEY,loadAutomationAlerts().filter((item) => item.id !== alertId),500)) return false;
  }
  renderTrainerAttention();
  showToast(status === "snoozed" ? "Reminder snoozed until tomorrow" : "Attention item marked handled");
  return true;
}
/* The real one is v6RenderTrainerAttention (action-calendar.js), which loads after this file
   and replaces the binding. A 26-line version used to sit here that could never run and was
   still being maintained. It is not kept as a fallback - it needed four helpers that only
   exist in action-calendar.js, so it would have thrown anyway.
   This stub exists only so the binding is always defined: show() (navigation.js) calls it
   unguarded, and an undefined call there would stop every navigation in the app. */
function renderTrainerAttention() { return typeof trainerAttentionSnapshot === "function" ? trainerAttentionSnapshot() : null; }
function sendClientMessage() {
  const profile = activeClientProfile(), input = byId('clientMessageInput'); if (!profile || !input || !input.value.trim()) return;
  const identity = currentAccountIdentity(), messages = loadLocalArray(CLIENT_MESSAGES_KEY), body = input.value.trim(), messageId = 'message-' + Date.now();
  messages.unshift({id:messageId,profileId:profile.id,client:profile.name,from:'client',senderRole:'client',senderUserId:identity.id || '',senderName:profile.name,recipientRole:'trainer',recipientUserId:profile.assignedTrainerId || '',recipientName:profile.assignedTrainerName || 'Coaching team',body,createdAt:new Date().toISOString()});
  if (!writeLocalArray(CLIENT_MESSAGES_KEY,messages,1000)) return false; input.value = ''; renderClientCoach(profile); renderTrainerAttention(); showToast('Message sent to ' + (profile.assignedTrainerName || 'your coaching team'));
  if (typeof notifyMessageSent === 'function') notifyMessageSent(profile.id,messageId);
  return true;
}
function renderClientCoach(profile) {
  const out = byId('clientCoachContent'); if (!out) return; const assignment = assignmentForClient(profile.id), messages = loadClientMessages(profile.id), checkins = weeklyCheckInsForProfile(profile.id), recoveryFollowUps = recoveryFollowUpsForProfile(profile.id), recoveryStatus = recoveryFollowUpStatus(profile), pain = loadProgress().filter((entry) => (entry.profileId === profile.id || clientMatches(entry.client,profile.name)) && (entry.type === 'pain' || entry.type === 'substitution' && entry.data && entry.data.reason === 'discomfort'));
  out.innerHTML = '<div class="client-grid"><section class="client-card wide"><div class="client-section-label">Direct messages · ' + escapeHtml(profile.assignedTrainerName || 'Coaching team') + '</div>' + messageThreadHtml(messages,profile,'client') + '<div class="message-compose"><div class="compact-field"><label for="clientMessageInput">Message ' + escapeHtml(profile.assignedTrainerName || 'your coaching team') + '</label><input id="clientMessageInput" placeholder="Ask one clear question" onkeydown="if(event.key===\'Enter\')sendClientMessage()"></div><button class="small-btn primary" onclick="sendClientMessage()">Send message</button></div></section>'
    + '<section class="client-card"><div class="client-section-label">Weekly check-ins</div><h3>' + checkins.length + ' submitted</h3><p>Recovery, adherence, wins, barriers, and next-week schedule.</p><div class="tool-actions"><button class="small-btn" onclick="openClientCheckInForActive()">Open check-in</button></div></section>'
    + '<section class="client-card"><div class="client-section-label">Coach feedback</div><h3>' + (assignment && assignment.coachNote ? 'New feedback' : 'No new feedback') + '</h3><p>' + escapeHtml(assignment && assignment.coachNote || 'Post-workout coaching decisions will appear here.') + '</p></section>'
    + '<section class="client-card"><div class="client-section-label">Program updates</div><h3>' + escapeHtml(clientWorkoutStatusLabel(assignment)) + '</h3><p>Important assignment and phase changes stay separate from direct messages.</p></section>'
    + '<section class="client-card"><div class="client-section-label">Pain & limitations</div><h3>' + pain.length + ' report' + (pain.length === 1 ? '' : 's') + '</h3><p>Pain-related exercise changes notify the coach and stay attached to the workout.</p><div class="tool-actions"><button class="small-btn" data-wt="client-report-pain" onclick="openClientPainReport()">Report pain</button></div></section>'
    + '<section class="client-card"><div class="client-section-label">Appointments</div><h3>No appointment scheduled</h3><p>Upcoming coaching appointments will appear here when calendar syncing is connected.</p></section>'
    + '<section class="client-card"><div class="client-section-label">Resources</div><h3>Training guides</h3><p>Use the RPE/RIR guide and exercise instructions from More.</p><div class="tool-actions"><button class="small-btn" onclick="openClientTab(\'more\')">Open resources</button></div></section>' + (typeof clientCoachNotesHtml === 'function' ? clientCoachNotesHtml(profile) : '') + '</div>';
}
function clientSessionUsesLoadedBar(session) {
  return clientSessionExercises(session).some(({exercise}) => ["rack","platform","barbell"].includes(exercise.zone) || /barbell/i.test(exercise.name || ""));
}
/* "Account & profile" - the screen the last step of the consultation has always told clients
   to come to, and which did not exist. More held tools, habits, the library, nutrition and
   education, and nothing about their own account at all.

   The email is shown and not editable on purpose: it is what they sign in with AND what a
   trainer pre-approved them against, so a typo here would lock them out of their own account
   with no way back. Changing it is a trainer job.

   Goals, preferences and limitations are not duplicated here - the consultation card directly
   below already opens all of that with "Review or update", and two places to edit the same
   answers is how they end up disagreeing. */
function clientAccountCardHtml(profile,trainerPreview) {
  if (!profile) return "";
  const identity = typeof currentAccountIdentity === "function" ? currentAccountIdentity() : {};
  const email = profile.email || identity.email || "";
  const phone = profile.phone || profile.contactPhone || "";
  return '<section class="client-card wide" id="client-account-settings"><div class="client-section-label">Account &amp; profile</div>'
    + '<h3>Your account</h3>'
    + '<div class="client-fact"><span>Signing in as</span><b>' + escapeHtml(email || 'Not recorded') + '</b></div>'
    + '<p class="storage-note">Your email is how you sign in, and it is the address your trainer has on file for you. '
    + 'Ask them if it needs changing \u2014 changing it here could lock you out of your own account.</p>'
    + (phone ? '<div class="client-fact"><span>Phone</span><b>' + escapeHtml(phone) + '</b></div>' : '')
    + '<div class="tool-actions">'
    + (trainerPreview ? '' : '<button class="small-btn primary" onclick="openClientPasswordDialog()">Change my password</button>')
    + '<button class="small-btn" onclick="openClientIntake(\'' + escapeHtml(profile.id) + '\',\'client\')">Update my details</button>'
    + '</div>'
    + (trainerPreview ? '<p class="storage-note">You are previewing this client, so their password cannot be changed from here.</p>' : '')
    + '</section>';
}

/* Only the account holder can do this, which is the decision that was made deliberately: no
   trainer can set or see it. The cost is that a forgotten password can only be recovered by
   the emailed reset link, so that email has to keep working. */
async function openClientPasswordDialog() {
  if (typeof window.fit4lifeCloudSetOwnPassword !== "function") { showToast("The secure connection is not ready yet"); return false; }
  if (typeof askForText !== "function") { showToast("This is not available on this screen"); return false; }
  const first = await askForText("Choose a new password", "", { type:"password", confirmLabel:"Continue",
    note:"At least 8 characters. You will use this every time you sign in." });
  if (first === null) return false;
  const password = String(first || "");
  if (password.length < 8) { showToast("Use a password with at least 8 characters"); return false; }
  const again = await askForText("Type it once more", "", { type:"password", confirmLabel:"Change password",
    note:"Making sure it is what you meant \u2014 a mistyped password would lock you out." });
  if (again === null) return false;
  if (String(again) !== password) { showToast("Those did not match. Nothing was changed."); return false; }
  const result = await window.fit4lifeCloudSetOwnPassword(password);
  if (!result || !result.ok) { showToast((result && result.error) || "The password could not be changed"); return false; }
  showToast("Password changed. Use it next time you sign in.");
  return true;
}
function renderClientMore(profile) {
  const out = byId('clientMoreContent'), trainerPreview = trainerClientPreviewActive(), assignment = assignmentForClient(profile.id), session = clientAssignedSession(assignment,profile), showPlateMath = clientSessionUsesLoadedBar(session); if (!out) return;
  out.innerHTML = '<div class="client-grid">' + clientAccountCardHtml(profile,trainerPreview) + (!trainerPreview && typeof pushAlertsCardHtml === 'function' ? '<section class="client-card wide">' + pushAlertsCardHtml() + '</section>' : '') + (typeof clientConsultationClientCardHtml === 'function' ? clientConsultationClientCardHtml(profile,trainerPreview) : '') + '<section class="client-card wide" id="client-more-tools"><div class="client-section-label">Workout help</div><h3>Only the tools that support your current workout</h3><p>Rest timing is already built into the active workout. Your trainer handles max-strength estimates and programming decisions.</p><div class="client-grid client-more-tool-grid"><div class="client-action-row"><span><b>RPE / RIR guide</b><span>Understand how hard each working set should feel.</span></span><button class="small-btn" onclick="openTools(\'rpe\')">Open guide</button></div>'
    + (showPlateMath ? '<div class="client-action-row"><span><b>Plate calculator</b><span>Your current workout uses loaded bar equipment.</span></span><button class="small-btn" onclick="openTools(\'plate\')">Open calculator</button></div>' : '') + '</div></section>'
    + '<section class="client-card wide"><div class="client-section-label">Exercise guidance</div><h3>Cues and substitutions appear where you need them</h3><p>Open your workout to see the coach’s instructions, prior performance, set-by-set logging, and safe replacement options for each movement.</p><div class="tool-actions"><button class="small-btn" onclick="openClientTab(\'program\')">Open my workout</button></div></section>'
    + '<section class="client-card wide"><div class="client-section-label">' + (trainerPreview ? 'Owner preview controls' : 'Account & settings') + '</div><div class="client-action-row"><span><b>' + escapeHtml(profile.name) + '</b><span>@' + escapeHtml(profileUsername(profile)) + ' · ' + EXP_LABEL(profile.experience) + '</span></span><button class="small-btn" onclick="' + (trainerPreview ? 'exitTrainerClientPreview()' : 'fit4lifeCloudSignOut()') + '">' + (trainerPreview ? 'Return to owner workspace' : 'Sign out') + '</button></div><p style="margin-top:10px">' + (trainerPreview ? 'You are signed in as an owner and viewing this selected client’s live experience. Use the preview selector above to switch clients.' : 'This client account opens only its connected profile. All approved trainers may review this record and cover normal coaching work; a primary coach, when assigned, leads routine follow-up. When cloud status says “Saved across devices,” workouts, completed sets, messages, check-ins, and progress are synchronized.') + '</p></section></div>';
  if (typeof refreshPushAlertsCards === 'function') refreshPushAlertsCards();
}
function openClientPainReport() {
  const profile = activeClientProfile(); if (!profile) return;
  fillSelectOptions(byId("clientPainArea"),painLocationOptions(true),"");
  byId("clientPainLevel").value = "";   // no default on a safety field - the client chooses
  byId("clientPainMovementChanged").value = "no";
  byId("clientPainScore").value = "";
  byId("clientPainExercise").value = activeWorkout ? (() => {
    const data = activeAssignmentAndSession(), unit = data.session && activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex];
    return unit && (unit.items[activeWorkout.pairIndex] || unit.items[0]).name || "";
  })() : "";
  byId("clientPainDetails").value = "";
  updateClientPainAction();
  byId("clientPainModal").classList.add("open");
}
function closeClientPainReport() { byId("clientPainModal").classList.remove("open"); }
function syncClientPainLevel() {
  if (byId("clientPainMovementChanged").value === "yes" && painLevelInfo(byId("clientPainLevel").value).rank < PAIN_LEVELS.orange.rank) byId("clientPainLevel").value = "orange";
  updateClientPainAction();
}
function updateClientPainAction() {
  const info = painLevelInfo(byId("clientPainLevel") && byId("clientPainLevel").value,byId("clientPainMovementChanged") && byId("clientPainMovementChanged").value), out = byId("clientPainAction");
  if (!out) return;
  out.style.setProperty("--pain-color",info.color);
  out.innerHTML = "<b>" + escapeHtml(info.label) + "</b>" + escapeHtml(info.action);
}
function saveClientPainReport() {
  const profile = activeClientProfile(); if (!profile) return null;
  const movementChanged = byId("clientPainMovementChanged").value === "yes";
  // normalizePainLevel turns an empty value into the mildest level, which would file an
  // unanswered safety question as "mild". It has to be asked, not assumed.
  const chosenLevel = byId("clientPainLevel").value;
  if (!chosenLevel) { showToast("Choose how it feels first"); byId("clientPainLevel").focus(); return null; }
  const level = normalizePainLevel(chosenLevel,movementChanged), info = PAIN_LEVELS[level];
  const area = byId("clientPainArea").value, exercise = byId("clientPainExercise").value.trim(), details = byId("clientPainDetails").value.trim(), rawScore = byId("clientPainScore").value;
  if (!area) { showToast("Choose where you felt it"); byId("clientPainArea").focus(); return null; }
  if (info.rank >= PAIN_LEVELS.orange.rank && !exercise) { showToast("Name the movement or exercise that changed"); byId("clientPainExercise").focus(); return null; }
  if (info.rank >= PAIN_LEVELS.orange.rank && details.length < 5) { showToast("Briefly describe what changed and whether you stopped"); byId("clientPainDetails").focus(); return null; }
  const data = {area,injuryArea:area,level,pain:info.legacy,movementChanged,exercise,details,painScore:rawScore === "" ? null : Math.max(0,Math.min(10,Number(rawScore))),coachNotice:true,safetyHold:activeAssignmentSupervision() !== "trainer" && info.rank >= PAIN_LEVELS.orange.rank};
  /* A hold exists because nobody was there to answer. On a trainer-led session somebody was -
     out loud, before this got typed - so it is still recorded and still raises a coach task,
     but it does not lock the next workout. Floor hours still holds: the trainer is in the room
     but may not have been at this rack when it happened. */
  const record = addProgressEntry({type:"pain",profileId:profile.id,client:profile.name,sessionId:activeWorkout && activeWorkout.sessionId || "",label:info.label,value:INJURY_LABELS[area] || area,note:(exercise ? exercise + " · " : "") + (details || info.action),data});
  if (!record) return null;
  if (typeof notifyEvent === "function" && window.fit4lifeCloudRole === "client") notifyEvent("pain",profile.id,record.id,profile.assignedTrainerId);
  if (data.safetyHold && activeWorkout) {
    const current = activeAssignmentAndSession(), unit = current.session && activeWorkoutUnits(current.session,activeWorkout.shortened)[activeWorkout.unitIndex], activeExercise = unit && (unit.items[activeWorkout.pairIndex] || unit.items[0]);
    if (activeExercise) {
      activeWorkout.skippedExercises[activeWorkout.unitIndex + "::" + activeExercise.name] = {at:new Date().toISOString(),reason:"pain",level};
      saveActiveWorkoutState();
    }
  }
  closeClientPainReport();
  showToast(level === "yellow" ? "Yellow caution saved and sent to your trainer" : level === "orange" ? "Exercise stopped — report sent for trainer review" : "Workout stopped — report sent for trainer review");
  if (level === "red" && activeWorkout) { saveActiveWorkoutState(); openClientTab("coach"); }
  else if (currentView === "active-workout") renderActiveWorkout();
  else if (currentView === "client-coach") renderClientCoach(profile);
  return record;
}

/* Focused workout execution. The active location is stored after every move,
   while every completed set continues to use the existing progress model. */
function loadActiveWorkoutState() { try { const value = JSON.parse(localStorage.getItem(ACTIVE_WORKOUT_KEY) || 'null'); return value && typeof value === 'object' ? value : null; } catch (_) { return null; } }
function saveActiveWorkoutState() { try { if (activeWorkout) localStorage.setItem(ACTIVE_WORKOUT_KEY,JSON.stringify(activeWorkout)); else localStorage.removeItem(ACTIVE_WORKOUT_KEY); } catch (_) {} }
function activeWorkoutUnits(session,shortened) {
  const units = [];
  (session.blocks || []).forEach((block,bi) => {
    if (shortened && ['iso','finisher','conditioning'].includes(block.key)) return;
    const groups = block.groups && block.groups.length ? block.groups : (block.items || []).map((item) => ({type:'straight',items:[item]})), used = new Set();
    groups.forEach((group) => { const items = (group.items || []).map((groupItem) => (block.items || []).find((item) => item.name === groupItem.name) || groupItem).filter((item) => !used.has(item.name)); items.forEach((item) => used.add(item.name)); if (items.length) units.push({block,bi,type:group.type === 'superset' && items.length > 1 ? 'superset' : 'straight',items}); });
    (block.items || []).filter((item) => !used.has(item.name)).forEach((item) => units.push({block,bi,type:'straight',items:[item]}));
  });
  return units;
}
// One implementation of "which day is it" lives in action-calendar.js.
function localDayKey(value) { return calendarDateKey(value || Date.now()); }
function startActiveWorkout(profileId,shortened,assignmentId) {
  const profile = loadProfiles().find((item) => item.id === profileId), assignments = loadAssignedWorkouts(), selected = assignmentId ? assignments.find((item) => item.id === assignmentId && item.profileId === profileId) : assignmentForClient(profileId), assignmentIndex = selected ? assignments.findIndex((item) => item.id === selected.id) : -1; if (!profile || assignmentIndex < 0) { showToast('No coach-approved workout is assigned yet'); return null; }
  if (["completed","reviewed"].includes(assignmentStatus(assignments[assignmentIndex]))) { showToast('That workout is already complete. Choose the next scheduled workout.'); return null; }
  const currentSession = clientAssignedSession(assignments[assignmentIndex],profile);
  const unresolvedSafety = unresolvedClientSafetyHold(profile);
  if (unresolvedSafety) { showToast("Workout paused until your trainer reviews the recent pain or discomfort report"); return null; }
  // Assigned before the flag appeared, or assigned on an older build - gate the run too,
  // not just the write.
  const screeningHold = typeof clientHealthScreeningHold === "function" ? clientHealthScreeningHold(profile) : null;
  if (screeningHold) { showToast("Workout paused: " + screeningHold); return null; }
  const safetyConflicts = sessionSafetyConflictsForProfile(currentSession,profile);
  if (safetyConflicts.length) {
    addProgressEntry({type:"safety_hold",client:profile.name,profileId:profile.id,sessionId:currentSession && currentSession.sessionId || "",label:"Workout safety recheck",value:"Trainer review required",note:safetyConflicts.join(" · "),data:{conflicts:safetyConflicts}});
    showToast("Workout paused for trainer review: " + safetyConflicts.slice(0,2).join(" · "));
    return null;
  }
  if (assignmentStatus(assignments[assignmentIndex]) === 'assigned') { assignments[assignmentIndex].status = 'in_progress'; assignments[assignmentIndex].startedAt = new Date().toISOString(); if (!writeAssignedWorkouts(assignments)) { showToast('The workout could not be started because its status was not saved'); return null; } }
  const assignment = assignments[assignmentIndex], session = currentSession, saved = loadActiveWorkoutState(); state.session = JSON.parse(JSON.stringify(assignment.session)); state.sessionOptions = [];
  activeWorkout = saved && saved.assignmentId === assignment.id ? saved : {assignmentId:assignment.id,profileId:profile.id,sessionId:session.sessionId,unitIndex:0,pairIndex:0,setByExercise:{},extraSets:{},warmups:{},skippedSets:{},skippedExercises:{},supersetMode:{},shortened:Boolean(shortened),startedAt:new Date().toISOString()};
  activeWorkout.setByExercise = activeWorkout.setByExercise || {}; activeWorkout.editingSetByExercise = activeWorkout.editingSetByExercise || {}; activeWorkout.extraSets = activeWorkout.extraSets || {}; activeWorkout.warmups = activeWorkout.warmups || {}; activeWorkout.skippedSets = activeWorkout.skippedSets || {}; activeWorkout.skippedExercises = activeWorkout.skippedExercises || {}; activeWorkout.supersetMode = activeWorkout.supersetMode || {};
  if (shortened) activeWorkout.shortened = true; restoreRestTimerSnapshot(activeWorkout.restTimer); saveActiveWorkoutState(); portalRole = 'client'; show('active-workout'); renderActiveWorkout(); return activeWorkout;
  if (typeof syncTrainerWakeLock === "function") syncTrainerWakeLock();
}
/* How this session is being run: "trainer", "floor" or "solo". Chosen at assign time and
   carried on the assignment. Older assignments have no answer, and are treated as trainer-led
   because that is what the app assumed before the question existed. */
/* Opens a client's running workout on the TRAINER's own device, from that client's page.
   Deliberately not the owner preview, which hands the whole portal over to the client shell:
   the trainer stays in their own workspace and this is the one client screen they are let
   into. The same rendering and the same logging code run, so a set the trainer enters is the
   same kind of record as one the client enters, and the two merge. */
function openTrainerLiveWorkout(profileId) {
  if (typeof requireTrainerMutation === "function" && !requireTrainerMutation("fill in a client's workout")) return false;
  const live = typeof window.fit4lifeLiveWorkoutFor === "function" ? window.fit4lifeLiveWorkoutFor(profileId) : null;
  if (!live) { showToast("They are not in a workout right now"); return false; }
  if (live.finishedAt) { showToast("That workout has already been finished"); return false; }
  try { localStorage.setItem(ACTIVE_CLIENT_KEY, profileId); } catch (_) {}
  activeWorkout = live;
  saveActiveWorkoutState();
  trainerLiveWorkoutProfileId = profileId;
  show("active-workout");
  renderActiveWorkout();
  showToast("Filling in with them \u2014 they can keep logging on their phone");
  return true;
}
function closeTrainerLiveWorkout() {
  trainerLiveWorkoutProfileId = "";
  activeWorkout = null;
  try { localStorage.removeItem(ACTIVE_WORKOUT_KEY); } catch (_) {}
  if (typeof show === "function") show("trainer");
  return true;
}
/* The next weekday this client is set up to train, today included. Falls back to today so a
   one-off assignment always carries a date. */
function nextTrainingDate(profile) {
  const today = new Date(); today.setHours(12, 0, 0, 0);
  let days = [];
  try { if (typeof inferredTrainingDays === "function") days = inferredTrainingDays(profile) || []; } catch (_) { days = []; }
  const wanted = new Set(days.map(Number).filter((d) => d >= 1 && d <= 7));
  for (let ahead = 0; ahead < 7 && wanted.size; ahead++) {
    const probe = new Date(today); probe.setDate(today.getDate() + ahead);
    // inferredTrainingDays is 1=Monday..6=Saturday; getDay() is 0=Sunday.
    if (wanted.has(probe.getDay() === 0 ? 7 : probe.getDay())) return calendarDateKey(probe);
  }
  return calendarDateKey(today);
}
function activeAssignmentSupervision() {
  try {
    const data = activeAssignmentAndSession();
    const value = data && data.assignment && data.assignment.supervision;
    /* Unknown means we do not know anyone was there. Fail to solo so the hold fires. */
    return value === "solo" || value === "floor" || value === "trainer" ? value : "solo";
  } catch (_) { return "solo"; }
}
function activeAssignmentAndSession() {
  if (!activeWorkout) activeWorkout = loadActiveWorkoutState(); if (!activeWorkout) return {};
  const assignment = loadAssignedWorkouts().find((item) => item.id === activeWorkout.assignmentId), profile = loadProfiles().find((item) => item.id === activeWorkout.profileId), session = activeWorkout.sessionOverride || clientAssignedSession(assignment,profile || {}); return {assignment,profile,session};
}
function persistActiveSession(session) {
  if (!activeWorkout || !session) return false;
  activeWorkout.sessionOverride = JSON.parse(JSON.stringify(session));
  saveActiveWorkoutState();
  return true;
}
function prescribedSetCount(value) {
  // Take the top of a prescribed range, not the bottom. "1-2" means up to two sets, and
  // the client can always skip the last one; capping at one silently removes it.
  const numbers = String(value == null ? "" : value).match(/\d+/g);
  if (!numbers || !numbers.length) return 1;
  return Math.max.apply(null,numbers.map(Number));
}
function plannedSetsForActive(exercise,block) { const rx = exercise.rx || block && block.rx || {}; return Math.max(1,Math.min(12,prescribedSetCount(rx.sets) + Number(activeWorkout.extraSets[exercise.name] || 0))); }
// "minimal" contains "min", so the old test matched it as a MINUTES unit, found no digits,
// defaulted to 60 and multiplied - handing a client a 60-minute rest timer mid-workout.
// Seven library exercises prescribe "minimal". The unit now has to be a whole word.
function parseRestSeconds(value) {
  const text = String(value == null ? '' : value).trim();
  if (!text) return 60;
  if (/minimal|none|no rest|as needed|as prescribed/i.test(text)) return 30;
  // The age suffix "(+15-30s)" is a bonus, not the rest. Its digits used to win the max and
  // then get multiplied by 60, so "3 min (+15-30s)" ran a ten-minute timer. Split it off,
  // then add it back as seconds - the whole point of bumpRest is to lengthen the rest.
  const suffix = text.match(/\(\s*\+\s*([\d\s–—-]+?)s?\s*\)\s*$/i);
  const bonus = suffix ? Math.max.apply(null, (suffix[1].match(/\d+/g) || [0]).map(Number)) : 0;
  const base = text.replace(/\s*\(.*\)\s*$/, "");
  // A bare number takes the unit written after it: "90 sec-2 min" -> [90, 120], not [5400].
  const parts = [], pattern = /(\d+)\s*(sec|secs|seconds|min|mins|minutes)?/gi;
  let match;
  while ((match = pattern.exec(base))) parts.push([Number(match[1]), (match[2] || "").toLowerCase().slice(0, 3)]);
  if (!parts.length) return 60;
  for (let i = parts.length - 2; i >= 0; i--) if (!parts[i][1]) parts[i][1] = parts[i + 1][1];
  const seconds = parts.map(([n, unit]) => unit === "min" ? n * 60 : n);
  // Top of the prescribed range: a rest floor is the whole point of prescribing one.
  // A rest longer than ten minutes is a typo, not a prescription.
  return Math.max(5, Math.min(600, Math.max.apply(null, seconds) + bonus));
}
function startActiveRest(exercise,block) { const rx = exercise.rx || block && block.rx || {}; setRestTimer(parseRestSeconds(rx.rest)); toggleRestTimer(); }
function restartCurrentActiveRest() { const data = activeAssignmentAndSession(), unit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex]; if (!unit) return; const exercise = unit.items[activeWorkout.pairIndex] || unit.items[0]; startActiveRest(exercise,unit.block); }
/* "Weight" alone is ambiguous the moment someone picks up two dumbbells: 50, or 100? The
   app did not know either, so every progression comparison rested on a guess. A dumbbell or
   kettlebell is logged as ONE implement - what a lifter means, and what the rack is labelled
   with. A barbell is logged as everything on it, bar included. Where only one implement is
   used, like a goblet squat, the two are the same number, so per-implement is always safe. */
const LOAD_MODES = {
  dumbbell:   { mode: "per_dumbbell", hint: "each dumbbell" },
  kettlebell: { mode: "per_bell",     hint: "each bell" },
  rack:       { mode: "total",        hint: "bar + plates" },
  platform:   { mode: "total",        hint: "bar + plates" },
  cable:      { mode: "stack",        hint: "the stack" },
  machine:    { mode: "stack",        hint: "the stack" }
};

function loadModeFor(exercise) {
  return LOAD_MODES[exercise && exercise.zone] || { mode: "total", hint: "" };
}

function weightFieldLabel(exercise) {
  const hint = loadModeFor(exercise).hint;
  return hint ? "Weight \u00b7 " + hint : "Weight";
}

function activeSetField(label,input,className) { const wrap = el('div',className || ''); wrap.append(el('label','',label),input); return wrap; }
function progressEntryBelongsToClient(entry,profile) { return Boolean(entry && profile && (entry.profileId === profile.id || (!entry.profileId && clientMatches(entry.client,profile.name)))); }
function activeWorkoutHistoryHtml(profile,exercise,currentSessionId) {
  const entries = loadProgress(), exerciseSets = entries.filter((entry) => entry.type === 'set' && progressEntryBelongsToClient(entry,profile) && entry.label === exercise.name && entry.sessionId !== currentSessionId).slice(0,8), workouts = entries.filter((entry) => entry.type === 'workout' && progressEntryBelongsToClient(entry,profile) && entry.sessionId !== currentSessionId).slice(0,3);
  const exerciseRows = exerciseSets.map((entry) => '<div class="active-history-row"><time>' + new Date(entry.date).toLocaleDateString() + '</time><b>' + escapeHtml(entry.value || 'Completed set') + '</b><span>' + escapeHtml(entry.data && entry.data.rpe != null ? 'RPE ' + entry.data.rpe : entry.note || '') + '</span></div>').join('');
  const workoutRows = workouts.map((entry) => '<div class="active-history-row"><time>' + new Date(entry.date).toLocaleDateString() + '</time><b>' + escapeHtml(entry.label || 'Workout') + '</b><span>' + escapeHtml(entry.value || '') + '</span></div>').join('');
  return '<details class="active-history"><summary>My history · ' + exerciseSets.length + ' prior ' + escapeHtml(exercise.name) + ' sets</summary><div class="active-history-body"><div class="result-label">Previous ' + escapeHtml(exercise.name) + ' results</div>' + (exerciseRows || '<div class="active-history-empty">No earlier results for this exercise yet. Today will establish your baseline.</div>') + '<div class="result-label" style="margin-top:13px">Recent completed workouts</div>' + (workoutRows || '<div class="active-history-empty">No completed workout reviews yet.</div>') + '<div class="tool-actions" style="margin-top:12px"><button class="small-btn" onclick="openClientHistoryFromWorkout()">Open full Progress history</button></div></div></details>';
}
function openClientHistoryFromWorkout() { saveActiveWorkoutState(); openClientTab('progress'); showToast('Workout progress preserved'); }
function activeSkipKey(unitIndex,exerciseName,setNumber) { return unitIndex + "::" + exerciseName + "::" + setNumber; }
function activeSetIsDone(session,unitIndex,exercise,setNumber) {
  return getSessionSets(session.sessionId,exercise.name).some((entry) => Number(entry.data && entry.data.setNumber) === Number(setNumber)) || Boolean(activeWorkout.skippedSets[activeSkipKey(unitIndex,exercise.name,setNumber)]);
}
function activeExerciseIsDone(session,unitIndex,exercise,block) {
  if (activeWorkout.skippedExercises[unitIndex + "::" + exercise.name]) return true;
  for (let number = 1; number <= plannedSetsForActive(exercise,block); number += 1) if (!activeSetIsDone(session,unitIndex,exercise,number)) return false;
  return true;
}
function activeUnitIsDone(session,unit,unitIndex) { return unit.items.every((exercise) => activeExerciseIsDone(session,unitIndex,exercise,unit.block)); }
function nextActiveSetNumber(session,unitIndex,exercise,block) {
  const editing = Number(activeWorkout.editingSetByExercise[exercise.name] || 0);
  if (editing >= 1 && editing <= plannedSetsForActive(exercise,block)) return editing;
  const selected = Number(activeWorkout.setByExercise[exercise.name] || 0);
  if (selected && !activeSetIsDone(session,unitIndex,exercise,selected)) return selected;
  for (let number = 1; number <= plannedSetsForActive(exercise,block); number += 1) if (!activeSetIsDone(session,unitIndex,exercise,number)) return number;
  return plannedSetsForActive(exercise,block);
}
function activeQueueHtml(units,session) {
  const phases = [];
  units.forEach((unit,index) => {
    const key = String(unit.block.key || unit.block.title || 'phase'), last = phases[phases.length - 1];
    if (last && last.key === key) last.units.push({unit,index});
    else phases.push({key,title:unit.block.title || 'Training block',units:[{unit,index}]});
  });
  const completed = units.filter((unit,index) => activeUnitIsDone(session,unit,index)).length;
  return '<section class="active-workout-queue active-workout-flow"><div class="active-flow-head"><h2>Today’s workout</h2><span class="active-flow-count">' + completed + ' of ' + units.length + ' complete</span></div><div class="active-flow-phases">' + phases.map((phase,phaseIndex) => {
    const phaseComplete = phase.units.every(({unit,index}) => activeUnitIsDone(session,unit,index)), phaseCurrent = phase.units.some(({index}) => index === activeWorkout.unitIndex);
    return '<section class="active-flow-phase ' + (phaseCurrent ? 'current ' : '') + (phaseComplete ? 'complete' : '') + '"><span class="active-flow-phase-index">' + (phaseComplete ? '✓' : phaseIndex + 1) + '</span><div class="active-flow-phase-body"><div class="active-flow-phase-title"><b>' + escapeHtml(phase.title) + '</b><span>' + phase.units.length + ' exercise' + (phase.units.length === 1 ? '' : 's') + '</span></div><div class="active-flow-units">' + phase.units.map(({unit,index}) => {
      const complete = activeUnitIsDone(session,unit,index), skipped = unit.items.every((exercise) => activeWorkout.skippedExercises[index + "::" + exercise.name]), deferred = unit.items.some((exercise) => (activeWorkout.deferredExercises || {})[index + "::" + exercise.name]), current = index === activeWorkout.unitIndex, stateLabel = complete ? skipped ? "Skipped" : "Done" : current ? "Current" : index < activeWorkout.unitIndex ? (deferred ? "Come back" : "Passed") : "Upcoming", canOpen = true;
      const names = unit.items.map((exercise,itemIndex) => (unit.type === "superset" ? "A" + (itemIndex + 1) + " " : "") + exercise.name).join(" + ");
      return '<button class="active-flow-unit ' + (current ? 'current ' : '') + (complete ? 'complete ' : '') + (skipped ? 'skipped' : '') + '" ' + (canOpen ? 'onclick="selectActiveUnit(' + index + ')"' : 'disabled') + '><span class="active-flow-unit-number">' + (complete && !skipped ? '✓' : index + 1) + '</span><span class="active-flow-unit-copy"><b>' + escapeHtml(names) + '</b><span>' + escapeHtml(unit.type === 'superset' ? 'Optional paired block' : 'Straight sets') + '</span></span><span class="active-flow-unit-state">' + stateLabel + '</span></button>';
    }).join('') + '</div></div></section>';
  }).join('') + '</div></section>';
}
function selectActiveUnit(index) {
  const data = activeAssignmentAndSession(), units = activeWorkoutUnits(data.session,activeWorkout.shortened), target = Number(index);
  if (!Number.isInteger(target) || target < 0 || target >= units.length) return;
  /* Jumping forward used to be refused until the current exercise was logged or skipped, and
     the queue disabled those buttons too, so the only way through was in order. The owner
     asked to move freely. Nothing is lost by it: sets already logged stay logged, a draft in
     progress is stashed below, and anything stepped over is labelled Passed in the queue. */
  stashActiveSetDraft(); activeWorkout.unitIndex = target; activeWorkout.pairIndex = 0; saveActiveWorkoutState(); renderActiveWorkout();
}
function setActiveSupersetMode(enabled) { stashActiveSetDraft(); activeWorkout.supersetMode[activeWorkout.unitIndex] = Boolean(enabled); activeWorkout.pairIndex = 0; saveActiveWorkoutState(); renderActiveWorkout(); showToast(enabled ? "Optional superset turned on" : "Using straight sets"); }
/* ---------- superset: both movements at once ---------- */
// A superset is one round of A1 and A2, not two separate exercises to page between.
// This builds the partner's logging row so both appear together, each with its own
// weight, reps and effort, and one action logs the whole round.
function buildSupersetPartnerRow(data,unit,partner,roundNumber) {
  const rx = partner.rx || unit.block.rx || {};
  const bodyweightOnly = partner.zone === 'bodyweight' && !/^Weighted\b/i.test(partner.name);
  const cardioOnly = partner.zone === 'cardio' || partner.region === 'cardio';
  const sets = getSessionSets(data.session.sessionId,partner.name);
  // The round number comes from the round, not from each movement independently:
  // per-exercise counts diverge after a skip or an added working set.
  const nextUnset = roundNumber != null ? roundNumber : nextActiveSetNumber(data.session,activeWorkout.unitIndex,partner,unit.block);
  const saved = sets.find((entry) => Number(entry.data && entry.data.setNumber) === nextUnset);
  const previous = latestSetFor(data.profile.name,partner.name);
  const recommendation = !bodyweightOnly && !cardioOnly ? recommendedLoadFor(data.profile.name,partner,rx) : null;

  const load = document.createElement('input');
  load.id = 'activeSetLoadB'; load.type = 'number'; load.step = '0.5'; load.inputMode = 'decimal';
  load.placeholder = recommendation && recommendation.load ? recommendation.load : 'Weight';
  const reps = document.createElement('input');
  reps.id = 'activeSetRepsB'; reps.type = 'number'; reps.inputMode = 'numeric'; reps.dataset.draftKey = activeDraftKey(partner.name,nextUnset);
  reps.placeholder = cardioOnly ? 'Minutes' : plannedRepTarget(rx,partner) || 'Reps';
  const effort = effortSelect(partner.name + ' effort',(saved && saved.data && saved.data.rpe) || (activeSetDraft(partner.name,nextUnset) || {}).rpe);
  effort.id = 'activeSetEffortB'; effort.classList.add('active-effort');

  const draft = activeSetDraft(partner.name,nextUnset);
  if (saved && saved.data) { if (saved.data.load != null) load.value = saved.data.load; if (saved.data.reps != null) reps.value = saved.data.reps; }
  else if (draft) { load.value = draft.load || ''; reps.value = draft.reps || ''; }
  else { if (recommendation && recommendation.load) load.value = recommendation.load; const target = plannedRepTarget(rx,partner); if (target) reps.value = target; }

  const row = el('div','active-set-row superset-partner' + (bodyweightOnly ? ' bodyweight' : cardioOnly ? ' cardio' : '') + (saved ? ' saved' : ''));
  row.append(el('div','active-set-number','A2 · set ' + nextUnset));
  if (!bodyweightOnly && !cardioOnly) row.append(activeSetField(weightFieldLabel(partner),load,'active-weight'));
  row.append(activeSetField(cardioOnly ? 'Minutes / distance' : bodyweightOnly ? 'Reps / seconds' : 'Reps',reps,'active-reps'),activeSetField('Effort',effort,'active-effort'));
  return { row, partner, nextUnset, saved, bodyweightOnly, cardioOnly,
           unitValue:(recommendation && recommendation.unit) || (previous && previous.unit) || 'lb' };
}
// Logs A1 and A2 as one round, then advances once rather than twice.
function saveSupersetRound(primary,primaryContext,partnerContext) {
  const data = activeAssignmentAndSession(); if (!data || !data.session || !data.profile) return;
  const unit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex]; if (!unit) return;
  const readRow = (suffix) => ({
    load: byId('activeSetLoad' + suffix) || { value:'' },
    reps: byId('activeSetReps' + suffix) || { value:'' },
    effort: byId('activeSetEffort' + suffix) || { value:'' },
  });
  const a = readRow(''), b = readRow('B');
  // A round is all-or-nothing. Validate both movements BEFORE writing either, so a blank
  // entry on one cannot leave the other saved, the drafts cleared and the client advanced.
  const missing = [];
  if (a.load.value === '' && a.reps.value === '') missing.push(primary.name);
  if (partnerContext && b.load.value === '' && b.reps.value === '') missing.push(partnerContext.partner.name);
  if (missing.length) { showToast('Enter your numbers for ' + missing.join(' and ') + ' before logging the round'); return; }

  const primaryOk = logExerciseSet(data.session,primary,a.load,a.reps,{value:primaryContext.cardioOnly ? 'session' : primaryContext.bodyweightOnly ? 'bodyweight' : primaryContext.unitValue},a.effort,primaryContext.nextUnset,primaryContext.saved && primaryContext.saved.id,unit.block);
  if (primaryOk === false) return;
  let partnerOk = true;
  if (partnerContext) {
    partnerOk = logExerciseSet(data.session,partnerContext.partner,b.load,b.reps,{value:partnerContext.cardioOnly ? 'session' : partnerContext.bodyweightOnly ? 'bodyweight' : partnerContext.unitValue},b.effort,partnerContext.nextUnset,partnerContext.saved && partnerContext.saved.id,unit.block);
    if (partnerOk === false) {
      // The first movement is saved and stays saved; the round simply is not complete.
      showToast('Saved ' + primary.name + '. Add ' + partnerContext.partner.name + ' to finish the round.');
      saveActiveWorkoutState(); renderActiveWorkout(); return;
    }
    clearActiveSetDraft(partnerContext.partner.name,partnerContext.nextUnset);
  }
  clearActiveSetDraft(primary.name,primaryContext.nextUnset);
  delete activeWorkout.editingSetByExercise[primary.name];
  if (partnerContext) delete activeWorkout.editingSetByExercise[partnerContext.partner.name];

  // Correcting an already-logged round must not restart rest or move the client on,
  // matching the straight-set path.
  const editingExisting = Boolean(primaryContext.saved || (partnerContext && partnerContext.saved));
  if (!editingExisting) {
    const planned = plannedSetsForActive(primary,unit.block);
    activeWorkout.setByExercise[primary.name] = Math.min(planned,primaryContext.nextUnset + 1);
    if (partnerContext) {
      const partnerPlanned = plannedSetsForActive(partnerContext.partner,unit.block);
      activeWorkout.setByExercise[partnerContext.partner.name] = Math.min(partnerPlanned,partnerContext.nextUnset + 1);
    }
    activeWorkout.pairIndex = 0;
    startActiveRest(primary,unit.block);
    const refreshed = activeAssignmentAndSession();
    if (activeUnitIsDone(refreshed.session,unit,activeWorkout.unitIndex)
        && activeWorkout.unitIndex < activeWorkoutUnits(refreshed.session,activeWorkout.shortened).length - 1) {
      activeWorkout.unitIndex += 1;
    }
  }
  saveActiveWorkoutState(); renderActiveWorkout();
}
// Skipping a round must skip BOTH movements. Skipping only the first left the partner
// unskipped, so the unit never completed and the next render swapped the A1/A2 labels.
function skipCurrentActiveRound() {
  const data = activeAssignmentAndSession(); if (!data || !data.session || !data.profile) return;
  const unit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex]; if (!unit) return;
  const round = nextActiveSetNumber(data.session,activeWorkout.unitIndex,unit.items[0],unit.block);
  if (!window.confirm('Skip round ' + round + ' of this superset? Both movements are skipped and your trainer will see it.')) return;
  unit.items.forEach((item) => {
    const setNumber = nextActiveSetNumber(data.session,activeWorkout.unitIndex,item,unit.block);
    activeWorkout.skippedSets[activeSkipKey(activeWorkout.unitIndex,item.name,setNumber)] = {at:new Date().toISOString()};
    delete activeWorkout.editingSetByExercise[item.name];
    clearActiveSetDraft(item.name,setNumber);
    addProgressEntry({type:'skipped_set',client:data.profile.name,profileId:data.profile.id,sessionId:data.session.sessionId,
      label:item.name,value:'Round ' + setNumber + ' skipped',data:{setNumber,coachNotice:true}});
    activeWorkout.setByExercise[item.name] = Math.min(plannedSetsForActive(item,unit.block),setNumber + 1);
  });
  activeWorkout.pairIndex = 0;
  const refreshed = activeAssignmentAndSession();
  if (activeUnitIsDone(refreshed.session,unit,activeWorkout.unitIndex)
      && activeWorkout.unitIndex < activeWorkoutUnits(refreshed.session,activeWorkout.shortened).length - 1) {
    activeWorkout.unitIndex += 1;
  }
  saveActiveWorkoutState(); renderActiveWorkout();
}

/* Weight and reps live only in the input boxes until the client taps Log. Every button that
   redraws this screen used to wipe them and refill with the app's own recommendation - so a
   client who typed 185 because their shoulder hurt, tapped "+ Working set", then logged,
   silently recorded the recommended load into the record their trainer reads.
   Only two of the fifteen redraw paths saved the draft first. Now none of them can forget. */
function renderActiveWorkout() {
  stashActiveSetDraft();
  document.body.classList.toggle("trainer-live-workout", Boolean(trainerLiveWorkoutProfileId));
  if (renderWorkoutEndedElsewhere()) return;
  renderActiveWorkoutInner();
  renderTrainerFillingBanner();
}
/* The workout screen is the client's screen. A trainer filling in on it needs to be told
   whose it is and given a way back, or they are one tap from logging a set against the wrong
   person and no way to tell they are not in their own app. */
function renderTrainerFillingBanner() {
  if (!trainerLiveWorkoutProfileId) return;
  const out = byId('activeWorkoutContent'); if (!out) return;
  const profile = loadProfiles().find((item) => item.id === trainerLiveWorkoutProfileId);
  const banner = document.createElement('div');
  banner.className = 'trainer-filling-banner';
  banner.innerHTML = '<div><b>Filling in for ' + escapeHtml(profile ? profile.name : 'this client') + '</b>'
    + '<span>They can keep logging on their own phone. Whatever either of you enters lands in the same workout.</span></div>'
    + '<button class="small-btn" onclick="closeTrainerLiveWorkout()">Back to their page</button>';
  out.insertBefore(banner, out.firstChild);
}
/* The other person finished it. Without this their screen keeps a live workout open on a
   session that is over, and anything they log lands nowhere anyone will look. */
function renderWorkoutEndedElsewhere() {
  if (!activeWorkout || !activeWorkout.finishedAt) return false;
  const me = (typeof window !== "undefined" && window.fit4lifeCloudRole === "client") ? "client" : "trainer";
  if (!activeWorkout.finishedBy || activeWorkout.finishedBy === me) return false;
  const out = byId('activeWorkoutContent'); if (!out) return false;
  const whose = activeWorkout.finishedBy === "client" ? "your client\u2019s" : "your trainer\u2019s";
  out.innerHTML = '<div class="empty-state-polished"><b>This workout was finished on ' + whose + ' device</b>'
    + '<p>Everything either of you logged was saved together. There is nothing left to fill in here.</p>'
    + '<div class="tool-actions"><button class="small-btn primary" onclick="leaveFinishedWorkout()">Done</button></div></div>';
  return true;
}
function leaveFinishedWorkout() {
  if (trainerLiveWorkoutProfileId) return closeTrainerLiveWorkout();
  activeWorkout = null;
  try { localStorage.removeItem(ACTIVE_WORKOUT_KEY); } catch (_) {}
  const client = (typeof window !== "undefined" && window.fit4lifeCloudRole === "client");
  if (typeof show === "function") show(client ? "client-home" : "trainer-menu");
  return true;
}
function renderActiveWorkoutInner() {
  const out = byId('activeWorkoutContent'), data = activeAssignmentAndSession(); if (!out || !data.session || !data.profile) { if (out) out.innerHTML = '<div class="empty-state-polished"><b>Workout unavailable</b><p>Return to Workout and reopen the current assignment.</p></div>'; return; }
  const units = activeWorkoutUnits(data.session,activeWorkout.shortened); if (!units.length) return; activeWorkout.unitIndex = Math.max(0,Math.min(activeWorkout.unitIndex,units.length - 1)); const unit = units[activeWorkout.unitIndex]; activeWorkout.pairIndex = Math.max(0,Math.min(activeWorkout.pairIndex,unit.items.length - 1)); const exercise = unit.items[activeWorkout.pairIndex], rx = exercise.rx || unit.block.rx || {}, bodyweightOnly = exercise.zone === 'bodyweight' && !/^Weighted\b/i.test(exercise.name), cardioOnly = exercise.zone === 'cardio' || exercise.region === 'cardio';
  const sets = getSessionSets(data.session.sessionId,exercise.name), planned = plannedSetsForActive(exercise,unit.block), nextUnset = nextActiveSetNumber(data.session,activeWorkout.unitIndex,exercise,unit.block), saved = sets.find((entry) => Number(entry.data && entry.data.setNumber) === nextUnset), previous = latestSetFor(data.profile.name,exercise.name), recommendation = !bodyweightOnly && !cardioOnly ? recommendedLoadFor(data.profile.name,exercise,rx) : null, history = activeWorkoutHistoryHtml(data.profile,exercise,data.session.sessionId), unitDone = activeUnitIsDone(data.session,unit,activeWorkout.unitIndex);
  const setSelector = '<div class="tool-actions" style="padding:0 20px 10px">' + Array.from({length:planned},(_,index) => { const number = index + 1, isSaved = sets.some((entry) => Number(entry.data && entry.data.setNumber) === number), isSkipped = Boolean(activeWorkout.skippedSets[activeSkipKey(activeWorkout.unitIndex,exercise.name,number)]); return '<button class="mini-btn ' + (number === nextUnset ? 'primary' : '') + '" data-active-set="' + number + '" data-active-exercise="' + escapeHtml(exercise.name) + '"">' + (isSaved ? '✓ ' : isSkipped ? '↷ ' : '') + 'Set ' + number + '</button>'; }).join('') + '</div>';
  // Bound after render rather than inlined, so an exercise name is never parsed as code.
  const bindActiveSetButtons = () => bindDataHandlers(byId('activeWorkoutContent'),'[data-active-exercise]',(button) => selectActiveSet(button.dataset.activeExercise,Number(button.dataset.activeSet)));
  const completedUnits = units.filter((candidate,index) => activeUnitIsDone(data.session,candidate,index)).length;
  byId('activeWorkoutLabel').textContent = ((data.assignment && data.assignment.programDayName) || data.session.goalLabel || 'Workout') + (activeWorkout.shortened ? ' · shortened' : ''); /* The one bar that stays on screen named the BLOCK and the position - neither of which
     tells you what you are typing a number for. */
  byId('activeWorkoutStep').textContent = exercise.name; byId('activeWorkoutProgress').style.width = Math.round(completedUnits / Math.max(1,units.length) * 100) + '%';
  const supersetOn = unit.type === 'superset' && Boolean(activeWorkout.supersetMode[activeWorkout.unitIndex]);
  const pair = unit.type === 'superset' ? '<div class="active-superset-choice"><b>Superset available · A1 + A2</b><p>Optional. Turn it on to alternate the two movements before resting. Leave it off to finish straight sets of each movement.</p><div class="tool-actions"><button class="small-btn ' + (!supersetOn ? 'primary' : '') + '" onclick="setActiveSupersetMode(false)">Straight sets</button><button class="small-btn ' + (supersetOn ? 'primary' : '') + '" onclick="setActiveSupersetMode(true)">Use superset</button></div></div><div class="active-block-pair"><div class="client-section-label">' + (supersetOn ? 'Superset active · alternate A1 / A2' : 'Paired exercises · straight sets selected') + '</div>' + unit.items.map((item,index) => '<button class="active-pair-tab ' + (index === activeWorkout.pairIndex ? 'on' : '') + '" onclick="setActivePair(' + index + ')">A' + (index + 1) + ' · ' + escapeHtml(item.name) + '</button>').join('') + '</div>' : '';
  const calibrationDomains = Array.isArray(exercise.baselineDomains) ? exercise.baselineDomains : [], calibrationCapture = calibrationDomains.length ? '<div class="baseline-capture"><div class="baseline-capture-head"><b>Calibration anchor</b><span>' + escapeHtml(calibrationDomains.map((domain) => BASELINE_DOMAIN_LABELS[domain] || domain).join(' · ')) + '</span></div><p>' + escapeHtml(exercise.baselineProtocol || 'Use a comfortable, pain-free effort. This is not a max test.') + '</p><div class="baseline-capture-grid"><label>Confidence<select id="activeBaselineConfidence"><option value="1">1 · Not confident</option><option value="2">2 · Unsure</option><option value="3" selected>3 · Okay</option><option value="4">4 · Confident</option><option value="5">5 · Very confident</option></select></label><label>Pain response<select id="activeBaselinePain"><option value="" selected>Choose one</option><option value="0">Green · No pain</option><option value="1">Yellow · Mild awareness; movement normal</option><option value="2">Orange · Changed technique, range, or balance</option><option value="3">Red · Severe, sharp, or worsening</option></select></label></div></div>' : '';
  const load = document.createElement('input'); load.id = 'activeSetLoad'; load.type = 'number'; load.step = '0.5'; load.inputMode = 'decimal'; load.placeholder = recommendation && recommendation.load ? recommendation.load : 'Weight';
  const reps = document.createElement('input'); reps.id = 'activeSetReps'; reps.type = 'number'; reps.inputMode = 'numeric'; reps.placeholder = cardioOnly ? 'Minutes' : plannedRepTarget(rx,exercise) || 'Reps'; reps.dataset.draftKey = activeDraftKey(exercise.name,nextUnset);
  const effort = effortSelect(exercise.name + ' effort',(saved && saved.data && saved.data.rpe) || (activeSetDraft(exercise.name,nextUnset) || {}).rpe); effort.id = 'activeSetEffort'; effort.classList.add('active-effort');
  const draft = activeSetDraft(exercise.name,nextUnset);
  if (saved && saved.data) { if (saved.data.load != null) load.value = saved.data.load; if (saved.data.reps != null) reps.value = saved.data.reps; }
  else if (draft) { load.value = draft.load || ""; reps.value = draft.reps || ""; }
  else { if (recommendation && recommendation.load) load.value = recommendation.load; const target = plannedRepTarget(rx,exercise); if (target) reps.value = target; }
  const row = el('div','active-set-row' + (bodyweightOnly ? ' bodyweight' : cardioOnly ? ' cardio' : '') + (saved ? ' saved' : '')); row.append(el('div','active-set-number','Set ' + nextUnset)); if (!bodyweightOnly && !cardioOnly) row.append(activeSetField(weightFieldLabel(exercise),load,'active-weight')); row.append(activeSetField(cardioOnly ? 'Minutes / distance' : bodyweightOnly ? 'Reps / seconds' : 'Reps',reps,'active-reps'),activeSetField('Effort',effort,'active-effort')); const save = el('button','small-btn primary',saved ? 'Update result' : 'Log & continue'); save.dataset.wt = 'log-set'; save.onclick = () => saveActiveSet(exercise,nextUnset,saved && saved.id,bodyweightOnly,cardioOnly,recommendation && recommendation.unit || previous && previous.unit || 'lb'); const skip = el('button','small-btn',saved ? 'Saved' : 'Skip set'); skip.dataset.wt = 'skip-set'; skip.disabled = Boolean(saved); skip.onclick = () => skipCurrentActiveSet(); row.append(save,skip);
  const demoThumb = exercise.video && typeof exerciseVideoThumb === 'function' ? exerciseVideoThumb(exercise.video) : '';
  const demoBlock = exercise.video ? '<div class="active-demo' + (demoThumb ? ' has-thumb' : '') + '"' + (demoThumb ? ' style="--demo-thumb:url(' + demoThumb + ')"' : '') + '><div><div style="font-size:34px">▶</div><b>Demonstration video</b><span>Tap to play</span></div></div>' : '';
  const card = '<article class="active-exercise-card"><header class="active-exercise-head"><div class="client-section-label">' + escapeHtml(unit.block.title) + '</div><h1>' + escapeHtml(exercise.name) + '</h1><p>' + escapeHtml(ZONE_LABELS[exercise.zone] || exercise.zone) + ' · ' + escapeHtml(unit.type === 'superset' ? 'Optional paired block' : 'Straight sets') + '</p></header>' + demoBlock + pair + calibrationCapture + '<div class="active-cue"><b>Coaching cue</b><p>' + escapeHtml(exercise.cue || 'Use controlled technique and stop if pain changes the movement.') + '</p></div><div class="active-prescription"><div><span>Sets</span><b>' + planned + '</b></div><div><span>Reps</span><b>' + escapeHtml(rx.reps || 'Coach set') + '</b></div><div><span>Tempo</span><b>' + escapeHtml(rx.tempo || 'Controlled') + '</b></div><div><span>RPE / RIR</span><b>' + escapeHtml(rx.rpe || 'Coach set') + '</b></div><div><span>Rest</span><b>' + escapeHtml(rx.rest || 'As needed') + '</b></div></div><div class="active-previous">Previous performance · ' + escapeHtml(previous ? (previous.load == null ? previous.unit === 'bodyweight' ? 'Bodyweight' : 'Completed' : previous.load + ' ' + previous.unit) + (previous.reps == null ? '' : ' × ' + previous.reps) : 'No previous result') + '</div>' + history + setSelector + '<div class="active-set-list" id="activeSetMount"></div><div class="active-tools"><button class="small-btn" data-wt="add-warmup-set" onclick="addActiveWarmupSet()">+ Warm-up set</button><button class="small-btn" data-wt="add-working-set" onclick="addActiveWorkingSet()">+ Working set</button><button class="small-btn" data-wt="defer-exercise" onclick="deferCurrentActiveExercise()">Come back to this</button><button class="small-btn" data-wt="replace-exercise" onclick="replaceActiveExercise()">Replace exercise</button><button class="small-btn" data-wt="record-note" onclick="recordActiveNote()">Record note</button><button class="small-btn danger" data-wt="workout-report-pain" onclick="openClientPainReport()">Report pain</button><button class="small-btn" data-wt="skip-exercise" onclick="skipCurrentActiveExercise()">Skip exercise</button></div>' + (!unitDone ? '<div class="active-progress-lock">The next exercise stays locked until every current set is logged or intentionally skipped. Skips are saved for your trainer instead of disappearing.</div>' : '') + '<div class="tool-actions" style="padding:0 20px 20px;justify-content:space-between"><button class="small-btn" onclick="moveActiveUnit(-1)" ' + (activeWorkout.unitIndex === 0 ? 'disabled' : '') + '>Previous</button><button class="small-btn primary" data-wt="' + (activeWorkout.unitIndex === units.length - 1 ? 'finish-workout' : 'continue-unit') + '" onclick="moveActiveUnit(1)" ' + (!unitDone ? 'disabled title="Write down or skip every round on this exercise first, then this button turns on."' : '') + '>' + (activeWorkout.unitIndex === units.length - 1 ? 'Finish workout' : 'Continue') + '</button></div></article>';
  const readinessToday = data.session.readinessToday, activeGoal = goalContractFor(data.profile);
  const readinessBanner = readinessToday ? '<section class="active-readiness-banner"><div class="active-readiness-score">' + escapeHtml(readinessToday.score) + '</div><div class="active-readiness-copy"><b>' + escapeHtml(readinessToday.title || 'Today’s readiness adjustment') + '</b><p>' + escapeHtml((readinessToday.changes || []).join(' · ') || 'The assigned workout is being used as written.') + '</p><small>Today only · the coach-approved program is unchanged</small></div><span>Pre-workout check</span></section>' : '';
  const goalReminder = activeGoal.deeperReason ? '<section class="active-goal-reminder"><span>Why you came today</span><p>' + escapeHtml(activeGoal.deeperReason) + '</p></section>' : '';
  // auto-attached calibration carries no counts; no span rather than "undefined of undefined"
  const calibrationCount = (label,value,total) => Number.isFinite(value) && Number.isFinite(total) ? '<span>' + label + ' ' + value + ' of ' + total + '</span>' : '';
  const calibrationBanner = data.session.calibration ? '<section class="baseline-session-banner"><div><b>' + (data.session.calibration.supportSession ? 'First-week foundation workout' : 'Useful workout + embedded calibration') + '</b><p>' + (data.session.calibration.supportSession ? 'No extra testing is required today. Practice the plan at conservative effort and report anything that changes comfort or technique.' : 'Only the clearly marked anchors collect starting evidence. Train normally, avoid max effort, and report any pain that changes the movement.') + '</p></div>' + (data.session.calibration.supportSession ? calibrationCount('Day',data.session.calibration.weeklySession,data.session.calibration.weeklySessions) : calibrationCount('Evidence session',data.session.calibration.sessionNumber,data.session.calibration.totalSessions)) + '</section>' : '';
  out.innerHTML = calibrationBanner + goalReminder + readinessBanner + '<div class="active-workout-shell">' + activeQueueHtml(units,data.session) + '<div class="active-current-stage"><div class="active-current-stage-label"><b>Current exercise</b><span>' + escapeHtml(unit.block.title) + ' · ' + (activeWorkout.unitIndex + 1) + ' of ' + units.length + '</span></div>' + card + '</div></div><div class="active-rest-dock"><div><span>Rest timer · ' + escapeHtml(rx.rest || 'as needed') + '</span><b id="activeRestDisplay">' + formatClock(restTimer.remaining) + '</b></div><div class="tool-actions"><button class="small-btn" id="activeRestToggle" onclick="toggleRestTimer()">' + (restTimer.running ? 'Pause' : 'Start') + '</button><button class="small-btn" onclick="resetRestTimer()">Reset</button></div></div>';
  bindActiveSetButtons();
  // In superset mode both movements are logged together, so the partner's row sits
  // directly beneath and a single action records the round.
  const partnerExercise = supersetOn && unit.items.length > 1
    ? unit.items.find((item) => item.name !== exercise.name) : null;
  if (partnerExercise) {
    const partnerContext = buildSupersetPartnerRow(data,unit,partnerExercise,nextUnset);
    const primaryContext = { nextUnset, saved, bodyweightOnly, cardioOnly,
      unitValue:(recommendation && recommendation.unit) || (previous && previous.unit) || 'lb' };
    row.querySelectorAll('button').forEach((button) => button.remove());
    const number = row.querySelector('.active-set-number');
    if (number) number.textContent = 'A1 · set ' + nextUnset;
    byId('activeSetMount').appendChild(row);
    byId('activeSetMount').appendChild(partnerContext.row);
    const roundActions = el('div','active-set-row superset-round-actions');
    const roundSaved = Boolean(saved || partnerContext.saved);
    const logRound = el('button','small-btn primary',roundSaved ? 'Update round ' + nextUnset : 'Log round ' + nextUnset + ' & continue');
    logRound.dataset.wt = 'log-set';
    logRound.onclick = () => saveSupersetRound(exercise,primaryContext,partnerContext);
    const skipRound = el('button','small-btn','Skip round');
    skipRound.dataset.wt = 'skip-set';
    skipRound.onclick = () => skipCurrentActiveRound();
    roundActions.append(logRound,skipRound);
    byId('activeSetMount').appendChild(roundActions);
  } else {
    byId('activeSetMount').appendChild(row);
  }
  if (calibrationDomains.length && saved && saved.data) {
    if (byId('activeBaselineConfidence') && saved.data.baselineConfidence != null) byId('activeBaselineConfidence').value = String(saved.data.baselineConfidence);
    if (byId('activeBaselinePain') && saved.data.baselinePain != null) byId('activeBaselinePain').value = String(saved.data.baselinePain);
  }
  const demo = out.querySelector('.active-demo');
  if (demo && exercise.video && /^https:\/\//i.test(exercise.video)) {
    demo.setAttribute('role','button'); demo.setAttribute('tabindex','0'); demo.setAttribute('aria-label','Open demonstration video for ' + exercise.name);
    demo.onclick = () => playExerciseVideoInline(demo, exercise.video, exercise.name);
    demo.onkeydown = (event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); demo.click(); } };
  }
  if (exercise.instructions) {
    const cue = out.querySelector('.active-cue'), detail = el('details','active-cue');
    detail.innerHTML = '<summary><b>Step-by-step instructions</b></summary><p>' + escapeHtml(exercise.instructions) + '</p>';
    if (cue) cue.insertAdjacentElement('afterend',detail);
  }
  saveActiveWorkoutState();
}
function setActivePair(index) { stashActiveSetDraft(); activeWorkout.pairIndex = Number(index) || 0; saveActiveWorkoutState(); renderActiveWorkout(); }
function activeDraftKey(exerciseName,setNumber) { return exerciseName + "::" + setNumber; }
function stashActiveSetDraft() {
  const data = activeAssignmentAndSession(); if (!data || !data.session) return;
  const units = activeWorkoutUnits(data.session,activeWorkout.shortened), unit = units[activeWorkout.unitIndex];
  if (!unit) return;
  const exercise = unit.items[activeWorkout.pairIndex]; if (!exercise) return;
  const load = byId("activeSetLoad"), reps = byId("activeSetReps"), effort = byId("activeSetEffort");
  const setNumber = nextActiveSetNumber(data.session,activeWorkout.unitIndex,exercise,unit.block);
  /* saveActiveSet advances the indices BEFORE re-rendering, so these inputs can still hold the
     previous exercise's numbers while the indices point at the next one. Drafts are keyed by
     name, so stashing them wrote one exercise's reps onto another. The render tags the input
     with what it belongs to; a mismatch means the DOM is stale, so there is nothing to save. */
  if (!reps || reps.dataset.draftKey !== activeDraftKey(exercise.name,setNumber)) return;
  const stash = (name,number,l,r,e) => {
    const draft = { load:l ? l.value : "", reps:r ? r.value : "", rpe:e ? e.value : "" };
    if (!draft.load && !draft.reps && !draft.rpe) return;
    activeWorkout.draftSets = activeWorkout.draftSets || {};
    activeWorkout.draftSets[name] = activeWorkout.draftSets[name] || {};
    activeWorkout.draftSets[name][number] = draft;
  };
  stash(exercise.name,setNumber,load,reps,effort);
  // In round mode the partner has its own inputs, which were being dropped on re-render.
  const partner = unit.items.length > 1 ? unit.items.find((item) => item.name !== exercise.name) : null;
  /* Gated on the same tag as the primary row, not on the weight input: a bodyweight or
     cardio A2 has no weight field, so that gate dropped the partner's reps and effort. */
  const partnerReps = byId("activeSetRepsB");
  if (partner && partnerReps && partnerReps.dataset.draftKey === activeDraftKey(partner.name,setNumber)) {
    stash(partner.name,setNumber,byId("activeSetLoadB"),partnerReps,byId("activeSetEffortB"));
  }
}
function activeSetDraft(exerciseName,setNumber) {
  return activeWorkout.draftSets && activeWorkout.draftSets[exerciseName] && activeWorkout.draftSets[exerciseName][setNumber] || null;
}
function clearActiveSetDraft(exerciseName,setNumber) {
  if (activeWorkout.draftSets && activeWorkout.draftSets[exerciseName]) delete activeWorkout.draftSets[exerciseName][setNumber];
}
function selectActiveSet(exerciseName,setNumber) {
  stashActiveSetDraft();
  activeWorkout.editingSetByExercise[exerciseName] = Number(setNumber) || 1;
  saveActiveWorkoutState(); renderActiveWorkout();
}
function saveActiveSet(exercise,setNumber,existingId,bodyweightOnly,cardioOnly,unitValue) {
  const load = byId('activeSetLoad') || {value:''}, reps = byId('activeSetReps'), effort = byId('activeSetEffort'), unit = {value:cardioOnly ? 'session' : bodyweightOnly ? 'bodyweight' : unitValue || 'lb'}, data = activeAssignmentAndSession(); const saved = logExerciseSet(data.session,exercise,load,reps,unit,effort,setNumber,existingId); if (!saved) return;
  delete activeWorkout.editingSetByExercise[exercise.name]; clearActiveSetDraft(exercise.name,setNumber); const currentUnit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex]; if (!existingId) { startActiveRest(exercise,currentUnit.block); advanceActiveAfterSet(data.session,currentUnit,exercise,setNumber); } saveActiveWorkoutState(); renderActiveWorkout();
}
function advanceActiveAfterSet(session,unit,exercise,setNumber) {
  const unitIndex = activeWorkout.unitIndex, supersetOn = unit.type === 'superset' && Boolean(activeWorkout.supersetMode[unitIndex]), planned = plannedSetsForActive(exercise,unit.block);
  activeWorkout.setByExercise[exercise.name] = Math.min(planned,setNumber + 1);
  if (supersetOn) {
    if (activeWorkout.pairIndex < unit.items.length - 1) { activeWorkout.pairIndex += 1; return; }
    activeWorkout.pairIndex = 0;
  } else if (setNumber >= planned || activeExerciseIsDone(session,unitIndex,exercise,unit.block)) {
    if (activeWorkout.pairIndex < unit.items.length - 1) { activeWorkout.pairIndex += 1; return; }
    activeWorkout.pairIndex = 0;
  }
  if (activeUnitIsDone(session,unit,unitIndex) && unitIndex < activeWorkoutUnits(session,activeWorkout.shortened).length - 1) { activeWorkout.unitIndex += 1; activeWorkout.pairIndex = 0; }
}
function skipCurrentActiveSet() {
  const data = activeAssignmentAndSession(), unit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex], exercise = unit.items[activeWorkout.pairIndex], setNumber = nextActiveSetNumber(data.session,activeWorkout.unitIndex,exercise,unit.block);
  if (!window.confirm('Skip set ' + setNumber + ' of ' + exercise.name + '? The skip will be visible to your trainer.')) return;
  activeWorkout.skippedSets[activeSkipKey(activeWorkout.unitIndex,exercise.name,setNumber)] = {at:new Date().toISOString()};
  delete activeWorkout.editingSetByExercise[exercise.name];
  addProgressEntry({type:'skipped_set',client:data.profile.name,profileId:data.profile.id,sessionId:data.session.sessionId,label:exercise.name,value:'Set ' + setNumber + ' skipped',data:{setNumber,coachNotice:true}});
  advanceActiveAfterSet(data.session,unit,exercise,setNumber); saveActiveWorkoutState(); renderActiveWorkout(); showToast('Skipped set recorded for your trainer');
}
/* "Come back to this" for a busy rack. Deliberately NOT a skip: no progress entry, nothing
   sent to the trainer, and the exercise stays in her list so she can tap it again. Skip
   still means abandoned, which is what the trainer needs to see. */
function deferCurrentActiveExercise() {
  const data = activeAssignmentAndSession();
  if (!data || !data.session) return;
  const units = activeWorkoutUnits(data.session,activeWorkout.shortened);
  if (!units.length) return;
  const unit = units[activeWorkout.unitIndex];
  if (!unit) return;
  const exercise = unit.items[activeWorkout.pairIndex] || unit.items[0];
  activeWorkout.deferredExercises = activeWorkout.deferredExercises || {};
  activeWorkout.deferredExercises[activeWorkout.unitIndex + "::" + exercise.name] = {at:new Date().toISOString()};
  if (typeof stashActiveSetDraft === "function") stashActiveSetDraft();
  if (activeWorkout.unitIndex < units.length - 1) { activeWorkout.unitIndex += 1; activeWorkout.pairIndex = 0; }
  saveActiveWorkoutState();
  renderActiveWorkout();
  showToast(exercise.name + " kept for later \u2014 still in your list, nothing sent to your trainer");
}
function skipCurrentActiveExercise() {
  const data = activeAssignmentAndSession(), units = activeWorkoutUnits(data.session,activeWorkout.shortened), unit = units[activeWorkout.unitIndex], exercise = unit.items[activeWorkout.pairIndex];
  if (!window.confirm('Skip the remaining sets of ' + exercise.name + '? Your trainer will see this in the workout record.')) return;
  activeWorkout.skippedExercises[activeWorkout.unitIndex + '::' + exercise.name] = {at:new Date().toISOString()};
  addProgressEntry({type:'skipped_exercise',client:data.profile.name,profileId:data.profile.id,sessionId:data.session.sessionId,label:exercise.name,value:'Exercise skipped',data:{coachNotice:true}});
  if (activeWorkout.pairIndex < unit.items.length - 1) activeWorkout.pairIndex += 1;
  else if (activeUnitIsDone(data.session,unit,activeWorkout.unitIndex) && activeWorkout.unitIndex < units.length - 1) { activeWorkout.unitIndex += 1; activeWorkout.pairIndex = 0; }
  saveActiveWorkoutState(); renderActiveWorkout(); showToast('Exercise skip recorded for your trainer');
}
function addActiveWorkingSet() { const data = activeAssignmentAndSession(), unit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex], exercise = unit.items[activeWorkout.pairIndex]; activeWorkout.extraSets[exercise.name] = Number(activeWorkout.extraSets[exercise.name] || 0) + 1; saveActiveWorkoutState(); renderActiveWorkout(); showToast('Working set added'); }
function addActiveWarmupSet() { const data = activeAssignmentAndSession(), unit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex], exercise = unit.items[activeWorkout.pairIndex]; activeWorkout.warmups[exercise.name] = Number(activeWorkout.warmups[exercise.name] || 0) + 1; addProgressEntry({type:'warmup_set',client:data.profile.name,profileId:data.profile.id,sessionId:data.session.sessionId,label:exercise.name,value:'Warm-up set added',data:{warmup:true}}); saveActiveWorkoutState(); showToast('Warm-up set added before the working sets'); }
function replaceActiveExercise() { const data = activeAssignmentAndSession(), unit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex], exercise = unit.items[activeWorkout.pairIndex], ei = unit.block.items.findIndex((item) => item.name === exercise.name); openExerciseSwap(data.session,unit.block,ei,exercise); }
async function recordActiveNote() { const data = activeAssignmentAndSession(), unit = activeWorkoutUnits(data.session,activeWorkout.shortened)[activeWorkout.unitIndex], exercise = unit.items[activeWorkout.pairIndex], note = await askForText('Add a short note for this exercise',"",{ multiline:true }); if (!note) return; addProgressEntry({type:'note',client:data.profile.name,profileId:data.profile.id,sessionId:data.session.sessionId,label:exercise.name,value:'Workout note',note}); showToast('Exercise note saved'); }
function moveActiveUnit(direction) { const data = activeAssignmentAndSession(), units = activeWorkoutUnits(data.session,activeWorkout.shortened), current = units[activeWorkout.unitIndex]; if (direction > 0 && !activeUnitIsDone(data.session,current,activeWorkout.unitIndex)) { showToast('Log or skip the current sets before continuing'); return; } if (direction > 0 && activeWorkout.unitIndex >= units.length - 1) { finishActiveWorkout(); return; } stashActiveSetDraft(); activeWorkout.unitIndex = Math.max(0,Math.min(units.length - 1,activeWorkout.unitIndex + direction)); activeWorkout.pairIndex = 0; saveActiveWorkoutState(); renderActiveWorkout(); }
function leaveActiveWorkout() {
  if (typeof syncTrainerWakeLock === "function") setTimeout(syncTrainerWakeLock,0); saveActiveWorkoutState(); openClientTab('program'); showToast('Workout progress preserved'); }
/* Either of them may end the workout. Stamped before the review opens so the other device
   learns who did on its next pull, rather than sitting on a session that is already over.
   The merge keeps whichever finish came first, so a race resolves the same way on both. */
function finishActiveWorkout() { if (activeWorkout && !activeWorkout.finishedAt) { activeWorkout.finishedAt = new Date().toISOString(); activeWorkout.finishedBy = (typeof window !== "undefined" && window.fit4lifeCloudRole === "client") ? "client" : "trainer"; saveActiveWorkoutState(); } const data = activeAssignmentAndSession(); if (!data.assignment || !data.session) return; state.session = {type:"solo",data:JSON.parse(JSON.stringify(data.session)),edits:{}}; openWorkoutReview(); }
function approveCurrentWorkoutDraft() {
  if (!requireTrainerMutation("approve generated workouts") || !state.session) return false;
  const plans = workoutPlans(state.session), failures = [];
  plans.forEach((plan) => { plan.session.audit = auditWorkout(plan.session); if (!plan.session.audit.pass) failures.push(plan.label + " (" + plan.session.audit.score + "/100" + (plan.session.audit.safety.length ? ": " + plan.session.audit.safety.join("; ") : "") + ")"); });
  if (failures.length) { showToast("Coach approval blocked — audit must score 80+ with no safety conflicts: " + failures.join(" · ")); renderOutput(); return false; }
  const approvedAt = new Date().toISOString(), profiles = loadProfiles();
  plans.forEach((plan) => {
    plan.session.approval = { ...(plan.session.approval || {}), status:"approved", required:true, approvedAt, approvedBy:"trainer", auditScore:plan.session.audit.score };
    const spec = plan.session.spec, profile = profiles.find((item) => item.id === spec.profileId) || profiles.find((item) => clientMatches(item.name,spec.client));
    const primary = (plan.session.blocks || []).find((block) => block.key === "strength" && block.items.some((exercise) => isPrimaryAnchor(exercise)));
    if (profile && primary) {
      const anchor = primary.items.find((exercise) => isPrimaryAnchor(exercise)); profile.phaseCompoundAnchors = { ...(profile.phaseCompoundAnchors || {}), [phaseSessionKey(spec)]:anchor.name }; profile.updatedAt = approvedAt;
      spec.phaseCompoundAnchors = { ...profile.phaseCompoundAnchors }; spec._lockedCompoundAnchor = anchor.name;
    }
  });
  if (!writeProfiles(profiles)) return false;
  profiles.forEach((profile) => [state.solo,state.p1,state.p2].forEach((target) => { if (target && target.profileId === profile.id) target.phaseCompoundAnchors = { ...(profile.phaseCompoundAnchors || {}) }; }));
  renderOutput(); showToast("Coach approved " + (plans.length > 1 ? "both workout drafts" : "this workout draft") + " · quality audit passed"); return true;
}
async function assignCurrentWorkout() {
  if (!requireTrainerMutation("assign workouts") || !state.session) return null;
  const unapproved = workoutPlans(state.session).filter((plan) => !plan.session.approval || plan.session.approval.status !== "approved");
  if (unapproved.length) { showToast("Coach approval is required before this workout can be assigned"); return null; }
  // Named by the trainer at assign time. Every screen that shows a workout already reads
  // programDayName; a one-off assignment simply never set it, so they all fell back to
  // "Assigned workout".
  const plansToName = workoutPlans(state.session);
  const firstSpec = (plansToName[0] && plansToName[0].session && plansToName[0].session.spec) || {};
  const suggested = (state.session.data && state.session.data.goalLabel)
    || firstSpec.goalLabel || "Workout";
  const workoutName = typeof askForText === "function"
    ? await askForText("Name this workout", suggested, { confirmLabel:"Assign" })
    : suggested;
  if (workoutName === null) return null;
  const finalName = String(workoutName || suggested).trim().slice(0,80) || suggested;

  /* Asked at ASSIGN rather than at build, because at build you often do not know yet: a week
     gets programmed on Sunday and whether Thursday has a trainer on it depends on a booking
     that may not exist. The build-time answer is the default here and can be changed.
     Three states, not two - floor hours is its own thing. The trainer is in the room and with
     them for about half of it, which is neither of the other two. */
  const soloAtBuild = Boolean(firstSpec.soloDay);
  const supervision = await (typeof askForChoice === "function"
    ? askForChoice("Who is running this workout?", [
        { value:"trainer", label:"With a trainer" },
        { value:"floor",   label:"Floor hours \u2014 trainer nearby, with them part of the time" },
        { value:"solo",    label:"On their own" },
      ], { selected: soloAtBuild ? "solo" : "trainer", confirmLabel:"Assign",
           note:"This decides how the app behaves during the session - who can fill it in, and whether a pain report holds the next workout." })
    : Promise.resolve(soloAtBuild ? "solo" : "trainer"));
  if (supervision === null) return null;
  /* An assigned workout carried no date at all, and the calendar filters on exactly
     scheduledDate (action-calendar.js:88) - so the commonest thing a trainer does never
     appeared on the calendar. Asked here rather than assumed: "when is this for" is a real
     coaching decision, and silently stamping today would put work on the wrong day. */
  const dayChoices = [];
  for (let offset = 0; offset < 8; offset += 1) {
    const day = new Date(); day.setDate(day.getDate() + offset);
    dayChoices.push({ value: calendarDateKey(day),
      label: offset === 0 ? "Today" : offset === 1 ? "Tomorrow"
        : day.toLocaleDateString([], { weekday:"long", month:"short", day:"numeric" }) });
  }
  dayChoices.push({ value: "", label: "Not scheduled yet" });
  const scheduledDate = typeof askForChoice === "function"
    ? await askForChoice("When is this workout for?", dayChoices,
        { note:"It appears on the calendar from this day. You can move it there later.", confirmLabel:"Assign" })
    : calendarDateKey(new Date());
  if (scheduledDate === null) return null;
  const assignments = loadAssignedWorkouts(), saved = [], blocked = [];
  workoutPlans(state.session).forEach((plan) => {
    const spec = plan.session.spec || {}, profile = loadProfiles().find((item) => item.id === spec.profileId) || loadProfiles().find((item) => clientMatches(item.name,spec.client));
    if (!profile) return;
    if (unresolvedClientSafetyHold(profile)) { blocked.push(profile.name + ": recent pain or discomfort still needs trainer review"); return; }
    const screening = typeof clientHealthScreeningHold === "function" ? clientHealthScreeningHold(profile) : null;
    if (screening) { blocked.push(profile.name + ": " + screening); return; }
    const conflicts = sessionSafetyConflictsForProfile(plan.session,profile);
    if (conflicts.length) { blocked.push(profile.name + ": " + conflicts.join("; ")); return; }
    const session = { type:"solo", data:JSON.parse(JSON.stringify(plan.session)), edits:JSON.parse(JSON.stringify(state.session.edits || {})) }, assignment = { id:"assignment-" + Date.now() + "-" + Math.random().toString(16).slice(2), profileId:profile.id, client:profile.name, assignedAt:new Date().toISOString(), status:"assigned", programDayName:finalName,
        scheduledDate: scheduledDate || "",
      // Carried onto the assignment so the client's device knows too. Without it the supervision
      // answer stayed on the trainer's screen and the client's app behaved identically whether
      // somebody was standing next to them or not.
      supervision, session };
    // Built from a calendar session: land it on that date and link it back to the booking.
    if (typeof linkPendingAppointment === "function") linkPendingAppointment(assignment);
    /* A dateless assignment can never go missed, so a client who never opens one is invisible
       to the trainer forever. Land it on their next training weekday. */
    if (!assignment.scheduledDate) assignment.scheduledDate = nextTrainingDate(profile);
    const existing = assignments.findIndex((item) => item.profileId === profile.id && !item.programId && assignmentStatus(item) === "assigned");
    if (existing >= 0) assignments[existing] = assignment; else assignments.unshift(assignment);
    saved.push(assignment);
  });
  if (blocked.length) { showToast("Assignment blocked by current client safety filters: " + blocked.join(" · ")); return null; }
  if (!saved.length) { showToast("Choose a saved client profile before assigning this workout"); return null; }
  if (!writeAssignedWorkouts(assignments)) return null; showToast(saved.length === 1 ? "Workout assigned to " + saved[0].client : "Workouts assigned to both clients"); return saved;
}
function syncToolsRoleCopy() {
  const client = portalRole === "client";
  byId("toolsQuestion").textContent = client ? "What helps me through the workout?" : "What do I need on the gym floor?";
  byId("toolsTitle").textContent = client ? "Workout Tools" : "Trainer Tools";
  byId("toolsCopy").textContent = client ? "Use the timers, plate math, warm-up sets, and effort guide during your workout." : "Fast floor-side math, warm-up planning, and fullscreen timers for coaching sessions.";
}
/* Two client callers already passed 'rpe' / 'plate' to a function that declared nothing, so
   "Open guide" landed at the top of the trainer Tools view on a pre-filled 1RM. */
const TOOLS_SECTIONS = { rpe:"toolsRpeGuide", plate:"toolsPlateMath" };
function openTools(section) {
  syncToolsRoleCopy(); show("tools"); calculateOneRm(); calculatePlates(); buildWarmupRamp();
  const target = TOOLS_SECTIONS[String(section || "")];
  if (!target) return;
  const node = byId(target);
  if (node && node.scrollIntoView) requestAnimationFrame(() => node.scrollIntoView({ block:"start" }));
}
function openPrograms(preserveTemplate) {
  if (!trainerIsUnlocked()) { requestTrainerAccess("programs"); return; }
  // Templates were a tab in a second workspace; they are programs, so they live here.
  const templateHost = byId("programTemplatesHost");
  if (templateHost && typeof renderMarketplaceModule === "function") {
    templateHost.innerHTML = '<details class="formal-review-box" style="margin-top:12px"><summary>Program templates</summary>'
      + renderMarketplaceModule() + '</details>';
  }
  if (!preserveTemplate) {
    loadedProgramTemplate = null;
    const context = byId("programTemplateContext");
    if (context) { context.style.display = "none"; context.innerHTML = ""; }
  }
  portalRole = "trainer"; show("programs"); refreshProfileSelects(); renderProgramSafetyChoices(); renderProgramCardioChoices(); syncTrainerOnlyControls();
  // The build button ships enabled from the markup and only greyed out once something else
  // triggered the gate, so opening this screen and pressing it produced a toast instead of a
  // visibly unavailable control.
  if (typeof renderProgramBaselineGate === "function") renderProgramBaselineGate();
}
function openReadiness() {
  show("readiness");
  const unlocked = portalRole === "trainer" && trainerIsUnlocked(), memory = byId("progressMemoryCard"), locked = byId("progressLockedCard");
  if (memory) memory.style.display = unlocked ? "block" : "none";
  if (locked) locked.style.display = unlocked ? "none" : "block";
  if (unlocked) {
    const historyClient = byId("historyClientFilter");
    if (historyClient) historyClient.value = "";
    refreshHistoryFilters();
    renderProgressHistory();
  }
}
/* ---------- phone coach navigation ---------- */
// The bottom bar has five slots and the workspace has thirteen destinations. Four are
// pinned, the rest live behind More - previously they were simply hidden by CSS, which
// left Settings, Messages, Reports and five others unreachable on a phone.
const COACH_PINNED_DESTINATIONS = ["dashboard","actions","clients","calendar"];
function coachMoreDestinations() {
  const sidebar = byId("coachSidebar"); if (!sidebar) return [];
  return Array.from(sidebar.querySelectorAll("button[data-coach-nav]"))
    .filter((button) => !COACH_PINNED_DESTINATIONS.includes(button.dataset.coachNav))
    // Availability, not visibility. groupCoachSidebar sets data-nav-available from the
    // role-and-area allow-list, which already excludes owner-only destinations for a
    // trainer. Filtering on .hidden instead meant a collapsed group read as unavailable,
    // so on the default screen - no group open - this sheet came back empty and a phone
    // could reach four of twenty-one destinations. Unset counts as available, so the
    // sheet over-lists rather than stranding anyone before the grouping has run.
    .filter((button) => button.dataset.navAvailable !== "0");
}
function renderCoachMoreSheet() {
  const list = byId("coachMoreList"); if (!list) return;
  const current = openCoachDestination.current || "";
  const tile = (button) => {
    const key = button.dataset.coachNav, icon = button.querySelector(".nav-icon"), label = button.querySelector(".nav-label");
    const badge = button.querySelector("[data-attention-badge]"), ownerBadge = button.querySelector("[data-owner-request-badge]");
    // The badge markers are copied so the existing attention renderers keep filling them in.
    const badgeHtml = badge ? '<span class="coach-attention-badge" data-attention-badge="' + escapeHtml(badge.dataset.attentionBadge) + '"></span>'
      : ownerBadge ? '<span class="coach-attention-badge" data-owner-request-badge></span>' : "";
    return '<button data-coach-more-go="' + escapeHtml(key) + '"' + (key === current ? ' class="on"' : '') + '>'
      + '<span class="nav-icon">' + escapeHtml(icon ? icon.textContent : "") + '</span>'
      + '<span class="nav-label">' + escapeHtml(label ? label.textContent : key) + '</span>' + badgeHtml + '</button>';
  };

  // Eighteen tiles in one flat grid is the sidebar's old problem one level down. The sheet
  // uses the rail's own five groups, in the rail's order, so the phone and the desktop
  // teach the same map instead of two different ones.
  const available = coachMoreDestinations();
  const groups = typeof COACH_NAV_GROUPS !== "undefined" ? COACH_NAV_GROUPS : [];
  const placed = new Set();
  let html = "";
  groups.forEach(([label, keys, icon]) => {
    const here = keys.map((key) => available.find((button) => button.dataset.coachNav === key)).filter(Boolean);
    if (!here.length) return;
    here.forEach((button) => placed.add(button.dataset.coachNav));
    html += '<div class="coach-more-group"><span class="nav-icon">' + escapeHtml(icon || "") + '</span>'
      + escapeHtml(label) + '</div>' + here.map(tile).join("");
  });
  // Anything a group does not claim still has to be reachable.
  const loose = available.filter((button) => !placed.has(button.dataset.coachNav));
  if (loose.length) html += '<div class="coach-more-group">Everything else</div>' + loose.map(tile).join("");
  list.innerHTML = html || '<div class="empty-state">No further destinations are available for this account.</div>';
  bindDataHandlers(list,"[data-coach-more-go]",(button) => { closeCoachMoreSheet(); openCoachDestination(button.dataset.coachMoreGo); });
  if (typeof renderTrainerAttention === "function") renderTrainerAttention();
  if (typeof syncRoleGovernanceControls === "function") syncRoleGovernanceControls();
}
function openCoachMoreSheet() {
  const sheet = byId("coachMoreSheet"); if (!sheet) return false;
  renderCoachMoreSheet(); sheet.classList.add("open"); return true;
}
function closeCoachMoreSheet() { const sheet = byId("coachMoreSheet"); if (sheet) sheet.classList.remove("open"); return false; }
// A badge behind More is the only signal that something needs attention there, so the
// hidden destinations' counts are summed onto it.
function syncCoachMoreBadge() {
  const button = document.querySelector("[data-coach-more]"); if (!button) return;
  const badge = button.querySelector("[data-coach-more-badge]"); if (!badge) return;
  const total = coachMoreDestinations().reduce((sum,item) => {
    const mark = item.querySelector(".coach-attention-badge");
    return sum + (mark && mark.classList.contains("show") ? Number(mark.textContent) || 0 : 0);
  },0);
  badge.textContent = total ? String(total) : "";
  badge.classList.toggle("show",Boolean(total));
  button.classList.toggle("on",!COACH_PINNED_DESTINATIONS.includes(openCoachDestination.current || "dashboard"));
}
function openCoachDestination(destination) {
  if (!trainerIsUnlocked()) { requestTrainerAccess(destination === 'clients' || destination === 'reports' ? 'trainer' : destination === 'programming' ? 'programs' : 'trainer-menu'); return; }
  if (destination === 'access' && window.fit4lifeCloudRole !== 'owner') { destination = 'approvals'; showToast('Only an owner can manage trainer access'); }
  if (destination === 'business') destination = 'settings';
  portalRole = 'trainer'; openCoachDestination.current = destination;
  if (destination === 'dashboard') { show('trainer-menu'); return; }
  // The builder and the floor tools had no way in except a card on the dashboard.
  if (destination === 'builder') { openBuilder(); return; }
  if (destination === 'tools') { openTools(); return; }
  if (destination === 'clients' || destination === 'reports') { show('trainer'); renderTrainerHub(); return; }
  if (destination === 'programming') { openPrograms(); return; }
  if (destination === 'assessments') { openReadiness(); return; }
  renderCoachModule(destination); show('coach-module');
}
function coachCalendarWeek() {
  const today = new Date(), monday = new Date(today); monday.setHours(12,0,0,0); monday.setDate(today.getDate() - (today.getDay() === 0 ? 6 : today.getDay() - 1));
  return TRAINING_WEEKDAYS.map(([weekday,label]) => { const date = new Date(monday); date.setDate(monday.getDate() + weekday - 1); return {weekday,label,date,dateKey:calendarDateKey(date)}; });
}
function openCalendarClient(profileId,tab) {
  const profile = loadProfiles().find((item) => item.id === profileId); if (!profile) return;
  selectedTrainerClient = profile.name; selectedInBodyScanId = ""; trainerSummaryState = newTrainerSummaryState(); trainerSummaryState.tab = tab === "workout" ? "program" : "overview"; show("trainer"); renderTrainerHub(profile.name);
}
function installCoachMessageSearch() {
  const out = byId('coachModuleContent'), list = out && out.querySelector('.advanced-list'); if (!out || !list || byId('coachMessageSearch')) return;
  const field = document.createElement('input'); field.id = 'coachMessageSearch'; field.className = 'swap-search'; field.placeholder = 'Search clients or trainer names…'; field.setAttribute('aria-label','Search client conversations');
  field.oninput = () => { const query = field.value.trim().toLowerCase(); list.querySelectorAll('details').forEach((thread) => { thread.hidden = Boolean(query) && !thread.textContent.toLowerCase().includes(query); }); };
  list.parentNode.insertBefore(field,list); field.focus();
}
function renderCoachModule(destination) {
  const title = byId('coachModuleTitle'), eyebrow = byId('coachModuleEyebrow'), copy = byId('coachModuleCopy'), out = byId('coachModuleContent'); if (!title || !out) return;
  const details = {
    calendar:['Calendar','Schedule coaching work without mixing it into client messages.'],messages:['Messages','Review direct questions separately from workout feedback, check-ins, and program decisions.'],library:['Exercise Library','Search the gym-approved movement bank and review substitution rules.'],saved:['Saved workouts','Workouts you kept for reuse, and the ones you suggested to a client.'],approvals:['Approvals & Requests','Owners decide restricted changes; trainers can submit and track requests.'],access:['Trainer Access','Owner-only staff approval, deactivation, and access history.'],settings:['Settings','Manage identity, workspace behavior, account safety, and owner-controlled data tools.'],
    planner:['Week planner','See every client\u2019s week at once, move sessions between days, and spot who has nothing booked.'],
  }[destination] || ['Coach workspace','Open the coaching capability you need.']; title.textContent = details[0]; eyebrow.textContent = 'Coach workspace'; copy.textContent = details[1];
  if (destination === 'approvals') { renderOwnerApprovalsModule(); return; }
  if (destination === 'planner') { if (typeof renderWeekPlanner === 'function') renderWeekPlanner(); return; }
  if (destination === 'calendar') {
    // Superseded by renderCoachCalendarModule() in action-calendar.js, which intercepts
    // this destination before the router runs. Kept as an explicit no-op so the branch
    // is not mistaken for missing behavior.
  } else if (destination === 'messages') {
    const messages = loadLocalArray(CLIENT_MESSAGES_KEY);
    const profiles = loadProfiles(), threads = profiles.map((profile) => { const items = messages.filter((message) => message.profileId === profile.id).sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt))); return {profile,items,needsReply:items.length && messageSenderRole(items[0]) === 'client'}; }).filter((thread) => thread.items.length).sort((a,b) => Number(b.needsReply) - Number(a.needsReply) || String(b.items[0].createdAt).localeCompare(String(a.items[0].createdAt)));
    out.innerHTML = '<section class="coach-module-card" style="grid-column:1/-1"><h3>Client conversations</h3><p>Waiting conversations stay first. Messages you send are blue and aligned right; client messages are dark and aligned left. Each reply carries the trainer’s name.</p><div class="advanced-list" style="margin-top:14px">' + (threads.map((thread) => '<details class="formal-review-box" ' + (thread.needsReply || threads.length === 1 ? 'open' : '') + '><summary>' + (thread.needsReply ? '<span class="tag tag-burn">Reply needed</span> ' : '<span class="tag">Up to date</span> ') + escapeHtml(thread.profile.name) + ' · ' + escapeHtml(thread.profile.assignedTrainerName || 'Coaching team') + '</summary>' + messageThreadHtml(thread.items,thread.profile,'trainer') + trainerMessageComposerHtml(thread.profile) + '</details>').join('') || '<div class="empty-state">No direct client messages.</div>') + '</div></section>';
    setTimeout(installCoachMessageSearch,0);
  } else if (destination === 'library') {
    out.innerHTML = '<section class="coach-module-card" style="grid-column:1/-1"><div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><h3>Gym-approved exercise bank</h3><p>Add, edit, or remove movements without breaking generation. Every saved category controls when that exercise is eligible.</p></div><button class="small-btn primary" onclick="openExerciseEditor()">' + (bankIsEditable() ? '+ Add exercise' : 'Request a new exercise') + '</button></div><div class="library-toolbar"><div class="compact-field"><label for="coachLibrarySearch">Search</label><input id="coachLibrarySearch" placeholder="Exercise, cue, muscle, pattern, or equipment" oninput="renderCoachExerciseLibrary()"></div><div class="compact-field"><label for="coachLibraryPattern">Movement</label><select id="coachLibraryPattern" onchange="renderCoachExerciseLibrary()"><option value="">All movements</option></select></div><div class="compact-field"><label for="coachLibraryZone">Equipment</label><select id="coachLibraryZone" onchange="renderCoachExerciseLibrary()"><option value="">All equipment</option></select></div><div class="compact-field"><label for="coachLibraryRegion">Body part</label><select id="coachLibraryRegion" onchange="renderCoachExerciseLibrary()"><option value="">All body areas</option></select></div><div class="compact-field"><label for="coachLibraryReview">Safety review</label><select id="coachLibraryReview" onchange="renderCoachExerciseLibrary()"><option value="">All movements</option><option value="needs">Needs safety review</option><option value="done">Reviewed</option></select></div></div><div id="coachLibraryCount" class="library-count"></div><div id="coachLibraryResults" class="advanced-list"></div><div class="library-empty-tip"><b>How generator inclusion works:</b> equipment and cardio-machine categories are checked first, then client experience, age/impact, injuries and coaching limitations, muscle focus, movement role, and exercise preferences. A custom exercise is not usable until the required categories are complete.</div></section>'; setTimeout(initializeCoachLibraryFilters,0);
  } else if (destination === 'access') {
    const owner = window.fit4lifeCloudRole === 'owner';
    const canConfirm = owner;
    out.innerHTML = '<section class="coach-module-card" style="grid-column:1/-1"><div style="display:flex;justify-content:space-between;gap:12px;align-items:flex-start;flex-wrap:wrap"><div><h3>Trainer approval center</h3><p>Client accounts never receive trainer permissions automatically. Only a gym owner can confirm a verified trainer request, manually grant access, or deactivate staff; the owner and time are recorded.</p></div><span class="tag ' + (canConfirm ? 'tag-circuit' : '') + '">Owner controls</span></div><div class="compact-grid" style="margin-top:18px"><div class="compact-field"><label for="trainerAccountEmail">Verified trainer login email</label><input id="trainerAccountEmail" type="email" placeholder="trainer@example.com"></div><div class="compact-field"><label for="trainerAccountName">Name clients will see</label><input id="trainerAccountName" placeholder="Jordan Smith"></div></div><div class="tool-actions"><button class="small-btn primary" onclick="approveTrainerAccount()">Grant trainer access manually</button></div><div id="trainerAccountStatus" class="storage-note" style="margin-top:10px"></div><h3 style="margin-top:22px">Pending trainer requests</h3><div id="trainerRequestList" class="trainer-account-list"><div class="empty-state">Checking the approval queue…</div></div><h3 style="margin-top:22px">Approved staff</h3><div id="trainerAccountList" class="trainer-account-list"><div class="empty-state">Loading trainer accounts…</div></div><h3 style="margin-top:22px">Recent trainer-access decisions</h3><div id="trainerApprovalHistory" class="trainer-account-list"><div class="empty-state">Loading approval history…</div></div><div class="library-empty-tip"><b>Permission boundary:</b> trainers can request restricted changes but cannot approve staff. Only an owner may grant trainer access, deactivate staff, or recover permissions. Client sign-up and email verification never grant trainer access by themselves.</div></section>'; setTimeout(refreshTrainerAccessManager,0);
  } else if (destination === 'saved') {
    renderSavedWorkoutsModule();
  } else if (destination === 'settings') {
    renderCoachSettings(out);
  } else {
    out.innerHTML = '<section class="coach-module-card"><h3>Data & backups</h3><p>Export or restore the full local coaching record before changing devices.</p><div class="tool-actions"><button class="small-btn" onclick="exportProgress()">Export backup</button><button class="small-btn" onclick="byId(\'progressImport\').click()">Restore backup</button></div></section><section class="coach-module-card"><h3>Security</h3><p>Hosted accounts and approved Supabase roles control live trainer and client access. There is no shared trainer password.</p><div class="tool-actions"><button class="small-btn" onclick="lockTrainerHub()">Sign out</button></div></section>' + (typeof renderOrganizationModule === 'function' ? renderOrganizationModule() : '') + '';
  }
}
/* Settings stacked eight panels for an owner in one scroll - identity, backups, sign-out, a
   booking import, archived clients, a name-mapping table, an email self-test and the gym
   brand. Same panels, three groups, one on screen at a time. Tutorials already left for its
   own dialog, so what is here is only settings. */
let coachSettingsTab = "account";
/* The imports tab only opens panels gated on booking_import, so an ungated tab button landed
   a branch without it on an empty screen and still fired the arrivals fetch. */
function coachSettingsTabs() {
  const tabs = [["account","My account"],["gym","Gym details"]];
  if (typeof window.fit4lifeModuleEnabled !== "function" || window.fit4lifeModuleEnabled("booking_import")) {
    tabs.push(["imports","Imports and checks"]);
  }
  return tabs;
}
function setCoachSettingsTab(tab) {
  coachSettingsTab = coachSettingsTabs().some(([key]) => key === tab) ? tab : "account";
  const out = byId("coachModuleContent");
  if (out) renderCoachSettings(out);
}
function renderCoachSettings(out) {
  if (!out) return;
  const owner = window.fit4lifeCloudRole === 'owner';
  const tabs = '<section class="coach-module-card" style="grid-column:1/-1;padding:10px 12px">'
    + '<div class="calendar-view-toggle">'
    + coachSettingsTabs().map(([key,label]) => '<button class="segment-btn ' + (coachSettingsTab === key ? 'on' : '')
        + '" onclick="setCoachSettingsTab(\'' + key + '\')">' + escapeHtml(label) + '</button>').join('')
    + '</div></section>';

  let panels = '';
  if (coachSettingsTab === "account") {
    panels = '<section class="coach-module-card" style="grid-column:1/-1"><h3>Your trainer identity</h3><p class="storage-note" style="margin-bottom:10px">Just you. Gym-wide appearance and equipment are further down; data backup is under Data &amp; backups.</p><p>This is the name clients see on messages and feedback.</p><div class="compact-grid" style="margin-top:14px"><div class="compact-field"><label for="myTrainerDisplayName">Your name on messages</label><input id="myTrainerDisplayName" value="' + escapeHtml(currentAccountIdentity().displayName) + '" placeholder="Name clients should see"></div></div><div class="tool-actions"><button class="small-btn" onclick="saveMyTrainerDisplayName()">Save my sender name</button><button class="small-btn ' + (owner ? 'primary' : '') + '" onclick="openCoachDestination(\'access\')">Open Trainer Access</button></div><div id="trainerAccountStatus" class="storage-note" style="margin-top:10px"></div></section><section class="coach-module-card"><h3>Data & backups</h3><p>Export or restore the full local coaching record before changing devices.</p><div class="tool-actions"><button class="small-btn" onclick="exportProgress()">Export backup</button><button class="small-btn" onclick="byId(\'progressImport\').click()">Restore backup</button></div></section><section class="coach-module-card"><h3>Security</h3><p>Supabase accounts and approved organization roles control trainer and client access on every device.</p><div class="tool-actions"><button class="small-btn" onclick="lockTrainerHub()">Sign out</button></div></section>';
  } else if (coachSettingsTab === "gym") {
    panels = owner && typeof renderOrganizationModule === 'function'
      ? renderOrganizationModule()
      : '<section class="coach-module-card"><h3>Gym setup</h3><p>The active theme appears here automatically. Only an owner can publish a different holiday theme or change shared setup.</p><div class="tool-actions"><button class="small-btn" onclick="openOwnerRequestDialog(\'organization_setting\',\'\',\'\',\'Change the shared holiday theme, gym appearance, or shared setup\')">Request a change</button></div></section>';
  } else {
    if (typeof bookingImportPanelHtml === 'function' && (typeof window.fit4lifeModuleEnabled !== 'function' || window.fit4lifeModuleEnabled('booking_import'))) panels += bookingImportPanelHtml();
    if (owner) panels += archivedClientsPanelHtml();
    // Name links only exist to map an imported booking report, so they follow that module.
    if (owner && (typeof window.fit4lifeModuleEnabled !== 'function' || window.fit4lifeModuleEnabled('booking_import'))) panels += trainerLinksPanelHtml();
    if (typeof inviteEmailTestPanelHtml === "function") panels += inviteEmailTestPanelHtml();
  }
  if (coachSettingsTab === "account" && typeof pushAlertsCardHtml === 'function') panels += '<section class="coach-module-card" style="grid-column:1/-1">' + pushAlertsCardHtml() + '</section>';
  out.innerHTML = tabs + panels;
  if (typeof refreshPushAlertsCards === 'function') refreshPushAlertsCards();
  // The arrivals list fetches, so it can only run once its panel is in the document.
  if (coachSettingsTab === "imports" && typeof refreshBookingArrivals === "function") refreshBookingArrivals();
}
// Inline on* attributes are HTML-decoded before the JavaScript is parsed, so an escaped
// quote inside one becomes a real quote and breaks out of the string. Values ride in
// data- attributes instead and are bound here after the markup is in place.
function bindDataHandlers(root,selector,handler) {
  if (!root) return;
  root.querySelectorAll(selector).forEach((button) => button.addEventListener('click',(event) => { event.preventDefault(); handler(button); }));
}
// Standard trainers cover Flex clients, premium cover Bronze/Silver/Gold. Changing this
// does not move any client - it records who is allowed to, and the booking site enforces it.
// Owner-only. Archived clients are invisible everywhere else in the app by design, so this
// is the one place they can be seen and brought back.
// Jason's export names trainers but carries no email, so each name has to be linked to an
// account once. Owner-only, because one row here re-points every future import for that name.
function trainerLinksPanelHtml() {
  return '<section class="coach-module-card"><h3>Trainer name links</h3>'
    + '<p>The booking report names trainers but sends no email address. Link each name to the account it belongs to, once.</p>'
    + '<div class="tool-actions"><button class="small-btn primary" onclick="openTrainerLinks()">Trainer name links</button></div></section>';
}
function openTrainerLinks() {
  const modal = byId("trainerLinksModal"); if (!modal) return false;
  modal.classList.add("open");
  refreshTrainerLinks();
  return true;
}
function closeTrainerLinks() { const modal = byId("trainerLinksModal"); if (modal) modal.classList.remove("open"); return false; }

async function refreshTrainerLinks() {
  const out = byId("trainerLinksList"); if (!out) return false;
  out.textContent = "Loading\u2026";
  const roster = (window.fit4lifeCloudTrainers || []).filter((trainer) => trainer.is_active !== false);
  const aliases = typeof loadTrainerAliases === "function" ? loadTrainerAliases() : [];
  const seen = typeof knownExportTrainerNames === "function" ? knownExportTrainerNames() : [];
  const names = [...new Set([...seen, ...aliases.map((a) => a.source_name)])].filter(Boolean).sort();
  if (!names.length) { out.innerHTML = '<div class="storage-note">No trainer names have arrived from a booking report yet. Read one in and they will appear here.</div>'; return true; }
  const options = (selected) => '<option value="">Not linked</option>'
    + '<option value="__external"' + (selected === "__external" ? " selected" : "") + '>Not one of our trainers</option>'
    + roster.map((trainer) => '<option value="' + escapeHtml(trainer.user_id) + '"' + (selected === trainer.user_id ? " selected" : "") + '>'
        + escapeHtml(trainer.display_name || trainer.email) + '</option>').join("");
  out.innerHTML = names.map((name) => {
    const key = typeof window.bookingImportInternals === "object" ? window.bookingImportInternals.normalizeName(name) : String(name).toLowerCase();
    const alias = aliases.find((a) => a.normalized_name === key) || {};
    const selected = alias.status === "external" ? "__external" : (alias.trainer_user_id || "");
    return '<div class="trainer-link-row"><div><b>' + escapeHtml(name) + '</b><span>'
      + (alias.status === "linked" ? "linked to " + escapeHtml(alias.display_name || "an account")
         : alias.status === "external" ? "not one of our trainers" : "not linked yet") + '</span></div>'
      + '<select data-trainer-link data-key="' + escapeHtml(key) + '" data-name="' + escapeHtml(name) + '">' + options(selected) + '</select></div>';
  }).join("");
  out.querySelectorAll("[data-trainer-link]").forEach((select) => {
    select.addEventListener("change", () => setTrainerLink(select.dataset.key, select.dataset.name, select.value));
  });
  return true;
}

function setTrainerLink(key, name, value) {
  if (window.fit4lifeCloudRole !== "owner") { showToast("Only an owner can change trainer links"); return false; }
  if (typeof saveTrainerAlias !== "function") { showToast("The import module is not loaded"); return false; }
  const roster = (window.fit4lifeCloudTrainers || []);
  const trainer = roster.find((item) => item.user_id === value);
  saveTrainerAlias(key, name, value === "__external" ? null : trainer, value === "__external");
  showToast(value ? "Linked " + name : "Unlinked " + name);
  refreshTrainerLinks();
  return true;
}

function archivedClientsPanelHtml() {
  return '<section class="coach-module-card"><h3>Archived clients</h3>'
    + '<p>Clients removed with <b>Delete profile only</b>. Their workouts, reviews and scans were kept.</p>'
    + '<div class="tool-actions"><button class="small-btn primary" onclick="openArchivedClients()">Archived clients</button></div></section>';
}

// Opened on demand rather than sitting on the Settings page - most days there is nothing
// here, and a permanent list of removed people is not what Settings is for.
function openArchivedClients() {
  const modal = byId("archivedClientsModal"); if (!modal) return false;
  modal.classList.add("open");
  refreshArchivedClients();
  return true;
}
function closeArchivedClients() { const modal = byId("archivedClientsModal"); if (modal) modal.classList.remove("open"); return false; }

async function refreshArchivedClients() {
  const out = byId("archivedClientList"); if (!out) return false;
  if (typeof window.fit4lifeCloudListArchivedProfiles !== "function") { out.textContent = "The secure connection is not ready yet."; return false; }
  const rows = await window.fit4lifeCloudListArchivedProfiles();
  if (rows === null) { out.textContent = "Could not read the archived list."; return false; }
  if (!rows.length) { out.textContent = "No archived clients."; return true; }
  out.innerHTML = rows.map((row) => '<div class="archived-client-row"><div><b>'
    + escapeHtml(row.full_name || "Client") + '</b><span>' + escapeHtml(row.email || "no email on file")
    + ' \u00b7 archived ' + escapeHtml(new Date(row.updated_at).toLocaleDateString()) + '</span></div>'
    + '<button class="small-btn primary" data-restore-client data-id="' + escapeHtml(row.external_id) + '" data-name="'
    + escapeHtml(row.full_name || "this client") + '">Restore</button></div>').join("");
  bindDataHandlers(out,"[data-restore-client]",(button) => restoreArchivedClient(button.dataset.id,button.dataset.name));
  return true;
}

async function restoreArchivedClient(externalId,name) {
  if (window.fit4lifeCloudRole !== "owner") { showToast("Only an owner can restore a client"); return false; }
  if (!window.confirm("Restore " + name + "?\n\nThey return to your roster with their workout history intact.")) return false;
  const done = await window.fit4lifeCloudRestoreProfile(externalId);
  if (!done) { showToast("That client could not be restored"); return false; }
  showToast(name + " restored \u2014 syncing them back now");
  if (typeof window.fit4lifeCloudPullNow === "function") window.fit4lifeCloudPullNow();
  refreshArchivedClients();
  refreshProfileSelects();
  return true;
}

async function setTrainerTier(userId,tier) {
  if (window.fit4lifeCloudRole !== 'owner') { showToast('Only an owner can change a trainer tier'); return false; }
  if (typeof window.fit4lifeCloudSetTrainerTier !== 'function') { showToast('The secure connection is not ready yet'); return false; }
  const meta = staffTierMeta(tier), roster = window.fit4lifeCloudTrainers || [];
  const who = (roster.find((trainer) => trainer.user_id === userId) || {});
  if (!window.confirm('Make ' + (who.display_name || who.email || 'this trainer') + ' a ' + meta.label.toLowerCase() + '?')) return false;
  const done = await window.fit4lifeCloudSetTrainerTier(userId,tier);
  if (done) { showToast('Saved \u2014 now a ' + meta.label.toLowerCase()); await refreshTrainerAccessManager(); }
  return done;
}
async function refreshTrainerAccountManager() {
  const out = byId('trainerAccountList'); if (!out) return;
  if (!window.fit4lifeCloudListTrainers) { out.innerHTML = '<div class="empty-state">Run the trainer-account SQL upgrade in Supabase, then refresh this page.</div>'; return; }
  const trainers = await window.fit4lifeCloudListTrainers();
  if (!Array.isArray(trainers)) { out.innerHTML = '<div class="empty-state">Trainer accounts could not be loaded.</div>'; return; }
  window.fit4lifeCloudTrainers = trainers;
  if (byId('myTrainerDisplayName')) byId('myTrainerDisplayName').value = currentAccountIdentity().displayName;
  const canPromote = window.fit4lifeCloudRole === 'owner' && window.fit4lifeTrainerTiersAvailable === true;
  out.innerHTML = trainers.map((trainer) => {
    const tier = staffTierMeta(trainer.trainer_tier);
    const isOwner = trainer.role === 'owner', active = trainer.is_active !== false;
    // An owner is not a trainer tier, so no promote/demote is offered on their row.
    const tierControls = canPromote && !isOwner && active
      ? '<button class="small-btn" data-staff-tier-set data-user="' + escapeHtml(trainer.user_id) + '" data-tier="' + (tier.id === 'staff_premium' ? 'staff_standard' : 'staff_premium') + '">'
        + (tier.id === 'staff_premium' ? 'Demote to standard' : 'Promote to premium') + '</button>'
      : '';
    return '<div class="trainer-account-row"><div><b>' + escapeHtml(trainer.display_name || trainer.email || 'Trainer') + '</b><span>'
      + escapeHtml(trainer.email || '') + ' \u00b7 ' + escapeHtml(trainer.role || 'trainer')
      + (active ? ' \u00b7 active' : ' \u00b7 inactive') + '</span>'
      + (isOwner || window.fit4lifeTrainerTiersAvailable !== true ? '' : staffTierBadgeHtml(trainer.trainer_tier)) + '</div>'
      + '<div class="tool-actions">' + tierControls
      + (window.fit4lifeCloudRole === 'owner' && !isOwner && active
        ? '<button class="small-btn danger" data-trainer-deactivate data-user="' + escapeHtml(trainer.user_id) + '">Deactivate</button>' : '')
      + '</div></div>';
  }).join('') || '<div class="empty-state">No trainer accounts found.</div>';
  bindDataHandlers(out,'[data-trainer-deactivate]',(button) => deactivateTrainerAccount(button.dataset.user));
  bindDataHandlers(out,'[data-staff-tier-set]',(button) => setTrainerTier(button.dataset.user,button.dataset.tier));
}
// Declining uses the same reject RPC the client-request path already had; only the
// trainer queue was missing a way to reach it.
async function declineTrainerRequest(requestId,who) {
  if (window.fit4lifeCloudRole !== "owner") { showToast("Only an owner can decline a trainer request"); return false; }
  if (!requestId) { showToast("That request is missing its id and cannot be declined here"); return false; }
  if (!window.confirm("Decline the trainer request from " + (who || "this person") + "? Their sign-in is deleted too, unless it is linked to a client or branch. This can't be undone.")) return false;
  if (typeof window.fit4lifeCloudRejectRegistration !== "function") { showToast("The secure connection is not ready yet"); return false; }
  const done = await window.fit4lifeCloudRejectRegistration(requestId,{ skipConfirm:true, kind:"trainer" });
  if (done) { await refreshTrainerAccessManager(); renderTrainerAttention(); }
  return done;
}
async function refreshTrainerAccessManager() {
  if (window.fit4lifeCloudRefreshRegistrationRequests) await window.fit4lifeCloudRefreshRegistrationRequests();
  const history = window.fit4lifeCloudListTrainerRequests ? await window.fit4lifeCloudListTrainerRequests() : window.fit4lifeCloudRegistrationRequests || [];
  await refreshTrainerAccountManager();
  const trainerRequests = Array.isArray(history) ? history : [], requests = trainerRequests.filter((request) => request.requested_role === 'trainer' && request.status === 'pending'), out = byId('trainerRequestList');
  const canConfirm = window.fit4lifeCloudRole === 'owner';
  if (out) {
    out.innerHTML = requests.map((request) => '<div class="trainer-account-row pending"><div><b>' + escapeHtml(request.full_name || request.email || 'Trainer request') + '</b><span>' + escapeHtml(request.email || '') + ' · requested ' + escapeHtml(new Date(request.created_at).toLocaleString()) + ' · confirm identity and verified email before approval</span></div>' + (canConfirm ? '<div class="tool-actions"><button class="small-btn primary" data-trainer-approve data-email="' + escapeHtml(request.email || '') + '" data-name="' + escapeHtml(request.full_name || '') + '">Confirm trainer access</button><button class="small-btn" data-trainer-decline data-request="' + escapeHtml(request.id || '') + '" data-name="' + escapeHtml(request.full_name || request.email || '') + '">Decline</button></div>' : '') + '</div>').join('') || '<div class="empty-state">No trainer requests are waiting.' + (window.fit4lifeCloudRole === 'owner' ? ' The owner may still grant access manually above.' : '') + '</div>';
    // Names are data, never code. They travel in data- attributes and are read back through
    // dataset, so an apostrophe stays an apostrophe instead of closing a JavaScript string.
    bindDataHandlers(out,'[data-trainer-approve]',(button) => approveTrainerRequest(button.dataset.email,button.dataset.name));
    bindDataHandlers(out,'[data-trainer-decline]',(button) => declineTrainerRequest(button.dataset.request,button.dataset.name));
  }
  const decisions = trainerRequests.filter((request) => request.status !== 'pending').slice(0,20), decisionOut = byId('trainerApprovalHistory'), trainers = window.fit4lifeCloudTrainers || [];
  if (decisionOut) decisionOut.innerHTML = decisions.map((request) => {
    const reviewer = trainers.find((trainer) => trainer.user_id === request.reviewed_by), reviewerName = reviewer && (reviewer.display_name || reviewer.email) || (request.reviewed_by ? 'Approved staff member' : 'Automated client flow');
    return '<div class="trainer-account-row"><div><b>' + escapeHtml(request.full_name || request.email || 'Trainer request') + ' · ' + escapeHtml(request.status) + '</b><span>' + escapeHtml(request.email || '') + ' · ' + (request.reviewed_at ? new Date(request.reviewed_at).toLocaleString() : 'decision time unavailable') + ' · by ' + escapeHtml(reviewerName) + '</span><span>' + escapeHtml(request.review_note || 'No review note') + '</span></div></div>';
  }).join('') || '<div class="empty-state">No completed trainer-access decisions yet.</div>';
  renderTrainerAttention();
}
function approveTrainerRequest(email,name) {
  approveTrainerAccount(email,name,true);
}
async function approveTrainerAccount(emailOverride,nameOverride,fromRequest) {
  const owner = window.fit4lifeCloudRole === 'owner', canConfirm = owner;
  if (!canConfirm || !window.fit4lifeCloudApproveTrainer) return showToast('Only an owner can approve trainer access');
  const email = String(emailOverride || byId('trainerAccountEmail') && byId('trainerAccountEmail').value || '').trim().toLowerCase(), name = String(nameOverride || byId('trainerAccountName') && byId('trainerAccountName').value || '').trim(), status = byId('trainerAccountStatus');
  if (!email || !name) { status.textContent = 'Enter the trainer’s verified login email and display name.'; return; }
  status.textContent = 'Confirming trainer account…'; const result = await window.fit4lifeCloudApproveTrainer(email,name);
  status.textContent = result && result.ok ? name + ' can now sign in as a trainer. Approved by ' + currentAccountIdentity().displayName + '.' : result && result.message || 'Trainer approval failed.';
  if (result && result.ok) { if (byId('trainerAccountEmail')) byId('trainerAccountEmail').value = ''; if (byId('trainerAccountName')) byId('trainerAccountName').value = ''; await refreshTrainerAccessManager(); }
}
async function saveMyTrainerDisplayName() {
  const input = byId('myTrainerDisplayName'), status = byId('trainerAccountStatus'); if (!input || !window.fit4lifeCloudUpdateMyTrainerName) return;
  const name = input.value.trim(); if (name.length < 2) { status.textContent = 'Enter the name clients should see.'; return; }
  const result = await window.fit4lifeCloudUpdateMyTrainerName(name); status.textContent = result && result.ok ? 'Messages will now show “' + name + '”.' : result && result.message || 'The sender name could not be saved.'; if (result && result.ok) refreshTrainerAccountManager();
}
async function deactivateTrainerAccount(userId) {
  if (!window.fit4lifeCloudDeactivateTrainer || !window.confirm('Deactivate this trainer account? Their client records stay saved, but their trainer access ends immediately.')) return;
  const result = await window.fit4lifeCloudDeactivateTrainer(userId); showToast(result && result.ok ? 'Trainer account deactivated' : result && result.message || 'Trainer account could not be deactivated'); if (result && result.ok) refreshTrainerAccountManager();
}
const EXERCISE_PATTERNS = ["squat","hinge","lunge","h_push","v_push","h_pull","v_pull","carry","core","rotation","mobility","conditioning","plyo","olympic"];
const EXERCISE_REGIONS = ["lower","push","pull","core","full","cardio","mobility"];
const EXERCISE_PATTERN_LABELS = { squat:"Squat",hinge:"Hinge",lunge:"Lunge",h_push:"Horizontal push",v_push:"Vertical push",h_pull:"Horizontal pull",v_pull:"Vertical pull",carry:"Carry",core:"Core / anti-movement",rotation:"Rotation",mobility:"Mobility",conditioning:"Conditioning",plyo:"Plyometric",olympic:"Olympic / explosive" };
const EXERCISE_REGION_LABELS = { lower:"Lower body",push:"Upper push",pull:"Upper pull",core:"Core",full:"Full body",cardio:"Cardio",mobility:"Mobility" };
function fillSelectOptions(select,entries,selected) { if (!select) return; select.innerHTML = entries.map(([value,label]) => '<option value="' + escapeHtml(value) + '">' + escapeHtml(label) + '</option>').join(''); if (Array.isArray(selected)) Array.from(select.options).forEach((option) => { option.selected = selected.includes(option.value); }); else if (selected != null) select.value = selected; }
function initializeCoachLibraryFilters() {
  fillSelectOptions(byId('coachLibraryPattern'),[['','All movements'],...EXERCISE_PATTERNS.map((key) => [key,EXERCISE_PATTERN_LABELS[key]])]);
  fillSelectOptions(byId('coachLibraryZone'),[['','All equipment'],...ALL_ZONES.map((key) => [key,ZONE_LABELS[key]])]);
  fillSelectOptions(byId('coachLibraryRegion'),[['','All body areas'],...EXERCISE_REGIONS.map((key) => [key,EXERCISE_REGION_LABELS[key]])]);
  renderCoachExerciseLibrary();
}
function renderCoachExerciseLibrary() {
  const out = byId('coachLibraryResults'); if (!out) return;
  const query = String(byId('coachLibrarySearch') && byId('coachLibrarySearch').value || '').trim().toLowerCase(), pattern = byId('coachLibraryPattern') && byId('coachLibraryPattern').value || '', zone = byId('coachLibraryZone') && byId('coachLibraryZone').value || '', region = byId('coachLibraryRegion') && byId('coachLibraryRegion').value || '', review = byId('coachLibraryReview') && byId('coachLibraryReview').value || '';
  const items = LIBRARY.filter((item) => {
    const haystack = [item.name,...(item.aliases || []),item.pattern,item.zone,item.region,item.cue,item.instructions,...(item.muscles || [])].join(' ').toLowerCase();
    return (!query || haystack.includes(query) || (typeof movementMatchesQuery === 'function' && movementMatchesQuery(item,query))) && (!pattern || item.pattern === pattern) && (!zone || item.zone === zone) && (!region || item.region === region) && (!review || (review === 'needs') === (item.safetyReviewed === false));
  }).sort((a,b) => a.name.localeCompare(b.name));
  if (byId('coachLibraryCount')) byId('coachLibraryCount').textContent = items.length + ' shown · ' + LIBRARY.length + ' active · ' + loadExerciseLibraryEdits().length + ' gym edit' + (loadExerciseLibraryEdits().length === 1 ? '' : 's');
  out.innerHTML = items.slice(0,250).map((item) => {
    const source = item.bankSource === 'custom' ? 'Custom' : item.bankSource === 'edited' ? 'Gym edited' : 'Built in';
    // Both gates, not avoid alone - see exerciseBlockedLimitations. The "no..." codes are
    // trainer preference toggles rather than injuries, and listing all nineteen buries the
    // handful a trainer actually scans for, so only the conditions are named here.
    const blockedFor = (typeof exerciseBlockedLimitations === 'function'
      ? exerciseBlockedLimitations(item) : (item.avoid || []))
      .filter((key) => INJURY_LABELS[key] && !/^no/.test(key) && key !== 'lowintensity' && key !== 'medicalhold');
    return '<div class="advanced-list-item library-item"><div><div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap"><b>' + escapeHtml(item.name) + '</b><span class="library-source-badge' + (item.bankSource === 'custom' || item.bankSource === 'edited' ? ' custom' : '') + '">' + source + '</span>' + (item.safetyReviewed === false ? '<span class="library-source-badge library-review-badge">Needs safety review</span>' : '<span class="library-source-badge custom">Safety classified</span>') + '</div><div class="library-item-tags"><span>' + escapeHtml(EXERCISE_PATTERN_LABELS[item.pattern] || item.pattern) + '</span><span>' + escapeHtml(EXERCISE_REGION_LABELS[item.region] || item.region) + '</span><span>' + escapeHtml(ZONE_LABELS[item.zone] || item.zone) + '</span><span>' + EXP_LABEL(item.exp) + '</span><span>Impact ' + Number(item.impact || 0) + '</span>' + (item.primary ? '<span>Primary</span>' : '') + (item.preps && item.preps.length ? '<span>Warm-up</span>' : '') + (item.finisher ? '<span>Finisher</span>' : '') + (item.video ? '<span>Video</span>' : '') + '</div><p>' + escapeHtml(item.cue || 'No coaching cue entered') + '</p><span>Muscles: ' + escapeHtml((item.muscles || []).map((key) => MUSCLE_LABELS[key] || key).join(', ') || 'General / not assigned') + (item.assists && item.assists.length ? ' · Also works: ' + item.assists.map((key) => MUSCLE_LABELS[key] || key).join(', ') : '') + (item.demands && item.demands.length ? ' · Demands: ' + item.demands.slice(0,6).map((key) => MOVEMENT_DEMAND_LABELS[key] || key).join(', ') : '') + (blockedFor.length ? ' · Blocked for: ' + blockedFor.slice(0,6).map((key) => INJURY_LABELS[key] || key).join(', ') + (blockedFor.length > 6 ? ' +' + (blockedFor.length - 6) + ' more' : '') : '') + (item.aliases && item.aliases.length ? ' · Aliases: ' + item.aliases.join(', ') : '') + '</span></div><div class="library-item-actions">' + (item.video ? '<button class="small-btn" type="button" onclick="playLibraryVideo(\'' + escapeHtml(exerciseBankId(item)) + '\')">▶ Video</button>' : '') + '<button class="small-btn" onclick="openExerciseEditor(\'' + escapeHtml(exerciseBankId(item)) + '\')">' + (bankIsEditable() ? 'Edit' : 'Request a change') + '</button><button class="small-btn danger" onclick="deleteExerciseBankEntry(\'' + escapeHtml(exerciseBankId(item)) + '\')">' + (bankIsEditable() ? 'Delete' : 'Request removal') + '</button></div></div>';
  }).join('') || '<div class="empty-state">No exercise matches those filters.</div>';
}
function selectedOptionValues(id) { const select = byId(id); return select ? Array.from(select.options).filter((option) => option.selected).map((option) => option.value) : []; }
/* The five fields the role dropdown owns. exerciseRoleFor reads a role back out of them,
   so a save has to write all five, not just the one the chosen role sets. */
const EXERCISE_ROLE_FIELDS = ['primary','preps','finisher','ftype','fmuscles'];
function exerciseRoleFor(item) { return item && item.finisher ? 'finisher' : item && item.preps && item.preps.length ? 'warmup' : item && item.primary ? 'primary' : 'standard'; }
function playLibraryVideo(id) { const item = LIBRARY.find((exercise) => exerciseBankId(exercise) === id); return item && item.video ? openExerciseVideo(item.video, item.name) : false; }
function openExerciseEditor(id) {
  if (!ownerOnlyMutation('Editing the exercise bank','exercise_edit','',id,id ? 'Edit an exercise' : 'Add an exercise')) return false;
  const item = id ? LIBRARY.find((exercise) => exerciseBankId(exercise) === id) : null;
  byId('exerciseBankId').value = item ? exerciseBankId(item) : '';
  byId('exerciseEditorTitle').textContent = item ? 'Edit ' + item.name : 'Add exercise';
  byId('exerciseBankName').value = item && item.name || '';
  byId('exerciseBankAliases').value = item && item.aliases ? item.aliases.join(', ') : '';
  fillSelectOptions(byId('exerciseBankPattern'),EXERCISE_PATTERNS.map((key) => [key,EXERCISE_PATTERN_LABELS[key]]),item && item.pattern || 'squat');
  fillSelectOptions(byId('exerciseBankRegion'),EXERCISE_REGIONS.map((key) => [key,EXERCISE_REGION_LABELS[key]]),item && item.region || 'lower');
  fillSelectOptions(byId('exerciseBankZone'),ALL_ZONES.map((key) => [key,ZONE_LABELS[key]]),item && item.zone || 'bodyweight');
  fillSelectOptions(byId('exerciseBankMuscles'),MUSCLE_LIST.map((key) => [key,MUSCLE_LABELS[key]]),item && item.muscles || []);
  fillSelectOptions(byId('exerciseBankAssists'),ASSIST_MUSCLE_LIST.map((key) => [key,MUSCLE_LABELS[key]]),item && item.assists || []);
  fillSelectOptions(byId('exerciseBankAvoid'),COMMON_LIMITATIONS.map((key) => [key,INJURY_LABELS[key]]),item && item.avoid || []);
  fillSelectOptions(byId('exerciseBankDemands'),MOVEMENT_DEMAND_KEYS.map((key) => [key,MOVEMENT_DEMAND_LABELS[key]]),item && inferExerciseDemands(item) || []);
  fillSelectOptions(byId('exerciseBankCardio'),[['','Not a cardio machine'],...Object.keys(CARDIO_MODALITIES).filter((key) => key !== 'any').map((key) => [key,CARDIO_MODALITIES[key].label])],item && item.cardioMode || '');
  byId('exerciseBankRole').value = exerciseRoleFor(item); byId('exerciseBankExperience').value = String(item && item.exp || 1); byId('exerciseBankImpact').value = String(item && item.impact || 0); byId('exerciseBankFinisherType').value = item && item.ftype || 'pump'; byId('exerciseBankCue').value = item && item.cue || ''; byId('exerciseBankInstructions').value = item && item.instructions || ''; byId('exerciseBankVideo').value = item && item.video || ''; byId('exerciseBankRegression').value = item && item.regression || ''; byId('exerciseBankProgression').value = item && item.progression || ''; byId('exerciseBankUnilateral').checked = Boolean(item && item.unilateral); byId('exerciseBankSafetyReviewed').checked = false;
  Array.from(byId('exerciseBankPreps').options).forEach((option) => { option.selected = Boolean(item && item.preps && item.preps.includes(option.value)); });
  byId('exerciseBankDeleteBtn').style.display = item ? 'inline-flex' : 'none'; byId('exerciseEditorModal').classList.add('open'); return true;
}
// The bank is owner-only, but these buttons rendered as though anyone could use them and then
// bounced a trainer into a request dialog. They now say what they actually do.
function bankIsEditable() {
  return typeof isFit4LifeOwner === "function" ? isFit4LifeOwner() : window.fit4lifeCloudRole === "owner";
}
function closeExerciseEditor() { const modal = byId('exerciseEditorModal'); if (modal) modal.classList.remove('open'); }
/* The bank is shared across every trainer in the gym and rides the organization snapshot to
   their devices. Snapshot-and-restore is the wrong tool for it, so it is simply read-only
   while practising. */
function practiceBlocksBankEdit() {
  if (typeof practiceModeActive === "function" && practiceModeActive()) {
    showToast("Practice mode: the shared exercise bank was not changed");
    return true;
  }
  return false;
}
function saveExerciseBankEntry() {
  if (practiceBlocksBankEdit()) return null;
  if (!ownerOnlyMutation('Saving exercise-bank changes','exercise_edit','',byId('exerciseBankId').value,'Save an exercise-bank change')) return null;
  const originalId = byId('exerciseBankId').value, name = byId('exerciseBankName').value.trim(), role = byId('exerciseBankRole').value, muscles = selectedOptionValues('exerciseBankMuscles'), preps = selectedOptionValues('exerciseBankPreps'), assists = selectedOptionValues('exerciseBankAssists').filter((key) => !muscles.includes(key));
  if (!name) { showToast('Add a unique exercise name'); return null; }
  if (LIBRARY.some((exercise) => exerciseBankId(exercise) !== originalId && exercise.name.trim().toLowerCase() === name.toLowerCase())) { showToast('An exercise with that name already exists'); return null; }
  if (!muscles.length && !['cardio','mobility'].includes(byId('exerciseBankRegion').value)) { showToast('Choose at least one muscle so the generator can place this exercise'); return null; }
  if (role === 'warmup' && !preps.length) { showToast('Choose what this warm-up prepares'); return null; }
  if (byId('exerciseBankZone').value === 'cardio' && !byId('exerciseBankCardio').value) { showToast('Choose the exact cardio machine so availability filters can protect every workout phase'); return null; }
  const video = byId('exerciseBankVideo').value.trim();
  if (video && !/^https:\/\//i.test(video)) { showToast('Use a secure https:// demonstration video URL'); return null; }
  const id = originalId || exerciseBankId({name});
  /* A saved edit REPLACES the built-in entry wholesale (applyExerciseLibraryEdits), and this
     object used to be built from the form alone. Every field with no input silently vanished
     the moment anyone saved any edit: family, rank, loadability, failureMode, skillDemand,
     systemicCost, depth, repCeiling, boneLoad, stretchType, targetJoints. The generator reads
     all of them, so one save quietly degraded that movement everywhere. The video line in
     applyExerciseLibraryEdits was a patch for this same bug, for one field.
     Carry the previous record underneath and let the form win on top. */
  const previousExercise = LIBRARY.find((item) => exerciseBankId(item) === id) || null;
  const carried = previousExercise ? JSON.parse(JSON.stringify(previousExercise)) : {};
  delete carried.bankSource;   // recomputed on apply; storing it here would record a lie
  /* The form OWNS these. They are listed last so an empty one still clears the carried value:
     removing a muscle, an alias, an injury tag or a cue has to keep working. */
  const exercise = { ...carried, bankId:id,name,aliases:byId('exerciseBankAliases').value.split(',').map((value) => value.trim()).filter(Boolean).slice(0,20),zone:byId('exerciseBankZone').value,pattern:byId('exerciseBankPattern').value,region:byId('exerciseBankRegion').value,exp:Number(byId('exerciseBankExperience').value),impact:Number(byId('exerciseBankImpact').value),unilateral:byId('exerciseBankUnilateral').checked,avoid:selectedOptionValues('exerciseBankAvoid'),demands:selectedOptionValues('exerciseBankDemands'),safetyReviewed:byId('exerciseBankSafetyReviewed').checked,safetySource:'trainer',safetyReviewedAt:new Date().toISOString(),safetyReviewedBy:currentAccountIdentity().displayName,muscles,assists,cue:byId('exerciseBankCue').value.trim(),instructions:byId('exerciseBankInstructions').value.trim(),video:video || undefined,regression:byId('exerciseBankRegression').value.trim() || undefined,progression:byId('exerciseBankProgression').value.trim() || undefined,cardioMode:byId('exerciseBankCardio').value || undefined };
  /* The role dropdown owns all five of these together. Clear them first, or carrying the
     previous record forward would make a role change impossible: a movement demoted from
     primary to standard would keep primary:true and stay an anchor lift. */
  EXERCISE_ROLE_FIELDS.forEach((key) => { delete exercise[key]; });
  if (role === 'primary') exercise.primary = true;
  if (role === 'warmup') exercise.preps = preps;
  if (role === 'finisher') { exercise.finisher = true; exercise.ftype = byId('exerciseBankFinisherType').value; exercise.fmuscles = [...muscles]; }
  if (!exercise.demands.length) {
    exercise.demands = inferExerciseDemands(exercise);
    fillSelectOptions(byId('exerciseBankDemands'),MOVEMENT_DEMAND_KEYS.map((key) => [key,MOVEMENT_DEMAND_LABELS[key]]),exercise.demands);
    byId('exerciseBankSafetyReviewed').checked = false;
    showToast('Movement-demand suggestions were added. Review them, check the safety confirmation, then save again.');
    return null;
  }
  if (!exercise.safetyReviewed) { showToast('Review the movement demands and limitation exclusions before activating this exercise'); return null; }
  Object.assign(exercise,normalizeExerciseSafetyMetadata(exercise,'trainer'));
  const edits = loadExerciseLibraryEdits(), index = edits.findIndex((edit) => edit.id === id), previousRecord = index >= 0 ? edits[index] : null, revisions = [...(previousRecord && previousRecord.revisions || [])];
  if (previousExercise) revisions.unshift({id:'exercise-revision-' + Date.now(),savedAt:new Date().toISOString(),savedBy:currentAccountIdentity().displayName,exercise:JSON.parse(JSON.stringify(previousExercise))});
  const record = { id,action:BASE_LIBRARY.some((base) => exerciseBankId(base) === id) ? 'update' : 'add',exercise,revisions:revisions.slice(0,20),updatedAt:new Date().toISOString(),updatedBy:currentAccountIdentity().displayName };
  if (index >= 0) edits[index] = record; else edits.push(record);
  if (!writeExerciseLibraryEdits(edits)) { showToast('The exercise-bank change could not be saved'); return null; }
  applyExerciseLibraryEdits(); closeExerciseEditor(); renderCoachModule('library'); showToast(name + ' is active in the generator and workout bank'); return exercise;
}
function deleteExerciseBankEntry(id) {
  if (practiceBlocksBankEdit()) return false;
  if (!ownerOnlyMutation('Retiring exercises','exercise_retire','',id,'Retire an exercise from the shared bank')) return false; const item = LIBRARY.find((exercise) => exerciseBankId(exercise) === id); if (!item) return false;
  if (!window.confirm('Delete ' + item.name + ' from the active exercise bank? Existing assigned workouts keep their saved copy.')) return false;
  const edits = loadExerciseLibraryEdits(), index = edits.findIndex((edit) => edit.id === id), record = { id,action:'delete',updatedAt:new Date().toISOString() }; if (index >= 0) edits[index] = record; else edits.push(record);
  if (!writeExerciseLibraryEdits(edits)) return false; applyExerciseLibraryEdits(); closeExerciseEditor(); renderCoachModule('library'); showToast(item.name + ' removed from future generation'); return true;
}
function deleteExerciseBankEntryFromEditor() { const id = byId('exerciseBankId').value; if (id) deleteExerciseBankEntry(id); }
function trainerMessageComposerId(profileId,sourceCheckInId) {
  return 'trainer-message-' + String(profileId || 'client').replace(/[^a-z0-9_-]/gi,'-') + (sourceCheckInId ? '-' + String(sourceCheckInId).replace(/[^a-z0-9_-]/gi,'-') : '');
}
function trainerMessageComposerHtml(profile,sourceCheckInId,suggested) {
  if (!profile) return '';
  const inputId = trainerMessageComposerId(profile.id,sourceCheckInId);
  return '<div class="trainer-message-compose"><div class="compact-field"><label for="' + inputId + '">Reply to ' + escapeHtml(profile.name) + '</label><textarea id="' + inputId + '" rows="3" placeholder="Write a clear coaching reply">' + escapeHtml(suggested || '') + '</textarea><span>Sent as ' + escapeHtml(currentAccountIdentity().displayName) + (sourceCheckInId ? ' · sending also marks this check-in reviewed' : '') + '</span></div><button class="small-btn primary" onclick="sendTrainerMessage(\'' + escapeHtml(profile.id) + '\',\'' + inputId + '\',\'' + escapeHtml(sourceCheckInId || '') + '\')">Send reply</button></div>';
}
function sendTrainerMessage(profileId,inputId,sourceCheckInId) {
  if (!requireTrainerMutation('message a client')) return null;
  const profile = loadProfiles().find((item) => item.id === profileId), input = byId(inputId); if (!profile || !input || !input.value.trim()) { showToast('Write a message before sending'); return null; }
  const identity = currentAccountIdentity(), body = input.value.trim();
  if (profile.onboardingStatus === "imported" && !window.confirm(profile.name
    + " has not been invited yet, so they cannot sign in to read this.\n\nSave it anyway? It will be waiting for them once they have an account.")) return null;
  const messages = loadLocalArray(CLIENT_MESSAGES_KEY);
  const record = {id:'message-' + Date.now(),profileId:profile.id,client:profile.name,from:'coach',senderRole:identity.role === 'owner' ? 'owner' : 'trainer',senderUserId:identity.id || '',senderName:identity.displayName,recipientRole:'client',recipientUserId:'',recipientName:profile.name,body,createdAt:new Date().toISOString(),sourceCheckInId:sourceCheckInId || ''};
  messages.unshift(record);
  if (!writeLocalArray(CLIENT_MESSAGES_KEY,messages,1000)) return null;
  input.value = '';
  if (sourceCheckInId && !markClientCheckInReviewed(sourceCheckInId,body)) return null;
  if (byId('coachModuleContent') && openCoachDestination.current === 'messages') renderCoachModule('messages');
  if (byId('trainerReport') && selectedTrainerClient) renderTrainerAnalysis(selectedTrainerClient);
  renderTrainerAttention(); showToast('Message sent to ' + profile.name + ' as ' + identity.displayName);
  if (typeof notifyMessageSent === 'function') notifyMessageSent(profile.id,record.id);
  return record;
}
function replyToClientMessage(profileId) {
  const profile = loadProfiles().find((item) => item.id === profileId); if (!profile) return null;
  const input = byId(trainerMessageComposerId(profile.id));
  if (input) { input.focus(); input.scrollIntoView({behavior:'smooth',block:'center'}); return input; }
  selectedTrainerClient = profile.name; trainerSummaryState.tab = 'messages'; renderTrainerAnalysis(profile.name);
  setTimeout(() => { const field = byId(trainerMessageComposerId(profile.id)); if (field) field.focus(); },0); return true;
}
let pendingTrainerClient = "";
let pendingTrainerDestination = "trainer-menu";
function trainerIsUnlocked() {
  const cloudIdentity = window.fit4lifeCloudIdentity || {}, cloudRole = window.fit4lifeCloudRole || "";
  return Boolean(cloudIdentity.id && ["owner","trainer"].includes(cloudRole));
}
function requireTrainerMutation(action) {
  if (trainerIsUnlocked()) return true;
  showToast("Trainer access is required to " + (action || "change client records"));
  return false;
}
function syncTrainerOnlyControls() {
  const programActions = byId("programProfileActions");
  if (programActions) programActions.style.display = trainerIsUnlocked() ? "flex" : "none";
  const programSave = byId("programSaveBtn");
  if (programSave) programSave.style.display = trainerIsUnlocked() ? "inline-flex" : "none";
}
function requestTrainerAccess(destination,client) {
  portalRole = "trainer";
  pendingTrainerDestination = destination || "trainer-menu";
  pendingTrainerClient = client || pendingTrainerClient || "";
  if (trainerIsUnlocked()) { finishPendingTrainerDestination(); return; }
  if (window.fit4lifeCloudIdentity && window.fit4lifeCloudIdentity.id) {
    portalRole = "client"; pendingTrainerDestination = "trainer-menu"; pendingTrainerClient = "";
    showToast("This account has client access. Only an owner-approved trainer account can open the trainer workspace.");
    if (activeClientProfile()) openClientTab("home"); else show("client-menu");
    return;
  }
  portalRole = ""; pendingTrainerDestination = "trainer-menu"; pendingTrainerClient = "";
  if (typeof window.fit4lifeCloudShowAuthMode === "function") window.fit4lifeCloudShowAuthMode("signin");
  showToast("Sign in with an approved trainer account to open the trainer workspace");
}
function openTrainerPortal() { requestTrainerAccess("trainer-menu"); }
function openTrainerHub(client) { requestTrainerAccess("trainer",client); }
function openNewClientProfile() { requestTrainerAccess("new-client-profile"); }
function finishPendingTrainerDestination() {
  const destination = pendingTrainerDestination || "trainer-menu", client = pendingTrainerClient;
  pendingTrainerDestination = "trainer-menu"; pendingTrainerClient = ""; portalRole = "trainer";
  if (destination === "trainer") { show("trainer"); renderTrainerHub(client); return; }
  if (destination === "new-client-profile") { show("trainer"); renderTrainerHub(); openInviteClientDialog(); return; }
  if (destination === "new-client") { show("trainer"); renderTrainerHub(); startNewClient(); return; }
  if (destination === "programs") { show("programs"); refreshProfileSelects(); syncTrainerOnlyControls(); return; }
  if (destination === "readiness") { show("readiness"); openReadiness(); return; }
  if (destination === "advanced") { show("advanced"); renderAdvancedStudio(); return; }
  show("trainer-menu");
}
function lockTrainerHub() {
  syncTrainerOnlyControls(); renderForms(); pendingTrainerDestination = "trainer-menu"; pendingTrainerClient = ""; portalRole = ""; show("home"); showToast("Signed out");
  if (typeof window.fit4lifeCloudSignOut === "function") window.fit4lifeCloudSignOut();
}

/* ============================================================
   SAVE WHEN THE PHONE GOES AWAY
   A client locks their phone between sets, or takes a call, or
   iOS reclaims the tab. Nothing was listening for any of that,
   so whatever was typed into weight and reps was gone.
   localStorage is synchronous, so the write lands before the
   page is discarded.
   ============================================================ */
function saveClientWorkInProgress() {
  try {
    if (typeof currentView !== "undefined" && currentView === "active-workout" && typeof activeWorkout !== "undefined" && activeWorkout) {
      stashActiveSetDraft();
      saveActiveWorkoutState();
    }
    if (typeof currentView !== "undefined" && currentView === "client-consultation"
        && typeof persistClientConsultationDraftLocal === "function") {
      persistClientConsultationDraftLocal();
    }
  } catch (_) {}
}
if (typeof document !== "undefined" && document.addEventListener) {
  document.addEventListener("visibilitychange", () => { if (document.hidden) saveClientWorkInProgress(); });
  window.addEventListener("pagehide", saveClientWorkInProgress);
}
