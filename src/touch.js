// Noise Makers: on-screen touch controls (joystick, drag-to-look, action buttons).
// Feeds the same keys / pressed / cam objects that the keyboard and mouse use.
const { keys, pressed, cam, game, touch, pause, Sound } = window.__ctl;

const $ = (id) => document.getElementById(id);
const ui = $("touch-ui"), look = $("t-look"), stickZone = $("t-stick"), base = $("t-base"), knob = $("t-knob");
const R = 50;                                   // joystick travel in px

function setTouch(on) {
  touch.on = on;
  document.body.classList.toggle("touch", on);
  if (!on) { touch.fwd = touch.str = touch.mag = 0; keys.delete("KeyR"); }
}
setTouch(touch.on);
window.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" && !touch.on) setTouch(true); }, true);
window.addEventListener("keydown", (e) => { if (e.isTrusted && touch.on && /^(Key[WASDEFQRM]|Arrow|Shift)/.test(e.code)) setTouch(false); }, true);

// ---- joystick (floating: appears where the thumb lands inside the left zone)
let stickId = null, ox = 0, oy = 0;
function homeStick() { base.style.left = base.style.top = base.style.bottom = ""; base.classList.remove("active"); knob.style.left = knob.style.top = ""; }
function moveStick(e) {
  let dx = e.clientX - ox, dy = e.clientY - oy;
  const d = Math.hypot(dx, dy);
  if (d > R) { dx = (dx / d) * R; dy = (dy / d) * R; }
  const half = base.offsetWidth / 2;
  knob.style.left = half + dx + "px"; knob.style.top = half + dy + "px";
  const m = Math.min(1, d / R);
  if (m < 0.15) { touch.fwd = touch.str = touch.mag = 0; return; }
  const k = (m - 0.15) / 0.85;
  touch.mag = k;
  touch.str = (dx / (d || 1)) * k;           // right = +
  touch.fwd = (-dy / (d || 1)) * k;          // up = forward
}
stickZone.addEventListener("pointerdown", (e) => {
  if (stickId !== null) return;
  stickId = e.pointerId; stickZone.setPointerCapture(e.pointerId);
  ox = e.clientX; oy = e.clientY;
  base.style.left = ox + "px"; base.style.top = oy + "px"; base.style.bottom = "auto"; base.classList.add("active");
  Sound.unlock(); moveStick(e); e.preventDefault();
});
stickZone.addEventListener("pointermove", (e) => { if (e.pointerId === stickId) { moveStick(e); e.preventDefault(); } });
const endStick = (e) => { if (e.pointerId !== stickId) return; stickId = null; touch.fwd = touch.str = touch.mag = 0; homeStick(); };
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) stickZone.addEventListener(ev, endStick);

// ---- drag to look
let lookId = null, lx = 0, ly = 0;
look.addEventListener("pointerdown", (e) => {
  if (lookId !== null) return;
  lookId = e.pointerId; look.setPointerCapture(e.pointerId); lx = e.clientX; ly = e.clientY;
  Sound.unlock(); e.preventDefault();
});
look.addEventListener("pointermove", (e) => {
  if (e.pointerId !== lookId) return;
  cam.yaw -= (e.clientX - lx) * 0.0055;
  cam.pitch = Math.max(-0.45, Math.min(1.1, cam.pitch + (e.clientY - ly) * 0.0042));
  lx = e.clientX; ly = e.clientY; e.preventDefault();
});
const endLook = (e) => { if (e.pointerId === lookId) lookId = null; };
for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) look.addEventListener(ev, endLook);

// ---- buttons
function tapKey(id, code) {
  const el = $(id);
  el.addEventListener("pointerdown", (e) => { pressed.add(code); Sound.unlock(); e.preventDefault(); e.stopPropagation(); });
}
function holdKey(id, code) {
  const el = $(id); let pid = null;
  el.addEventListener("pointerdown", (e) => { if (pid !== null) return; pid = e.pointerId; el.setPointerCapture(pid); el.classList.add("held"); keys.add(code); pressed.add(code); Sound.unlock(); e.preventDefault(); e.stopPropagation(); });
  const up = (e) => { if (e.pointerId !== pid) return; pid = null; el.classList.remove("held"); keys.delete(code); };
  for (const ev of ["pointerup", "pointercancel", "lostpointercapture"]) el.addEventListener(ev, up);
}
tapKey("t-use", "KeyE"); tapKey("t-throw", "KeyF"); tapKey("t-shove", "KeyQ"); tapKey("t-shout", "KeyR");
holdKey("t-drum", "KeyR");
$("t-pause").addEventListener("pointerdown", (e) => { e.stopPropagation(); });
$("t-pause").addEventListener("click", (e) => { pause(); e.preventDefault(); e.stopPropagation(); });

// ---- keep the overlay in step with the game
const promptEl = $("prompt");
function sync() {
  const live = touch.on && game.running && !game.over && !game.paused && !!game.player;
  if (ui.classList.contains("live") !== live) {
    ui.classList.toggle("live", live);
    if (!live) { touch.fwd = touch.str = touch.mag = 0; keys.delete("KeyR"); stickId = lookId = null; homeStick(); }
  }
  if (live) {
    const p = promptEl.classList.contains("show") ? promptEl.textContent : "";
    $("t-use").classList.toggle("hot", /^USE/.test(p));
    $("t-shove").classList.toggle("hot", /^SHOVE/.test(p));
    $("t-drum").classList.toggle("hot", /^Hold DRUM/.test(p));
    $("t-throw").classList.toggle("hot", !!game.held && game.mode === "student");
    $("t-throw").classList.toggle("cool", !game.held);
    $("t-shout").classList.toggle("cool", game.mode === "teacher" && game.shoutCd > 0);
  }
  requestAnimationFrame(sync);
}
requestAnimationFrame(sync);

// ---- the page must never scroll, bounce or zoom under the controls
document.addEventListener("touchmove", (e) => { if (!e.target.closest(".screen")) e.preventDefault(); }, { passive: false });
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("contextmenu", (e) => e.preventDefault());
