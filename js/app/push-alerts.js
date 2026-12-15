/* Alerts. A device signs up with the browser's push address and lock keys only (no email, no phone).
   Alerts name what happened ("New check-in"), never who or what was said. */
function pushAlertsSupported() {
  return typeof navigator !== "undefined" && "serviceWorker" in navigator
    && typeof window !== "undefined" && "PushManager" in window && "Notification" in window;
}
function pushAlertsNeedHomeScreen() {
  const ios = /iphone|ipad|ipod/i.test(navigator.userAgent || "") || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = window.matchMedia && window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true;
  return ios && !standalone;
}
function pushKeyBytes(base64url) {
  const pad = "=".repeat((4 - base64url.length % 4) % 4);
  const raw = atob((base64url + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}
async function currentPushSubscription() {
  if (!pushAlertsSupported()) return null;
  const reg = await navigator.serviceWorker.ready;
  return reg.pushManager.getSubscription();
}
function pushSubscriptionKeys(sub) {
  const json = sub && typeof sub.toJSON === "function" ? sub.toJSON() : {};
  return json.keys || {};
}
let pushKeysResaved = false;
async function enablePushAlerts() {
  if (!pushAlertsSupported()) return false;
  const permission = await Notification.requestPermission();
  if (permission !== "granted") { refreshPushAlertsCards(); return false; }
  try {
    const config = await fetch("/api/push-config", { cache: "no-store" }).then((r) => r.json());
    if (!config || !config.publicKey) throw new Error("Alerts are not set up on the server yet.");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.getSubscription()
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(config.publicKey) });
    const saved = typeof window.fit4lifeCloudSavePushEndpoint === "function" && await window.fit4lifeCloudSavePushEndpoint(sub.endpoint, pushSubscriptionKeys(sub));
    if (!saved) throw new Error("Sign in first, then turn alerts on.");
    if (typeof showToast === "function") showToast("Alerts are on for this device");
    return true;
  } catch (error) {
    if (typeof showToast === "function") showToast(error && error.message || "Alerts could not be turned on");
    return false;
  } finally { refreshPushAlertsCards(); }
}
async function disablePushAlerts() {
  try {
    const sub = await currentPushSubscription();
    if (sub) {
      if (typeof window.fit4lifeCloudDropPushEndpoint === "function") await window.fit4lifeCloudDropPushEndpoint(sub.endpoint);
      await sub.unsubscribe();
    }
    if (typeof showToast === "function") showToast("Alerts are off for this device");
  } catch (_) {
    if (typeof showToast === "function") showToast("Alerts could not be turned off");
  } finally { refreshPushAlertsCards(); }
}
function pushAlertsCardHtml() {
  return '<div class="push-alerts" data-push-alerts-card><b>Alerts</b><p>Checking this device…</p></div>';
}
async function refreshPushAlertsCards() {
  const cards = document.querySelectorAll("[data-push-alerts-card]");
  if (!cards.length) return;
  let text = "", button = "";
  if (!pushAlertsSupported()) {
    text = pushAlertsNeedHomeScreen()
      ? "On iPhone: tap Share, then Add to Home Screen. Open the app from your Home Screen and turn alerts on there."
      : "This browser can't show alerts.";
  } else if (Notification.permission === "denied") {
    text = "Alerts are blocked in this browser's settings for this site.";
  } else {
    let sub = null; try { sub = await currentPushSubscription(); } catch (_) {}
    if (sub && Notification.permission === "granted") {
      // Devices that turned alerts on before alert text existed: save their keys once.
      if (!pushKeysResaved && typeof window.fit4lifeCloudSavePushEndpoint === "function") { pushKeysResaved = true; window.fit4lifeCloudSavePushEndpoint(sub.endpoint, pushSubscriptionKeys(sub)).catch(() => {}); }
      text = "On for this device. Alerts say what happened, like “New message” or “Pain reported”, never who or what was said.";
      button = '<button type="button" class="small-btn" onclick="disablePushAlerts()">Turn off</button>';
    } else {
      text = "Get a phone or computer alert for new messages and other updates from your " + (typeof cloudRoleForAlerts === "function" && cloudRoleForAlerts() === "client" ? "trainer" : "clients") + ". Nothing is collected but this device's alert address.";
      button = '<button type="button" class="small-btn primary" onclick="enablePushAlerts()">Turn on alerts</button>';
    }
  }
  cards.forEach((card) => { card.innerHTML = "<b>Alerts</b><p>" + text + "</p>" + (button ? '<div class="tool-actions">' + button + "</div>" : ""); });
}
function cloudRoleForAlerts() { return String(window.fit4lifeCloudRole || ""); }
/* After something is saved: push it to the cloud, then ask the server to alert the other side.
   kind: message | checkin | pain | request | assignment */
async function notifyEvent(kind, profileId, itemId, trainerHint) {
  try {
    if (!profileId || !itemId || typeof window.fit4lifeCloudAccessToken !== "function" || !window.fit4lifeCloudOrganizationId) return false;
    if (typeof window.fit4lifeCloudFlushActivity === "function") await window.fit4lifeCloudFlushActivity(kind === "assignment" ? "plan" : "activity");
    const token = await window.fit4lifeCloudAccessToken(); if (!token) return false;
    const res = await fetch("/api/notify-message", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ kind, profileId, itemId, trainerHint: trainerHint || "", organizationId: window.fit4lifeCloudOrganizationId }),
    });
    return res.ok;
  } catch (_) { return false; }
}
function notifyFinishedAssignments(before, after) {
  const was = {}; (before || []).forEach((a) => { if (a && a.id) was[a.id] = a.status; });
  const first = {};
  (after || []).forEach((a) => {
    if (!a || !a.id || a.status !== "completed" || was[a.id] === "completed" || !a.profileId || first[a.profileId]) return;
    first[a.profileId] = a;
  });
  Object.keys(first).slice(0, 3).forEach((profileId) => { const profile = typeof loadProfiles === "function" ? loadProfiles().find((p) => p.id === profileId) : null;
    notifyEvent("finished", profileId, first[profileId].id, profile && profile.assignedTrainerId || ""); });
}
function notifyMessageSent(profileId, messageId) { return notifyEvent("message", profileId, messageId); }
/* New workouts (trainer saves) and finished workouts (client saves): one alert per client per save. */
function notifyNewAssignments(before, after) {
  const role = cloudRoleForAlerts();
  if (role === "client") return notifyFinishedAssignments(before, after);
  if (role !== "owner" && role !== "trainer") return;
  const seen = new Set((before || []).map((a) => a && a.id));
  const cutoff = Date.now() - 60 * 60 * 1000, first = {};
  (after || []).forEach((a) => {
    if (!a || !a.id || seen.has(a.id) || a.status !== "assigned" || !a.profileId || first[a.profileId]) return;
    const at = Date.parse(a.assignedAt || a.createdAt || ""); if (!(at > cutoff)) return;
    first[a.profileId] = a.id;
  });
  Object.keys(first).slice(0, 10).forEach((profileId) => { notifyEvent("assignment", profileId, first[profileId]); });
}
