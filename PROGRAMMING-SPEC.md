# Programming engine specification
Owner's brief, 2026-12-11. His words. The authority for this work.

## Goal
Take a client's information, determine or customize their weekly split, generate an intelligent
three-week program, adjust, validate and assign it — in under five minutes for a typical client.
Not a workout generator. A system that understands programming, understands how variables influence
each other, respects individual differences, and makes being a personal trainer efficient.

Build on what exists. Do not rebuild, remove, duplicate or replace working functionality.

## 1. All programming variables work together
Variables: age, training experience, primary/secondary goals, available days, frequency, time per
session, location, equipment, equipment weight/resistance limits, previous injuries, physical
limitations, special population, exercise preferences, recovery capability, starter/returner,
current capability, preferred split.

Every relevant variable must influence: exercise selection, order, sets, reps, resistance,
intensity, rest, tempo, range of motion, proximity to failure, volume, frequency, complexity,
recovery, progression/regression.

NOT: independent filters that contradict each other; goals dictating rep ranges regardless of
equipment; equipment affecting only exercise selection; generic special-population prescriptions;
the generator ignoring limitations because another variable suggests a method; claiming alternative
methods fully replace heavy resistance when they cannot.

Missing essential safety/recovery info -> request it or flag for trainer review. Never assume.

Worked example: postpartum sister, home, light bands, dumbbells to ~20lb, bodyweight. Strength may
be a goal but there is not enough resistance for heavy 2-3 rep sets. Must weigh recovery stage,
medical guidance, capability, equipment, time away, goals, recovery together — then choose
exercises, rep ranges, intensity, rest, progression. May use higher reps, controlled tempo, pauses,
unilateral work. Must NOT assume everyone at home needs higher reps.

## 2. Programming decision hierarchy
1 safety/medical  2 capability/recovery readiness  3 equipment/environment  4 time/scheduling
5 experience  6 goals  7 preferences  8 stimulus optimization

Differentiate: hard constraints (cannot violate), locked preferences (explicitly preserved),
flexible preferences (adjustable), and variables the generator may determine.

Example: wants max hypertrophy but has 30 min x 3 days. Build the best achievable program inside
that. Do not generate five 60-minute sessions for a better theoretical stimulus.

NOT: theoretical optimization over adherence; safety ignored for a goal; locked preferences
silently changed; unrealistic programs; missing info treated as confirmed.

## 3. Customizable training split builder
Three options: auto-recommend a split; select and customize a preset; build fully custom.
Presets: full body, upper/lower, PPL, muscle-group splits, hybrids.
Custom: assign per weekday — primary muscles, secondary muscles, movement patterns, core, cardio,
conditioning, mobility, active recovery, complete rest, priorities, session duration. Multiple
selections per day.

Example (cousin, keep her existing split): Mon glutes/hams/core; Tue back/biceps/rear delts;
Wed recovery; Thu quads/glutes/core; Fri recovery; Sat chest/shoulders/core; Sun unspecified.
Input that exactly, generate three weeks around it. Unspecified days: let him decide, or explicitly
grant the generator permission.

NOT: forcing presets; replacing a custom split; turning recovery days into lifting days; moving
muscle groups between days; the split builder working independently of other variables.
Imbalance or recovery concern -> explain and recommend, never silently change.

## 4. Generate top down
Understand the whole program before building any workout. Order:
1 evaluate all variables together  2 identify limits/restrictions  3 determine pathway
4 program duration  5 determine or preserve split  6 weekly volume and frequency
7 distribute demand across sessions  8 stimulus and intensity  9 select exercises
10 sets/reps/rest/tempo/effort  11 multi-week progression  12 validate

Example: glute hypertrophy priority, trained Mon and Thu. Decide weekly volume FIRST (say 12 direct
sets), then distribute (7 Mon / 5 Thu), Mon hip-extension emphasis, Thu squat/unilateral emphasis.
Both sessions serve one weekly objective. Those numbers are an example, not a rule.

NOT: random workouts; sessions unrelated to the program; weekly volume computed per session;
universal set/rep prescriptions; redundancy; selection without strategy.

## 5. Exercise selection with reasons
Consider: primary muscles, secondary muscles, movement pattern, equipment, resistance requirement,
difficulty, stability demand, unilateral/bilateral, fatigue cost, experience, restrictions,
preferences, goals, alternatives, progressions/regressions, redundancy with what is already in.

Review the library; determine what metadata is missing to decide these accurately.

