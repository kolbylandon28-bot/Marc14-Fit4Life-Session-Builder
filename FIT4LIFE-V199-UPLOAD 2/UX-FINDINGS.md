# FIT4LIFE — UX findings queue

## 2026-12-08 | client active-workout at 375px (code read; live render NOT reached, see UX-003 note)

### UX-001 | active-workout sticky header vs top bar
- **Defect:** `.active-workout-top` is `position:sticky;top:70px` (styles.css:1388), `top:60px` inside the 560px query (styles.css:1512). The `.topbar` it must clear is `position:sticky;z-index:50` (styles.css:273) with `padding-top:calc(11px + env(safe-area-inset-top))` at phone width (styles.css:1480). The header is z-index 12, so a hardcoded offset smaller than the real bar height slides the header, with its Close button and progress bar, under the bar once the page scrolls.
- **Evidence:** Rendered bar height on the live branch picker at 375px, read from a 0.5-scale screenshot: about 74px, which is already 14px more than 60. Safe-area inset is 0 in the emulator, so on a notched iPhone the bar is roughly 47-59px taller again. Not measured on the client portal itself (topbar contents differ), so the exact overlap there is unmeasured.
- **User cost:** Mid-set, scrolled down to the set rows, the only exit (Close) and the progress indicator are partly or wholly hidden behind the top bar. leaveActiveWorkout is the one guarded exit.
- **Destination:** UI
- **Branches:** fit-4-life, journey, of-our-making, skeleton (shared stylesheet)
- **Fix cost:** one file. Publish the measured topbar height as a CSS variable from the existing show() path and use it for the sticky `top`, rather than hardcoding 60/70.
- **Confidence:** unverified for the client portal (measure topbar height with a client signed in on a notched or emulated safe-area device); the 60px vs ~74px mismatch on the picker is verified.
- **Live update 2026-12-08 (owner preview, kolby landon, tab seed, 375x812):** RESOLVED as NOT a collision at the current state. After a clean viewport reset the `.topbar` renders about 57-58px tall (owner chrome: OOM mark, branch pill, saved pill, ?, Owner sign out, Leave workout) and the sticky header sits flush beneath it at top:60 with a ~2px gap; scrolled screenshots show Close and the progress bar fully visible. The 74px figure above was the pre-auth picker / a first paint, not this screen. Not tested: a notched device (safe-area adds to `.topbar-inner` padding at styles.css:1480, so the margin of 2px would go negative; still unverified) and a real client session (topbar has fewer buttons there). Landscape 812x375 also stacks cleanly (topbar ~79px, header at ~81px, no overlap). Residual risk is only the safe-area case, so priority drops.
- **Status:** OPEN (downgraded; settle with a notched device or `env(safe-area-inset-top)` emulation)

### UX-002 | active-workout micro type
- **Defect:** 14 declarations between styles.css:1387-1422 set 8px or 9px type on the active workout: prescription labels (:1411 `.active-prescription span` 8px), queue state and sub-lines (:1402 8px), readiness copy (:1392 8px), cue label (:1408 8px), rest dock label (:1418 8px), flow count pill, history time (8px), previous line (:1413 9px), progress step label (:1389 9px). Set-row labels are 10px (:1410).
- **Evidence:** `grep -no` count of `8px`/`9px` font declarations in that line window = 14. Contrast is NOT the problem: --text-faint #8B8F99 computes 5.72:1 on --slate-1 #131317 and 6.00:1 on the set-row #0C0D11. The defect is size only.
- **User cost:** The "Sets / Reps / Load / Rest" labels, rest-timer caption and exercise position ("1 of 6") are the facts a client glances at mid-set, at arm's length, and they are the smallest text on the screen. Overlaps the roadmap's 442-word / 18-button finding but is a distinct defect: the roadmap proposes cutting words, not raising the floor.
- **Destination:** UI
- **Branches:** all four
- **Fix cost:** one file (a 10-11px floor on those selectors; check .active-prescription 5-up grid at 2 columns still fits)
- **Confidence:** verified in CSS; legibility at device pixel density unverified without a render of the screen.
- **Live update 2026-12-08:** rendered at 375px. The 8px mono uppercase labels (SETS/REPS/TEMPO/RPE/REST, "UPCOMING", rest-dock caption "REST TIMER · MINIMAL") are small but legible on a dark card; the values under them are 14px+ and are what a client actually reads. Verdict: small, not illegible. Only queue state words and the dock caption are marginal. Priority drops to low.
- **Status:** OPEN (low)

