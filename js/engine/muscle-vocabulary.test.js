/* Run: node js/engine/muscle-vocabulary.test.js
   The delt / arm split he asked for on 2026-12-11. Three things are pinned here:

   1. VOCABULARY. Five new keys, and every picker reads the same list.
   2. TARGET vs ASSISTANCE. `muscles` is what a movement is programmed FOR and is the
      only thing the relevance gate reads. `assists` is what it also loads and must
      never open the gate. The failure this exists to prevent: a trainer picks
      "triceps" and the generator hands back a barbell bench press as the main lift.
   3. THE CALLS. A sample of the ~101 movements whose tags were a judgement call,
      so a later edit that quietly reverses one of them fails here. */

const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const eng = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const renderingSrc = read("js/app/rendering.js");
const grab = (re, label) => {
  const m = renderingSrc.match(re);
  if (!m) throw new Error("muscle-vocabulary harness lost its dependency: " + label);
  return m[0];
};

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(74) + (ok ? "" : "\n         got  " + JSON.stringify(got) + "\n        want  " + JSON.stringify(want)));
};

const ZONES = ["cardio","platform","rack","crossfit","dumbbell","machine","cable","bodyweight","band","kettlebell","household","outdoor"];
const api = new Function(
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" +
  "function loadProfiles(){return [];}\nfunction loadProgress(){return [];}\n" +
  grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs") + "\n" +
  grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups") + "\n" +
  grab(/function eligibleFor\(spec\)[\s\S]*?\n\}/, "eligibleFor") + "\n" +
  ["exercise-library.js","session-engine.js","programming-context.js","session-builders.js","personalization.js"].map(eng).join("\n") +
  "; return { LIBRARY, MUSCLES, MUSCLE_LABELS, MUSCLE_GROUPS, MUSCLE_GROUP_OF, MUSCLE_LIST, ASSIST_MUSCLE_LIST, REGION_MUSCLES, muscleMatches, muscleScore, assistScore, purity, muscleAllowed, primeMover };")();

const L = api.LIBRARY;
const byName = new Map(L.map((e) => [e.name, e]));
const ex = (name) => { const e = byName.get(name); if (!e) throw new Error("gone from the library: " + name); return e; };
const allowed = (targets) => L.filter((e) => api.muscleAllowed(e, targets)).map((e) => e.name);
const NEW = ["frontdelt","sidedelt","reardelt","biceps","triceps"];

/* ---------- 1. the vocabulary ---------- */

NEW.forEach((key) => t(key + " is a muscle the app can name", Boolean(api.MUSCLE_LABELS[key]), true));
t("the five read as a trainer writes them",
  NEW.map((k) => api.MUSCLE_LABELS[k]), ["Front delt","Side delt","Rear delt","Biceps","Triceps"]);
t("fourteen choices in every picker", api.MUSCLE_LIST.length, 14);
t("the picker list and the labels are the same list in the same order",
  api.MUSCLE_LIST, Object.keys(api.MUSCLE_LABELS));
t("the nine original keys all survived",
  ["chest","back","shoulders","quads","hamstrings","glutes","arms","calves","core"]
    .every((k) => api.MUSCLE_LIST.includes(k)), true);
t("the engine's own target vocabulary is the specific muscles, no groups",
  api.MUSCLES, ["chest","back","frontdelt","sidedelt","reardelt","quads","hamstrings","glutes","biceps","triceps","calves","core"]);
t("the assistance picker offers those same specific muscles",
  api.ASSIST_MUSCLE_LIST, api.MUSCLES);
t("shoulders and arms are groups, not targets the library writes",
  [api.MUSCLE_GROUPS.shoulders, api.MUSCLE_GROUPS.arms],
  [["frontdelt","sidedelt","reardelt"],["biceps","triceps"]]);

/* ---------- 2. nothing in the library still says "arms" or "shoulders" ---------- */

t("no exercise is tagged with a group any more",
  L.filter((e) => (e.muscles || []).some((m) => m === "arms" || m === "shoulders")).map((e) => e.name), []);
