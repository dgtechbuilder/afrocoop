// The classroom mini games you can play as a student, and the "rowdy class" meter they feed.
//
//  Paper basketball  hold to aim, follow the dotted line, throw into the dustbin in the corner by the teacher.
//  Desk Band         sit down and tap the desk on the beat. The more you hit, the more classmates join in.
//  Desk Dance        dance on a desk while points pile up, then hop down to keep them before the teacher turns round.
//
// Teachers follow the rules in ai.js. main.js calls the functions returned by createMinigames.
import * as THREE from "three";
import { dist2d } from "./nav.js";
import { propMesh } from "./models.js";
import { ROOMS } from "./world.js";

const GRAVITY = 9.8;
const POWER = 12.5; // throwing speed, m/s
// Looking down at your target still throws in a curve: how steeply, for a level camera and at most (radians)
const LOB = 0.72, STEEPEST = 0.68;
const BIN = { rim: 0.6, r: 0.31 }; // matches art/blender/minigames.py
const BIN_ROOM = 0.42; // space kept between the middle of the bin and the walls
const CLEAR = 2.3; // how far the bin stands from the front wall
const DOTS = 34;
const DESK_H = 0.78;
const RIOT_SECS = 12;
const BAND_BPM = 112; // the score's tempo (music.js), so your taps sit on the beat
const BAND_LEAD = 1.7; // seconds a note takes to reach the ring
const GOOD = 0.17, PERFECT = 0.075; // how close to the beat a tap must be, in seconds
// One round is eight beats; each character is half a beat
const PATTERNS = ["x.x.x.x.x.x.x...", "x.x.xxx.x.x.xxx.", "x.xxx.x.xxx.x.x.", "xxx.x.xxxxx.x.x.", "xxxxx.xxx.xxxxx."];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const $ = (id) => document.getElementById(id);

