// Noise Makers: on-screen touch controls (joystick, drag-to-look, action buttons).
// Feeds the same keys / pressed / cam objects that the keyboard and mouse use.
const { keys, pressed, cam, game, touch, pause, Sound, Mini } = window.__ctl;

const $ = (id) => document.getElementById(id);
const ui = $("touch-ui"), look = $("t-look"), stickZone = $("t-stick"), base = $("t-base"), knob = $("t-knob");
const R = 50;                                   // joystick travel in px

function setTouch(on) {
  touch.on = on;
  document.body.classList.toggle("touch", on);
  if (!on) { touch.fwd = touch.str = touch.mag = 0; keys.delete("KeyR"); keys.delete("KeyF"); }
}
setTouch(touch.on);

// ---- controllers (pad.js): both sticks, buttons, menus and pause, fed into the same objects as everything else
const HELP = $("help").innerHTML, held = new Set();
const hold = (code, down) => { if (down && !held.has(code)) { held.add(code); keys.add(code); } else if (!down && held.delete(code)) keys.delete(code); };
const drop = () => { for (const k of [...held]) hold(k, false); touch.fwd = touch.str = touch.mag = 0; };
const shown = (id) => !$(id).classList.contains("hidden");
const { resume } = window.__ctl;
Pad.init({
  menu: () => (shown("pause") ? $("pause") : shown("end") ? $("end") : shown("menu") ? $("menu") : null),
  first: ["#resume", "#again", "#play-student"],
  onback() { if (shown("pause")) resume(); },
  onstart(root) { if (shown("pause")) resume(); else Pad.nav.go(root); },
  onlost() { drop(); pause(); if (!Pad.list.length && matchMedia("(pointer: coarse)").matches) setTouch(true); },
  onpanel(open) { if (open) { drop(); pause(); } },
  onmode(on) {
    drop();
    if (on) { setTouch(false); Sound.unlock(); }
    const n = Pad.name;
    $("help").innerHTML = on ? `Left stick move (push fully to run) · Right stick look · ${n(0)} interact · <span class="student-only">Hold ${n(2)} aim, let go to throw · ${n(5)} mini game · ${n(1)} shove · Hold ${n(3)} drum</span><span class="teacher-only">${n(3)} shout "Silence!"</span> · ${n(9)} pause` : HELP;
  },
  rows: [["Move (push fully to run)", "Left stick", "WASD, Shift to run"], ["Look around", "Right stick", "Mouse or arrow keys"], ["Pick up, sit, grab, throw out", "{0}", "E"], ["Student: throw (hold to aim, let go)", "{2} or {7}", "Click or F"], ["Student: Desk Band (sitting) or dance (at a desk)", "{5}", "G"], ["Student: shove", "{1}", "Q"],
    ["Student: drum. Teacher: shout", "{3} (hold to drum)", "R (hold to drum)"], ["Carried by a teacher: make the class noisy", "Tap {3}", "Tap R"], ["Swap camera shoulder", "{4}", "C"], ["Zoom camera", "D-pad up / down", "Mouse wheel"], ["Sound on or off", "{11}", "M"], ["Pause", "{9}", "Esc"], ["This list", "{8}", "F2"]],
  frame(list, dt, root) {
    if (!list.length) return;
    if (root || !game.running || game.over || game.paused) { if (held.size || (Pad.active && touch.mag)) drop(); return; }
    let lx = 0, ly = 0, rx = 0, ry = 0, run = false, act = false;
    const hit = (i) => list.some((p) => p.hit[i]), on = (i) => list.some((p) => p.held[i]);
    for (const p of list) { lx += p.lx + (p.held[15] ? 1 : 0) - (p.held[14] ? 1 : 0); ly += p.ly; rx += p.rx; ry += p.ry; run = run || p.held[10] || p.held[6]; act = act || p.held[3]; }
    if (hit(9)) { drop(); pause(); return; }
    if (Pad.active) {
      const m = Math.min(1, Math.hypot(lx, ly));
      touch.str = lx; touch.fwd = -ly; touch.mag = m > 0.05 ? m : 0;
      cam.yaw -= Math.sign(rx) * Math.pow(Math.min(1, Math.abs(rx)), 1.6) * 3.1 * dt;
      cam.pitch = Math.max(-0.45, Math.min(1.1, cam.pitch + Math.sign(ry) * Math.pow(Math.min(1, Math.abs(ry)), 1.6) * 1.9 * dt));
      const z = (on(13) ? 1 : 0) - (on(12) ? 1 : 0);
      if (z) cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.zoom + z * 3 * dt));
    }
    hold("KeyR", act); hold("KeyF", on(2) || on(7)); hold("ShiftLeft", run);
    if (hit(0)) pressed.add("KeyE");
    if (hit(2) || hit(7)) pressed.add("KeyF");
    if (hit(1)) pressed.add("KeyQ");
    if (hit(3)) pressed.add("KeyR");
    if (hit(5)) pressed.add("KeyG");
    if (hit(4)) pressed.add("KeyC");
    if (hit(11)) pressed.add("KeyM");
  },
});
window.addEventListener("pointerdown", (e) => { if (e.pointerType === "touch" && !touch.on) setTouch(true); }, true);
window.addEventListener("keydown", (e) => { if (e.isTrusted && touch.on && /^(Key[WASDEFGQRM]|Arrow|Shift)/.test(e.code)) setTouch(false); }, true);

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
tapKey("t-use", "KeyE"); tapKey("t-shove", "KeyQ"); tapKey("t-shout", "KeyR");
holdKey("t-drum", "KeyR"); tapKey("t-game", "KeyG");
// THROW: hold and slide the same thumb to aim, let go to throw
holdKey("t-throw", "KeyF");
let ax = 0, ay = 0;
$("t-throw").addEventListener("pointerdown", (e) => { ax = e.clientX; ay = e.clientY; });
$("t-throw").addEventListener("pointermove", (e) => {
  if (!keys.has("KeyF")) return;
  cam.yaw -= (e.clientX - ax) * 0.0035;
  cam.pitch = Math.max(-0.45, Math.min(1.1, cam.pitch + (e.clientY - ay) * 0.0022));
  ax = e.clientX; ay = e.clientY; e.preventDefault();
});
$("t-pause").addEventListener("pointerdown", (e) => { e.stopPropagation(); });
$("t-pause").addEventListener("click", (e) => { pause(); e.preventDefault(); e.stopPropagation(); });

