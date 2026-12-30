// Noise Makers: a students-vs-teachers chaos game set in an African day school.
// Solo version: you play one side, the computer plays everyone else.
import * as THREE from "three";
import { buildWorld, addLights, CLASSES, ROOMS, zoneOf, DETENTION, FLOOR2, PATROL } from "./world.js";
import { Character, randomStudentLook, prefectLook, teacherLook } from "./character.js";
import { REACH, StudentBrain, TeacherBrain, LINES } from "./ai.js";
import { CAST, troubleCast, RivalBrain, HiderBrain, PartnerBrain, talkLine } from "./rivals.js";
import { PREFECTS, PrefectBrain, prefectMark } from "./prefect.js";
import { dist2d } from "./nav.js";
import { propMesh, updateDetail } from "./models.js";
import * as Sound from "./audio.js";
import { FollowCamera } from "./camera.js";

const { Feel } = window; // screen effects setting and best scores (feel.js)
import { createMinigames } from "./minigames.js";

const PERIOD = 240; // seconds in one lesson period
const NPC_COUNT = 30;
const MAX_STRIKES = 3;
const CATCH_GOAL = 6; // troublemakers you must catch, as a teacher, to restore order
// At least half of every class, and never fewer than three. The +1 leaves room for one more well-behaved student.
const troubleIn = (classSize) => Math.min(classSize, Math.max(3, Math.ceil((classSize + 1) / 2)));
const TROUBLE_WEIGHT = 0.45;
const RIVALS = 3; // AI players competing with you when you play a student

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const $ = (id) => document.getElementById(id);