t("every muscle tag in the library is a key the app knows",
  [...new Set(L.flatMap((e) => e.muscles || []))].filter((m) => !api.MUSCLES.includes(m)), []);
t("every assistance tag is a key the app knows",
  [...new Set(L.flatMap((e) => e.assists || []))].filter((m) => !api.ASSIST_MUSCLE_LIST.includes(m)), []);
t("nothing is listed as both a target and an assist of the same movement",
  L.filter((e) => (e.assists || []).some((m) => (e.muscles || []).includes(m))).map((e) => e.name), []);

/* ---------- 3. a group answers for its members, in both directions ---------- */

t("a front-delt movement answers a request for shoulders", api.muscleMatches("frontdelt", ["shoulders"]), true);
t("a legacy exercise still tagged shoulders answers a request for front delt",
  api.muscleMatches("shoulders", ["frontdelt"]), true);
t("biceps answers arms and arms answers triceps",
  [api.muscleMatches("biceps", ["arms"]), api.muscleMatches("arms", ["triceps"])], [true, true]);
t("a group does not answer for an unrelated muscle", api.muscleMatches("frontdelt", ["biceps"]), false);
/* this is the back-compatibility promise: specs saved before today still work */
t("a programme saved as chest+shoulders+arms still finds a bench press",
  api.muscleAllowed(ex("Barbell bench press"), ["chest","shoulders","arms"]), true);
t("...and still finds an overhead press",
  api.muscleAllowed(ex("Seated barbell overhead press"), ["chest","shoulders","arms"]), true);
t("...and still finds a curl on a back+arms day",
  api.muscleAllowed(ex("Dumbbell curl"), ["back","arms"]), true);
t("a bank entry authored before the split still passes the gate",
  api.muscleAllowed({ name:"legacy", family:"h_pull", muscles:["back","arms"] }, ["back","biceps"]), true);

/* ---------- 4. assistance never opens the gate ---------- */
/* This is the whole point. Every one of these movements loads the triceps, and a
   trainer who asks for triceps must not be handed any of them as the day's work. */

["Barbell bench press","Push-up","Incline barbell bench press","Dumbbell bench press",
 "Machine chest press","Seated dumbbell press","Seated barbell overhead press","Arnold press",
 "Plyometric push-up","Medicine ball chest pass","Bear crawl"].forEach((name) => {
  t("picking triceps does not offer " + name, api.muscleAllowed(ex(name), ["triceps"]), false);
});
["Barbell bent row","Pull-up","Lat pulldown","Seated cable row","T-bar row","Meadows row",
 "Barbell high pull"].forEach((name) => {
  t("picking biceps does not offer " + name, api.muscleAllowed(ex(name), ["biceps"]), false);
});
t("a triceps day is only triceps work",
  allowed(["triceps"]),
  ["Triceps pushdown","Overhead triceps extension","Skull crusher","Close-grip push-up","Bodyweight tricep extension","Band triceps pushdown",
   "Bench dip","Dumbbell overhead triceps extension","Triceps kickback","Band overhead triceps extension","Dumbbell skull crusher","Machine triceps extension","TRX triceps extension"]);
t("a biceps day is only curls",
  allowed(["biceps"]),
  ["Dumbbell curl","Cable curl","Incline dumbbell curl","Hammer curl","Preacher curl","Band curl",
   "Barbell curl","EZ-bar curl","Concentration curl","Machine biceps curl","Rope hammer curl","TRX biceps curl"]);
t("a pull day no longer smuggles triceps work in through \"arms\"",
  allowed(["back","reardelt","biceps"]).filter((n) => /tricep|Skull/i.test(n)), []);
t("and a push day no longer smuggles curls in",
  allowed(["chest","frontdelt","sidedelt","triceps"]).filter((n) => /curl/i.test(n)), []);
t("the bench press still records that it works the triceps",
  ex("Barbell bench press").assists, ["frontdelt","triceps"]);
