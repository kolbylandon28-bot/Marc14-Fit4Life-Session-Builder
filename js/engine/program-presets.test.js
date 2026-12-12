/* Presets: the owner layer, the schema a preset may declare, pattern locking, and the three
   defects in the template path. Behavioural - the real functions are loaded and run. */
const fs = require("fs"), path = require("path");
const read = (f) => fs.readFileSync(path.join(__dirname, f), "utf8");
const engine = read("session-engine.js"), multiweek = read("multiweek-programs.js");
const support = read("../trainer/coaching-support.js"), programApp = read("../app/program-app.js");

const grab = (src, re, label) => {
  const m = src.match(re);
  if (!m) throw new Error("program-presets harness lost its dependency: " + label);
  return m[0];
};
const api = new Function(`
  const loadMarketPrograms = () => (typeof branchStore === "undefined" ? [] : branchStore);
  let branchStore = [], toasts = [], ownerFlag = true;
  const showToast = (m) => { toasts.push(m); };
  const byId = () => ({ value:"", textContent:"", innerHTML:"", style:{}, options:[] });
  const requireTrainerMutation = () => true;
  const isFit4LifeOwner = () => ownerFlag;
  const currentGymBrand = () => ({ name:"Test Gym" });
  const renderAdvancedStudio = () => {};
  const writeLocalArray = (k, v) => { branchStore = v; return true; };
  const escapeHtml = (v) => String(v == null ? "" : v);
  ${grab(programApp, /const EXERCISE_PATTERN_LABELS = \{[^\n]*/, "EXERCISE_PATTERN_LABELS")}
  ${grab(engine, /const PROGRAMMING_POLICY = Object\.freeze\(\{[\s\S]*?\n\}\);/, "PROGRAMMING_POLICY")}
  ${grab(engine, /function programWeeksInRange\(value, fallback\) \{[\s\S]*?\n\}/, "programWeeksInRange")}
  ${grab(engine, /const PROGRAM_LOCKABLE_PATTERNS = \[[^\n]*/, "PROGRAM_LOCKABLE_PATTERNS")}
  ${grab(engine, /function applyTemplatePatternLocks\(session,patterns\) \{[\s\S]*?\n\}/, "applyTemplatePatternLocks")}
  ${grab(multiweek, /function programTemplateFit\(sessions,days\) \{[\s\S]*?\n\}/, "programTemplateFit")}
  ${grab(multiweek, /function programTemplateSplit\(sessions,days\) \{[\s\S]*?\n\}/, "programTemplateSplit")}
  ${grab(support, /const PROGRAM_MARKETPLACE = \[[\s\S]*?\n\];/, "PROGRAM_MARKETPLACE")}
  ${grab(support, /const OWNER_PRESETS = \[[\s\S]*?\n\];/, "OWNER_PRESETS")}
  ${grab(support, /function allProgramTemplates\(\)[^\n]*/, "allProgramTemplates")}
  ${grab(support, /function programTemplateScope\(item\) \{[\s\S]*?\n\}/, "programTemplateScope")}
  ${grab(support, /const PROGRAM_TEMPLATE_SCOPE_LABELS = \{[\s\S]*?\n\};/, "PROGRAM_TEMPLATE_SCOPE_LABELS")}
  ${grab(support, /function normalizedMarketTemplate\(item\) \{[\s\S]*?\n\}/, "normalizedMarketTemplate")}
  ${grab(support, /function marketTemplateById\(id\) \{[\s\S]*?\n\}/, "marketTemplateById")}
  ${grab(support, /function publishLocalProgram\(\) \{[\s\S]*?return item; \}/, "publishLocalProgram")}
  return {
    PROGRAM_MARKETPLACE, OWNER_PRESETS, PROGRAM_LOCKABLE_PATTERNS, PROGRAM_TEMPLATE_SCOPE_LABELS,
    allProgramTemplates, programTemplateScope, normalizedMarketTemplate, marketTemplateById,
    applyTemplatePatternLocks, programTemplateFit, programTemplateSplit, publishLocalProgram,
    get toasts(){ return toasts; }, set owner(v){ ownerFlag = v; },
    set branch(v){ branchStore = v; }, get branch(){ return branchStore; },
    reset(){ toasts.length = 0; branchStore = []; ownerFlag = true; },
  };`)();

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(70) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* ---------- the owner layer ---------- */
t("the owner has two presets of his own", api.OWNER_PRESETS.length, 2);
t("and they are the two cases he named",
  api.OWNER_PRESETS.map((p) => p.id), ["starter-rec-center", "returning-after-time-off"]);
