/* Pins the 2026-12-15 safety review of the 146 added movements.
   Run:  node js/engine/movement-review.test.js */
const fs = require("fs"), path = require("path");
const dir = __dirname;
const src = ['exercise-library.js','session-engine.js','session-builders.js','personalization.js']
  .map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n");
let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(68) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
const ZONES = ["cardio","platform","rack","crossfit","dumbbell","machine","cable","bodyweight","band","kettlebell","household","outdoor"];
const api = new Function(
  "function currentGymEquipment(){return " + JSON.stringify(ZONES) + ";}\n" + src +
  "; return { LIBRARY, eligible, exerciseConstraintIssues };")();
const { LIBRARY, eligible, exerciseConstraintIssues } = api;
const byName = (n) => LIBRARY.find((e) => e.name === n);
const blocked = (flag, names) => names.filter((n) => {
  const ex = byName(n); if (!ex) return true;
  return !exerciseConstraintIssues(ex, { goal: "general", experience: 3, injuries: [flag] }, 30).some((i) => i.hard);
});
const allowed = (flag, names) => names.filter((n) => {
  const ex = byName(n); if (!ex) return true;
  return exerciseConstraintIssues(ex, { goal: "general", experience: 3, injuries: [flag] }, 30).some((i) => i.hard);
});

console.log("--- review state ---");
t("every added movement is reviewed", LIBRARY.filter((e) => e.draftFrom && e.safetyReviewed === false).map((e) => e.name), []);
t("Under-table row was dropped (table can tip)", !!byName("Under-table row"), false);

console.log("--- too loose before the review (each list = leaks) ---");
t("pregnancy", blocked("pregnancy", ["Wall ball","Russian twist","Sit-up","Hollow hold","Lying leg raise","Barbell thruster","Dumbbell thruster","Sled push","Treadmill intervals","Hill sprints","Shuttle run","Captain's chair knee raise","Dumbbell skull crusher","Skull crusher"]), []);
t("pelvic floor", blocked("pelvicfloor", ["Wall ball","Russian twist","Sit-up","Hollow hold","Burpee","Barbell lunge","TRX triceps extension","Hanging knee raise","Hanging leg raise"]), []);
t("fall risk", blocked("balance", ["Hiking","Stair calf raise","Lateral shuffle"]), []);
t("no overhead", blocked("nooverhead", ["Jumping jack","Downward dog","Dumbbell thruster","Wall ball","TRX triceps extension"]), []);
t("low back", blocked("lowback", ["Barbell lunge","Barbell thruster","Russian twist"]), []);
t("no floor", blocked("nofloor", ["Half-kneeling hip flexor stretch","Seated hamstring stretch","Spider-Man lunge","Slider hamstring curl"]), []);
t("no ballistic", blocked("noballistic", ["Wall ball","Hill sprints","Shuttle run"]), []);

console.log("--- too strict before the review (each list = wrongly blocked) ---");
t("fall risk keeps lying and kneeling work", allowed("balance", ["Banded clamshell","Glute bridge march","Supine toe tap","Fire hydrant","Donkey kick","Standing calf stretch","Open book","Pigeon pose"]), []);
t("no floor keeps chair and machine work", allowed("nofloor", ["Pelvic floor contraction","Hip thrust machine","Ab crunch machine","Lying leg curl"]), []);
t("pregnancy keeps side-lying and incline work", allowed("pregnancy", ["Side-lying leg raise","Incline plank"]), []);
t("no hinge keeps hip abduction", allowed("nohinge", ["Hip abduction machine","Band standing hip abduction","Standing hip abduction"]), []);
t("grip limits keep band bridges", allowed("nogrip", ["Band glute bridge","Banded clamshell"]), []);

console.log("--- kept strict on purpose ---");
t("knee and neck clients keep the drills prescribed for them", allowed("knee", ["Seated leg extension"]).concat(allowed("neck", ["Neck stretch"])), []);
t("fall risk keeps wall- and counter-held balance drills", allowed("balance", ["Standing hip abduction","Standing hip extension","Tandem walk","Single-leg stance","Counter-assisted split squat","Single-leg glute bridge","Dead bug","Bird dog"]), []);
t("fall risk still blocks free-standing balance", blocked("balance", ["Pistol squat","Kettlebell single-leg deadlift","Hiking","Inchworm","Walking lunge"]), []);
t("no single-leg still blocks supported one-leg work", blocked("nosingleleg", ["Single-leg stance","Standing hip abduction"]), []);
t("pregnancy keeps hands-and-knees drills", allowed("pregnancy", ["Cat-cow","Bird dog","Fire hydrant","Donkey kick","Thread the needle"]), []);
t("hands-and-knees still loads the wrists", blocked("wrist", ["Bird dog","Cat-cow","Fire hydrant"]), []);
t("pregnancy still blocks face-down and planks", blocked("pregnancy", ["Front plank","Push-up","Superman","Bird dog row"]), []);
t("pregnancy keeps unloaded squats", allowed("pregnancy", ["Bodyweight squat","Chair squat","Bodyweight sumo squat"]), []);
t("pregnancy still blocks loaded squats", blocked("pregnancy", ["Barbell back squat","Goblet squat"]), []);
t("rear delt work is not shoulder extension", allowed("shoulder", ["Rear delt fly","Band reverse fly"]), []);

console.log("--- heavy lifts: load is not landing impact ---");
const LIFTS = ["Barbell back squat","Conventional deadlift","Trap bar deadlift","Sumo deadlift"];
t("avoid impact keeps squats and deadlifts", allowed("noimpact", LIFTS), []);
t("ankle and foot keep them", allowed("ankle", LIFTS).concat(allowed("foot", LIFTS)), []);
t("knee keeps deadlifts", allowed("knee", ["Conventional deadlift","Trap bar deadlift"]), []);
t("knee still blocks deep barbell squats", blocked("knee", ["Barbell back squat"]), []);
t("pregnancy and pelvic floor still block them", blocked("pregnancy", LIFTS).concat(blocked("pelvicfloor", LIFTS)), []);
t("low intensity still blocks them", blocked("lowintensity", LIFTS), []);
t("avoid impact still blocks jumping", blocked("noimpact", ["Box jump","Jump rope","Sprint"]), []);

console.log("--- generation ---");
const preg = eligible({ goal: "general", experience: 2, minutes: 60, injuries: ["pregnancy"], zones: null, soloDay: "trainer" }, 30);
t("a pregnant client still has added movements to use", preg.filter((e) => e.draftFrom).length > 20, true);
console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
