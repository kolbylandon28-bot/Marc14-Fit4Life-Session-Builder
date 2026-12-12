/* Tests the training-locations model.
   Run:  node js/app/training-locations.test.js

   A client used to have ONE equipment list. A real person trains in several places with
   different equipment in each, and the plan has to match the place they are standing in.
   Locations are now the source of truth; profile.zones is a live mirror of the active one,
   because nine other files read it and none of them should have to change. */
const L = require("./training-locations.js");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(64) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* ---- migration: nothing may change for an existing client ---- */
const legacy = { name: "Existing", zones: ["rack", "dumbbell"] };
const migrated = L.applyActiveLocation(legacy, {});
t("an existing client becomes one location", migrated.locations.length, 1);
t("their equipment is unchanged", migrated.zones, ["rack", "dumbbell"]);
t("and it is theirs to edit", L.locationIsEditable(migrated.locations[0]), true);
t("a client with nothing gets no phantom location", L.applyActiveLocation({ name: "New" }, {}).locations.length, 0);

/* ---- a gym supplies its own floor, locked ---- */
const gymCtx = { orgName: "Gold's Gym", orgZones: ["rack", "platform", "machine", "cable", "dumbbell"], orgHasFloor: true };
const member = L.applyActiveLocation({ name: "Member" }, gymCtx);
t("a gym member starts with the gym", member.locations[0].name, "Gold's Gym");
t("the gym's floor is theirs to use", member.zones, ["rack", "platform", "machine", "cable", "dumbbell"]);
t("but NOT to edit", L.locationIsEditable(member.locations[0]), false);
t("the gym is always listed first", member.locations[0].source, "org");

const memberWithHome = L.applyActiveLocation(
  { name: "Member", locations: [L.makeLocation({ name: "Home", kind: "home", zones: ["band"] })] }, gymCtx);
t("a member can add their own place", memberWithHome.locations.length, 2);
t("their own place is editable", L.locationIsEditable(memberWithHome.locations[1]), true);
t("the gym still cannot be edited", L.locationIsEditable(memberWithHome.locations[0]), false);

/* A client cannot smuggle an editable copy of the gym in. */
const forged = L.applyActiveLocation(
  { locations: [L.makeLocation({ id: "loc-org", name: "Gold's Gym", zones: ["bodyweight"], source: "org" })] }, gymCtx);
t("a forged org location is replaced by the real one", forged.locations[0].zones, gymCtx.orgZones);
t("and there is still only one of it", forged.locations.filter((x) => x.source === "org").length, 1);

/* ---- an employer or individual branch supplies nothing ---- */
const soloCtx = { orgHasFloor: false };
const employee = L.applyActiveLocation({
  name: "Employee",
  locations: [
    L.makeLocation({ name: "Planet Fitness", kind: "gym", zones: ["machine", "cardio", "dumbbell"] }),
    L.makeLocation({ name: "Garage", kind: "home", zones: ["dumbbell", "band"], notes: "dumbbells to 50lb" }),
    L.makeLocation({ name: "Hotels", kind: "travel", zones: ["bodyweight", "band"] })
  ]
}, soloCtx);
t("three places are kept", employee.locations.length, 3);
t("no gym is invented for them", employee.locations.some((x) => x.source === "org"), false);
t("the first is active by default", employee.zones, ["machine", "cardio", "dumbbell"]);

const travelling = L.applyActiveLocation({ ...employee, activeLocationId: employee.locations[2].id }, soloCtx);
t("switching to hotels narrows the equipment", travelling.zones, ["bodyweight", "band"]);
t("and carries that location's notes", L.applyActiveLocation({ ...employee, activeLocationId: employee.locations[1].id }, soloCtx).equipmentNotes, "dumbbells to 50lb");
t("a stale active id falls back rather than blanking", L.applyActiveLocation({ ...employee, activeLocationId: "gone" }, soloCtx).zones, ["machine", "cardio", "dumbbell"]);

/* ---- fail closed, but only where there is no floor to fall back on ---- */
t("no location in a solo branch blocks generation",
  Boolean(L.generationBlockedReason({ name: "New" }, soloCtx)), true);
t("no location in a gym branch does NOT block, the floor covers it",
  L.generationBlockedReason({ name: "New" }, gymCtx), "");
t("an empty location in a solo branch blocks",
  Boolean(L.generationBlockedReason({ locations: [L.makeLocation({ name: "Home", zones: [] })] }, soloCtx)), true);
t("the message names the place", /Home/.test(L.generationBlockedReason({ locations: [L.makeLocation({ name: "Home", zones: [] })] }, soloCtx)), true);
t("a declared location does not block", L.generationBlockedReason(employee, soloCtx), "");