t("the returner declares its own mode, which is the whole reason it can exist",
  api.OWNER_PRESETS.find((p) => p.id === "returning-after-time-off").programMode, "return");
t("the starter declares its mode too rather than relying on the week count",
  api.OWNER_PRESETS.find((p) => p.id === "starter-rec-center").programMode, "starter");
t("both are three weeks, three days, which is where the old guess went wrong",
  api.OWNER_PRESETS.map((p) => [p.weeks, p.days]), [[3,3],[3,3]]);
t("each has exactly as many sessions as it has days",
  api.OWNER_PRESETS.map((p) => p.sessions.length === p.days), [true, true]);
t("both lock the four foundational patterns",
  api.OWNER_PRESETS.map((p) => p.lockPatterns.join()), ["squat,hinge,h_push,h_pull", "squat,hinge,h_push,h_pull"]);
t("every pattern they lock is one the library actually uses",
  api.OWNER_PRESETS.flatMap((p) => p.lockPatterns).filter((k) => !api.PROGRAM_LOCKABLE_PATTERNS.includes(k)), []);
t("every goal they declare is a real engine goal key",
  api.OWNER_PRESETS.map((p) => p.goal).filter((g) => !["strength","hypertrophy","fatloss","general","athletic","conditioning","recovery"].includes(g)), []);
t("all three layers are visible at once",
  api.allProgramTemplates().length, api.PROGRAM_MARKETPLACE.length + api.OWNER_PRESETS.length);

