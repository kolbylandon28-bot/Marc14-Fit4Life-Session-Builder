/* Loads the real engine and the real 325-row library in a sandbox and asks behavioural questions.
   Every other test in this repo greps source text; this one runs the code, because the defect it
   pins was invisible to grep: the generator widened the pool with "bodyweight" to find a warm-up,
   then the audit rejected that warm-up and blocked approval of the programme the engine itself
   had just built. The coach saw "N session audits need review" with no way to find out why. */
const fs = require("fs"), vm = require("vm"), path = require("path");
const root = path.join(__dirname, "..", "..");

const ctx = { console, window:{}, navigator:{}, location:{search:""},
  document:{ getElementById:()=>null, querySelector:()=>null, querySelectorAll:()=>[],
    createElement:()=>({style:{},classList:{add(){},toggle(){},remove(){}},appendChild(){},setAttribute(){}}) },
  localStorage:{getItem:()=>null,setItem(){}}, setTimeout, clearTimeout, Date, Math, JSON, out:{} };
ctx.globalThis = ctx; ctx.self = ctx;
vm.createContext(ctx);
vm.runInContext(
  ["js/engine/exercise-library.js","js/engine/session-engine.js"]
    .map((f) => fs.readFileSync(path.join(root,f),"utf8")).join("\n")
  + "\nfunction currentGymEquipment(){ return { zones: [] }; }"
  + "\nout.lib = typeof LIBRARY !== 'undefined' ? LIBRARY : [];"
  + "\nout.issues = exerciseConstraintIssues;"
  + "\nout.covers = exerciseGeneralOverrideCovers;",
  ctx, { filename:"engine" });

const lib = ctx.out.lib, constraintIssues = ctx.out.issues;
let passed = 0, failed = 0;
function check(name, fn) {
  try { fn(); passed++; }
  catch (e) { failed++; console.log("FAIL: " + name + "\n  " + e.message); }
}
const assert = require("assert");
const pick = (zone) => lib.find((ex) => ex.zone === zone && ex.safetyReviewed !== false);
const MACHINE_ONLY = { zones:["machine"], injuries:[], experience:2 };
const equipmentFlags = (ex, spec) =>
  (constraintIssues(ex, spec || MACHINE_ONLY, 30) || []).filter((i) => i.code === "client_equipment");

check("the real library loaded", () => {
  assert.ok(lib.length > 300, "only " + lib.length + " rows - the harness is not reading the library");
});

check("a bodyweight movement never trips the equipment flag", () => {
  const flags = equipmentFlags(pick("bodyweight"));
  assert.strictEqual(flags.length, 0,
    "this is the self-block: the generator inserts bodyweight warm-ups for any client, so flagging " +
    "them made the engine fail its own audit");
});

check("every bodyweight row, not just the first", () => {
  const bad = lib.filter((ex) => ex.zone === "bodyweight" && equipmentFlags(ex).length);
  assert.strictEqual(bad.length, 0, bad.length + " bodyweight rows still flag");
});

check("a genuine equipment mismatch is still caught", () => {
  assert.strictEqual(equipmentFlags(pick("cable")).length, 1, "a cable movement needs a cable");
});

check("and it is hard, so nothing silently assigns it", () => {
  assert.strictEqual(equipmentFlags(pick("cable"))[0].hard, true);
});

check("a documented coach override softens it", () => {
  const ex = Object.assign({}, pick("cable"), { safetyOverride:{
    active:true, codes:["client_equipment"], reason:"Coach confirmed this equipment is available",
    approvedBy:"Coach", approvedAt:"2026-12-11T00:00:00.000Z" } });
  const flags = equipmentFlags(ex);
  assert.strictEqual(flags.length, 1, "it is still reported");
  assert.strictEqual(flags[0].hard, false, "but it no longer blocks");
  assert.ok(/coach override documented/.test(flags[0].label), "and it says who decided");
});

check("an incomplete override record is ignored", () => {
  const ex = Object.assign({}, pick("cable"), { safetyOverride:{
    active:true, codes:["client_equipment"] } });
  assert.strictEqual(equipmentFlags(ex)[0].hard, true,
    "all four of codes/reason/approvedBy/approvedAt are required - a half record must not pass");
});

check("an override for a different code does not cover equipment", () => {
  const ex = Object.assign({}, pick("cable"), { safetyOverride:{
    active:true, codes:["experience"], reason:"r", approvedBy:"C", approvedAt:"2026-12-11T00:00:00.000Z" } });
  assert.strictEqual(equipmentFlags(ex)[0].hard, true);
});

check("a retired override stops covering", () => {
  const ex = Object.assign({}, pick("cable"), { safetyOverride:{
    active:false, codes:["client_equipment"], reason:"r", approvedBy:"C", approvedAt:"2026-12-11T00:00:00.000Z" } });
  assert.strictEqual(equipmentFlags(ex)[0].hard, true);
});

check("an empty equipment list means everything, not nothing", () => {
  const open = { zones:[], injuries:[], experience:2 };
  const bad = ["cable","machine","rack","kettlebell"].filter((z) => equipmentFlags(pick(z), open).length);
  assert.strictEqual(bad.length, 0, "blank must not filter: " + bad.join(", ") + " flagged");
});

console.log("suite: " + passed + " passed, " + failed + " failed");
if (failed) process.exit(1);
