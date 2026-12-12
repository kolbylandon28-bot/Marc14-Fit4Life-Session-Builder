# Programming spec — what is done, what is not
Tracks every section of PROGRAMMING-SPEC.md. Updated on every ship. Nothing leaves this file
until it is live and verified on app.ofourmaking.com.

States: NOT STARTED · IN PROGRESS · SHIPPED vNNN · DEFERRED (with the reason and the trigger to reopen)

| # | Section | State | Ships in | Notes |
|---|---------|-------|----------|-------|
| 1 | Variables work together | PARTIAL v230 | v230 | the seam exists and both routes read it; one of seven bounds populated (effort) |
| 2 | Decision hierarchy | PARTIAL v230 | v230 | safety now outranks a saved prescription and reaches the cardio route; the rest of the order is unchanged |
| 3 | Split builder (auto / preset / custom) | NOT STARTED | — | cousin's exact split is the acceptance test |
| 4 | Top-down generation | NOT STARTED | — | weekly volume decided BEFORE sessions |
| 5 | Exercise selection with reasons | NOT STARTED | — | gated on library metadata; see metadata plan |
| 6 | Overlap, volume, recovery | NOT STARTED | — | secondary muscles must not get full-set credit |
| 7 | Starter / returner / standard | PARTIAL | — | all three exist; they fork rather than share strategy |
| 8 | Multi-week progression | PARTIAL | — | weeks differ; not conditional on completing the last one |
| 9 | Week-level copy / paste / regenerate | SHIPPED v226 | v226 | copy + paste exact + paste progressed; per-week regenerate already existed |
| 10 | Bulk edit + apply-to scope | PARTIAL v227 | v227 | every scope now previews what it will touch and skips locked work; still no multi-select bulk edit |
| 11 | Smart duplication (exact / progressed / custom) | PARTIAL v226 | v226 | exact and progressed ship; custom (pick which fields carry) not built |
| 12 | Locking + selective regeneration | SHIPPED v227 | v227 | lock an exercise, phase, workout or week; regeneration, rotation, sweeps and paste all respect it |
| 13 | Dynamic recalculation | NOT STARTED | — | depends on 1 |
| 14 | Comprehensive validation | PARTIAL | — | session.audit exists but is rendered NOWHERE; no duration estimate |
| 15 | Adaptable templates | PARTIAL v228 | v228 | a preset may declare its own mode and lock movement patterns; owner layer added; three defects fixed |
| 16 | Trainer-efficient interface | PARTIAL v227 | v227 | scope preview + week toolbar; the validation readout of 14 is still unrendered |
| 17 | Preserve history | PARTIAL v226 | v226 | a trained week is now read-only to copy/paste and the scope filter is fixed; still no tombstones |
| 18 | Five test scenarios | NOT STARTED | — | postpartum · cousin's split · beginner · advanced-limited · editing sequence |
| 19 | Centralised, incremental, explained | ONGOING | v230 | one frozen context, reasons travel with the bound; increments 2-8 widen the same shape |

## Owner additions after the spec (2026-12-11)
- Open to PREGENERATED beginner and returner programmes.
- Open to PRESET programmes for very generic situations.
  These change the plan: a good preset the coach adapts may beat a programme generated from nothing,
  and it is far cheaper to build. Treated as a first-class path, not a fallback.

## Shipped so far against this spec

### v229 - a programme is any length from one to nine weeks (his call 2026-12-11)

**What he said:** "the week count should be variable. anywhere from 1 to 9 i think."

**What was actually wrong, and it was worse than a select with too few options.**
The length select offered 3/4/6/8/12 and was **DISABLED** in starter and return mode, with the
value forced to "3". The generator did not even read it in those modes:
`weeks: (programMode === "starter" || programMode === "return") ? 3 : Number(...)`.

So both phase tables were written for exactly three weeks: `if (week === 1)`, `if (week === 2)`,
and then **everything else** returned the completion week carrying a transition review. Had the
select simply been opened, a nine-week starter would have fired the "Starter program transition"
review **seven times**, and a one-week block would have opened on a completion week it had not
earned. Opening the select without fixing the tables would have shipped that.

**The fix.** Both tables now take the block's own length, so the block knows its shape:
week 1 learns or measures, the **last** week completes, and the weeks between repeat the middle.
`weeks` defaults to 3 and the `week === 1` test comes before the last-week test, so the three-week
case is unchanged to the byte and a one-week block is a learning week rather than a completion.
`programWeeksMin`/`programWeeksMax` live in `PROGRAMMING_POLICY` - the frozen seam - rather than as
a literal scattered through four files, and `programWeeksInRange` clamps every entry point.

