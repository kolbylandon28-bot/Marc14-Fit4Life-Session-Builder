/* The resolved programming context, and the cap the cardio route used to skip.
   Run:  node js/engine/programming-context.test.js

   The defect this file exists for: buildSession applies the only safety effort cap in the
   engine on its line 53. The cardio route returns buildCardioSession on its line 7. So for
   the whole life of the app, a client tagged with a limitation that caps effort got the same
   interval and tempo numbers as an untagged one - and those tags exist for exactly the people
   you would not want sprinting.

   Second thing pinned here: the resistance path must not move. Every number on that path came
   from applyLimitationRxCaps before and comes from the context now, so the equivalence is
   asserted directly rather than assumed. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const eng = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const renderingSrc = fs.readFileSync(path.join(root, "js", "app", "rendering.js"), "utf8");
const grab = (re, label) => {
  const m = renderingSrc.match(re);
  if (!m) throw new Error("programming-context harness lost its dependency: " + label);
  return m[0];
};

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(72) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

const ZONES = ["cardio","platform","rack","crossfit","dumbbell","machine","cable","bodyweight","band","kettlebell","household","outdoor"];
const api = new Function(
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" +
  "function loadProfiles(){return [];}\nfunction loadProgress(){return [];}\n" +
  grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs") + "\n" +
  grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups") + "\n" +
  grab(/function eligibleFor\(spec\)[\s\S]*?\n\}/, "eligibleFor") + "\n" +
  ["exercise-library.js","session-engine.js","programming-context.js","session-builders.js","personalization.js"].map(eng).join("\n") +
  "; return { buildSession, resolveProgrammingContext, programmingContextFor, withProgrammingIntensity,"
  + " narrowProgrammingContext, programmingContextTags, PROGRAMMING_CONTEXT_VERSION,"
  + " applyLimitationRxCaps, limitationRirFloor, LIMITATION_RULES, INJURY_LABELS,"
  + " cardioPrescriptionForSpec, optionArchitectureForSpec, CARDIO_ARCHITECTURES,"
  + " withResolvedSavedRx, exerciseId, auditWorkout, normalizeRir,"
  + " goalRx, ageAdjustRx, withEffortText, effortText };")();

const spec = (o) => Object.assign({
  client:"T", profileId:"p1", goal:"strength", goals:["strength"], experience:2, age:30,
  minutes:45, muscles:[], injuries:[], zones:ZONES, availableDays:3, trainingStyle:"auto",
  trainingPhase:"general", exercisePreferences:{}, exercisePrescriptions:{},
  exerciseSubstitutions:{}, limitationAssessments:{}, phaseCompoundAnchors:{},
  coachingPriorities:[], fitnessInterests:[],
}, o);

/* ---------- 1. the seam resolves once, and says what it bounded and why ---------- */
{
  const bare = api.resolveProgrammingContext(spec({}));
  t("an untagged client has no effort floor", bare.bounds.intensity.rirFloor, null);
  t("and the context records no decision to explain", bare.decisions.length, 0);
  t("the context declares its version so a stale one is detectable",
    bare.version, api.PROGRAMMING_CONTEXT_VERSION);

  const held = api.resolveProgrammingContext(spec({ injuries:["lowintensity"] }));
  t("a low-intensity tag resolves to an effort floor of 4", held.bounds.intensity.rirFloor, 4);
  t("the reason travels with the bound, not in a note that gets overwritten",
    held.bounds.intensity.because.map((b) => [b.source, b.tag, b.rirFloor]),
    [["limitation","lowintensity",4]]);
  t("and the reason carries the label a client would recognise",
    held.bounds.intensity.because[0].label, api.INJURY_LABELS.lowintensity);
  t("the decision names the rule that produced the number",
    held.decisions.map((d) => [d.bound, d.rule, d.value]),
    [["intensity","limitation_rir_floor",4]]);

  /* The tag key the engine actually reads is spec.injuries. spec.limitations is the key that
     once sat in session-builders.js and that NOTHING in js/ writes - the bug that made the
     cap dead on every path, not just cardio. Both are accepted; injuries wins. */
  t("it reads the key every spec builder writes",
    api.programmingContextTags({ injuries:["knee"] }), ["knee"]);
  t("and falls back to the key a caller might pass instead",
    api.programmingContextTags({ limitations:["knee"] }), ["knee"]);
  t("injuries wins when a spec somehow carries both",
    api.programmingContextTags({ injuries:["knee"], limitations:["shoulder"] }), ["knee"]);
  t("junk in the tag list does not become a tag",
    api.programmingContextTags({ injuries:["knee", null, "", undefined] }), ["knee"]);
  t("and a spec that is not there at all resolves to an empty context",
    api.resolveProgrammingContext(null).tags, []);
}