### UX-003 | branch picker card title collides with type tag
- **Defect:** `.tool-card .tc-tag` is `position:absolute;top:16px;right:16px` (styles.css:417) and `.role-card .tc-title` is 30px (styles.css:399) with no right padding reserved. Built by branch-switcher.js:86-91.
- **Evidence:** Live screenshot at 375x812 of the post-auth picker: "JOURNEY FINANCIAL SERVICES" runs underneath the "BUSINESS" tag; the tag sits on top of the final letters. Visible, not inferred.
- **User cost:** The first screen every multi-branch owner/trainer sees after sign-in looks broken on the one branch with a long name. Also any future long branch name (white-label) will do the same.
- **Destination:** UI
- **Branches:** journey (long name today); skeleton and any white-label branch with a long name. Not hit on fit-4-life or of-our-making names.
- **Fix cost:** one line (`padding-right` on the role-card title, or move the tag into normal flow above the title)
- **Confidence:** verified (screenshot, 2026-12-08)
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). Re-verified at the named lines first: `styles.css:417` is still the absolute `.tool-card .tc-tag`, `:399` still the 30px `.role-card .tc-title`. `styles.css:400-401`: new `.role-card .tc-tag + .tc-title{padding-right:80px}`. The adjacent-sibling selector is the fix's scope: every other `.role-card` (front door `index.html:197`/`:204`, work areas `work-areas.js:451`/`:500`/`:539`) puts a 52px `.tc-icon` between the tag and the title, so their titles already clear the tag band and are not matched. Only the branch cards (`branch-switcher.js:86-91`) have the title directly after the tag, which is exactly why only they collide. 80px covers the widest `BRANCH_TYPE_LABELS` value ("University", `branch-switcher.js:15`) plus the tag's 16px inset less the card's 30px padding. Left-aligned text, so a short name is visually unchanged. Branches: journey is the one with a long enough name to collide today; fit-4-life and of-our-making are unaffected either way, and any white-label/skeleton name is now covered. Shared stylesheet, 0 `data-branch`/`data-org` selectors in the file.

### Dedupe notes (no new finding filed)
- Set-row layout at phone width is sound: named grid areas at styles.css:1503-1511 with a 52px full-width Log button and full-width Skip. Do not "fix" it. The roadmap's 52px-only-under-560px finding (UX-ROADMAP.md line 121) stands and is confirmed by :1510.
- `--line-bright` borders on `.active-exercise-card` (:1395) and the queue (:1397): already in UX-ROADMAP.md line 59.
- 44px floor on buttons: already in UX-ROADMAP.md lines 121 and 217.
- Not examined: how the active-workout rest dock (fixed, bottom 6px, z-index 54, :1418/:1512) overlaps the last tools row at the bottom of a long card against the 105px `padding-bottom`; keyboard-open behavior with numeric inputs; the trainer preview bar sticky stack (:1629) over the header; landscape.

## 2026-12-08 run 2 | client active-workout, LIVE in owner preview as throwaway client kolby landon, 375x812 (deployed v193; local v195)

### UX-004 | active-workout calibration banner "EVIDENCE SESSION UNDEFINED OF UNDEFINED"
- **Defect:** The banner at `js/app/program-app.js:965` renders `'Evidence session ' + calibration.sessionNumber + ' of ' + calibration.totalSessions` for any non-support calibration. The auto-attach path at `js/engine/multiweek-programs.js:444` builds `session.calibration = {...(session.calibration||{}), planId, domains, autoAttached:true, goalSpecific:true}` with no `sessionNumber`, `totalSessions`, `supportSession` or `weeklySession`. The only writer that sets them is `multiweek-programs.js:532` (the multi-week baseline plan). A single assigned workout takes the :444 path, so both slots are `undefined`.
- **Evidence:** grep of `sessionNumber|totalSessions` in js/ (non-test): only :532 sets `totalSessions`; :444 and :904 (copy) do not. Live: page text reads "EVIDENCE SESSION UNDEFINED OF UNDEFINED" under "Useful workout + embedded calibration". Local v195 is unchanged at both lines, so this is NOT fixed in v194/v195.
- **User cost:** Every client given a one-off workout with embedded calibration sees a broken-looking counter on the first line of the screen. Genuine client defect, not a preview artifact.
- **Destination:** UI (banner) first; engine only if a real count is wanted. Banner: when `autoAttached` or either number is missing, show no counter at all. A true "session N of M" does not exist for a one-off workout, so inventing one would be wrong.
- **Branches:** all four (shared code). Whether calibration is attached on a given branch is unverified.
- **Fix cost:** one line in program-app.js:965 (guard on `Number.isFinite`)
- **Confidence:** verified
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). `js/app/program-app.js:965-967`: new `calibrationCount(label,value,total)` returns the `<span>` only when both numbers pass `Number.isFinite`, and both branches of the banner (Day / Evidence session) now route through it. No count is invented. Verified against the two writers: `multiweek-programs.js:532` sets real numbers (and `sessionNumber:null` on a support session, which takes the Day branch), `:444` sets none. Banner is flex `justify-content:space-between` (styles.css:1559) so the missing span does not disturb layout. All four branches: shared code, no branch or policy key involved.

