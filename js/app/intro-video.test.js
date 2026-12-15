/* Tests for the FIT 4 LIFE intro video.  Run:  node js/app/intro-video.test.js */
const fs = require("fs"), path = require("path"), vm = require("vm");
const R = path.resolve(__dirname, "..", "..") + path.sep;
const read = (file) => fs.readFileSync(R + file, "utf8");

let pass = 0, fail = 0;
const t = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want); ok ? pass++ : fail++;
  console.log((ok ? "  PASS  " : "  FAIL  ") + name.padEnd(56) + (ok ? "" : "\n         got " + JSON.stringify(got) + "\n        want " + JSON.stringify(want)));
};
function grabDeclared(source, name) {
  const start = source.indexOf("function " + name + "(");
  if (start < 0) throw new Error("not found: " + name);
  let depth = 0;
  for (let i = source.indexOf("{", start); i < source.length; i++) {
    if (source[i] === "{") depth++;
    else if (source[i] === "}") { depth--; if (!depth) return source.slice(start, i + 1); }
  }
  throw new Error("unbalanced: " + name);
}

function videoPage(options) {
  const opts = options || {};
  const byId = {}, bodyClasses = new Set();
  const classList = () => { const set = new Set(); return { add: (c) => set.add(c), remove: (c) => set.delete(c), contains: (c) => set.has(c) }; };
  const element = (id) => ({ id, classList: classList(), setAttribute() {}, focus() {}, pause() {}, textContent: "", currentTime: 5, onclick: null, onended: null, onkeydown: null });
  const document = {
    getElementById: (id) => byId[id] || null,
    createElement: () => {
      const el = element("");
      Object.defineProperty(el, "innerHTML", { set() { ["introVideoPlayer", "introVideoContinue", "introVideoCopy"].forEach((id) => { byId[id] = element(id); }); } });
      return el;
    },
    body: { appendChild: (el) => { byId[el.id] = el; }, classList: { add: (c) => bodyClasses.add(c), remove: (c) => bodyClasses.delete(c) } }
  };
  const storage = opts.brokenStorage
    ? { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } }
    : { _d: {}, getItem(k) { return this._d[k] || null; }, setItem(k, v) { this._d[k] = v; } };
  const ctx = { window: { fit4lifeCloudRole: opts.role || "client", fit4lifeCloudOrganizationSlug: opts.slug === undefined ? "fit-4-life" : opts.slug }, document, localStorage: storage, setTimeout: (fn) => fn(), JSON, Date, Set, Array };
  vm.createContext(ctx);
  vm.runInContext(read("js/app/intro-video.js") + "\n;this.api = { maybePlayIntroVideo, replayIntroVideo, introVideoSeen, introVideoOpen, introVideoForBranch };", ctx);
  return { api: ctx.api, byId, bodyClasses };
}

console.log("--- plays once, before the questionnaire ---");
let page = videoPage();
let done = 0;
t("a new client sees the intro first",                page.api.maybePlayIntroVideo({ id: "p1" }, () => done++), true);
t("a second call while it plays does not restart",    [page.api.maybePlayIntroVideo({ id: "p1" }, () => done++), page.byId.introVideoPlayer.currentTime], [true, 0]);
t("the page behind it does not scroll",               page.bodyClasses.has("intro-video-active"), true);
t("the button offers to skip",                        page.byId.introVideoContinue.textContent, "Skip intro");
page.byId.introVideoPlayer.onended();
t("after the video ends it says continue",            page.byId.introVideoContinue.textContent, "Continue to my questionnaire");
page.byId.introVideoContinue.onclick();
t("continuing opens the questionnaire exactly once",  done, 1);
t("the overlay closes and scrolling returns",         [page.api.introVideoOpen(), page.bodyClasses.has("intro-video-active")], [false, false]);
t("it is not shown again to that client",             page.api.maybePlayIntroVideo({ id: "p1" }, () => done++), false);
t("another client on this device still sees it",      page.api.maybePlayIntroVideo({ id: "p2" }, () => {}), true);