/* ---------- 2. the context cannot be edited, only narrowed ---------- */
{
  const held = api.resolveProgrammingContext(spec({ injuries:["lowintensity"] }));
  try { held.bounds.intensity.rirFloor = 0; } catch (e) { /* frozen in strict mode */ }
  t("a caller cannot write the floor away", held.bounds.intensity.rirFloor, 4);
  try { held.bounds.load.maxLb = 500; } catch (e) {}
  t("nor fill in a bound the engine has not earned yet", held.bounds.load.maxLb, null);

  const tighter = api.narrowProgrammingContext(held, { intensity:{ rirFloor:5 } });
  t("narrowing to a stricter floor takes the stricter one", tighter.bounds.intensity.rirFloor, 5);
  const looser = api.narrowProgrammingContext(held, { intensity:{ rirFloor:1 } });
  t("narrowing to a looser floor is refused - the tighter one stands",
    looser.bounds.intensity.rirFloor, 4);
  t("and the original context is untouched by either", held.bounds.intensity.rirFloor, 4);
  t("a ceiling can be narrowed onto a context that had none",
    api.narrowProgrammingContext(held, { intensity:{ rirCeiling:6 } }).bounds.intensity.rirCeiling, 6);
}

/* ---------- 3. the resistance path does not move ---------- */
{
  /* Same floor, same note, same numbers. Asserted against the function the old line called,
     across every tag in the table plus the combinations, so this cannot drift silently. */
  const base = api.ageAdjustRx(api.goalRx("strength", spec({})), 30, "strength");
  const tagSets = [[], ["lowintensity"], ["knee"], ["knee","shoulder"], ["lowintensity","knee"]];
  /* The NUMBERS are what must not move. The note differs in exactly one case by design: a
     floor that does not actually lower the effort no longer overwrites the prescription's
     own note with a hold-back it did not perform. */
  const nums = (rx) => [rx.sets, rx.reps, rx.rest, JSON.stringify(rx.rir), rx.reserve, rx.rirFloor === undefined ? null : rx.rirFloor];
  const viaContext = tagSets.map((tags) =>
    nums(api.withProgrammingIntensity(api.resolveProgrammingContext(spec({ injuries:tags })), { ...base })));
  const viaOldCall = tagSets.map((tags) => nums(api.applyLimitationRxCaps({ ...base }, tags)));
  t("the context produces the identical numbers the old inline cap did", viaContext, viaOldCall);
  t("and every one of the 34 tags agrees, one at a time - these are the ones that do not",
    Object.keys(api.LIMITATION_RULES).filter((tag) =>
      JSON.stringify(nums(api.withProgrammingIntensity(api.resolveProgrammingContext(spec({ injuries:[tag] })), { ...base })))
        !== JSON.stringify(nums(api.applyLimitationRxCaps({ ...base }, [tag])))), []);
  t("a floor that actually lowers the effort says so on the card",
    api.withProgrammingIntensity(api.resolveProgrammingContext(spec({ injuries:["lowintensity"] })), { ...base }).note,
    "held back by a reported limitation");
  t("a floor that changes nothing records itself but does NOT claim a hold-back",
    (() => {
      const easy = { sets:1, reps:"20 min continuous", rest:"none", rir:[4,6], reserve:false, note:"conversational; finish able to continue" };
      const out = api.withProgrammingIntensity(api.resolveProgrammingContext(spec({ injuries:["lowintensity"] })), easy);
      return [out.note, out.rirFloor, JSON.stringify(out.rir)];
    })(), ["conversational; finish able to continue", 4, "[4,6]"]);

  const a = api.buildSession(spec({ goal:"hypertrophy" }), 7);
  const b = api.buildSession(spec({ goal:"hypertrophy" }), 7);
  t("a resistance session is still deterministic at a fixed seed",
    JSON.stringify(a.prescription), JSON.stringify(b.prescription));
  t("and the built session now carries its context",
    a.programmingContext.version, api.PROGRAMMING_CONTEXT_VERSION);
}

