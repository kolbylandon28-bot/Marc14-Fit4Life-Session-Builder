/* Tests that an unanswered workout review stays unanswered.
   Run:  node js/app/review-defaults.test.js

   Three scored fields opened pre-answered: difficulty "7 · Challenging", energy "3 · Okay",
   and reps-left "2 reps". A client who tapped straight through produced a review that was
   indistinguishable from one they had actually filled in, and "2 reps left on your hardest
   set" is a training decision the app was making on their behalf.

   The fix is not just blanking them. Number("") is 0, and the consumers compare numerically:
   `Number(review.energy) <= 2` is TRUE for 0, so a blank energy would have read as
   "exhausted" and triggered demand reduction on every untouched review - and 0 on reviewRir
   reads as "trained to failure", the exact opposite of "did not say". Blank has to travel as
   null all the way to the comparisons. */
const fs = require("fs"), path = require("path");
const root = path.join(__dirname, "..", "..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
const html = read("index.html"), readiness = read("js/app/readiness-progress.js");
const feedback = read("js/app/workout-feedback-reports.js"), forms = read("js/app/forms.js");
const programApp = read("js/app/program-app.js");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(66) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* ---------- the three fields open unanswered ---------- */
const selectBody = (id) => {
  const m = html.match(new RegExp('<select id="' + id + '">([\\s\\S]*?)</select>'));
  return m ? m[1] : "";
};
["reviewDifficulty", "reviewEnergy", "reviewRir"].forEach((id) => {
  const body = selectBody(id);
  t(id + " offers an explicit not-answered option", /<option value="" selected>/.test(body), true);
  t(id + " pre-selects nothing else", (body.match(/selected/g) || []).length, 1);
});
t("the reset opens difficulty blank", /byId\("reviewDifficulty"\)\.value = "";/.test(readiness), true);
t("the reset opens energy blank", /byId\("reviewEnergy"\)\.value = "";/.test(readiness), true);
t("the reset opens reps-left blank", /byId\("reviewRir"\)\.value = "";/.test(readiness), true);

/* ---------- blank travels as null, not as zero ---------- */
const scored = new Function("byId",
  (readiness.match(/function scoredFieldValue\(id\)[\s\S]*?\n\}/) || [""])[0] + "\nreturn scoredFieldValue;");
const withValue = (v) => scored(() => ({ value: v }))("x");
t("an empty field reads as null, not 0", withValue(""), null);
t("a whitespace field reads as null", withValue("   "), null);
t("a missing node reads as null", scored(() => null)("x"), null);
t("a real answer still reads as its number", withValue("7"), 7);
t("zero is a real answer and survives", withValue("0"), 0);
t("nonsense reads as null rather than NaN", withValue("abc"), null);

t("every reader goes through it, none call Number directly",
  /Number\(byId\("review(Difficulty|Energy|Rir)"\)/.test(readiness + feedback), false);
t("the review writer uses it for difficulty", /difficulty: ?scoredFieldValue\("reviewDifficulty"\)/.test(readiness), true);
t("and the feedback report does too", /difficulty:scoredFieldValue\("reviewDifficulty"\)/.test(feedback), true);

/* ---------- the comparisons that Number(null) === 0 would have flipped ---------- */
t("the hard-session test will not call a blank energy exhausted",
  /review\.energy != null && Number\(review\.energy\) <= 2/.test(programApp), true);
t("the reduce rule will not either",
  /review\.energy != null && Number\(review\.energy\) <= 2/.test(readiness), true);
/* forms.js now routes every score through a num() reader that rejects null, "" and
   NaN alike. That is strictly stronger than the `!= null` guard this used to pin:
   "" is not null, so Number("") === 0 slipped past the old spelling and a blank
   answer still read as exhausted. Assert the property, not the wording. */
t("the readiness cause list will not either",
  /num\(data\.energy\) != null && num\(data\.energy\) <= 2/.test(forms), true);
t("forms.js rejects blank, null and NaN with one reader",
  /const num = \(v\) => \{ const n = Number\(v\); return v == null \|\| v === ""/.test(forms), true);
t("no unguarded energy comparison survives anywhere",
  /(?<!!= null && )Number\((review|data)\.energy\) <= 2/.test(programApp + readiness + forms), false);
t("no score in forms.js is compared without a presence check",
  (forms.match(/Number\((data|item)\.[a-zA-Z]+\) *(<=|>=)/g) || []), []);
t("the comfortable-session rule needs a real difficulty",
  /review\.difficulty != null && review\.difficulty <= 6/.test(readiness), true);

/* ---------- nothing renders the word null at a client ---------- */
t("a blank difficulty prints an em dash, not null",
  (readiness.match(/review\.difficulty == null \? "—"/g) || []).length >= 2, true);
t("the feedback summary does the same",
  /review\.difficulty == null \? "—"/.test(feedback), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
