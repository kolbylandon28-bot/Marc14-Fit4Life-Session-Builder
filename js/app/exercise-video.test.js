/* Demo videos open inside the app; only YouTube's privacy-mode host may be framed. */
const fs = require("fs"), path = require("path"), assert = require("assert"), vm = require("vm");
const root = path.join(__dirname, "../..");
const read = (p) => fs.readFileSync(path.join(root, p), "utf8");
let passed = 0, failed = 0;
const check = (n, f) => { try { f(); passed++; console.log("  PASS  " + n); } catch (e) { failed++; console.log("  FAIL  " + n + "\n          " + e.message); } };
const ctx = { URL, window: {}, document: {} }; vm.createContext(ctx);
vm.runInContext(read("js/app/exercise-video.js") + ";this.api={exerciseVideoId,exerciseVideoEmbedUrl};", ctx);
const { exerciseVideoId: id, exerciseVideoEmbedUrl: embed } = ctx.api;
check("watch links", () => assert.strictEqual(id("https://www.youtube.com/watch?v=9ccVxEvWtpA"), "9ccVxEvWtpA"));
check("shorts links", () => assert.strictEqual(id("https://www.youtube.com/shorts/bCxq4zMHpzs"), "bCxq4zMHpzs"));
check("youtu.be and mobile links", () => { assert.strictEqual(id("https://youtu.be/NwwDBARCGgo?si=x"), "NwwDBARCGgo"); assert.strictEqual(id("https://m.youtube.com/watch?v=NwwDBARCGgo"), "NwwDBARCGgo"); });
check("plain http and other sites are not embedded", () => { assert.strictEqual(id("http://www.youtube.com/watch?v=9ccVxEvWtpA"), ""); assert.strictEqual(id("https://vimeo.com/123"), ""); assert.strictEqual(id("https://evil.com/watch?v=9ccVxEvWtpA"), ""); });
check("a malformed id is refused", () => assert.strictEqual(id("https://www.youtube.com/watch?v=abc\"><x"), ""));
check("embeds use privacy mode and keep a start time", () => {
  assert.strictEqual(embed("https://youtu.be/NwwDBARCGgo?t=1m5s"), "https://www.youtube-nocookie.com/embed/NwwDBARCGgo?autoplay=1&playsinline=1&rel=0&start=65");
});
const lib = read("js/engine/exercise-library.js"), links = lib.match(/video: "[^"]+"/g) || [];
const bad = links.map((l) => l.slice(8, -1)).filter((u) => !id(u));
check("every library video link plays in the app (" + links.length + " links)", () => assert.deepStrictEqual(bad, []));
check("the live workout plays in its own tile, not a new tab or second window", () => {
  const app = read("js/app/program-app.js");
  assert.ok(/demo\.onclick = \(\) => playExerciseVideoInline\(demo, exercise\.video, exercise\.name\)/.test(app));
  assert.ok(!/window\.open\(exercise\.video/.test(app));
});
check("trainer session plan and library get a Video button", () => {
  assert.ok(/openExerciseVideo\(ex\.video, ex\.name\)/.test(read("js/app/rendering.js")));
  assert.ok(/playLibraryVideo\(/.test(read("js/app/program-app.js")));
});
check("security rule frames YouTube privacy mode and nothing else", () => {
  const csp = /"Content-Security-Policy",\s*"value": "([^"]+)"/.exec(read("vercel.json"))[1];
  assert.ok(/frame-src https:\/\/www\.youtube-nocookie\.com;/.test(csp)); assert.ok(/frame-ancestors 'none'/.test(csp));
});
check("script is loaded and cached offline", () => { assert.ok(/js\/app\/exercise-video\.js\?v=/.test(read("index.html"))); assert.ok(/\/js\/app\/exercise-video\.js\?v=/.test(read("sw.js"))); });
check("the tile shows the video's own thumbnail, and only YouTube's image host is allowed", () => {
  const thumb = vm.runInContext("exerciseVideoThumb('https://www.youtube.com/shorts/bCxq4zMHpzs')", ctx);
  assert.strictEqual(thumb, "https://i.ytimg.com/vi/bCxq4zMHpzs/hqdefault.jpg");
  assert.strictEqual(vm.runInContext("exerciseVideoThumb('https://vimeo.com/1')", ctx), "");
  const csp = /"Content-Security-Policy",\s*"value": "([^"]+)"/.exec(read("vercel.json"))[1];
  assert.ok(/img-src [^;]*https:\/\/i\.ytimg\.com;/.test(csp));
});
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
