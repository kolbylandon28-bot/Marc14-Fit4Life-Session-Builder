/* Plain-language insights from data the app already collects: weekly check-ins (1-5,
   sleep/energy high = good, soreness/stress high = bad) and completed-workout reviews.
   Rules, not a model: every sentence traces to a threshold below and can be tested.
   Observations with a next step, never a diagnosis. */
const INSIGHT_RULES = {
  baselineCheckIns: 4,   // prior check-ins averaged for comparison
  sleepDrop: 2,          // points below that average
  sorenessHigh: 4,       // "High" on the form
  stressHigh: 4,
  energyLow: 2,
  silenceDays: 10,
  windowDays: 21,        // completion window
  minWorkouts: 3,
  strongCompletion: 0.9,
  weakCompletion: 0.5,
  difficultySessions: 4,
  easyDifficulty: 4,     // of 10
  hardDifficulty: 9,
  maxShown: 3,
};

function insightScore(item,field) {
  const value = item ? Number(item[field]) : NaN;
  return Number.isFinite(value) && value > 0 ? value : null;
}
function insightDayKey(value) {
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? "" : calendarDateKey(d);
}

/* checkins newest first: {createdAt|date, sleep, stress, soreness, energy}
   workouts: {status, scheduledDate, difficulty, completedAt}
   returns [{id, tone:"watch"|"good"|"info", trainer, client}] most urgent first */
function clientInsights(input) {
  const rules = INSIGHT_RULES, now = input && input.now ? new Date(input.now) : new Date();
  const checkins = (input && input.checkins || []).slice(), workouts = input && input.workouts || [];
  const out = [];
  const latest = checkins[0];

  if (latest) {
    const at = new Date(latest.createdAt || latest.date);
    const days = Math.floor((now - at) / 86400000);
    if (Number.isFinite(days) && days >= rules.silenceDays) out.push({ id:"silence", tone:"watch",
      trainer:"No check-in for " + days + " days. A quick message usually gets one back.",
      client:"It has been " + days + " days since your last check-in. Your coach would love an update." });

    const sleep = insightScore(latest,"sleep");
    const prior = checkins.slice(1, 1 + rules.baselineCheckIns).map((item) => insightScore(item,"sleep")).filter((v) => v != null);
    if (sleep != null && prior.length >= 2) {
      const avg = prior.reduce((a,b) => a + b, 0) / prior.length;
      if (avg - sleep >= rules.sleepDrop) out.push({ id:"sleep-drop", tone:"watch",
        trainer:"Sleep is down this week (" + sleep + "/5 against a usual " + avg.toFixed(1) + "). Worth asking before adding volume.",
        client:"Your sleep dipped this week. Rest counts as training too." });
    }

    const soreNow = insightScore(latest,"soreness"), soreBefore = insightScore(checkins[1],"soreness");
    if (soreNow != null && soreBefore != null && soreNow >= rules.sorenessHigh && soreBefore >= rules.sorenessHigh) out.push({ id:"soreness", tone:"watch",
      trainer:"Soreness has stayed high for two check-ins running. Check recovery before progressing load.",
      client:"You have reported high soreness two weeks in a row. Mention it to your coach." });

    const stress = insightScore(latest,"stress");
    if (stress != null && stress >= rules.stressHigh) out.push({ id:"stress", tone:"watch",
      trainer:"Life stress is high this week. A lighter, shorter session may land better.",
      client:"Stress is high right now. A shorter session still counts." });

    const energy = insightScore(latest,"energy");
    if (energy != null && energy <= rules.energyLow) out.push({ id:"energy", tone:"watch",
      trainer:"Energy reported low. Keep intensity honest today.",
      client:"Energy is low this week. Go by feel and tell your coach how it went." });
  } else {
    out.push({ id:"no-checkin", tone:"info", trainer:"No check-ins yet, so there is no recovery picture to read.", client:"" });
  }

  const todayKey = insightDayKey(now), since = new Date(now); since.setDate(since.getDate() - rules.windowDays);
  const sinceKey = insightDayKey(since);
  const due = workouts.filter((w) => w.scheduledDate && w.scheduledDate >= sinceKey && w.scheduledDate <= todayKey);
  if (due.length >= rules.minWorkouts) {
    const done = due.filter((w) => ["completed","reviewed"].includes(w.status)).length, rate = done / due.length;
    if (rate >= rules.strongCompletion) out.push({ id:"strong-weeks", tone:"good",
      trainer:done + " of " + due.length + " workouts done in three weeks. Consistent enough to progress.",
      client:"You have done " + done + " of " + due.length + " workouts in the last three weeks. That consistency is what drives results." });
    else if (rate < rules.weakCompletion) out.push({ id:"missed", tone:"watch",
      trainer:"Only " + done + " of " + due.length + " workouts done in three weeks. The plan may not fit the schedule.",
      client:"Fewer workouts got done lately. If the schedule is not working, tell your coach and it can change." });
  }

  const rated = workouts.filter((w) => insightScore(w,"difficulty") != null && ["completed","reviewed"].includes(w.status))
    .sort((a,b) => String(b.completedAt || b.scheduledDate || "").localeCompare(String(a.completedAt || a.scheduledDate || "")))
    .slice(0, rules.difficultySessions);
  if (rated.length >= rules.difficultySessions) {
    const avg = rated.reduce((sum,w) => sum + Number(w.difficulty), 0) / rated.length;
    if (avg <= rules.easyDifficulty) out.push({ id:"too-easy", tone:"info",
      trainer:"Last " + rated.length + " sessions rated " + avg.toFixed(1) + "/10 on average. Landing easy; room to progress.",
      client:"Your last few sessions felt manageable. Your coach may start pushing a little more." });
    else if (avg >= rules.hardDifficulty) out.push({ id:"too-hard", tone:"watch",
      trainer:"Last " + rated.length + " sessions rated " + avg.toFixed(1) + "/10 on average. Consistently near max; consider easing off.",
      client:"Sessions have felt very hard lately. Tell your coach if that is too much." });
  }

  const order = { watch:0, info:1, good:2 };
  return out.sort((a,b) => order[a.tone] - order[b.tone]);
}