**Things that had to follow, none of which the select change implies:**
- A saved programme's length is now restored in **every** mode. Only progressive did, because
  starter and return could not be anything but three; a saved six-week starter would have reopened
  at three.
- A length the coach picks himself survives a mode switch (`programWeeksModeTouched`). Without it,
  picking six and then switching starter -> return silently reset it.
- Choosing a different client starts the length decision fresh, as it already did for the mode.
- The three mode notes claimed "three weeks" as a fact. They now read the length that is set, in
  words, with the middle span named ("Weeks 2 to 8 ...").
- A **one-week** note must not promise a transition review the engine does not schedule there.
  I got that wrong twice while writing it, so it is asserted at every length now.
- A preset's own length is clamped to the same bounds, and its preview select offers the same range.

**Still his call, and deliberately not invented:** in a starter or return block past about four
weeks, the middle weeks hold the same effort target. The three-rung ramp was designed for three
weeks. Whether a long block's middle should climb, or deload every fourth week the way progressive
does, is programming, not plumbing.

Tests: `js/engine/program-length.test.js`, 233 assertions - every length 1 to 9 in all three modes,
the review count, the directive text, the clamp, the note copy, and the six sites that pinned it.
Three stale greps repointed (`training-locations`, `calibration-optional`, `program-presets`).
Suite 69 passing / 0 failing, six branch guards ok.

### v228 — presets: the owner layer, pattern locking, and three defects (section 15)

**His four answers on 2026-12-11.** Publishing becomes owner-only and a third preset layer is his.
A preset may lock a movement pattern. The first two presets are the starter and the returner. And
the three defects in the template path get fixed now rather than after the keystone.

**A correction to what I told him first.** I said the programme never records which preset made it.
That was wrong: `multiweek-programs.js` already renders "Adapted from <title>". What is actually
wrong is worse — it said that **even when the preset's day structure had been silently discarded**.

**The three defects.**
1. **The coaching note was decoration.** Every template carries a `progression` paragraph of real
   coaching intent. It was shown once in the preview modal (`coaching-support.js:748`), carried onto
   `loadedProgramTemplate`, and never read by the generator. It now reaches `setup.templateProgression`
   and is rendered with the programme.
2. **A day-count mismatch discarded the whole split in silence.** `templateSplit` demanded
   `sessions.length === setup.days`, and applying a template also caps days to the client's tier —
   so a 4-day preset for a 3-day client hit that path **every time**, fell back to a generic split,
   and still printed "Adapted from Balanced Muscle Build". Now `programTemplateFit` uses as many of
   the preset's days as the client has, says which were dropped, and when the preset is *shorter*
   than the programme it refuses and says so instead of pretending.
3. **A returner preset was impossible.** `coaching-support.js:772` guessed the mode from the week
   count — three weeks meant starter, anything else progressive, with no path to "return". A
   template may now declare `programMode`; the guess is only the fallback for older ones.

**The owner layer.** There were two layers and the distinction was invisible. The built-in catalogue
is in code: identical at every branch, changeable only by shipping. A trainer-saved template syncs as
a `sync_record` stamped with one `organization_id` (`cloud-sync.js:1558`), so it exists at **one**
branch and is invisible at the others. `OWNER_PRESETS` is the third: his, present at every branch,
not editable in the UI — the same mechanism as the built-in catalogue with different authorship,
which is the honest way to get "one set everywhere" without a new Supabase table. Every card and the
loaded-template note now name the layer: *Built in · every branch* / *Yours · every branch* /
*Saved here · this branch only*. `publishLocalProgram` is gated on `isFit4LifeOwner()`; existing
branch templates are untouched.

**Pattern locking.** A preset names **patterns, never exercises** — the engine still picks the
specific lift for this client's equipment and limitations, then `applyTemplatePatternLocks` pins it
using v227's lock, so accessory rotation and regeneration work around it. Applied to the base
session, so one call carries into every week through `progressSession`'s deep copy. Warm-up,
mobility, primer and cool-down blocks are skipped. `PROGRAM_LOCKABLE_PATTERNS` is the 13 real
library patterns, verified against `exercise-library.js`, minus `mobility`.