Example: lower-body strength, only light dumbbells. If bilateral DB squats are not hard enough,
consider split squats, reverse lunges, step-ups, single-leg work — but only if appropriate for
experience, balance, mobility, capability, restrictions. Do not select four near-identical presses
because all hit chest. Every exercise serves a purpose.

NOT: random selection; muscle-tag-only selection; prescribing unavailable equipment; advanced
exercises for beginners without justification; variety for its own sake; changing exercises weekly
to look different; inventing metadata or contraindications.

## 6. Muscle overlap, volume, recovery
Consider: direct volume, indirect stimulation, overlapping recruitment, frequency, local fatigue,
systemic fatigue, between-session recovery, intensity, proximity to failure, pattern distribution.

Example: bench + incline + shoulder press already loads front delts and triceps — account for that
before adding direct work. RDLs Monday then back Tuesday: low-back and grip fatigue affects
unsupported rows. Account for it in selection and volume distribution.

NOT: muscle groups treated as independent; every secondary muscle credited a full direct set;
excess volume from overlap; consecutive sessions creating needless fatigue; recovery judged only by
the name of the muscle group trained.

## 7. Starter, returner and standard programs
Keep all three. One underlying system, different strategies.
Starter: familiarity, manageable intensity, movement quality, confidence, sustainable habits.
Returner: prior experience, time away, reason for the break, current capability, reduced tolerance.
Standard: greater individualization from established experience, performance, goals, preferences.

Example: two clients, six months off. One never lifted; one has five years. Both need reduced
initial demand, but not identical programs. Experience does not mean current capability.

NOT: every returner treated as a beginner; experienced clients returned to previous loads; rigid
identical templates; contradictory parallel systems; progression just because a week elapsed.

## 8. Intentional multi-week progression
Three weeks work together. Enough exercise consistency to measure progress.
Methods: resistance, reps, sets, range of motion, movement quality, exercise difficulty, tempo,
rest, proximity to failure. Method depends on goals, experience, equipment, recovery, performance.

Example: DB RDL at 20lb — wk1 3x10, wk2 3x11, wk3 3x12. Progress without adding load. Someone with
heavier dumbbells might add load and hold reps. Conditional on completing the previous prescription
with intended technique and effort.

NOT: entirely different exercises each week; adding load when heavier equipment does not exist;
raising sets+reps+load+intensity at once; assuming last week was completed; forcing progression;
progression for its own sake. Support progression, maintenance AND regression.

## 9. Week-level copying and editing
Biggest current time cost. Per week: copy, paste, duplicate, replace, insert, delete, regenerate,
save as template. Same at workout level.

Example: build wk1 until satisfied, copy into wk2, adjust, copy wk2 into wk3.

NOT: rebuilding each week by hand; editing every recurring exercise; edits to a copy affecting the
original; overwriting a week without confirmation; copying completed records or performance history;
unrelated parts of the program changing.

## 10. Bulk editing and "apply to"
Scope options: this occurrence only, this workout, this week, selected weeks, current and future
weeks, entire program. For selection, sets, reps, resistance, tempo, rest, RPE, RIR, instructions.
State exactly what will be affected before applying.

Example: barbell squat on Monday of all three weeks -> goblet squat across the program. If reps
differed by week, offer to preserve or recalculate the progression; flag when preserving is
inappropriate for the replacement.

NOT: repetitive manual editing; bulk changes touching unrelated exercises; replacement resetting all
variables; losing progression; overwriting history; applying without showing scope.

## 11. Smart duplication
Exact copy. Progressed copy (keep structure, suggest progression). Custom progression (choose which
variables progress). Show proposed changes before accepting.

Example: keep selection, order, split, sets, recovery days; progress reps where appropriate; adjust
resistance where appropriate.

NOT: duplication changing everything; progression read as "make everything harder"; replacing
exercises without permission; changing locked variables; forcing progression regardless of readiness.

## 12. Locking and selective regeneration
Lock: splits, weeks, workouts, exercises, order, sets, reps, intensity, rest, recovery days,
progression methods. Regenerate selected parts only.

Example: lock split + exercises + order, regenerate only sets/reps/intensity/rest.

NOT: regenerating one exercise changing the workout; regenerating a week losing customization;
modifying locked variables; starting over because one part is wrong.
A locked variable that creates a safety or feasibility conflict -> flag and require resolution.