export function createMinigames({ game, W, scene, camera, touch, Sound, itemMesh, addScore, pop, banner, project }) {
  const world = W.w2;
  const free = (c) => !c.brain.out && !c.brain.detention && !["carried", "flying", "dazed"].includes(c.pose);
  const near = (x, z, y, r) => game.students.filter((s) => free(s) && dist2d(s.x, s.z, x, z, s.y, y) < r);

  // ---------------------------------------------------------------- the dustbins
  // One in each open class: from the board, walk to the wall, then along it to the corner away from the door. Then come
  // back along the side wall, so the teacher's desk doesn't hide the bin from the class.
  const bins = Object.entries(ROOMS).map(([room, R]) => {
    const { x, z, y } = R.board;
    const fx = Math.sin(R.boardYaw), fz = Math.cos(R.boardYaw);
    const go = (from, dx, dz) => {
      let d = 0;
      while (d < 12 && !world.walkBlocked(from.x, from.z, from.x + dx * (d + 0.05), from.z + dz * (d + 0.05), BIN_ROOM, y, y)) d += 0.05;
      return { x: from.x + dx * d, z: from.z + dz * d };
    };
    const wall = go({ x, z }, fx, fz);
    const [spot, side] = [1, -1].map((s) => [go(wall, fz * s, -fx * s), s])
      .sort((a, b) => Math.hypot(b[0].x - R.peek.x, b[0].z - R.peek.z) - Math.hypot(a[0].x - R.peek.x, a[0].z - R.peek.z))[0];
    const sx = fz * side, sz = -fx * side;
    const at = go({ x: spot.x - fx * CLEAR - sx, z: spot.z - fz * CLEAR - sz }, sx, sz);
    const mesh = propMesh("dustbin");
    mesh.position.set(at.x, y, at.z);
    scene.add(mesh);
    world.addTurned(at.x, at.z, 0.26, 0.26, 0, { tall: false, y0: y, h: BIN.rim });
    // The paper backboard, flat on the wall behind it
    let bx = at.x, bz = at.z, box = null;
    for (let d = 0; d < 1.6 && !box; d += 0.01) {
      bx = at.x + sx * d; bz = at.z + sz * d;
      box = world.boxes.find((b) => b.tall && y + 1.2 > b.y0 && y + 1.2 < b.y1 && world.inBox(bx, bz, b));
    }
    const board = propMesh("paperBoard");
    let yaw = Math.atan2(-sx, -sz);
    if (box) { // square to that wall: the wall's own axis nearest to the way out into the room
      const turn = Math.atan2(box.s, box.c);
      yaw = [0, 1, 2, 3].map((k) => turn + (k * Math.PI) / 2).sort((a, b) => Math.cos(b - yaw) - Math.cos(a - yaw))[0];
    }
    board.position.set(bx + Math.sin(yaw) * 0.03, y + 1.3, bz + Math.cos(yaw) * 0.03);
    board.rotation.set(0, yaw, 0.03);
    scene.add(board);
    return { room, x: at.x, z: at.z, y, rim: y + BIN.rim, side, mesh, board, balls: [] };
  });
  const binFor = (p) => bins.find((b) => dist2d(p.x, p.z, b.x, b.z, p.y, b.y) < 16 && !world.sightBlocked(p.x, p.z, b.x, b.z, p.y, b.y)) || null;

  // ---------------------------------------------------------------- how paper flies
  // Used by the real throw and by the dotted guide, so the guide never lies.
  function fly(o, dt) {
    o.px = o.pos.x; o.py = o.pos.y; o.pz = o.pos.z;
    o.pos.x += o.vel.x * dt;
    o.pos.z += o.vel.z * dt;
    o.pos.y += o.vel.y * dt - (GRAVITY / 2) * dt * dt;
    o.vel.y -= GRAVITY * dt;
  }
  // Did it just drop past the rim of a bin? Returns { bin, inside } or null.
  function crossedRim(o) {
    for (const b of bins) {
      if (!(o.py > b.rim && o.pos.y <= b.rim)) continue;
      const k = (o.py - b.rim) / (o.py - o.pos.y);
      const d = Math.hypot(o.px + (o.pos.x - o.px) * k - b.x, o.pz + (o.pos.z - o.pz) * k - b.z);
      if (d < BIN.r + 0.1) return { bin: b, inside: d < BIN.r };
    }
    return null;
  }
  // Off the paper backboard and down into the bin
  function bank(o) {
    if (o.banked) return false;
    const b = bins.find((c) => Math.hypot(o.pos.x - c.x, o.pos.z - c.z) < 0.85 && o.pos.y > c.rim + 0.2 && o.pos.y < c.rim + 1.4);
    if (!b) return false;
    o.pos.set(o.px, o.py, o.pz);
    const up = 0.8, t = (up + Math.sqrt(up * up + 2 * GRAVITY * (o.pos.y - b.rim))) / GRAVITY;
    o.vel.set((b.x - o.pos.x) / t, up, (b.z - o.pos.z) / t);
    o.banked = true;
    return true;
  }
  const blocked = (pos) => world.pointInTall(pos.x, pos.z, pos.y) || pos.y > W.ceilingAt(pos.x, pos.z, pos.y - 0.3);
  function hitsChar(pos, owner) {
    for (const c of game.chars) {
      if (c === owner || c.pose === "carried" || c.pose === "flying") continue;
      const s = c.root.scale.y;
      const cy = c.y + c.lift + (c.pose === "sit" ? 0.85 : c.pose === "mat" ? 0.55 : 0.78) * s;
      const dx = pos.x - c.x, dz = pos.z - c.z;
      if (dx * dx + dz * dz < (0.36 * s) ** 2 && Math.abs(pos.y - cy) < 0.6 * s) return c;
    }
    return null;
  }

  // ---------------------------------------------------------------- aiming
  const dotMesh = new THREE.InstancedMesh(new THREE.SphereGeometry(0.045, 8, 6), new THREE.MeshBasicMaterial({ toneMapped: false, depthTest: false, transparent: true }), DOTS);
  dotMesh.frustumCulled = false;
  dotMesh.visible = false;
  dotMesh.setColorAt(0, new THREE.Color("#ffffff"));
  const ring = new THREE.Mesh(new THREE.RingGeometry(0.13, 0.19, 24), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.9, side: THREE.DoubleSide, depthWrite: false, depthTest: false, toneMapped: false }));
  dotMesh.renderOrder = ring.renderOrder = 5;
  ring.rotation.x = -Math.PI / 2;
  ring.visible = false;
  scene.add(dotMesh, ring);
  const TINT = { bin: new THREE.Color("#3ddc68"), teacher: new THREE.Color("#ff5a36"), student: new THREE.Color("#ffd23f"), none: new THREE.Color("#ffffff") };
  const obj = new THREE.Object3D();
  const sim = { pos: new THREE.Vector3(), vel: new THREE.Vector3() };
  let aim = null; // { from, vel, path, target, bin }

  function plan(p, dir) {
    const from = new THREE.Vector3(p.x + dir.x * 0.25, p.y + p.lift + (p.pose === "sit" ? 1.7 : 1.75) * p.root.scale.y, p.z + dir.z * 0.25);
    const flat = Math.hypot(dir.x, dir.z) || 1, rise = Math.min(STEEPEST, LOB + Math.asin(dir.y) * 1.6);
    const vel = new THREE.Vector3((dir.x / flat) * Math.cos(rise), Math.sin(rise), (dir.z / flat) * Math.cos(rise)).multiplyScalar(POWER);
    // A small nudge towards the bin when the throw is already nearly right
    const b = binFor(p);
    const dy = b ? vel.y * vel.y + 2 * GRAVITY * (from.y - b.rim) : -1;
    if (dy > 0) {
      const t = (vel.y + Math.sqrt(dy)) / GRAVITY;
      if (Math.hypot(from.x + vel.x * t - b.x, from.z + vel.z * t - b.z) < (touch.on || window.Pad?.active ? 1 : 0.7)) {
        vel.x = (b.x - from.x) / t;
        vel.z = (b.z - from.z) / t;
      }
    }
    sim.pos.copy(from); sim.vel.copy(vel); sim.banked = false;
    const path = [from.clone()];
    let target = "none", bin = null, who = null;
    for (let i = 0; i < 180; i++) {
      fly(sim, 1 / 60);
      const rim = crossedRim(sim);
      if (rim) { if (rim.inside) { target = "bin"; bin = rim.bin; } path.push(sim.pos.clone()); break; }
      who = hitsChar(sim.pos, p);
      if (who) { target = who.isTeacher ? "teacher" : "student"; path.push(sim.pos.clone()); break; }
      if (blocked(sim.pos) && !bank(sim)) break;
      if (sim.pos.y < world.surface(sim.pos.x, sim.pos.z, sim.pos.y + 0.5) + 0.06) break;
      path.push(sim.pos.clone());
    }
    return { from, vel, path, target, bin, who };
  }
  function drawGuide() {
    const { path, target } = aim;
    // Dots a fixed distance apart, walking slowly towards the target
    const step = 0.34;
    let want = (game.now * 0.9) % step, along = 0, n = 0;
    for (let i = 1; i < path.length && n < DOTS; i++) {
      const a = path[i - 1], b = path[i], d = a.distanceTo(b);
      while (want <= along + d && n < DOTS) {
        obj.position.lerpVectors(a, b, (want - along) / d);
        // Bigger far away, so the end of the line stays readable
        obj.scale.setScalar(Math.min(1, 0.45 + want) * Math.max(1, camera.position.distanceTo(obj.position) / 5));
        obj.updateMatrix();
        dotMesh.setMatrixAt(n, obj.matrix);
        dotMesh.setColorAt(n++, TINT[target]);
        want += step;
      }
      along += d;
    }
    dotMesh.count = n;
    dotMesh.instanceMatrix.needsUpdate = dotMesh.instanceColor.needsUpdate = true;
    dotMesh.visible = true;
    ring.position.copy(path[path.length - 1]);
    ring.position.y += 0.02;
    ring.scale.setScalar((target === "bin" ? 1.7 : 1) * (1 + Math.sin(game.now * 9) * 0.1));
    ring.material.color.copy(TINT[target]);
    ring.visible = true;
  }
  function stopAim() {
    if (aim && game.player && game.player.acting === "aim") game.player.action = null;
    aim = null;
    dotMesh.visible = ring.visible = false;
  }

  // ---------------------------------------------------------------- baskets
  function basket(pr, bin) {
    const p = game.player;
    if (bin.balls.length < 9) {
      const m = itemMesh(pr.kind), a = bin.balls.length * 2.4;
      m.position.set(bin.x + Math.cos(a) * 0.12, bin.y + 0.2 + bin.balls.length * 0.035, bin.z + Math.sin(a) * 0.12);
      m.rotation.set(a, a * 2, 0);
      scene.add(m);
      bin.balls.push(m);
    }
    Sound.play("swish");
    if (pr.owner !== p || game.mode !== "student") return;
    const d = Math.hypot(pr.from.x - bin.x, pr.from.z - bin.z);
    const far = d > 7.5;
    game.stats.baskets++;
    game.streak++;
    game.stats.bestStreak = Math.max(game.stats.bestStreak, game.streak);
    const label = (far ? "THREE-POINTER!" : pr.banked ? "OFF THE BOARD!" : "SWISH!") + (game.streak > 1 ? ` ${game.streak} in a row` : "");
    addScore(Math.round(30 + d * 8) + (far ? 40 : 0) + (pr.banked ? 20 : 0) + 20 * Math.min(5, game.streak - 1), bin.x, bin.rim + 0.7, bin.z, label, true);
    if (game.streak === 3) banner("ON FIRE!", "Three in a row", 1.5);
    rowdy(9 + 3 * Math.min(4, game.streak));
    game.chaosEvent(p, p.x, p.z, "basket");
    game.noise(p, p.x, p.z, 0.3);
    cheer(p, 7, 0.6);
  }
  function missed(pr) {
    if (pr.owner !== game.player || !pr.wantBin || pr.scored) return;
    pr.wantBin = false;
    if (game.streak > 1) pop(pr.pos.x, pr.pos.y + 0.6, pr.pos.z, "Streak over", "#ffffff");
    game.streak = 0;
  }
  function cheer(at, r, chance) {
    for (const s of near(at.x, at.z, at.y, r)) if (!s.brain.rival && !s.action && Math.random() < chance) s.play(s.pose === "sit" ? "drum" : "cheer", rand(0.8, 1.7));
  }

  // ---------------------------------------------------------------- how rowdy the class is
  function rowdy(n) {
    if (game.mode !== "student" || game.riot > 0) return;
    game.rowdy = Math.min(100, game.rowdy + n / (1 + 0.6 * game.riots));
    if (game.rowdy < 100) return;
    game.riot = RIOT_SECS;
    game.riots++;
    banner("RIOT!", "Paper war! Double points", 2.4);
    Sound.play("riot");
    cheer(game.player, 14, 1);
  }
  let warT = 0;
  function crowd(dt) {
    if (game.mode !== "student") return;
    if (game.riot > 0) {
      game.riot -= dt;
      game.rowdy = 20 + 80 * Math.max(0, game.riot / RIOT_SECS);
      if (game.riot <= 0) { game.riot = 0; game.rowdy = 20; }
    } else game.rowdy = Math.max(0, game.rowdy - dt * 1.1);
    warT -= dt;
    if (warT > 0 || game.rowdy < 30) return;
    // Classmates start throwing paper by themselves, which is cover for you
    warT = game.riot > 0 ? rand(0.2, 0.45) : rand(2.2, 3.6) * (1.35 - game.rowdy / 100);
    const p = game.player;
    const kids = near(p.x, p.z, p.y, 13).filter((s) => (s.pose === "sit" || s.pose === "stand") && !s.brain.rival && !s.brain.prefect && s.brain.state !== "settle");
    if (kids.length < 2) return;
    const a = pick(kids);
    const others = kids.filter((s) => s !== a && !world.sightBlocked(a.x, a.z, s.x, s.z, a.y, s.y));
    const teacher = game.riot > 0 && Math.random() < 0.12 && game.teachers.find((t) => !t.brain.busy && dist2d(t.x, t.z, a.x, a.z, t.y, a.y) < 10 && !world.sightBlocked(a.x, a.z, t.x, t.z, a.y, t.y));
    if (teacher) game.npcThrow(a, teacher);
    else if (others.length) game.npcThrow(a, pick(others));
    if (Math.random() < 0.4) cheer(a, 3, 0.7);
  }

  // ---------------------------------------------------------------- watching the teacher
  // "look": a teacher can see you now. "turn": one is about to turn round from the board. null: all clear.
  function danger() {
    const p = game.player;
    let turn = false;
    for (const t of game.teachers) {
      const b = t.brain;
      if (b.busy) continue;
      if (b.seesPlayer) return "look";
      if (((b.state === "board" && b.timer < 0.9) || (b.state === "face" && b.turning)) && dist2d(t.x, t.z, p.x, p.z, t.y, p.y) < 16 && !world.sightBlocked(t.x, t.z, p.x, p.z, t.y, p.y)) turn = true;
    }
    return turn ? "turn" : null;
  }

  // ---------------------------------------------------------------- Desk Band
  let mini = null; // the game being played: { kind: "band" | "dance", ... }
  const panel = $("mini"), lane = $("mini-lane"), title = $("mini-title"), info = $("mini-info");
  function open(kind) {
    stopAim();
    panel.className = kind;
    document.body.classList.add("mini-on");
    lane.querySelectorAll(".note").forEach((n) => n.remove());
  }
  function startBand() {
    open("band");
    mini = { kind: "band", t: 0, next: 0, round: 0, streak: 0, best: 0, miss: 0, joined: 1, notes: [] };
    // Line the first note up with the music, if it is playing
    const wait = Sound.beatIn();
    mini.next = BAND_LEAD + (wait === null ? 0 : (wait - BAND_LEAD % (60 / BAND_BPM) + 60 / BAND_BPM) % (60 / BAND_BPM));
    addRound();
  }
  function addRound() {
    const half = 30 / BAND_BPM, pat = PATTERNS[Math.min(mini.round, PATTERNS.length - 1)];
    [...pat].forEach((c, i) => { if (c === "x") mini.notes.push({ at: mini.next + i * half, round: mini.round }); });
    mini.next += pat.length * half;
    mini.round++;
  }
  function drop(n) { if (n.el) n.el.remove(); mini.notes.splice(mini.notes.indexOf(n), 1); }
  function band(dt, tap) {
    const p = game.player, eyes = danger() === "look";
    mini.t += dt;
    if (mini.next - mini.t < BAND_LEAD + 0.2) {
      addRound();
      if (mini.best) { addScore(10 * Math.min(6, mini.round), p.x, p.y + 1.9, p.z, `round ${mini.round - 1}!`, true); rowdy(5); }
    }
    if (tap) {
      p.play("bang", 0.16);
      Sound.play("bang");
      p.actingUntil = Math.max(p.actingUntil || 0, game.now + 0.28);
      const n = mini.notes.reduce((a, b) => (!a || Math.abs(b.at - mini.t) < Math.abs(a.at - mini.t) ? b : a), null);
      const off = n ? Math.abs(n.at - mini.t) : 9;
      if (off <= GOOD) {
        drop(n);
        mini.streak++; mini.miss = 0;
        mini.best = Math.max(mini.best, mini.streak);
        game.stats.bandBest = Math.max(game.stats.bandBest, mini.streak);
        const perfect = off <= PERFECT;
        addScore((perfect ? 4 : 2) + Math.round(mini.joined / 2), p.x, p.y + 1.8, p.z, perfect ? "PERFECT" : "good", true);
        flash(perfect ? "perfect" : "good");
        rowdy(perfect ? 1.8 : 1.2);
        // Every fourth hit in a row brings in another classmate
        if (mini.streak % 4 === 0) {
          mini.joined = Math.min(12, mini.joined + 1);
          game.chaosEvent(p, p.x, p.z, "noise");
        }
        const kids = near(p.x, p.z, p.y, 9).filter((s) => s.pose === "sit" && !s.brain.rival && !s.brain.prefect);
        for (const s of kids.slice(0, mini.joined)) if (!s.action) s.play("drum", rand(0.7, 1.2));
        // With a big band the noise could be coming from anyone
        if (mini.streak % 3 === 0) {
          const from = mini.joined > 2 && kids.length && Math.random() < 0.7 ? pick(kids.slice(0, mini.joined)) : p;
          game.noise(from, from.x, from.z, Math.min(1, 0.25 + mini.joined * 0.08));
        }
      } else miss();
    }
    if (!mini) return;
    for (const n of [...mini.notes]) if (mini && mini.t - n.at > GOOD) { drop(n); if (!eyes) miss(); } // resting while a teacher looks is free
    if (!mini) return;
    title.textContent = eyes ? "STOP! Teacher is looking" : `DESK BAND · round ${mini.round > 1 ? mini.round - 1 : 1}`;
    info.textContent = mini.streak ? `${mini.streak} in a row · ${mini.joined} drumming` : `Tap ${tapKey()} when a dot reaches the ring`;
    lane.classList.toggle("stop", eyes);
    const w = lane.clientWidth;
    for (const n of mini.notes) {
      const k = (n.at - mini.t) / BAND_LEAD;
      if (k > 1) continue;
      if (!n.el) { n.el = document.createElement("i"); n.el.className = "note"; lane.appendChild(n.el); }
      n.el.style.transform = `translateX(${34 + k * (w - 34)}px)`;
    }
  }
  function miss() {
    if (mini.streak > 3) flash("miss");
    mini.streak = 0;
    mini.joined = Math.max(1, mini.joined - 1);
    if (++mini.miss >= 5) { pop(game.player.x, game.player.y + 1.9, game.player.z, "Lost the beat", "#ffffff"); stop(); }
  }
  const hitRing = $("mini-ring");
  function flash(cls) { hitRing.className = ""; void hitRing.offsetWidth; hitRing.className = cls; }
  const tapKey = () => (touch.on ? "TAP!" : window.Pad?.active ? window.Pad.name(3) : "R");
  const gameKey = () => (touch.on ? "HOP DOWN" : window.Pad?.active ? window.Pad.name(5) : "G");

  // ---------------------------------------------------------------- Desk Dance
  const deskNear = (p) => W.deskTops.filter((d) => dist2d(p.x, p.z, d.x, d.z, p.y, d.y) < 1.6)
    .sort((a, b) => dist2d(p.x, p.z, a.x, a.z) - dist2d(p.x, p.z, b.x, b.z)).find((d) => !game.chars.some((c) => c !== p && c.lift && dist2d(c.x, c.z, d.x, d.z) < 0.6));
  function startDance(p, desk) {
    open("dance");
    mini = { kind: "dance", t: 0, pot: 0, mult: 1, tick: 0, shout: 1, back: { x: p.x, z: p.z } };
    p.x = desk.x; p.z = desk.z; p.lift = DESK_H; p.pose = "dance"; p.path = null;
    p.play("dance", 0);
    Sound.play("shove");
    game.chaosEvent(p, p.x, p.z, "dance");
  }
  function dance(dt) {
    const p = game.player;
    mini.t += dt;
    if (!p.action) p.play("dance", 0);
    p.actingUntil = game.now + 0.2;
    mini.mult = Math.min(5, 1 + Math.floor(mini.t / 2.2));
    mini.pot += dt * 14 * mini.mult;
    rowdy(dt * (1.5 + mini.mult * 0.8));
    mini.tick -= dt;
    if (mini.tick <= 0) {
      mini.tick = 1.1;
      Sound.play("chant", Math.min(1, mini.mult / 5), mini.mult * 2);
      game.noise(p, p.x, p.z, 0.2 + mini.mult * 0.1);
      cheer(p, 4 + mini.mult, 0.5);
      if (mini.mult > 1 && Math.random() < 0.5) {
        game.chaosEvent(p, p.x, p.z, "dance");
        const kids = near(p.x, p.z, p.y, 7);
        if (kids.length) game.say(pick(kids), pick(["Dance! Dance!", "Weeeh!", "Go! Go! Go!", "Haiya!", "Shake it!"]), 1.2);
      }
    }
    const eyes = danger();
    title.textContent = eyes === "look" ? "GET DOWN!" : eyes === "turn" ? "They're turning round!" : `DESK DANCE · x${mini.mult}`;
    info.textContent = `${gameKey()} to keep ${Math.round(mini.pot)} points`;
    lane.classList.toggle("stop", !!eyes);
    $("mini-pot").style.width = Math.min(100, (mini.t / 11) * 100) + "%";
  }

  // Ends whatever is being played. keep: dance points are banked, otherwise they are lost.
  function stop(keep = false) {
    stopAim();
    if (!mini) return;
    const p = game.player, m = mini;
    mini = null;
    panel.className = "hidden";
    document.body.classList.remove("mini-on");
    lane.classList.remove("stop");
    if (m.kind === "dance") {
      p.lift = 0;
      if (p.pose === "dance") p.pose = "stand";
      p.x = m.back.x; p.z = m.back.z;
      p.actingUntil = Math.min(p.actingUntil, game.now);
      if (keep && m.pot >= 5) {
        game.stats.danceBest = Math.max(game.stats.danceBest, Math.round(m.pot));
        addScore(Math.round(m.pot), p.x, p.y + 1.9, p.z, "banked!", true);
      } else if (m.pot >= 5) pop(p.x, p.y + 2.2, p.z, `Lost ${Math.round(m.pot)}`, "#ff8a70");
    }
    if (p && ["dance", "bang"].includes(p.acting)) p.action = null;
  }

  // ---------------------------------------------------------------- called by main.js
  const warn = $("warn"), mark = $("bin-mark");
  const markPos = new THREE.Vector3();
  return {
    bins, fly, crossedRim, bank, blocked, hitsChar, basket, missed, rowdy, stop, stopAim, danger,
    get aim() { return aim; },
    get playing() { return mini ? mini.kind : null; },
    get debug() { return mini; },
    reset() {
      stop();
      for (const b of bins) { for (const m of b.balls) scene.remove(m); b.balls.length = 0; }
      warn.className = mark.className = "";
      warT = 0;
    },
    // What the PLAY button would start here
    offer(p) { return mini ? null : p.pose === "sit" ? "band" : p.pose === "stand" && deskNear(p) ? "dance" : null; },
    start(p) {
      if (p.pose === "sit") startBand();
      else { const d = deskNear(p); if (d) startDance(p, d); }
    },
    // Runs the current mini game for one frame
    play(dt, { tap, leave }) {
      if (leave) return stop(true);
      if (mini.kind === "band") band(dt, tap); else dance(dt);
    },
    aimWith(p, dir) {
      aim = plan(p, dir);
      if (p.acting !== "aim") p.play("aim", 0);
      drawGuide();
    },
    // Lets go of the throw: returns what was planned
    release() { const a = aim; stopAim(); return a; },
    update(dt) { crowd(dt); },
    overlay() {
      const p = game.player, on = game.mode === "student" && game.playerFree();
      const eyes = on && (aim || game.held) && !mini ? danger() : null;
      warn.className = eyes ? "show " + eyes : "";
      if (eyes) warn.textContent = eyes === "look" ? "👀 Teacher is looking" : "⚠ Turning round!";
      const b = on && (aim || game.held) ? binFor(p) : null;
      const s = b && project(markPos.set(b.x, b.rim + 0.75, b.z));
      mark.className = s && s.visible ? "show" : "";
      if (s && s.visible) {
        mark.style.left = s.x + "px"; mark.style.top = Math.max(s.y, 124) + "px";
        mark.textContent = `🗑 ${Math.round(Math.hypot(p.x - b.x, p.z - b.z))} m`;
      }
    },
  };
}