**The two presets**, both 3 weeks × 3 days × 60 min, both locking squat / hinge / horizontal press /
horizontal pull: *Starter at the rec center* (mode starter, three full-body days) and *Returning
after time off* (mode return — the preset that could not exist before).

Tests: `js/engine/program-presets.test.js`, 55 assertions. One stale grep in
`calibration-optional.test.js` pinned the exact line the mode fix rewrote; replaced with the guard
assertion plus a new one for the declared-mode capability. Suite 68 passing / 0 failing, six guards ok.

### v227 — stage 2, locking and the scope preview (sections 10, 12, 16)

**Locks.** Lock an exercise, a phase, a whole workout or a whole week. A lock means *automation
leaves this alone*: regeneration, accessory rotation, and any edit swept across other weeks. It is
deliberately **not** a write-protect against his own click — making him unlock and relock to touch
his own work is exactly the friction the spec is trying to remove, so a direct Edit still works and
only the sweeps are held back.

Two flags, both on the thing itself so nothing can fall out of step with the programme it describes:
`locked` on a day, `locked` on an exercise. A phase lock is the flag set on each of its exercises,
so there is no third enforcement point to keep in step. The predicates read upward — a locked
workout locks its phases and exercises — and live in `session-engine.js` with the other primitives,
because `multiweek-programs.js` calls them and should not reach into the app layer.

Enforced in five places, each asserted:
- `programWeekIndexesForScope` gained the day index, so **one function** now enforces the day lock
  for all six scoped sweeps (prescription, swap, add, structure, superset, rework).
- `programExerciseTargets` skips a locked exercise in another week, never the one he clicked.
- `rotateProgramAccessories` leaves a locked lift where it is.
- `regenerateProgramSessionByAreas` preserves a locked exercise, and **a lock outranks a removal
  filter** — a broad "remove legs" is not a decision about one specific locked lift. The toast names
  what it kept. A hard safety issue still outranks both.
- `pasteProgramWeek` leaves a locked workout in the target week alone and says which.

Locking does **not** push the programme back to draft: nothing the client sees moves, so there is
nothing to re-approve.

**The scope preview.** He picks "every matching workout in this program", clicks, and the only way
to learn what happened is to go and look. Every one of the five scope selects now carries a live
line: *"Changes 3 workouts: Week 1, Week 2, Week 4 · Week 3 locked, left alone"*. It is computed by
calling the **real** target functions, not a second copy of their rules, so the preview cannot drift
from what the apply actually does. Three reasons a week in range is not touched are reported
separately: locked, already trained, or the exercise is not in it.
The `.scope-impact-note` class already existed in the stylesheet and was used by nothing.

**A third defect found while testing, and fixed.** `programBlockExercisesHtml` rendered
`block.groups` and nothing else. Any exercise a group did not cover **disappeared from the card** —
present in the data, invisible to the coach and to the client. The generator's groups do cover
everything, but nothing guaranteed it, and an imported or hand-edited block had no such guarantee
at all. Anything uncovered is now rendered as a straight set.

Tests: `js/engine/program-locks.test.js`, 50 assertions. `program-weeks.test.js` grew to 60,
including render-path assertions — a `ReferenceError` in one of those HTML builders takes the whole
programme view down and only a browser would have caught it.
Suite 67 passing / 0 failing. All six branch guards ok.

### v226 — stage 1, week copy and paste (sections 9, 11, 17)
His workflow from section 9: build week 1, get it right, carry it forward. Three actions on a
new week toolbar above the day rail — **Copy Week N**, **Paste exact**, **Paste with progression**.

- **Exact** leaves every number as he left it.
- **With progression** lays the target week's own phase on top of the week he copied, so a week 1
  he spent twenty minutes editing becomes a correct week 2 in one click.
- The base sessions a programme was generated from are **not stored anywhere** — `bases` is a local
  inside `generateProgram` and is thrown away. So a progressed paste cannot re-run
  `progressSession(base, week2Phase)`. It applies the **difference between the two phases** instead.
  `adjustSetCount` and `shiftEffort` are both additive, so source + (target − source) lands on the
  same numbers a generated week 2 would have had, and unlike a rebuild it carries his edits.
  Proven by assertion, not by argument: week 1 + delta equals base + phase 2, for sets and effort.
- A week the client has **started or finished is read-only** (section 17). The refusal names the week.
- A day he renamed in the target week keeps its name.
- A paste from a deload week says so: `progressSession` had already dropped that week's finisher,
  plyo and power blocks, and nothing can recover them from what is left.