## 13. Dynamic recalculation
A change must propagate to what it affects.
Equipment change (gym -> home): re-evaluate selection, available resistance, intensity, rep ranges,
difficulty, progression. Duration change (60 -> 30): re-evaluate exercise count, working sets, rest,
priorities, weekly distribution — not just shrink every rest period. Split change (Thu lower ->
upper): re-evaluate frequency, weekly volume, recovery, distribution.
Show recommended changes before modifying significant portions.

NOT: changes in isolation; unrelated regeneration; significant changes without his knowledge;
sacrificing quality to satisfy one variable.

## 14. Comprehensive validation
Check: unavailable equipment, medical/physical restrictions, inappropriate exercises, unrealistic
rep ranges, inappropriate intensity, excess/insufficient volume, insufficient recovery, redundancy,
unrealistic duration, inappropriate progression, split conflicts, locked-variable violations.

Three tiers: critical conflicts that must be resolved; concerns to review; optional optimizations.

Example: 30 minutes available, eight exercises with multi-set and two-minute rests — estimated
duration exceeds the time. Estimate must include warm-up, working sets, rest, setup, transitions.

NOT: invalid programs assigned; validating only at generation; identifying a conflict then ignoring
it; every preference treated as critical; claiming medical safety from automated checks.
Re-validate after manual edits, duplication, bulk changes and regeneration.

## 15. Reusable adaptable templates
Save: workouts, weeks, custom splits, multi-week programs, exercise groupings, progression models.
Templates ADAPT to the new client rather than cloning prescriptions.

Example: 4-day hypertrophy template built for a gym client, reused for a home dumbbell/band client —
the generator adapts selection, rep ranges, intensity, resistance requirements, progression.

NOT: templates overriding client restrictions; identical prescriptions for everyone; editing a
client's program changing the template; editing a template changing already-assigned programs.

## 16. Trainer-efficient interface
Designed for managing many clients. Time spent on decisions, not data entry.
Review and edit quickly: whole program, weeks, workouts, exercises, prescriptions, weekly
muscle-group volume, estimated duration, progression between weeks, concerns and conflicts.

Consider: collapsible week/workout views, side-by-side week comparison, inline editing, multi-select
editing, drag and drop, quick replacement, copy/paste, undo/redo, autosaving drafts, bulk-change
previews, progression summaries, validation indicators.

NOT: excessive menus; confirmation screens for simple reversible edits; opening and closing exercise
windows repeatedly; navigating pages for basic decisions; features that complicate the workflow.
Powerful functionality, simple interface.

## 17. Preserve client information and history
Differentiate: planned, completed, future workouts; historical performance; saved templates; drafts;
assigned programs.

Example: client completes wk1; replace an exercise in wk2 and wk3 via "apply to future weeks";
wk1 keeps its original exercise, load, reps and actual performance.

NOT: overwriting history; future edits changing completed workouts; losing client information;
one client's change affecting another; shared templates linking separate client programs.

## 18. Test with realistic scenarios
Do not assume the features work. Test how the variables and features interact.
1 Postpartum sister — home, light bands, DBs to ~20lb, bodyweight, three weeks.
2 Cousin — consistent, experienced, commercial gym, her exact custom split above, three weeks.
3 Complete beginner — no lifting experience, 3x/week, 30 min, commercial gym, general fitness.
4 Advanced, limited equipment, short sessions — do not treat as a beginner; optimize the achievable
  stimulus and state the limitation plainly.
5 Multi-week editing — generate 3 weeks; customize wk1; copy to wk2; adjust progression; copy to
  wk3; replace one exercise across all three; lock selected exercises; regenerate only unlocked
  variables; validate. Copied weeks must be independently editable, undo must work, completed
  workouts must not be overwritable.

## 19. Implementation instructions
Before changing anything: review the codebase; identify how programming works now; identify what is
reusable; identify where variables operate independently or contradict; identify needed exercise
metadata and database changes; determine how to integrate without breaking what works; establish a
clear plan.

Build a centralized programming system reusable across program types. Keep rules, selection,
progression, validation and editing organized and maintainable. Implement and test incrementally.

Do not solve this with more filters or more hardcoded templates — the decision-making must improve.
Do not change unrelated areas. Do not remove working functionality without explaining why. Do not
make destructive database changes or expose client information. The examples are illustrations of
expected behaviour, not universal prescriptions. A feature is not complete because the interface
exists — the functionality must work, persist, and interact correctly.

Afterwards: explain what changed, which files and database structures were affected, what was
tested, what limitations remain, and whether existing functionality was modified. If an
architectural problem needs a significant change, explain it before making it.
