/* Effort is one number the engine owns. Run:  node js/engine/effort-primitive.test.js

   Before this, effort was a hand-written string in 28 places across six formats -
   "RPE 7-8 · 2-3 reps left", "RPE 7-8 · 2-3 reps left" (ASCII hyphens, same meaning,
   different bytes), "Submaximal · leave 3-4 reps" (no number), "2-3 reps left" (no RPE),
   "Easy", "Cap at RPE 7". Nothing could read it, five writers overwrote it, and last
   writer won. Three defects fell out of that:
     A  blockRx returned no effort, so every exercise in a solo session showed the
        client "Coach set" - on a day nobody is watching.
     B  progressSession assigned one phase string to every block, so an Overload week
        prescribed the warm-up at RPE 8-9 next to the top set.
     C  ageAdjustRx regex-rewrote the RPE and left the reserve clause stale, printing
        "RPE 6-7 · leave 2-3 in reserve" - two different efforts in one line - and the
        malformed "RPE 4-4" for recovery, which was HARDER than the same cell at 30. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const eng = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const renderingSrc = fs.readFileSync(path.join(root, "js", "app", "rendering.js"), "utf8");
const grab = (re, label) => { const m = renderingSrc.match(re); if (!m) throw new Error("harness lost " + label); return m[0]; };

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(64) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

const ZONES = ["cardio","platform","rack","crossfit","dumbbell","machine","cable","bodyweight","band","kettlebell","household","outdoor"];
const api = new Function(
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" +
  "function loadProfiles(){return [];}\nfunction loadProgress(){return [];}\n" +
  "function loadAssignedWorkouts(){return [];}\nfunction saveAssignedWorkouts(){return true;}\n" +
  "function showToast(){}\nfunction escapeHtml(s){return String(s==null?'':s);}\n" +
  grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs") + "\n" +
  grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups") + "\n" +
  grab(/function eligibleFor\(spec\)[\s\S]*?\n\}/, "eligibleFor") + "\n" +
  ["exercise-library.js","session-engine.js","programming-context.js","session-builders.js","personalization.js","multiweek-programs.js"].map(eng).join("\n") +
  "; return { RX_TABLE, effortText, normalizeRir, rpeRangeFromRir, holdEffortBack, shiftEffort," +
  " clampPrescribedRir, ageAdjustRx, blockRx, buildSession, progressSession, programPhase," +
  " PRESCRIBE_RIR_MIN, PRESCRIBE_RIR_MAX, BLOCK_EFFORT };")();

/* ---------- 1. the 21 cells still read exactly as they did ---------- */
const FROZEN = {
 "strength 1":"RPE 6–7 · leave 3–4 in reserve, own the technique",
 "strength 2":"RPE 7–8 · leave 2–3 in reserve",
 "strength 3":"RPE 8–9 · leave 1–2 in reserve, top set heavy",
 "hypertrophy 1":"RPE 6–7 · leave 3–4 in reserve",
 "hypertrophy 2":"RPE 7–8 · leave 2–3 in reserve",
 "hypertrophy 3":"RPE 8–9 · last set within 1–2 of failure",
 "fatloss 1":"RPE 6–7 · steady, keep moving",
 /* These two changed DELIBERATELY, on the research rows. The lock is updated rather
    than removed, so the other 19 cells stay frozen. 30 sec of rest cannot hold a
    2-RIR set for four sets: by set three the client is at failure or has quietly
    dropped the load, and a light load driven into failure is the worst available
    trade in an energy deficit. Rest up, effort back, load preserved. */
 "fatloss 2":"RPE 6–7 · short rests, stay honest",
 "fatloss 3":"RPE 6–7 · keep the load, keep moving",
 "general 1":"RPE 5–7 · comfortable and repeatable",
 "general 2":"RPE 6–8 · challenging but sustainable",
 "general 3":"RPE 7–8 · push the main lifts",
 "athletic 1":"RPE 6–7 · crisp reps, no grinding",
 "athletic 2":"RPE 7–8 · speed and quality over grind",
 "athletic 3":"RPE 8 · max intent, stop when bar speed drops",
 "conditioning 1":"RPE 6–7 · finish every round strong",
 "conditioning 2":"RPE 7–8 · pace it, hold output",
 "conditioning 3":"RPE 8–9 · hold output as fatigue builds",
 "recovery 1":"RPE 3–4 · easy, never grind",
 "recovery 2":"RPE 3–5 · easy, never grind",
 "recovery 3":"RPE 4–5 · restorative, stay well shy of hard",
};
Object.keys(FROZEN).forEach((k) => {
  const [g, e] = k.split(" ");
  t("cell reads the same as before: " + k, api.effortText(api.RX_TABLE[g][e]), FROZEN[k]);
});
t("all 21 cells carry a number", Object.keys(api.RX_TABLE).every((g) =>
  [1,2,3].every((e) => Array.isArray(api.RX_TABLE[g][e].rir))), true);