### UX-005 | active-workout: typed value from one exercise lands in the next exercise's REPS field
- **Defect:** CONFIRMED with root cause. `renderActiveWorkout()` calls `stashActiveSetDraft()` as its first statement (program-app.js:896-897). `saveActiveSet` (:1044) logs the set, clears that set's draft, calls `advanceActiveAfterSet` (:1049) which mutates `activeWorkout.pairIndex`/`unitIndex` to the next exercise, then calls `renderActiveWorkout()`. The stash therefore runs AFTER the advance but BEFORE the re-render: it resolves `exercise` from the new indices while `#activeSetLoad` / `#activeSetReps` / `#activeSetEffort` still hold the previous exercise's typed values, and writes them to `draftSets[nextExercise.name][setNumber]`. The render then reads that draft at :955 and pre-fills `reps.value` at :957.
- **Evidence:** 4 typed into Rower "Minutes" appeared as REPS 4 on Banded shoulder external rotation (rx "6-8"). Innocent explanations ruled out: `plannedRepTarget` (rendering.js:452) returns 6 for "6-8", and `repCeiling` has ZERO occurrences in js/engine/exercise-library.js, so `authoredRepCeiling` always returns null and cannot cap 6 to 4. Draft keying is per exercise name, which is why the wrong NAME is the bug, not the key.
- **User cost:** Silent bad data in a health record. The cardio Minutes field and the strength Reps field are the same input, so a cardio value lands as a rep count on the next movement. A client who taps Log & continue without clearing it records reps they never performed, and the trainer reads it as real.
- **Destination:** UI (one file)
- **Branches:** all four (shared client shell)
- **Fix cost:** one file. Tag the inputs with their exercise at render time and make `stashActiveSetDraft` bail when the DOM inputs do not belong to the exercise the indices now point at. Do NOT simply remove the stash from `renderActiveWorkout` - the comment at :893-895 records that it is there because fifteen redraw paths otherwise lose typed data.
- **Confidence:** verified by code trace; observed once live. Reproduce once more before shipping.
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). Root cause re-verified at the named lines before editing (stash is still the first statement of `renderActiveWorkout`, `saveActiveSet` still calls `advanceActiveAfterSet` before the re-render). The stash stays where it is; it now refuses stale inputs. `js/app/program-app.js:953`: the primary reps input carries `reps.dataset.draftKey = activeDraftKey(exercise.name,nextUnset)`. `:796`: the superset partner's reps input carries the same tag for its own movement. `:1014`: new one-line `activeDraftKey(exerciseName,setNumber)`. `:1026`: `stashActiveSetDraft` returns early unless the live reps input's tag equals the exercise AND set the indices now point at - so after an advance there is nothing to write, and the wrong-name write is impossible. Reps is the tag carrier because it is the only field present in all three row shapes (weight is not appended on cardio or bodyweight rows, `:959`). The guard also catches the stale-SET case (correcting a logged set cleared `editingSetByExercise`, so the recomputed number no longer matched the row on screen and the values landed on another set of the same exercise), and it blocks a cross-workout or cross-client carry on `:605` / `:625`, where the previous render's inputs were still in the DOM. Because the guard makes the render-time stash a no-op for any path that moves the indices first, the three such paths now stash BEFORE they move, the way `setActivePair` (`:1013`) and `selectActiveSet` (`:1048`) already did: `selectActiveUnit` (`:773`), `setActiveSupersetMode` (`:775`), `moveActiveUnit` (`:1089`). The fifteen-redraw-path invariant in the comment at `:893-895` therefore still holds. New test `js/app/set-draft.test.js` (15 passing) runs the real `stashActiveSetDraft` out of the file with its five dependencies stubbed; with the guard line deleted the first case reproduces the reported defect exactly (`{"Banded shoulder external rotation":{"1":{"load":"","reps":"4","rpe":""}}}`). All four branches: 0 branch or org conditionals in program-app.js, no PROGRAMMING_POLICY key - one correct behaviour everywhere.

### UX-006 | "set saved" toast covers the rest-dock controls
- **Defect:** `.toast` is `position:fixed;right:18px;bottom:18px;z-index:1400` (styles.css:1448); `.active-rest-dock` is fixed at bottom 6px, z-index 54, about 60px tall (:1418, :1512). Every logged set fires `showToast(name + " set N saved")` (readiness-progress.js:1702).
- **Evidence:** live screenshot right after logging: a bordered "Rower easy pa..." box sits on top of the dock's Pause button, clipping it. Duration is the toast lifetime only.
- **User cost:** The Pause/Reset controls are unreachable for the moment right after logging, which is exactly when the client reaches for the rest timer. Brief but repeated every set. Genuine client defect.
- **Destination:** UI
- **Branches:** all four
- **Fix cost:** one line (raise the toast above the dock while `#view-active-workout` is shown, e.g. a body class setting `bottom:84px`)
- **Confidence:** verified (screenshot); note this capture was in the earlier emulated state, dock geometry afterward matched.
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). `styles.css:1452-1453`: `body:has(#view-active-workout.active) .toast{bottom:calc(84px + env(safe-area-inset-bottom))}` added directly under `.toast.show`. View-scoped, so the toast stays at `bottom:18px` everywhere else. The safe-area term is required: the dock sits at `bottom:max(6px,env(safe-area-inset-bottom))` (:1516), so a flat 84px would be back under the Pause button on a notched phone; same `calc(... + env(...))` pattern as :2113. `:has()` is already used three times in this stylesheet. All four branches: shared stylesheet, no per-branch selector touches `.toast` (0 `data-branch`/`data-org` selectors in the file).