t("a row still records that it works the biceps",
  ex("Barbell bent row").assists, ["biceps","reardelt"]);
t("assistance counts for ranking, so it is not thrown away",
  [api.assistScore(ex("Barbell bench press"), ["triceps"]), api.muscleScore(ex("Barbell bench press"), ["triceps"])],
  [1, 0]);

/* ---------- 5. the calls worth checking ---------- */

const targets = (name) => ex(name).muscles;
t("flat bench is a chest movement, front delt assists", [targets("Barbell bench press"), ex("Barbell bench press").assists], [["chest"],["frontdelt","triceps"]]);
t("incline press makes the front delt a target", targets("Incline barbell bench press"), ["chest","frontdelt"]);
t("decline press drops the front delt altogether", ex("Decline barbell bench press").assists, ["triceps"]);
t("a close grip makes the triceps a target", targets("Close-grip bench press"), ["chest","triceps"]);
t("a dip trains chest and triceps", targets("Dip"), ["chest","triceps"]);
t("a floor press is a lockout lift, so triceps is a target", targets("Floor press"), ["chest","triceps"]);
t("a fly has no triceps at all: the elbow does not move", [targets("Pec deck"), ex("Pec deck").assists], [["chest"],["frontdelt"]]);
t("overhead pressing trains the front AND side delt", targets("Seated barbell overhead press"), ["frontdelt","sidedelt"]);
t("a lateral raise is side delt only", targets("Lateral raise"), ["sidedelt"]);
t("a front raise is front delt only", targets("Plate front raise hold"), ["frontdelt"]);
t("a chin-up's supinated grip makes biceps a target", targets("Chin-up"), ["back","biceps"]);
t("a pull-up's does not", [targets("Pull-up"), ex("Pull-up").assists], [["back"],["biceps"]]);
t("rows assist the rear delt as well as the biceps", ex("One-arm dumbbell row").assists, ["biceps","reardelt"]);
t("a push-up is not a shoulder movement", targets("Push-up"), ["chest"]);
t("a power clean is not a shoulder movement", targets("Power clean"), ["back","glutes","hamstrings"]);
t("the VersaClimber is not a shoulder movement", targets("VersaClimber"), ["core"]);
t("shadow boxing is not a shoulder movement", targets("Shadow boxing"), ["core"]);
t("a medicine ball chest pass is a chest movement", targets("Medicine ball chest pass"), ["chest"]);
t("a front-rack carry holds a position; it is not shoulder work", targets("Front-rack carry"), ["core"]);
t("carrying a load overhead IS shoulder work", targets("Waiter carry"), ["frontdelt","sidedelt","core"]);
t("a straight-arm pulldown works the long head of the triceps", ex("Straight-arm pulldown").assists, ["triceps","reardelt"]);

/* the four pickable days must each produce a real session's worth of work */
t("every new muscle has movements the generator can reach",
  NEW.map((m) => [m, allowed([m]).length]).filter(([, n]) => n < 4), []);
t("one face pull serves both a back day and a rear-delt day",
  [api.muscleAllowed(ex("Face pull"), ["back"]), api.muscleAllowed(ex("Face pull"), ["reardelt"])], [true, true]);

/* ---------- 6. the quick-pick regions ---------- */

t("push covers chest, both pressing delts and the triceps",
  api.REGION_MUSCLES.push, ["chest","frontdelt","sidedelt","triceps"]);
t("pull covers the back, the rear delt and the biceps",
  api.REGION_MUSCLES.pull, ["back","reardelt","biceps"]);
t("full body is every specific muscle", api.REGION_MUSCLES.full, api.MUSCLES);

/* ---------- 7. the pickers are actually wired ---------- */

