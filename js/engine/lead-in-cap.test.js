/* Two decisions this pins: the lead-in cap (mine, delegated by the owner) and the fact that a
   lead-in day is visible to the client even though her week view cannot draw week 0. */
const fs = require("fs");
let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed += 1; console.log("  PASS  " + name); }
  else { failed += 1; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}
const read = (p) => fs.readFileSync(__dirname + "/../../" + p, "utf8");
const body = (src, name) => {
  const at = src.indexOf("function " + name + "(");
  if (at < 0) throw new Error("no function " + name);
  let i = src.indexOf("{", at), depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === "{") depth += 1;
    else if (src[j] === "}") { depth -= 1; if (!depth) return src.slice(at, j + 1); }
  }
  throw new Error("unbalanced " + name);
};
const multi = read("js/engine/multiweek-programs.js"), nav = read("js/app/navigation.js"), app = read("js/app/program-app.js");

/* ---------- the cap ---------- */
const choose = new Function("days", "key",
  "const LEAD_IN_MAX = 2;"
  + "\nconst programSortedTrainingDays = (d) => d.slice().sort((a,b) => a-b);"
  + "\nconst programWeekdayOf = (d) => { const n = d.getDay(); return n === 0 ? 7 : n; };"
  + "\nreturn (" + body(multi, "programStartChoice") + ")(days, key);");

const sched = [1, 2, 4, 6];                       // Mon, Tue, Thu, Sat
t("Friday leaves one day, so one lead-in", choose(sched, "2026-12-11").leadIn, [6]);
t("Thursday leaves two, so two lead-ins", choose(sched, "2026-12-10").leadIn, [4, 6]);
t("CAP: Tuesday leaves three, so none", choose(sched, "2026-12-08").leadIn, []);
t("and the count is kept so the screen can explain it", choose(sched, "2026-12-08").capped, 3);
t("Wednesday leaves two, so two lead-ins", choose(sched, "2026-12-09").leadIn, [4, 6]);
t("nothing has passed on Monday, so week 1 owns the week", choose(sched, "2026-12-07").leadIn, []);
/* 0, not undefined: the control reads `capped`, and an explicit 0 says "nothing was
   suppressed" where undefined would be a silent falsy. */
t("and that case reports nothing suppressed", choose(sched, "2026-12-07").capped, 0);
t("Saturday leaves one, so one lead-in", choose(sched, "2026-12-12").leadIn, [6]);
t("Sunday leaves none at all", choose(sched, "2026-12-13").leadIn, []);
t("a one-day-a-week client never gets a lead-in past Monday", choose([1], "2026-12-11").leadIn, []);
/* Six-day client: Friday leaves Fri+Sat = 2, inside the cap. Thursday leaves Thu+Fri+Sat = 3,
   over it. I had these two backwards first time; the code was right. */
t("a six-day client on Friday gets exactly two", choose([1,2,3,4,5,6], "2026-12-11").leadIn, [5, 6]);
t("a six-day client on Thursday is capped instead", choose([1,2,3,4,5,6], "2026-12-10").leadIn, []);
t("and that Thursday case reports three left", choose([1,2,3,4,5,6], "2026-12-10").capped, 3);

t("the cap is a named constant, not a literal in the branch",
  /const LEAD_IN_MAX = 2;/.test(multi), true);
t("and the screen says why there is no lead-in day",
  /training days are left this week, so her first full week starts/.test(multi), true);

/* ---------- the client can see it ---------- */
const pending = new Function("rows",
  'const assignmentsForClient = () => rows, assignmentStatus = (a) => (a && a.status) || "assigned";'
  + "\nreturn (" + body(nav, "pendingLeadInFor") + ")();");
t("a pending lead-in is found", pending([{ id: "li", leadIn: true, status: "assigned" }]).id, "li");
t("a completed one is not offered again", pending([{ id: "li", leadIn: true, status: "completed" }]), null);
t("a superseded one is ignored", pending([{ id: "li", leadIn: true, status: "superseded" }]), null);
t("an ordinary workout is never mistaken for one", pending([{ id: "w", status: "assigned" }]), null);

t("her programme screen announces it before week 1",
  /client-card wide lead-in"><div class="client-section-label">Before week 1/.test(app), true);
t("it names the date rather than saying 'soon'",
  /weekday:"long",month:"short",day:"numeric"/.test(app), true);
t("and it tells her week 1 follows it",
  /Week 1 begins after it\./.test(app), true);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
