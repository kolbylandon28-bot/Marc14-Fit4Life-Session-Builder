/* Group look: only a signed-in client of that group sees it; the saved branch brand never changes. */
const fs = require("fs"), path = require("path"), assert = require("assert");
const cs = fs.readFileSync(path.join(__dirname, "../trainer/coaching-support.js"), "utf8");
const hub = fs.readFileSync(path.join(__dirname, "../trainer/trainer-hub.js"), "utf8");
const lift = (src, name) => { const i = src.indexOf("function " + name); return src.slice(i, src.indexOf("\n}", i) + 2); };
let passed = 0, failed = 0;
const check = (n, f) => { try { f(); passed++; console.log("  PASS  " + n); } catch (e) { failed++; console.log("  FAIL  " + n + "\n          " + e.message); } };
const JOURNEY = { name: "Journey", primary: "#E8B33A", theme: "gold", watermarkImage: "theme-assets/journey-wordmark.png" };
const BRAND = { name: "Of Our Making", primary: "#FFFFFF", theme: "mono", watermarkFont: "script", groupBrands: { Journey: JOURNEY } };
function shown(role, group, brand) {
  const window = { fit4lifeCloudRole: role };
  return new Function("window", "currentGymBrand", "activeClientProfileId", "loadProfiles", "normalizedPortalTheme",
    lift(cs, "clientGroupLook") + lift(cs, "displayedGymBrand") + "return displayedGymBrand();")(
    window, () => brand || BRAND, () => "me", () => [{ id: "me", clientGroup: group }], (t) => t);
}
check("a Journey client sees Journey", () => { const b = shown("client", "Journey"); assert.strictEqual(b.name, "Journey"); assert.strictEqual(b.primary, "#E8B33A"); });
check("matching ignores case and spacing", () => assert.strictEqual(shown("client", "  journey ").name, "Journey"));
check("the look replaces the branch visuals whole (no Of Our Making script font)", () => assert.strictEqual(shown("client", "Journey").watermarkFont, undefined));
check("owners and trainers keep the branch brand", () => { assert.strictEqual(shown("owner", "Journey").name, "Of Our Making"); assert.strictEqual(shown("trainer", "Journey").name, "Of Our Making"); });
check("signed out keeps the branch brand", () => assert.strictEqual(shown("", "Journey").name, "Of Our Making"));
check("a client with no group keeps the branch brand", () => assert.strictEqual(shown("client", "").name, "Of Our Making"));
check("a group with no saved look keeps the branch brand", () => assert.strictEqual(shown("client", "Acme Co").name, "Of Our Making"));
check("a branch with no group looks is untouched", () => assert.strictEqual(shown("client", "Journey", { name: "Fit4Life" }).name, "Fit4Life"));
check("painting uses the displayed brand", () => assert.ok(/const brand = displayedGymBrand\(\); if \(!document\.documentElement/.test(cs)));
check("saving brand settings still reads the stored brand, so group looks are kept", () => {
  assert.ok(/const savedBrand = currentGymBrand\(\)/.test(lift(cs, "saveGymBrand")));
});
const color = new Function("currentGymBrand", lift(hub, "clientGroupColor") + "return clientGroupColor;")(() => BRAND);
check("stripe: Journey uses its own gold", () => assert.strictEqual(color("Journey"), "#E8B33A"));
check("stripe: your own clients use the branch colour (white for Of Our Making)", () => assert.strictEqual(color(""), "#FFFFFF"));
check("stripe: a group with no saved look gets silver, never a made-up colour", () => { assert.strictEqual(color("Acme Co"), "#C9CDD3"); assert.ok(!/hsl\(/.test(lift(hub, "clientGroupColor"))); });
const sql = fs.readFileSync(path.join(__dirname, "../../GROUP-LOOK-JOURNEY.sql"), "utf8");
check("SQL lifts only the owner guard and puts it back", () => {
  assert.ok(/disable trigger organizations_owner_setup_guard;/.test(sql) && /enable trigger organizations_owner_setup_guard;/.test(sql));
  assert.ok(!/disable trigger user|delete |drop /i.test(sql));
});
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
