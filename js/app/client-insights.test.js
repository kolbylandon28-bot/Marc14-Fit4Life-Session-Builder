const fs = require("fs");
let passed = 0, failed = 0;
function t(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) { passed += 1; console.log("  PASS  " + name); }
  else { failed += 1; console.log("  FAIL  " + name + "\n          got  " + JSON.stringify(got) + "\n          want " + JSON.stringify(want)); }
}
const src = fs.readFileSync(__dirname + "/client-insights.js", "utf8");
const dateSrc = fs.readFileSync(__dirname + "/action-calendar.js", "utf8");
const keyFn = dateSrc.slice(dateSrc.indexOf("function calendarDateKey"), dateSrc.indexOf("\n}", dateSrc.indexOf("function calendarDateKey")) + 2);
const api = new Function("escapeHtml", keyFn + "\n" + src + "\nreturn { clientInsights, INSIGHT_RULES };")((s) => String(s));
const { clientInsights } = api;
const NOW = "2026-12-14T12:00:00";
const ci = (daysAgo, s) => Object.assign({ createdAt: new Date(new Date(NOW).getTime() - daysAgo * 86400000).toISOString() }, s);
const ids = (r) => r.map((x) => x.id);
const day = (n) => { const d = new Date(NOW); d.setDate(d.getDate() - n); return d.toISOString().slice(0,10); };

t("no check-ins: trainer is told, client sees nothing",
  clientInsights({ now: NOW, checkins: [], workouts: [] }).map((x) => [x.id, x.client]), [["no-checkin",""]]);

t("a steady client produces no noise",
  ids(clientInsights({ now: NOW, checkins: [ci(2,{sleep:4,soreness:2,stress:2,energy:4}), ci(9,{sleep:4,soreness:2}), ci(16,{sleep:4,soreness:2})], workouts: [] })), []);

t("sleep two points under the usual is flagged",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{sleep:2}), ci(8,{sleep:4}), ci(15,{sleep:4}), ci(22,{sleep:5})] })), ["sleep-drop"]);
t("one point under is not",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{sleep:3}), ci(8,{sleep:4}), ci(15,{sleep:4})] })), []);
t("a sleep drop needs at least two prior check-ins to compare against",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{sleep:1}), ci(8,{sleep:5})] })), []);
t("recovery-type check-ins carry no sleep and are skipped, not read as zero",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{sleep:4}), ci(3,{sleep:null}), ci(8,{sleep:4}), ci(15,{sleep:4})] })), []);

t("soreness high twice running is flagged",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{soreness:4}), ci(8,{soreness:5})] })), ["soreness"]);
t("soreness high once is not",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{soreness:5}), ci(8,{soreness:2})] })), []);

t("high stress and low energy each flag",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{stress:4, energy:2})] })), ["stress","energy"]);

t("ten days without a check-in flags silence",
  ids(clientInsights({ now: NOW, checkins: [ci(10,{sleep:4})] })), ["silence"]);
t("nine days does not",
  ids(clientInsights({ now: NOW, checkins: [ci(9,{sleep:4})] })), []);

const done = (n, diff) => ({ status:"completed", scheduledDate: day(n), difficulty: diff, completedAt: day(n) });
const missed = (n) => ({ status:"assigned", scheduledDate: day(n) });
t("nine of ten done in three weeks reads as strong",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{})], workouts: [1,3,5,7,9,11,13,15,17].map((n) => done(n,6)).concat([missed(19)]) })), ["strong-weeks"]);
t("under half done reads as a schedule problem, not a motivation one",
  clientInsights({ now: NOW, checkins: [ci(1,{})], workouts: [done(2,6), missed(5), missed(8), missed(11)] }).map((x) => x.id), ["missed"]);
t("fewer than three due workouts says nothing about completion",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{})], workouts: [missed(2), missed(4)] })), []);
t("future workouts are not counted as missed",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{})], workouts: [done(2,6), done(4,6), done(6,6), { status:"assigned", scheduledDate:"2026-12-20" }] })), ["strong-weeks"]);
t("workouts older than three weeks are outside the window",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{})], workouts: [missed(30), missed(31), missed(32)] })), []);

t("four easy sessions suggest room to progress",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{})], workouts: [done(40,3), done(41,4), done(42,3), done(43,4)] })), ["too-easy"]);
t("four near-max sessions suggest easing off",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{})], workouts: [done(40,9), done(41,10), done(42,9), done(43,9)] })), ["too-hard"]);
t("three rated sessions are not enough to judge",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{})], workouts: [done(40,2), done(41,2), done(42,2)] })), []);

t("concerns are listed before good news",
  ids(clientInsights({ now: NOW, checkins: [ci(1,{stress:5})], workouts: [1,3,5,7].map((n) => done(n,6)) })), ["stress","strong-weeks"]);

const all = clientInsights({ now: NOW, checkins: [ci(12,{sleep:1,soreness:5,stress:5,energy:1}), ci(18,{sleep:5,soreness:5}), ci(25,{sleep:5})], workouts: [] });
t("no line uses diagnostic language",
  all.some((x) => /overtrain|injur|depress|disorder|illness|diagnos/i.test(x.trainer + " " + x.client)), false);
t("every flagged line has wording for both trainer and client",
  all.every((x) => x.trainer && x.client), true);

const app = fs.readFileSync(__dirname + "/program-app.js", "utf8"), hub = fs.readFileSync(__dirname + "/../trainer/trainer-hub.js", "utf8");
const html = fs.readFileSync(__dirname + "/../../index.html", "utf8"), sw = fs.readFileSync(__dirname + "/../../sw.js", "utf8");
t("trainer sees it on the client overview", /clientInsightsHtml\(profile,"trainer"\)/.test(hub), true);
t("client sees it on Progress", /clientInsightsHtml\(profile,"client"\)/.test(app), true);
t("the script loads before the router", html.indexOf("client-insights.js") > 0 && html.indexOf("client-insights.js") < html.indexOf("js/app/router.js"), true);
t("and is precached for offline", /client-insights\.js/.test(sw), true);

console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
