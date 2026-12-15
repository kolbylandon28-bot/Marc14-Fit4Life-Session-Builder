/* Journey folded into Of Our Making as a client group, not a branch. */
const fs = require("fs"), path = require("path"), assert = require("assert");
const cal = fs.readFileSync(path.join(__dirname, "action-calendar.js"), "utf8");
const sync = fs.readFileSync(path.join(__dirname, "../../cloud-sync.js"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "../../index.html"), "utf8");
const editor = fs.readFileSync(path.join(__dirname, "readiness-progress.js"), "utf8");
const lift = (src, name) => { const i = src.indexOf("function " + name); return src.slice(i, src.indexOf("\n}", i) + 2); };
let passed = 0, failed = 0;
const check = (name, f) => { try { f(); passed += 1; console.log("  PASS  " + name); } catch (e) { failed += 1; console.log("  FAIL  " + name + "\n          " + e.message); } };

const profiles = [{ id: "a", clientGroup: "Journey" }, { id: "b", clientGroup: " journey " }, { id: "c", clientGroup: "" }, { id: "d", clientGroup: "Acme  Co" }];
const env = { coachCalendarState: { group: "" } };
const fns = new Function("loadProfiles", "coachCalendarState",
  lift(cal, "clientGroupName") + lift(cal, "clientGroupNames") + lift(cal, "calendarGroupMatches")
  + "return { clientGroupName, clientGroupNames, calendarGroupMatches };")(() => profiles, env.coachCalendarState);
const byId = Object.fromEntries(profiles.map((p) => [p.id, p]));
const visible = (group) => { env.coachCalendarState.group = group;
  return ["a", "b", "c", "d"].filter((id) => fns.calendarGroupMatches({ profileId: id }, byId[id])); };

check("group names are listed once, whatever the spelling", () => assert.deepStrictEqual(fns.clientGroupNames(), ["Acme Co", "Journey"]));
check("Journey shows only Journey clients", () => assert.deepStrictEqual(visible("Journey"), ["a", "b"]));
check("No group shows the rest", () => assert.deepStrictEqual(visible("__none"), ["c"]));
check("no filter shows everyone", () => assert.deepStrictEqual(visible(""), ["a", "b", "c", "d"]));
check("shifts and outside calendars ignore the group filter", () => { env.coachCalendarState.group = "Journey"; assert.ok(fns.calendarGroupMatches({ profileId: "" }, null)); });
check("the editor has the field and saves it", () => {
  assert.ok(/id="profileEditGroup"/.test(html));
  assert.ok(/clientGroup: byId\("profileEditGroup"\)/.test(editor));
});
check("Only mine never hides your own outside calendars", () => assert.ok(/!coachCalendarState\.trainer \|\| event\.source === "external"/.test(cal)));
check("your calendars survive a branch switch", () => {
  const fn = lift(sync, "isolateSensitiveCacheForUser");
  assert.ok(/samePerson && PERSON_SAFE_KEYS\.has\(key\)/.test(fn));
  assert.ok(/previous\.split\("\|"\)\[0\] === String\(userId\)/.test(fn), "must compare the person, not the branch");
});
check("but not a change of person", () => {
  const keys = /PERSON_SAFE_KEYS = new Set\(\[([^\]]*)\]/.exec(sync)[1];
  assert.ok(/calendar_feeds/.test(keys) && !/profiles|assignments|calendar_events/.test(keys), "only the personal feed keys: " + keys);
});
check("the Journey check script writes nothing", () => {
  const sql = fs.readFileSync(path.join(__dirname, "../../JOURNEY-FOLD-1-LOOK-ONLY.sql"), "utf8").toLowerCase().replace(/--.*$/gm, "");
  assert.ok(!/\b(delete|update|insert|drop|alter|truncate)\b/.test(sql));
});
const hub = fs.readFileSync(path.join(__dirname, "../trainer/trainer-hub.js"), "utf8");
const groupMatch = new Function("clientGroupName", lift(hub, "trainerGroupMatches") + "return trainerGroupMatches;")((v) => String(v || "").trim().replace(/\s+/g, " ").slice(0, 40));
check("client list: no group chosen shows everyone", () => assert.ok(groupMatch({ clientGroup: "" }, "") && groupMatch(null, "")));
check("client list: a group shows only its clients, any spacing or case", () => {
  assert.ok(groupMatch({ clientGroup: " journey " }, "Journey"));
  assert.ok(!groupMatch({ clientGroup: "Acme" }, "Journey"));
});
check("client list: No group shows only untagged clients", () => {
  assert.ok(groupMatch({ clientGroup: "" }, "__none")); assert.ok(!groupMatch({ clientGroup: "Journey" }, "__none"));
});
check("client list: each row shows its group and the filter is wired in", () => {
  assert.ok(/client-group-tag/.test(lift(hub, "renderTrainerDirectory")));
  assert.ok(/trainerGroupMatches\(profile, group\)/.test(hub));
  assert.ok(/id="trainerClientGroup"[^>]*hidden/.test(html), "hidden until a group exists");
});
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
