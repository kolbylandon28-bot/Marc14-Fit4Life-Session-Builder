/* The intake form and the engine disagreed about the name of a goal. The intake offers
   "Performance"; GOALS calls it "athletic" and has no "performance" key. The fallback chain
   `goals[0] || spec.goal || "general"` never reached "general", because spec.goal was truthy,
   so GOALS[undefined].focusPatterns threw and a client whose primary goal was Performance
   could not have a programme built at all. This test pins the two vocabularies together. */
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.join(__dirname, "..", "..");
const read = (f) => fs.readFileSync(path.join(root, f), "utf8");

const ctx = { console, window:{}, navigator:{}, location:{search:""},
  document:{ getElementById:()=>null, querySelector:()=>null, querySelectorAll:()=>[],
    createElement:()=>({style:{},classList:{add(){},toggle(){},remove(){}},appendChild(){},setAttribute(){}}) },
  localStorage:{getItem:()=>null,setItem(){}}, setTimeout, clearTimeout, Date, Math, JSON, out:{} };
ctx.globalThis = ctx; ctx.self = ctx;
vm.createContext(ctx);

const renderingSrc = read("js/app/rendering.js");
const grab = (re, label) => {
  const m = renderingSrc.match(re);
  if (!m) throw new Error("harness lost its dependency: " + label);
  return m[0];
};

vm.runInContext(
  ["js/engine/exercise-library.js","js/engine/session-engine.js","js/engine/programming-context.js","js/engine/personalization.js",
   "js/engine/generation.js","js/engine/session-builders.js"].map(read).join("\n")
  + "\nfunction currentGymEquipment(){return{zones:[]}}"
  + "\n" + grab(/function blockGroupPairs\(block,excludedNames\)[\s\S]*?\n\}/, "blockGroupPairs")
  + "\n" + grab(/function rebuildBlockGroups\(block,forcedPair,excludedNames\)[\s\S]*?\n\}/, "rebuildBlockGroups")
  + "\n" + grab(/function eligibleFor\([\s\S]*?\n\}/, "eligibleFor")
  + "\nout.blend = buildBlendedSession; out.goals = Object.keys(GOALS); out.aliases = GOAL_ALIASES;"
  + "\nout.slots = slotsForMinutes;",
  ctx, { filename:"engine" });

let passed = 0, failed = 0;
const assert = require("assert");
function check(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; console.log("FAIL: " + name + "\n  " + e.message); }
}

const base = { age:30, experience:2, minutes:60, zones:[], injuries:[],
  focus:"", trainingStyle:"resistance", muscles:["quads","glutes"], days:3 };
const build = (goal, extra) => ctx.out.blend(Object.assign({}, base, { goal, goals:[goal] }, extra || {}), 12345);

/* ---- every goal the intake can produce must build ---- */

const INTAKE_GOALS = ["strength","hypertrophy","fatloss","general","performance","conditioning","recovery"];

INTAKE_GOALS.forEach((goal) => {
  check('intake goal "' + goal + '" builds a session', () => {
    const session = build(goal);
    assert.ok(session, goal + " produced nothing");
    assert.ok(Array.isArray(session.blocks) && session.blocks.length, goal + " produced no blocks");
  });
});

check("the intake list and the engine's list are reconciled, not merely overlapping", () => {
  const unknown = INTAKE_GOALS.filter((g) => !ctx.out.goals.includes(g) && !ctx.out.aliases[g]);
  assert.deepStrictEqual(unknown, [],
    "these intake goals have neither an engine goal nor an alias: " + unknown.join(", "));
});

check("performance means athletic, not general", () => {
  assert.strictEqual(ctx.out.aliases.performance, "athletic",
    "falling back to general would silently give an athlete a general programme");
  assert.strictEqual(build("performance").spec.goal, "athletic");
});

check("a goal nobody has heard of lands on general instead of throwing", () => {
  const session = build("interpretive-dance");
  assert.strictEqual(session.spec.goal, "general");
});

/* ---- session length ---- */

check("every length the dropdowns offer yields slots", () => {
  [30,45,60,90].forEach((m) => assert.ok(ctx.out.slots(m) > 0, m + " minutes gave no slots"));
});

check("a blank length does not produce NaN slots", () => {
  [0, "", null, undefined, NaN].forEach((m) =>
    assert.ok(ctx.out.slots(m) > 0, JSON.stringify(m) + " gave " + ctx.out.slots(m)));
});

check("an unlisted length snaps to the nearest one, ties going down", () => {
  assert.strictEqual(ctx.out.slots(50), ctx.out.slots(45));
  assert.strictEqual(ctx.out.slots(75), ctx.out.slots(60),
    "75 is equidistant from 60 and 90; fewer slots is the safe side of a tie");
  assert.strictEqual(ctx.out.slots(120), ctx.out.slots(90));
});

check("and a real session can be built at an unlisted length", () => {
  const session = build("strength", { minutes:50 });
  assert.ok(session.blocks.length, "50 minutes produced no blocks");
});

console.log("suite: " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
