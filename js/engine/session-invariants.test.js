/* Invariants that must hold for EVERY session the engine can be asked to build.
   Run:  node js/engine/session-invariants.test.js

   Every check here is a defect found on 2026-12-02 by generating all 37,632 reachable
   specs and looking at the output. Each one passed the whole existing suite first.

   1. experience 0 crashed the builder. RX_TABLE is keyed 1|2|3, a profile starts life as
      experience:"" (personalization.js), and four editors read a select with Number() - so
      "" and null both arrive as 0 and RX_TABLE[goal][0] is undefined. Reading a property of
      it threw before a single block was built: no workout at all, for any goal, at any age,
      on any equipment. 8,064 of the 37,632 specs.
   2. The conditioning goal returned a session with ZERO blocks on machines-only, cables-only
      or platform-only equipment. Conditioning movements exist in none of those zones, and
      warm-up movements live only in cardio, bodyweight and outdoor - so the pool was empty,
      every `if (x.length)` guard declined to emit its block, and the client got an empty
      page. 576 specs.
   3. 192 sessions had resistance work and no warm-up. The warm-up guarantee added the day
      before only covered the resistance builder; the cardio route had its own warm-up path
      with no fallback.
   4. The athletic conditioning cell authored its own "RPE 8" string and carried no rir, so
      it sat outside the effort primitive: deloads, age caps and limitation floors all
      skipped it. 5,888 items.
   5. A conditioning block got the resistance RIR-5 ceiling on the resistance route and no
      ceiling on the cardio route, so the same conversational prescription was clamped
      harder on one route than the other. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const eng = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const renderingSrc = fs.readFileSync(path.join(root, "js", "app", "rendering.js"), "utf8");
const grab = (re, label) => {
  const m = renderingSrc.match(re);
  if (!m) throw new Error("session-invariants harness lost its dependency: " + label);
  return m[0];
};

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

const ZONES = ["cardio","platform","rack","crossfit","dumbbell","machine","cable","bodyweight","band","kettlebell","household","outdoor"];
const api = new Function(
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" +
  "function loadProfiles(){return [];}\nfunction loadProgress(){return [];}\n" +
  grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs") + "\n" +
  grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups") + "\n" +
  grab(/function eligibleFor\(spec\)[\s\S]*?\n\}/, "eligibleFor") + "\n" +
  ["exercise-library.js","session-engine.js","programming-context.js","session-builders.js","personalization.js"].map(eng).join("\n") +
  "; return { buildSession, experienceKey, goalRx, effortText, RX_TABLE, NO_CEILING_BLOCKS, WORKING_RIR_MAX, unequippedPool, eligible };")();

const spec = (o) => Object.assign({
  client: "T", profileId: "p1", goal: "strength", goals: ["strength"], experience: 2, age: 30,
  minutes: 45, muscles: [], injuries: [], zones: ZONES, availableDays: 3, trainingStyle: "auto",
  trainingPhase: "general", exercisePreferences: {}, exercisePrescriptions: {},
  exerciseSubstitutions: {}, limitationAssessments: {}, phaseCompoundAnchors: {},
  coachingPriorities: [], fitnessInterests: [],
}, o);

/* ---------- 1. the experience key ---------- */
t("a blank experience reads as the most conservative column, not 0",
  api.experienceKey(""), 1);
t("and so do null, undefined, 0 and a word",
  [null, undefined, 0, "beginner"].map(api.experienceKey), [1,1,1,1]);
t("a number above the table clamps to the top column",
  [4, 9, 100].map(api.experienceKey), [3,3,3]);
t("a numeric string still selects its column",
  ["2","3"].map(api.experienceKey), [2,3]);
t("it reads the experience off a spec object too",
  api.experienceKey({ experience: 3 }), 3);
t("goalRx never hands back undefined for a blank experience",
  typeof api.goalRx("strength", "").sets, "number");
t("an unknown goal falls back to a real column instead of throwing",
  typeof api.goalRx("not-a-goal", 2).sets, "number");
[0, null, undefined, "", "beginner", 1, 2, 3, "2", 9].forEach((experience) => {
  let built = "threw";
  try { built = typeof api.buildSession(spec({ experience })).prescription; } catch (e) { built = "threw: " + e.message; }
  t("buildSession survives experience=" + JSON.stringify(experience), built, "object");
});
t("a blank experience is prescribed the same as experience 1",
  api.buildSession(spec({ experience: "" })).prescription.rpe,
  api.buildSession(spec({ experience: 1 })).prescription.rpe);

