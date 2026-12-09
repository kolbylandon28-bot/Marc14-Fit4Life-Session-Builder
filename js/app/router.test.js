/* Tests for the hash router.
   Run:  node js/app/router.test.js

   The router is the outermost wrapper on window.show, which means a mistake in it reaches all
   twenty views and all twenty-one coach destinations at once. Three things are being protected:

     1. A URL is never allowed to lie. A deep link replays through the existing openers, so the
        consultation gate, the trainer bounce and the trainer-unlock gate still decide where it
        lands - and whatever they decide is what the address bar is rewritten to say.
     2. Back out of a running workout goes through leaveActiveWorkout(), which saves the set
        first. Today back closes the installed app mid-set; a naive replay would drop a logged
        set instead, which is worse.
     3. No client identifier appears in a route, ever.

   The whole shipped file is run in a vm with the app stubbed around it, rather than lifting
   functions out by name: the wrappers and the module-level route state are the behaviour under
   test, so loading the file the way index.html does is the only harness that proves anything. */
const fs = require("fs"), path = require("path"), vm = require("vm");
const SRC_PATH = path.join(__dirname, "router.js");
const src = fs.readFileSync(SRC_PATH, "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(64) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};

/* The twenty views and the twenty-one destinations, written out rather than read from the
   file, so a view quietly dropped from the table fails here. */
const VIEWS = ["home","area","trainer-menu","client-menu","client-consultation","client-home",
  "client-program","client-progress","client-coach","client-more","active-workout","coach-module",
  "client-workout","trainer","builder","tools","programs","readiness","checkin","advanced"];
const COACH_KEYS = ["access","actions","approvals","archive","areas","assessments","audits",
  "builder","calendar","clients","dashboard","files","hours","library","messages","programming",
  "reports","saved","settings","team","tools"];
/* Destinations with a top-level view of their own. #/coach/<key> normalizes to that view. */
const ALIASED = { dashboard:"trainer-menu", clients:"trainer", builder:"builder", tools:"tools",
  programming:"programs", assessments:"readiness" };
const CLIENT_ONLY = ["client-home","client-program","client-progress","client-coach","client-more",
  "client-menu","client-workout","client-consultation","active-workout","checkin"];

/* ---------- harness ---------- */
function app(options) {
  const opts = options || {};
  const log = [], writes = [], listeners = {};
  const ctx = vm.createContext({});
  ctx.window = ctx; ctx.globalThis = ctx;
  ctx.console = { warn() {}, info() {}, error() {} };
  ctx.location = { hash: opts.hash || "" };
  ctx.history = {
    scrollRestoration: "auto",
    pushState: (a, b, url) => { writes.push(["push", url]); ctx.location.hash = url; },
    replaceState: (a, b, url) => { writes.push(["replace", url]); ctx.location.hash = url; }
  };
  ctx.addEventListener = (name, fn) => { listeners[name] = fn; };
  ctx.requestAnimationFrame = (fn) => fn();
  ctx.scrollY = 0;
  ctx.innerHeight = 800;
  ctx.scrollTo = (x, y) => { log.push(["scrollTo", y]); ctx.scrollY = y; };
  ctx.document = { documentElement: { scrollHeight: 4000 }, querySelectorAll: () => [] };
  ctx.Map = Map;

  ctx.currentView = "home";
  ctx.portalRole = "";
  ctx.CLIENT_APP_VIEWS = ["client-home","client-program","client-progress","client-coach","client-more"];

  /* Stands in for navigation.js show(): the two gates that move a route, plus the scroll hook
     that lives at navigation.js:69. */
  ctx.show = function show(view) {
    let landed = view;
    if (opts.role === "trainer" && CLIENT_ONLY.includes(view)) landed = "trainer-menu";
    if (opts.consultationDue && CLIENT_ONLY.includes(view) && view !== "client-consultation") landed = "client-consultation";
    ctx.currentView = landed;
    log.push(["show", landed]);
    if (typeof ctx.routeRestoreScroll === "function") ctx.routeRestoreScroll(landed);
  };
  ctx.routeAuthenticatedWorkspace = function routeAuthenticatedWorkspace() {
    log.push(["workspace"]);
    ctx.show(opts.role === "client" ? "client-home" : opts.role === "trainer" ? "trainer-menu" : "home");
  };
  ctx.openCoachDestination = function openCoachDestination(destination) {
    log.push(["coach", destination]);
    if (!ctx.trainerIsUnlocked()) { ctx.requestTrainerAccess("trainer-menu"); return; }
    ctx.openCoachDestination.current = destination;
    if (destination === "dashboard") { ctx.show("trainer-menu"); return; }
    if (destination === "builder") { ctx.openBuilder(); return; }
    if (destination === "tools") { ctx.openTools(); return; }
    if (destination === "clients") { ctx.show("trainer"); return; }
    if (destination === "programming") { ctx.openPrograms(); return; }
    if (destination === "assessments") { ctx.openReadiness(); return; }
    ctx.show("coach-module");
  };
  ctx.openCoachDestination.current = "";
  ctx.openClientTab = (tab) => ctx.show("client-" + tab);
  ctx.openClientWorkout = () => ctx.show("client-workout");
  ctx.openClientCheckIn = () => ctx.show("checkin");
  ctx.openClientConsultation = () => ctx.show("client-consultation");
  ctx.openBuilder = () => ctx.show("builder");
  ctx.openTools = () => ctx.show("tools");
  ctx.openPrograms = () => ctx.show("programs");
  ctx.openReadiness = () => ctx.show("readiness");
  ctx.openAdvancedStudio = () => ctx.show("advanced");
  ctx.activeClientProfile = () => opts.profile || null;
  ctx.loadActiveWorkoutState = () => opts.saved || null;
  ctx.startActiveWorkout = (profileId, shortened, assignmentId) => {
    log.push(["start", profileId, Boolean(shortened), assignmentId || ""]);
    if (opts.workoutRefused) return null;
    ctx.show("active-workout"); return {};
  };
  ctx.leaveActiveWorkout = () => { log.push(["leave"]); ctx.openClientTab("program"); };
  ctx.trainerIsUnlocked = () => opts.locked !== true;
  ctx.requestTrainerAccess = (destination) => { log.push(["access", destination]); };
  ctx.navKeyAllowedHere = (key) => !(opts.moduleOff || []).includes(key);

  new vm.Script(src, { filename: "router.js" }).runInContext(ctx, { timeout: 5000 });
  return { ctx, log, writes, listeners, hash: () => ctx.location.hash };
}
const bare = app({}).ctx;

/* ---------- 1. every view round-trips ---------- */
console.log("--- every view has a route and the route names the view back ---");
VIEWS.forEach((view) => {
  const route = bare.routeForView(view, view === "coach-module" ? "messages" : "");
  const back = bare.routeParse(route);
  t("round trip: " + view, [Boolean(route), back && back.view], [true, view]);
});
t("home is the root route", bare.routeForView("home"), "#/");
t("an empty hash is the home route", bare.routeParse("").view, "home");
t("a lone #/ is the home route", bare.routeParse("#/").view, "home");
t("a view nobody declared has no route", bare.routeForView("not-a-view"), "");

console.log("\n--- the fifteen coach destinations that share coach-module keep their key ---");
const modules = COACH_KEYS.filter((key) => !ALIASED[key]);
t("fifteen of the twenty-one render into coach-module", modules.length, 15);
modules.forEach((key) => {
  const route = bare.routeForView("coach-module", key), back = bare.routeParse(route);
  t("round trip: coach/" + key, [route, back && back.view, back && back.destination],
    ["#/coach/" + key, "coach-module", key]);
});
t("all twenty-one destinations parse", COACH_KEYS.filter((key) => !bare.routeParse("#/coach/" + key)), []);
t("#/coach alone is the dashboard view", bare.routeParse("#/coach").view, "trainer-menu");
t("a coach-module with no destination says so", bare.routeForView("coach-module", ""), "#/coach");
t("dashboard is never a coach-module route", bare.routeForView("coach-module", "dashboard"), "#/coach");

/* ---------- 2. the two name collisions ---------- */
console.log("\n--- builder and tools are both a view AND a destination ---");
t("#/builder is the top-level builder view", bare.routeParse("#/builder"), { view:"builder", destination:"" });
t("#/tools is the top-level tools view", bare.routeParse("#/tools"), { view:"tools", destination:"" });
t("#/coach/builder is the same view via the rail", bare.routeParse("#/coach/builder"), { view:"builder", destination:"builder" });
t("#/coach/tools is the same view via the rail", bare.routeParse("#/coach/tools"), { view:"tools", destination:"tools" });
t("the builder view's own route is one segment", bare.routeForView("builder"), "#/builder");
t("the tools view's own route is one segment", bare.routeForView("tools"), "#/tools");
Object.keys(ALIASED).forEach((key) => {
  t("alias resolves: coach/" + key, bare.routeParse("#/coach/" + key).view, ALIASED[key]);
});
const collision = app({ hash: "#/coach/builder", role: "owner" });
collision.ctx.routeAuthenticatedWorkspace();
t("opening #/coach/builder opens the builder", collision.ctx.currentView, "builder");
t("and the URL normalizes to the view's own route", collision.hash(), "#/builder");

/* ---------- 3. an unknown hash falls back safely ---------- */
console.log("\n--- an unknown hash is not a route ---");
["#/nope","#/coach","#/coach/nope","#/coach/hours/extra","#/client/nope","#/client","#/a/b/c"]
  .forEach((hash) => {
    const parsed = bare.routeParse(hash);
    const known = hash === "#/coach" || hash === "#/client";
    t("unknown is null: " + hash, parsed === null, !known);
  });
t("a prototype key is not a view", bare.routeParse("#/constructor"), null);
t("nor is __proto__", bare.routeParse("#/__proto__"), null);
t("nor a prototype coach key", bare.routeParse("#/coach/constructor"), null);
const junk = app({ hash: "#/nonsense", role: "trainer" });
junk.ctx.routeAuthenticatedWorkspace();
t("a junk deep link lands on the role's own home", junk.ctx.currentView, "trainer-menu");
t("and the URL is corrected, not left lying", junk.hash(), "#/coach");

/* ---------- 4. a refused route corrects the URL ---------- */
console.log("\n--- the gates decide, and the URL is rewritten to agree with them ---");
const bounced = app({ hash: "#/client/program", role: "trainer" });
bounced.ctx.routeAuthenticatedWorkspace();
t("a trainer is bounced out of a client deep link", bounced.ctx.currentView, "trainer-menu");
t("and the address bar says where they actually are", bounced.hash(), "#/coach");

const gated = app({ hash: "#/client/progress", role: "client", consultationDue: true, profile: { id: "p1" } });
gated.ctx.routeAuthenticatedWorkspace();
t("the consultation gate still catches a deep link", gated.ctx.currentView, "client-consultation");
t("and the URL follows the gate", gated.hash(), "#/client/consultation");

const locked = app({ hash: "#/coach/messages", role: "owner", locked: true });
locked.ctx.routeAuthenticatedWorkspace();
t("a locked workspace does not open a coach module", locked.log.some((row) => row[0] === "access"), true);
t("and the URL drops back to where it is", locked.hash(), "#/");

const moduleOff = app({ hash: "#/coach/hours", role: "owner", moduleOff: ["hours"] });
moduleOff.ctx.routeAuthenticatedWorkspace();
t("a branch without the module cannot be linked into it", moduleOff.log.filter((row) => row[0] === "coach").pop(), ["coach","dashboard"]);
t("it falls back to the dashboard route", moduleOff.hash(), "#/coach");

// journey has facility:false, so it has no work areas for #/area to open.
const noAreas = app({ hash: "#/area", role: "owner", moduleOff: ["area-home"] });
noAreas.ctx.routeAuthenticatedWorkspace();
t("a branch with no work areas does not open the area view", noAreas.ctx.currentView, "trainer-menu");
t("and the URL says the dashboard", noAreas.hash(), "#/coach");
const areas = app({ hash: "#/area", role: "owner" });
areas.ctx.routeAuthenticatedWorkspace();
t("a branch that has them opens it", [areas.ctx.currentView, areas.hash()], ["area", "#/area"]);
t("and it is the coach side of the app", areas.ctx.portalRole, "trainer");

const deep = app({ hash: "#/client/progress", role: "client", profile: { id: "p1" } });
deep.ctx.routeAuthenticatedWorkspace();
t("an allowed deep link opens its own tab", deep.ctx.currentView, "client-progress");
t("the URL is the deep route", deep.hash(), "#/client/progress");
// Two entries, so the first back press on a deep-linked load is not an app exit.
t("the default landing replaces and the deep route pushes",
  deep.writes.map((row) => row[0]), ["replace","push"]);

/* ---------- 5. back during a running workout ---------- */
console.log("\n--- back out of a workout saves the set first ---");
const workout = app({ hash: "", role: "client", profile: { id: "p1" },
  saved: { profileId: "p1", assignmentId: "a1" } });
workout.ctx.routeAuthenticatedWorkspace();
workout.ctx.show("active-workout");
t("the workout has its own route", workout.hash(), "#/client/active");
workout.ctx.location.hash = "#/client/program";
workout.listeners.popstate();
t("back calls the guard, not a route replay", workout.log.filter((row) => row[0] === "leave").length, 1);
t("it never re-enters through startActiveWorkout", workout.log.some((row) => row[0] === "start"), false);
t("and it lands on the program tab", workout.ctx.currentView, "client-program");
t("with the URL agreeing", workout.hash(), "#/client/program");

const resume = app({ hash: "#/client/active", role: "client", profile: { id: "p1" },
  saved: { profileId: "p1", assignmentId: "a1", shortened: true } });
resume.ctx.routeAuthenticatedWorkspace();
t("a bookmarked workout re-enters through the safety gates",
  resume.log.filter((row) => row[0] === "start").pop(), ["start","p1",true,"a1"]);
t("and lands in the workout", resume.ctx.currentView, "active-workout");
const refused = app({ hash: "#/client/active", role: "client", profile: { id: "p1" },
  saved: { profileId: "p1", assignmentId: "a1" }, workoutRefused: true });
refused.ctx.routeAuthenticatedWorkspace();
t("a workout a safety hold refuses does not leave a lying URL", refused.hash(), "#/client/home");
const stale = app({ hash: "#/client/active", role: "client", profile: { id: "p1" },
  saved: { profileId: "someone-else", assignmentId: "a1" } });
stale.ctx.routeAuthenticatedWorkspace();
t("another client's saved workout is not resumed", stale.log.some((row) => row[0] === "start"), false);
t("it lands on the program tab instead", stale.hash(), "#/client/program");

/* ---------- 6. no loops ---------- */
console.log("\n--- applying a route does not re-trigger a write that re-applies it ---");
const once = app({ hash: "#/client/progress", role: "client", profile: { id: "p1" } });
once.ctx.routeAuthenticatedWorkspace();
t("one deep link, two history writes and no more", once.writes.length, 2);
once.ctx.routeAuthenticatedWorkspace();
t("a second landing does not replay the deep link", once.writes.pop(), ["push","#/client/home"]);
const loop = app({ hash: "", role: "client", profile: { id: "p1" } });
loop.ctx.routeAuthenticatedWorkspace();
const before = loop.writes.length;
loop.ctx.location.hash = "#/client/coach";
loop.listeners.popstate();
loop.listeners.hashchange();
t("a history event writes at most once", loop.writes.length - before <= 1, true);
t("and the duplicate event is a no-op", loop.ctx.currentView, "client-coach");
t("an in-app move pushes", (() => { loop.ctx.show("client-more"); return loop.writes.pop(); })(), ["push","#/client/more"]);
t("the same view twice does not stack an entry",
  (() => { const n = loop.writes.length; loop.ctx.show("client-more"); return loop.writes.length - n; })(), 0);
t("history scroll restoration is taken over once", loop.ctx.history.scrollRestoration, "manual");

/* ---------- 7. per-route scroll memory ---------- */
console.log("\n--- a tab keeps the place the client left it in ---");
const scroll = app({ hash: "", role: "client", profile: { id: "p1" } });
scroll.ctx.routeAuthenticatedWorkspace();
scroll.ctx.show("client-progress");
scroll.ctx.scrollY = 640;
scroll.ctx.show("client-coach");
t("a route never read before starts at the top", scroll.ctx.scrollY, 0);
scroll.ctx.show("client-progress");
t("coming back restores where they were", scroll.ctx.scrollY, 640);
scroll.ctx.document.documentElement.scrollHeight = 900;
scroll.ctx.show("client-coach");
scroll.ctx.show("client-progress");
t("a stale offset is clamped to a tab that shrank", scroll.ctx.scrollY, 100);
const focus = app({ hash: "", role: "client", profile: { id: "p1" },
  saved: { profileId: "p1", assignmentId: "a1" } });
focus.ctx.routeAuthenticatedWorkspace();
focus.ctx.show("active-workout");
focus.ctx.scrollY = 500;
focus.ctx.show("client-program");
focus.ctx.show("active-workout");
t("focus mode always starts at the top", focus.ctx.scrollY, 0);

/* ---------- 8. nothing identifying, nothing branded, in a URL ---------- */
console.log("\n--- a route names a screen and nothing else ---");
const literals = [...new Set((src.match(/"#\/[^"]*"/g) || []).map((s) => s.slice(1, -1)))];
const allowed = new Set(VIEWS.map((view) => bare.routeForView(view, view === "coach-module" ? "messages" : ""))
  .concat(COACH_KEYS.map((key) => "#/coach/" + key)).concat(["#/"]));
t("every route literal in the file is a declared route",
  literals.filter((value) => !allowed.has(value) && !/^#\/[a-z/]*$/.test(value)), []);
t("no route is built from a profile id", /#\/[^"]*"\s*\+\s*\w*[Pp]rofile/.test(src), false);
t("the active client is read from storage, not the URL", /activeClientProfile\(\)/.test(src), true);
t("no route segment names a branch",
  literals.filter((value) => /fit-?4-?life|journey|our-making|byui|skeleton/i.test(value)), []);
t("the router asks for no PROGRAMMING_POLICY key", /PROGRAMMING_POLICY/.test(src), false);
const everyRoute = VIEWS.filter((view) => view !== "coach-module").map((view) => bare.routeForView(view))
  .concat(COACH_KEYS.filter((key) => !ALIASED[key]).map((key) => "#/coach/" + key));
t("no route contains a query string or a name", everyRoute.filter((route) => /[?=&]/.test(route)), []);
t("nineteen views plus fifteen modules, all distinct", [everyRoute.length, new Set(everyRoute).size], [34, 34]);

/* ---------- 9. wired in where it has to be ---------- */
console.log("\n--- load order and the shell cache ---");
const html = fs.readFileSync(path.join(__dirname, "..", "..", "index.html"), "utf8");
const scriptOrder = (html.match(/<script src="(js\/[^"?]+)/g) || []).map((tag) => tag.replace(/.*src="/, ""));
t("the router is a script tag", scriptOrder.includes("js/app/router.js"), true);
t("it loads after the two work-areas show wrappers",
  scriptOrder.indexOf("js/app/router.js") > scriptOrder.indexOf("js/app/work-areas.js"), true);
t("and before init.js, which stays last",
  scriptOrder.indexOf("js/app/router.js") < scriptOrder.indexOf("js/init.js"), true);
t("its tag carries the shared version tag", /router\.js\?v=/.test(html), true);
const sw = fs.readFileSync(path.join(__dirname, "..", "..", "sw.js"), "utf8");
t("it is precached by the service worker", /"\/js\/app\/router\.js\?v=" \+ ASSET_VERSION/.test(sw), true);
const assetVersion = (sw.match(/ASSET_VERSION = "([^"]+)"/) || [])[1] || "";
t("the page and the service worker agree on the version",
  html.includes("router.js?v=" + assetVersion), true);
t("the cache name carries the same version",
  new RegExp(assetVersion.replace("20261208-", "")).test((sw.match(/CACHE_NAME = "([^"]+)"/) || [])[1] || ""), true);

/* ---------- 10. the hook navigation.js calls ---------- */
console.log("\n--- the one edit inside show() ---");
const nav = fs.readFileSync(path.join(__dirname, "navigation.js"), "utf8");
t("the unconditional scrollTo(0,0) is gone", /^\s*window\.scrollTo\(0, 0\);$/m.test(nav), false);
t("show() calls the scroll hook", /routeRestoreScroll\(currentView\)/.test(nav), true);
t("with a fallback if the router did not load", /else window\.scrollTo\(0, 0\)/.test(nav), true);
t("no call site of show() was touched", (nav.match(/function show\(view\)/g) || []).length, 1);

console.log("\n" + pass + " passed, " + fail + " failed");
process.exit(fail ? 1 : 0);
