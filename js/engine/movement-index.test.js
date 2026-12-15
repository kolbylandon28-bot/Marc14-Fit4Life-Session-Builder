/* Popularity scores and the forgiving movement search (2026-12-15).
   Run:  node js/engine/movement-index.test.js */
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const api = new Function("localStorage", read("exercise-library.js") + "\n" + read("movement-index.js")
  + "; return { LIBRARY, BASE_LIBRARY, MOVEMENT_INDEX, movementPopularity, popularityBand, movementMatchesQuery, movementMatchesName };")({ getItem: () => null, setItem() {} });

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(66) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
const find = (q) => api.LIBRARY.filter((e) => api.movementMatchesQuery(e, q)).map((e) => e.name);
const finds = (q, name) => find(q).includes(name);

console.log("--- scores ---");
t("every movement has a 1-10 score", api.LIBRARY.filter((e) => { const s = api.movementPopularity(e); return !(Number.isInteger(s) && s >= 1 && s <= 10); }).map((e) => e.name), []);
t("every original movement is in the researched index", api.LIBRARY.filter((e) => !e.draftFrom && !api.MOVEMENT_INDEX[e.name]).map((e) => e.name), []);
t("every added movement carries its own score", api.LIBRARY.filter((e) => e.draftFrom && !(e.popularity >= 1)).map((e) => e.name), []);
t("an unknown movement scores the middle", api.movementPopularity({ name: "Made-up move" }), 5);
t("a variant scores as its base movement", api.movementPopularity({ name: "Push-up to failure", baseName: "Push-up" }), api.movementPopularity({ name: "Push-up" }));
t("bands: 8+ staple, 5-7 common, 1-4 niche", [10, 8, 7, 5, 4, 1].map((s) => api.popularityBand({ popularity: s })), [3, 3, 2, 2, 1, 1]);
t("barbell back squat is a staple", api.popularityBand({ name: "Barbell back squat" }), 3);

console.log("\n--- search: spelling and spacing don't matter ---");
["push up", "pushup", "pushups", "push-up", "Push Ups"].forEach((q) => t("'" + q + "' finds Push-up", finds(q, "Push-up"), true));
t("'push up' also finds the knee and wall versions", ["Knee push-up", "Wall push-up", "Incline push-up"].every((n) => finds("push up", n)), true);
t("'shoulder raise' finds the lateral raises", ["Lateral raise", "Cable lateral raise", "Band lateral raise"].every((n) => finds("shoulder raise", n)), true);
t("word order is free", find("raise shoulder").sort(), find("shoulder raise").sort());
t("one swapped letter: 'shoudler press'", finds("shoudler press", "Machine shoulder press"), true);
t("one doubled letter: 'latteral raise'", finds("latteral raise", "Lateral raise"), true);
t("one dropped letter: 'dumbell row'", finds("dumbell row", "One-arm dumbbell row"), true);
t("'abs' finds crunches", finds("abs", "Crunch"), true);
t("'abs' does not find hip abduction", finds("abs", "Hip abduction machine"), false);
t("'chair dip' finds the bench dip", finds("chair dip", "Bench dip"), true);
t("'couch dip' finds the bench dip", finds("couch dip", "Bench dip"), true);
t("'leg curl' finds the hamstring curls", ["Seated hamstring curl", "Lying leg curl"].every((n) => finds("leg curl", n)), true);
t("'pulldown' and 'pull down' agree", finds("pull down", "Lat pulldown") && finds("pulldown", "Lat pulldown"), true);

console.log("\n--- search: not too loose ---");
t("'rower' is not a typo for 'power' or 'lower'", find("rower").filter((n) => !/rower|row intervals/i.test(n)), []);
t("'rdl' does not hit 'backward lunge'", finds("rdl", "Reverse lunge"), false);
t("five-letter words get no typo allowance", finds("bike", "Bike easy spin") && !finds("hike", "Bike easy spin"), true);
t("empty search shows everything", find("").length, api.LIBRARY.length);
t("nonsense finds nothing", find("zzqx"), []);
t("feedback picker rows use other names too", api.movementMatchesName("Seated hamstring curl", "leg curl"), true);

console.log("\n--- generation only: browse lists stay A to Z ---");
const rendering = fs.readFileSync(path.join(__dirname, "..", "app", "rendering.js"), "utf8");
t("Similar list still sorts by name", /function similarSwapCandidates[\s\S]*?\.sort\(\(a, b\) => a\.name\.localeCompare\(b\.name\)\)/.test(rendering), true);
t("Workout bank still sorts by name", /function workoutBankSwapCandidates[\s\S]*?\.sort\(\(a,b\) => a\.name\.localeCompare\(b\.name\)\)/.test(rendering), true);
const engine = read("session-engine.js");
const bias = engine.match(/function biasSort[\s\S]*?\n\}/)[0];
t("preference is decided before popularity", bias.indexOf("PREFERENCE_SCORE") < bias.indexOf("const popA = popularityOf(a)"), true);
t("target muscles are decided before popularity", bias.indexOf("muscleScore(a, targets) > 0") < bias.indexOf("const popA = popularityOf(a)"), true);
t("experience fit is decided before popularity", bias.indexOf("expScore(a, experience)") < bias.indexOf("const popA = popularityOf(a)"), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
