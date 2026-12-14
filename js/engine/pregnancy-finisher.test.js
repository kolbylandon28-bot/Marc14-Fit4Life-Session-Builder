const fs = require("fs");
const src = fs.readFileSync(__dirname + "/session-engine.js", "utf8");
let failed = 0;
function t(name, ok) { console.log((ok ? "  PASS  " : "  FAIL  ") + name); if (!ok) failed += 1; }
const rule = (src.match(/^\s*pregnancy:\{[^\n]*\}/m) || [""])[0];
t("pregnancy blocks finishers, as personalization.js promises trainers", /blockFinishers:true/.test(rule));
t("pregnancy still caps impact at 1", /maxImpact:1/.test(rule));
t("the enforcement point still reads blockFinishers", /rule\.blockFinishers && exercise && exercise\.finisher/.test(src));
t("the old unused copy is gone", !/function pregnancyMovementRisk/.test(src));
console.log("\n" + (4 - failed) + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