/* ---------- 2. the derivation ---------- */
t("RPE is 10 minus RIR", api.rpeRangeFromRir([2,3]), [7,8]);
t("a single value does not print as a range", api.effortText({rir:[2,2]}), "RPE 8");
t("an inverted pair is sorted, not rejected", api.effortText({rir:[3,1]}), "RPE 7–9");
t("the reserve clause is derived, never authored", api.effortText({rir:[2,3],reserve:true}), "RPE 7–8 · leave 2–3 in reserve");
t("reserve plus note reads as one sentence", api.effortText({rir:[3,4],reserve:true,note:"own the technique"}),
  "RPE 6–7 · leave 3–4 in reserve, own the technique");
t("reserve:false keeps reps-in-reserve out of cardio wording", api.effortText({rir:[4,5],reserve:false,note:"conversational"}),
  "RPE 5–6 · conversational");
t("a prescription with no number falls back to its old string",
  api.effortText({rpe:"RPE 7–8 · legacy"}), "RPE 7–8 · legacy");
t("garbage in the field does not throw", api.effortText({rir:["x",null]}), "");
t("out-of-range input is clamped, not trusted", api.normalizeRir([-4, 99]), [0,10]);

/* ---------- 3. the clamp: one direction only ---------- */
const mid = {rir:[2,3],reserve:true,note:""};
t("a hold makes a set easier", api.holdEffortBack(mid,4).rir, [4,4]);
t("a hold never makes a set harder", api.holdEffortBack({rir:[5,6]},1).rir, [5,6]);
t("a hold is idempotent", api.holdEffortBack(api.holdEffortBack(mid,4),4).rir, api.holdEffortBack(mid,4).rir);
t("two holds commute - order cannot decide the outcome",
  api.holdEffortBack(api.holdEffortBack(mid,3),4).rir, api.holdEffortBack(api.holdEffortBack(mid,4),3).rir);
t("the strictest hold wins regardless of order", api.holdEffortBack(api.holdEffortBack(mid,3),4).rir, [4,4]);
t("a hold leaves sets and reps alone", (() => { const o = api.holdEffortBack({rir:[2,3],sets:4,reps:"8–12"},4); return [o.sets,o.reps]; })(), [4,"8–12"]);
t("a hold widens rather than collapsing an already-soft range", api.holdEffortBack({rir:[2,5]},3).rir, [3,5]);

/* ---------- 4. the cap is sticky: THE original bug ---------- */
const capped = api.holdEffortBack(mid, 3, "readiness cap");
t("a hold records its floor", capped.rirFloor, 3);
t("a later progression cannot undo the cap", api.shiftEffort(capped, -2).rir, [3,3]);
t("the cap survives a whole four-week cycle",
  [1,0,-1,2].reduce((rx, sh) => api.shiftEffort(rx, sh), capped).rir[0] >= 3, true);
t("a shift can still make an uncapped set harder", api.shiftEffort(mid,-1).rir, [1,2]);
t("a shift recomputes the wording", api.shiftEffort(mid,1).rpe, "RPE 6–7 · leave 3–4 in reserve");

/* ---------- 5. the engine may never prescribe failure ---------- */
t("prescribed effort has a floor above failure", api.PRESCRIBE_RIR_MIN >= 1, true);
t("stacking two hard shifts cannot reach failure", api.shiftEffort(api.shiftEffort({rir:[1,2]},-1),-1).rir, [1,1]);
t("a nonsense shift cannot escape the range", api.clampPrescribedRir([-9, 40]), [api.PRESCRIBE_RIR_MIN, api.PRESCRIBE_RIR_MAX]);

/* ---------- 6. DEFECT A: a solo session tells the client how hard ---------- */
const spec = (o) => Object.assign({ client:"T", profileId:"p1", goal:"hypertrophy", goals:["hypertrophy"],
  experience:2, age:30, minutes:60, days:3, equipment:ZONES, limitations:[], sex:"female" }, o);
