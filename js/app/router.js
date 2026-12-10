/* ---------- hash routing ----------
   Every screen gets a URL, the system back gesture works, and a tab keeps the place the
   client left it in. Loaded last before init.js, so this is the OUTERMOST wrapper on
   window.show - areasShow and areaHomeShow (work-areas.js:403, :755) stay inside it.

   The rule the whole file turns on: a link asks, the gates inside show() decide, and the
   hash is written from where the app ACTUALLY ended up. A URL never gets to lie about
   which screen is open, and no gate is routed around.

   Hash, not path: vercel.json has four explicit rewrites and no catch-all, so /client/program
   would 404 on reload, and the production redirect at index.html:11-23 already carries the
   hash forward. No client id or name is ever in a route - the active client stays in storage. */

/* One route per view. "builder" and "tools" are ALSO coach destination keys; the second
   segment is what tells them apart - #/tools is the floor tools view, #/coach/tools is the
   same view reached through the coach rail. */
const ROUTE_VIEWS = Object.freeze({
  "": "home",
  "area": "area",
  "coach": "trainer-menu",
  "trainer": "trainer",
  "builder": "builder",
  "tools": "tools",
  "programs": "programs",
  "readiness": "readiness",
  "advanced": "advanced",
  "client": "client-menu",
  "client/home": "client-home",
  "client/program": "client-program",
  "client/progress": "client-progress",
  "client/coach": "client-coach",
  "client/more": "client-more",
  "client/workout": "client-workout",
  "client/active": "active-workout",
  "client/checkin": "checkin",
  "client/consultation": "client-consultation"
});
/* The twentieth view. Fifteen of the twenty-one destinations render into coach-module and
   keep their key in the route; the six below open a view of their own, so #/coach/<key>
   is an alias that normalizes to it. */
const ROUTE_COACH_ALIASES = Object.freeze({
  dashboard: "coach", clients: "trainer", builder: "builder",
  tools: "tools", programming: "programs", assessments: "readiness"
});
const ROUTE_COACH_KEYS = Object.freeze(["access","actions","approvals","archive","areas","assessments",
  "audits","builder","calendar","clients","dashboard","files","hours","library","messages",
  "planner","programming","reports","saved","settings","team","tools"]);
/* Focus mode and a five-step wizard both start at the top, every time. */
const ROUTE_SCROLL_TOP_VIEWS = Object.freeze(["active-workout","client-consultation"]);
const VIEW_ROUTES = Object.freeze(Object.keys(ROUTE_VIEWS).reduce((map,path) => {
  map[ROUTE_VIEWS[path]] = "#/" + path; return map;
},{}));
const routeOwn = (table,key) => Object.prototype.hasOwnProperty.call(table,String(key));