### UX-007 | effort select placeholder truncated
- **Defect:** `.active-set-row select` is only ~90px wide at 375px; the visible text "How hard was it? (optional)" renders as "How harc". Layout from the grid areas at styles.css:1503-1511.
- **Evidence:** live screenshot, both Cardio and strength rows.
- **User cost:** Minor. Client sees a clipped prompt but can still open the picker; "(optional)" is lost.
- **Destination:** UI
- **Branches:** all four
- **Fix cost:** one line (shorter option 0 label, e.g. "Effort", or span the select across both grid columns)
- **Confidence:** verified
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). `js/app/rendering.js:518`: option 0 label is now "Optional" (was "How hard was it? (optional)"). Took the label route, not the grid route: the CSS fix only works for a strength row. In a cardio or bodyweight row the weight field is not appended, so the effort div is `>div:nth-of-type(3)` and `styles.css:1512` (`grid-area:reps`, specificity 0,2,1) beats `.active-set-row .active-effort` (0,2,0) — widening the `.active-effort` column would have left both of those rows clipped. The visible `<label>` already reads "Effort" at all three call sites (program-app.js:954, :798, rendering.js:716) and the `aria-label` is unchanged, so "optional" is the only word worth keeping in ~87px. Value stays `""`, so no save logic changes. All four branches: shared code, no branch-specific copy.

### UX-008 | no mobile-keyboard or landscape handling on the active workout
- **Defect:** `grep -c "visualViewport|focusin|keyboard"` in js/app and styles.css returns nothing relevant; the numeric inputs have no `inputmode` (grep of program-app.js: 0) and there is no orientation rule (styles.css: 0 `orientation:` matches). The fixed dock (:1418) stays pinned while the soft keyboard is open.
- **Evidence:** the emulator has no soft keyboard, so the on-device behavior is NOT observed. Landscape 812x375 was observed: it works, stacking topbar (~79px) + header + dock (~80px) leaves roughly 155px of the 375px for content.
- **User cost:** On a phone in landscape the client sees about 40% of the screen as content; with the keyboard up on iOS the dock can ride over the Log button. Unverified for the keyboard.
- **Destination:** UI (hide dock while an input is focused; `inputmode="decimal"` on weight)
- **Branches:** all four
- **Fix cost:** one file for dock hide-on-focus; one line for inputmode
- **Confidence:** unverified (settle on a real iPhone: focus Weight with the dock visible)
- **Status:** OPEN