/* ---------- the three layers are told apart ---------- */
{
  api.reset();
  t("a built-in template reads as built in", api.programTemplateScope(api.PROGRAM_MARKETPLACE[0]), "builtin");
  t("an owner preset reads as the owner's", api.programTemplateScope(api.OWNER_PRESETS[0]), "owner");
  t("anything else reads as branch-local", api.programTemplateScope({ id:"market-123", title:"Trainer thing" }), "branch");
  t("and each layer says plainly where it lives",
    ["builtin","owner","branch"].map((k) => api.PROGRAM_TEMPLATE_SCOPE_LABELS[k]),
    ["Built in · every branch", "Yours · every branch", "Saved here · this branch only"]);
  t("an installed copy still resolves to the layer it came from",
    api.programTemplateScope({ id:"installed-1", templateId:"starter-rec-center" }), "owner");
}
/* ---------- the schema a preset may declare ---------- */
{
  const ok = api.normalizedMarketTemplate({ id:"x", title:"X", sessions:[{name:"a"},{name:"b"}], programMode:"return", lockPatterns:["squat","hinge"] });
  t("a declared mode survives normalising", ok.programMode, "return");
  t("declared patterns survive normalising", ok.lockPatterns, ["squat","hinge"]);
  const bogus = api.normalizedMarketTemplate({ id:"y", title:"Y", sessions:[{name:"a"}], programMode:"turbo", lockPatterns:["squat","telekinesis","mobility"] });
  t("an invented mode is dropped, not trusted", bogus.programMode, "");
  t("an invented pattern is dropped", bogus.lockPatterns, ["squat"]);
  t("mobility is not lockable - a locked warm-up stretch is noise",
    api.PROGRAM_LOCKABLE_PATTERNS.includes("mobility"), false);
  const old = api.normalizedMarketTemplate({ id:"z", title:"Z", sessions:[{name:"a"}] });
  t("a template written before any of this still normalises cleanly",
    [old.programMode, old.lockPatterns], ["", []]);
  t("an owner preset round-trips through the normaliser by id",
    api.marketTemplateById("returning-after-time-off").programMode, "return");
  t("and keeps its locks", api.marketTemplateById("starter-rec-center").lockPatterns.length, 4);
  t("a preset's length is clamped to what the engine accepts",
    [api.normalizedMarketTemplate({ id:"a",title:"A",sessions:[{name:"a"}],weeks:40 }).weeks,
     api.normalizedMarketTemplate({ id:"b",title:"B",sessions:[{name:"a"}],weeks:0 }).weeks,
     api.normalizedMarketTemplate({ id:"c",title:"C",sessions:[{name:"a"}],weeks:7 }).weeks], [9, 3, 7]);
}
/* ---------- defect: a day-count mismatch used to discard the split in silence ---------- */
{
  const three = [{ name:"a" }, { name:"b" }, { name:"c" }];
  const exact = api.programTemplateFit(three, 3);
  t("an exact match applies with nothing to report", [exact.applied, exact.used, exact.note], [true, 3, ""]);
  const trimmed = api.programTemplateFit([...three, { name:"d" }], 3);
  t("a 4-day preset for a 3-day client now USES the first three", [trimmed.applied, trimmed.used, trimmed.of], [true, 3, 4]);
  t("and says so instead of pretending", /first 3 of this template's 4 days/.test(trimmed.note), true);
  const short = api.programTemplateFit([{ name:"a" }, { name:"b" }], 4);
  t("a preset with fewer days than the programme cannot apply", [short.applied, short.used], [false, 0]);
  t("and the refusal names both numbers", /only describes 2 days and the programme is 4/.test(short.note), true);
  t("no template at all is not a mismatch", api.programTemplateFit(null, 3), null);
  t("an empty session list is not a mismatch", api.programTemplateFit([], 3), null);
  t("a zero-day programme does not quietly apply a template", api.programTemplateFit(three, 0).applied, false);
  t("the split is trimmed to the day count", api.programTemplateSplit([...three, { name:"d" }], 3).length, 3);
  t("a Day N prefix is stripped from the name the coach sees",
    api.programTemplateSplit([{ name:"Day 1 · Squat foundation" }], 1)[0].name, "Squat foundation");
  t("a missing optionIndex falls back to a rotation rather than to day one's architecture",
    api.programTemplateSplit(three, 3).map((d) => d.optionIndex), [0, 1, 2]);
  t("a declared optionIndex is honoured",
    api.programTemplateSplit([{ name:"a", optionIndex:2 }], 1)[0].optionIndex, 2);
}
/* ---------- pattern locking ---------- */
{
  const ex = (name, pattern) => ({ name, pattern, zone:"rack", rx:{ sets:"3", reps:"8" } });
  const session = () => ({ blocks:[
    { key:"warmup", title:"Warm-up", items:[ex("Leg swings","mobility"), ex("Bodyweight squat","squat")] },
    { key:"strength", title:"Main", items:[ex("Back squat","squat"), ex("Bench press","h_push")] },
    { key:"accessory", title:"Accessory", items:[ex("Curl","h_pull"), ex("Lateral raise","v_push")] },
  ] });
  const s1 = session();
  t("locking squat and h_push pins two lifts", api.applyTemplatePatternLocks(s1, ["squat","h_push"]), 2);
  t("the right two", s1.blocks[1].items.map((e) => Boolean(e.locked)), [true, true]);
  t("the warm-up is left alone even though it has a squat",
    s1.blocks[0].items.map((e) => Boolean(e.locked)), [false, false]);
  t("an unlisted pattern is not locked", Boolean(s1.blocks[2].items[1].locked), false);
  t("a locked lift records that the template did it", s1.blocks[1].items[0].lockedBy, "template");
  t("and the session records which patterns it pinned",
    s1.templatePatternLocks, { patterns:["squat","h_push"], locked:2 });
  const s2 = session();
  t("no patterns means no locks", api.applyTemplatePatternLocks(s2, []), 0);
  t("and nothing is recorded", s2.templatePatternLocks, undefined);
  const s3 = session();
  t("an invented pattern locks nothing", api.applyTemplatePatternLocks(s3, ["telekinesis"]), 0);
  const s4 = session();
  t("asking for mobility locks nothing - it is not lockable",
    api.applyTemplatePatternLocks(s4, ["mobility"]), 0);
  t("a missing session is survived", api.applyTemplatePatternLocks(null, ["squat"]), 0);
  const s5 = session();
  api.applyTemplatePatternLocks(s5, ["squat","hinge","h_push","h_pull"]);
  t("the owner presets' four patterns pin three of this session's lifts",
    s5.templatePatternLocks.locked, 3);
}
/* ---------- publishing is owner-only ---------- */
{
  api.reset();
  api.owner = false;
  t("a trainer cannot publish a branch preset", api.publishLocalProgram(), null);
  t("and is told what to do instead", /Only the owner can publish/.test(api.toasts.join(" ")), true);
  t("nothing was written", api.branch.length, 0);
}
/* ---------- the defects' sites, so a refactor cannot quietly undo them ---------- */
t("the week-count guess is now only a fallback for a preset with no mode",
  /item\.programMode \|\| \(weeks === 3 \? "starter" : "progressive"\)/.test(support), true);
t("the preset's coaching note reaches the generator's setup",
  /templateProgression:loadedProgramTemplate/.test(multiweek), true);
t("and is rendered rather than shown once and discarded",
  /p\.setup\.templateProgression/.test(multiweek), true);
t("the header no longer claims a template was adapted when its structure was dropped",
  /applied === false/.test(multiweek), true);
t("the pattern locks are applied to the base, so every week inherits them",
  /bases\.forEach\(\(day\) => \{ patternLocks \+= applyTemplatePatternLocks/.test(multiweek), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exitCode = fail ? 1 : 0;