/* ---------- 4. THE CARDIO FIX ---------- */
{
  const cardio = (tags, optionIndex) => api.buildSession(
    spec({ trainingStyle:"cardio", goal:"conditioning", goals:["conditioning"], injuries:tags, optionIndex }), 11);

  t("the three cardio architectures are aerobic, tempo and intervals",
    api.CARDIO_ARCHITECTURES.map((a) => a.id), ["aerobic","tempo","intervals"]);

  /* THE DEFECT, pinned at its source: the cardio prescription is built with no reference to
     the client's tags at all. That is correct of it - the cap was supposed to be applied
     after - and it is exactly why the missing call mattered. */
  [0,1,2].forEach((i) => {
    const arch = api.CARDIO_ARCHITECTURES[i];
    t(`  the raw ${arch.id} prescription is tag-blind, which is why the cap had to fire`,
      JSON.stringify(api.cardioPrescriptionForSpec(spec({ trainingStyle:"cardio", optionIndex:i, injuries:["lowintensity"] }), arch))
        === JSON.stringify(api.cardioPrescriptionForSpec(spec({ trainingStyle:"cardio", optionIndex:i }), arch)), true);
  });

  [0,1,2].forEach((i) => {
    const arch = api.CARDIO_ARCHITECTURES[i].id;
    const held = cardio(["lowintensity"], i), free = cardio([], i);
    /* Aerobic base is ALREADY conversational at rir 4-6, so the floor of 4 changes none of its
       numbers - it only records the floor, which is what stops a later phase shift pushing it
       under. Tempo sits at 2-3 and intervals at 1-2: those are the two the missing cap was
       actually letting through, and those are the two that must move. */
    t(`  the ${arch} route ${i === 0 ? "already sat at the floor" : "was over the floor and now moves"}`,
      JSON.stringify(held.prescription.rir) === JSON.stringify(free.prescription.rir), i === 0);
    t(`  the ${arch} session is held at or above the floor of 4`,
      Math.min.apply(null, held.prescription.rir) >= 4, true);
    t(`  and the floor is recorded on the ${arch} prescription, not just applied once`,
      held.prescription.rirFloor, 4);
    /* Aerobic was never over the floor, so it keeps its own coaching note and only records
       the floor. The two routes the cap actually rescues say why. */
    t(`  the ${arch} session's note tells the truth about whether it was held back`,
      held.prescription.note, i === 0 ? "conversational; finish able to continue" : "held back by a reported limitation");
    t(`  the untagged ${arch} session is not told it was held back`,
      [free.prescription.rirFloor === undefined || free.prescription.rirFloor === null,
       String(free.prescription.note || "").indexOf("held back") === -1], [true,true]);
    /* The bonus. cardioPrescriptionForSpec carries rir but authors no rpe, and the session
       prescription never went through withEffortText - so a cardio workout had no
       session-level effort number for the audit or the client card to read. */
    t(`  every ${arch} session now carries a readable effort number`,
      typeof free.prescription.rpe === "string" && free.prescription.rpe.length > 0, true);
    t(`  including the held-back one`,
      typeof held.prescription.rpe === "string" && held.prescription.rpe.length > 0, true);
    t(`  and the conditioning block agrees with the session on the ${arch} route`,
      JSON.stringify(held.blocks.find((b) => b.key === "conditioning").rx.rir),
      JSON.stringify(held.prescription.rir));
  });

  t("the cardio session carries the context that held it back",
    cardio(["lowintensity"], 2).programmingContext.bounds.intensity.rirFloor, 4);
}

/* ---------- 5. a saved prescription cannot go round the back of the floor ---------- */
{
  const working = (session) => {
    const block = session.blocks.find((b) => !["warmup","mobility","primer","cooldown"].includes(b.key) && b.items.length);
    return { block, exercise:block.items[0] };
  };
  const held = spec({ goal:"strength", injuries:["lowintensity"] });
  const first = working(api.buildSession(held, 5));
  const id = api.exerciseId(first.exercise);

  t("a held-back client's lift starts at the floor", first.exercise.rx.rir, [4,4]);
  t("and the floor is recorded on the lift, not only on the session",
    first.exercise.rx.rirFloor, 4);

  /* THE BREACH. These are the numbers I actually got out of the engine before this fix:
     Chair squat, rir [0,0], load 95% 1RM, tempo explosive - with rirFloor 4 still on the
     object - and auditWorkout scored it 98. */
  const saved = { rir:[0,0], load:"95% 1RM", tempo:"explosive", sets:"5", reps:"3" };
  const breached = api.buildSession(spec({ goal:"strength", injuries:["lowintensity"], exercisePrescriptions:{ [id]:saved } }), 5);
  const after = working(breached).exercise;
  t("a saved prescription no longer breaches the medical floor", after.rx.rir, [4,4]);
  t("the floor survives the merge that used to discard it", after.rx.rirFloor, 4);
  t("the effort text agrees with the effort that was actually applied",
    after.rx.rpe, api.withEffortText({ ...after.rx }).rpe);
  t("what the coach asked for is recorded, not silently dropped",
    [after.rx.overruled.asked, after.rx.overruled.applied, after.rx.overruled.bound],
    [[0,0],[4,4],"intensity"]);
  /* The parts of a saved prescription that no bound covers yet are still the coach's. This is
     the honest limit of this fix: sets, reps, load and tempo pass through untouched, because
     there is no bound for them until increment 6. */
  t("the rest of the saved prescription is still applied as written",
    [after.rx.sets, after.rx.reps, after.rx.load, after.rx.tempo],
    ["5","3","95% 1RM","explosive"]);

  /* And where there is no bound, the coach's saved number is law. The fix must not quietly
     make the engine override a trainer who has no limitation to answer to. */
  const freeFirst = working(api.buildSession(spec({ goal:"strength" }), 5));
  const freeId = api.exerciseId(freeFirst.exercise);
  const freeAfter = working(api.buildSession(spec({ goal:"strength", exercisePrescriptions:{ [freeId]:{ rir:[1,1], sets:"5" } } }), 5)).exercise;
  t("an untagged client's saved prescription is applied exactly as asked", freeAfter.rx.rir, [1,1]);
  t("and nothing claims to have overruled it", freeAfter.rx.overruled, undefined);

  /* The funnel in isolation: the tighter bound wins whichever side it arrives from. */
  t("a saved rx cannot lower a floor the prescription already carried",
    api.withResolvedSavedRx({ rir:[4,4], rirFloor:4 }, { rir:[0,0], rirFloor:0 }).rir, [4,4]);
  t("a saved rx CAN be stricter than the bound asks",
    api.withResolvedSavedRx({ rir:[2,3], rirFloor:2 }, { rir:[5,5] }).rir, [5,5]);
  t("a context floor reaches a prescription that never carried one",
    api.withResolvedSavedRx({ rir:[2,3] }, { rir:[0,0] },
      api.resolveProgrammingContext(spec({ injuries:["lowintensity"] }))).rir, [4,4]);
  t("and with no bound anywhere the merge is the plain merge it always was",
    api.withResolvedSavedRx({ rir:[2,3], sets:"3" }, { rir:[1,2], sets:"4" }).rir, [1,2]);
}