### Run 2 resolved or not filed
- **Owner-preview panel stacking against the sticky header (Kolby's defect 2): not a collision.** `.trainer-client-preview-bar` is `position:sticky;top:70px` (styles.css:1629) but is a sibling above the workout view, so it scrolls away; the workout header then sticks under the topbar. What Kolby saw on first paint is normal-flow stacking: about 290px of preview chrome pushes the workout down. Preview-mode artifact only; a real client never sees it.
- **Rest dock vs last tools row: not a defect.** At page end the 105px padding (styles.css:1512) clears the dock; Report pain, Skip exercise, Previous and Continue are all fully visible. Mid-scroll overlap is normal for a fixed dock.
- **Transient horizontal overflow and non-sticky bars** seen at first in the pane (document scrolled about 130px sideways, dock cut off, bars not sticking) disappeared after a viewport reset. I treat it as an emulation artifact from the seeded tab size, not a finding. Unverified for real devices.
- Rest dock buttons and the set-row layout at 375px are sound (see run 1 notes).

## Run 3 — client weekly check-in, 375px, live (app.ofourmaking.com = v193, local = v195)

### UX-009 | weekly check-in: unanswered pain submits as "Green · No pain" (LIVE CONFIRMED; fixed locally, not deployed)
- **Defect:** Live (v193) check-in opens with `Pain this week` preset to "Green · No pain" inside a collapsed section 2, and `Planned workouts completed` preset to "All". Local v195 already fixes both: blank "Not answered yet" first option (`index.html:642`, adherence at `:630`), section 2 `open` (`index.html:639`), reset to "" at `js/trainer/coaching-support.js:48`, refusal toasts at `coaching-support.js:119` and `:120`, pinned by `js/app/checkin-honesty.test.js`.
- **Evidence:** Live, kolby landon: opened the check-in, touched nothing, tapped Send. It was accepted ("Check-in sent... pain report"). Re-opening section 2 afterwards showed "Green · No pain" and Adherence "All" still selected. A real health claim was recorded with zero input. Confirms UX-ROADMAP.md:28/:45/:159 as live, not just in code. Roadmap cites `coaching-support.js:48` default "0"; that is already "" locally. "Energy null/5" (`trainer-hub.js:561`, roadmap said :541): not reproduced; the form always supplies energy 1-5, so it can only appear on legacy records. Unverified for those.
- **User cost:** A client who skips the form records as pain-free and fully adherent; the trainer reads it as safe. Highest-cost item this run.
- **Destination:** UI (deploy v195; no new work). Extra step: the owner's kolby record from this run is a fabricated "no pain, All" row (disposable profile).
- **Branches:** fit-4-life | journey | of-our-making | skeleton (shared index.html and coaching-support.js)
- **Fix cost:** zero code; ship v195
- **Confidence:** verified (live submit + code read)
- **Status:** OPEN (until v195 is deployed and re-checked live)

### UX-010 | weekly check-in: six 1-5 scales still pre-answer "3"
- **Defect:** sleep, stress, soreness, energy, confidence and motivation all open with `selected` on 3 (`index.html:631`-`:636`; reset to "3" by `CHECKIN_SCALE_DEFAULTS`, `js/trainer/coaching-support.js:58`). Only pain and adherence were made blank; the code comment at :56 calls the 3s "neutral" on purpose.
- **Evidence:** Live: all six showed "3 · Average/Moderate/Steady" on open and went through untouched in the UX-009 submit. The same mechanic UX-ROADMAP.md:159 rejects for pain. Whether any downstream scoring reads soreness/energy 3 as a signal: unverified.
- **User cost:** A skimming client reports soreness "Moderate" and stress "Moderate"; the trainer cannot tell a measurement from a skipped row. Lower than pain: 3 is mid-scale and none is a safety floor.
- **Destination:** UI (needs a decision first: blank-first for all six adds six taps for the common case)
- **Branches:** fit-4-life | journey | of-our-making | skeleton
- **Fix cost:** needs a decision first, then one file
- **Confidence:** verified for the defaults; unverified for downstream use (grep `item.soreness` in `js/trainer/` automations)
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). FOLLOWS THE v195 PAIN PRECEDENT, NOT AN INDIVIDUAL OWNER DECISION - revert in one step by restoring `"3"` in `CHECKIN_SCALE_DEFAULTS` and the six `selected` attributes. Identical treatment to the pain field: `index.html:631-636` each gain `<option value="" selected>Not answered yet</option>` and lose `selected` from their `3` option (3 is still reachable, just not pre-answered); `js/trainer/coaching-support.js:60` `CHECKIN_SCALE_DEFAULTS` is now blank for all six; `:131-134` refuses the submit on the first unanswered scale with "Answer the remaining 1-5 questions before sending" and `focusCheckInField`, which opens the collapsible and scrolls the field into view. The guard walks `CHECKIN_SCALE_DEFAULTS` keys minus adherence (which has its own earlier refusal), so the list cannot drift from the reset. Skipped for the retired recovery type, which hides these fields and stores null. Downstream needs no change: every writer of `sleep`/`stress`/`soreness`/`energy`/`confidence`/`motivation` is `:128`, and a value is now guaranteed present before the record is built, so no new `Number("")` zero can appear; existing records are untouched. Cost noted in the finding is real - six extra taps for the common case. `js/app/checkin-honesty.test.js` now 88 passing (was 57): one assertion changed from pinning the `"3"` defaults to pinning blanks, 31 added. All four branches: shared markup and code, no branch gate.

### UX-011 | weekly check-in: submit does not lock, reset, move or scroll
- **Defect:** `saveClientCheckIn` (`js/trainer/coaching-support.js:105`) writes the record at `:129` (`items.unshift(record)`), prints the confirmation at `:130` and toasts. For a weekly check-in nothing disables `#checkInSubmitBtn`, clears the form, scrolls, or navigates; only the recovery branch navigates (`:132`).
- **Evidence:** Live: after Send the form stayed fully filled, the button stayed live, and the confirmation is a plain 13px box under the button, partly below the fold at 375x812 with the toast overlapping it. A second tap would write a second record (code read; I did not tap twice, to avoid duplicating a record).
- **User cost:** Client cannot tell it worked unless they scroll; a second tap stacks duplicate check-ins in the trainer queue.
- **Destination:** UI
- **Branches:** fit-4-life | journey | of-our-making | skeleton
- **Fix cost:** one file (disable button after write, scrollIntoView the confirmation, offer "Back to Home")
- **Confidence:** verified for no-lock by code; duplicate-write not exercised
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). `js/trainer/coaching-support.js:70-76`: new `setCheckInSubmitSent(sent)` disables `#checkInSubmitBtn` and relabels it "Check-in sent"; unlocking restores the label through the existing `setClientCheckInMode()` so weekly / recovery wording is not duplicated. Called with `true` at `:144` only after `writeCheckIns` has succeeded (a failed write leaves the button live), and with `false` from `openClientCheckIn` (`:54`) and `selectCheckInProfile` (`:113`), which are the two paths that re-show the form. `:146` scrolls `#checkInConfirmation` into view with the same `{block:"center"}` call the refusal path uses, so the confirmation is no longer below the fold. Deliberately NOT added: a same-day or content dedupe rule - whether a second weekly check-in in one week is legitimate is an owner call, and the button lock already stops the double tap that was the reported defect. A thumb exit now exists on this screen as well (UX-014). Pinned by `js/app/checkin-honesty.test.js`: lock after write, label, confirmation shown, button still live after a refusal, and both unlock paths. All four branches: shared code, no branch gate.

