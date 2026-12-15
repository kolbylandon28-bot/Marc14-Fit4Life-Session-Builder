/* Client Coach tab shows how many trainer messages are new.
   Run:  node js/app/message-badge.test.js */
const fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.join(__dirname, "../..");
const app = fs.readFileSync(path.join(root, "js/app/program-app.js"), "utf8");
const grab = (name) => app.match(new RegExp("function " + name + "\\([\\s\\S]*?\\n}"))[0];
let passed = 0, failed = 0;
const check = (n, f) => { try { f(); passed++; console.log("  PASS  " + n); } catch (e) { failed++; console.log("  FAIL  " + n + "\n          " + e.message); } };
const store = {}, messages = [];
const localStorage = { getItem: (k) => store[k] || null, setItem: (k, v) => { store[k] = v; } };
const api = new Function("localStorage", "messages",
  'const MESSAGE_READS_KEY = "fit4life_message_reads_v1";\n'
  + "function messageSenderRole(message) { return message.senderRole || (message.from === 'coach' ? 'trainer' : 'client'); }\n"
  + "function loadClientMessages(id) { return messages.filter((m) => m.profileId === id).sort((a,b) => String(b.createdAt).localeCompare(String(a.createdAt))); }\n"
  + ["messageReadMarks", "markClientMessagesRead", "clientUnreadMessageCount"].map(grab).join("\n")
  + "; return { markClientMessagesRead, clientUnreadMessageCount };")(localStorage, messages);
const p = { id: "p1" };
const msg = (role, at) => messages.push({ profileId: "p1", senderRole: role, createdAt: at });
msg("client", "2026-12-10T10:00:00Z"); msg("trainer", "2026-12-09T10:00:00Z");
check("an answered thread shows nothing on first launch", () => assert.strictEqual(api.clientUnreadMessageCount(p), 0));
msg("trainer", "2026-12-11T10:00:00Z"); msg("owner", "2026-12-12T10:00:00Z");
check("trainer and owner replies after the client's last message count", () => assert.strictEqual(api.clientUnreadMessageCount(p), 2));
check("opening Coach clears it", () => { api.markClientMessagesRead("p1"); assert.strictEqual(api.clientUnreadMessageCount(p), 0); });
check("a new reply counts again", () => { msg("trainer", "2999-01-01T00:00:00Z"); assert.strictEqual(api.clientUnreadMessageCount(p), 1); });
check("the client's own messages never count", () => { msg("client", "2999-01-02T00:00:00Z"); assert.strictEqual(api.clientUnreadMessageCount(p), 1); });
check("another client's messages never count", () => assert.strictEqual(api.clientUnreadMessageCount({ id: "p2" }), 0));
const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
check("the Coach tab carries the badge", () => assert.ok(/data-client-tab="coach"[^>]*>[^<]*<span class="nav-icon">●<\/span>Coach<span class="client-nav-badge" data-client-message-badge/.test(html)));
check("every client view refreshes it, including after a sync", () => assert.ok(/renderClientMore\(profile\);\n  syncClientMessageBadge\(profile\);/.test(app)));
console.log("\n" + passed + " passed, " + failed + " failed");
process.exit(failed ? 1 : 0);
