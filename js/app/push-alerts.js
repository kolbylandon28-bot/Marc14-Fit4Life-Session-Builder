/* Message alerts. A device signs up with the browser's push address only (no email, no phone).
   The alert says "New message" and nothing else; the message stays in the app. */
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
    const saved = typeof window.fit4lifeCloudSavePushEndpoint === "function" && await window.fit4lifeCloudSavePushEndpoint(sub.endpoint);
    if (!saved) throw new Error("Sign in first, then turn alerts on.");
    if (typeof showToast === "function") showToast("Message alerts are on for this device");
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
    if (typeof showToast === "function") showToast("Message alerts are off for this device");
  } catch (_) {
    if (typeof showToast === "function") showToast("Alerts could not be turned off");
  } finally { refreshPushAlertsCards(); }
}
function pushAlertsCardHtml() {
  return '<div class="push-alerts" data-push-alerts-card><b>Message alerts</b><p>Checking this device…</p></div>';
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
      text = "On for this device. The alert only says “New message”; the message stays in the app.";
      button = '<button type="button" class="small-btn" onclick="disablePushAlerts()">Turn off</button>';
    } else {
      text = "Get a phone or computer alert when you have a new message. Nothing is collected but this device's alert address.";
      button = '<button type="button" class="small-btn primary" onclick="enablePushAlerts()">Turn on message alerts</button>';
    }
  }
  cards.forEach((card) => { card.innerHTML = "<b>Message alerts</b><p>" + text + "</p>" + (button ? '<div class="tool-actions">' + button + "</div>" : ""); });
}
/* After a message is saved: push it to the cloud, then ask the server to alert the other side. */
async function notifyMessageSent(profileId, messageId) {
  try {
    if (!profileId || !messageId || typeof window.fit4lifeCloudAccessToken !== "function") return false;
    if (typeof window.fit4lifeCloudFlushActivity === "function") await window.fit4lifeCloudFlushActivity();
    const token = await window.fit4lifeCloudAccessToken(); if (!token) return false;
    const res = await fetch("/api/notify-message", {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ profileId, messageId, organizationId: window.fit4lifeCloudOrganizationId || "" }),
    });
    return res.ok;
  } catch (_) { return false; }
}