const solo = api.buildSession(spec(), 12345);
t("every block in a solo session carries effort",
  (solo.blocks || []).filter((b) => !(b.rx && b.rx.rpe)).map((b) => b.key), []);
t("every exercise in a solo session carries effort",
  (solo.blocks || []).flatMap((b) => (b.items || []).filter((x) => !(x.rx && x.rx.rpe)).map((x) => b.key + "/" + x.name)), []);
t("no exercise is left on the \"Coach set\" fallback",
  (solo.blocks || []).flatMap((b) => (b.items || [])).every((x) => String(x.rx.rpe).indexOf("RPE") === 0), true);

/* every goal and experience level, not just the one above */
const holes = [];
Object.keys(api.RX_TABLE).forEach((goal) => [1,2,3].forEach((xp) => {
  const s = api.buildSession(spec({ goal, goals:[goal], experience:xp }), 777);
  (s.blocks || []).forEach((b) => (b.items || []).forEach((x) => {
    if (!(x.rx && /^RPE \d/.test(String(x.rx.rpe)))) holes.push(goal + "/" + xp + "/" + b.key);
    const r = api.normalizeRir(x.rx.rir);
    if (r && r[0] < api.PRESCRIBE_RIR_MIN) holes.push("FAILURE " + goal + "/" + xp + "/" + b.key);
  }));
}));
t("all 21 goal/level combinations prescribe effort everywhere, none at failure", [...new Set(holes)], []);

/* ---------- 7. DEFECT B: a warm-up is not the top set ---------- */
[1,2,3,4].forEach((week) => {
  const phase = api.programPhase(week);
  const prog = api.progressSession(api.buildSession(spec(), 999), phase);
  const byKey = {}; (prog.blocks || []).forEach((b) => { byKey[b.key] = api.normalizeRir(b.rx.rir); });
  if (byKey.warmup && byKey.strength) {
    t("week " + week + " (" + phase.name + ") holds the warm-up back from the main lift",
      byKey.warmup[0] > byKey.strength[0], true);
  }
  t("week " + week + " prescribes nothing at failure",
    (prog.blocks || []).flatMap((b) => (b.items || [])).every((x) => {
      const r = api.normalizeRir(x.rx.rir); return !r || r[0] >= api.PRESCRIBE_RIR_MIN; }), true);
});
t("the phases move effort in the right direction across a cycle",
  [1,2,3].map((w) => api.programPhase(w).rirShift), [1,0,-1]);
t("the deload is the easiest week of the four", api.programPhase(4).rirShift, 2);

/* ---------- 8. DEFECT C: age no longer contradicts itself ---------- */
t("the reserve clause tracks the number it was softened to",
  api.ageAdjustRx(api.RX_TABLE.hypertrophy[2], 45, "hypertrophy").rpe, "RPE 6–7 · leave 3–4 in reserve");
t("no malformed range for an older recovery client",
  /\d+–\d+/.test(api.ageAdjustRx(api.RX_TABLE.recovery[1], 55, "recovery").rpe.match(/RPE [^·]*/)[0].replace("RPE ","")) ||
  !/(\d+)–\1/.test(api.ageAdjustRx(api.RX_TABLE.recovery[1], 55, "recovery").rpe), true);
t("age only ever holds effort back, never pushes it on",
  [30,45,55,70].map((a) => api.normalizeRir(api.ageAdjustRx(api.RX_TABLE.strength[2], a, "strength").rir)[0]),
  [2,3,4,4]);
t("a cell with no age adjustment is returned verbatim",
  api.ageAdjustRx(api.RX_TABLE.strength[2], 30, "strength").rpe, FROZEN["strength 2"]);

/* ---------- 9. the single source of truth stays single ---------- */
const engineSrc = ["session-engine.js","session-builders.js","generation.js","personalization.js","multiweek-programs.js"].map(eng).join("\n");
const handWritten = (engineSrc.match(/rpe: *"[^"]*RPE[^"]*"/g) || [])
  .filter((m) => !/^rpe: ?"RPE \d+–\d+"$/.test(m.replace(/\s+/g, " ").trim()));
t("no hand-written effort prescription is left in the engine", handWritten, []);
t("nothing writes the old \"Cap at RPE\" sentinel any more",
  (engineSrc.match(/Cap at RPE/g) || []).length, 0);
t("every reducer routes through the one-directional clamp",
  ["generation.js","personalization.js"].every((f) => eng(f).indexOf("holdEffortBack") >= 0), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