**Two defects had to be fixed first, both of which were hurting every programme already built:**
1. `progressSession` overwrote every exercise's prescription with its block's
   (`ex.rx = {...block.rx}`), so a per-exercise edit was silently undone the moment any progression
   ran. Now the block's rx and each exercise's own rx go through one transform, `progressRx`. An
   exercise still inheriting the block keeps inheriting; one he set by hand is progressed on its
   own numbers.
2. `progressSession` rebuilt every block as straight sets
   (`block.groups = block.items.map(...)`), which **threw away the supersets the builder pairs at
   `session-engine.js:819`** — on every week of every programme, not just on a paste. Replaced with
   `preserveBlockGroups`, which keeps the pairings, drops members no longer in the block, demotes a
   half-empty superset to a straight set, and emits in item order.

`finalizeGeneratedSession` is deliberately NOT run on a paste: `applySavedExerciseProgramming`
inside it reapplies the profile's stored prescriptions and substitutions, which would undo the very
edits being copied. Only `enrichSessionMetadata` runs.

Tests: `js/engine/program-weeks.test.js`, 52 assertions, all behavioural — the real engine source is
loaded and run. Suite 66 passing / 0 failing. All six branch guards ok.
One pre-existing test in `phase-progression.test.js` was a grep for a single line of source that the
refactor renamed while the behaviour was intact; replaced with three assertions that run the function.

### v225 — stage 0, defects found by the deep dive and verified by running the engine
- **Performance goal crashed the build.** `intakePrimaryGoal` offers "Performance"; `GOALS` calls
  that goal `athletic` and has no `performance` key. `goals[0] || spec.goal || "general"` never
  reached "general" because `spec.goal` was truthy, so `GOALS[undefined].focusPatterns` threw. Any
  client whose primary goal was Performance **could not have a programme built at all.** Now aliased
  to `athletic`, and any unknown goal lands on `general` rather than throwing.
  `js/engine/session-builders.js`. Pinned by `goal-vocabulary.test.js` (14 checks), which builds a
  real session for **every** goal the intake offers.
- **"Future generated workouts too" rewrote completed weeks.** `rendering.js:572` returned true for
  every index when scope was `"future"`, making it identical to "entire program". Spec §17 violation,
  live. Now `index > startWeek`.
- **Sunday could not be a training day.** `TRAINING_WEEKDAYS` was Mon–Sat and four separate filters
  stripped day 7 (`multiweek-programs.js:9,11,12`, `readiness-progress.js:45,867`,
  `program-app.js:668`). His cousin's split has a Sunday, so §18's test case 2 was unenterable. All
  six sites now agree.
- **Returners lost their exercises in week 3.** Accessory rotation was gated on `!setup.starter`;
  a Return programme has `starter:false`, so week 3 swapped every accessory, iso, circuit, core and
  finisher. §8 wants enough consistency to measure progress. Now gated on starter **and** returning.
- **A blank session length produced NaN slots.** `SLOTS_BY_TIME` holds 30/45/60/90 only and every
  minutes dropdown carries a blank option reading back as 0. Now snaps to the nearest known length,
  ties going down (fewer slots is the safe side).

Suite 65 clean, six branch guards green.

---

## V230 - the keystone's first stone, and the middle of a long block climbs (2026-12-11)

Four changes. Three of them are his answers; the fourth is the one I was asked to decide.

### 1. The middle weeks of a long starter or return block CLIMB (his answer, Q4)

Before: both phase tables had week 1, "week 2", and everything-else. V229 made them length-aware
but the middle still REPEATED - a nine-week starter gave seven identical "Repeat with confidence"
weeks. He chose climb over deload-every-fourth.

Now the middle walks three rungs, spread evenly over however many middle weeks exist:

  starter   hold [3,3] d0  ->  add a working set [3,3] d+1  ->  tighten the effort [2,3] d+1
  return    hold [2,3] d0  ->  rebuild the volume [2,3] d+1 ->  close the gap [2,2] d+1

Volume before intensity, never both in one week, never past the last week's own target. A
nine-week starter now reads: Learn / Repeat x3 / Add a set x2 / Tighten x2 / Own the routine,
with setDeltas [-1,0,0,0,1,1,1,1,0]. At ONE middle week only the first rung is reached, which is
why the three-week block is unchanged to the byte - still asserted.