### UX-012 | weekly check-in: option text clipped in the two-column selects
- **Defect:** `.compact-grid` is `repeat(auto-fit,minmax(120px,1fr))` (`styles.css:748`) so a 375px screen gets two ~150px columns; selects are padded 12px 13px (`styles.css:440`). Options like "3 · Average", "3 · Moderate", "3 · Very confident" do not fit.
- **Evidence:** Live screenshot: "3 · Averag(", "3 · Modera", with the chevron overlapping; same class as UX-007. Real client width, not a preview artifact (the check-in sits below the preview bar but the grid is the client's).
- **User cost:** Client sees a truncated label on a 1-5 scale; "Very confident" and "Very strong" cannot be told apart from "Confident" at a glance.
- **Destination:** UI
- **Branches:** fit-4-life | journey | of-our-making | skeleton
- **Fix cost:** one line (`.weekly-checkin-field` full-width single column at <=480px, or minmax(150px))
- **Confidence:** verified
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). `styles.css:1281-1282`: `@media(max-width:480px){.checkin-form .compact-grid{grid-template-columns:1fr}}` added beside the other `.checkin-*` rules. Scoped to `#checkInForm` descendants, so the shared `.compact-grid` at :748 is untouched and no other screen reflows. Scoped to the form rather than `.weekly-checkin-field` on purpose: section 2's pain selects carry only `.compact-field` (index.html:642) and are the longest option text on the screen ("Orange · Changed technique, range, or balance"), so the class-only version would have left them two-up. 480px not 560px: two columns need ~420px of viewport to fit "3 · Very confident", and above that the grid is still correct. Nested `.starter-review-fields` / `.recovery-pulse-fields` grids already span `1/-1` and flatten with it. Residual, not separately filed: the longest pain option ("Orange · Changed technique, range, or balance", index.html:642) still runs past a 375px select even at full width — that one needs shorter copy, which is an owner call. All four branches: shared stylesheet, no per-branch selector.

### UX-013 | weekly check-in: signed-in client is asked to find themselves; lookup autofocuses
- **Defect:** The first block is "Name or username / Find your profile" with "No client directory is displayed. Select your own matching profile" (`index.html:618`-`:626`), and `setTimeout(() => byId("checkInLookup").focus(),20)` at `coaching-support.js:54` focuses it on open.
- **Evidence:** Live: the lookup opened prefilled with "kolby landon" and focused, form below it; ~250px of the first screen is identity plumbing before any question. Keyboard effect NOT observed (emulator has no soft keyboard); on a phone an autofocused search field raises the keyboard at once and covers the form: unverified, settle on a real phone.
- **User cost:** Client lands on a name box they did not need, with a keyboard up before they have read a question. The form is also unreachable until a profile is matched (`checkInForm` only gets `show` after lookup).
- **Destination:** UI
- **Branches:** fit-4-life | journey | of-our-making | skeleton (check whether the signed-in client branch auto-selects; live it did)
- **Fix cost:** one file (drop the `focus()` for a signed-in client; collapse the identity panel)
- **Confidence:** verified for the autofocus and layout; unverified for the keyboard
- **Status:** OPEN

### UX-014 | check-in drops the bottom tab bar (confirms UX-ROADMAP.md:94, live)
- **Defect:** `showClientNav` requires `CLIENT_APP_VIEWS.includes(view)` (`js/app/navigation.js:57`); `CLIENT_APP_VIEWS` has the five tabs (`:7`); `checkin` is not in it.
- **Evidence:** Live: Home -> Open check-in: the bar is gone; the only exits are the top-bar "Home" button (labelled "← Home", `navigation.js:45`; shown "← Client home" on tabs) and nothing at the thumb. It does strand: a client at the bottom of a long form must scroll back to the top to leave. Not filing a duplicate fix; this is the live confirmation for the roadmap proposal.
- **User cost:** One-thumb exit lost on the most-used non-workout task; no Cancel inside the form.
- **Destination:** UI (roadmap proposal at UX-ROADMAP.md:94)
- **Branches:** fit-4-life | journey | of-our-making | skeleton
- **Fix cost:** one line (add "checkin" to the nav-visible condition)
- **Confidence:** verified
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed), check-in only — Tools deliberately left out of scope. `js/app/navigation.js:58`: the nav-visible condition is now `inClientTab || (portalRole === "client" && view === "checkin")`; `CLIENT_APP_VIEWS` at `:7` is unchanged on purpose, since adding a member there would also have changed `clientOnlyView` (:26), the homeBtn label (:43) and the preview bar (:16). `:65` now reads `if (inClientTab) renderClientAppView(view)` so the client-tab renderer keeps its exact old trigger and is never handed "checkin". `styles.css:1506`: selector widened to `.client-app-view,#view-checkin{padding-bottom:90px}` — without it the 54px bar sits over "Send weekly check-in" (index.html:662), since `main` drops to 70px bottom padding at phone width (:1479) and the bar is ~71px tall. No tab highlights on the check-in (no `data-client-tab` matches "checkin"), which is correct for a sub-screen. All four branches: no branch or capability gate on the view or the bar (only writer of `.show` is this line).