// ---- keep the overlay in step with the game
const promptEl = $("prompt");
let drumText = "";
function sync() {
  const live = touch.on && game.running && !game.over && !game.paused && !!game.player;
  if (ui.classList.contains("live") !== live) {
    ui.classList.toggle("live", live);
    if (!live) { touch.fwd = touch.str = touch.mag = 0; keys.delete("KeyR"); keys.delete("KeyF"); stickId = lookId = null; homeStick(); }
  }
  if (live) {
    const p = promptEl.classList.contains("show") ? promptEl.textContent : "";
    $("t-use").classList.toggle("hot", /^USE/.test(p));
    $("t-shove").classList.toggle("hot", /^SHOVE/.test(p));
    const carried = game.player.pose === "carried" && game.mode === "student";
    const playing = Mini.playing, band = playing === "band", offer = game.mode === "student" && !carried ? Mini.offer(game.player) : null;
    // The drum button becomes SHOUT! while a teacher carries you, and TAP! in the Desk Band
    const drum = carried ? (game.noEscape ? "NO<br>ESCAPE" : "SHOUT!") : band ? "TAP!" : "DRUM<br>(hold)";
    if (drum !== drumText) $("t-drum").innerHTML = drumText = drum;
    $("t-drum").classList.toggle("hot", (carried && !game.noEscape) || /^Hold DRUM/.test(p));
    $("t-drum").classList.toggle("big", band);
    $("t-throw").classList.toggle("hot", !!game.held && game.mode === "student");
    $("t-throw").classList.toggle("cool", !game.held && game.player.pose !== "sit");
    $("t-throw").textContent = game.held || game.player.pose !== "sit" ? "THROW" : "PAPER";
    $("t-shove").textContent = Mini.aim ? "CANCEL" : "SHOVE";
    const label = band ? "STOP" : playing ? "HOP DOWN" : offer === "dance" ? "DANCE" : "BAND";
    if ($("t-game").textContent !== label) $("t-game").textContent = label;
    $("t-game").classList.toggle("gone", !playing && !offer);
    $("t-game").classList.toggle("hot", playing === "dance");
    ui.classList.toggle("playing", !!playing);
    $("t-drum").classList.toggle("gone", playing === "dance");
    $("t-shout").classList.toggle("cool", game.mode === "teacher" && game.shoutCd > 0);
  }
  requestAnimationFrame(sync);
}
requestAnimationFrame(sync);

// ---- the page must never scroll, bounce or zoom under the controls
document.addEventListener("touchmove", (e) => { if (!e.target.closest(".screen")) e.preventDefault(); }, { passive: false });
document.addEventListener("gesturestart", (e) => e.preventDefault());
document.addEventListener("contextmenu", (e) => e.preventDefault());