/* Adapter: the only part that touches app globals. */
function clientInsightsFor(profile) {
  if (!profile) return [];
  const checkins = typeof checkInsForProfile === "function" ? checkInsForProfile(profile.id) : [];
  const assignments = typeof assignmentsForClient === "function" ? assignmentsForClient(profile.id) : [];
  const workouts = assignments.filter((a) => !a.restDay && !a.leadIn).map((a) => ({
    status: typeof assignmentStatus === "function" ? assignmentStatus(a) : a.status,
    scheduledDate: a.scheduledDate || "",
    difficulty: a.clientReview && a.clientReview.difficulty,
    completedAt: a.completedAt || (a.clientReview && a.clientReview.completedAt) || "",
  }));
  return clientInsights({ checkins, workouts });
}

function clientInsightsHtml(profile,audience) {
  const forClient = audience === "client";
  const items = clientInsightsFor(profile).filter((item) => forClient ? item.client : item.trainer).slice(0, INSIGHT_RULES.maxShown);
  if (!items.length) return "";
  const rows = items.map((item) => '<li class="insight-row ' + item.tone + '"><span class="insight-dot" aria-hidden="true"></span><span>'
    + escapeHtml(forClient ? item.client : item.trainer) + '<span class="sr-only"> (' + (item.tone === "watch" ? "worth attention" : item.tone === "good" ? "going well" : "note") + ')</span></span></li>').join("");
  return forClient
    ? '<section class="client-card wide insights-card" style="margin-top:14px"><div class="client-section-label">What we are noticing</div><ul class="insight-list">' + rows + '</ul></section>'
    : '<section class="analysis-panel insights-card"><div class="analysis-panel-head"><div><h4 class="analysis-section-title">What the data says</h4><p>Read from check-ins and workout reviews. Observations, not diagnoses.</p></div></div><ul class="insight-list">' + rows + '</ul></section>';
}