### UX-015 | form controls are 15px, below the iOS zoom threshold
- **Defect:** `select,input[type=number]` use `font-size:15px` (`styles.css:440`); the generic input rule at `:751` is 14px.
- **Evidence:** Value read from the rule; iOS Safari zooms a focused control under 16px. Not observed (no device).
- **User cost:** Tapping a select or the lookup field may zoom the page and leave it zoomed.
- **Destination:** UI
- **Branches:** all four
- **Fix cost:** one line
- **Confidence:** unverified (settle on a real iPhone)
- **Live re-verification 2026-12-08:** PARTLY STALE as filed. `styles.css:440` is still 15px and `:751` still 14px, but `styles.css:1374-1377` already raises `input`/`select`/`textarea` to 16px inside `@media(max-width:560px)` (with the iOS-zoom rationale in the comment above it, pinned by `js/app/workout-ergonomics.test.js`). So an iPhone in portrait was already at the floor; the gap was every touch viewport wider than 560px.
- **Status:** DONE 2026-12-08 (v198-client-ux-fixes, not deployed). `styles.css:1379-1385`: the same selector list repeated under `@media(hover:none) and (pointer:coarse)`, so the 16px floor also covers iPhone landscape (844-932px wide) and iPad, where the 560px query does not apply and the zoom still fires. Chose the pointer query over raising the breakpoint on purpose: a width-based bump to ~980px would have reflowed the trainer's own forms on a laptop, which the existing comment says is what the 560px limit is protecting. Base rules at `:440` and `:751` are untouched, so nothing changes for a mouse. Unverified on hardware (no notched/touch device here); the rule is standard and the layout effect is +1px of text inside flexible grids. All four branches: shared stylesheet, no per-branch selector.

### Run 3 notes
- Preview artifacts, not filed: the owner preview panel (~290px) above the form; the top bar wider than 375 in preview (Owner sign out / Client home buttons) which let the page scroll sideways under emulation; after `scroll_to` the layout sat ~100px left of origin until reset.
- Soft keyboard: not observable in the emulator.
- Not examined: starter-week and recovery variants of the form, section 3 textareas, trainer-side display of the record (outside the allowed flow).

## 2026-12-08 | filed while implementing v197 (not from a research run)

### UX-016 | active-workout set row: the <=560px named-area layout is mis-targeted on cardio and bodyweight rows
- **Defect:** `styles.css:1509` sets `grid-template-areas:"num weight reps" "num effort effort" "log log log" "skip skip skip"` and then places fields by DOM position: `.active-set-row>div:nth-of-type(2)` -> `weight` (`:1511`), `>div:nth-of-type(3)` -> `reps` (`:1512`). `js/app/program-app.js:958` appends the weight field only when `!bodyweightOnly && !cardioOnly`, so on a cardio or bodyweight row the reps field is child 2 (lands in `weight`) and the effort field is child 3 (lands in `reps`, column 3) instead of the full-width `effort` row, which is then empty and contributes only its 9px gap. `.active-set-row .active-effort{grid-area:effort}` (`:1513`) cannot correct it: the `nth-of-type` selector is specificity (0,2,1) and wins. Separately `:1516` re-declares `.active-set-row{grid-template-columns:42px 1fr 1fr}` and `.active-set-row .active-effort{grid-column:2}` later inside the same `@media (max-width:560px)` block (opens `:1473`), so the area's column span loses on source order - that was the mechanism behind UX-007.
- **Evidence:** code read. Append order at `js/app/program-app.js:958` (partner row `:798`), areas at `styles.css:1509-1515`, the leftovers at `:1516`; brace depth from `:1473` confirms both rule sets are in one media query. NOT confirmed against a render.
- **User cost:** Low. On cardio and bodyweight sets the effort control stays half width even after UX-007, and the row is one dead grid gap taller than designed.
- **Destination:** UI
- **Branches:** all four (shared stylesheet, no per-branch selector)
- **Fix cost:** one file, but not one line: place the fields by class rather than DOM position (the renderer already tags the effort cell `.active-effort`; `activeSetField` would have to tag weight and reps too) and delete the three `.active-set-row` leftovers at `:1516` that the named-area block replaced. Needs a render at 375px for each of the three row shapes before shipping.
- **Confidence:** verified in CSS and DOM order by code read; visual effect unverified.
- **Status:** OPEN (noticed while implementing UX-007, deliberately not fixed there)