console.log("\n--- cannot trap anyone ---");
page = videoPage({ brokenStorage: true });
done = 0;
page.api.maybePlayIntroVideo({ id: "p1" }, () => done++);
page.byId.introVideoContinue.onclick();
t("blocked storage cannot loop the intro",            [done, page.api.maybePlayIntroVideo({ id: "p1" }, () => done++)], [1, false]);
page = videoPage();
done = 0;
page.api.maybePlayIntroVideo({ id: "p3" }, () => done++);
page.byId.introVideoOverlay.onkeydown({ key: "Escape" });
t("Escape skips it",                                  [done, page.api.introVideoOpen()], [1, false]);
page = videoPage({ role: "owner" });
t("owner preview never auto-plays it",                page.api.maybePlayIntroVideo({ id: "p1" }, () => {}), false);
console.log("--- FIT4LIFE only ---");
t("an Of Our Making client never gets it",            videoPage({ slug: "of-our-making" }).api.maybePlayIntroVideo({ id: "p9" }, () => {}), false);
t("nor a client whose branch is not known yet",       videoPage({ slug: "" }).api.maybePlayIntroVideo({ id: "p9" }, () => {}), false);
t("the replay card is hidden outside FIT4LIFE",       /introVideoForBranch === "function" && !introVideoForBranch\(\)\) return ""/.test(read("js/app/walkthrough.js")), true);
page = videoPage({ role: "trainer" });
t("trainers never get it",                            page.api.maybePlayIntroVideo({ id: "p1" }, () => {}), false);
page = videoPage();
t("a missing profile never gets it",                  page.api.maybePlayIntroVideo(null, () => {}), false);

console.log("\n--- replay from Tutorials ---");
page = videoPage();
page.api.replayIntroVideo();
t("the replay says close",                            page.byId.introVideoContinue.textContent, "Close");
page.byId.introVideoContinue.onclick();
t("replaying marks nothing",                          page.api.introVideoSeen("p1"), false);

console.log("\n--- wiring ---");
const consult = read("js/app/client-consultation.js");
const openBody = grabDeclared(consult, "openClientConsultation");
t("the hook runs before the questionnaire shows",     openBody.indexOf("maybePlayIntroVideo") > -1 && openBody.indexOf("maybePlayIntroVideo") < openBody.indexOf('show("client-consultation")'), true);
t("and only when the questionnaire is required",      /\(Boolean\(required\) \|\| !clientConsultationComplete\(profile\)\) && typeof maybePlayIntroVideo === "function"/.test(openBody), true);
const walk = read("js/app/walkthrough.js");
t("Tutorials offers the replay",                      /data-intro-video/.test(walk) && /replayIntroVideo\(\)/.test(walk), true);
t("the client walkthrough list is unchanged",         (walk.match(/id: *"client-[a-z-]+"/g) || []).length, 4);
const sw = read("sw.js");
t("the service worker leaves video alone",            /request\.headers\.has\("range"\)/.test(sw) && /mp4\|m4v\|webm\|mov/.test(sw), true);
t("the video is not in the offline download",         /media\//.test(sw.split("self.addEventListener")[0]), false);
const size = fs.statSync(R + "media/fit4life-intro.mp4").size;
t("the video fits a browser upload (under 25 MB)",    size > 1024 * 1024 && size < 25 * 1024 * 1024, true);
t("the poster image exists",                          fs.statSync(R + "media/fit4life-intro-poster.jpg").size > 1000, true);
const html = read("index.html");
t("the page loads the intro script",                  /<script src="js\/app\/intro-video\.js\?v=/.test(html), true);
const stamp = (sw.match(/const ASSET_VERSION = "([^"]+)"/) || [])[1];
t("every script uses the current version",            (html.match(/\?v=([^"]+)"/g) || []).every((m) => m.includes(stamp)), true);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