// ---------------------------------------------------------------- renderer
const canvas = $("view");
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
// Phones and tablets: lighter pixel ratio so the 3D school stays smooth.
const COARSE = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
const touch = { on: COARSE, fwd: 0, str: 0, mag: 0 };   // filled by touch.js (joystick)
renderer.setPixelRatio(Math.min(window.devicePixelRatio, COARSE ? 1.5 : 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(62, 1, 0.05, 190);
function resize() {
  const w = Math.max(1, window.innerWidth), h = Math.max(1, window.innerHeight);
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  // Tall (portrait) screens would otherwise see a narrow slice of the room, so widen the vertical FOV.
  camera.fov = camera.aspect >= 1.2 ? 62 : Math.min(88, (2 * Math.atan(Math.tan((62 * Math.PI) / 360) * 1.25 / camera.aspect) * 180) / Math.PI);
  camera.updateProjectionMatrix();
}
window.addEventListener("resize", resize);
window.addEventListener("orientationchange", () => { resize(); setTimeout(resize, 200); setTimeout(resize, 600); });
if (window.visualViewport) window.visualViewport.addEventListener("resize", resize);
resize();

const sunlight = addLights(scene);
const W = buildWorld(scene);
const world = W.w2;

// ---------------------------------------------------------------- items you can throw
const ITEM_MODELS = { paper: "itemPaper", chalk: "itemChalk", eraser: "itemEraser" };
function itemMesh(kind) {
  const m = propMesh(ITEM_MODELS[kind], { receive: false });
  if (kind === "chalk") m.rotation.z = Math.PI / 2;
  return m;
}
const items = W.itemSpots.map((s) => {
  const kind = s.kind || pick(["paper", "paper", "eraser"]);
  const mesh = itemMesh(kind);
  mesh.position.set(s.x, s.y, s.z);
  scene.add(mesh);
  return { ...s, kind, mesh, available: true, respawn: 0 };
});

// ---------------------------------------------------------------- game state
const game = {
  get timeLeft() { return PERIOD - game.elapsed; },
  world,
  seats: W.seats,
  // Students only sit in their own class
  freeSeats: (ch) => W.seats.filter((s) => !s.occupant && !s.reserved && s.no === ch.look.classNo),
  hangouts: W.hangouts,
  items,
  rivals: [],
  events: [],
  noises: [],
  now: 0,
  elapsed: 0,
  mode: null,
  player: null,
  students: [],
  teachers: [],
  chars: [],
  projectiles: [],
  running: false,
  paused: false,
  score: 0,
  combo: 0,
  comboT: 0,
  loose: 0,      // points you have earned but not banked: sit still at a desk to keep them
  calmT: 0,      // how long you have been sitting innocently, on the way to banking
  strikes: 0,
  chaos: 0,
  caughtCount: 0,
  calmUntil: 0,
  shoutCd: 0,
  grabCd: 0,
  playerCaughtBy: null,
  playerCarrying: null,
  held: null,
  escape: 0,       // class noise while a teacher carries you, 0 to 1; at 1 the teacher drops you
  escapes: 0,
  noEscape: false, // seen throwing at a teacher: the class can't get you out of this carry
  rowdy: 0,        // how wild the class is when you play a student, 0 to 100; at 100 a riot starts
  riot: 0,         // seconds of riot left
  riots: 0,        // riots so far: each one makes the next harder to start
  streak: 0,       // baskets in a row
  unseenUntil: 0,  // no teacher was looking when you last threw or shoved, so turning round after it proves nothing
  graceUntil: 0,   // teachers ignore you for a moment after an escape
  stats: {},

  say(ch, text, dur = 1.6) {
    bubbleFor(ch, text, dur, ch.isTeacher);
    ch.talkT = Math.min(dur, 1.4);
  },
  banner(text, sub, t) { banner(text, sub, t); },
  noise(actor, x, z, loud = 1) {
    game.noises.push({ actor, x, z, y: actor.y, loud, t: game.now });
  },
  chaosEvent(actor, x, z, kind) {
    game.events.push({ actor, x, z, y: actor.y, kind, t: game.now });
  },
  addChaos(n) {
    if (game.mode === "teacher") game.chaos = Math.min(100, game.chaos + n);
  },
  // One act by a hidden troublemaker. There are many of them, so each act counts for less.
  trouble(n) {
    game.addChaos(n * TROUBLE_WEIGHT);
  },
  chaosNearby(x, z, self = game.player, y = self.y) {
    for (let i = game.events.length - 1; i >= 0; i--) {
      const e = game.events[i];
      if (game.now - e.t > 3.5) break;
      if (e.actor !== self && dist2d(x, z, e.x, e.z, y, e.y) < 7) return true;
    }
    return false;
  },
  nearDesk(x, z, y = FLOOR2) {
    return W.deskTops.some((d) => dist2d(x, z, d.x, d.z, y, d.y) < 1.25);
  },
  playerFree() {
    const p = game.player;
    return p && !game.playerCaughtBy && p.pose !== "carried" && p.pose !== "flying" && p.pose !== "dazed";
  },
  playerActing() {
    return game.player.actingUntil > game.now;
  },
  // How fast a teacher's suspicion of the player grows, on top of the usual rules in ai.js
  watchRate(rate, watching, teacher) {
    if (watching && !rate && Mini.aim) rate = 0.3; // an arm in the air looks bad
    if (Mini.playing === "dance") rate = Math.min(rate, 1.4); // time to hop down, if you are quick
    if (game.riot > 0) rate *= 0.45; // too much going on
    return rate * (1 + 0.2 * teacher.anger);
  },
  playerRunning() {
    return game.player.running;
  },
  // In teacher mode: can the player (the teacher) see this character on screen?
  playerSees(c) {
    const p = game.player;
    const d = dist2d(p.x, p.z, c.x, c.z, p.y, c.y);
    if (d > 18) return false;
    const a = Math.atan2(c.x - p.x, c.z - p.z);
    let diff = a - cam.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 0.8 && d > 2) return false;
    return !world.sightBlocked(p.x, p.z, c.x, c.z, p.y, c.y);
  },
  shove(actor, victim) {
    actor.play("shove", 0.4);
    Sound.play("shove");
    if (actor === game.player) { Sound.play("knock"); Feel.kick(0, -1, 0.07); }
    const a = Math.atan2(victim.x - actor.x, victim.z - actor.z);
    world.slide(victim, Math.sin(a) * 0.7, Math.cos(a) * 0.7, victim.radius);
    const bonus = victim.brain && victim.brain.onHit ? victim.brain.onHit("shove", actor) : null;
    if (victim.brain && victim.brain.rival) victim.brain.wronged(actor);
    if (victim === game.player && !victim.seat) victim.play("stumble", 0.4);
    game.chaosEvent(actor, victim.x, victim.z, "shove");
    game.noise(actor, victim.x, victim.z, 0.6);
    if (actor.brain && actor.brain.troublemaker) game.trouble(3);
    return bonus; // extra points for annoying a prefect
  },
  npcThrow(actor, victim) {
    actor.play("throw", 0.5);
    const from = handPos(actor);
    const to = new THREE.Vector3(victim.x, victim.y + 0.9, victim.z);
    const d = from.distanceTo(to);
    const t = Math.max(0.3, d / 9);
    const vel = new THREE.Vector3((to.x - from.x) / t, (to.y - from.y) / t + 4.9 * t, (to.z - from.z) / t);
    spawnProjectile(actor, "paper", from, vel);
  },
  // ---- AI players (rivals.js)
  chat(who, text, silent) { chatLine(who.name, who.color, text); if (who.ch && !silent) game.say(who.ch, text, 2); },
  popAt(ch, text, color) { if (dist2d(ch.x, ch.z, game.player.x, game.player.z, ch.y, game.player.y) < 16) pop(ch.x, ch.y + 1.9, ch.z, text, color); },
  bang(ch) { if (dist2d(ch.x, ch.z, game.player.x, game.player.z, ch.y, game.player.y) < 9) Sound.play("bang"); },
  takeItem(ch, it) {
    it.available = false; it.mesh.visible = false; it.respawn = 18;
    const mesh = itemMesh(it.kind);
    mesh.position.set(0, -0.02, 0.05);
    ch.handR.add(mesh);
    return { kind: it.kind, mesh };
  },
  dropItem(h) { h.mesh.removeFromParent(); },
  rivalThrow(ch, target, held, spread) {
    held.mesh.removeFromParent();
    ch.play("throw", 0.45);
    const from = handPos(ch);
    from.y = Math.max(from.y, ch.y + 1);
    const t = Math.max(0.25, Math.hypot(target.x - from.x, target.z - from.z) / 11.5);
    const lead = target.pose === "stand" ? t * (target.speedNow || 0) * 0.7 : 0;
    const tx = target.x + Math.sin(target.yaw) * lead + rand(-spread, spread), tz = target.z + Math.cos(target.yaw) * lead + rand(-spread, spread);
    const vel = new THREE.Vector3((tx - from.x) / t, (target.y + 1 + rand(-spread, spread) * 0.5 - from.y) / t + 4.9 * t, (tz - from.z) / t);
    spawnProjectile(ch, held.kind, from, vel);
  },
  rivalCaught(r, teacherBrain) {
    r.brain.caught(teacherBrain);
    if (dist2d(r.x, r.z, game.player.x, game.player.z, r.y, game.player.y) < 14) Sound.play("whistle");
    chatLine("", "#1d3557", `${teacherBrain.name} caught ${r.brain.name}`);
  },
  // locked: they were seen throwing at a teacher, so there is no shouting their way out
  caught(p, teacherBrain, locked = false) {
    game.playerCaughtBy = teacherBrain;
    game.noEscape = locked;
    Mini.stop();
    Sound.play("whistle");
    Sound.play("caught");
    banner("CAUGHT!", locked ? "Throwing at a teacher? No way out of this one" : `${teacherBrain.name} saw you`, locked ? 2.8 : 2);
    if (game.held) dropHeld();
    standPlayerUp();
    p.play("cheer", 10); // hands up
    game.combo = 0;
    for (const t of game.teachers) if (t.brain !== teacherBrain) t.brain.detection = 0;
    const mocker = game.rivals.find((r) => r.brain.free && Math.random() < r.brain.p.chat * 0.6);
    if (mocker) setTimeout(() => { if (game.running) chatLine(mocker.brain.name, mocker.brain.color, talkLine("youCaught")); }, 900);
  },
  // The teacher's hands are out. The last part of the reach is the moment to duck, and it shrinks every time.
  reaching(brain) {
    const width = 0.32 / (1 + 0.4 * (game.stats.ducks || 0));
    game.duck = { brain, open: REACH - width, tried: false };
    Sound.play("reach");
    bannerT = 0; $("banner").classList.remove("show"); // clear the view for the prompt
  },
  pickUp(carrier, target) {
    if (target === game.player) game.duck = null;
    if (target.brain && target.brain.seat) target.brain.standUp();
    for (const s of game.seats) if (s.reserved === target) s.reserved = null;
    target.path = null;
    if (target === game.player) { standPlayerUp(); game.escape = 0; }
    target.action = null;
    target.pose = "carried";
    target.carriedBy = carrier.ch;
    Sound.play("ooh");
    game.chaosEvent(carrier.ch, target.x, target.z, "caught");
  },
  throwOut(target, carrier) {
    const from = target.root.position.clone();
    const to = new THREE.Vector3(DETENTION.x + rand(-1.8, 1.8), 0, DETENTION.z + rand(-1.8, 1.4));
    target.carriedBy = null;
    target.pose = "flying";
    target.flight = { from, to, t: 0, dur: 1.0 };
    game.say(target, pick(LINES.thrown), 1.2);
    Sound.play("throw");
    void carrier;
  },
};
window.__game = game; // handy for automated tests

// ---------------------------------------------------------------- overlays (speech, eyes, pops)
const layer = $("overlay-layer");
const tmpV = new THREE.Vector3();
function project(v) {
  tmpV.copy(v).project(camera);
  return {
    x: (tmpV.x * 0.5 + 0.5) * window.innerWidth,
    y: (-tmpV.y * 0.5 + 0.5) * window.innerHeight,
    visible: tmpV.z < 1 && tmpV.z > -1,
  };
}
function bubbleFor(ch, text, dur, teacher) {
  if (!ch.bubble) {
    const el = document.createElement("div");
    el.className = "bubble" + (teacher ? " teacher" : "");
    layer.appendChild(el);
    ch.bubble = { el, t: 0 };
  }
  ch.bubble.el.textContent = text;
  ch.bubble.t = dur;
}
const pops = [];
function pop(x, y, z, text, color) {
  const el = document.createElement("div");
  el.className = "pop";
  el.textContent = text;
  if (color) el.style.color = color;
  layer.appendChild(el);
  pops.push({ el, pos: new THREE.Vector3(x, y, z), t: 1.1 });
}
function canCameraSee({ x, z, y }) {
  return !world.sightBlocked(camera.position.x, camera.position.z, x, z, camera.position.y - 1.15, y);
}
const headTmp = new THREE.Vector3();
const MARK_H = 46; // height in pixels of the yellow "!" over a teacher, see .teacher-mark
function updateOverlays(dt) {
  camera.updateMatrixWorld(); // the camera has just moved, so labels would otherwise trail a frame behind
  for (const c of game.chars) {
    if (!c.bubble) continue;
    c.bubble.t -= dt;
    if (c.bubble.t <= 0) {
      c.bubble.el.remove();
      c.bubble = null;
      continue;
    }
    c.headPos(headTmp);
    headTmp.y += (c.brain && c.brain.rival ? 0.85 : 0.55) * c.root.scale.y; // leave room for an AI player's name
    const s = project(headTmp);
    const far = camera.position.distanceTo(headTmp) > 22;
    const show = s.visible && !far && canCameraSee(c);
    c.bubble.el.style.display = show ? "block" : "none";
    if (show) c.bubble.el.style.left = s.x + "px";
    // A teacher's speech sits above their "!" and eye
    const lift = c.isTeacher && !c.isPlayer ? MARK_H + (c.eye && c.eye.style.display === "block" ? 34 : 0) : 0;
    if (show) c.bubble.el.style.top = s.y - lift + "px";
  }
  for (let i = pops.length - 1; i >= 0; i--) {
    const p = pops[i];
    p.t -= dt;
    p.pos.y += dt * 0.8;
    const s = project(p.pos);
    p.el.style.left = s.x + "px";
    p.el.style.top = s.y + "px";
    p.el.style.opacity = Math.min(1, p.t * 2);
    p.el.style.display = s.visible ? "block" : "none";
    if (p.t <= 0) {
      p.el.remove();
      pops.splice(i, 1);
    }
  }
  // Names over the AI players' heads
  for (const r of game.rivals) {
    if (!r.tag) {
      r.tag = document.createElement("div");
      r.tag.className = "nametag";
      r.tag.textContent = r.brain.name;
      r.tag.style.color = r.brain.color;
      layer.appendChild(r.tag);
    }
    r.headPos(headTmp);
    headTmp.y += 0.34 * r.root.scale.y;
    const s = project(headTmp);
    const show = s.visible && camera.position.distanceTo(headTmp) < 18 && canCameraSee(r);
    r.tag.style.display = show ? "block" : "none";
    if (show) { r.tag.style.left = s.x + "px"; r.tag.style.top = s.y + "px"; }
  }
  for (const c of game.students) if (c.brain.prefect) prefectMark(c, layer, project, canCameraSee);
  // Teachers always carry a yellow "!" over their heads, whatever they are doing. It is drawn on top of the
  // 3D view with no sight check, so it shows through every wall and floor at any distance.
  // The eye above it shows when a teacher can see you, and fills red as they notice you misbehaving.
  for (const t of game.teachers) {
    const b = t.brain;
    if (!t.mark) {
      t.mark = document.createElement("div");
      t.mark.className = "teacher-mark";
      t.mark.textContent = "!";
      t.eye = document.createElement("div");
      t.eye.className = "eye";
      t.eye.innerHTML = '<div class="fill"></div><div class="mark">👁</div>';
      layer.append(t.mark, t.eye);
    }
    t.eye.classList.toggle("angry", b.anger > 0);
    t.mark.classList.toggle("angry", b.anger > 0 && !b.busy);
    t.headPos(headTmp);
    headTmp.y += 0.55 * t.root.scale.y;
    const s = project(headTmp);
    const eye = s.visible && game.mode === "student" && (b.seesPlayer || b.detection > 0.02 || b.busy || b.anger > 0);
    t.mark.style.display = s.visible ? "block" : "none";
    t.eye.style.display = eye ? "block" : "none";
    if (!s.visible) continue;
    // Stay on screen when a teacher is so close, or so high up, that their head is past the top edge
    const y = Math.max(s.y, MARK_H + (eye ? 40 : 6));
    t.mark.style.left = t.eye.style.left = s.x + "px";
    t.mark.style.top = y + "px";
    t.eye.style.top = y - MARK_H + "px";
    if (eye) t.eye.querySelector(".fill").style.height = (b.busy ? 100 : b.detection * 100) + "%";
    if (eye) t.eye.querySelector(".mark").textContent = b.anger && !b.busy ? "💢" : "👁";
  }
}
function clearOverlays() {
  layer.innerHTML = "";
  pops.length = 0;
}

// ---------------------------------------------------------------- HUD
// Chat from the AI players: three lines at most, each fades after a few seconds
function chatLine(name, color, text) {
  const el = document.createElement("div");
  if (name) { const b = document.createElement("b"); b.style.color = color; b.textContent = name; el.append(b, " " + text); }
  else { el.className = "note"; el.textContent = text; }
  const box = $("chat");
  box.appendChild(el);
  while (box.children.length > 3) box.firstChild.remove();
  setTimeout(() => el.remove(), 5500);
}
const ORD = ["", "1st", "2nd", "3rd", "4th"];
function standings() {
  return [{ name: "You", color: "#1d3557", score: game.score, strikes: game.strikes, me: true }]
    .concat(game.rivals.map((r) => ({ name: r.brain.name, color: r.brain.color, score: r.brain.score, strikes: r.brain.strikes, gone: r.brain.gone })))
    .sort((a, b) => b.score - a.score);
}
function updateBoard() {
  if (game.mode !== "student") return;
  $("board").innerHTML = standings().map((r) => `<div class="${r.me ? "me" : ""}${r.gone ? " gone" : ""}"><b style="color:${r.color}">${r.name}</b><span>${r.strikes ? "✗".repeat(r.strikes) + " " : ""}${Math.floor(r.score)}</span></div>`).join("");
}
let bannerT = 0;
function banner(text, sub = "", t = 1.8) {
  $("banner").innerHTML = text + (sub ? `<span class="sub">${sub}</span>` : "");
  $("banner").classList.add("show");
  bannerT = t;
}
function prompt(text) {
  const el = $("prompt");
  if (text && touch.on) {
    // keyboard hints become button hints on touch screens
    text = text.replace(/^E: /, "USE: ").replace(/Click or F: /, "THROW: ").replace(/^G: start a Desk Band/, "BAND: start a Desk Band").replace(/^G: dance/, "DANCE: dance").replace(/^Q: /, "SHOVE: ").replace(/^Hold R: /, "Hold DRUM: ").replace(/ \(R\)$/, "");
  }
  $("prompt").classList.remove("now");
  if (text && window.Pad?.active) {
    const n = (i) => Pad.name(i) + ": ";
    text = text.replace(/^E: /, n(0)).replace(/Click or F: /, n(2)).replace(/^G: /, n(5)).replace(/ · Q: /, " · " + n(1)).replace(/^Q: /, n(1)).replace(/^Hold R: /, "Hold " + n(3));
  }
  if (text) {
    el.textContent = text;
    el.classList.add("show");
  } else el.classList.remove("show");
}
function fmtTime(s) {
  s = Math.max(0, Math.ceil(s));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
function updateHUD() {
  const carried = game.mode === "student" && game.player.pose === "carried";
  $("escape").classList.toggle("show", carried);
  if (carried) {
    $("escape").classList.toggle("locked", game.noEscape);
    $("escape-key").textContent = touch.on ? "SHOUT" : window.Pad?.active ? Pad.name(3) : "R";
    $("escape-fill").style.width = Math.min(100, game.escape * 100) + "%";
  }
  $("crosshair").style.opacity = Mini.aim || Mini.playing ? 0 : 1;
  $("clock").textContent = fmtTime(PERIOD - game.elapsed);
  if (game.now - (game.boardT || 0) > 0.4) { game.boardT = game.now; updateBoard(); }
  if (game.mode === "student") {
    $("chaos-label").textContent = game.riot > 0 ? "RIOT! DOUBLE POINTS" : "ROWDY CLASS";
    $("chaos-fill").style.width = game.rowdy + "%";
    $("chaos-wrap").classList.toggle("riot", game.riot > 0);
    const mult = comboMult();
    $("hud-left").innerHTML = `<div class="label">BANKED POINTS</div><div class="big">${Math.floor(game.score)}</div>` +
      (game.loose >= 1 ? `<div class="loose${game.calmT > 0 ? " banking" : ""}"><i style="width:${Math.min(100, (game.calmT / BANK_TIME) * 100)}%"></i><span>+${Math.floor(game.loose)} ${game.calmT > 0 ? "banking…" : "loose"}</span></div>` : "") +
      (game.combo > 1 ? `<div class="combo">Combo x${mult.toFixed(1)}<i style="width:${Math.max(0, Math.min(100, (game.comboT / 6) * 100))}%"></i></div>` : "");
    $("hud-right").innerHTML = `<div class="label">CAUGHT</div><div class="strikes">${[0, 1, 2].map((i) => `<span class="${i < game.strikes ? "on" : ""}">📛</span>`).join("")}</div>` +
      `<div class="label" style="margin-top:4px">${game.held ? "Holding: " + game.held.kind : "Hands empty"}</div>` +
      (game.stats.baskets ? `<div class="label">Baskets: ${game.stats.baskets}${game.streak > 1 ? ` · ${game.streak} in a row` : ""}</div>` : "");
    const danger = Math.max(0, ...game.teachers.map((t) => t.brain.detection));
    $("vignette").style.opacity = Feel.flash(game.playerCaughtBy ? 0.8 : danger * 0.9);
  } else {
    $("hud-left").innerHTML = `<div class="label">TROUBLEMAKERS CAUGHT</div><div class="big">${game.caughtCount} / ${CATCH_GOAL}</div>` +
      `<div class="label">Grabs without proof: ${game.stats.wrong || 0}</div>`;
    $("hud-right").innerHTML = `<div class="label">"SILENCE!" SHOUT</div><div class="big" style="font-size:20px">${game.shoutCd > 0 ? Math.ceil(game.shoutCd) + "s" : (touch.on ? "Ready" : `Ready (${window.Pad?.active ? Pad.name(3) : "R"})`)}</div>`;
    $("chaos-label").textContent = "CLASS CHAOS";
    $("chaos-fill").style.width = game.chaos + "%";
    $("vignette").style.opacity = Feel.flash(game.chaos > 70 ? (game.chaos - 70) / 40 : 0);
  }
}

// ---------------------------------------------------------------- input
const keys = new Set();
const pressed = new Set();
let mouseDown = false;
let mouseHeld = false;
window.addEventListener("keydown", (e) => {
  if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) e.preventDefault();
  if (!keys.has(e.code)) pressed.add(e.code);
  keys.add(e.code);
  Sound.unlock();
});
window.addEventListener("keyup", (e) => keys.delete(e.code));
window.addEventListener("blur", () => keys.clear());

const cam = new FollowCamera(camera, {
  occluders: W.occluders,
  fadeables: W.fadeables,
  world,
  ceilingAt: W.ceilingAt,
});
// Mouse wheel zooms the camera in and out
canvas.addEventListener("wheel", (e) => {
  if (!game.running) return;
  e.preventDefault();
  cam.zoom = Math.max(cam.minZoom, Math.min(cam.maxZoom, cam.zoom + Math.sign(e.deltaY) * 0.5));
}, { passive: false });
canvas.addEventListener("mousedown", (e) => {
  Sound.unlock();
  if (!game.running || touch.on) return;
  if (document.pointerLockElement !== canvas) {
    canvas.requestPointerLock?.();
    if (game.paused) resume();
    return;
  }
  if (e.button === 0) mouseDown = mouseHeld = true;
});
window.addEventListener("mouseup", (e) => { if (e.button === 0) mouseHeld = false; });
document.addEventListener("pointerlockchange", () => {
  if (document.pointerLockElement !== canvas && game.running && !game.over) pause();
});
document.addEventListener("mousemove", (e) => {
  if (document.pointerLockElement !== canvas) return;
  const fine = Mini.aim ? 0.6 : 1; // steadier while aiming
  cam.yaw -= e.movementX * 0.0025 * fine;
  cam.pitch = Math.max(-0.45, Math.min(1.1, cam.pitch + e.movementY * 0.002 * fine));
});

function pause() {
  if (!game.running || game.over) return;
  game.paused = true;
  mouseHeld = false;
  Mini.stopAim(); // or the throw would go off when you come back
  $("pause").classList.remove("hidden");
}
function resume() {
  game.paused = false;
  $("pause").classList.add("hidden");
}
$("pause").addEventListener("click", (e) => {
  if (e.target.id === "quit") return;
  resume();
  if (!touch.on && !window.Pad?.active) canvas.requestPointerLock?.();
});
// Leaving the tab or app (phone call, app switch) pauses the lesson.
document.addEventListener("visibilitychange", () => { if (document.hidden) pause(); });

// ---------------------------------------------------------------- characters
function spawnChar(look, x, z, y = 0) {
  const c = new Character(look);
  c.setPosition(x, z);
  c.y = y;
  scene.add(c.root);
  game.chars.push(c);
  return c;
}

function clearGame() {
  Mini.reset();
  wantAim = false;
  crumpleT = 0;
  for (const c of game.chars) {
    scene.remove(c.root);
    c.dispose();
    if (c.bubble) c.bubble.el.remove();
  }
  for (const p of game.projectiles) scene.remove(p.mesh);
  for (const s of game.seats) { s.occupant = null; s.reserved = null; }
  for (const it of items) { it.available = true; it.mesh.visible = true; }
  if (game.held) { game.held.mesh.removeFromParent(); }
  Object.assign(game, {
    chars: [], students: [], teachers: [], rivals: [], boardT: -1, projectiles: [], events: [], noises: [],
    now: 0, elapsed: 0, score: 0, loose: 0, calmT: 0, bankTip: false, bellTip: false, combo: 0, comboT: 0, strikes: 0, chaos: 0, caughtCount: 0,
    duck: null, calmUntil: 0, shoutCd: 0, grabCd: 0, playerCaughtBy: null, playerCarrying: null, held: null,
    escape: 0, escapes: 0, graceUntil: 0, unseenUntil: 0, noEscape: false, snitchTip: false, rowdy: 0, riot: 0, riots: 0, streak: 0,
    stats: { hits: 0, teacherHits: 0, shoves: 0, drumSecs: 0, wrong: 0, baskets: 0, bestStreak: 0, bandBest: 0, danceBest: 0 }, over: false, bellRung: false,
  });
  clearOverlays();
  $("chat").innerHTML = "";
}

const TEACHERS = [
  { name: "Mr. Mensah", room: "A", look: { outfit: "trousers", shirt: "#cfe3f7", lower: "#3b3b46", tieColor: "#8e2b3a", hair: "short", glasses: true, book: "#c0392b" } },
  { name: "Mrs. Wanjiru", room: "B", look: { outfit: "skirt", print: ["#e67e22", "#1e8449", "#f2c230"], lowerTex: true, hair: "wrap", wrapColor: "#1e8449", book: "#2e5fa8" } },
  { name: "Mr. Banda", room: null, look: { outfit: "trousers", shirt: "#d5f5e3", lower: "#8a7a5a", tieColor: "#1d3557", hair: "bald", book: "#6d214f" } },
];

const OPEN_CLASSES = CLASSES.filter((c) => c.no && c.room).map((c) => c.no);
const LOCKED_CLASSES = CLASSES.filter((c) => c.no && !c.room).map((c) => c.no);
const SEATED = 22; // students who start at a desk, shared between the open classes

// Who is in each class, and which of them are trouble. The AI players you race against count towards their class.
function makeRoster(mode) {
  const list = [];
  const enrol = (classes, total, open) => {
    for (let i = 0; i < total; i++) list.push({ no: classes[i % classes.length], open, role: "good" });
  };
  enrol(OPEN_CLASSES, SEATED, true);
  enrol(LOCKED_CLASSES, NPC_COUNT - SEATED, false);
  if (mode === "student") for (let i = 0; i < RIVALS; i++) list[i].role = "rival";
  for (const no of [...OPEN_CLASSES, ...LOCKED_CLASSES]) {
    const mates = list.filter((s) => s.no === no);
    let need = troubleIn(mates.length);
    for (const s of mates) {
      if (need-- <= 0) break;
      if (s.role === "good") s.role = mode === "teacher" ? "hider" : "trouble";
    }
  }
  return list;
}

function startGame(mode) {
  clearGame();
  game.mode = mode;
  document.body.classList.remove("mode-student", "mode-teacher");
  document.body.classList.add("mode-" + mode);
  $("chaos-wrap").classList.remove("hidden", "riot");
  $("crosshair").classList.toggle("hidden", mode !== "student");

  // Students: most at desks, some out in the gallery, cafeteria and yard
  const seats = [...game.seats].sort(() => Math.random() - 0.5);
  const roster = makeRoster(mode);
  const cast = mode === "teacher" ? troubleCast(NPC_COUNT) : [...CAST].sort(() => Math.random() - 0.5);
  for (const { no, open, role } of roster) {
    // The seated ones belong to the class they sit in. Classes 7 and 8 are locked, so their students are out and about.
    const seat = open ? seats.splice(seats.findIndex((s) => s.no === no), 1)[0] : null;
    const c = spawnChar(randomStudentLook(no), 0, 0);
    if (role === "hider") c.brain = new HiderBrain(c, game, cast.shift());
    else if (role === "rival") { c.brain = new RivalBrain(c, game, cast.shift()); game.rivals.push(c); }
    else c.brain = new StudentBrain(c, game, { troublemaker: role === "trouble" });
    game.students.push(c);
    if (seat) c.brain.sitAt(seat);
    else {
      const h = pick(game.hangouts);
      c.setPosition(h.x + (h.mat ? 0 : rand(-0.6, 0.6)), h.z + (h.mat ? 0 : rand(-0.6, 0.6)));
      c.y = h.y;
      if (h.mat && !c.brain.rival) { c.pose = "mat"; c.yaw = h.yaw; }
      c.brain.state = "hang";
      c.brain.timer = rand(3, 15);
    }
  }

  // One prefect for every open class
  CLASSES.filter((k) => ROOMS[k.room]).forEach(({ room, no }, i) => {
    const c = spawnChar(prefectLook(no), 0, 0);
    c.room = room;
    c.brain = new PrefectBrain(c, game, { room, name: PREFECTS[i % PREFECTS.length] });
    game.students.push(c);
  });

  if (mode === "student") {
    for (const t of TEACHERS) {
      const c = spawnChar(teacherLook(t.look), 0, 0);
      c.brain = new TeacherBrain(c, game, { room: t.room, name: t.name });
      const spot = t.room ? c.brain.boardSpot : PATROL[3];
      c.setPosition(spot.x, spot.z);
      c.y = spot.y;
      game.teachers.push(c);
    }
    const seat = seats.find((s) => s.room === "A") || seats.pop();
    const p = spawnChar(randomStudentLook(seat.no), 0, 0);
    p.brain = { out: false };
    p.marker.visible = true;
    p.isPlayer = true;
    game.player = p;
    sitPlayer(seat);
    cam.yaw = seat.yaw;
  } else {
    const t = TEACHERS[0];
    const p = spawnChar(teacherLook(t.look), PATROL[0].x, PATROL[0].z, FLOOR2);
    p.brain = { out: false };
    p.marker.visible = true;
    p.isPlayerTeacher = true;
    p.isPlayer = true;
    game.player = p;
    cam.yaw = Math.PI; // looking across the open middle of the school
    p.yaw = Math.PI;
    // A second, computer-run teacher keeps room B in order
    const t2 = TEACHERS[1];
    const c = spawnChar(teacherLook(t2.look), 0, 0);
    c.brain = new PartnerBrain(c, game, { room: t2.room, name: t2.name });
    c.setPosition(c.brain.boardSpot.x, c.brain.boardSpot.z);
    c.y = c.brain.boardSpot.y;
    game.teachers.push(c);
  }
  cam.pitch = 0.2;
  cam.reset();
  $("board").classList.toggle("hidden", mode !== "student");
  updateBoard();
  if (mode === "student") {
    const r = pick(game.rivals).brain;
    chatLine("", "", `${game.rivals.map((x) => x.brain.name).join(", ")} (AI players) joined`);
    setTimeout(() => { if (game.running) chatLine(r.name, r.color, talkLine("start")); }, 1800);
  } else chatLine("Mrs. Wanjiru", "#1e8449", "I'll watch Class 6 and call out what I see. More than half the school is up to something. Catch them in the act!");

  $("menu").classList.add("hidden");
  $("end").classList.add("hidden");
  $("hud").classList.remove("hidden");
  game.running = true;
  game.paused = false;
  Sound.unlock();
  Sound.startAmbience();
  Sound.play("bell");
  banner(mode === "student" ? "Lesson starts!" : "You're on duty!", mode === "student" ? "Cause chaos. Don't get caught." : `Catch ${CATCH_GOAL} troublemakers in the act.`, 2.6);
  if (!touch.on && !window.Pad?.active) canvas.requestPointerLock?.();
}

// An honest look at how near the next place up was. Nothing is rounded in your favour.
function soClose(table, place) {
  if (place < 2) return "";
  const up = table[place - 2], gap = Math.max(1, Math.ceil(up.score - game.score)), pct = up.score > 0 ? Math.max(0, Math.min(99, Math.floor((game.score / up.score) * 100))) : 0;
  return `<div class="so-close"><span>${gap} point${gap === 1 ? "" : "s"} behind ${up.name}</span><div><i style="width:${pct}%"></i></div></div>`;
}
function endGame(title, sub) {
  game.over = true;
  game.running = false;
  if (document.exitPointerLock) document.exitPointerLock();
  Sound.stopAmbience();
  $("end-title").textContent = title;
  $("end-sub").textContent = sub;
  const s = game.stats;
  const table = game.mode === "student" ? standings() : [];
  const place = table.findIndex((r) => r.me) + 1;
  $("end-stats").innerHTML = game.mode === "student"
    ? `<div class="final">${table.map((r, i) => `<div class="${r.me ? "me" : ""}"><span>${ORD[i + 1]}</span><b style="color:${r.color}">${r.name}${r.me ? "" : " <i>AI</i>"}</b><span>${Math.floor(r.score)}</span></div>`).join("")}</div>You finished <b>${ORD[place]}</b><br>Banked points: <b>${Math.floor(game.score)}</b>${game.loose >= 1 ? ` · left loose: ${Math.floor(game.loose)}` : ""}<br>${soClose(table, place)}Paper hits: ${s.hits} · Teachers hit: ${s.teacherHits}<br>Shoves: ${s.shoves} · Drumming: ${Math.round(s.drumSecs)}s<br>Baskets: ${s.baskets} (best run ${s.bestStreak}) · Desk Band: ${s.bandBest} in a row · Best dance: ${s.danceBest}<br>Thrown out: ${game.strikes} · Escaped: ${game.escapes}`
    : `Troublemakers caught: <b>${game.caughtCount} / ${CATCH_GOAL}</b><br>Grabbed without proof: ${s.wrong}<br>Class chaos: ${Math.round(game.chaos)}%`;
  $("end").classList.remove("hidden");
  $("hud").classList.add("hidden");
}

function studentRank(score) {
  if (score >= 5000) return "Legend of Umoja: your name is on the board forever";
  if (score >= 3000) return "Class Clown, first class honours";
  if (score >= 1500) return "Certified Noise Maker";
  if (score >= 500) return "Mild Trouble";
  return "Model Student (boring!)";
}

$("play-student").addEventListener("click", () => startGame("student"));
$("play-teacher").addEventListener("click", () => startGame("teacher"));
$("again").addEventListener("click", () => startGame(game.mode));
$("to-menu").addEventListener("click", toMenu);
$("quit").addEventListener("click", toMenu);
for (const b of document.querySelectorAll(".sound-btn")) b.addEventListener("click", (e) => { e.stopPropagation(); Sound.toggleMute(); });
function toMenu() {
  game.running = false;
  game.over = true;
  Sound.stopAmbience();
  $("pause").classList.add("hidden");
  $("end").classList.add("hidden");
  $("hud").classList.add("hidden");
  $("menu").classList.remove("hidden");
  clearGame();
  game.player = null;
}

// ---------------------------------------------------------------- player helpers
function handPos(c, out = new THREE.Vector3()) {
  c.root.updateMatrixWorld(true);
  return c.handR.getWorldPosition(out);
}
function sitPlayer(seat) {
  const p = game.player;
  seat.occupant = p;
  p.seat = seat;
  p.x = seat.x;
  p.z = seat.z;
  p.y = seat.y;
  p.yaw = seat.yaw;
  p.pose = "sit";
}
function standPlayerUp() {
  const p = game.player;
  if (p.seat) {
    p.seat.occupant = null;
    p.x = p.seat.ax;
    p.z = p.seat.az;
    p.seat = null;
  }
  if (p.pose === "sit") p.pose = "stand";
}
function dropHeld() {
  const h = game.held;
  h.mesh.removeFromParent();
  game.held = null;
}
function comboMult() {
  return (1 + Math.min(4, Math.max(0, game.combo - 1)) * 0.5) * (game.riot > 0 ? 2 : 1);
}
// flat: the combo doesn't multiply it (mini games have their own streaks), but a riot still does
// Points are loose until you bank them by sitting still at a desk. Banking ends your combo, so it is always a
// choice: cash in now, or push for one more hit at a higher multiplier. Being thrown out drops what is loose.
const BANK_TIME = 1.6;
function updateBank(dt) {
  const p = game.player;
  const still = p.pose === "sit" && game.now > p.actingUntil && !Mini.playing && !Mini.aim && !game.held && !game.playerCaughtBy;
  game.calmT = still && game.loose >= 1 ? game.calmT + dt : 0;
  if (game.calmT >= BANK_TIME) {
    const pts = Math.floor(game.loose);
    game.score += pts;
    game.loose = 0; game.calmT = 0; game.combo = 0;
    game.stats.banked = Math.max(game.stats.banked || 0, pts);
    pop(p.x, p.y + 1.9, p.z, `BANKED ${pts}`, "#7be08a");
    Sound.play("win");
  }
  if (!game.bankTip && game.loose >= 100) { game.bankTip = true; banner("LOOSE POINTS!", "Sit still at a desk to bank them", 2.6); }
  if (!game.bellTip && game.loose >= 1 && PERIOD - game.elapsed < 20) { game.bellTip = true; banner("20 SECONDS!", "Only banked points count at the bell", 2.6); }
}
function loseLoose() {
  const lost = Math.floor(game.loose), p = game.player;
  game.loose = 0; game.calmT = 0; game.combo = 0;
  if (lost) pop(p.x, p.y + 2, p.z, `Lost ${lost}`, "#ff8a70");
  return lost;
}
function addScore(base, x, y, z, label, flat = false) {
  game.combo++;
  game.comboT = 6;
  const pts = Math.round(base * (flat ? (game.riot > 0 ? 2 : 1) : comboMult()));
  game.loose += pts;
  pop(x, y, z, `+${pts}${label ? " " + label : ""}`);
  if (game.combo > 1) Sound.play("combo", Math.min(6, game.combo));
}

function spawnProjectile(owner, kind, from, vel) {
  const mesh = itemMesh(kind);
  mesh.position.copy(from);
  scene.add(mesh);
  const pr = { owner, kind, mesh, from: from.clone(), pos: from.clone(), vel, life: 4, rest: false };
  game.projectiles.push(pr);
  Sound.play("throw");
  return pr;
}

const camDir = new THREE.Vector3();
// Hold to aim, let go to throw. The dotted guide (minigames.js) shows exactly where it will land.
function playerAim() {
  const p = game.player;
  camera.getWorldDirection(camDir);
  p.yaw = Math.atan2(camDir.x, camDir.z);
  Mini.aimWith(p, camDir);
}
function playerThrow() {
  const p = game.player;
  const h = game.held;
  playerAim();
  const plan = Mini.release();
  dropHeld();
  p.play("throw", 0.45);
  const pr = spawnProjectile(p, h.kind, plan.from, plan.vel);
  pr.wantBin = plan.target === "bin" || Mini.bins.some((b) => plan.path[plan.path.length - 1].distanceTo(b.mesh.position) < 2);
  playerActed();
  if (game.now < game.graceUntil) return;
  // Any teacher who is watching you as you let go has caught you. One whose eyes only just reached you has not.
  const witness = game.teachers.find((t) => !t.brain.busy && t.brain.watchingPlayer && t.brain.canSee(p));
  if (witness) catchPlayer(witness.brain, plan.target === "teacher");
}
// A throw or a shove. If no teacher can see it happen you have got away with it, even if one turns round just after.
function playerActed() {
  const p = game.player;
  p.actingUntil = game.now + 0.9;
  if (!game.teachers.some((t) => !t.brain.busy && t.brain.canSee(p))) game.unseenUntil = p.actingUntil;
}
function catchPlayer(teacherBrain, locked) {
  teacherBrain.detection = 0;
  game.caught(game.player, teacherBrain, locked);
  teacherBrain.startChase(game.player);
}

function updateProjectiles(dt) {
  for (let i = game.projectiles.length - 1; i >= 0; i--) {
    const pr = game.projectiles[i];
    pr.life -= dt;
    const floor = () => world.surface(pr.pos.x, pr.pos.z, pr.pos.y + 0.5) + 0.06;
    if (!pr.rest) {
      Mini.fly(pr, dt);
      pr.mesh.rotation.x += dt * 12;
      pr.mesh.rotation.y += dt * 9;
      const rim = Mini.crossedRim(pr);
      if (rim && rim.inside) {
        pr.scored = true;
        pr.life = 0;
        Mini.basket(pr, rim.bin);
      } else if (rim) { // clipped the rim
        pr.pos.y = rim.bin.rim + 0.05;
        const out = Math.atan2(pr.pos.x - rim.bin.x, pr.pos.z - rim.bin.z);
        pr.vel.set(Math.sin(out) * 1.3, 1.6, Math.cos(out) * 1.3);
        Sound.play("hit");
      }
      // Hit someone?
      const c = pr.scored ? null : Mini.hitsChar(pr.pos, pr.owner);
      if (c) {
        onProjectileHit(pr, c);
        pr.rest = true;
        pr.vel.set(-pr.vel.x * 0.15, 1.5, -pr.vel.z * 0.15);
        pr.hit = true;
      }
      // Walls and floor
      if (!pr.hit && (world.pointInTall(pr.pos.x, pr.pos.z, pr.pos.y) || pr.pos.y > W.ceilingAt(pr.pos.x, pr.pos.z, pr.pos.y - 0.3))) {
        Sound.play("hit");
        if (!Mini.bank(pr)) {
          pr.pos.set(pr.px, pr.py, pr.pz);
          pr.vel.set(0, 0, 0);
          pr.rest = true;
        }
      }
      if (pr.pos.y < floor()) {
        pr.pos.y = floor();
        pr.rest = true;
        pr.life = Math.min(pr.life, 1.5);
      }
    } else if (pr.hit && pr.pos.y > floor()) {
      pr.vel.y -= 9.8 * dt;
      pr.pos.addScaledVector(pr.vel, dt);
      if (pr.pos.y < floor()) { pr.pos.y = floor(); pr.life = Math.min(pr.life, 1.5); }
    } else if (pr.pos.y > floor()) {
      pr.vel.y -= 9.8 * dt;
      pr.pos.y = Math.max(floor(), pr.pos.y + pr.vel.y * dt);
    }
    pr.mesh.position.copy(pr.pos);
    if (pr.rest) Mini.missed(pr);
    if (pr.life <= 0) {
      scene.remove(pr.mesh);
      game.projectiles.splice(i, 1);
    }
  }
}

function onProjectileHit(pr, c) {
  const owner = pr.owner;
  Sound.play("hit");
  if (owner.brain && owner.brain.rival) owner.brain.landedHit(c);
  game.chaosEvent(owner, c.x, c.z, "hit");
  if (c.isTeacher || c.isPlayerTeacher) {
    if (owner === game.player) { Sound.play("knock"); Feel.kick(0, 1, 0.09); }
    const byPlayer = owner === game.player && game.mode === "student";
    // Being seen is decided when you let go (playerThrow): turning round while the paper is in the air is too late
    const seen = byPlayer && !!game.playerCaughtBy;
    if (seen && !game.noEscape) { game.noEscape = true; banner("CAUGHT!", "You hit a teacher. No way out of this one", 2.8); }
    if (c.brain && c.brain.onHit) c.brain.onHit(owner.x, owner.z, byPlayer && !seen);
    else game.say(c, "Hey!", 1);
    if (byPlayer && !seen) {
      game.player.actingUntil = 0; // they didn't see who it was: sit still and look innocent
      if (c.brain.anger > 1) banner(c.brain.anger > 2 ? "FURIOUS!" : "ANGRIER!", `${c.brain.name} is on the hunt`, 1.6);
      Mini.rowdy(16);
      game.stats.teacherHits++;
      addScore(100 + 50 * c.brain.anger, c.x, c.y + 2.2, c.z, "TEACHER!");
      Sound.play("ooh");
    }
    if (owner.brain && owner.brain.troublemaker) game.trouble(8);
    return;
  }
  if (c === game.player) {
    c.play("stumble", 0.5);
    game.say(c, "Ow!", 1);
    return;
  }
  if (c.pose === "stand") { // paper is light: a small knock the way it was going
    const v = Math.hypot(pr.vel.x, pr.vel.z) || 1;
    world.slide(c, (pr.vel.x / v) * 0.2, (pr.vel.z / v) * 0.2, c.radius);
  }
  if (owner === game.player) { Sound.play("knock"); Feel.kick(0, 1, 0.05); }
  const bonus = c.brain.onHit("hit", owner);
  game.noise(owner, c.x, c.z, 0.7);
  if (owner === game.player && game.mode === "student") {
    game.stats.hits++;
    Mini.rowdy(4);
    if (bonus) addScore(bonus.pts, c.x, c.y + 1.8, c.z, bonus.label);
    else addScore(50, c.x, c.y + 1.8, c.z);
  }
  if (owner.brain && owner.brain.troublemaker) game.trouble(5);
  if (Math.random() < 0.5) Sound.play("laugh");
}

// ---------------------------------------------------------------- mini games
const Mini = createMinigames({ game, W, scene, camera, touch, Sound, itemMesh, addScore, pop, banner, project });
window.__mini = Mini;

// ---------------------------------------------------------------- player control
let drumNoiseT = 0;
let drumEventT = 0;
let crumpleT = 0;
let wantAim = false; // the throw button is down and there is something to throw
function nearestFreeSeat(p) {
  let best = null;
  let bd = 1.0;
  for (const s of game.seats) {
    if (s.occupant || s.reserved) continue;
    const d = Math.min(dist2d(p.x, p.z, s.x, s.z, p.y, s.y), dist2d(p.x, p.z, s.ax, s.az, p.y, s.y));
    if (d < bd) { bd = d; best = s; }
  }
  return best;
}
function nearestItem(p) {
  let best = null;
  let bd = 1.4;
  for (const it of items) {
    if (!it.available) continue;
    const d = dist2d(p.x, p.z, it.x, it.z, p.y, it.y);
    if (d < bd) { bd = d; best = it; }
  }
  return best;
}
function studentInFront(p, range) {
  // Prefer whoever is most directly in front, not just the closest
  let best = null;
  let bs = Infinity;
  for (const s of game.students) {
    if (s.brain.out || s.brain.detention || s.pose === "carried" || s.pose === "flying") continue;
    const d = dist2d(p.x, p.z, s.x, s.z, p.y, s.y);
    if (d > range) continue;
    const a = Math.atan2(s.x - p.x, s.z - p.z);
    let diff = a - p.yaw;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    if (Math.abs(diff) > 1.1 && d > 0.8) continue;
    const score = d + Math.abs(diff) * 1.5;
    if (score < bs) { bs = score; best = s; }
  }
  return best;
}

function updatePlayer(dt) {
  const p = game.player;
  // Camera turning with arrow keys (for players without a mouse)
  if (keys.has("ArrowLeft")) cam.yaw += dt * 2.2;
  if (keys.has("ArrowRight")) cam.yaw -= dt * 2.2;
  if (keys.has("ArrowUp")) cam.pitch = Math.max(-0.45, cam.pitch - dt * 1.2);
  if (keys.has("ArrowDown")) cam.pitch = Math.min(1.1, cam.pitch + dt * 1.2);

  p.running = false;
  if (game.mode === "student" && p.pose === "carried") {
    prompt("");
    makeNoise(p, dt);
    return;
  }
  if (!game.playerFree() && !p.isPlayerTeacher) {
    if (game.duck) { duckAway(p); return; }
    prompt(game.playerCaughtBy ? "Busted! The teacher is coming for you..." : "");
    return;
  }

  const stick = touch.mag > 0;   // on-screen joystick or controller stick
  const fwd = (keys.has("KeyW") ? 1 : 0) - (keys.has("KeyS") ? 1 : 0) + (stick ? touch.fwd : 0);
  const str = (keys.has("KeyD") ? 1 : 0) - (keys.has("KeyA") ? 1 : 0) + (stick ? touch.str : 0);
  const fx = Math.sin(cam.yaw);
  const fz = Math.cos(cam.yaw);
  let mx = fx * fwd - fz * str;
  let mz = fz * fwd + fx * str;
  const m = Math.hypot(mx, mz);
  const drumming = game.mode === "student" && keys.has("KeyR") && !Mini.aim;
  if (Mini.playing) {
    Mini.play(dt, { tap: pressed.has("KeyR"), leave: m > 0.3 || pressed.has("KeyG") || pressed.has("KeyE") });
    prompt("");
    if (Mini.playing) return;
    pressed.delete("KeyE"); // that press was for leaving, not for grabbing something
    pressed.delete("KeyG");
  }

  if (m > 0 && p.pose === "sit" && !drumming) standPlayerUp();
  if (m > 0 && p.pose === "stand") {
    mx /= m;
    mz /= m;
    const run = keys.has("ShiftLeft") || keys.has("ShiftRight") || (stick && touch.mag > 0.88);
    let speed = run ? 7 : 2.9;
    if (game.playerCarrying) speed = run ? 4.4 : 2.8;
    p.faceToward(mx, mz, dt, 12);
    p.speedNow = speed;
    p.running = run;
    // Move in short steps, so a sprint on a slow frame can't jump through a wall
    const steps = Math.ceil((speed * dt) / 0.12);
    for (let i = 0; i < steps; i++) {
      p.x += (mx * speed * dt) / steps;
      p.z += (mz * speed * dt) / steps;
      world.resolve(p, p.radius * 0.85);
      p.y = world.surface(p.x, p.z, p.y);
    }
  }

  let hint = "";
  if (game.mode === "student") hint = studentActions(p, dt, drumming);
  else hint = teacherActions(p, dt);
  prompt(hint);
}

// Carried by a teacher: tap R to get the class shouting. Classmates close by make each tap count for more, so it is
// easiest inside the classroom and very hard once you are out in the yard. Fill the meter and the teacher drops you.
const ESCAPE_POINTS = 100;
const CHANTS = ["Weeeh!", "Let them go!", "Ooooooh!", "Haiya! Haiya!", "Put them down!", "Eeeeh, teacher!", "Woooi!"];
let chantT = 0;
function makeNoise(p, dt) {
  chantT -= dt;
  game.escape = Math.max(0, game.escape - 0.1 * dt);
  if (game.noEscape) { // you threw at a teacher: nobody dares to help
    game.escape = 0;
    if (pressed.has("KeyR") && chantT <= 0) {
      chantT = 1.6;
      const s = game.students.find((c) => !["carried", "flying"].includes(c.pose) && dist2d(c.x, c.z, p.x, p.z, c.y, p.y) < 9);
      if (s) game.say(s, pick(["You hit a TEACHER?!", "You're on your own!", "Eish... sorry, friend."]), 1.5);
    }
    return;
  }
  if (!pressed.has("KeyR")) return;
  let crowd = 0;
  const near = [];
  for (const s of game.students) {
    if (s.brain.detention || s.brain.prefect || ["carried", "flying", "dazed"].includes(s.pose) || dist2d(s.x, s.z, p.x, p.z, s.y, p.y) > 9) continue;
    const muffled = world.sightBlocked(s.x, s.z, p.x, p.z, s.y, p.y);
    crowd += muffled ? 0.5 : 1;
    if (!muffled) near.push(s);
  }
  game.escape += (0.022 + 0.0035 * Math.min(10, crowd)) / (1 + 0.25 * game.escapes); // harder every time
  Sound.play("chant", game.escape, crowd);
  if (near.length) {
    const s = pick(near);
    if (!s.brain.rival && !s.action) s.play(s.pose === "sit" ? "drum" : "cheer", rand(0.8, 1.6));
    if (chantT <= 0) {
      chantT = 0.7;
      game.say(s, pick(CHANTS), 1.3);
      game.chaosEvent(s, p.x, p.z, "noise"); // everyone turns to look, and some run about
    }
  }
  if (game.escape >= 1) escapeCarry(p);
}
function escapeCarry(p) {
  const t = p.carriedBy;
  const from = p.root.position.clone();
  // Land behind the teacher, where they have just walked, so never inside a wall
  const spot = { x: t.x - Math.sin(t.yaw) * 0.9, z: t.z - Math.cos(t.yaw) * 0.9, y: t.y };
  world.resolve(spot, p.radius);
  spot.y = world.surface(spot.x, spot.z, t.y);
  if (Math.abs(spot.y - t.y) > 1 || world.sightBlocked(t.x, t.z, spot.x, spot.z, t.y, spot.y)) { spot.x = t.x; spot.z = t.z; spot.y = t.y; }
  p.carriedBy = null;
  p.action = null;
  p.pose = "flying";
  p.flight = { from, to: new THREE.Vector3(spot.x, spot.y, spot.z), t: 0, dur: 0.4, dropped: true };
  game.playerCaughtBy = null;
  game.escape = 0;
  game.escapes++;
  game.graceUntil = game.now + 4;
  t.brain.dropTarget();
  addScore(ESCAPE_POINTS, t.x, t.y + 2.4, t.z, "ESCAPED!");
  Sound.play("ooh");
  Sound.play("win");
  banner("DROPPED!", "The class saved you. Blend in, quick!", 2.2);
}

// Shove at the right moment while the teacher reaches and you slip under their arms. Too early and they have you.
function duckAway(p) {
  const d = game.duck, now = d.brain.reachT >= d.open;
  prompt(d.tried ? "Too early!" : now ? "Q: DUCK!" : "Wait for it...");
  $("prompt").classList.toggle("now", now && !d.tried);
  if (!pressed.has("KeyQ") || d.tried) return;
  if (!now) { d.tried = true; Sound.play("wrong"); return; }
  const t = d.brain.ch;
  game.duck = null;
  game.playerCaughtBy = null;
  game.graceUntil = game.now + 4;
  game.stats.ducks = (game.stats.ducks || 0) + 1;
  world.slide(p, Math.sin(t.yaw + Math.PI / 2) * 0.9, Math.cos(t.yaw + Math.PI / 2) * 0.9, p.radius);
  p.play("duck", 0.45);
  d.brain.dropTarget();
  t.play("stumble", 0.5);
  addScore(80, t.x, t.y + 2.4, t.z, "DUCKED!");
  Sound.play("ooh");
  banner("DUCKED!", "Get away and blend in", 1.8);
}

function studentActions(p, dt, drumming) {
  let hint = "";
  // E: pick up / sit
  const it = !game.held ? nearestItem(p) : null;
  const seat = p.pose === "stand" ? nearestFreeSeat(p) : null;
  if (it) hint = `E: grab the ${it.kind}`;
  else if (seat) hint = "E: sit down and act innocent";
  else if (game.held) hint = `Click or F: hold to aim the ${game.held.kind}, let go to throw`;
  if (pressed.has("KeyE")) {
    if (it) {
      it.available = false;
      it.mesh.visible = false;
      it.respawn = 18;
      const mesh = itemMesh(it.kind);
      mesh.position.set(0, -0.02, 0.05);
      p.handR.add(mesh);
      game.held = { kind: it.kind, mesh };
      Sound.play("pickup");
    } else if (seat) {
      sitPlayer(seat);
    }
  }
  // Throwing. With empty hands at a desk, tear a page out of an exercise book first.
  const trigger = pressed.has("KeyF") || mouseDown, holding = keys.has("KeyF") || mouseHeld;
  const atDesk = p.pose === "sit" || game.nearDesk(p.x, p.z, p.y);
  if (crumpleT > 0) {
    crumpleT -= dt;
    if (crumpleT <= 0 && !game.held) {
      const mesh = itemMesh("paper");
      mesh.position.set(0, -0.02, 0.05);
      p.handR.add(mesh);
      game.held = { kind: "paper", mesh };
      wantAim = holding; // still holding: go straight on to aiming
    }
  } else if (trigger && !game.held && atDesk) {
    crumpleT = 0.35;
    p.play("bang", 0.35);
    Sound.play("crumple");
  } else if (trigger && game.held) wantAim = true;
  if (wantAim && !game.held) { wantAim = false; Mini.stopAim(); }
  if (wantAim) {
    if (pressed.has("KeyQ")) { wantAim = false; Mini.stopAim(); pressed.delete("KeyQ"); } // changed your mind
    else if (holding) { playerAim(); return touch.on ? "" : "Let go to throw · Q: cancel"; }
    else { wantAim = false; playerThrow(); return ""; }
  } else if (p.pose === "sit" && p.seat && p.acting !== "throw") p.yaw = p.seat.yaw; // face the front again

  // G: a mini game
  const offer = Mini.offer(p);
  if (pressed.has("KeyG") && offer && !wantAim) { Mini.start(p); return ""; }

  // Q: shove
  if (pressed.has("KeyQ") && p.pose === "stand") {
    const v = studentInFront(p, 1.4);
    if (v) {
      p.yaw = Math.atan2(v.x - p.x, v.z - p.z);
      const bonus = game.shove(p, v);
      game.stats.shoves++;
      Mini.rowdy(3);
      playerActed();
      if (bonus) addScore(bonus.pts, v.x, v.y + 1.6, v.z, bonus.label);
      else addScore(30, v.x, v.y + 1.6, v.z);
    }
  }
  if (!hint && p.pose === "stand" && studentInFront(p, 1.4)) hint = "Q: shove";

  // Hold R: drum on the desk (or bang the wall if no desk is handy)
  const canDrum = p.pose === "sit" || game.nearDesk(p.x, p.z, p.y);
  if (drumming && canDrum) {
    if (p.acting !== "drum") p.play("drum", 0);
    p.actingUntil = game.now + 0.35;
    drumNoiseT -= dt;
    drumEventT -= dt;
    game.stats.drumSecs += dt;
    if (drumNoiseT <= 0) {
      drumNoiseT = 0.4;
      Sound.play("bang");
      game.noise(p, p.x, p.z, 1);
      game.loose += 5 * comboMult();
      Mini.rowdy(1);
    }
    if (drumEventT <= 0) {
      drumEventT = 1.6;
      game.chaosEvent(p, p.x, p.z, "noise");
      addScore(15, p.x, p.y + 1.7, p.z, "drum");
      // Nearby classmates sometimes join in, which helps you hide
      for (const s of game.students) {
        if (s.pose === "sit" && dist2d(s.x, s.z, p.x, p.z, s.y, p.y) < 4 && Math.random() < 0.25) s.play("drum", rand(1.5, 3));
      }
    }
  } else if (p.acting === "drum") {
    p.action = null;
  }
  if (!hint && offer && !drumming) hint = offer === "band" ? "G: start a Desk Band · Click or F: tear out some paper" : "G: dance on the desk";
  if (!hint && canDrum && !drumming) hint = "Hold R: drum on the desk";
  return hint;
}

function teacherActions(p, dt) {
  let hint = "";
  game.grabCd = Math.max(0, game.grabCd - dt);
  game.shoutCd = Math.max(0, game.shoutCd - dt);
  const carrying = game.playerCarrying;
  if (carrying) {
    if (zoneOf(p.x, p.z, p.y) === "cafeteria" && Math.hypot(p.x - DETENTION.x, p.z - DETENTION.z) < 7) {
      hint = "E: put them in detention!";
      if (pressed.has("KeyE")) {
        p.play("throw", 0.5);
        p.action = null;
        game.throwOut(carrying, { ch: p });
        carrying.brain.out = true;
        game.playerCarrying = null;
        game.caughtCount++;
        game.chaos = Math.max(0, game.chaos - 15);
        Sound.play("win");
        banner("DETENTION!", `${carrying.brain.name} is ${game.caughtCount} of ${CATCH_GOAL}`, 2);
        chatLine(carrying.brain.name, carrying.brain.color, talkLine("out"));
        if (game.caughtCount >= CATCH_GOAL) {
          setTimeout(() => endGame("Order restored!", `You caught ${CATCH_GOAL} troublemakers and the rest have gone quiet. Excellent supervision.`), 1500);
        }
      }
    } else hint = "Carry them down to detention in the cafeteria";
    if (p.acting !== "carry") p.play("carry", 0);
    return hint;
  }
  const s = studentInFront(p, 1.7);
  if (s && game.grabCd <= 0) {
    hint = "E: grab this student";
    if (pressed.has("KeyE")) {
      // With this many troublemakers a lucky grab proves nothing: they must have just done something
      if (s.brain.troublemaker && s.brain.redHanded) {
        game.pickUp({ ch: p }, s);
        game.playerCarrying = s;
        game.say(p, "Got you! Detention!", 1.5);
        s.brain.drumT = 0;
      } else {
        game.say(s, pick(LINES.innocent), 1.8);
        game.say(p, "No proof...", 1.4); // the same for everyone, so a wrong moment gives nothing away
        game.stats.wrong++;
        game.addChaos(8);
        game.grabCd = 2.5;
        Sound.play("wrong");
        s.play("stumble", 0.4);
      }
    }
  }
  if (pressed.has("KeyR") && game.shoutCd <= 0) {
    game.shoutCd = 12;
    game.calmUntil = game.now + 6;
    game.say(p, "SILENCE!!", 1.8);
    p.play("point", 0.8);
    Sound.play("whistle");
    for (const st of game.students) {
      if (dist2d(st.x, st.z, p.x, p.z, st.y, p.y) < 12 && !world.sightBlocked(st.x, st.z, p.x, p.z, st.y, p.y)) {
        st.action = null;
        if (st.brain.drumT) st.brain.drumT = 0.01;
        st.brain.chaosTimer += 4;
      }
    }
    game.chaos = Math.max(0, game.chaos - 5);
  }
  return hint;
}

// ---------------------------------------------------------------- carried and thrown characters
const liftTmp = new THREE.Vector3();
function updateCarried(c, dt) {
  if (c.pose === "carried" && c.carriedBy) {
    const t = c.carriedBy;
    const top = 1.45 * t.root.scale.y + 0.42;
    c.root.rotation.order = "YXZ";
    c.root.rotation.set(-Math.PI / 2, t.yaw + Math.PI / 2, 0);
    liftTmp.set(0, 0.7 * c.root.scale.y, 0).applyEuler(c.root.rotation);
    c.root.position.set(t.x - liftTmp.x, t.y + top - liftTmp.y + Math.sin(game.now * 9) * 0.03, t.z - liftTmp.z);
    c.x = t.x;
    c.z = t.z;
    c.y = t.y;
  } else if (c.pose === "flying") {
    const f = c.flight;
    f.t += dt;
    const k = Math.min(1, f.t / f.dur);
    if (f.dropped) { // slipped out of the teacher's hands: swing upright and land on your feet
      c.root.position.lerpVectors(f.from, f.to, k);
      c.root.position.y = f.from.y * (1 - k * k);
      c.root.rotation.x = (-Math.PI / 2) * (1 - k);
      c.x = c.root.position.x;
      c.z = c.root.position.z;
      if (k >= 1) {
        c.root.rotation.order = "XYZ";
        c.yaw = c.root.rotation.y;
        c.pose = "stand";
        c.flight = null;
        c.play("stumble", 0.4);
        Sound.play("thud");
      }
      return;
    }
    c.root.position.set(
      f.from.x + (f.to.x - f.from.x) * k,
      f.from.y + (f.to.y - f.from.y) * k + Math.sin(k * Math.PI) * 2.8,
      f.from.z + (f.to.z - f.from.z) * k,
    );
    c.root.rotation.x -= dt * 9;
    if (k >= 1) {
      c.root.rotation.order = "XYZ";
      c.x = f.to.x;
      c.z = f.to.z;
      c.y = f.to.y;
      c.yaw = Math.PI;
      c.pose = "dazed";
      c.dazedT = 2.4;
      c.flight = null;
      Sound.play("thud");
      game.chaosEvent(c, c.x, c.z, "landed");
      if (Math.random() < 0.7) Sound.play("laugh");
      if (c.brain && c.brain.rival && c.brain.landed()) chatLine("", "", `${c.brain.name} has detention for the rest of the lesson`);
      if (c === game.player) {
        game.strikes++;
        const lost = loseLoose();
        game.playerCaughtBy = null;
        c.action = null;
        if (game.strikes >= MAX_STRIKES) {
          setTimeout(() => endGame("Sent home!", `Caught ${MAX_STRIKES} times. Your parents have been called. Rank: ${studentRank(game.score)}`), 1200);
        } else {
          banner(`Strike ${game.strikes}`, lost ? `You lost ${lost} loose points` : "Sneak back up to class and keep it subtle", 2.8);
        }
      }
    }
  } else if (c.pose === "dazed") {
    c.dazedT -= dt;
    if (c.dazedT <= 0) {
      c.pose = "stand";
      // Out of the game: they sit on the detention mat for the rest of the lesson
      const caught = c.brain && c.brain.troublemaker && c.brain.out;
      if (caught || (c.brain && c.brain.gone && !c.brain.detention)) {
        c.brain.state = "detention";
        c.brain.detention = true;
        c.pose = "mat";
        if (caught) { c.brain.out = false; c.brain.troublemaker = false; }
      }
    }
  }
}

// ---------------------------------------------------------------- camera
const focus = new THREE.Vector3();
let aimRise = 0;
const nudge = { y: 0 };
function updateCamera(dt) {
  const p = game.player;
  const s = p.root.scale.y;
  if (p.pose === "carried" || p.pose === "flying") {
    focus.copy(p.root.position);
    focus.y += 0.4;
  } else {
    focus.set(p.x, p.y + p.lift + (p.pose === "sit" ? 1.25 : 1.35) * s + (p.pose === "dazed" ? -0.3 : 0), p.z);
  }
  // Look over your own head while aiming
  aimRise += ((Mini.aim ? 0.6 : 0) - aimRise) * Math.min(1, dt * 8);
  focus.y += aimRise;
  if (pressed.has("KeyC")) cam.shoulderPref *= -1;
  const indoors = zoneOf(p.x, p.z, p.y) !== "yard" && zoneOf(p.x, p.z, p.y) !== "cafeteria";
  sunlight.follow(p.x, p.z);
  cam.update(dt, focus, { indoors, chars: game.chars, self: p });
  // A small nudge when your own hits land (screen effects setting)
  nudge.y *= Math.exp(-dt * 11);
  if (Feel.ky) { nudge.y = Feel.ky; Feel.kx = Feel.ky = 0; }
  camera.position.y += nudge.y;
  updateDetail(game.chars, camera.position);
  hideUnseen(game.chars);
}
// People inside a class nobody can look into aren't drawn either
function hideUnseen(chars) {
  const seen = W.cull(camera.position);
  for (const c of chars) {
    const z = zoneOf(c.x, c.z, c.y);
    const show = c === game.player || seen[z] !== false;
    if (show && c.unseen) { c.root.visible = true; c.unseen = false; }
    else if (!show) { c.root.visible = false; c.unseen = true; }
  }
}

// ---------------------------------------------------------------- main loop
function separate() {
  const cs = game.chars;
  for (let i = 0; i < cs.length; i++) {
    const a = cs[i];
    if (a.pose !== "stand") continue;
    for (let j = i + 1; j < cs.length; j++) {
      const b = cs[j];
      if (b.pose !== "stand" || Math.abs(a.y - b.y) > 1) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const min = (a.radius + b.radius) * 0.85;
      const d2 = dx * dx + dz * dz;
      if (d2 < min * min && d2 > 1e-6) {
        const d = Math.sqrt(d2);
        const push = (min - d) / 2;
        const ax = a === game.player || a.isTeacher ? 0.3 : 1;
        const bx = b === game.player || b.isTeacher ? 0.3 : 1;
        a.x -= (dx / d) * push * ax;
        a.z -= (dz / d) * push * ax;
        b.x += (dx / d) * push * bx;
        b.z += (dz / d) * push * bx;
        // Two people walking into each other both step to the same hand, so they pass instead of blocking the way
        if (a.path || b.path) {
          const side = Math.min(0.02, push);
          a.x += (dz / d) * side * ax;
          a.z -= (dx / d) * side * ax;
          b.x -= (dz / d) * side * bx;
          b.z += (dx / d) * side * bx;
        }
      }
    }
  }
  // Never let the crowd shove anyone into a wall or desk
  for (const c of cs) if (c.pose === "stand" && !(c.brain && c.brain.state === "settle")) world.resolve(c, c.radius * 0.8);
}

function update(dt) {
  game.now += dt;
  game.elapsed += dt;
  game.comboT -= dt;
  if (game.comboT <= 0) game.combo = 0;
  if (game.mode === "student") updateBank(dt);
  if (bannerT > 0) {
    bannerT -= dt;
    if (bannerT <= 0) $("banner").classList.remove("show");
  }

  updatePlayer(dt);
  for (const c of game.students) {
    if (!c.brain.detention) c.brain.update(dt);
  }
  for (const t of game.teachers) t.brain.update(dt);
  separate();
  for (const c of game.chars) {
    if (c.pose === "stand") c.y = world.surface(c.x, c.z, c.y);
    updateCarried(c, dt);
    c.update(dt);
  }
  // Short steps, so fast paper can't jump over a bin or through a head
  const steps = Math.ceil(dt * 60);
  for (let i = 0; i < steps; i++) updateProjectiles(dt / steps);
  Mini.update(dt);

  for (const it of items) {
    if (!it.available) {
      it.respawn -= dt;
      if (it.respawn <= 0) {
        it.available = true;
        it.mesh.visible = true;
      }
    }
  }
  for (const f of W.fans) f.rotation.y += dt * 9;
  W.flag.rotation.y = Math.sin(game.now * 2) * 0.15;

  // Old events are not needed
  if (game.events.length > 400) {
    const cut = game.events.length - 200;
    game.events.splice(0, cut);
    for (const s of game.students) s.brain.lastEvent = Math.max(0, s.brain.lastEvent - cut);
  }
  if (game.noises.length > 400) {
    const cut = game.noises.length - 200;
    game.noises.splice(0, cut);
    for (const t of game.teachers) t.brain.lastNoise = Math.max(0, t.brain.lastNoise - cut);
  }

  // At 100 it stays there, so the check below can end the lesson
  if (game.mode === "teacher" && game.chaos < 100) game.chaos = Math.max(0, game.chaos - dt * 0.6);
  const recent = game.events.filter((e) => game.now - e.t < 3).length;
  Sound.setAmbience(Math.min(1, recent / 6 + (game.mode === "teacher" ? game.chaos / 150 : 0)));

  // End conditions
  if (!game.over) {
    if (game.mode === "teacher" && game.chaos >= 100) {
      endGame("The class went wild!", "Chaos hit 100%. The head teacher is not impressed.");
    } else if (game.elapsed >= PERIOD && !game.bellRung) {
      game.bellRung = true;
      Sound.play("bell");
      if (game.mode === "student") endGame("Bell! Lesson over", `Rank: ${studentRank(game.score)}`);
      else endGame("Bell! Lesson over", `You caught ${game.caughtCount} of the ${CATCH_GOAL} troublemakers you needed.`);
    }
  }
  if (pressed.has("Escape")) pause();
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  if (game.running && !game.paused) {
    update(dt);
    updateCamera(dt);
    updateHUD();
    updateOverlays(dt);
    Mini.overlay();
  } else if (!game.running && !game.player) {
    // Menu: a slow fly-around of the school
    const t = now / 1000;
    camera.position.set(Math.sin(t * 0.08) * 22, 15 + Math.sin(t * 0.11) * 3, 44 + Math.cos(t * 0.08) * 5);
    camera.lookAt(0, 3.5, 4);
    updateDetail(menuChars, camera.position);
    W.cull(camera.position);
    for (const f of W.fans) f.rotation.y += dt * 9;
  }
  if (pressed.has("KeyM")) Sound.toggleMute();
  Sound.score(game, PERIOD);
  pressed.clear();
  mouseDown = false;
  renderer.render(scene, camera);
  requestAnimationFrame(frame);
}

// A crowd on the menu screen so the school looks alive behind the title
const menuChars = [];
(function menuCrowd() {
  const seats = W.mats;
  for (let i = 0; i < 16; i++) {
    const c = new Character(randomStudentLook());
    const s = seats[i * 2];
    c.x = s.x; c.z = s.z; c.y = s.y; c.yaw = s.yaw; c.pose = s.mat ? "mat" : "sit";
    c.update(0);
    scene.add(c.root);
    menuChars.push(c);
  }
  for (const [x, z, yaw] of [[-2, 38, 0.6], [-1.2, 38.6, -2.4], [7, 37, 3], [8, 36.4, -0.4], [-22, 34, 0.5], [-20, 35, -0.6], [1, 25, 0.1]]) {
    const c = new Character(randomStudentLook());
    c.x = x; c.z = z; c.yaw = yaw;
    c.update(0);
    scene.add(c.root);
    menuChars.push(c);
  }
})();
function removeMenuCrowd() {
  for (const c of menuChars) { scene.remove(c.root); c.dispose(); }
  menuChars.length = 0;
}
$("play-student").addEventListener("click", removeMenuCrowd, { capture: true });
$("play-teacher").addEventListener("click", removeMenuCrowd, { capture: true });

// Test hooks: step the simulation without waiting for frames, and hold keys.
const testPressed = new Set();
window.__step = (n = 1, dt = 1 / 30) => {
  for (let i = 0; i < n && game.running && !game.paused; i++) {
    for (const k of testPressed) pressed.add(k);
    testPressed.clear();
    update(dt);
    updateCamera(dt);
    updateOverlays(dt);
    pressed.clear();
    mouseDown = false;
  }
  updateHUD();
  Mini.overlay();
  renderer.render(scene, camera);
};
window.__keys = { down: (k) => { keys.add(k); testPressed.add(k); }, up: (k) => keys.delete(k) };
window.__cam = cam;
window.__start = startGame;
// Is the player clearly visible from the camera? Used by the automated camera test.
window.__camCheck = () => {
  const p = camera.position;
  const dir = focus.clone().sub(p);
  const len = dir.length();
  const r = new THREE.Raycaster(p.clone(), dir.normalize(), 0, Math.max(0, len - 0.05));
  const hits = r.intersectObjects(W.occluders, false);
  const inside = world.boxes.some((b) => p.y > b.y0 && p.y < b.y1 && world.inBox(p.x, p.z, b));
  const ceil = cam.ceilingAt(p.x, p.z, Math.min(p.y, focus.y));
  return { blocked: hits.length > 0, inside, aboveCeiling: p.y > ceil, dist: +len.toFixed(2), y: +p.y.toFixed(2) };
};
// Hooks for touch.js (on-screen controls)
window.__ctl = { Mini, keys, pressed, cam, game, touch, pause, resume, toMenu, Sound, prompt };

requestAnimationFrame(frame);