HONEST LIMIT: the phase table moves sets and effort only. The load climb lives in the week's
directive ("add 2.5-5% only where every rep last week was clean"), which is where it already was.
So three distinct doses over seven weeks, not seven.

### 2. The cardio route stops skipping the only safety effort cap in the engine

buildSession applies the limitation effort cap on its line 53. The cardio route returns
buildCardioSession on its line 7. For the life of the app, a client tagged with a limitation that
caps effort got the same interval numbers as an untagged one. Measured, at a fixed seed:

  architecture   shipped today          tagged lowintensity, now
  aerobic        RPE 4-6 conversational  RPE 4-6, floor 4 RECORDED (already at the floor)
  tempo          RPE 7-8                 RPE 6, held back
  intervals      RPE 8-9                 RPE 6, held back

Untagged sessions are unchanged on all three. Bonus: cardioPrescriptionForSpec authors rir but no
rpe, and the session prescription never went through withEffortText - so every cardio session now
carries a readable session-level effort number either way.

One honesty note I got right only on the second pass: a floor that does not actually lower the
effort now KEEPS the prescription's own note. Overwriting "conversational; finish able to
continue" with "held back by a reported limitation" on an aerobic session that was never held
back is a false statement on the client's card.

### 3. A saved prescription can no longer breach a medical floor (my call, Q2)

He asked what I thought was best on pulling increment 4 forward. I pulled the SAFETY HALF forward
and left the rest queued, because the two defects have the same cause - an effort bound being
bypassed - and one mechanism fixes both.

The merge was a bare spread with nothing after it:
    exercise.rx = {...(exercise.rx || block.rx || {}),...saved};
rirFloor was carried onto the object and never enforced. Measured before: a lowintensity client
builds Chair squat at rir [4,4] "held back by a reported limitation"; add a saved prescription and
the same seed returns rir [0,0], load 95% 1RM, tempo explosive - with rirFloor 4 still sitting on
the object. auditWorkout scored that session 98 and passed it. And because this runs inside
finalizeGeneratedSession, the LAST step of both live paths, it also undid the coach's own "reduce"
and the readiness hold.

Now it goes through withResolvedSavedRx: tighter bound wins from whichever side it arrives, the
enforcement that was skipped runs, and what the coach asked for is recorded as rx.overruled so an
overridden saved number is visible rather than silently discarded. Where there is NO bound the
saved number is applied exactly as written - asserted, because the fix must not make the engine
start overruling a trainer who has no limitation to answer to.

NOT done, still queued as the rest of increment 4: the repair carry-across at
readiness-progress.js:1391, soloDay and coachAdjustment on the program day spec, and the
no-side-door grep guard.

### 4. The seam: js/engine/programming-context.js (increment 1, his answer Q1)

resolveProgrammingContext(spec) returns ONE frozen answer to "what is this client allowed to be
asked for today", with exactly one populated bound - intensity {rirFloor, rirCeiling, because[]} -
and six more declared and empty so increments 5, 6 and 8 widen this shape instead of inventing a
second one. The reason travels with the bound so it survives the per-block note overwrite.
narrowProgrammingContext can only tighten a bound, never loosen one.

The resistance path does not move. Asserted directly: the context produces the identical numbers
applyLimitationRxCaps did, for every one of the 34 tags and for the combinations.

A bug of mine that the equivalence assertion caught: Number(null) is 0 and Number.isFinite(0) is
true, so "is there a bound" written as Number.isFinite(Number(x)) answers YES for an absent bound
and applied a floor of zero - which put "held back by a reported limitation" on every untagged
client's card. One reader, programmingBoundValue, for all of them now.

### What this does NOT fix

Exactly ONE of the 34 limitation rules carries a rirFloor: lowintensity. And lowintensity is
explicitly excluded from the safety chips at js/app/program-app.js:1666, so a trainer cannot tick
it. This increment fixes the plumbing; increment 3 is what makes the tag reachable. Pinned by
test so a later widening is a deliberate act.

### Verification

70 test files passing, 0 failing, by exit code. program-length 347 assertions, programming-context
76. Six branch guards ok, no-stray-blue and button-contrast ok. 38 ?v= tags, unique = 1, cache
trio agrees on v230-context.

Adding a new engine file broke SEVEN harnesses at once, because each concatenates the engine files
by hand. They are fixed, and there is now a guard asserting that every harness which builds a
session loads the context file - it watches 7 of them, verified non-vacuous.