/* ---------- 6. the seam is where the code says it is ---------- */
{
  const builders = eng("session-builders.js"), engine = eng("session-engine.js");
  t("the context is resolved BEFORE the route branches",
    builders.indexOf("resolveProgrammingContext(spec)") < builders.indexOf("return buildCardioSession"), true);
  t("buildSession no longer re-derives the cap inline",
    /applyLimitationRxCaps\(/.test(builders), false);
  t("and the cardio builder applies the bound it used to skip",
    /withProgrammingIntensity\(programming,\s*cardioPrescriptionForSpec/.test(engine), true);
  t("the cardio builder accepts the context the resistance path resolved",
    /function buildCardioSession\(spec, seed, pool, inheritedContext\)/.test(engine), true);
  t("the saved-prescription merge is no longer a bare spread",
    /exercise\.rx = \{\.\.\.\(exercise\.rx \|\| block\.rx \|\| \{\}\),\.\.\.saved\}/.test(engine), false);
  t("and it goes through the funnel instead",
    /exercise\.rx = withResolvedSavedRx\(/.test(engine), true);
  t("both routes put the context on the finished session",
    [builders, engine].map((src) => /programmingContext/.test(src)), [true,true]);
  t("the context file is loaded before the builders that read it",
    (() => {
      const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
      return html.indexOf("js/engine/programming-context.js") > html.indexOf("js/engine/session-engine.js")
        && html.indexOf("js/engine/programming-context.js") < html.indexOf("js/engine/session-builders.js");
    })(), true);
  /* One tag of thirty-four carries a rirFloor. That is not a bug in this increment - it is the
     reason increment 3 exists - but it is pinned so a later widening is a deliberate act. */
  t("exactly one limitation rule carries an effort floor today",
    Object.keys(api.LIMITATION_RULES).filter((k) => Number.isFinite(Number(api.LIMITATION_RULES[k].rirFloor))),
    ["lowintensity"]);
}

/* ---------- 7. no harness builds a session without the context loaded ---------- */
{
  /* Adding this file broke seven test harnesses at once, because each concatenates the engine
     files by hand and none of them knew about a new one. That is a trap the next person will
     fall into too, so it is a guard rather than a memory. */
  const dir = fs.readdirSync(__dirname).filter((f) => f.endsWith(".test.js"));
  const appDir = path.join(root, "js", "app");
  const all = dir.map((f) => [path.join("js","engine",f), fs.readFileSync(path.join(__dirname, f), "utf8")])
    .concat(fs.readdirSync(appDir).filter((f) => f.endsWith(".test.js"))
      .map((f) => [path.join("js","app",f), fs.readFileSync(path.join(appDir, f), "utf8")]));
  const offenders = all.filter(([, src]) =>
    /new Function\(/.test(src) && /"session-engine\.js"/.test(src)
    && /\bbuildSession\b/.test(src) && !/programming-context\.js/.test(src)).map(([f]) => f);
  t("every harness that builds a session loads the context file", offenders, []);
}

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