### UX-017 | superset partner's typed numbers are dropped on a bodyweight or cardio A2
- **Defect:** `stashActiveSetDraft` gates the partner half on `byId("activeSetLoadB")` (`js/app/program-app.js:1037`), but `buildSupersetPartnerRow` appends the weight field only when `!bodyweightOnly && !cardioOnly` (`:808`). On a superset whose A2 is a bodyweight or cardio movement there is no `#activeSetLoadB` in the DOM, so the partner's reps and effort are never stashed and any redraw before the round is logged wipes them.
- **Evidence:** code read, 2026-12-08: the append condition at `:808` and the stash gate at `:1037`. The partner's reps input (`#activeSetRepsB`, `:796`) is present in every row shape, including the two that have no weight field. Not reproduced in a render.
- **User cost:** The client retypes reps on the A2 movement after any redraw (add a set, switch pair, open the set selector). Loss, not corruption - unlike UX-005 nothing lands under the wrong name.
- **Destination:** UI (one line: gate the partner stash on its reps input, or on its own `draftKey` tag, instead of the weight input)
- **Branches:** all four (shared client shell)
- **Fix cost:** one line
- **Confidence:** verified in code; visual effect unverified
- **Status:** OPEN (noticed while implementing UX-005; deliberately not fixed there - UX-005 only had to stop the wrong-exercise write, and this is a separate defect in the same function)

### UX-018 | a disabled .small-btn looks exactly like a live one
- **Defect:** `.small-btn` (`styles.css:757-760`) has no `:disabled` state. The eight `:disabled` / `[disabled]` rules in the stylesheet cover `.ex-btn`, `.block-move`, `.start-workout-btn`, `.portal-theme-option`, `.cloud-auth-submit`, `.active-flow-unit`, `.btn[disabled]` and form controls inside `.modal-backdrop` - none of them `.small-btn`, which is the class on nearly every action button in the client shell.
- **Evidence:** `grep -o "[^ ]*:disabled\|\[disabled\]" styles.css` lists all eight; `.small-btn:disabled` is absent. The active-workout Continue / Finish workout button is rendered `disabled title="Write down or skip every round..."` (`js/app/program-app.js:961`), as is Skip set when a set is already saved, so a client sees a full-strength primary button that does nothing when tapped. Code read, not re-measured in a render.
- **User cost:** The app's standard way of saying "not yet" is invisible. A client taps a live-looking button and gets no response and no reason. Also the only thing carrying the new check-in lock (UX-011) is the button's label, because the disabled state itself does not show.
- **Destination:** UI, one rule (`.small-btn:disabled{opacity:.45;cursor:not-allowed}` beside `:757`, matching `.start-workout-btn:disabled` at `:1327`)
- **Branches:** all four (shared stylesheet, no per-branch selector)
- **Fix cost:** one line, but it changes every screen with a disabled small button, so it wants one pass of eyes on the trainer side before shipping
- **Confidence:** verified in CSS; visual effect unverified
- **Status:** OPEN (noticed while implementing UX-011; deliberately not fixed there - app-wide styling change, not part of that finding)

## 2026-12-08 | UX-ROADMAP phase 4 build (hash routing), not a research run

### ROADMAP-P4 | hash routing for all 20 views and 21 coach destinations
- **Was:** zero `pushState`/`replaceState`/`popstate`/`hashchange` in the repo, re-verified before building. 68 surfaces at one URL, the installed Android back gesture exited the app mid-set, no screen could be linked, and `navigation.js:69` ran `window.scrollTo(0,0)` on every navigation.
- **Status:** DONE 2026-12-08 (v199-hash-routing, not deployed). New `js/app/router.js` (218 lines) wraps `window.show` as the outermost wrapper (after both work-areas.js wrappers, before `js/init.js`) and wraps `routeAuthenticatedWorkspace` to hold a deep link until auth, branch and role resolve. `js/app/navigation.js:69-70`: `scrollTo(0,0)` replaced by `routeRestoreScroll(currentView)` with the old call as the fallback. `js/app/program-app.js:5-20,85,226,245,251`: the three client sub-tab variables persist to sessionStorage (`fit4life_client_subtab_v1`), restored once per load in `renderClientAppView`. `index.html:1431` script tag, `sw.js:20` precache entry. New `js/app/router.test.js` (124 checks). No call site of `show()` was touched.
- **Branches:** all four. Routing earns no `PROGRAMMING_POLICY` key and no route name contains a branch identity (tested). The only branch-sensitive routes are the coach destinations, gated through the rail's own `navKeyAllowedHere` (`work-areas.js:618`): on **journey** (`org_type employer`, facility/timeclock/audits/staff all false) `#/coach/areas|files|archive|hours|audits|team|access` and `#/area` fall back to `#/coach`; on **fit-4-life** (university), **of-our-making** (gym) and **skeleton** (unset, defaults to gym) all 21 open.
- **Still open from phase 4:** `document.title` is still written once by `applyGymBrand` and never per route; the tab bar still does not stay on checkin and tools; `manifest.webmanifest` still has `start_url "/"` and no `shortcuts`.
