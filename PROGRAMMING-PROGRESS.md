# Programming spec — what is done, what is not
Tracks every section of PROGRAMMING-SPEC.md. Updated on every ship. Nothing leaves this file
until it is live and verified on app.ofourmaking.com.

States: NOT STARTED · IN PROGRESS · SHIPPED vNNN · DEFERRED (with the reason and the trigger to reopen)

| # | Section | State | Ships in | Notes |
|---|---------|-------|----------|-------|
| 1 | Variables work together | NOT STARTED | — | the core complaint; needs the resolved-context seam |
| 2 | Decision hierarchy | NOT STARTED | — | safety → capability → equipment → time → experience → goals → preferences → optimisation |
| 3 | Split builder (auto / preset / custom) | NOT STARTED | — | cousin's exact split is the acceptance test |
| 4 | Top-down generation | NOT STARTED | — | weekly volume decided BEFORE sessions |
| 5 | Exercise selection with reasons | NOT STARTED | — | gated on library metadata; see metadata plan |
| 6 | Overlap, volume, recovery | NOT STARTED | — | secondary muscles must not get full-set credit |
| 7 | Starter / returner / standard | PARTIAL | — | all three exist; they fork rather than share strategy |
| 8 | Multi-week progression | PARTIAL | — | weeks differ; not conditional on completing the last one |
| 9 | Week-level copy / paste / regenerate | NOT STARTED | — | his biggest stated time cost |
| 10 | Bulk edit + apply-to scope | NOT STARTED | — | programSwapScope exists; scope is narrower than the spec |
| 11 | Smart duplication (exact / progressed / custom) | NOT STARTED | — | depends on 9 |
| 12 | Locking + selective regeneration | NOT STARTED | — | no locking concept exists today |
| 13 | Dynamic recalculation | NOT STARTED | — | depends on 1 |
| 14 | Comprehensive validation | PARTIAL | — | session.audit exists but is rendered NOWHERE; no duration estimate |
| 15 | Adaptable templates | NOT STARTED | — | no template concept today |
| 16 | Trainer-efficient interface | NOT STARTED | — | |
| 17 | Preserve history | AT RISK | — | no tombstones; planned/completed boundary unverified |
| 18 | Five test scenarios | NOT STARTED | — | postpartum · cousin's split · beginner · advanced-limited · editing sequence |
| 19 | Centralised, incremental, explained | ONGOING | — | the spec is in the repo; deep dive ran 2026-12-11 |

## Owner additions after the spec (2026-12-11)
- Open to PREGENERATED beginner and returner programmes.
- Open to PRESET programmes for very generic situations.
  These change the plan: a good preset the coach adapts may beat a programme generated from nothing,
  and it is far cheaper to build. Treated as a first-class path, not a fallback.

## Shipped so far against this spec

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