function routeForView(view,destination) {
  if (view !== "coach-module") return routeOwn(VIEW_ROUTES,view) ? VIEW_ROUTES[view] : "";
  const key = String(destination || "");
  return ROUTE_COACH_KEYS.includes(key) && !routeOwn(ROUTE_COACH_ALIASES,key) ? "#/coach/" + key : "#/coach";
}
/* null means "not a route" - the caller corrects the URL instead of guessing. */
function routeParse(hash) {
  const path = String(hash || "").replace(/^#/,"").replace(/^\//,"").replace(/\/+$/,"").split(/[?\s]/)[0].toLowerCase();
  if (routeOwn(ROUTE_VIEWS,path)) return { view:ROUTE_VIEWS[path], destination:"" };
  const parts = path.split("/");
  if (parts.length !== 2 || parts[0] !== "coach" || !ROUTE_COACH_KEYS.includes(parts[1])) return null;
  const alias = routeOwn(ROUTE_COACH_ALIASES,parts[1]) ? ROUTE_COACH_ALIASES[parts[1]] : "";
  return { view: alias ? ROUTE_VIEWS[alias] : "coach-module", destination: parts[1] };
}
/* A branch without the timeclock module has no #/coach/hours to open. Same gate the rail
   filters on (work-areas.js:673), so a link cannot reach further than a tap. */
function routeCoachKeyAllowed(key) {
  return typeof navKeyAllowedHere !== "function" || navKeyAllowedHere(key);
}

let routePending = null;
let routeReady = false;
let routeReplayDepth = 0;
let routeWritten = "#/";
const routeScrollMemory = new Map();

function routeCoachCurrent() { return (typeof openCoachDestination === "function" && openCoachDestination.current) || ""; }
function routeForCurrent() { return routeForView(currentView,routeCoachCurrent()); }
function routeCurrentHash() { try { return window.location.hash || "#/"; } catch (_) { return "#/"; } }
function routeWriteHash(hash,mode) {
  if (!hash) return false;
  routeWritten = hash;
  if (routeCurrentHash() === hash) return false;
  try { window.history[mode === "push" ? "pushState" : "replaceState"](null,"",hash); } catch (_) { return false; }
  return true;
}
/* Called at the end of every show(). Silent during a replay: routeReplay writes once, after
   the gates have had their say, so applying a route can never re-trigger a write. */
function routeSyncFromApp() {
  if (routeReplayDepth) return;
  routeWriteHash(routeForCurrent(),routeReady ? "push" : "replace");
}
function routeReplay(run) {
  routeReplayDepth++;
  try { run(); } catch (error) { console.warn("FIT4LIFE route could not be opened",error); }
  finally { routeReplayDepth--; }
  routeWriteHash(routeForCurrent(),"replace");
}

/* Deep links replay through the existing openers, never around them, so the consultation
   gate, the trainer bounce, the trainer-unlock gate and the workout safety holds all still
   run. If one of them refuses, nothing navigates and routeReplay rewrites the hash to where
   the user actually is. */
function routeApplyTarget(target) {
  const view = target && target.view, destination = target && target.destination;
  if (destination) { openCoachDestination(routeCoachKeyAllowed(destination) ? destination : "dashboard"); return; }
  if (view === "home") { routeLegacyAuthenticatedWorkspace(); return; }
  if (view === "trainer-menu") { openCoachDestination("dashboard"); return; }
  if (view === "trainer") { openCoachDestination("clients"); return; }
  if (view === "area") {
    // Same two gates the rail's own Area entry carries: unlocked, and a branch with areas.
    if (!routeCoachKeyAllowed("area-home")) { openCoachDestination("dashboard"); return; }
    if (typeof trainerIsUnlocked === "function" && !trainerIsUnlocked()) { requestTrainerAccess("trainer-menu"); return; }
    portalRole = "trainer"; show("area"); return;
  }
  if (view === "builder") { openBuilder(); return; }
  if (view === "tools") { openTools(); return; }
  if (view === "programs") { openPrograms(); return; }
  if (view === "readiness") { openReadiness(); return; }
  if (view === "advanced") { openAdvancedStudio(); return; }
  if (view === "client-workout") { openClientWorkout(); return; }
  if (view === "checkin") { openClientCheckIn(); return; }
  if (view === "client-consultation") { openClientConsultation(false); return; }
  if (view === "active-workout") { routeResumeActiveWorkout(); return; }
  if (typeof CLIENT_APP_VIEWS !== "undefined" && CLIENT_APP_VIEWS.includes(view)) { openClientTab(view.replace("client-","")); return; }
  show(view);
}
/* A bookmarked workout re-enters through startActiveWorkout, which re-checks the pain hold,
   the screening hold and the safety conflicts and picks the saved state back up. */
function routeResumeActiveWorkout() {
  const profile = typeof activeClientProfile === "function" ? activeClientProfile() : null;
  const saved = typeof loadActiveWorkoutState === "function" ? loadActiveWorkoutState() : null;
  if (!profile || !saved || saved.profileId !== profile.id || saved.finishedAt) { openClientTab("program"); return; }
  startActiveWorkout(profile.id,Boolean(saved.shortened),saved.assignmentId);
}

/* ---------- per-route scroll memory ----------
   Replaces the unconditional scrollTo(0,0) at navigation.js:69. Keyed by route, not view,
   so each coach module keeps its own place. In memory only: a reload re-renders from a cloud
   pull that lands seconds later, so a stored offset would be measured against the wrong page. */
function routeRememberScroll(view) {
  if (ROUTE_SCROLL_TOP_VIEWS.includes(view)) return;
  const key = routeForView(view,routeCoachCurrent()); if (!key) return;
  try { routeScrollMemory.set(key,Math.max(0,window.scrollY || 0)); } catch (_) {}
}
function routeRestoreScroll(view) {
  const key = ROUTE_SCROLL_TOP_VIEWS.includes(view) ? "" : routeForView(view,routeCoachCurrent());
  const saved = key ? Number(routeScrollMemory.get(key) || 0) : 0;
  if (!saved) { window.scrollTo(0,0); return; }
  // After the render, not before: renderClientAppView rebuilds innerHTML, so a synchronous
  // restore measures a document still at the old height. Clamped for a tab that shrank.
  const apply = () => {
    const doc = document.documentElement || {}, max = Math.max(0,(doc.scrollHeight || 0) - (window.innerHeight || 0));
    window.scrollTo(0,Math.min(saved,max));
  };
  if (typeof requestAnimationFrame === "function") requestAnimationFrame(apply); else apply();
}

/* ---------- history ---------- */
/* Back out of a running workout goes through the one exit that saves the set first. Today
   back closes the installed app mid-set; a naive replay would instead drop whatever is in
   the inputs, which is worse. */
function routeOnHistoryChange() {
  if (routeReplayDepth) return;
  const hash = routeCurrentHash();
  if (hash === routeWritten) return;
  if (currentView === "active-workout" && typeof leaveActiveWorkout === "function") { routeReplay(() => leaveActiveWorkout()); return; }
  const target = routeParse(hash);
  if (!target) { routeWriteHash(routeForCurrent(),"replace"); return; }
  routeReplay(() => routeApplyTarget(target));
}

/* The deep link is held until auth, branch and role have resolved - the session restore is
   asynchronous and paints the sign-in form meanwhile. routeAuthenticatedWorkspace is the
   single funnel for that moment, called from cloud-sync.js once the role is known. */
function routeApplyPending() {
  const target = routePending, first = !routeReady;
  routePending = null; routeReady = true;
  if (!first || !target) return false;
  const wanted = routeForView(target.view,target.destination);
  if (!wanted || wanted === routeWritten) return false;
  routeReplayDepth++;
  try { routeApplyTarget(target); } catch (error) { console.warn("FIT4LIFE deep link could not be opened",error); }
  finally { routeReplayDepth--; }
  // Pushed, not replaced: the role's own home is already the entry underneath, so the first
  // back press on a deep-linked load goes there instead of out of the app.
  routeWriteHash(routeForCurrent(),"push");
  return true;
}

const legacyShowBeforeRouter = window.show;
window.show = function routerShow(view) {
  routeRememberScroll(currentView);
  const result = legacyShowBeforeRouter.apply(this,arguments);
  routeSyncFromApp();
  return result;
};

const legacyRouteAuthenticatedWorkspaceBeforeRouter = window.routeAuthenticatedWorkspace;
function routeLegacyAuthenticatedWorkspace() { return legacyRouteAuthenticatedWorkspaceBeforeRouter.apply(null,arguments); }
window.routeAuthenticatedWorkspace = function routerRouteAuthenticatedWorkspace() {
  const result = legacyRouteAuthenticatedWorkspaceBeforeRouter.apply(this,arguments);
  routeApplyPending();
  return result;
};

/* A bare "/" or "#/" is not a deep link - it means "my home", which is what the default
   landing already resolves per role. */
if (typeof window.addEventListener === "function") {
  try { if (window.history && "scrollRestoration" in window.history) window.history.scrollRestoration = "manual"; } catch (_) {}
  routePending = routeCurrentHash() === "#/" ? null : routeParse(routeCurrentHash());
  window.addEventListener("popstate",routeOnHistoryChange);
  window.addEventListener("hashchange",routeOnHistoryChange);
}