/* ---------- 2. the authored RPE cell ---------- */
t("every cell in RX_TABLE carries a rir",
  Object.keys(api.RX_TABLE).every((g) => [1,2,3].every((e) => Array.isArray(api.RX_TABLE[g][e].rir))), true);
t("the athletic conditioning cell still reads RPE 8 now that it is derived",
  api.effortText({ rir: [2,2], reserve: false, note: "repeat the same output" }),
  "RPE 8 · repeat the same output");
t("and RPE 7 for a client 55+",
  api.effortText({ rir: [3,3], reserve: false, note: "repeat the same output" }),
  "RPE 7 · repeat the same output");
t("no engine file authors an RPE string with no rir beside it",
  /rpe: *\(?["'(]RPE/.test(eng("session-engine.js") + eng("session-builders.js")), false);

/* ---------- 3. aerobic work is exempt from the resistance ceiling ---------- */
t("the ceiling exemption names the conditioning block",
  api.NO_CEILING_BLOCKS.includes("conditioning"), true);
t("and still covers warm-up, primer, mobility and cool-down",
  ["warmup","primer","mobility","cooldown"].every((k) => api.NO_CEILING_BLOCKS.includes(k)), true);
t("but never exempts a resistance block",
  ["strength","secondary","accessory","iso","circuit","power","plyo","core","finisher"]
    .some((k) => api.NO_CEILING_BLOCKS.includes(k)), false);

/* ---------- 4. a body is always available equipment ---------- */
t("widening the pool for machines-only finds unequipped conditioning work",
  api.unequippedPool(spec({ zones: ["machine"] }), 30).some((e) => e.pattern === "conditioning"), true);
t("and it does not widen a pool that already has bodyweight",
  api.unequippedPool(spec({ zones: ["bodyweight","machine"] }), 30).length, 0);
t("the widened pool still refuses what a limitation blocks",
  api.unequippedPool(spec({ zones: ["machine"], injuries: ["lowintensity"] }), 30)
    .every((e) => Number(e.impact || 0) === 0), true);

/* ---------- 5. the sweep: invariants over every reachable shape ---------- */
const COOL = ["warmup","primer","mobility","cooldown"];
const GOALS_ALL = ["strength","hypertrophy","fatloss","athletic","conditioning","recovery","general"];
const EMPTY = [], NOWARM = [], NORX = [], OVER = [], CONTRA = [], THREW = [];
let built = 0;
for (const goal of GOALS_ALL)
  for (const experience of [0, 1, 3])
    for (const age of [14, 35, 75])
      for (const minutes of [30, 60])
        for (const injuries of [[], ["lowintensity"], ["knee","shoulder","lowback"]])
          /* The three single-zone sets that carry no conditioning movement at all, plus a
             full gym as the control. */
          for (const zones of [["machine"], ["platform"], ["cable"], ZONES]) {
            const where = [goal, "xp" + experience, age + "y", minutes + "min",
              injuries.join("+") || "none", zones.length === 1 ? zones[0] : "full gym"].join(" ");
            let s;
            try { s = api.buildSession(spec({ goal, goals: [goal], experience, age, minutes, injuries, zones })); }
            catch (e) { THREW.push(where + ": " + e.message); continue; }
            built++;
            const filled = (s.blocks || []).filter((b) => b.items && b.items.length);
            if (!filled.length) { EMPTY.push(where); continue; }
            if (filled.some((b) => !COOL.includes(b.key)) && !filled.some((b) => b.key === "warmup")) NOWARM.push(where);
            for (const b of filled) for (const item of b.items) {
              const rx = item.rx || b.rx || {}, r = rx.rir;
              const working = !COOL.includes(b.key) && goal !== "recovery";
              if (working && (!Array.isArray(r) || r.length !== 2 || !Number.isFinite(Number(r[0])))) NORX.push(where + " / " + b.key);
              else if (working && !api.NO_CEILING_BLOCKS.includes(b.key) && (Number(r[0]) < 0 || Number(r[1]) > api.WORKING_RIR_MAX)) OVER.push(where + " / " + b.key + " " + JSON.stringify(r));
              if (Number.isFinite(Number(rx.rirFloor)) && /failure/i.test(String(rx.note || ""))) CONTRA.push(where + " / " + b.key);
            }
          }
const first = (arr) => arr.slice(0, 3);
t("every spec in the sweep builds (" + built + " specs)", first(THREW), []);
t("no session comes back with nothing in it", first(EMPTY), []);
t("no session has resistance work and no warm-up", first(NOWARM), []);
t("every working item carries an effort number", first(NORX), []);
t("no resistance item escapes the RIR ceiling or floor", first(OVER), []);
t("no capped item still tells the client to go to failure", first(CONTRA), []);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