/* ---- input hygiene ---- */
t("an unknown zone is dropped", L.normalizeZoneList(["rack", "teleporter", "band"]), ["rack", "band"]);
t("duplicates are dropped", L.normalizeZoneList(["band", "band"]), ["band"]);
t("rubbish does not throw", L.normalizeZoneList("not an array"), []);
t("a nameless place still gets a name", L.makeLocation({ kind: "home" }).name, "Home");
t("an unknown kind is tolerated", L.makeLocation({ kind: "spaceship" }).kind, "other");
t("a very long name is cut", L.makeLocation({ name: "x".repeat(200) }).name.length, 60);
t("the summary reads plainly", L.locationSummary(L.makeLocation({ name: "Garage", zones: ["band"] })), "Garage · 1 equipment type");
t("an empty one says so", /nothing ticked/.test(L.locationSummary(L.makeLocation({ name: "Garage" }))), true);

/* The gate existed and nothing called it. generationBlockedReason was written with a comment
   explaining the exact failure - "declaring nothing used to hand over the ENTIRE library,
   barbells included" - and then was never wired to a caller, so the failure it describes was
   live the whole time. session-engine.js:1179 reads an empty zones list as "no filter", so
   silence meant a full commercial gym, not an unknown. Assert the WIRING, not just the rule. */
const mw = require("fs").readFileSync(require("path").join(__dirname, "..", "engine", "multiweek-programs.js"), "utf8");

t("the equipment gate has a caller at all",
  /function equipmentBlockedReason/.test(mw), true);
t("it routes through generationBlockedReason",
  /generationBlockedReason\(profile, trainingLocationContext\(\)\)/.test(mw), true);
/* Two rewrites in one day, so the history is worth keeping straight. These asserted a hard
   refusal until 2026-12-11; they then asserted a conservative floor for a few hours; the owner's
   call is that an empty selection means the FULL library, which is what every label has always
   said. What must stay true is that the coach is TOLD which assumption was made. */
t("an unknown-equipment program is built, not refused",
  /const equipmentBlock = equipmentBlockedReason\(selectedProfile\);[\s\S]{0,200}?showToast\(PROGRAM_EQUIPMENT_OPEN_NOTE\);/.test(mw), true);
t("it is never a silent assumption",
  /PROGRAM_EQUIPMENT_OPEN_NOTE = "No equipment recorded/.test(mw), true);
t("nothing ticked means no filter, not an empty gym",
  /return programFilters\.zones\.length \? \[\.\.\.programFilters\.zones\] : \[\];/.test(mw), true);
t("calibration behaves the same way",
  /const calibrationBlock = equipmentBlockedReason\(profile\);[\s\S]{0,120}?showToast\(PROGRAM_EQUIPMENT_OPEN_NOTE\);/.test(mw), true);
t("both entry points take their zones from one helper",
  (mw.match(/programZonesForBuild\(selectedProfile\)/g) || []).length, 2);
t("no floor survives anywhere",
  /PROGRAM_EQUIPMENT_FLOOR/.test(mw + require("fs").readFileSync(require("path").join(__dirname, "forms.js"), "utf8")), false);
t("the equipment panel opens when nothing is ticked, not only when something is",
  /!programFilters\.zones\.length/.test(mw), true);

/* Two explicit entries, so the mode is a recorded decision rather than a guess from a dropdown. */
t("a Return rhythm exists for someone who trained before",
  /function returnProgramPhase/.test(mw), true);
t("it rebuilds load rather than teaching the movements",
  /Work from where you are now, not where you were/.test(mw), true);
/* Both of these used to pin the pinning: three weeks was FORCED and the length select was
   DISABLED in this mode. His call 2026-12-11 made the length free from one to nine, so what is
   worth asserting now is that three is still where a mode switch lands, and that a length the
   coach picked himself is not overwritten by it. */
t("three weeks is still where a return lands",
  /mode === "return"[\s\S]{0,400}?if \(!programWeeksModeTouched\) weeks\.value = "3";/.test(mw), true);
t("but the length is his to change",
  /mode === "return"[\s\S]{0,400}?weeks\.disabled = false;/.test(mw), true);
t("and it does not force his days down to two the way the starter does",
  /mode === "return"[\s\S]*?\n  \} else \{/.exec(mw)[0].includes("days.value ="), false);
t("both entry buttons exist",
  /function buildStarterProgram/.test(mw) && /function buildReturnProgram/.test(mw), true);
t("experience highlights a button, it never hides one",
  /classList\.toggle\("primary"/.test(mw), true);
t("week one of a return is reviewed, like week one of a starter",
  /reviewType:"return_week_1"/.test(mw), true);

/* Reported live 2026-11-16: "no matter what i click or dont click it tells me tick what is
   available at gym". The chips in the program builder write to programFilters.zones; the gate
   read the client's SAVED location. Two different stores, so ticking every chip on the screen
   could never satisfy a message pointing at a different screen. */
t("ticking equipment in the builder satisfies the gate",
  /if \(programFilters\.zones\.length\) \{[\s\S]{0,160}?return "";/.test(mw), true);
t("and the answer is written back so nobody is asked twice",
  /function persistProgramZonesToLocation/.test(mw), true);
t("it only fills a gap, never overwrites what the client set",
  /if \(!active \|\| active\.source === "org" \|\| active\.zones\.length\) return;/.test(mw), true);
t("an org floor is still never overwritten by a trainer's chips",
  /active\.source === "org"/.test(mw), true);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
