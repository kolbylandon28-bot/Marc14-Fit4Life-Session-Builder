/* Exercise demo videos play over the page instead of leaving the app.
   YouTube links embed via youtube-nocookie (privacy mode); anything else opens as before. */
function exerciseVideoId(url) {
  let parsed; try { parsed = new URL(String(url || "")); } catch (_) { return ""; }
  if (parsed.protocol !== "https:") return "";
  const host = parsed.hostname.replace(/^(www\.|m\.)/, "");
  let id = "";
  if (host === "youtu.be") id = parsed.pathname.slice(1).split("/")[0];
  else if (host === "youtube.com" || host === "youtube-nocookie.com") {
    if (parsed.pathname === "/watch") id = parsed.searchParams.get("v") || "";
    else { const m = /^\/(shorts|embed|live)\/([^/?#]+)/.exec(parsed.pathname); if (m) id = m[2]; }
  }
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : "";
}
function exerciseVideoStart(url) {
  let parsed; try { parsed = new URL(String(url || "")); } catch (_) { return 0; }
  const t = parsed.searchParams.get("t") || parsed.searchParams.get("start") || "";
  const m = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+)s?)?$/.exec(t);
  return m ? (Number(m[1] || 0) * 3600 + Number(m[2] || 0) * 60 + Number(m[3] || 0)) : 0;
}
function exerciseVideoEmbedUrl(url) {
  const id = exerciseVideoId(url); if (!id) return "";
  const start = exerciseVideoStart(url);
  return "https://www.youtube-nocookie.com/embed/" + id + "?autoplay=1&playsinline=1&rel=0" + (start ? "&start=" + start : "");
}
function exerciseVideoThumb(url) {
  const id = exerciseVideoId(url); return id ? "https://i.ytimg.com/vi/" + id + "/hqdefault.jpg" : "";
}
// The live workout plays in its own tile; no second window.
function playExerciseVideoInline(holder, url, name) {
  const embed = exerciseVideoEmbedUrl(url);
  if (!embed || !holder) return openExerciseVideo(url, name);
  const label = name ? escapeHtml(name) : "Demonstration";
  holder.innerHTML = '<iframe title="' + label + ' video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe>';
  holder.querySelector("iframe").src = embed;
  holder.classList.add("is-playing"); holder.removeAttribute("role"); holder.removeAttribute("tabindex");
  holder.onclick = null; holder.onkeydown = null;
  return true;
}
function closeExerciseVideo() {
  const overlay = document.getElementById("exerciseVideoOverlay"); if (!overlay) return;
  const frame = overlay.querySelector("iframe"); if (frame) frame.src = "about:blank";
  overlay.remove(); document.removeEventListener("keydown", exerciseVideoKeydown);
  if (exerciseVideoReturnFocus && typeof exerciseVideoReturnFocus.focus === "function") exerciseVideoReturnFocus.focus();
  exerciseVideoReturnFocus = null;
}
let exerciseVideoReturnFocus = null;
function exerciseVideoKeydown(event) { if (event.key === "Escape") closeExerciseVideo(); }
function openExerciseVideo(url, name) {
  const embed = exerciseVideoEmbedUrl(url);
  if (!embed) {
    if (/^https:\/\//i.test(String(url || ""))) window.open(url, "_blank", "noopener,noreferrer");
    return false;
  }
  closeExerciseVideo();
  exerciseVideoReturnFocus = document.activeElement;
  const overlay = document.createElement("div");
  overlay.id = "exerciseVideoOverlay"; overlay.className = "exercise-video-overlay";
  overlay.setAttribute("role", "dialog"); overlay.setAttribute("aria-modal", "true");
  overlay.setAttribute("aria-label", "Demonstration video" + (name ? " for " + name : ""));
  const label = name ? escapeHtml(name) : "Demonstration";
  overlay.innerHTML = '<div class="exercise-video-box"><div class="exercise-video-head"><b>' + label + '</b>'
    + '<button type="button" class="small-btn exercise-video-close">Close</button></div>'
    + '<div class="exercise-video-frame"><iframe title="' + label + ' video" allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowfullscreen referrerpolicy="strict-origin-when-cross-origin"></iframe></div></div>';
  overlay.querySelector("iframe").src = embed;
  overlay.querySelector(".exercise-video-close").onclick = closeExerciseVideo;
  overlay.onclick = (event) => { if (event.target === overlay) closeExerciseVideo(); };
  document.body.appendChild(overlay);
  document.addEventListener("keydown", exerciseVideoKeydown);
  overlay.querySelector(".exercise-video-close").focus();
  return true;
}
