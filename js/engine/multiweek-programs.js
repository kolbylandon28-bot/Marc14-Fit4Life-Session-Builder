/* ---------- Wave 3: multi-week programs ---------- */
let currentProgram = null;
let programAssignmentNotice = "";
let focusedProgramWeekIndex = 0;
let focusedProgramDayIndex = 0;
let loadedProgramTemplate = null;
let programCardioModes = ["any"];
const programFilters = { injuries: [], zones: [] };
const TRAINING_WEEKDAYS = [[1,"Monday"],[2,"Tuesday"],[3,"Wednesday"],[4,"Thursday"],[5,"Friday"],[6,"Saturday"],[7,"Sunday"]];
function inferredTrainingDays(profile,count) {
  const wanted = Math.max(1,Math.min(7,Number(count || profile && profile.availableDays) || 3));
  const saved = [...new Set((profile && profile.trainingDays || []).map(Number).filter((day) => day >= 1 && day <= 7))].sort((a,b) => a - b);
  const patterns = {1:[1],2:[1,4],3:[1,3,5],4:[1,2,4,5],5:[1,2,3,4,5],6:[1,2,3,4,5,6]};
  if (!saved.length) return patterns[wanted] || patterns[3];
  // Preserve explicitly selected days, but fill any missing slots when the
  // coach increases the program frequency. Returning only the old shorter
  // list can schedule several program days on top of one another.
  return [...new Set([...saved,...(patterns[wanted] || patterns[3]),1,2,3,4,5,6])].slice(0,wanted).sort((a,b) => a - b);
}
function renderProgramCardioChoices() {
  const out = byId("programCardioChips"); if (!out) return;
  out.innerHTML = multiChoiceButtonsHtml(cardioChoiceEntries(),programCardioModes,"toggleProgramCardioChoice");
}
function renderProgramSafetyChoices() {
  const out = byId("programInjuryChips"); if (!out) return;
  const chip = (key) => '<button type="button" class="chip' + (programFilters.injuries.includes(key) ? ' on' : '') + '" onclick="toggleProgramFilter(\'injuries\',\'' + key + '\',this)">' + escapeHtml(INJURY_LABELS[key] || key) + '</button>';
  const group = (title,keys) => '<div class="safety-choice-group"><b>' + title + '</b><div class="safety-choice-row">' + keys.map(chip).join('') + '</div></div>';
  const noneOn = programFilters.injuries.length ? "" : " on";
  out.innerHTML = '<button type="button" class="chip none-chip' + noneOn + '" onclick="clearProgramLimitations()">No limitations</button>'
    + group("Where is the limitation?",COMMON_BODY_LIMITATIONS)
    + group("Special considerations",COMMON_SPECIAL_LIMITATIONS);
}
function clearProgramLimitations() {
  programFilters.injuries = [];
  renderProgramSafetyChoices();
}
function toggleProgramCardioChoice(value) {
  programCardioModes = normalizeCardioPreferences(toggleMultiChoiceValue(programCardioModes,value,true));
  renderProgramCardioChoices();
  renderProgramBaselineGate();
}
function toggleProgramFilter(kind, value, button) {
  const list = programFilters[kind]; const index = list.indexOf(value);
  if (index >= 0) list.splice(index, 1); else list.push(value);
  if (button) button.classList.toggle("on", list.includes(value));
}
function paintProgramFilters() {
  document.querySelectorAll("#programInjuryChips .chip").forEach((b) => {
    if (b.classList.contains("none-chip")) { b.classList.toggle("on", programFilters.injuries.length === 0); return; }
    const match = (b.getAttribute("onclick") || "").match(/'([^']+)'\s*,this/);
    if (match) b.classList.toggle("on", programFilters.injuries.includes(match[1]));
  });
  document.querySelectorAll("#programZoneChips .chip").forEach((b) => b.classList.toggle("on", programFilters.zones.includes(b.getAttribute("onclick").match(/'([^']+)'\s*,this/)[1])));
}
function renderProgramProfileLookup() {
  const input = byId("programProfileLookup"), results = byId("programProfileLookupResults"); if (!input || !results) return [];
  const query = input.value.trim(); byId("programProfile").value = ""; results.innerHTML = "";
  if (query.length < 2) return [];
  const matches = findProfilesByLookup(query);
  if (!matches.length) { results.innerHTML = '<div class="lookup-note">No matching profile. Use the New Session lookup to send a trainer request or have an unlocked trainer create the client.</div>'; return []; }
  matches.forEach((profile) => { const button = document.createElement("button"), name = document.createElement("strong"), username = document.createElement("span"); button.type = "button"; button.className = "profile-result"; name.textContent = profile.name; username.textContent = "@" + profileUsername(profile); button.append(name, username); button.addEventListener("click", () => selectProgramProfile(profile.id)); results.appendChild(button); });
  return matches;
}
function selectProgramProfile(profileId) {
  const profile = loadProfiles().find((item) => item.id === profileId); if (!profile) return null;
  byId("programProfile").value = profile.id; byId("programProfileLookup").value = profile.name + " · @" + profileUsername(profile); byId("programProfileLookupResults").innerHTML = "";
  loadProgramProfile(); renderProgramBaselineGate(); return profile;
}
// A client's programme should match what their tier covers. availableDays is what they
// told us about their schedule; programmedDays is what the gym owes them.
function syncProgramDaysToTier(profile) {
  const select = byId("programDays"); if (!select || !profile) return 0;
  const cap = typeof programmedDaysPerWeek === "function" ? programmedDaysPerWeek(profile) : 0;
  const previous = Number(select.value) || 0;
  const max = cap || 6;
  const meta = typeof membershipTierMeta === "function" ? membershipTierMeta(profile) : null;
  select.innerHTML = Array.from({length:max},(_,index) => index + 1)
    .map((n) => '<option value="' + n + '">' + n + (n === 1 ? " day" : " days") + (cap && n === cap ? " · their plan" : "") + "</option>").join("");
  select.value = String(previous && previous <= max ? previous : (cap || Math.min(3,max)));
  const note = byId("programTierNote");
  if (note) {
    const tierCap = typeof tierProgrammedDayCap === "function" ? tierProgrammedDayCap(profile) : 0;
    note.textContent = !meta || !meta.id
      ? "No membership tier set for this client, so the full range is available."
      : !tierCap
        // Pay-as-you-go buys sessions rather than a weekly cadence, so there is nothing
        // to cap against - but the tier IS set, and saying otherwise would be wrong.
        ? meta.label + " has no weekly session count, so the full range is available."
      : cap !== tierCap
        // State a per-client override as an override, rather than attributing it to the
        // tier and telling the trainer something untrue about the plan.
        ? meta.label + " covers " + tierCap + " day" + (tierCap === 1 ? "" : "s") + " a week; this client is set to " + cap + "."
        : meta.label + " covers " + cap + " programmed day" + (cap === 1 ? "" : "s") + " a week, " + entitledSessionsPerWeek(profile) + " with a trainer.";
  }
  return cap;
}
/* Set when the trainer picks a program type themselves. Automatic selection may fill the box,
   but it must never overwrite a deliberate choice - picking "3-week return rhythm" and watching
   it snap back to starter is what made this unusable. Cleared when the client changes, because
   that is a fresh decision. Owner's call 2026-12-10: offer it, never force it. */
let programModeChosen = false;
function chooseProgramMode() { programModeChosen = true; syncProgramMode(); /* the entry buttons follow the dropdown, so they have to repaint with it */ paintProgramEntryButtons(); }

/* A length the coach picks himself must survive a mode switch. Without this, choosing six weeks
   and then switching from starter to return silently reset it to three. */
let programWeeksModeTouched = false;
function setProgramWeeksChosen() { programWeeksModeTouched = true; return syncProgramMode(true); }
function programWeeksWord(value, capital) {
  const n = programWeeksInRange(value, 3);
  const words = ["one","two","three","four","five","six","seven","eight","nine"];
  const word = (words[n - 1] || String(n)) + (n === 1 ? " week" : " weeks");
  return capital ? word.charAt(0).toUpperCase() + word.slice(1) : word;
}
function programWeeksMiddleCopy(value, what) {
  const n = programWeeksInRange(value, 3);
  if (n <= 2) return "";
  return n === 3 ? "Week 2 " + what + "." : "Weeks 2 to " + (n - 1) + " " + what + ".";
}
/* A one-week block has no last week distinct from its first, and so no transition review - saying
   otherwise would promise a review the engine does not schedule. Joining the sentences through
   programWeeksNote also keeps an empty middle from leaving a double space. */
function programWeeksLastCopy(value, what) {
  return programWeeksInRange(value, 3) <= 1 ? "" : "The last week " + what + ".";
}
function programWeeksNote(title, parts) {
  return "<b>" + title + "</b>" + parts.filter(Boolean).join(" ");
}
function syncProgramMode(preserveDays) {
  const mode = byId("programMode") && byId("programMode").value || "starter", weeks = byId("programWeeks"), days = byId("programDays"), note = byId("programModeNote");
  if (!weeks) return mode;
  /* The length select used to be pinned to 3 and DISABLED in both of these modes. His call
     2026-12-11: any length from one to nine, in every mode. Three is still the suggestion, so a
     mode switch lands there, but it is now a default rather than a cage. */
  if (mode === "starter") {
    weeks.disabled = false; if (!programWeeksModeTouched) weeks.value = "3";
    if (!preserveDays && days) {
      // The tier cap may not include 2, in which case forcing it blanks the select and
      // setup.days becomes 0 further down.
      const hasTwo = days.querySelector('option[value="2"]');
      days.value = hasTwo ? "2" : (days.options.length ? days.options[days.options.length - 1].value : "1");
    }
    if (note) note.innerHTML = programWeeksNote("Starter rhythm \u00b7 recommended for new clients", [
      "Two recognizable workouts repeat for " + programWeeksWord(weeks.value) + ".",
      "Week 1 learns the plan and carries a client review.",
      programWeeksMiddleCopy(weeks.value,"add a working set and then tighten the effort, never swapping the exercise menu"),
      programWeeksLastCopy(weeks.value,"builds confidence and carries a transition review"),
    ]);
  } else if (mode === "return") {
    /* Three weeks suggested like the starter, but his days stay his own - a returning lifter who
       trained five days is not put on two. */
    weeks.disabled = false; if (!programWeeksModeTouched) weeks.value = "3";
    if (note) note.innerHTML = programWeeksNote("Return rhythm \u00b7 trained before, been away", [
      programWeeksWord(weeks.value,true) + " to re-establish loads, not to learn the movements.",
      "Week 1 measures where the strength actually is and carries a review.",
      programWeeksMiddleCopy(weeks.value,"rebuild the volume first, then close the gap on the old loads"),
      programWeeksLastCopy(weeks.value,"makes it repeatable, with a review before any progressive block"),
    ]);
  } else {
    weeks.disabled = false; if (!programWeeksModeTouched && weeks.value === "3") weeks.value = "8";
    if (note) note.innerHTML = "<b>Ongoing progressive program</b>" + programWeeksWord(weeks.value,true) + ". Primary compounds remain consistent through four-week phases, accessories can rotate every two weeks, and every fourth week includes a formal coach review and fatigue reduction.";
  }
  /* the entry buttons follow the type, so they settle before anyone sees them */
  paintProgramEntryButtons();
  return mode;
}
function loadProgramProfile() {
  const profile = loadProfiles().find((p) => p.id === byId("programProfile").value);
  if (!profile) return;
  programModeChosen = false; programWeeksModeTouched = false;
  const existingProgram = savedProgramFor(profile), mode = existingProgram && existingProgram.setup && existingProgram.setup.programMode || (Number(profile.experience) === 1 ? "starter" : "progressive");
  byId("programClient").value = profile.name; byId("programGoal").value = profile.goals[0] || "general";
  byId("programSecondaryGoal").value = profile.goals[1] || ""; byId("programExp").value = profile.experience;
  byId("programStyle").value = profile.trainingStyle || "auto"; programCardioModes = normalizeCardioPreferences(profile.cardioModes || profile.cardioMode); renderProgramCardioChoices();
  byId("programAge").value = profile.age; byId("programMinutes").value = profile.minutes && profile.minutes !== sessionMinutesForProfile(profile) ? profile.minutes : "";
  /* A new client is a fresh decision; within one client the trainer's pick stands. */
  if (!programModeChosen) byId("programMode").value = mode;
  const tierCap = syncProgramDaysToTier(profile);
  const requestedDays = existingProgram && existingProgram.setup && existingProgram.setup.days
    || (mode === "starter" ? 2 : tierCap || profile.availableDays || 3);
  const appliedDays = tierCap ? Math.min(requestedDays,tierCap) : requestedDays;
  byId("programDays").value = String(appliedDays);
  // Reducing a saved programme to fit a changed tier is a real change to the client's
  // week, so it is stated rather than applied quietly.
  if (appliedDays < requestedDays) {
    showToast("Their saved programme was " + requestedDays + " days; their current plan covers " + appliedDays + ".");
  }
  /* A saved programme's length is this client's actual programme, so it is restored in EVERY mode
     and marked as chosen - otherwise the mode sync would reset a six-week starter to three. Only
     progressive restored it before, because starter and return could not be anything but three. */
  const savedWeeks = existingProgram && existingProgram.setup && Number(existingProgram.setup.weeks);
  if (savedWeeks) { byId("programWeeks").value = String(programWeeksInRange(savedWeeks,3)); programWeeksModeTouched = true; }
  else if (mode === "progressive") byId("programWeeks").value = "8";
  syncProgramMode(true);
  programFilters.injuries = [...(profile.injuries || [])]; programFilters.zones = [...(profile.zones || [])];
  paintProgramFilters();
  const safety = document.querySelector(".program-safety-section");
  /* Open when equipment is MISSING too, not only when it is set - the empty case is the one
     that silently hands over a full gym, so it is the one that has to be seen. */
  if (safety) safety.open = Boolean(programFilters.injuries.length || !programFilters.zones.length);
  renderProgramBaselineGate();
  paintProgramEntryButtons();
  showToast("Loaded " + profile.name + " into the program builder");
}
function programSplit(days) {
  const splits = {
    /* Empty targets made balanceScore return 0 for every candidate, so nothing steered the
       selection and a "Full body" day could finish with no chest, back or arms at all. */
    1: [{ name: "Full body", muscles: ["chest", "back", "frontdelt", "sidedelt", "quads", "glutes", "hamstrings"] }],
    2: [{ name: "Full body A", muscles: ["chest", "back", "quads", "glutes", "frontdelt", "sidedelt"] },
        { name: "Full body B", muscles: ["back", "chest", "hamstrings", "glutes", "biceps", "triceps"] }],
    3: [{ name: "Push", muscles: ["chest", "frontdelt", "sidedelt", "triceps"] }, { name: "Pull", muscles: ["back", "reardelt", "biceps"] }, { name: "Legs", muscles: ["quads", "glutes", "hamstrings", "calves"] }],
    4: [{ name: "Upper push", muscles: ["chest", "frontdelt", "sidedelt", "triceps"] }, { name: "Lower · squat", muscles: ["quads", "glutes"] }, { name: "Upper pull", muscles: ["back", "reardelt", "biceps"] }, { name: "Lower · hinge", muscles: ["hamstrings", "glutes"] }],
    5: [{ name: "Push", muscles: ["chest", "frontdelt", "sidedelt", "triceps"] }, { name: "Pull", muscles: ["back", "reardelt", "biceps"] }, { name: "Legs", muscles: ["quads", "glutes", "hamstrings", "calves"] }, { name: "Upper", muscles: ["chest", "back", "frontdelt", "sidedelt"] }, { name: "Posterior", muscles: ["hamstrings", "glutes", "back"] }],
    6: [{ name: "Push A", muscles: ["chest", "frontdelt", "sidedelt", "triceps"] }, { name: "Pull A", muscles: ["back", "reardelt", "biceps"] }, { name: "Legs A", muscles: ["quads", "glutes"] }, { name: "Push B", muscles: ["frontdelt", "sidedelt", "chest", "triceps"] }, { name: "Pull B", muscles: ["back", "reardelt", "biceps"] }, { name: "Legs B", muscles: ["hamstrings", "glutes", "calves"] }]
  };
  return splits[days] || splits[3];
}
function focusProgramSplit(split, focus) {
  const copy = split.map((d) => ({ name: d.name, muscles: [...d.muscles] }));
  if (!focus) return copy;
  let index = copy.findIndex((d) => d.muscles.includes(focus));
  if (index < 0) {
    const lower = ["quads", "hamstrings", "glutes", "calves"].includes(focus);
    index = copy.findIndex((d) => d.muscles.some((m) => lower === ["quads", "hamstrings", "glutes", "calves"].includes(m)));
  }
  if (index < 0) index = 0;
  if (!copy[index].muscles.includes(focus)) copy[index].muscles.push(focus);
  copy[index].name += " · " + (MUSCLE_LABELS[focus] || focus) + " emphasis";
  return copy;
}
function routeProgramSplit(setup) {
  const route = resolvedTrainingRoute(setup);
  if (route === "cardio") {
    const cardioDays = {
      1:[{name:"Aerobic base + movement",optionIndex:0}],
      2:[{name:"Aerobic base",optionIndex:0},{name:"Intervals",optionIndex:2}],
      3:[{name:"Aerobic base",optionIndex:0},{name:"Tempo",optionIndex:1},{name:"Intervals",optionIndex:2}],
      4:[{name:"Aerobic base",optionIndex:0},{name:"Intervals",optionIndex:2},{name:"Easy aerobic",optionIndex:0},{name:"Tempo",optionIndex:1}],
      5:[{name:"Aerobic base",optionIndex:0},{name:"Intervals",optionIndex:2},{name:"Easy aerobic",optionIndex:0},{name:"Tempo",optionIndex:1},{name:"Long aerobic",optionIndex:0}],
      6:[{name:"Aerobic base",optionIndex:0},{name:"Intervals",optionIndex:2},{name:"Easy aerobic",optionIndex:0},{name:"Tempo",optionIndex:1},{name:"Long aerobic",optionIndex:0},{name:"Recovery spin",optionIndex:0}],
    };
    return (cardioDays[setup.days] || cardioDays[3]).map((day) => ({ ...day, muscles:[] }));
  }
  if (["recovery","mobility"].includes(route)) {
    const names = ["Easy aerobic reset","Mobility reset","Light movement practice","Mobility & trunk","Easy recovery"];
    return Array.from({length:setup.days},(_,index) => ({ name:names[index] || "Recovery", muscles:[], optionIndex:index % 3 }));
  }
  return focusProgramSplit(programSplit(setup.days),setup.focus);
}
function programPhase(week) {
  const cycle = Math.floor((week - 1) / 4) + 1;
  const slot = (week - 1) % 4;
  if (slot === 0) return { name: cycle === 1 ? "Foundation" : "Rebuild", setDelta: -1, rirShift: 1, rpe: "RPE 6–7", directive: "Own technique and establish repeatable loads. Finish every set with 3–4 reps in reserve." };
  if (slot === 1) return { name: "Build", setDelta: 0, rirShift: 0, rpe: "RPE 7–8", directive: "Use the same movements and add 2.5–5% when every rep is clean." };
  if (slot === 2) return { name: "Overload", setDelta: 1, rirShift: -1, rpe: "RPE 8–9", directive: "Peak the cycle: add one working set where shown, but stop before technique breaks." };
  return { name: "Deload", reviewTitle:"Formal Review + Deload", setDelta: -2, rirShift: 2, rpe: "RPE 5–6", directive: "Reduce load 10–15%, review the full four-week block with the coach, and decide whether to continue, deload again, change emphasis, or rebuild.", deload: true, reviewRequired:true };
}
/* These two were shaped for exactly three weeks: week 1, week 2, and "anything else" - which
   meant the completion week with its transition review. At any other length that broke. A nine-week
   starter fired the "Starter program transition" review seven times, and a one-week block opened on
   the completion week it had not earned.
   Now the block knows its own length: the first week learns, the LAST week completes, and the weeks
   between repeat the middle. `weeks` defaults to 3, so the three-week case is unchanged to the
   byte, and the week === 1 test comes before the last-week test so a one-week block is a learning
   week rather than a completion. */
/* His call 2026-12-11: the middle weeks of a long block CLIMB, they do not repeat. Three doses
   are spread evenly across however many middle weeks there are: hold, add a working set, then
   tighten the effort. Volume before intensity, never both in one week, and never past the last
   week's own target. At one middle week only the first rung is reached, which is why a
   three-week block is unchanged to the byte. */
function programMiddleRung(week, total, rungs) {
  const middles = Math.max(1, Number(total) - 2), step = Math.max(0, Number(week) - 2);
  const rung = rungs[Math.min(rungs.length - 1, Math.floor(step * rungs.length / middles))];
  return { ...rung, rirTarget:[...rung.rirTarget] };
}
const STARTER_MIDDLE_RUNGS = [
  { name:"Repeat with confidence", setDelta:0, rirTarget:[3,3],
    directive:"Repeat the same workouts. Add only the smallest load or one clean rep when last week felt controlled\u2014never change both at once." },
  { name:"Add a working set", setDelta:1, rirTarget:[3,3],
    directive:"Same exercises and the same effort, with one more working set where it is shown. More practice at a weight you already own is the cheapest progress there is." },
  { name:"Tighten the effort", setDelta:1, rirTarget:[2,3],
    directive:"Hold the set count and finish each set one rep closer to the limit. Still never to failure - stop while the last rep looks like the first." },
];
const RETURN_MIDDLE_RUNGS = [
  { name:"Rebuild", setDelta:0, rirTarget:[2,3],
    directive:"Same movements. Add 2.5-5% only where every rep last week was clean. Chasing an old number is how the back goes." },
  { name:"Rebuild the volume", setDelta:1, rirTarget:[2,3],
    directive:"Loads hold where they are and one working set goes on. The tissue needs the work more than it needs the weight right now." },
  { name:"Close the gap", setDelta:1, rirTarget:[2,2],
    directive:"Now move the loads up where the reps have been clean two weeks running. One rep in reserve, not none - the old number is not worth the setback." },
];
function starterProgramPhase(week, weeks) {
  const total = Math.max(1, Number(weeks) || 3);
  if (week === 1) return {
    name:"Learn the rhythm",
    setDelta:-1,
    rirTarget:[3,4], reserve:true, note:"",
    directive:"Learn the exercise order, establish comfortable starting loads, and finish every set knowing you could repeat the movement cleanly.",
    reviewRequired:true,
    reviewType:"starter_week_1",
    reviewTitle:"Week 1 client review",
    reviewPrompt:"Ask about workout difficulty, exercise clarity, session length, soreness, pain, confidence, and schedule fit before Week 2.",
  };
  if (week < total) return { ...programMiddleRung(week, total, STARTER_MIDDLE_RUNGS), reserve:true, note:"" };
  return {
    name:"Own the routine",
    setDelta:0,
    rirTarget:[2,3], reserve:true, note:"",
    directive:"Keep the same exercise menu and show more control, smoother setup, and consistent effort. This is practice with progression, not a max-out week.",
    reviewRequired:true,
    reviewType:"starter_completion",
    reviewTitle:"Starter program transition",
    reviewPrompt:"Review adherence, confidence, pain, preferred exercises, and goal fit before moving into the next coach-approved phase.",
  };
}
/* Starter teaches a rhythm to someone who has never had one. Return is the opposite problem:
   he knows every movement and has lost the loads, so the caution goes on WEIGHT, not technique.
   Teaching him the exercise order would insult him and he would ignore the whole plan. */
function returnProgramPhase(week, weeks) {
  const total = Math.max(1, Number(weeks) || 3);
  if (week === 1) return {
    name:"Find today's numbers",
    setDelta:-1,
    rirTarget:[3,4], reserve:true, note:"",
    directive:"Work from where you are now, not where you were. Every set ends with reps to spare - this week measures, it does not test.",
    reviewRequired:true,
    reviewType:"return_week_1",
    reviewTitle:"Week 1 return review",
    reviewPrompt:"Ask what felt rusty rather than hard, where the old niggles spoke up, how the loads compared to memory, and whether the week fit the schedule.",
  };
  if (week < total) return { ...programMiddleRung(week, total, RETURN_MIDDLE_RUNGS), reserve:true, note:"" };
  return {
    name:"Consolidate",
    setDelta:0,
    rirTarget:[2,2], reserve:true, note:"",
    directive:"Hold these loads and make them repeatable. The next block is where it climbs; this week earns the right to it.",
    reviewRequired:true,
    reviewType:"return_completion",
    reviewTitle:"Return to progressive",
    reviewPrompt:"Review honest effort, any pain, which lifts are back and which are not, before moving into a progressive block.",
  };
}
function adjustSetCount(value, delta) {
  const n = parseInt(value, 10);
  if (!Number.isFinite(n)) return value;
  /* The old floor of 1 let the age adjustment and a deload compound down to a single
     working set, which is below the maintenance dose in the minimal-dose literature.
     The floor is Math.min(n,2), not a flat 2, so a block that genuinely runs one set
     - a continuous aerobic piece - is not inflated to two. */
  return String(Math.max(Math.min(n, 2), n + delta));
}
/* One prescription, one transform. The block's own rx and each exercise's rx go through this,
   so a prescription the coach set by hand is progressed on its own terms instead of being
   replaced by the block's. */
function progressRx(rx, phase, context) {
  if (!rx) return rx;
  const out = { ...rx };
  if (context.adjustable) out.sets = adjustSetCount(out.sets, phase.setDelta);
  if (context.cardioBlock) {
    if (context.cardioArchitecture === "aerobic") {
      out.sets = "1";
      const duration = parseInt(out.reps, 10);
      if (Number.isFinite(duration)) out.reps = Math.max(10, Math.round(duration * (phase.deload ? .7 : phase.setDelta > 0 ? 1.12 : 1))) + " min continuous";
    } else out.sets = adjustSetCount(out.sets, phase.setDelta);
    /* These four states were written as display strings, and nulling the number to
       protect them threw away the only value anything downstream can read. Same
       four intensities, as numbers. */
    const cardioEffort = phase.deload ? { rir:[5,7], note:"intentionally easy" }
      : context.cardioArchitecture === "intervals" ? { rir:[1,2], note:"preserve output" }
      : context.cardioArchitecture === "tempo" ? { rir:[2,3], note:"controlled hard" }
      : { rir:[4,6], note:"conversational" };
    return Object.assign(out, withEffortText({ ...out, ...cardioEffort, reserve:false }));
  }
  /* mixed and recovery routes manage their own conditioning dose. Nothing to shift. */
  if (context.routeManagedCardio) return out;
  /* Shift, do not overwrite. The old line assigned one phase string to every
     block, so an Overload week prescribed the warm-up at RPE 8-9 alongside the
     top set. Shifting keeps each block's own distance from failure. */
  /* An explicit rirTarget wins over a delta. The Starter and Return phases carry one
     because their weeks are absolute positions, not nudges off an unknown base. */
  return Object.assign(out, Array.isArray(phase.rirTarget)
    ? setEffortTarget(out, phase.rirTarget, phase.note)
    : shiftEffort(out, phase.rirShift));
}
function progressSession(base, phase) {
  const session = JSON.parse(JSON.stringify(base));
  const route = resolvedTrainingRoute(session.spec || {}), cardioArchitecture = session.optionArchitecture && session.optionArchitecture.id;
  session.blocks = session.blocks.filter((b) => !phase.deload || !["finisher", "plyo", "power"].includes(b.key));
  session.blocks.forEach((block) => {
    const routeManagedCardio = block.key === "conditioning" && ["cardio","mixed","recovery"].includes(route);
    const context = {
      routeManagedCardio, cardioArchitecture,
      cardioBlock: route === "cardio" && block.key === "conditioning",
      adjustable: !["warmup", "mobility", "primer"].includes(block.key) && !routeManagedCardio,
    };
    const inherited = { ...(block.rx || {}) };
    block.rx = progressRx(block.rx, phase, context);
    if (phase.deload && block.items.length > 2) block.items = block.items.slice(0, Math.max(2, block.items.length - 1));
    /* An exercise still carrying the block's prescription keeps inheriting it. One the coach set
       by hand gets the same progression applied to its own numbers - the old line overwrote it
       with the block's, so a progressed week silently undid every per-exercise edit. */
    block.items.forEach((ex) => {
      ex.rx = !ex.rx || sameRx(ex.rx, inherited) ? { ...block.rx } : progressRx(ex.rx, phase, context);
    });
    /* The old line rebuilt every block as straight sets, which threw away the supersets the
       builder pairs in session-engine.js and every pairing the coach made by hand. */
    preserveBlockGroups(block);
  });
  session.prescription.sets = adjustSetCount(session.prescription.sets, phase.setDelta);
  Object.assign(session.prescription, Array.isArray(phase.rirTarget)
    ? setEffortTarget(session.prescription, phase.rirTarget, phase.note)
    : shiftEffort(session.prescription, phase.rirShift));
  return session;
}
function rotateProgramAccessories(session,week,seed) {
  const rotationRound = Math.floor((week - 1) / PROGRAMMING_POLICY.accessoryRotationWeeks); if (rotationRound < 1) return session;
  const rotatable = new Set(["accessory","iso","circuit","core","finisher"]), used = new Set(session.blocks.flatMap((block) => block.items.map((exercise) => exercise.name)));
  session.blocks.forEach((block,bi) => {
    if (!rotatable.has(block.key)) return;
    block.items.forEach((exercise,ei) => {
      /* Section 12: a lift the coach locked stays put, even through a rotation round. */
      if (exercise && exercise.locked) return;
      const pool = eligible(session.spec,session.spec.age).filter((candidate) => candidate.name !== exercise.name && !used.has(candidate.name) && candidate.pattern === exercise.pattern && (block.key === "finisher" ? candidate.finisher === true : candidate.finisher !== true));
      if (!pool.length) return;
      const ranked = biasSort(pool,session.spec.muscles || [],makeRng(seed + rotationRound * 1009 + bi * 97 + ei * 17),experienceKey(session.spec),emphasisOf(block.items)), chosen = ranked[0];
      used.delete(exercise.name); used.add(chosen.name); replaceExercise(block,ei,chosen);
    });
  });
  enrichSessionMetadata(session); session.accessoryRotation = { cadenceWeeks:PROGRAMMING_POLICY.accessoryRotationWeeks, round:rotationRound, note:"Accessories rotated while primary compound benchmarks remained stable." }; return session;
}
function programPhaseForSetup(setup, week) {
  const total = programWeeksInRange(setup.weeks, 3);
  const phase = setup.programMode === "starter" ? starterProgramPhase(week, total)
    : setup.programMode === "return" ? returnProgramPhase(week, total)
    : programPhase(week), route = resolvedTrainingRoute(setup);
  const starter = setup.programMode === "starter";
  if (route === "cardio") {
    const directives = { Foundation:"Establish a repeatable pace and finish with room to continue.", Rebuild:"Re-establish smooth pacing before adding work again.", Build:"Add a small amount of time or one repeat only when the previous pace stayed even.", Overload:"Use the longest planned aerobic duration or one extra quality repeat—never both at once.", Deload:"Reduce cardio duration about 25–30% and keep the entire session conversational." };
    phase.directive = starter ? phase.directive + " Keep the cardio machine and session format familiar so pacing—not novelty—is the skill being practiced." : directives[phase.name] || phase.directive;
  } else if (["recovery","mobility"].includes(route)) {
    const recoveryDirective = phase.deload ? "Keep the week restorative: easy breathing, comfortable range, and no fatigue target." : "Progress control and comfortable range before adding duration or load.";
    phase.directive = starter ? phase.directive + " " + recoveryDirective : recoveryDirective;
  }
  return phase;
}
function calibrationProtocolFor(domain,exercise) {
  const bodyweight = exercise && exercise.zone === "bodyweight", cardio = domain === "conditioning";
  if (domain === "strength") return {sets:"3",reps:"5–8",rest:"90–120 sec",tempo:"Controlled",rir:[3,4], reserve:true, note:"",instruction:"Use a familiar, pain-free load. This is not a max test."};
  if (domain === "volume") return {sets:"2",reps:"8–12",rest:"60–90 sec",tempo:"Controlled",rir:[3,4], reserve:false, note:"stop before form changes",instruction:"Record a repeatable working load and how the second set feels."};
  if (cardio) return {sets:"1",reps:"8–12 min",rest:"As needed",tempo:"Even pace",rir:[4,5], reserve:false, note:"able to speak in short sentences",instruction:"Use a familiar available machine and record the pace, level, distance, or minutes in the note."};
  if (domain === "power") return {sets:"3",reps:"3–5 crisp reps",rest:"75–120 sec",tempo:"Fast with control",rir:[3,4], reserve:false, note:"stop before speed drops",instruction:"Use low fatigue. Quality and landing/control matter more than output."};
  if (domain === "recovery") return {sets:"2",reps:"6–8 each side or 30 sec",rest:"30–45 sec",tempo:"Slow and comfortable",rir:[6,7], reserve:false, note:"easy throughout",instruction:"Record comfortable range and confidence; no stretching through pain."};
  return {sets:"2",reps:bodyweight ? "6–10 controlled reps" : "6–8",rest:"60 sec",tempo:"Controlled",rir:[4,5], reserve:false, note:"",instruction:"Use the largest pain-free range you can control confidently."};
}
function baselineCandidateForDomain(session,domain) {
  const blocks = session && session.blocks || [], ordered = {
    movement:["strength","secondary","accessory","core","primer","mobility"],
    strength:["strength","secondary"],
    volume:["accessory","secondary","strength","iso"],
    conditioning:["conditioning"],
    power:["power","plyo","strength"],
    recovery:["mobility","primer","core"],
  }[domain] || [];
  for (const key of ordered) {
    const block = blocks.find((item) => item.key === key && item.items && item.items.length); if (!block) continue;
    const exercise = block.items.find((item) => domain !== "movement" || ["squat","hinge","lunge","h_push","v_push","h_pull","v_pull","carry","core","mobility"].includes(item.pattern)); if (exercise) return {block,exercise};
  }
  return null;
}
function baselineLibraryCandidate(spec,domain,used) {
  const pool = eligibleFor(spec).filter((exercise) => !used.has(exercise.name) && exercise.finisher !== true);
  const test = {
    movement:(exercise) => ["squat","hinge","lunge","h_push","v_push","h_pull","v_pull","carry","core","mobility"].includes(exercise.pattern) && Number(exercise.exp || 1) <= Math.min(2,experienceKey(spec)),
    strength:(exercise) => isPrimaryAnchor(exercise),
    volume:(exercise) => ["squat","hinge","lunge","h_push","v_push","h_pull","v_pull"].includes(exercise.pattern),
    conditioning:(exercise) => exercise.pattern === "conditioning" || exercise.region === "cardio",
    power:(exercise) => ["plyo","olympic"].includes(exercise.pattern),
    recovery:(exercise) => exercise.pattern === "mobility" || exercise.region === "mobility",
  }[domain];
  return pool.find(test || (() => true)) || null;
}
function attachCalibrationDomain(session,domain,planId,sessionNumber) {
  const used = new Set((session.blocks || []).flatMap((block) => (block.items || []).map((exercise) => exercise.name))), existing = baselineCandidateForDomain(session,domain); let block = existing && existing.block, exercise = existing && existing.exercise;
  if (!exercise) {
    const candidate = baselineLibraryCandidate(session.spec,domain,used); if (!candidate) return false;
    const key = domain === "conditioning" ? "conditioning" : domain === "power" ? "power" : domain === "recovery" ? "mobility" : domain === "strength" ? "strength" : "accessory";
    block = (session.blocks || []).find((item) => item.key === key);
    if (!block) { const rx = calibrationProtocolFor(domain,candidate); block = {key,title:(BASELINE_DOMAIN_LABELS[domain] || domain) + " calibration",items:[],groups:[],rx:{...rx}}; session.blocks.push(block); }
    exercise = JSON.parse(JSON.stringify(candidate)); block.items.push(exercise); block.groups = (block.items || []).map((item) => ({type:"straight",items:[item]}));
  }
  const domains = Array.isArray(exercise.baselineDomains) ? exercise.baselineDomains : [];
  if (!domains.includes(domain)) domains.push(domain);
  const protocol = calibrationProtocolFor(domain,exercise); exercise.baselineDomains = domains; exercise.baselinePlanId = planId; exercise.baselineSessionNumber = sessionNumber; exercise.baselineRequired = true; exercise.baselineProtocol = protocol.instruction; exercise.rx = {...(exercise.rx || block.rx || {}),sets:protocol.sets,reps:protocol.reps,rest:protocol.rest,tempo:protocol.tempo,rpe:protocol.rpe};
  return true;
}
// Calibration is delivered one workout at a time. Rather than pre-scheduling a
// multi-day block, the client's outstanding baseline domains are attached to the
// next workout a coach builds, until every required domain has usable evidence.
function nextCalibrationDomains(profile,limit) {
  if (!profile) return [];
  const state = baselineStateForProfile(profile);
  if (state.status === "established" && !state.goalChanged) return [];
  const missing = Array.isArray(state.missing) ? state.missing : [];
  return missing.slice(0,Math.max(1,Number(limit) || 1));
}
function calibrationPlanIdFor(profile) {
  return profile && profile.baseline && profile.baseline.planId || "baseline-" + (profile && profile.id || "client");
}
// Accounts created before calibration became a single workout still carry days 2+
// from an old pre-scheduled block. No coach screen ever surfaced those rows, so the
// client saw a workout they could never start and the trainer saw nothing at all.
// They are cancelled rather than deleted, so the history of what happened survives.
function cleanupLegacyCalibrationAssignments() {
  let assignments = [];
  try { assignments = loadAssignedWorkouts() || []; } catch (error) { return 0; }
  if (!assignments.length) return 0;
  let programs = [];
  try { programs = loadSavedPrograms() || []; } catch (error) { return 0; }
  const calibrationProgramIds = new Set(programs.filter((program) => program && program.calibration && program.id).map((program) => program.id));
  if (!calibrationProgramIds.size) return 0;
  let cleaned = 0;
  assignments.forEach((item) => {
    if (!item || !calibrationProgramIds.has(item.programId) || Number(item.programDay) <= 1) return;
    if ((item.status || "assigned") !== "assigned") return;
    item.status = "cancelled";
    item.cancelledAt = new Date().toISOString();
    item.cancelledReason = "Calibration now runs one workout at a time. This pre-scheduled day was retired automatically.";
    cleaned++;
  });
  if (!cleaned) return 0;
  try { writeAssignedWorkouts(assignments); } catch (error) { return 0; }
  try { showToast(cleaned + " leftover calibration day" + (cleaned === 1 ? "" : "s") + " retired · calibration now runs one workout at a time"); } catch (error) {}
  return cleaned;
}
// Attaches the next outstanding baseline anchor to an ordinary generated workout so
// a coach never has to remember which measure is still missing. Sessions built by
// the calibration generator already carry their anchors and are left alone.
function applyPendingCalibrationAnchors(session) {
  if (!session || !session.spec || session.spec.baselineMode) return session;
  const spec = session.spec, profiles = loadProfiles();
  const profile = profiles.find((item) => item.id === spec.profileId) || profiles.find((item) => clientMatches(item.name,spec.client));
  if (!profile) return session;
  const domains = nextCalibrationDomains(profile,1);
  if (!domains.length) return session;
  const planId = calibrationPlanIdFor(profile), attached = domains.filter((domain) => attachCalibrationDomain(session,domain,planId,null));
  if (!attached.length) return session;
  session.calibration = {...(session.calibration || {}),planId,domains:attached,autoAttached:true,goalSpecific:true};
  return session;
}
function calibrationDomainSchedule(required,sessionCount) {
  if (sessionCount <= 1) return [required];
  const first = required.filter((domain) => ["movement","strength","power"].includes(domain)), second = required.filter((domain) => !first.includes(domain));
  if (!first.length && second.length) first.push(second.shift());
  if (!second.length && first.length > 1) second.push(first.pop());
  return [first,second].filter((domains) => domains.length);
}
const MAJOR_CALIBRATION_LIFTS = {
  h_push:["Barbell bench press","Dumbbell bench press","Machine chest press"],
  squat:["Barbell back squat","Barbell front squat","Goblet squat","Box squat"],
  hinge:["Trap bar deadlift","Conventional deadlift","Kettlebell deadlift"],
};
function markMajorCalibrationExercise(exercise,planId,sessionNumber,label) {
  const protocol = calibrationProtocolFor("strength",exercise), domains = Array.isArray(exercise.baselineDomains) ? [...exercise.baselineDomains] : [];
  if (!domains.includes("strength")) domains.push("strength");
  exercise.baselineDomains = domains; exercise.baselinePlanId = planId; exercise.baselineSessionNumber = sessionNumber;
  exercise.baselineRequired = true; exercise.baselineMeasure = "major_lift"; exercise.baselineMeasureLabel = label;
  exercise.baselineProtocol = "Major-lift calibration: use clean submaximal work, never a true max. Stop or modify if pain changes the movement.";
  exercise.rx = {...(exercise.rx || {}),sets:protocol.sets,reps:protocol.reps,rest:protocol.rest,tempo:protocol.tempo,rpe:protocol.rpe};
}
function ensureMajorCalibrationAnchor(day,pattern,planId,sessionNumber) {
  const session = day && day.session; if (!session) return false;
  const safe = eligibleFor(session.spec), names = MAJOR_CALIBRATION_LIFTS[pattern] || [], candidate = names.map((name) => safe.find((exercise) => exercise.name === name)).find(Boolean);
  if (!candidate) return false;
  let block = (session.blocks || []).find((item) => item.key === "strength");
  if (!block) { block = {key:"strength",title:"Primary lift",items:[],groups:[],rx:{...calibrationProtocolFor("strength",candidate)}}; session.blocks.push(block); }
  let exercise = (block.items || []).find((item) => item.name === candidate.name);
  if (!exercise) {
    const replaceIndex = (block.items || []).findIndex((item) => item.pattern === pattern);
    if (replaceIndex >= 0) {
      const prior = block.items[replaceIndex], retained = {baselineDomains:prior.baselineDomains,baselineRequired:prior.baselineRequired,baselinePlanId:prior.baselinePlanId,baselineSessionNumber:prior.baselineSessionNumber};
      exercise = {...candidate,...Object.fromEntries(Object.entries(retained).filter(([,value]) => value != null))}; block.items[replaceIndex] = exercise;
    } else { exercise = {...candidate}; block.items.push(exercise); }
  }
  markMajorCalibrationExercise(exercise,planId,sessionNumber,(pattern === "h_push" ? "Bench press" : pattern === "squat" ? "Squat" : "Deadlift") + " anchor");
  rebuildBlockGroups(block); normalizeSessionBlockOrder(session); return true;
}
function attachMajorLiftCalibration(days,setup,planId,limit) {
  if (!(setup.goals || []).includes("strength") || !(days || []).length) return 0;
  const anchors = [
    {pattern:"h_push",match:(day) => /push|upper|full body/i.test(day.name) || (day.session.spec.muscles || []).includes("chest")},
    {pattern:"squat",match:(day) => /leg|lower|full body/i.test(day.name) || (day.session.spec.muscles || []).includes("quads")},
    {pattern:"hinge",match:(day) => /pull|posterior|leg|lower|full body/i.test(day.name) || (day.session.spec.muscles || []).some((muscle) => ["hamstrings","glutes","back"].includes(muscle))},
  ];
  let count = 0, usedDays = new Set();
  anchors.forEach((anchor) => {
    if (limit && count >= limit) return;
    let index = days.findIndex((day,dayIndex) => !usedDays.has(dayIndex) && anchor.match(day));
    if (index < 0) index = days.findIndex((day,dayIndex) => !usedDays.has(dayIndex));
    /* A client may train only once or twice. Once every evidence day has an
       anchor, keep the additional major lift inside the best matching useful
       workout instead of consuming another visit just for testing. */
    if (index < 0) index = days.findIndex((day) => anchor.match(day));
    if (index < 0 && days.length) index = 0;
    if (index >= 0 && ensureMajorCalibrationAnchor(days[index],anchor.pattern,planId,index + 1)) { usedDays.add(index); count += 1; }
  });
  return count;
}
function programSetupSnapshot(selectedProfile) {
  const cardioModes = normalizeCardioPreferences(programCardioModes), programMode = syncProgramMode(true);
  const setup = {client:byId("programClient").value.trim() || selectedProfile && selectedProfile.name || "Client",goal:byId("programGoal").value,secondaryGoal:byId("programSecondaryGoal").value,experience:Number(byId("programExp").value) || 1,age:Math.max(18,Math.min(90,Math.round(numberFrom("programAge",30)))),days:Number(byId("programDays").value),weeks:programMode === "starter" ? 3 : Number(byId("programWeeks").value),programMode,starter:programMode === "starter",minutes:Number(byId("programMinutes").value),focus:byId("programFocus").value,trainingStyle:byId("programStyle").value || "auto",cardioMode:cardioModes[0],cardioModes,injuries:[...programFilters.injuries],zones:programZonesForBuild(selectedProfile),profileId:selectedProfile && selectedProfile.id || "",trainingPhase:selectedProfile && selectedProfile.trainingPhase || "general",phaseStartedAt:selectedProfile && selectedProfile.phaseStartedAt || "",availableDays:selectedProfile && selectedProfile.availableDays || Number(byId("programDays").value),sport:selectedProfile && selectedProfile.sport || "",sportSchedule:selectedProfile && selectedProfile.sportSchedule || "",competitionDate:selectedProfile && selectedProfile.competitionDate || "",exercisePreferences:{...(selectedProfile && selectedProfile.exercisePreferences || {})},exercisePrescriptions:{...(selectedProfile && selectedProfile.exercisePrescriptions || {})},exerciseSubstitutions:{...(selectedProfile && selectedProfile.exerciseSubstitutions || {})},limitationAssessments:{...(selectedProfile && selectedProfile.limitationAssessments || {})},phaseCompoundAnchors:{...(selectedProfile && selectedProfile.phaseCompoundAnchors || {})},readinessTrend:readinessTrendContext(selectedProfile),baselineContext:selectedProfile ? baselineGeneratorContext(selectedProfile) : null,templateId:loadedProgramTemplate && loadedProgramTemplate.id || "",templateProgression:loadedProgramTemplate && loadedProgramTemplate.progression || "",templateLockPatterns:loadedProgramTemplate && Array.isArray(loadedProgramTemplate.lockPatterns) ? [...loadedProgramTemplate.lockPatterns] : [],templateTitle:loadedProgramTemplate && loadedProgramTemplate.title || ""};
  setup.goals = [setup.goal,setup.secondaryGoal].filter((goal,index,list) => goal && list.indexOf(goal) === index).slice(0,2); return setup;
}
function applyProgramDayDefaults(program,profile) {
  const defaults = profile && profile.programDayDefaults || {};
  (program && program.weeks || []).forEach((week) => (week.days || []).forEach((day,index) => { const saved = defaults[index]; if (!saved) return; day.name = saved.title || day.name; day.purpose = saved.purpose || day.purpose; if (day.session && saved.purpose) day.session.purpose = saved.purpose; }));
  return program;
}
function generateCalibrationProgram() {
  if (!requireTrainerMutation("build client calibration workouts")) return null;
  const profiles = loadProfiles(), profileIndex = profiles.findIndex((profile) => profile.id === byId("programProfile").value), profile = profiles[profileIndex]; if (!profile) { showToast("Select a saved client profile first"); return null; }
  const calibrationBlock = equipmentBlockedReason(profile);
  if (calibrationBlock) showToast(PROGRAM_EQUIPMENT_OPEN_NOTE);
  // Coaching runs one workout at a time: build a single calibration session that
  // carries the client's next outstanding baseline anchors. Clients training once,
  // twice, or three times a week simply reach a complete baseline over more or
  // fewer visits — no multi-day block is scheduled ahead of them.
  const setup = programSetupSnapshot(profile), required = baselineRequiredDomains({...profile,goals:setup.goals});
  const outstanding = nextCalibrationDomains({...profile,goals:setup.goals},2), sessionDomains = outstanding.length ? outstanding : required.slice(0,2);
  const weeklyDays = 1, schedule = [sessionDomains], split = routeProgramSplit({...setup,days:1}), planId = "baseline-" + profile.id + "-" + Date.now(), seed = Math.floor(Date.now() / 1000) % 100000;
  const calibrationPhase = {setDelta:-1,rirShift:1,rir:[3,4],reserve:true,note:"",deload:false};
  const days = split.map((day,index) => {
    const domains = schedule[index] || [], supportSession = domains.length === 0;
    const sessionSpec = {...setup,client:profile.name,profileId:profile.id,goals:setup.goals,muscles:day.muscles || [],optionIndex:Number.isFinite(Number(day.optionIndex)) ? Number(day.optionIndex) : index % 3,baselineContext:null,baselineMode:true};
    let session = buildBlendedSession(sessionSpec,seed + index * 97); session = progressSession(session,calibrationPhase); domains.forEach((domain) => attachCalibrationDomain(session,domain,planId,index + 1));
    session.calibration = {planId,sessionNumber:supportSession ? null : index + 1,totalSessions:schedule.length,weeklySession:index + 1,weeklySessions:weeklyDays,domains:[...domains],requiredDomains:[...required],goalSpecific:true,supportSession}; session.spec.baselineMode = true;
    session.goalLabel = supportSession ? "Foundation practice · " + setup.goals.map((goal) => GOALS[goal].label).join(" + ") : "Calibration " + (schedule.length > 1 ? String.fromCharCode(65 + index) + " · " : "· ") + setup.goals.map((goal) => GOALS[goal].label).join(" + ");
    session.purpose = supportSession ? "A conservative first-week workout that builds familiarity without adding another required baseline test." : "A useful training session with " + domains.length + " low-fatigue calibration anchor" + (domains.length === 1 ? "" : "s") + ".";
    session.rationale = (supportSession ? "This session fills the client’s selected weekly schedule while keeping first-week effort conservative. It does not add unnecessary testing. " : "Calibration is embedded in normal training. Only the marked anchors collect baseline evidence; the remaining movements build skill, fitness, and confidence. ") + session.rationale; finalizeGeneratedSession(session);
    return {name:supportSession ? (day.name || "Foundation practice " + (index + 1)) : schedule.length > 1 ? "Calibration " + String.fromCharCode(65 + index) + " · " + (day.name || "Training") : "Goal-specific calibration · " + (day.name || "Training"),session};
  });
  const majorLiftAnchors = attachMajorLiftCalibration(days,setup,planId,1);
  days.forEach((day) => { finalizeGeneratedSession(day.session); });
  const phase = {name:"Establish starting points",setDelta:-1,rirTarget:[3,4], reserve:true, note:"this is not a test",directive:"Run this workout at conservative effort. Only the clearly marked anchors collect baseline evidence; everything else builds familiarity without extra testing. Build the next workout once this one has been completed and reviewed."};
  setup.days = weeklyDays; setup.weeks = 1; setup.programMode = "calibration"; setup.starter = false; setup.baselineRequiredDomains = required; setup.baselinePlanId = planId; setup.calibrationAnchorSessions = Math.max(schedule.length,majorLiftAnchors ? Math.min(weeklyDays,2) : 0); setup.majorLiftCalibrationAnchors = majorLiftAnchors;
  currentProgram = applyProgramDayDefaults({setup,weeks:[{number:1,phase,reviewRequired:false,days}],calibration:true,baselinePlanId:planId,createdAt:new Date().toISOString(),lifecycle:"draft",versionNumber:1,versions:[],approval:{status:"draft",required:true}},profile);
  profile.baseline = {...(profile.baseline || {}),version:BASELINE_VERSION,status:"planned",planId,goals:setup.goals,requiredDomains:required,plannedSessions:schedule.length,plannedWeekDays:weeklyDays,plannedAt:new Date().toISOString()}; profile.updatedAt = new Date().toISOString();
  if (!writeProfiles(profiles)) { currentProgram = null; showToast("The calibration plan could not be saved to the client profile. Try again before assigning it."); return null; }
  renderProgram(); renderProgramBaselineGate(); byId("programPrintBtn").disabled = false; byId("programApproveBtn").disabled = false; byId("programSaveBtn").disabled = true; byId("programSaveOnlyBtn").disabled = true; showToast("Calibration workout built · " + sessionDomains.length + " baseline anchor" + (sessionDomains.length === 1 ? "" : "s") + (outstanding.length > sessionDomains.length ? " · the rest follow in later workouts" : "")); return currentProgram;
}
/* Two explicit entries instead of one silent default. The mode used to be chosen FOR the
   trainer from the experience dropdown, so afterwards nobody could tell whether the starter
   rhythm was a decision or a guess. Both buttons are always available and only HIGHLIGHTED by
   experience - a client whose dropdown says "intermediate" can still plainly need either. */
/* generationBlockedReason was written to stop exactly this and then never called, so a client
   whose equipment nobody recorded was handed the whole library - barbells included. An empty
   zones list reads as "no filter" to the session engine (session-engine.js:1179), not as
   "unknown", so silence meant a full commercial gym. A branch with its own floor still falls
   back to it; a branch without one has nothing safe to assume. */
function equipmentBlockedReason(profile) {
  /* The trainer ticking equipment HERE is the question being answered - these chips are what
     feed the generator as setup.zones. The gate was reading only the client's saved location,
     so a trainer could tick every chip on the screen and still be refused by a message
     pointing at a different screen. Ticked here counts; it is then written back so the answer
     sticks to her location and nobody is asked twice. */
  if (programFilters.zones.length) {
    persistProgramZonesToLocation(profile);
    return "";
  }
  if (typeof generationBlockedReason !== "function" || typeof trainingLocationContext !== "function") return "";
  try { return generationBlockedReason(profile, trainingLocationContext()) || ""; } catch (_) { return ""; }
}

/* Only fills a gap - never overwrites equipment the client set for a place they train. */
function persistProgramZonesToLocation(profile) {
  if (!profile || typeof saveTrainingLocation !== "function" || typeof activeLocation !== "function") return;
  try {
    const context = typeof trainingLocationContext === "function" ? trainingLocationContext() : {};
    const active = activeLocation(profile, context);
    if (!active || active.source === "org" || active.zones.length) return;
    saveTrainingLocation(profile.id, { ...active, zones: [...programFilters.zones] });
  } catch (_) {}
}

function buildProgramInMode(mode) {
  const select = byId("programMode");
  if (!select) return null;
  select.value = mode;
  syncProgramMode(mode === "return");
  renderProgramBaselineGate();
  return generateProgram();
}
function buildStarterProgram() { return buildProgramInMode("starter"); }
function buildReturnProgram() { return buildProgramInMode("return"); }

/* Recommend, never gate. Hiding the other button would mean lying to the dropdown to reach it. */
/* The Program type dropdown and these two buttons were two ways to say one thing. The dropdown is
   now the choice; a button appears only when it IS the build for the chosen type.
   One primary at a time, and it moves to whatever the next step actually is. */
function paintProgramEntryButtons() {
  const mode = byId("programMode") && byId("programMode").value || "";
  const starter = byId("programStarterBtn"), returning = byId("programReturnBtn"), build = byId("programBuildBtn");
  showProgramButton(starter, mode === "starter");
  showProgramButton(returning, mode === "return");

  const hasProgram = Boolean(currentProgram);
  const approved = Boolean(currentProgram && currentProgram.approval && currentProgram.approval.status === "approved");
  /* The tailored button is the build, whatever the type. Starter and Return are shortcuts that
     appear when their type is chosen; they never take the primary from it. Owner's call. */
  const next = approved ? "programSaveBtn" : hasProgram ? "programApproveBtn" : "programBuildBtn";
  ["programStarterBtn","programReturnBtn","programBuildBtn","programCalibrationBtn",
   "programApproveBtn","programPrintBtn","programSaveBtn","programSaveOnlyBtn"].forEach((id) => {
    const button = byId(id);
    if (button) button.classList.toggle("primary", id === next);
  });
  if (build) build.hidden = false;
}

/* Owner's call 2026-12-11: nothing ticked means everything is available, not nothing. An empty
   list is read downstream as "no equipment filter", which is what the labels have always promised.
   A client who really is limited gets chips ticked, or a location with zones recorded. */
const PROGRAM_EQUIPMENT_OPEN_NOTE = "No equipment recorded - building with the full library. Tick what they have to narrow it.";

function programZonesForBuild(profile) {
  return programFilters.zones.length ? [...programFilters.zones] : [];
}

/* Pulled out of generateProgram so it can be asserted without a DOM.
   The old inline test demanded an EXACT match on the day count and silently fell back to a generic
   split when it did not get one - while the programme header still read "Adapted from <template>".
   Applying a template also caps days to the client's tier, so a 4-day preset for a 3-day client hit
   that path every time and nothing said so. */
function programTemplateFit(sessions,days) {
  if (!Array.isArray(sessions) || !sessions.length) return null;
  const want = Number(days) || 0;
  if (sessions.length >= want && want > 0) return {
    used:want, of:sessions.length, applied:true,
    note:sessions.length === want ? "" : "Used the first " + want + " of this template's " + sessions.length + " days - this client's plan covers " + want + ".",
  };
  return {
    used:0, of:sessions.length, applied:false,
    note:"This template only describes " + sessions.length + " day" + (sessions.length === 1 ? "" : "s") + " and the programme is " + want + ". Its structure was not used; the split came from the goal and route instead.",
  };
}
function programTemplateSplit(sessions,days) {
  return (sessions || []).slice(0,Number(days) || 0).map((session,index) => ({
    name:String(session.name || "Day " + (index + 1)).replace(/^Day\s+\d+\s*[\u00b7:\u2013-]\s*/i,""),
    muscles:Array.isArray(session.muscles) ? [...session.muscles] : [],
    optionIndex:Number.isFinite(Number(session.optionIndex)) ? Number(session.optionIndex) : index % 3,
  }));
}
function generateProgram() {
  const selectedProfile = loadProfiles().find((profile) => profile.id === byId("programProfile").value);
  if (!selectedProfile) { showToast("Select a saved client profile before building a tailored program"); return null; }
  /* Was a refusal. Nothing is built until this is answered was the old rule; the owner's call is
     that a missing answer narrows the plan instead of stopping it. */
  const equipmentBlock = equipmentBlockedReason(selectedProfile);
  if (equipmentBlock) showToast(PROGRAM_EQUIPMENT_OPEN_NOTE);
  /* Calibration refines a programme; it does not make one possible. applyBaselineToSession
     (personalization.js:104) returns the session untouched when no baseline is verified, so an
     unmeasured client gets a sound standard programme rather than nothing. Owner's call
     2026-12-10: offer calibration, never require it. */
  if (!baselineCanTailor(selectedProfile)) showToast(selectedProfile.name + " has no verified baseline \u2014 building a standard programme");
  const cardioModes = normalizeCardioPreferences(programCardioModes);
  const programMode = syncProgramMode(true);
  const setup = {
    client: byId("programClient").value.trim() || "Client",
    goal: byId("programGoal").value,
    secondaryGoal: byId("programSecondaryGoal").value,
    experience: Number(byId("programExp").value) || 1,
    age: Math.max(18, Math.min(90, Math.round(numberFrom("programAge", 30)))),
    days: Number(byId("programDays").value),
    weeks: programWeeksInRange(byId("programWeeks").value, 3),
    programMode,
    starter:programMode === "starter",
    returning:programMode === "return",
    minutes: Number(byId("programMinutes").value) || sessionMinutesForProfile(selectedProfile),
    focus: byId("programFocus").value,
    trainingStyle: byId("programStyle").value || "auto", cardioMode: cardioModes[0], cardioModes,
    injuries: [...programFilters.injuries], zones: programZonesForBuild(selectedProfile),
    profileId:selectedProfile && selectedProfile.id || "", trainingPhase:selectedProfile && selectedProfile.trainingPhase || "general", phaseStartedAt:selectedProfile && selectedProfile.phaseStartedAt || "", availableDays:selectedProfile && selectedProfile.availableDays || Number(byId("programDays").value), sport:selectedProfile && selectedProfile.sport || "", sportSchedule:selectedProfile && selectedProfile.sportSchedule || "", competitionDate:selectedProfile && selectedProfile.competitionDate || "", exercisePreferences:{ ...(selectedProfile && selectedProfile.exercisePreferences || {}) }, exercisePrescriptions:{ ...(selectedProfile && selectedProfile.exercisePrescriptions || {}) }, exerciseSubstitutions:{ ...(selectedProfile && selectedProfile.exerciseSubstitutions || {}) }, limitationAssessments:{ ...(selectedProfile && selectedProfile.limitationAssessments || {}) }, phaseCompoundAnchors:{ ...(selectedProfile && selectedProfile.phaseCompoundAnchors || {}) }, readinessTrend:readinessTrendContext(selectedProfile),
    baselineContext:baselineGeneratorContext(selectedProfile), templateId:loadedProgramTemplate && loadedProgramTemplate.id || "", templateTitle:loadedProgramTemplate && loadedProgramTemplate.title || "",
  };
  setup.goals = [setup.goal, setup.secondaryGoal].filter((g, i, arr) => g && arr.indexOf(g) === i).slice(0, 2);
  /* This used to demand an exact match on the day count and silently fall back to a generic split
     when it did not get one - while the programme header still read "Adapted from <template>".
     Applying a template also caps days to the client's tier, so a 4-day preset for a 3-day client
     hit that path every time. Now it uses as many of the preset's days as the client has, and
     records what it actually did so nothing has to claim more than it delivered. */
  const templateSessions = loadedProgramTemplate && Array.isArray(loadedProgramTemplate.sessions) ? loadedProgramTemplate.sessions : null;
  const templateFit = programTemplateFit(templateSessions,setup.days);
  const templateSplit = templateFit && templateFit.applied ? programTemplateSplit(templateSessions,setup.days) : null;
  setup.templateFit = templateFit;
  const split = templateSplit || routeProgramSplit(setup);
  const seed = Math.floor(Date.now() / 1000) % 100000;
  const bases = split.map((day, i) => ({
    name: day.name,
    session: buildBlendedSession({ client: setup.client, profileId:setup.profileId, goal: setup.goal, goals: setup.goals, trainingStyle:setup.trainingStyle, cardioMode:setup.cardioMode, cardioModes:setup.cardioModes, optionIndex:day.optionIndex, experience: setup.experience, age: setup.age, minutes: setup.minutes, muscles: day.muscles, injuries: setup.injuries, zones: setup.zones, trainingPhase:setup.trainingPhase, phaseStartedAt:setup.phaseStartedAt, availableDays:setup.availableDays, sport:setup.sport, sportSchedule:setup.sportSchedule, competitionDate:setup.competitionDate, exercisePreferences:setup.exercisePreferences, exercisePrescriptions:setup.exercisePrescriptions, exerciseSubstitutions:setup.exerciseSubstitutions, limitationAssessments:setup.limitationAssessments, phaseCompoundAnchors:setup.phaseCompoundAnchors, readinessTrend:setup.readinessTrend, baselineContext:setup.baselineContext }, seed + i * 37),
  }));
  /* On the base, not per week: progressSession deep-copies, so one call pins the pattern in every
     week of the programme. */
  let patternLocks = 0;
  bases.forEach((day) => { patternLocks += applyTemplatePatternLocks(day.session,setup.templateLockPatterns); });
  const weeks = Array.from({ length: setup.weeks }, (_, i) => {
    const number = i + 1, phase = programPhaseForSetup(setup,number);
    return { number, phase, reviewRequired:!!phase.reviewRequired, reviewType:phase.reviewType || "", days: bases.map((day,di) => { const progressed = progressSession(day.session,phase); if (number === 1) applyReadinessTrendToSession(progressed); applyCompoundAnchorContinuity(progressed); if (!setup.starter && !setup.returning) rotateProgramAccessories(progressed,number,seed + di * 37); finalizeGeneratedSession(progressed); return { name:day.name,session:progressed }; }) };
  });
  currentProgram = applyProgramDayDefaults({ setup, weeks, starter:setup.starter, starterReviewWeek:(setup.starter || setup.returning) ? 1 : null, createdAt: new Date().toISOString(), lifecycle:"draft", versionNumber:1, versions:[], approval:{ status:"draft", required:true } },selectedProfile);
  programWeekClipboard = null;
  renderProgram();
  if (setup.templateFit && setup.templateFit.note) showToast(setup.templateFit.note);
  if (patternLocks) showToast(setup.templateTitle + " locked " + patternLocks + " lift" + (patternLocks === 1 ? "" : "s") + " per week \u2014 regeneration will work around them");
  byId("programPrintBtn").disabled = false;
  byId("programApproveBtn").disabled = false; byId("programSaveBtn").disabled = true; byId("programSaveOnlyBtn").disabled = true;
  return currentProgram;
}
function programBlockExercisesHtml(block,weekIndex,dayIndex,blockIndex) {
  /* This used to render block.groups and nothing else, so any exercise a group did not cover
     disappeared from the card without a word - present in the data, invisible to the coach and
     to the client. The generator's groups do cover everything, but nothing guaranteed it, and an
     imported or hand-edited block had no such guarantee at all. Anything uncovered is now shown
     as a straight set. */
  const authored = block.groups && block.groups.length ? block.groups : [];
  const covered = new Set(authored.flatMap((group) => (group.items || []).map((exercise) => exercise && exercise.name)));
  const groups = [...authored,...(block.items || []).filter((exercise) => exercise && !covered.has(exercise.name)).map((exercise) => ({type:"straight",items:[exercise]}))];
  return groups.map((group) => {
    const rows = (group.items || []).map((exercise,index) => {
      const directIndex = block.items.indexOf(exercise), exerciseIndex = directIndex >= 0 ? directIndex : block.items.findIndex((item) => item && exercise && item.name === exercise.name);
      const calibration = Array.isArray(exercise.baselineDomains) && exercise.baselineDomains.length ? '<small class="baseline-domain-label">Calibration · ' + escapeHtml(exercise.baselineDomains.map((domain) => BASELINE_DOMAIN_LABELS[domain] || domain).join(' + ')) + '</small>' : '';
      const rx = exercise.rx || block.rx || {}, rest = rx.rest ? '<span class="program-ex-rest">Rest ' + escapeHtml(rx.rest) + '</span>' : '';
      const exDay = currentProgram && currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[dayIndex];
      const exLocked = programExerciseIsLocked(exDay,exercise), wholeDayLocked = programDayIsLocked(exDay);
      const lockChip = exLocked ? '<span class="program-ex-lock">Locked</span>' : '';
      const lockBtn = wholeDayLocked ? '' : '<button class="tiny-btn' + (exLocked ? ' on' : '') + '" type="button" onclick="toggleProgramExerciseLock(' + weekIndex + ',' + dayIndex + ',' + blockIndex + ',' + exerciseIndex + ')">' + (exLocked ? 'Unlock' : 'Lock') + '</button>';
      return '<div class="program-ex' + (exLocked ? ' locked' : '') + '"><div class="program-ex-copy"><strong>' + (group.type === "superset" ? '<b style="color:var(--blue-bright)">A' + (index + 1) + '</b> · ' : '') + escapeHtml(exercise.name) + '</strong>' + lockChip + calibration + '</div><div class="program-ex-rx"><b>' + escapeHtml(rx.sets || '—') + ' × ' + escapeHtml(rx.reps || 'Coach set') + '</b>' + rest + '<span class="program-ex-actions"><button class="tiny-btn" type="button" onclick="openProgramPrescriptionEditor(' + weekIndex + ',' + dayIndex + ',' + blockIndex + ',' + exerciseIndex + ')">Edit</button><button class="tiny-btn" type="button" onclick="openProgramExerciseSwap(' + weekIndex + ',' + dayIndex + ',' + blockIndex + ',' + exerciseIndex + ')">Replace</button>' + lockBtn + '</span></div></div>';
    }).join("");
    return group.type === "superset" && group.items.length === 2 ? '<div class="program-superset-pair"><div class="program-superset-pair-label">Superset available · A1 + A2</div>' + rows + '</div>' : rows;
  }).join("");
}
function programBlockPurpose(block) {
  if (block && block.purpose) return block.purpose;
  const key = String(block && block.key || '').toLowerCase(), title = String(block && block.title || '').toLowerCase();
  if (key.includes('warm') || title.includes('warm') || title.includes('prepare')) return 'Raise temperature, prepare the joints, and rehearse the patterns without creating fatigue.';
  if (key.includes('strength') || title.includes('primary') || title.includes('main lift')) return 'Complete the highest-priority work while technique, attention, and force production are fresh.';
  if (title.includes('secondary')) return 'Support the primary lift with complementary strength work and controlled volume.';
  if (key.includes('access') || title.includes('access')) return 'Fill the session’s muscle and movement balance without competing with the main work.';
  if (key.includes('condition') || title.includes('cardio') || title.includes('condition')) return 'Train the assigned energy-system target with clear effort, work, and recovery guidance.';
  if (key.includes('finish') || title.includes('finish')) return 'Finish with a brief targeted block that does not reduce the quality of earlier work.';
  if (key.includes('cool') || title.includes('cool') || title.includes('mobility')) return 'Downshift gradually and restore comfortable range before leaving the session.';
  return 'Complete this phase in order, using the assigned technique, effort, and rest targets.';
}
function programBlockHtml(block,weekIndex,dayIndex,blockIndex) {
  const hasSuperset = (block.groups || []).some((group) => group.type === "superset");
  const blockDay = currentProgram && currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[dayIndex];
  const blockLocked = programBlockIsLocked(blockDay,block);
  const phaseLock = programDayIsLocked(blockDay) ? ''
    : '<button class="small-btn' + (blockLocked ? ' on' : '') + '" onclick="toggleProgramBlockLock(' + weekIndex + ',' + dayIndex + ',' + blockIndex + ')">' + (blockLocked ? 'Unlock phase' : 'Lock phase') + '</button>';
  return '<section class="focused-program-phase' + (blockLocked ? ' locked' : '') + '"><div class="focused-program-phase-head"><div class="focused-program-phase-title"><span class="focused-program-phase-index">' + (blockIndex + 1) + '</span><div><div class="program-block-label">Phase ' + (blockIndex + 1) + '</div><h4>' + escapeHtml(block.title) + '</h4><p>' + escapeHtml(programBlockPurpose(block)) + '</p></div></div><div class="program-superset-tools"><span>Phase controls</span><div class="tool-actions"><button class="small-btn" onclick="openProgramStructureEditor(' + weekIndex + ',' + dayIndex + ',' + blockIndex + ')">Edit phase</button><button class="small-btn" onclick="openProgramExerciseAdd(' + weekIndex + ',' + dayIndex + ',' + blockIndex + ')">Add exercise</button><button class="small-btn" onclick="openProgramSupersetEditor(' + weekIndex + ',' + dayIndex + ',' + blockIndex + ')">' + (hasSuperset ? 'Edit / clear' : 'Create') + ' superset</button>' + phaseLock + '</div></div></div><div class="focused-program-exercises">' + programBlockExercisesHtml(block,weekIndex,dayIndex,blockIndex) + '</div></section>';
}
function openProgramPrescriptionEditor(weekIndex,dayIndex,blockIndex,exerciseIndex) {
  if (!currentProgram || !currentProgram.weeks[weekIndex] || !currentProgram.weeks[weekIndex].days[dayIndex]) return false;
  const session = currentProgram.weeks[weekIndex].days[dayIndex].session, block = session.blocks[blockIndex]; if (!block || !block.items[exerciseIndex]) return false;
  const opened = openPrescriptionEditor(session,block,blockIndex,exerciseIndex,null,"");
  if (opened && prescriptionEditContext) {
    Object.assign(prescriptionEditContext,{renderMode:"program",weekIndex,dayIndex,blockIndex});
    byId("prescriptionScope").disabled = false;
    byId("prescriptionScope").value = currentProgram.starter || currentProgram.setup && currentProgram.setup.programMode === "starter" ? "all" : "single";
    byId("programPrescriptionStructureActions").hidden = false;
    paintProgramScopeImpact("prescriptionScope");
  }
  return opened;
}
function openProgramExerciseSwap(weekIndex,dayIndex,blockIndex,exerciseIndex) {
  if (!currentProgram || !currentProgram.weeks[weekIndex] || !currentProgram.weeks[weekIndex].days[dayIndex]) return false;
  const session = currentProgram.weeks[weekIndex].days[dayIndex].session, block = session.blocks[blockIndex], exercise = block && block.items && block.items[exerciseIndex];
  if (!exercise) return false;
  const opened = openExerciseSwap(session,block,exerciseIndex,exercise);
  if (!opened || !activeSwap) return false;
  Object.assign(activeSwap,{renderMode:"program",weekIndex,dayIndex,blockIndex,exerciseIndex});
  byId("programSwapFields").style.display = "grid";
  byId("programSwapScope").value = currentProgram.starter || currentProgram.setup && currentProgram.setup.programMode === "starter" ? "all" : "single";
  byId("programSwapReason").value = "";
  byId("programSwapCalibration").value = "transfer";
  byId("programSwapOverride").value = "none";
  byId("swapShuffleBtn").style.display = "none";
  paintProgramScopeImpact("programSwapScope");
  byId("exerciseSwapCopy").textContent = "Choose a replacement for " + exercise.name + ". You can change only this workout or carry the exercise through the same program day while each week keeps its own sets, reps, tempo, and rest.";
  return true;
}
function openProgramExerciseAdd(weekIndex,dayIndex,blockIndex) {
  if (!currentProgram || !currentProgram.weeks[weekIndex] || !currentProgram.weeks[weekIndex].days[dayIndex]) return false;
  const session = currentProgram.weeks[weekIndex].days[dayIndex].session, block = session && session.blocks && session.blocks[blockIndex]; if (!block) return false;
  const opened = openExerciseAdd(session,block,null,""); if (!opened || !activeSwap) return false;
  Object.assign(activeSwap,{renderMode:"program",weekIndex,dayIndex,blockIndex,ei:-1,exerciseIndex:-1});
  byId("programSwapFields").style.display = "grid"; byId("programSwapScope").value = "single"; byId("programSwapReason").value = ""; byId("programSwapCalibration").value = "remove"; byId("programSwapOverride").value = "none";
  paintProgramScopeImpact("programSwapScope");
  return true;
}
let programStructureEditorContext = null;
function openProgramStructureEditor(weekIndex,dayIndex,blockIndex) {
  if (!currentProgram || !requireTrainerMutation("edit workout structure")) return false;
  const day = currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[dayIndex], block = blockIndex == null ? null : day && day.session && day.session.blocks[blockIndex]; if (!day || blockIndex != null && !block) return false;
  programStructureEditorContext = {weekIndex:Number(weekIndex),dayIndex:Number(dayIndex),blockIndex:blockIndex == null ? null : Number(blockIndex),type:block ? "phase" : "day"};
  byId("programStructureEditorTitle").textContent = block ? "Edit " + block.title : "Edit " + day.name;
  byId("programStructureEditorCopy").textContent = block ? "Rename this phase or clarify its purpose. Choose exactly how far the edit should carry." : "Rename this workout day or change the client-facing session purpose.";
  paintProgramScopeImpact("programStructureScope");
  byId("programStructureTitle").value = block ? block.title || "" : day.name || "";
  byId("programStructurePurpose").value = block ? block.purpose || programBlockPurpose(block) : day.purpose || day.session && day.session.purpose || "";
  byId("programStructureScope").value = "single"; byId("programStructureReason").value = ""; byId("programPhaseStructureActions").hidden = !block; byId("programStructureEditorModal").classList.add("open"); return true;
}
function closeProgramStructureEditor() { programStructureEditorContext = null; const modal = byId("programStructureEditorModal"); if (modal) modal.classList.remove("open"); }
function saveProgramStructureEditor() {
  if (!programStructureEditorContext || !currentProgram || !requireTrainerMutation("edit workout structure")) return false;
  const context = programStructureEditorContext, title = byId("programStructureTitle").value.trim(), purpose = byId("programStructurePurpose").value.trim(), scope = byId("programStructureScope").value || "single", reason = byId("programStructureReason").value.trim();
  if (!title || !purpose) { showToast("Add both a title and a clear client-facing purpose"); return false; }
  if (!reason) { showToast("Document why this workout structure is changing"); return false; }
  let changed = 0;
  programWeekIndexesForScope(context.weekIndex,scope,context.dayIndex).forEach((weekIndex) => {
    const day = currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[context.dayIndex]; if (!day) return;
    if (context.type === "day") { day.name = title; day.renamedByCoach = true; day.purpose = purpose; if (day.session) { day.session.purpose = purpose; markSessionDraft(day.session,"Workout details edited by coach"); } changed += 1; return; }
    const origin = currentProgram.weeks[context.weekIndex].days[context.dayIndex].session.blocks[context.blockIndex], candidates = day.session && day.session.blocks || [];
    const block = candidates[context.blockIndex] || candidates.find((candidate) => candidate.key === origin.key || candidate.title === origin.title); if (!block) return;
    block.title = title; block.purpose = purpose; markSessionDraft(day.session,"Workout phase edited by coach"); changed += 1;
  });
  if (!changed) { showToast("No matching workout sections were found for that scope"); return false; }
  if (scope === "future" && currentProgram.setup && currentProgram.setup.profileId) {
    const profiles = loadProfiles(), index = profiles.findIndex((profile) => profile.id === currentProgram.setup.profileId);
    if (index >= 0) {
      if (context.type === "day") profiles[index].programDayDefaults = {...(profiles[index].programDayDefaults || {}),[context.dayIndex]:{title,purpose}};
      else { const origin = currentProgram.weeks[context.weekIndex].days[context.dayIndex].session.blocks[context.blockIndex]; profiles[index].programPhaseDefaults = {...(profiles[index].programPhaseDefaults || {}),[origin.key]:{title,purpose}}; }
      profiles[index].updatedAt = new Date().toISOString(); if (!writeProfiles(profiles)) return false;
    }
  }
  appendProgramEditAudit({type:"structure",level:context.type,scope,title,reason,targets:changed}); markCurrentProgramDraft("Workout structure edited by coach"); closeProgramStructureEditor(); renderProgram(); showToast(title + " updated in " + changed + " workout" + (changed === 1 ? "" : "s")); return true;
}
function applyProgramPhaseStructureAction(action) {
  if (!programStructureEditorContext || programStructureEditorContext.type !== "phase" || !currentProgram || !requireTrainerMutation("change program phase order")) return false;
  const context = programStructureEditorContext, scope = byId("programStructureScope").value || "single", reason = byId("programStructureReason").value.trim();
  if (!reason) { showToast("Add a coach reason before moving or removing a workout phase"); return false; }
  const sourceDay = currentProgram.weeks[context.weekIndex] && currentProgram.weeks[context.weekIndex].days[context.dayIndex], source = sourceDay && sourceDay.session.blocks[context.blockIndex]; if (!source) return false;
  const containsCalibration = (source.items || []).some((exercise) => calibrationResponsibility(exercise));
  if (action === "remove" && containsCalibration && !window.confirm("This phase contains required calibration evidence. Removing it will keep tailored programming locked until that responsibility is reassigned. Continue?")) return false;
  let changed = 0;
  programWeekIndexesForScope(context.weekIndex,scope,context.dayIndex).forEach((weekIndex) => {
    const day = currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[context.dayIndex], blocks = day && day.session && day.session.blocks; if (!blocks) return;
    const from = weekIndex === context.weekIndex && blocks[context.blockIndex] ? context.blockIndex : blocks.findIndex((block) => block.key === source.key || block.title === source.title); if (from < 0) return;
    const to = action === "up" ? from - 1 : from + 1;
    if (action === "remove") { blocks.splice(from,1); changed += 1; }
    else if (to >= 0 && to < blocks.length) { const [moved] = blocks.splice(from,1); blocks.splice(to,0,moved); day.session.manualPhaseOrder = true; changed += 1; }
    enrichSessionMetadata(day.session); markSessionDraft(day.session,"Workout phase " + action + " by coach");
  });
  if (!changed) { showToast(action === "remove" ? "Phase could not be removed" : "Phase is already at that edge of the workout"); return false; }
  if (scope === "future" && currentProgram.setup && currentProgram.setup.profileId) {
    const profiles = loadProfiles(), index = profiles.findIndex((profile) => profile.id === currentProgram.setup.profileId);
    if (index >= 0) {
      if (action === "remove") profiles[index].programPhaseExclusions = [...new Set([...(profiles[index].programPhaseExclusions || []),source.key])];
      else profiles[index].programPhaseOrder = (sourceDay.session.blocks || []).map((block) => block.key);
      profiles[index].updatedAt = new Date().toISOString(); if (!writeProfiles(profiles)) return false;
    }
  }
  appendProgramEditAudit({type:"phase_structure",action,phase:source.title,scope,reason,calibrationAffected:containsCalibration,targets:changed}); markCurrentProgramDraft("Workout phase structure changed by coach"); closeProgramStructureEditor(); renderProgram(); showToast(source.title + " " + (action === "remove" ? "removed from" : "moved in") + " " + changed + " workout" + (changed === 1 ? "" : "s")); return true;
}
function markCurrentProgramDraft(reason) {
  if (!currentProgram) return;
  currentProgram.lifecycle = "draft";
  currentProgram.approval = {status:"draft",required:true,changedAt:new Date().toISOString(),changeReason:reason};
  byId("programApproveBtn").disabled = false; byId("programSaveBtn").disabled = true; byId("programSaveOnlyBtn").disabled = true;
}
const PROGRAM_REWORK_AREAS = {
  legs:{label:"Legs",muscles:["quads","hamstrings","glutes","calves"]},
  chest:{label:"Chest",muscles:["chest"]},
  back:{label:"Back",muscles:["back"]},
  shoulders:{label:"Shoulders",muscles:["shoulders","frontdelt","sidedelt","reardelt"]},
  arms:{label:"Arms",muscles:["arms","biceps","triceps"]},
  core:{label:"Core / abs",muscles:["core"]},
  conditioning:{label:"Conditioning",muscles:[]},
};
/* Per-day route. trainingStyle already lives on each session's spec, not on the programme, so a
   single day can be cardio or mobility without touching the other days. */
const PROGRAM_REWORK_ROUTES = Object.freeze({
  resistance:"Lifting", cardio:"Cardio", mobility:"Mobility", rest:"Rest / check-in",
});
let programDayReworkState = {weekIndex:0,dayIndex:0,keep:[],exclude:[],add:[],muscles:[],route:"resistance"};
function programReworkAreaMatches(exercise,area) {
  if (!exercise || !PROGRAM_REWORK_AREAS[area]) return false;
  if (area === "conditioning") return exercise.pattern === "conditioning" || exercise.region === "cardio";
  return (exercise.muscles || []).some((muscle) => PROGRAM_REWORK_AREAS[area].muscles.includes(muscle));
}
function programReworkMatchesAny(exercise,areas) { return (areas || []).some((area) => programReworkAreaMatches(exercise,area)); }
/* Was three chip groups: keep these areas, remove those from every phase, replace with these.
   It made the coach describe a diff against a workout he did not choose, refused to run until he
   filled two of them in, and "every phase" read as "every week". Now he states the muscles and
   locks what he wants kept; every unlocked movement is replaced with one that trains those. */
function programReworkRouteButtons() {
  const current = programDayReworkState.route || "resistance";
  return Object.entries(PROGRAM_REWORK_ROUTES).map(([key,label]) => '<button type="button" class="program-rework-chip ' + (current === key ? 'on' : '') + '" aria-pressed="' + (current === key) + '" onclick="setProgramReworkRoute(\'' + key + '\')">' + escapeHtml(label) + '</button>').join("");
}
function setProgramReworkRoute(key) {
  if (!PROGRAM_REWORK_ROUTES[key]) return false;
  programDayReworkState.route = key;
  paintProgramDayRework(); return true;
}
function programReworkMuscleButtons() {
  const selected = new Set(programDayReworkState.muscles || []);
  return Object.entries(MUSCLE_LABELS).map(([key,label]) => '<button type="button" class="program-rework-chip ' + (selected.has(key) ? 'on' : '') + '" aria-pressed="' + selected.has(key) + '" onclick="toggleProgramReworkMuscle(\'' + key + '\')">' + escapeHtml(label) + '</button>').join("");
}
function programReworkLockedNames() {
  const week = currentProgram && currentProgram.weeks[programDayReworkState.weekIndex];
  const day = week && week.days[programDayReworkState.dayIndex];
  return ((day && day.session && day.session.blocks || []).flatMap((block) => block.items || []))
    .filter((exercise) => exercise && (exercise.locked || exercise.baselineRequired))
    .map((exercise) => exercise.name + (exercise.locked ? "" : " \u00b7 calibration"));
}
function paintProgramDayRework() {
  if (!byId("programDayReworkModal")) return;
  const lifting = (programDayReworkState.route || "resistance") === "resistance";
  byId("programReworkRoute").innerHTML = programReworkRouteButtons();
  byId("programReworkMuscleGroup").hidden = !lifting;
  byId("programReworkMuscles").innerHTML = programReworkMuscleButtons();
  const locked = programReworkLockedNames();
  byId("programReworkLocked").innerHTML = locked.length
    ? '<span>Staying exactly as it is</span><p>' + escapeHtml(locked.join(" \u00b7 ")) + '</p>'
    : '<span>Nothing is locked</span><p>Every movement here will be swapped, the main lift included. Close this, tap the lock on anything you want kept, then come back.</p>';
  const week = currentProgram && currentProgram.weeks[programDayReworkState.weekIndex];
  const ownDay = week && week.days[programDayReworkState.dayIndex];
  const warnings = lifting ? programRestUnacked(programRestWarnings(week && week.days,programReworkTrainingDays(),programDayReworkState.dayIndex,programDayReworkState.muscles),ownDay) : [];
  const note = byId("programReworkSummary");
  if (note) note.classList.toggle("warn",Boolean(warnings.length));
  const restLine = warnings.length ? '<br><b>Less than 48 hours of rest:</b> ' + escapeHtml(programRestWarningText(warnings)) + '. Build it anyway if that is what you want.' : '';
  const chosen = (programDayReworkState.muscles || []).map((key) => MUSCLE_LABELS[key] || key);
  byId("programReworkSummary").innerHTML = !lifting
    ? '<b>' + escapeHtml(PROGRAM_REWORK_ROUTES[programDayReworkState.route]) + ' day.</b> Unlocked movements are replaced with ' + (programDayReworkState.route === "cardio" ? 'conditioning work' : 'mobility work') + '. Equipment, limitations, age, experience and safety holds stay enforced.'
    : chosen.length
      ? '<b>' + escapeHtml(chosen.join(", ")) + '.</b> Unlocked movements are replaced with movements that train these. Equipment, limitations, age, experience and safety holds stay enforced.'
      : 'Choose at least one muscle for this day.';
  if (restLine && note) note.innerHTML += restLine;
}
function toggleProgramReworkMuscle(key) {
  if (!MUSCLE_LABELS[key]) return false;
  const list = programDayReworkState.muscles, index = list.indexOf(key);
  if (index >= 0) list.splice(index,1); else list.push(key);
  paintProgramDayRework(); return true;
}
function openProgramDayRework(weekIndex,dayIndex) {
  if (!requireTrainerMutation("regenerate program workouts")) return false;
  const day = currentProgram && currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[dayIndex]; if (!day) return false;
  programDayReworkState = {weekIndex:Number(weekIndex),dayIndex:Number(dayIndex),keep:[],exclude:[],add:[],
    muscles:[...((day.session && day.session.spec && day.session.spec.muscles) || [])],
    route:programReworkRouteOf(day)};
  byId("programDayReworkTitle").textContent = "Regenerate " + day.name;
  byId("programDayReworkCopy").textContent = "Locked movements stay exactly as they are. Everything else is swapped for a different movement that trains the muscles below.";
  byId("programReworkScope").value = currentProgram.starter ? "all" : "single";
  /* Section 12: say up front that a locked workout will not be regenerated. */
  if (programDayIsLocked(day)) showToast(day.name + " is locked \u2014 unlock it to regenerate this workout");
  paintProgramScopeImpact("programReworkScope");
  paintProgramDayRework(); byId("programDayReworkModal").classList.add("open"); return true;
}
/* His rule, 2026-12-11: the exact same muscle twice inside 48h, not a near relative. Glutes on
   Monday and hamstrings on Tuesday stays quiet; glutes twice does not. Never blocks. */
function programRestWarnings(days,trainingDays,dayIndex,muscles) {
  const schedule = (trainingDays || []).map(Number), own = Number(schedule[dayIndex]);
  const mine = new Set(muscles || []);
  if (!own || !mine.size) return [];
  const out = [];
  (days || []).forEach((day,index) => {
    if (index === Number(dayIndex)) return;
    const other = Number(schedule[index]); if (!other) return;
    const raw = Math.abs(other - own), gap = Math.min(raw,7 - raw);
    if (gap >= 2) return;
    const shared = ((day.session && day.session.spec && day.session.spec.muscles) || []).filter((muscle) => mine.has(muscle));
    if (shared.length) out.push({dayIndex:index,name:day.name || "Day " + (index + 1),gap,muscles:shared});
  });
  return out;
}
function programRestWarningText(warnings) {
  if (!warnings.length) return "";
  return warnings.map((item) => item.muscles.map((muscle) => MUSCLE_LABELS[muscle] || muscle).join(", ")
    + " again " + (item.gap === 0 ? "the same day as " : item.gap + " day after ") + item.name).join(" \u00b7 ");
}
/* His rule, 2026-12-11: a warning he has reviewed must stop nagging. Keyed to the muscles, not to
   the day, so editing the day later surfaces the NEW clash instead of hiding it under an old
   dismissal. Dismissing is an acknowledgement, not a programme change: it does not re-open the
   draft, and it rides along the next time the programme is saved or approved. */
/* A rest / check-in day carries no workout at all. Every sweep over a programme's days has to
   step over it: the approval audit would have thrown on the null, and auditWorkout would have
   failed it for being empty, refusing approval of the whole block. */
function programDayIsRest(day) { return Boolean(day && (day.rest || !day.session)); }
function programRestAckedMuscles(day) {
  return new Set(((day && day.restAck && day.restAck.muscles) || []).map(String));
}
function programRestUnacked(warnings,day) {
  const acked = programRestAckedMuscles(day);
  return (warnings || []).map((item) => ({...item,muscles:item.muscles.filter((muscle) => !acked.has(muscle))}))
    .filter((item) => item.muscles.length);
}
function programDayRestWarnings(weekIndex,dayIndex) {
  const week = currentProgram && currentProgram.weeks[weekIndex];
  const day = week && week.days[dayIndex];
  if (!day || programDayIsRest(day)) return [];
  const muscles = (day.session.spec && day.session.spec.muscles) || [];
  return programRestUnacked(programRestWarnings(week.days,programReworkTrainingDays(),dayIndex,muscles),day);
}
function dismissProgramRestWarning(weekIndex,dayIndex) {
  if (!requireTrainerMutation("review rest warnings")) return false;
  const week = currentProgram && currentProgram.weeks[weekIndex];
  const day = week && week.days[dayIndex]; if (!day) return false;
  const pending = programDayRestWarnings(weekIndex,dayIndex); if (!pending.length) return false;
  const muscles = [...new Set([...programRestAckedMuscles(day),...pending.flatMap((item) => item.muscles)])];
  day.restAck = {muscles,at:new Date().toISOString(),by:currentAccountIdentity().displayName};
  renderProgram(); showToast("Rest warning marked reviewed"); return true;
}
function programRestBannerHtml(weekIndex,dayIndex) {
  const week = currentProgram && currentProgram.weeks[weekIndex], day = week && week.days[dayIndex];
  const pending = programDayRestWarnings(weekIndex,dayIndex);
  if (pending.length) {
    return '<div class="program-rest-banner" role="alert"><div><b>Less than 48 hours of rest</b>'
      + escapeHtml(programRestWarningText(pending)) + '. Nothing is blocked.</div>'
      + '<button class="small-btn" type="button" onclick="dismissProgramRestWarning(' + weekIndex + ',' + dayIndex + ')">Reviewed</button></div>';
  }
  const ack = day && day.restAck;
  if (!ack || !(ack.muscles || []).length) return '';
  return '<div class="program-rest-banner reviewed"><div><b>Rest reviewed</b>'
    + escapeHtml((ack.muscles || []).map((muscle) => MUSCLE_LABELS[muscle] || muscle).join(", "))
    + ' cleared by ' + escapeHtml(ack.by || "a trainer") + '.</div></div>';
}
function programReworkTrainingDays() {
  if (!currentProgram || typeof loadProfiles !== "function") return [];
  const id = currentProgram.setup && currentProgram.setup.profileId;
  const profile = loadProfiles().find((item) => item.id === id);
  if (!profile) return [];
  return inferredTrainingDays(profile,Number(currentProgram.setup.days) || 3);
}
function programReworkRouteOf(day) {
  const requested = day && day.session && day.session.spec && day.session.spec.trainingStyle;
  if (PROGRAM_REWORK_ROUTES[requested]) return requested;
  /* mixed / performance / recovery / auto all sit closest to a lifting day in this picker. */
  return requested === "recovery" ? "mobility" : "resistance";
}
function closeProgramDayRework() { const modal = byId("programDayReworkModal"); if (modal) modal.classList.remove("open"); }
function programReworkTargetMuscles(session,state) {
  /* The coach said what this day trains. Nothing infers over the top of that. */
  if ((state.muscles || []).length) return [...state.muscles];
  const excluded = new Set((state.exclude || []).flatMap((area) => PROGRAM_REWORK_AREAS[area].muscles));
  const target = (session.spec && session.spec.muscles || []).filter((muscle) => !excluded.has(muscle));
  [...(state.keep || []),...(state.add || [])].forEach((area) => PROGRAM_REWORK_AREAS[area].muscles.forEach((muscle) => { if (!target.includes(muscle)) target.push(muscle); }));
  if (!target.length && !(state.add || []).includes("conditioning")) target.push("core");
  return target;
}
function programReworkBlockTemplate(key,session) {
  const prescription = session.prescription || {};
  const templates = {
    strength:{key:"strength",title:"Primary lift",rx:{sets:prescription.sets || "3",reps:prescription.reps || "6–10",rest:prescription.rest || "90–120 sec",tempo:prescription.tempo || "Controlled",rir:prescription.rir || [3,3], reserve:prescription.reserve, note:prescription.note}},
    accessory:{key:"accessory",title:"Accessory work",rx:{sets:"3",reps:"8–12",rest:"60–75 sec",tempo:"Controlled",rir:[2,3], reserve:true, note:""}},
    core:{key:"core",title:"Core support",rx:{sets:"3",reps:"8–12 or 30 sec",rest:"45–60 sec",tempo:"Controlled",rir:[2,3], reserve:true, note:""}},
    conditioning:{key:"conditioning",title:"Conditioning",rx:{sets:"1",reps:"8–15 min",rest:"As needed",tempo:"Purposeful pace",rir:[2,4], reserve:false, note:""}},
  };
  return {...templates[key],items:[],groups:[]};
}
function programReworkCandidate(session,block,area,seed,excludedAreas) {
  const used = new Set((session.blocks || []).flatMap((candidate) => (candidate.items || []).map((exercise) => exercise.name)));
  let pool = eligibleFor(session.spec).filter((exercise) => !used.has(exercise.name) && programReworkAreaMatches(exercise,area) && !programReworkMatchesAny(exercise,excludedAreas || []));
  if (area === "core") pool = pool.filter((exercise) => exercise.pattern === "core" || exercise.region === "core");
  if (area === "conditioning") pool = pool.filter((exercise) => exercise.pattern === "conditioning" || exercise.region === "cardio");
  if (block.key === "strength") pool = pool.filter((exercise) => isPrimaryAnchor(exercise));
  else if (!["conditioning","core"].includes(block.key)) pool = pool.filter((exercise) => exercise.finisher !== true && !["mobility","conditioning"].includes(exercise.pattern));
  return biasSort(pool,session.spec.muscles || [],makeRng(seed || 1),experienceKey(session.spec),[])[0] || null;
}
function regenerateProgramSessionByAreas(oldSession,phase,state,seed) {
  const excludedAnchors = (oldSession.blocks || []).flatMap((block) => block.items || []).filter((exercise) => exercise.baselineRequired && programReworkMatchesAny(exercise,state.exclude));
  if (excludedAnchors.length) return {error:"The selected removal conflicts with required calibration anchor" + (excludedAnchors.length === 1 ? " " : "s ") + excludedAnchors.map((exercise) => exercise.name).join(", ") + ". Finish or rebuild the calibration plan before removing those anchors."};
  const targetMuscles = programReworkTargetMuscles(oldSession,state), addConditioning = state.add.includes("conditioning"), oldRoute = resolvedTrainingRoute(oldSession.spec || {});
  const spec = {...(oldSession.spec || {}),muscles:targetMuscles,optionIndex:(Number(oldSession.spec && oldSession.spec.optionIndex || 0) + 1) % 3};
  if (addConditioning && oldRoute === "resistance") spec.trainingStyle = "mixed";
  if (state.route === "rest") return {session:null,rest:true};
  if (state.route && state.route !== "resistance") { spec.trainingStyle = state.route; spec.muscles = []; }
  else if (state.route === "resistance" && oldRoute !== "resistance") spec.trainingStyle = "resistance";
  let session = buildBlendedSession(spec,seed);
  session = progressSession(session,phase || {setDelta:0,rirShift:0,rpe:"RPE 7–8",deload:false});
  const keepPrimary = false;
  const oldByKey = new Map((oldSession.blocks || []).map((block) => [block.key,block]));
  session.blocks.forEach((block) => {
    const oldBlock = oldByKey.get(block.key), desiredCount = Math.max(1,(oldBlock && oldBlock.items || block.items || []).length);
    /* A locked exercise survives a regeneration, and the lock outranks a removal filter: the coach
       said keep this one, and a broad "remove legs" is not a decision about that specific lift. The
       caller reports the conflict so it is never silent. A hard safety issue still wins over both. */
    const preserved = (oldBlock && oldBlock.items || []).filter((exercise) => (exercise.locked || exercise.baselineRequired || programReworkMatchesAny(exercise,state.keep) || keepPrimary && block.key === "strength") && (exercise.locked || !programReworkMatchesAny(exercise,state.exclude)) && !hardExerciseSafetyIssues(exercise,spec).length).map((exercise) => JSON.parse(JSON.stringify(exercise)));
    const fresh = (block.items || []).filter((exercise) => !programReworkMatchesAny(exercise,state.exclude));
    const combined = [], seen = new Set();
    [...preserved,...fresh].forEach((exercise) => { if (!seen.has(exercise.name)) { seen.add(exercise.name); combined.push(exercise); } });
    block.items = combined.slice(0,Math.max(desiredCount,preserved.length));
    let guard = 0;
    while (block.items.length < desiredCount && guard++ < 12) {
      const choices = candidatesFor(session,block,null).filter((exercise) => !programReworkMatchesAny(exercise,state.exclude));
      const chosen = biasSort(choices,spec.muscles || [],makeRng(seed + guard * 131),experienceKey(spec),emphasisOf(block.items))[0];
      if (!chosen || block.items.some((exercise) => exercise.name === chosen.name)) break;
      block.items.push({...chosen,rx:{...(block.rx || chosen.rx || {})}});
    }
    rebuildBlockGroups(block);
  });
  (oldSession.blocks || []).forEach((oldBlock) => {
    if (session.blocks.some((block) => block.key === oldBlock.key)) return;
    const kept = (oldBlock.items || []).filter((exercise) => (exercise.baselineRequired || programReworkMatchesAny(exercise,state.keep)) && !programReworkMatchesAny(exercise,state.exclude));
    if (!kept.length) return;
    const block = JSON.parse(JSON.stringify(oldBlock)); block.items = kept; rebuildBlockGroups(block); session.blocks.push(block);
  });
  session.blocks = session.blocks.filter((block) => block.items && block.items.length);
  (state.add || []).forEach((area,index) => {
    if (session.blocks.some((block) => (block.items || []).some((exercise) => programReworkAreaMatches(exercise,area)))) return;
    const key = area === "core" ? "core" : area === "conditioning" ? "conditioning" : "accessory";
    let block = session.blocks.find((candidate) => candidate.key === key);
    if (!block) { block = programReworkBlockTemplate(key,session); session.blocks.push(block); }
    const exercise = programReworkCandidate(session,block,area,seed + index * 409,state.exclude);
    if (exercise) { block.items.push({...exercise,rx:{...(block.rx || exercise.rx || {})}}); rebuildBlockGroups(block); }
  });
  if (!["cardio","recovery","mobility"].includes(resolvedTrainingRoute(spec)) && !session.blocks.some((block) => block.key === "strength" && block.items.some((exercise) => isPrimaryAnchor(exercise)))) {
    let block = session.blocks.find((candidate) => candidate.key === "strength"); if (!block) { block = programReworkBlockTemplate("strength",session); session.blocks.push(block); }
    const coverage = [...state.keep,...state.add].find((area) => area !== "conditioning") || Object.keys(PROGRAM_REWORK_AREAS).find((area) => PROGRAM_REWORK_AREAS[area].muscles.some((muscle) => targetMuscles.includes(muscle)));
    const exercise = coverage && programReworkCandidate(session,block,coverage,seed + 877,state.exclude);
    if (exercise) { block.items.unshift({...exercise,rx:{...(block.rx || exercise.rx || {})}}); rebuildBlockGroups(block); }
  }
  session.calibration = oldSession.calibration ? JSON.parse(JSON.stringify(oldSession.calibration)) : undefined;
  session.purpose = "Coach-regenerated workout that preserves selected priorities while redirecting the unwanted work.";
  session.rework = {route:state.route || "resistance",muscles:[...(state.muscles || [])],updatedAt:new Date().toISOString(),updatedBy:currentAccountIdentity().displayName};
  normalizeSessionBlockOrder(session); finalizeGeneratedSession(session); markSessionDraft(session,"Workout regenerated with coach-selected focus filters");
  return {session};
}
function programReworkDayName(session,state,currentName) {
  if (session.calibration && !session.calibration.supportSession) return currentName;
  /* Named from the muscles the coach picked, not from coarse areas. "Glutes + Hamstrings" is the
     distinction he is making; "Legs" throws it away. */
  if (state.route && state.route !== "resistance") return PROGRAM_REWORK_ROUTES[state.route] || currentName;
  const chosen = (state.muscles || []).length ? state.muscles : (session.spec.muscles || []);
  const shown = chosen.slice(0,3).map((muscle) => MUSCLE_LABELS[muscle] || muscle).join(" + ");
  if (!shown) return currentName;
  return shown + (chosen.length > 3 ? " +" + (chosen.length - 3) : "");
}
function applyProgramDayRework() {
  if (!currentProgram || !requireTrainerMutation("regenerate program workouts")) return false;
  const state = {...programDayReworkState,keep:[...programDayReworkState.keep],exclude:[...programDayReworkState.exclude],add:[...programDayReworkState.add],muscles:[...(programDayReworkState.muscles || [])],route:programDayReworkState.route || "resistance"};
  const lifting = (state.route || "resistance") === "resistance";
  if (lifting && !(state.muscles || []).length) { showToast("Choose at least one muscle for this day"); return false; }
  const scope = byId("programReworkScope").value, startWeek = state.weekIndex;
  const weekIndexes = scope === "single" ? [startWeek] : currentProgram.weeks.map((_,index) => index).filter((index) => scope === "all" || index >= startWeek);
  let changed = 0, firstError = "", skippedLocked = [], seed = Math.floor(Date.now() / 1000) % 100000;
  weekIndexes.forEach((weekIndex) => {
    const week = currentProgram.weeks[weekIndex], day = week && week.days[state.dayIndex]; if (!day || !day.session) return;
    /* Section 12. A locked workout is skipped rather than refused, so a sweep across weeks still
       does its job everywhere the coach left open. */
    if (programDayIsLocked(day)) { skippedLocked.push("Week " + week.number); return; }
    if (state.route === "rest") {
      day.session = null; day.rest = true; day.name = "Rest / check-in"; day.restAck = null; changed += 1; return;
    }
    const result = regenerateProgramSessionByAreas(day.session,week.phase,state,seed + state.dayIndex * 997);
    if (result.error) { firstError = firstError || result.error; return; }
    day.session = result.session; day.rest = false; day.name = programReworkDayName(result.session,state,day.name); changed += 1;
  });
  if (!changed) { showToast(firstError || (skippedLocked.length ? "Every workout in that scope is locked \u2014 unlock one to regenerate it" : "No workout could be regenerated with those filters")); return false; }
  markCurrentProgramDraft("Coach swapped the unlocked work in " + changed + " workout" + (changed === 1 ? "" : "s"));
  closeProgramDayRework(); renderProgram();
  const assigned = currentProgram.id && loadAssignedWorkouts().some((assignment) => assignment.programId === currentProgram.id && Number(assignment.programDay) === state.dayIndex + 1);
  showToast(changed + " workout" + (changed === 1 ? "" : "s") + " regenerated \u00b7 review and approve"
    + (skippedLocked.length ? " \u00b7 " + skippedLocked.join(", ") + " locked and left alone" : "")
    + (assigned ? " \u00b7 already-published copies were not silently changed" : ""));
  return true;
}
function applyProgramExerciseReplacement(context,exercise,scope) {
  if (!currentProgram || !context || !exercise) return {changed:0,skipped:0,originChanged:false,message:"Program context is unavailable"};
  const targets = programExerciseTargets(context,scope), reason = byId("programSwapReason").value.trim(), overrideMode = byId("programSwapOverride").value || "none", calibrationAction = byId("programSwapCalibration").value || "transfer";
  if (!targets.length) return {changed:0,skipped:0,originChanged:false,message:"No matching program exercises were found for that scope"};
  const hardByTarget = targets.map((target) => hardExerciseSafetyIssues(exercise,target.session.spec || {}));
  const absolute = hardByTarget.flat().filter((issue) => issue.absolute || ["safety_metadata"].includes(issue.code));
  if (absolute.length) return {changed:0,skipped:0,originChanged:false,message:"This replacement cannot be overridden: " + [...new Set(absolute.map((issue) => issue.label))].join(" · ")};
  if (hardByTarget.some((issues) => issues.length) && overrideMode === "none") return {changed:0,skipped:0,originChanged:false,message:"Choose a documented safety override or select an exercise that matches every client filter"};
  if ((overrideMode !== "none" || calibrationAction === "remove") && !reason) return {changed:0,skipped:0,originChanged:false,message:"Enter the coach reason before applying this override"};
  const original = targets[0].exercise, originalResponsibility = calibrationResponsibility(original);
  if (originalResponsibility && calibrationAction === "transfer" && original.pattern !== exercise.pattern) return {changed:0,skipped:0,originChanged:false,message:"Calibration cannot silently move to a different pattern. Choose Reassign or Remove and document why."};
  if (originalResponsibility && calibrationAction === "reassign") {
    const missing = targets.find((target) => !target.session.blocks.flatMap((block) => block.items || []).some((candidate) => candidate !== target.exercise && candidate.pattern === target.exercise.pattern && !candidate.baselineRequired));
    if (missing) return {changed:0,skipped:0,originChanged:false,message:"No other " + original.pattern.replace(/_/g," ") + " movement can own this calibration measure. Add one first or keep the calibration on the replacement."};
  }
  let changed = 0, skipped = 0, originChanged = false;
  targets.forEach((target) => {
    const duplicate = target.session.blocks.some((candidate) => (candidate.items || []).some((item) => item !== target.exercise && item.name === exercise.name));
    if (duplicate) { skipped += 1; return; }
    const responsibility = calibrationResponsibility(target.exercise), issues = hardExerciseSafetyIssues(exercise,target.session.spec || {});
    const replacement = {...exercise};
    if (issues.length && overrideMode !== "none") replacement.safetyOverride = {
      active:true,mode:overrideMode,reason,approvedAt:new Date().toISOString(),approvedBy:currentAccountIdentity().displayName,
      limitations:[...new Set(issues.map((issue) => issue.limitation).filter(Boolean))],codes:[...new Set(issues.map((issue) => issue.code))],clientAssessment:Object.fromEntries([...new Set(issues.map((issue) => issue.limitation).filter(Boolean))].map((tag) => [tag,limitationAssessmentFor(target.session.spec || {},tag)])),
    };
    if (!replaceExercise(target.block,target.exerciseIndex,replacement)) return;
    const inserted = target.block.items[target.exerciseIndex];
    if (responsibility && calibrationAction === "transfer") restoreCalibrationResponsibility(inserted,responsibility);
    else if (responsibility && calibrationAction === "reassign") {
      const nextOwner = target.session.blocks.flatMap((candidate) => candidate.items || []).find((candidate) => candidate !== inserted && candidate.pattern === target.exercise.pattern && !candidate.baselineRequired);
      restoreCalibrationResponsibility(nextOwner,responsibility); clearCalibrationResponsibility(inserted);
    } else if (responsibility && calibrationAction === "remove") clearCalibrationResponsibility(inserted);
    rebuildBlockGroups(target.block); enrichSessionMetadata(target.session); markSessionDraft(target.session,"Exercise replaced in multi-week program"); changed += 1;
    if (target.weekIndex === Number(context.weekIndex)) originChanged = inserted && inserted.name === exercise.name;
  });
  if (changed && scope === "future" && currentProgram.setup && currentProgram.setup.profileId) {
    const profiles = loadProfiles(), index = profiles.findIndex((profile) => profile.id === currentProgram.setup.profileId);
    if (index >= 0) {
      profiles[index].exerciseSubstitutions = {...(profiles[index].exerciseSubstitutions || {}),[exerciseId(original)]:exerciseId(exercise)};
      profiles[index].updatedAt = new Date().toISOString();
      if (!writeProfiles(profiles)) return {changed:0,skipped,originChanged:false,saveFailed:true,message:"The future client substitution default could not be saved. Nothing was changed."};
      currentProgram.setup.exerciseSubstitutions = {...(currentProgram.setup.exerciseSubstitutions || {}),[exerciseId(original)]:exerciseId(exercise)};
    }
  }
  if (changed) { appendProgramEditAudit({type:"replacement",from:original.name,to:exercise.name,scope,reason:reason || "Coach replacement",overrideMode,calibrationAction,targets:changed}); markCurrentProgramDraft("Exercise replaced by coach in " + changed + " program workout" + (changed === 1 ? "" : "s")); }
  return {changed,skipped,originChanged,message:!originChanged ? "The selected exercise on this workout was not changed" : skipped ? "The replacement already exists elsewhere in part of the selected scope" : ""};
}
function applyProgramExerciseAddition(context,exercise,scope) {
  if (!currentProgram || !context || !exercise) return {changed:0,skipped:0,message:"Program context is unavailable"};
  const reason = byId("programSwapReason").value.trim(), overrideMode = byId("programSwapOverride").value || "none", refs = [];
  programWeekIndexesForScope(context.weekIndex,scope,context.dayIndex).forEach((weekIndex) => { const day = currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[context.dayIndex], block = day && day.session && day.session.blocks[context.blockIndex]; if (day && block) refs.push({weekIndex,day,session:day.session,block}); });
  const hardByTarget = refs.map((target) => hardExerciseSafetyIssues(exercise,target.session.spec || {})), absolute = hardByTarget.flat().filter((issue) => issue.absolute || ["safety_metadata"].includes(issue.code));
  if (absolute.length) return {changed:0,skipped:0,message:"This exercise cannot be added: " + [...new Set(absolute.map((issue) => issue.label))].join(" · ")};
  if (hardByTarget.some((issues) => issues.length) && overrideMode === "none") return {changed:0,skipped:0,message:"Choose a documented safety override or select an exercise that matches every client filter"};
  if (overrideMode !== "none" && !reason) return {changed:0,skipped:0,message:"Enter the coach reason before applying this override"};
  let changed = 0, skipped = 0;
  refs.forEach((target,index) => {
    if (target.session.blocks.some((block) => (block.items || []).some((item) => item.name === exercise.name))) { skipped += 1; return; }
    const issues = hardByTarget[index], added = {...exercise,rx:{...(exercise.rx || target.block.rx || {})}};
    if (issues.length) added.safetyOverride = {active:true,mode:overrideMode,reason,approvedAt:new Date().toISOString(),approvedBy:currentAccountIdentity().displayName,limitations:[...new Set(issues.map((issue) => issue.limitation).filter(Boolean))],codes:[...new Set(issues.map((issue) => issue.code))]};
    target.block.items.push(added); rebuildBlockGroups(target.block); enrichSessionMetadata(target.session); markSessionDraft(target.session,"Exercise added by coach"); changed += 1;
  });
  if (changed && scope === "future" && currentProgram.setup && currentProgram.setup.profileId) {
    const profiles = loadProfiles(), index = profiles.findIndex((profile) => profile.id === currentProgram.setup.profileId), phaseKey = context.block && context.block.key;
    if (index >= 0 && phaseKey) {
      const existing = profiles[index].programPhaseAdditions && profiles[index].programPhaseAdditions[phaseKey] || [];
      profiles[index].programPhaseAdditions = {...(profiles[index].programPhaseAdditions || {}),[phaseKey]:[...new Set([...existing,exerciseId(exercise)])]};
      profiles[index].updatedAt = new Date().toISOString();
      if (!writeProfiles(profiles)) return {changed:0,skipped,saveFailed:true,message:"The future client exercise default could not be saved. Nothing was changed."};
    }
  }
  if (changed) { appendProgramEditAudit({type:"addition",exercise:exercise.name,scope,reason:reason || "Coach addition",overrideMode,targets:changed}); markCurrentProgramDraft("Exercise added by coach in " + changed + " program workout" + (changed === 1 ? "" : "s")); }
  return {changed,skipped,message:changed ? "" : "The exercise already exists in the selected workout"};
}
function openProgramSupersetEditor(weekIndex,dayIndex,blockIndex) {
  if (!currentProgram || !currentProgram.weeks[weekIndex] || !currentProgram.weeks[weekIndex].days[dayIndex]) return false;
  const session = currentProgram.weeks[weekIndex].days[dayIndex].session, block = session.blocks[blockIndex]; if (!block) return false;
  const opened = openSupersetEditor(session,block,blockIndex,null,"","program");
  if (opened && supersetEditorContext) Object.assign(supersetEditorContext,{weekIndex:Number(weekIndex),dayIndex:Number(dayIndex),blockIndex:Number(blockIndex)});
  paintProgramScopeImpact("supersetProgramScope");
  return opened;
}
function clearProgramSupersets(weekIndex,dayIndex,blockIndex) {
  if (!currentProgram || !currentProgram.weeks[weekIndex] || !currentProgram.weeks[weekIndex].days[dayIndex]) return false;
  const session = currentProgram.weeks[weekIndex].days[dayIndex].session, block = session.blocks[blockIndex]; if (!block) return false;
  return clearBlockSupersets(session,block,"program");
}
/* ---------- locks (spec section 12) ---------- */
/* Locking is not a change to the prescription, so it does NOT push the program back to draft.
   Nothing the client sees moves; what moves is what regeneration is allowed to touch. */
function toggleProgramExerciseLock(weekIndex,dayIndex,blockIndex,exerciseIndex) {
  const day = currentProgram && currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[dayIndex];
  const exercise = day && day.session && day.session.blocks[blockIndex] && day.session.blocks[blockIndex].items[exerciseIndex];
  if (!exercise) return false;
  if (programDayIsLocked(day)) { showToast("The whole workout is locked \u2014 unlock it to set single exercises"); return false; }
  exercise.locked = !exercise.locked;
  renderProgram();
  showToast(exercise.name + (exercise.locked ? " locked \u2014 regeneration will leave it alone" : " unlocked"));
  return true;
}
function toggleProgramBlockLock(weekIndex,dayIndex,blockIndex) {
  const day = currentProgram && currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[dayIndex];
  const block = day && day.session && day.session.blocks[blockIndex];
  if (!block) return false;
  if (programDayIsLocked(day)) { showToast("The whole workout is locked \u2014 unlock it to set single phases"); return false; }
  const next = !programBlockIsLocked(day,block);
  (block.items || []).forEach((exercise) => { exercise.locked = next; });
  renderProgram();
  showToast(block.title + (next ? " locked \u2014 " + (block.items || []).length + " exercises" : " unlocked"));
  return true;
}
function toggleProgramDayLock(weekIndex,dayIndex) {
  const day = currentProgram && currentProgram.weeks[weekIndex] && currentProgram.weeks[weekIndex].days[dayIndex];
  if (!day) return false;
  day.locked = !day.locked;
  renderProgram();
  showToast(day.name + (day.locked ? " locked \u2014 nothing automatic will change it" : " unlocked"));
  return true;
}
function toggleProgramWeekLock(weekIndex) {
  const week = currentProgram && currentProgram.weeks[weekIndex];
  if (!week) return false;
  const next = !programWeekIsLocked(week);
  (week.days || []).forEach((day) => { day.locked = next; });
  renderProgram();
  showToast("Week " + week.number + (next ? " locked \u2014 " + (week.days || []).length + " workouts" : " unlocked"));
  return true;
}
/* ---------- week copy and paste ---------- */
/* Holds one week's days, not a reference to them, so editing the source week after copying does
   not change what is on the clipboard. Cleared when a new program is generated. */
let programWeekClipboard = null;

/* The base sessions a program was generated from are not stored anywhere: `bases` is a local
   inside generateProgram and is discarded. So a progressed paste cannot re-run
   progressSession(base, targetPhase). It applies the DIFFERENCE between the two weeks' phases
   instead. adjustSetCount and shiftEffort are both additive, so source + (target - source)
   lands on the same numbers that base + target would have - and unlike a rebuild from a base it
   carries every edit the coach made. */
function programProgressionDelta(fromPhase, toPhase) {
  const from = fromPhase || {}, to = toPhase || {};
  const delta = {
    setDelta: (Number(to.setDelta) || 0) - (Number(from.setDelta) || 0),
    rirShift: (Number(to.rirShift) || 0) - (Number(from.rirShift) || 0),
    note: to.note || "",
    /* Absolute, not a delta. A source week that is already deloaded must not be cut a second time. */
    deload: Boolean(to.deload) && !from.deload,
  };
  /* Starter and Return phases name an absolute effort target rather than a nudge off a base, so
     it passes straight through and the shift is dropped. */
  if (Array.isArray(to.rirTarget)) { delta.rirTarget = [...to.rirTarget]; delta.rirShift = 0; }
  return delta;
}
/* Spec section 17: completed work is never rewritten. A week the client has started or finished
   is read-only, whatever the coach does in the draft. */
function programWeekLockReason(weekIndex) {
  const week = currentProgram && currentProgram.weeks && currentProgram.weeks[weekIndex];
  if (!week) return "That week is not part of this program";
  if (!currentProgram.id) return "";
  let assignments = [];
  try { assignments = loadAssignedWorkouts() || []; } catch (error) { return ""; }
  const started = assignments.some((assignment) => assignment.programId === currentProgram.id
    && Number(assignment.programWeek) === Number(week.number)
    && ["in_progress", "completed", "reviewed"].includes(assignmentStatus(assignment)));
  return started ? "Week " + week.number + " has already been trained \u2014 finished work is never rewritten" : "";
}
function copyProgramWeek(weekIndex) {
  const week = currentProgram && currentProgram.weeks && currentProgram.weeks[weekIndex];
  if (!week) return false;
  programWeekClipboard = {
    number: week.number,
    phaseName: week.phase && (week.phase.reviewTitle || week.phase.name) || "Training",
    phase: JSON.parse(JSON.stringify(week.phase || {})),
    days: JSON.parse(JSON.stringify(week.days || [])),
  };
  renderProgram();
  showToast("Week " + week.number + " copied \u2014 open the week you want it in, then paste");
  return true;
}
function clearProgramWeekClipboard() {
  programWeekClipboard = null;
  if (currentProgram) renderProgram();
  return true;
}
/* mode "exact" leaves every number as the coach left it in the source week. mode "progressed"
   applies the target week's phase on top. */
function pasteProgramWeek(weekIndex, mode) {
  if (!requireTrainerMutation("edit program weeks")) return false;
  if (!currentProgram || !currentProgram.weeks) return false;
  if (!programWeekClipboard) { showToast("Copy a week first"); return false; }
  const week = currentProgram.weeks[weekIndex];
  if (!week) return false;
  if (Number(week.number) === Number(programWeekClipboard.number)) { showToast("Week " + week.number + " is the week you copied"); return false; }
  const locked = programWeekLockReason(weekIndex);
  if (locked) { showToast(locked); return false; }
  const progressed = mode === "progressed", lockedDays = [];
  const delta = progressed ? programProgressionDelta(programWeekClipboard.phase, week.phase) : null;
  /* finalizeGeneratedSession is deliberately NOT called here. applySavedExerciseProgramming
     inside it reapplies the profile's stored prescriptions and substitutions, which would undo
     the very edits the coach copied. enrichSessionMetadata is the safe part - it only refreshes
     derived readouts and ids. */
  week.days = programWeekClipboard.days.map((day, index) => {
    const copy = JSON.parse(JSON.stringify(day));
    if (progressed && copy.session) copy.session = progressSession(copy.session, delta);
    if (copy.session) {
      copy.session.pastedFrom = { week: programWeekClipboard.number, mode: progressed ? "progressed" : "exact" };
      enrichSessionMetadata(copy.session);
    }
    const existing = week.days && week.days[index];
    /* A locked workout in the target week is not overwritten - that is what the lock is for. */
    if (programDayIsLocked(existing)) { lockedDays.push(existing.name); return existing; }
    /* The target week keeps its own day name if the coach renamed it there. */
    if (existing && existing.renamedByCoach) { copy.name = existing.name; copy.renamedByCoach = true; }
    return copy;
  });
  markCurrentProgramDraft("Coach pasted Week " + programWeekClipboard.number + " into Week " + week.number + (progressed ? " with its progression" : " exactly"));
  renderProgram();
  /* A deload source cannot be un-deloaded. progressSession dropped its finisher, plyo and power
     blocks and shortened the rest, and none of that is recoverable from what is left. */
  const lostStructure = progressed && programWeekClipboard.phase && programWeekClipboard.phase.deload && !week.phase.deload;
  showToast("Week " + programWeekClipboard.number + " pasted into Week " + week.number
    + (progressed ? " \u00b7 " + (week.phase && week.phase.name || "this week") + "'s progression applied" : " \u00b7 exact copy")
    + (lockedDays.length ? " \u00b7 " + lockedDays.join(", ") + " locked and left alone" : "")
    + (lostStructure ? " \u00b7 it came from a deload week, so the finisher and power work it had dropped are still missing" : ""));
  return true;
}
function selectFocusedProgramWeek(index) {
  if (!currentProgram || !currentProgram.weeks.length) return false;
  focusedProgramWeekIndex = Math.max(0,Math.min(currentProgram.weeks.length - 1,Number(index) || 0));
  focusedProgramDayIndex = 0;
  renderProgram();
  return true;
}
function selectFocusedProgramDay(weekIndex,dayIndex) {
  if (!currentProgram || !currentProgram.weeks[weekIndex] || !currentProgram.weeks[weekIndex].days[dayIndex]) return false;
  focusedProgramWeekIndex = Number(weekIndex) || 0;
  focusedProgramDayIndex = Number(dayIndex) || 0;
  renderProgram();
  return true;
}
function focusedProgramWorkspaceHtml(program,savedAssignments,approved,starter) {
  focusedProgramWeekIndex = Math.max(0,Math.min(program.weeks.length - 1,Number(focusedProgramWeekIndex) || 0));
  const week = program.weeks[focusedProgramWeekIndex];
  focusedProgramDayIndex = Math.max(0,Math.min(week.days.length - 1,Number(focusedProgramDayIndex) || 0));
  const day = week.days[focusedProgramDayIndex], session = day.session || {}, blocks = session.blocks || [], exerciseCount = blocks.reduce((total,block) => total + (block.items || []).length,0);
  const weekTools = programWeekToolbarHtml(program, focusedProgramWeekIndex);
  const weekTabs = '<nav class="focused-program-week-tabs" aria-label="Program weeks">' + program.weeks.map((item,index) => '<button class="focused-program-week-tab ' + (index === focusedProgramWeekIndex ? 'on' : '') + '" type="button" aria-pressed="' + (index === focusedProgramWeekIndex) + '" onclick="selectFocusedProgramWeek(' + index + ')"><b>Week ' + item.number + '</b><span>' + escapeHtml(item.phase && (item.phase.reviewTitle || item.phase.name) || 'Training') + '</span></button>').join('') + '</nav>';
  const checkpoint = week.reviewRequired ? '<div class="' + (starter ? 'starter-checkpoint' : 'formal-review-box') + '"><b>' + escapeHtml(week.phase.reviewTitle || 'Coach review') + '</b><p>' + escapeHtml(week.phase.reviewPrompt || 'Review adherence, pain, readiness, performance, technique, preferences, and goals before starting the next block.') + '</p></div>' : '';
  const dayRail = '<nav class="focused-program-day-rail" aria-label="Week ' + week.number + ' training days"><p>Select a workout day</p>' + week.days.map((item,index) => {
    const assigned = savedAssignments.some((assignment) => Number(assignment.programWeek) === week.number && Number(assignment.programDay) === index + 1), itemSession = item.session || {}, itemBlocks = itemSession.blocks || [], itemCount = itemBlocks.reduce((total,block) => total + (block.items || []).length,0), mode = programDayIsRest(item) ? 'Rest' : itemSession.calibration ? itemSession.calibration.supportSession ? 'Foundation' : 'Evidence' : itemBlocks.length + ' phases';
    return '<button class="focused-program-day-button ' + (index === focusedProgramDayIndex ? 'on' : '') + '" type="button" aria-pressed="' + (index === focusedProgramDayIndex) + '" onclick="selectFocusedProgramDay(' + focusedProgramWeekIndex + ',' + index + ')"><span class="focused-program-day-number">' + (index + 1) + '</span><span class="focused-program-day-copy"><b>' + escapeHtml(item.name) + '</b><span>' + escapeHtml(programDayIsRest(item) ? 'No workout · check-in only' : mode + ' · ' + itemCount + ' exercises') + '</span></span>'
      + (programDayRestWarnings(focusedProgramWeekIndex,index).length ? '<span class="focused-program-day-warn" title="Less than 48 hours of rest">48h</span>' : '')
      + '<span class="focused-program-day-state ' + (programDayIsLocked(item) ? 'locked' : assigned ? 'done' : '') + '">' + (programDayIsLocked(item) ? 'Locked' : assigned ? 'Assigned' : 'Draft') + '</span></button>';
  }).join('') + '</nav>';
  const assigned = savedAssignments.some((assignment) => Number(assignment.programWeek) === week.number && Number(assignment.programDay) === focusedProgramDayIndex + 1), calibrationMode = session.calibration ? session.calibration.supportSession ? 'Foundation workout' : 'Calibration evidence' : 'Coach-built workout';
  const dayLocked = programDayIsLocked(day);
  /* A rest day has no workout to render. Its own panel, with the one thing he can do from here. */
  const restPanel = programDayIsRest(day)
    ? '<article class="focused-program-detail rest"><header class="focused-program-day-head"><div><div class="result-label">Week '
      + week.number + ' \u00b7 Day ' + (focusedProgramDayIndex + 1) + ' of ' + week.days.length
      + '</div><h3>' + escapeHtml(day.name || "Rest / check-in") + '</h3>'
      + '<p>No workout is published for this day. The client is asked how they are feeling and can skip it without it counting against them.</p></div>'
      + '<div class="tool-actions"><button class="small-btn" type="button" onclick="openProgramDayRework(' + focusedProgramWeekIndex + ',' + focusedProgramDayIndex + ')">Make this a workout again</button></div>'
      + '</header></article>'
    : '';
  const selectedDay = restPanel || '<article class="focused-program-detail' + (dayLocked ? ' locked' : '') + '"><header class="focused-program-day-head"><div><div class="result-label">Week ' + week.number + ' · Day ' + (focusedProgramDayIndex + 1) + ' of ' + week.days.length + '</div><h3>' + escapeHtml(day.name) + '</h3><p>' + escapeHtml(day.purpose || week.phase && week.phase.directive || 'Complete the phases in order and preserve the assigned technique, effort, and rest targets.') + '</p><div class="focused-program-day-meta"><span>' + escapeHtml(calibrationMode) + '</span><span>' + blocks.length + ' phases</span><span>' + exerciseCount + ' exercises</span><span>' + escapeHtml(String(program.setup.minutes || 60)) + ' min target</span></div></div><div class="tool-actions"><button class="small-btn" type="button" onclick="openProgramStructureEditor(' + focusedProgramWeekIndex + ',' + focusedProgramDayIndex + ',null)">Edit workout details</button><button class="small-btn primary" type="button" onclick="openProgramDayRework(' + focusedProgramWeekIndex + ',' + focusedProgramDayIndex + ')">Regenerate this workout</button><button class="small-btn' + (dayLocked ? ' on' : '') + '" type="button" onclick="toggleProgramDayLock(' + focusedProgramWeekIndex + ',' + focusedProgramDayIndex + ')">' + (dayLocked ? 'Unlock this workout' : 'Lock this workout') + '</button><button class="small-btn" type="button" onclick="printProgram()">Print program</button></div></header>' + programRestBannerHtml(focusedProgramWeekIndex,focusedProgramDayIndex) + '<div class="focused-program-phases">' + blocks.map((block,index) => programBlockHtml(block,focusedProgramWeekIndex,focusedProgramDayIndex,index)).join('') + '</div><footer class="focused-program-day-foot"><div class="program-day-assignment ' + (assigned ? 'done' : '') + '">' + (assigned ? 'Registered to client' : 'Not assigned yet') + '</div>' + (approved && !program.calibration ? '<button class="small-btn primary" type="button" onclick="saveAndAssignCurrentProgram(' + week.number + ')">Assign all of Week ' + week.number + '</button>' : '<span class="result-note">' + (program.calibration ? 'Use the calibration-week assignment button above to keep the full first week together.' : 'Coach approval is required before assignment.') + '</span>') + '</footer></article>';
  return '<section class="focused-program-workspace">' + weekTabs + weekTools + checkpoint + '<div class="focused-program-shell">' + dayRail + selectedDay + '</div></section>';
}
/* Section 9: build week 1, get it right, then carry it forward. Three actions, no modal - copy
   the week you are on, then paste it into another week either exactly as you left it or with
   that week's own progression laid on top. */
function programWeekToolbarHtml(program, weekIndex) {
  const week = program.weeks[weekIndex];
  const locked = programWeekLockReason(weekIndex);
  const held = programWeekClipboard;
  const isSource = held && Number(held.number) === Number(week.number);
  const weekLocked = programWeekIsLocked(week);
  const counts = programLockedCount(program);
  const lockNote = counts.days || counts.exercises
    ? ' Locked: ' + [counts.days ? counts.days + ' workout' + (counts.days === 1 ? '' : 's') : '', counts.exercises ? counts.exercises + ' exercise' + (counts.exercises === 1 ? '' : 's') : ''].filter(Boolean).join(' and ') + ' \u2014 regeneration and sweeps leave those alone.'
    : '';
  const copyBtn = '<button class="small-btn" type="button" onclick="copyProgramWeek(' + weekIndex + ')">'
    + (isSource ? 'Copied' : 'Copy Week ' + week.number) + '</button>'
    + '<button class="small-btn' + (weekLocked ? ' on' : '') + '" type="button" onclick="toggleProgramWeekLock(' + weekIndex + ')">'
    + (weekLocked ? 'Unlock Week ' + week.number : 'Lock Week ' + week.number) + '</button>';
  if (!held) return '<div class="program-week-tools' + (weekLocked ? ' locked' : '') + '"><span class="program-week-tools-label">Week ' + week.number + (weekLocked ? ' \u00b7 locked' : '') + '</span><div class="tool-actions">' + copyBtn
    + '</div><span class="program-week-tools-note">Copy a week to reuse it \u2014 paste it into another week exactly, or with that week\u2019s progression applied.' + escapeHtml(lockNote) + '</span></div>';
  const note = isSource ? 'On the clipboard. Open the week you want it in.'
    : locked ? locked
    : 'Exact keeps every number as you left it. With progression lays Week ' + week.number + '\u2019s own sets and effort on top.' + lockNote;
  const paste = isSource || locked ? '' : '<button class="small-btn primary" type="button" onclick="pasteProgramWeek(' + weekIndex + ',&quot;exact&quot;)">Paste exact into Week ' + week.number + '</button>'
    + '<button class="small-btn primary" type="button" onclick="pasteProgramWeek(' + weekIndex + ',&quot;progressed&quot;)">Paste with progression</button>';
  return '<div class="program-week-tools' + (locked ? ' locked' : '') + '"><span class="program-week-tools-label">Week ' + held.number + ' \u00b7 ' + escapeHtml(held.phaseName) + ' copied</span><div class="tool-actions">'
    + copyBtn + paste + '<button class="small-btn" type="button" onclick="clearProgramWeekClipboard()">Clear</button>'
    + '</div><span class="program-week-tools-note">' + escapeHtml(note) + '</span></div>';
}
/* A greyed button still asks to be read, and four of them crowd out the one that matters. A control
   that cannot do anything yet is not shown at all; it appears at the step where it applies. */
function showProgramButton(button, shown) {
  if (!button) return;
  button.hidden = !shown;
  button.disabled = !shown;
  button.setAttribute("aria-disabled", String(!shown));
}

function syncProgramActionControls() {
  const hasProgram = Boolean(currentProgram), approved = Boolean(currentProgram && currentProgram.approval && currentProgram.approval.status === "approved");
  const approve = byId("programApproveBtn"), print = byId("programPrintBtn"), assign = byId("programSaveBtn"), saveOnly = byId("programSaveOnlyBtn");
  showProgramButton(approve, hasProgram && !approved);
  showProgramButton(print, hasProgram);
  showProgramButton(assign, approved);
  showProgramButton(saveOnly, approved);
  paintProgramEntryButtons();
  return approved;
}
function renderProgram() {
  const out = byId("programOutput");
  if (!currentProgram) { out.className = "empty-state"; out.textContent = "Choose the client details and build a program."; syncProgramActionControls(); return; }
  const p = currentProgram;
  out.className = "";
  const approved = p.approval && p.approval.status === "approved";
  const starter = p.setup.programMode === "starter" || p.starter;
  const continuityCopy = p.calibration ? "Only the marked anchors collect goal-specific evidence. The rest remains useful training, and no max testing is required." : (p.setup.templateTitle ? (p.setup.templateFit && p.setup.templateFit.applied === false
      ? "Built for " + p.setup.templateTitle + ", but its day structure was not used \u2014 " + p.setup.templateFit.note + " "
      : "Adapted from " + p.setup.templateTitle + ". "
        + (p.setup.templateFit && p.setup.templateFit.note ? p.setup.templateFit.note + " " : "")
        + (p.setup.templateProgression ? p.setup.templateProgression + " " : "")) : "") + (starter ? "The same day templates repeat for all three weeks; only the prescription progresses. Week 1 includes a client fit review." : "Compounds stay consistent through the four-week phase; accessories rotate every two weeks.");
  const savedAssignments = p.id ? loadAssignedWorkouts().filter((item) => item.programId === p.id) : [];
  const versionLabel = 'Version ' + Number(p.versionNumber || 1) + ' · ' + String(p.lifecycle || (savedAssignments.length ? 'published' : approved ? 'approved' : 'draft')).replace(/_/g,' ');
  const profile = loadProfiles().find((item) => item.id === p.profileId || item.id === p.setup.profileId) || loadProfiles().find((item) => clientMatches(item.name,p.setup.client)), tailoredUnlocked = profile && baselineCanTailor(profile);
  const saveAssign = byId("programSaveBtn"); if (saveAssign) saveAssign.textContent = p.calibration ? "Save & assign calibration week" : "Save & assign full program";
  const assignmentActions = approved ? p.calibration
    ? '<div class="program-assignment-actions"><button class="small-btn primary" onclick="saveAndAssignCurrentProgram(\'all\')">Assign calibration week (' + p.setup.days + ' workout' + (p.setup.days === 1 ? '' : 's') + ')</button>' + (savedAssignments.length ? '<span class="program-assignment-state">' + savedAssignments.length + ' of ' + p.setup.days + ' workouts registered</span>' : '') + '</div>'
    : '<div class="program-assignment-actions"><button class="small-btn primary" onclick="saveAndAssignCurrentProgram(\'all\')">Assign full program</button><button class="small-btn" onclick="saveAndAssignCurrentProgram(\'week1\')">Assign Week 1 only</button>' + (p.weeks.length > 1 ? '<button class="small-btn" onclick="saveAndAssignCurrentProgram(\'remaining\')">Assign Weeks 2–' + p.weeks.length + '</button>' : '') + (savedAssignments.length ? '<span class="program-assignment-state">' + savedAssignments.length + ' workout' + (savedAssignments.length === 1 ? '' : 's') + ' registered</span>' : '') + '</div>' : '';
  /* NOT approval-gated, unlike the assign buttons beside it. He calls this control heavily
     used, and when a programme starts is something he decides while building it, not after
     a separate approval step. Nothing it does needs approval: no assignments exist before
     then, so there is nothing to re-date and the impact counts read zero. */
  const scheduleControl = (p.weeks && p.weeks.length) ? programScheduleControlHtml(p) : '';
  const assignmentNotice = programAssignmentNotice ? '<div class="program-assignment-notice" role="alert"><b>Assignment needs attention</b>' + escapeHtml(programAssignmentNotice) + '</div>' : '';
  const calibrationNextStep = p.calibration ? '<section class="program-calibration-summary"><b>' + (tailoredUnlocked ? 'Baseline verified · tailored programming unlocked' : 'What happens next') + '</b>' + (tailoredUnlocked ? 'The coach-verified baseline is available. Keep building one workout at a time, now fully tailored to this client.' : 'Assign this workout. Once the client completes it and a coach reviews it, build the next one — any remaining baseline anchors are added automatically until the baseline is complete.') + '</section>' : '';
  out.innerHTML = '<article class="utility-card"><div class="utility-head"><div><h3 class="utility-title">' + escapeHtml(p.setup.client) + ' · ' + escapeHtml(p.setup.goals.map((g) => GOALS[g].label).join(" + ")) + '</h3><div class="program-summary"><span><b>' + p.setup.weeks + '</b> week' + (p.setup.weeks === 1 ? '' : 's') + '</span><span><b>' + p.setup.days + '</b> day' + (p.setup.days === 1 ? '' : 's') + '/week</span><span><b>' + EXP_LABEL(p.setup.experience) + '</b> experience</span><span><b>' + escapeHtml(TRAINING_ROUTES[resolvedTrainingRoute(p.setup)].title) + '</b> route</span><span><b>' + p.setup.minutes + ' min</b> sessions</span><span><b>' + escapeHtml(versionLabel) + '</b></span></div>' + (p.calibration ? '<div class="program-calibration-summary"><b>Embedded calibration · useful training first</b>The marked anchors collect ' + escapeHtml((p.setup.baselineRequiredDomains || []).map((domain) => BASELINE_DOMAIN_LABELS[domain] || domain).join(' · ')) + '. Once those sets are logged, a trainer verifies the evidence and unlocks the tailored phase.</div>' : '') + '<div class="draft-status ' + (approved ? 'approved' : 'draft') + '"><b>' + (approved ? 'Coach approved ' + (p.calibration ? 'calibration' : 'program') : (p.calibration ? 'Calibration draft' : 'Program draft') + ' · approval required') + '</b><span>' + escapeHtml(continuityCopy) + '</span></div></div><span class="wave-badge">' + (p.calibration ? 'Baseline' : 'Program') + '</span></div></article>'
    + assignmentNotice + scheduleControl + assignmentActions + calibrationNextStep
    + focusedProgramWorkspaceHtml(p,savedAssignments,approved,starter);
  syncProgramActionControls();
}
function printProgram() { if (currentProgram) window.print(); }
function syncApprovedProgramToAssignments(program) {
  if (!program || !program.id || !program.approval || program.approval.status !== "approved") return 0;
  const assignments = loadAssignedWorkouts(); let synced = 0;
  assignments.forEach((assignment) => {
    if (assignment.programId !== program.id || assignmentStatus(assignment) !== "assigned") return;
    /* A lead-in day is a copy of week 1's same weekday, so it re-syncs from week 1. */
    const weekNumber = Number(assignment.programWeek) === 0 ? 1 : Number(assignment.programWeek);
    const week = (program.weeks || []).find((item) => Number(item.number) === weekNumber);
    const day = week && week.days && week.days[Number(assignment.programDay) - 1]; if (!day || !day.session) return;
    const workout = {type:"solo",data:JSON.parse(JSON.stringify(day.session)),edits:{}}; assignSessionIds(workout);
    workout.data.spec = {...(workout.data.spec || {}),client:assignment.client,profileId:assignment.profileId};
    assignment.session = workout; assignment.programDayName = day.name;
    assignment.phaseName = assignment.leadIn ? "Lead-in" : (week.phase && week.phase.name || assignment.phaseName || "");
    assignment.syncedFromProgramAt = new Date().toISOString(); assignment.syncedFromProgramVersion = Number(program.versionNumber || 1); synced += 1;
  });
  if (synced) writeAssignedWorkouts(assignments);
  return synced;
}
function approveCurrentProgram() {
  if (!requireTrainerMutation("approve programs") || !currentProgram) return false;
  const intakeProfile = loadProfiles().find((item) => item.id === currentProgram.setup.profileId) || loadProfiles().find((item) => clientMatches(item.name,currentProgram.setup.client));
  /* Was a hard block. Calibration is optional now, so this only tells the coach what they have. */
  if (intakeProfile && !currentProgram.calibration && !baselineCanTailor(intakeProfile)) showToast("Approving without a verified baseline");
  const sessions = currentProgram.weeks.flatMap((week) => week.days.filter((day) => !programDayIsRest(day)).map((day) => day.session));
  sessions.forEach((session) => { session.audit = auditWorkout(session); });
  if (currentProgram.calibration) {
    const calibrationExercises = sessions.flatMap((session) => (session.blocks || []).flatMap((block) => block.items || [])).filter((exercise) => calibrationResponsibility(exercise));
    const present = new Set(calibrationExercises.flatMap((exercise) => exercise.baselineDomains || [])), required = currentProgram.setup.baselineRequiredDomains || [], missing = required.filter((domain) => !present.has(domain));
    const expectedMajor = Number(currentProgram.setup.majorLiftCalibrationAnchors || 0), actualMajor = calibrationExercises.filter((exercise) => exercise.baselineMeasure === "major_lift").length;
    if (missing.length || actualMajor < expectedMajor) { showToast("Calibration approval blocked — reassign " + [...missing.map((domain) => BASELINE_DOMAIN_LABELS[domain] || domain),...(actualMajor < expectedMajor ? [(expectedMajor - actualMajor) + " major-lift anchor" + (expectedMajor - actualMajor === 1 ? "" : "s")] : [])].join(" · ")); return false; }
  }
  const failed = sessions.filter((session) => !session.audit.pass);
  /* A bare count told the coach nothing and no screen renders the audit, so there was no way to
     find out which day failed or why. Name them. */
  if (failed.length) {
    const why = [...new Set(failed.flatMap((session) => session.audit && session.audit.safety || []))];
    const where = failed.slice(0,3).map((session) => session.label || session.title || "a session").join(", ");
    showToast("Cannot approve yet - " + where + (failed.length > 3 ? " and " + (failed.length - 3) + " more" : "")
      + (why.length ? ": " + why.slice(0,2).join(" · ") : ""));
    renderProgram(); return false;
  }
  const approvedAt = new Date().toISOString(), approvedBy = currentAccountIdentity().displayName; sessions.forEach((session) => { session.approval = { ...(session.approval || {}),status:"approved",approvedAt,approvedBy,auditScore:session.audit.score }; }); currentProgram.approval = { status:"approved",approvedAt,approvedBy }; currentProgram.lifecycle = "approved"; programAssignmentNotice = "";
  const saved = saveCurrentProgram(true); if (!saved) return false;
  const synced = syncApprovedProgramToAssignments(saved);
  renderProgram(); syncProgramActionControls(); showToast("Coach approved and saved the program" + (synced ? " · " + synced + " not-yet-started assignment" + (synced === 1 ? " was" : "s were") + " updated" : " · assignment controls are now unlocked")); return true;
}
function saveCurrentProgram(silent) {
  if (!requireTrainerMutation("save programs to client records")) return null;
  if (!currentProgram) return;
  if (!currentProgram.approval || currentProgram.approval.status !== "approved") { showToast("Coach approval is required before saving this program"); return null; }
  const p = currentProgram, wasNew = !p.id;
  const programs = loadSavedPrograms(), saved = JSON.parse(JSON.stringify(p)), profile = loadProfiles().find((item) => item.id === p.setup.profileId) || loadProfiles().find((item) => clientMatches(item.name,p.setup.client));
  saved.profileId = profile && profile.id || p.setup.profileId || "";
  const existing = programs.findIndex((item) => ((item.profileId && item.profileId === saved.profileId) || clientMatches(item.setup && item.setup.client,p.setup.client)) && Boolean(item.calibration) === Boolean(saved.calibration)), previous = existing >= 0 ? programs[existing] : null;
  const changed = Boolean(previous && programComparableJson(previous) !== programComparableJson(saved));
  saved.id = saved.id || (previous && previous.id) || "program-" + Date.now();
  saved.versions = previous ? JSON.parse(JSON.stringify(previous.versions || [])) : JSON.parse(JSON.stringify(saved.versions || []));
  if (previous && changed) saved.versions.unshift(programRevisionSnapshot(previous,saved.approval && saved.approval.changeReason || 'Program revised by coach'));
  saved.versions = saved.versions.slice(0,20);
  saved.versionNumber = previous ? Number(previous.versionNumber || 1) + (changed ? 1 : 0) : Number(saved.versionNumber || 1);
  saved.savedAt = new Date().toISOString(); saved.savedBy = currentAccountIdentity().displayName; saved.lifecycle = changed || !previous ? "approved" : previous.lifecycle || "approved";
  if (existing >= 0) programs[existing] = saved; else programs.unshift(saved);
  if (!writeSavedPrograms(programs)) return null;
  currentProgram = JSON.parse(JSON.stringify(saved));
  if (wasNew) addProgressEntry({ type: "program", client: p.setup.client, profileId:saved.profileId, label: p.setup.goals.map((g) => GOALS[g].label).join(" + ") + " program", value: p.setup.weeks + " weeks · " + p.setup.days + " days/week", note: "Multi-week plan created" });
  if (!silent) showToast("Program saved. Use the assignment controls to register its workout days.");
  return saved;
}
/* The Monday that week 1 hangs off. `from` is the earliest day the programme may begin;
   it defaults to today, and the start-date picker passes his chosen day.

   This used to test the LAST training day of week 1 (Math.max) and only push to next
   Monday if even that had gone. Build a Mon/Tue/Thu/Sat programme on a Friday and Saturday
   was still ahead, so week 1 kept this week's Monday and Mon, Tue and Thu were published
   into the past as missed workouts before she ever saw them. It is the FIRST training day
   that decides: if week 1 cannot start in this week in full, it starts in the next one. */
function programScheduleBase(trainingDays,from) {
  const days = (trainingDays && trainingDays.length) ? trainingDays : [1];
  const origin = from ? new Date(from) : new Date(); origin.setHours(12,0,0,0);
  const weekday = origin.getDay(), monday = new Date(origin);
  monday.setDate(origin.getDate() - (weekday === 0 ? 6 : weekday - 1));   // Sunday walks back 6
  const firstWorkout = new Date(monday); firstWorkout.setDate(monday.getDate() + Math.min.apply(null,days) - 1);
  const floor = new Date(origin); floor.setHours(0,0,0,0);
  if (firstWorkout < floor) monday.setDate(monday.getDate() + 7);
  return monday;
}
/* He thinks in "the day she starts", not in week anchors, so the picker shows and takes
   the first workout date and this converts between the two. */
function programFirstWorkoutDate(base,trainingDays) {
  const days = (trainingDays && trainingDays.length) ? trainingDays : [1];
  return scheduledDateForProgram(base,1,Math.min.apply(null,days));
}
/* 1 = Monday .. 7 = Sunday, which is what scheduledDateForProgram and trainingDays use.
   getDay() puts Sunday at 0, and every date bug in this file has started there. */
function programWeekdayOf(date) { const day = date.getDay(); return day === 0 ? 7 : day; }
function programSortedTrainingDays(trainingDays) {
  const days = (trainingDays || []).map(Number).filter((day) => day >= 1 && day <= 7);
  return days.length ? [...new Set(days)].sort((a,b) => a - b) : [1];
}
/* His rule, 2026-12-11: "her next training day that has not happened yet". Not next Monday,
   and not the next occurrence of her first training day. He said it plainly -- today is a
   Friday, she trains Mon/Tue/Thu/Sat, so she starts tomorrow and we go from there. Waiting
   for Monday throws away a day she could have trained. */
function programDefaultStartDate(trainingDays,from) {
  const days = programSortedTrainingDays(trainingDays);
  const origin = from ? new Date(from) : new Date(); origin.setHours(12,0,0,0);
  for (let step = 0; step < 7; step++) {
    const candidate = new Date(origin); candidate.setDate(origin.getDate() + step);
    if (days.includes(programWeekdayOf(candidate))) return calendarDateKey(candidate);
  }
  return calendarDateKey(origin);
}
/* Where a chosen start date puts the programme. Each programme day keeps the weekday he
   gave it -- he chose those muscles for those days with recovery spacing in mind -- so the
   pattern is never rotated to make the start date "day 1".
   If the start lands on or before the week's first training day, that whole week is still
   ahead and becomes week 1. Otherwise the days left in that week cannot form a week, so
   they become lead-in days in front and week 1 begins the following Monday. */
const LEAD_IN_MAX = 2;
function programStartChoice(trainingDays,startKey) {
  const days = programSortedTrainingDays(trainingDays);
  const date = startKey ? new Date(String(startKey) + "T12:00:00") : new Date();
  date.setHours(12,0,0,0);
  const weekday = programWeekdayOf(date), monday = new Date(date);
  monday.setDate(date.getDate() - (weekday - 1));
  /* capped:0 on this path too -- the control reads it, and an undefined would be a silent
     falsy rather than an explicit "nothing was suppressed". */
  if (weekday <= days[0]) return { base:monday, leadIn:[], capped:0 };
  const base = new Date(monday); base.setDate(monday.getDate() + 7);
  /* Capped at two. Three or more days left is a training week in disguise: the client would
     train three times before week 1 began, which is the bookkeeping this feature exists to
     remove. One or two reads as starting early; more than that waits for the real week. The
     picker lets him override, so the default only has to be the explainable one. */
  const remaining = days.filter((day) => day >= weekday);
  return { base, leadIn:remaining.length > LEAD_IN_MAX ? [] : remaining, capped:remaining.length > LEAD_IN_MAX ? remaining.length : 0 };
}
function programTrainingDaysFor(program) {
  if (!program || !program.setup) return [1];
  const profile = loadProfiles().find((item) => item.id === program.profileId || item.id === program.setup.profileId)
    || loadProfiles().find((item) => clientMatches(item.name,program.setup.client));
  return inferredTrainingDays(profile,program.setup.days);
}
/* The date he chose, or her next training day if he has not chosen one yet. */
function programStartKeyFor(program) {
  if (program && program.startsOn) return program.startsOn;
  const days = programTrainingDaysFor(program);
  /* An older programme stored only the Monday anchor. Read it rather than overwriting his
     intent with today's default. */
  if (program && program.scheduleStart) return programFirstWorkoutDate(new Date(program.scheduleStart + "T12:00:00"),days);
  return programDefaultStartDate(days);
}
/* The week-1 Monday anchor. scheduleStart keeps exactly the meaning it always had, so
   assignProgramWeeks and client-phase-track.js need no change. */
function programScheduleBaseFor(program) {
  if (program && program.scheduleStart && !program.startsOn) return new Date(program.scheduleStart + "T12:00:00");
  return programStartChoice(programTrainingDaysFor(program),programStartKeyFor(program)).base;
}
/* The first thing she actually does: a lead-in day if the start falls partway through a
   week, otherwise week 1 day 1. */
function programStartsOn(program) {
  const days = programTrainingDaysFor(program), choice = programStartChoice(days,programStartKeyFor(program));
  if (program && program.scheduleStart && !program.startsOn) return programFirstWorkoutDate(new Date(program.scheduleStart + "T12:00:00"),days);
  if (choice.leadIn.length) return programStartKeyFor(program);
  return programFirstWorkoutDate(choice.base,days);
}
/* The lead-in days a start date creates: copies of week 1's SAME weekday, placed in front.
   His call, 2026-12-11 -- she gets a lead-in day plus three full weeks rather than a first
   week with one workout in it. A rest day is not copied forward; a lead-in is an extra
   workout, and an extra rest day in front is nothing at all. */
function programLeadInPlan(program,trainingDays) {
  const days = programSortedTrainingDays(trainingDays);
  const choice = programStartChoice(days,programStartKeyFor(program));
  if (!choice.leadIn.length) return [];
  const week1 = (program && program.weeks || []).find((week) => Number(week.number) === 1);
  if (!week1) return [];
  const monday = new Date(choice.base); monday.setDate(choice.base.getDate() - 7);
  return choice.leadIn.map((weekday) => {
    const dayIndex = days.indexOf(weekday), day = (week1.days || [])[dayIndex];
    if (!day || programDayIsRest(day)) return null;
    const when = new Date(monday); when.setDate(monday.getDate() + weekday - 1);
    return { weekday,dayIndex,day,date:calendarDateKey(when) };
  }).filter(Boolean);
}
/* Which of this programme's rows a new start date would move, and which it would not.
   assignProgramWeeks returns early for in_progress / completed / reviewed rows, so work she
   has started or finished keeps its original date. He is told that before anything moves. */
function programRescheduleImpact(program) {
  const rows = (program && program.id) ? loadAssignedWorkouts().filter((item) => item.programId === program.id) : [];
  const locked = rows.filter((item) => ["in_progress","completed","reviewed"].includes(assignmentStatus(item)));
  return { total:rows.length, moving:rows.length - locked.length, locked:locked.length,
    weeks:[...new Set(rows.map((item) => Number(item.programWeek)))].filter(Number.isFinite).sort((a,b) => a - b) };
}
/* He asked not to be forced to assign on a Sunday to get the dates right: build whenever,
   say when it starts, change it later. The field (program.scheduleStart) already existed and
   was already honoured by assignProgramWeeks -- nothing let him set it. This is that control. */
function programScheduleControlHtml(program) {
  if (!program) return '';
  const days = programTrainingDaysFor(program), starts = programStartsOn(program);
  const choice = programStartChoice(days,programStartKeyFor(program));
  const leadIn = programLeadInPlan(program,days), impact = programRescheduleImpact(program);
  const today = calendarDateKey(new Date()), past = starts < today;
  const week1 = programFirstWorkoutDate(choice.base,days);
  /* Reuses the assignment row's own classes rather than inventing a style, so this sits
     in the same strip as "Assign full program" and needs nothing in styles.css. */
  return (past ? '<div class="program-assignment-notice" role="alert"><b>This program starts in the past</b>Its first workout is '
      + escapeHtml(programReadableDate(starts)) + '. Set a later date so nothing lands on her as a missed workout.</div>' : '')
    + '<div class="program-assignment-actions">'
    + '<div class="compact-field"><label for="programStartDate">First workout on</label>'
    + '<input id="programStartDate" type="date" value="' + escapeHtml(starts) + '" min="' + escapeHtml(today) + '"></div>'
    + '<button class="small-btn primary" onclick="applyProgramScheduleStart()">Set start date</button>'
    + '<span class="program-assignment-state">' + escapeHtml(programReadableDate(starts))
    + (program.startsOn || program.scheduleStart ? '' : ' \u00b7 automatic') + '</span>'
    + (leadIn.length ? '<span class="program-assignment-state">' + leadIn.length + ' lead-in day'
        + (leadIn.length === 1 ? '' : 's') + ' \u00b7 week 1 from ' + escapeHtml(programReadableDate(week1)) + '</span>' : '')
    /* Say why there is no lead-in day, so the same date never looks arbitrary twice. */
    + (choice.capped ? '<span class="program-assignment-state">' + choice.capped
        + ' training days are left this week, so her first full week starts '
        + escapeHtml(programReadableDate(week1)) + '</span>' : '')
    + (impact.total ? '<span class="program-assignment-state">' + impact.moving + ' would move'
        + (impact.locked ? ' \u00b7 ' + impact.locked + ' kept' : '') + '</span>' : '')
    + '</div>';
}
function programReadableDate(key) {
  const date = new Date(String(key) + "T12:00:00");
  return Number.isNaN(date.getTime()) ? String(key)
    : date.toLocaleDateString(undefined,{weekday:"short",day:"numeric",month:"short",year:"numeric"});
}
/* Changing the date re-dates her whole schedule, so he is shown what moves and what does
   not before it happens, and a past date is refused outright -- that is the exact condition
   that published three workouts into last week as missed. */
function applyProgramScheduleStart() {
  if (!requireTrainerMutation("change when a program starts") || !currentProgram) return null;
  const input = byId("programStartDate"); if (!input || !input.value) { showToast("Choose the date her first workout should land on"); return null; }
  const picked = input.value, today = calendarDateKey(new Date());
  if (picked < today) { showToast("Choose today or a later date \u2014 a start date in the past publishes workouts she has already missed"); return null; }
  const days = programTrainingDaysFor(currentProgram), choice = programStartChoice(days,picked);
  const week1 = programFirstWorkoutDate(choice.base,days);
  const leadIn = programLeadInPlan({...currentProgram,startsOn:picked},days);
  const lands = leadIn.length ? leadIn[0].date : week1;
  if (picked === (currentProgram.startsOn || "")) { showToast("Already starting " + programReadableDate(lands)); return null; }
  const impact = programRescheduleImpact(currentProgram);
  const moved = lands !== picked
    ? "\n\nShe trains on set weekdays, so the first workout lands on " + programReadableDate(lands) + " rather than " + programReadableDate(picked) + "." : "";
  /* Every programme day keeps the weekday he gave it. Where the start falls partway through
     a week, the days left in that week come across as copies in front rather than week 1
     being published with its earlier days already gone. */
  const lead = leadIn.length
    ? "\n\n" + leadIn.length + " lead-in day" + (leadIn.length === 1 ? "" : "s") + " in front ("
      + leadIn.map((entry) => entry.day.name).join(", ") + "), copied from week 1. Week 1 itself then begins "
      + programReadableDate(week1) + "." : "";
  if (impact.moving || leadIn.length) {
    const warning = "Move this program to start " + programReadableDate(lands) + "?" + moved + lead
      + (impact.moving ? "\n\n" + impact.moving + " pending workout" + (impact.moving === 1 ? "" : "s") + " will be re-dated." : "")
      + (impact.locked ? "\n" + impact.locked + " already started or completed will keep their original dates." : "");
    if (!window.confirm(warning)) return null;
  }
  currentProgram.startsOn = picked;
  currentProgram.scheduleStart = calendarDateKey(choice.base);
  const saved = saveCurrentProgram(true); if (!saved) return null;
  /* Only re-assign weeks that are already out there; an unassigned programme just keeps
     the date until he assigns it. Week 1 carries the lead-in days with it. */
  if (impact.weeks.length) {
    const registered = assignProgramWeeks(saved,impact.weeks);
    if (!registered.length) { renderProgram(); return []; }
    const programs = loadSavedPrograms(), index = programs.findIndex((item) => item.id === saved.id);
    if (index >= 0) { programs[index] = saved; writeSavedPrograms(programs); }
  }
  currentProgram = JSON.parse(JSON.stringify(saved));
  renderProgram();
  showToast(impact.moving
    ? impact.moving + " workout" + (impact.moving === 1 ? "" : "s") + " re-dated \u00b7 starts " + programReadableDate(lands)
    : "Program starts " + programReadableDate(lands));
  return picked;
}
function scheduledDateForProgram(base,weekNumber,weekday) {
  const date = new Date(base); date.setDate(base.getDate() + (Number(weekNumber) - 1) * 7 + Number(weekday) - 1); return calendarDateKey(date);
}
function programAssignmentFailure(message) {
  assignProgramWeeks.lastError = message;
  programAssignmentNotice = message;
  showToast(message);
  return [];
}
function assignProgramWeeks(program,weekNumbers) {
  assignProgramWeeks.lastError = "";
  programAssignmentNotice = "";
  const profile = loadProfiles().find((item) => item.id === program.profileId || item.id === program.setup.profileId) || loadProfiles().find((item) => clientMatches(item.name,program.setup.client));
  if (!profile) return programAssignmentFailure("Choose a saved client profile before assigning this program");
  /* No longer a refusal: an unmeasured client can be assigned a standard programme. */
  if (unresolvedClientSafetyHold(profile)) return programAssignmentFailure("Program assignment paused until the trainer reviews this client’s recent pain or discomfort report");
  const screening = typeof clientHealthScreeningHold === "function" ? clientHealthScreeningHold(profile) : null;
  if (screening) return programAssignmentFailure("Program assignment blocked: " + screening);
  const selectedWeeks = program.weeks.filter((week) => weekNumbers.includes(Number(week.number)));
  if (!selectedWeeks.length) return programAssignmentFailure("No program weeks matched the assignment you selected");
  const safetyConflicts = selectedWeeks.flatMap((week) => (week.days || []).filter((day) => !programDayIsRest(day)).flatMap((day) => sessionSafetyConflictsForProfile(day.session,profile).map((conflict) => "Week " + week.number + " · " + day.name + ": " + conflict)));
  if (safetyConflicts.length) return programAssignmentFailure("Program assignment blocked by current client safety filters: " + safetyConflicts.slice(0,3).join(" · "));
  const trainingDays = inferredTrainingDays(profile,program.setup.days), scheduleBase = program.scheduleStart ? new Date(program.scheduleStart + "T12:00:00") : programScheduleBase(trainingDays), assignments = loadAssignedWorkouts(), registered = [];
  /* Re-running this after the start date changes is how a programme is re-dated: every
     pending row is rebuilt on the same id with a date off the new base, and the early
     return below leaves started and finished rows exactly where they were. */
  // A newly published program becomes the source of truth for future work.
  // Keep completed and in-progress history, but prevent untouched assignments
  // from an older program from hiding this program in the client portal.
  assignments.forEach((item) => {
    if (item.profileId === profile.id && item.programId && item.programId !== program.id && assignmentStatus(item) === "assigned") {
      item.status = "superseded"; item.supersededAt = new Date().toISOString(); item.supersededByProgramId = program.id;
    }
  });
  const validProgramDays = new Set(selectedWeeks.flatMap((week) => (week.days || []).map((day,index) => Number(week.number) + ":" + (index + 1))));
  for (let index = assignments.length - 1; index >= 0; index--) {
    const item = assignments[index], selectedWeek = weekNumbers.includes(Number(item.programWeek)), obsolete = item.profileId === profile.id && item.programId === program.id && selectedWeek && Number(item.programWeek) > 0 && !validProgramDays.has(Number(item.programWeek) + ":" + Number(item.programDay));
    if (obsolete && assignmentStatus(item) === "assigned") assignments.splice(index,1);
  }
  selectedWeeks.forEach((week) => (week.days || []).forEach((day,dayIndex) => {
    const existingIndex = assignments.findIndex((item) => item.profileId === profile.id && item.programId === program.id && Number(item.programWeek) === Number(week.number) && Number(item.programDay) === dayIndex + 1);
    if (existingIndex >= 0 && ["in_progress","completed","reviewed"].includes(assignmentStatus(assignments[existingIndex]))) { registered.push(assignments[existingIndex]); return; }
    /* A rest day is published with a date but NO workout, and `restDay` keeps it out of
       assignmentForClient. Without that flag it would become her current workout and stay there,
       because that picker takes the earliest unstarted day and nothing completes a rest day. */
    if (programDayIsRest(day)) {
      const restWeekday = trainingDays[dayIndex % trainingDays.length];
      const rest = {id:existingIndex >= 0 ? assignments[existingIndex].id : "assignment-rest-" + Date.now() + "-" + week.number + "-" + (dayIndex + 1) + "-" + Math.random().toString(16).slice(2),
        profileId:profile.id,client:profile.name,assignedAt:new Date().toISOString(),
        scheduledDate:scheduledDateForProgram(scheduleBase,week.number,restWeekday),scheduledWeekday:restWeekday,
        status:"assigned",restDay:true,programId:program.id,programWeek:week.number,programDay:dayIndex + 1,
        programDayName:day.name || "Rest / check-in",phaseName:week.phase && week.phase.name || "",
        supervision:"solo",session:null};
      if (existingIndex >= 0) assignments[existingIndex] = rest; else assignments.push(rest);
      registered.push(rest); return;
    }
    const workout = {type:"solo",data:JSON.parse(JSON.stringify(day.session)),edits:{}};
    assignSessionIds(workout);
    workout.data.spec = { ...(workout.data.spec || {}),client:profile.name,profileId:profile.id };
    const weekday = trainingDays[dayIndex % trainingDays.length], scheduledDate = scheduledDateForProgram(scheduleBase,week.number,weekday);
    const assignment = {id:existingIndex >= 0 ? assignments[existingIndex].id : "assignment-" + Date.now() + "-" + week.number + "-" + (dayIndex + 1) + "-" + Math.random().toString(16).slice(2),profileId:profile.id,client:profile.name,assignedAt:new Date().toISOString(),scheduledDate,scheduledWeekday:weekday,status:"assigned",programId:program.id,programWeek:week.number,programDay:dayIndex + 1,programDayName:day.name,phaseName:week.phase && week.phase.name || "",
      /* Programme days land only on days the client is NOT booked with a trainer
         (soloTrainingDays), so nobody is there to answer a pain report. */
      supervision:"solo",session:workout};
    if (existingIndex >= 0) assignments[existingIndex] = assignment; else assignments.push(assignment);
    registered.push(assignment);
  }));
  /* Lead-in days sit in FRONT of the programme on week 0, so they never collide with week 1
     day 4 and never read as week 1 anywhere. That number is doing real work: starterReviewStatus
     filters programWeek === 1, so a lead-in cannot satisfy the week-1 review gate, and
     client-phase-track.js skips a falsy programWeek, so it cannot carry phase progression.
     They mirror week 1, so they are rebuilt whenever week 1 is. */
  if (weekNumbers.includes(1) || weekNumbers.includes(0)) {
    const leadIn = programLeadInPlan(program,trainingDays), wanted = new Set(leadIn.map((entry) => entry.dayIndex + 1));
    for (let index = assignments.length - 1; index >= 0; index--) {
      const item = assignments[index];
      if (item.profileId === profile.id && item.programId === program.id && Number(item.programWeek) === 0
        && !wanted.has(Number(item.programDay)) && assignmentStatus(item) === "assigned") assignments.splice(index,1);
    }
    leadIn.forEach((entry) => {
      const existingIndex = assignments.findIndex((item) => item.profileId === profile.id && item.programId === program.id
        && Number(item.programWeek) === 0 && Number(item.programDay) === entry.dayIndex + 1);
      if (existingIndex >= 0 && ["in_progress","completed","reviewed"].includes(assignmentStatus(assignments[existingIndex]))) { registered.push(assignments[existingIndex]); return; }
      const workout = {type:"solo",data:JSON.parse(JSON.stringify(entry.day.session)),edits:{}};
      assignSessionIds(workout);
      workout.data.spec = { ...(workout.data.spec || {}),client:profile.name,profileId:profile.id };
      const row = {id:existingIndex >= 0 ? assignments[existingIndex].id : "assignment-leadin-" + Date.now() + "-" + (entry.dayIndex + 1) + "-" + Math.random().toString(16).slice(2),
        profileId:profile.id,client:profile.name,assignedAt:new Date().toISOString(),
        scheduledDate:entry.date,scheduledWeekday:entry.weekday,status:"assigned",leadIn:true,
        programId:program.id,programWeek:0,programDay:entry.dayIndex + 1,
        programDayName:entry.day.name,phaseName:"Lead-in",supervision:"solo",session:workout};
      if (existingIndex >= 0) assignments[existingIndex] = row; else assignments.push(row);
      registered.push(row);
    });
  }
  if (!writeAssignedWorkouts(assignments)) return programAssignmentFailure("The assigned workouts could not be saved. Check the connection and try again");
  programAssignmentNotice = "";
  return registered;
}
function saveAndAssignCurrentProgram(scope) {
  if (!requireTrainerMutation("assign programs to clients") || !currentProgram) return null;
  if (!currentProgram.approval || currentProgram.approval.status !== "approved") { showToast("Coach approval is required before assigning this program"); return null; }
  if (!currentProgram.startsOn) {
    const profile = loadProfiles().find((item) => item.id === currentProgram.profileId || item.id === currentProgram.setup.profileId) || loadProfiles().find((item) => clientMatches(item.name,currentProgram.setup.client));
    const days = inferredTrainingDays(profile,currentProgram.setup.days);
    currentProgram.startsOn = currentProgram.scheduleStart
      ? programFirstWorkoutDate(new Date(currentProgram.scheduleStart + "T12:00:00"),days)
      : programDefaultStartDate(days);
    currentProgram.scheduleStart = calendarDateKey(programStartChoice(days,currentProgram.startsOn).base);
  }
  const saved = saveCurrentProgram(true); if (!saved) return null;
  let weeks = saved.weeks.map((week) => Number(week.number));
  if (scope === "week1") weeks = [1];
  else if (scope === "remaining") weeks = weeks.filter((week) => week > 1);
  else if (Number.isFinite(Number(scope))) weeks = [Number(scope)];
  const registered = assignProgramWeeks(saved,weeks);
  if (!registered.length) {
    currentProgram = JSON.parse(JSON.stringify(saved));
    currentProgram.lifecycle = "approved";
    renderProgram();
    if (!assignProgramWeeks.lastError) showToast("No workouts were assigned. Review the selected client and program schedule, then try again");
    return [];
  }
  saved.lifecycle = "published"; saved.publishedAt = new Date().toISOString(); saved.publishedBy = currentAccountIdentity().displayName;
  const programs = loadSavedPrograms(), savedIndex = programs.findIndex((item) => item.id === saved.id);
  if (savedIndex >= 0) { programs[savedIndex] = saved; if (!writeSavedPrograms(programs)) { showToast("The workouts were assigned, but the published program status could not be saved. Keep this page open and try again."); return null; } }
  programAssignmentNotice = ""; currentProgram = JSON.parse(JSON.stringify(saved)); renderProgram();
  showToast(registered.length + " workout" + (registered.length === 1 ? "" : "s") + " registered and assigned to " + saved.setup.client);
  return registered;
}