const programApp = read("js/app/program-app.js");
t("the exercise bank editor offers the assistance muscles",
  /fillSelectOptions\(byId\('exerciseBankAssists'\),ASSIST_MUSCLE_LIST/.test(programApp), true);
t("and saves them, so editing a movement does not strip them",
  /muscles,assists,cue:/.test(programApp), true);
t("a muscle cannot be saved as both target and assist",
  /selectedOptionValues\('exerciseBankAssists'\)\.filter\(\(key\) => !muscles\.includes\(key\)\)/.test(programApp), true);
t("the bank list shows what a movement also works",
  /Also works: /.test(programApp), true);
t("the single-workout builder's chips come from MUSCLE_LIST",
  /MUSCLE_LIST\.forEach/.test(read("js/app/forms.js")), true);
t("the index carries the assistance field",
  read("index.html").includes('id="exerciseBankAssists"'), true);
const multi = read("js/engine/multiweek-programs.js");
t("the regenerate dialog's coarse areas reach the new muscles too",
  /shoulders:\{label:"Shoulders",muscles:\["shoulders","frontdelt","sidedelt","reardelt"\]\}/.test(multi), true);
t("and so do the arms", /arms:\{label:"Arms",muscles:\["arms","biceps","triceps"\]\}/.test(multi), true);

/* ---------- 8. build the real thing ---------- */
/* The gate passing is not the same as the session being right. Two defects were
   invisible until a narrow muscle pick could reach them, and both shipped a wrong
   workout rather than a wrong tag:
     - the >=60-minute "Pump work" top-up ran with no muscle gate at all, so a
       biceps day ended with a pec deck;
     - a movement and its generated variant have different names, so "Incline
       dumbbell curl" and "Incline dumbbell curl 21s" both landed in one session. */

const built = new Function(
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" +
  "function loadProfiles(){return [];}\nfunction loadProgress(){return [];}\n" +
  grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs") + "\n" +
  grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups") + "\n" +
  grab(/function eligibleFor\(spec\)[\s\S]*?\n\}/, "eligibleFor") + "\n" +
  ["exercise-library.js","session-engine.js","programming-context.js","session-builders.js","personalization.js"].map(eng).join("\n") +
  "; return { buildSession };")();
const spec = (muscles) => ({
  client:"T", profileId:"p1", goal:"hypertrophy", goals:["hypertrophy"], experience:2, age:30,
  minutes:60, muscles, injuries:[], zones:ZONES, availableDays:4, trainingStyle:"auto",
  trainingPhase:"general", exercisePreferences:{}, exercisePrescriptions:{},
  exerciseSubstitutions:{}, limitationAssessments:{}, phaseCompoundAnchors:{},
  coachingPriorities:[], fitnessInterests:[],
});
const WORKING = ["strength","secondary","accessory","iso","circuit","power"];
const session = (muscles) => built.buildSession(spec(muscles), 1234);
const workingItems = (s) => s.blocks.filter((b) => WORKING.includes(b.key)).flatMap((b) => b.items || []);
const base = (item) => item.baseName || item.name;

[["triceps"],["biceps"],["reardelt"],["sidedelt"],["frontdelt"],
 ["chest","frontdelt","sidedelt","triceps"],["back","reardelt","biceps"],
 ["chest","shoulders","arms"],["back","arms"]].forEach((m) => {
  const s = session(m);
  const off = workingItems(s)
    .filter((item) => { const lib = byName.get(base(item)); return lib && !api.muscleAllowed(lib, m); })
    .map((item) => item.name);
  t("every working movement on a " + m.join("+") + " day trains one of them", off, []);
  const names = s.blocks.flatMap((b) => (b.items || []).map((item) => base(item)));
  const twice = names.filter((n, i) => names.indexOf(n) !== i);
  t("...and nothing is prescribed twice on that day", twice, []);
  t("...and it is a real session", workingItems(s).length > 0, true);
});

t("the pump top-up is gated when he picked muscles",
  /goalTopUp\.gated && targets\.length/.test(eng("session-engine.js")), true);
t("a variant and its base count as one movement",
  /function alreadyUsed\(used, ex\)[\s\S]{0,120}ex\.baseName/.test(eng("session-engine.js")), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
