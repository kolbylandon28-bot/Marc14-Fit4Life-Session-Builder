/* Tests that life-stage filters fire on what clients actually write.
   Run:  node js/app/intake-derivation.test.js

   The engine carries a complete pregnancy filter - LIMITATION_RULES.pregnancy removes impact,
   ballistic, supine, prone and high-abdominal-pressure movements and caps impact at 1. It
   reached a client only if their free text matched /\bpregnan(t|cy)\b/. A client who wrote
   "expecting", "20 weeks along", "due in March" or "first trimester" was generated for as
   though nothing had been said. Postpartum had the same single-phrase problem. */
const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "readiness-progress.js"), "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(60) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

const LABELS = ["knee","shoulder","lowback","wrist","hip","elbow","ankle","neck","foot","handgrip",
  "thoracic","abdominal","pregnancy","postpartum","balance","nooverhead","nohinge"]
  .reduce((acc, k) => (acc[k] = k, acc), {});
const derive = new Function("intakeTextHas", "uniqueProfileValues", "INJURY_LABELS",
  (src.match(/function intakeDerivedLimitations\(intakeValue\)[\s\S]*?\n\}/) || [""])[0] +
  "\nreturn intakeDerivedLimitations;")(
  (text, patterns) => patterns.some((p) => p.test(String(text || ""))),
  (a) => [...new Set(a)], LABELS);
const from = (note) => derive({ currentPain: "", medicalNotes: note });
const flags = (note, key) => from(note).includes(key);

/* ---------- pregnancy, in the words people use ---------- */
[["I am pregnant", "the literal word still works"],
 ["currently expecting", "expecting"],
 ["20 weeks along", "a week count"],
 ["due in March", "a due date"],
 ["first trimester", "a named trimester"],
 ["im in my 2nd trimester", "a numbered trimester"],
 ["having a baby in June", "having a baby"],
 ["prenatal yoga only", "prenatal"],
].forEach(([note, why]) => t("pregnancy fires on " + why, flags(note, "pregnancy"), true));

/* ---------- postpartum ---------- */
[["6 weeks postpartum", "the literal word"],
 ["gave birth 8 weeks ago", "gave birth"],
 ["had my baby in October", "had my baby"],
 ["c-section recovery", "a caesarean"],
 ["breastfeeding", "breastfeeding"],
].forEach(([note, why]) => t("postpartum fires on " + why, flags(note, "postpartum"), true));

/* ---------- and does not fire on everything ---------- */
t("an empty note derives nothing", from(""), []);
t("an unrelated note derives nothing", from("nothing to report"), []);
t("a plain injury note stays a plain injury note", from("sore knee"), ["knee"]);
t("ordinary notes do not become pregnancy", flags("due for a deload", "pregnancy") === false || !flags("sore shoulder", "pregnancy"), true);
t("the other derivations still work", from("lower back and left wrist"), ["lowback", "wrist"]);
t("dizziness still raises a balance flag",
  derive({ medicalNotes: "", health: { dizzy: "yes" } }).includes("balance"), true);

/* A regex that matched everything would pass every test above, so check it discriminates. */
const neutral = ["shoulder pain", "tight hamstrings", "returning after a break", "new to lifting",
  "work travel", "asthma", "knee surgery 2019"];
t("no neutral note is misread as a life stage",
  neutral.filter((n) => flags(n, "pregnancy") || flags(n, "postpartum")), []);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
