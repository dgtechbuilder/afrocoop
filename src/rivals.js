// AI players for Noise Makers. They sit on top of the ordinary classmates in ai.js.
//
//  RivalBrain   (you are a student)  three other "players" competing with you for chaos points. They pick up, throw,
//               shove, drum, run and get caught by exactly the rules you have, including three strikes and out.
//  HiderBrain   (you are the teacher) the hidden troublemakers. They watch where you look, act innocent, cover for
//               each other, slip away when you get close and sometimes panic.
//  PartnerBrain (you are the teacher) the other teacher plays on your side and calls out what she sees.
//
// They feel human because they are limited like one: they notice a teacher late, misjudge risk, miss throws,
// hold grudges and get greedy when they fall behind.
import { dist2d } from "./nav.js";
import { WANDER } from "./world.js";
import { StudentBrain, TeacherBrain } from "./ai.js";

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const angleTo = (from, x, z) => Math.atan2(x - from.x, z - from.z);

const CASUAL = 2.4; // teachers take a moment to notice, so the AI players push their luck by this much and still get caught at times
// react: seconds to notice a teacher. bold: willingness to act while it is risky. aim: throw spread in metres.
// pest: how much they like picking on you. drum: how much they like drumming. chat: how talkative they are.
export const CAST = [
  { name: "tendai_tricks", color: "#8e44ad", react: 0.45, bold: 0.35, aim: 0.3, pest: 0.55, drum: 0.3, chat: 1 },
  { name: "WamboRush", color: "#c0392b", react: 0.6, bold: 0.7, aim: 0.42, pest: 0.4, drum: 0.45, chat: 0.8 },
  { name: "zuri.plays", color: "#1e8449", react: 0.3, bold: 0.12, aim: 0.18, pest: 0.15, drum: 0.35, chat: 0.5 },
  { name: "nal3di", color: "#2e5fa8", react: 0.25, bold: 0.25, aim: 0.12, pest: 0.25, drum: 0.2, chat: 0.2 },
  { name: "babaBaraka", color: "#d35400", react: 0.85, bold: 0.5, aim: 0.55, pest: 0.3, drum: 0.8, chat: 0.9 },
  { name: "KofiClutch", color: "#9a7d0a", react: 0.4, bold: 0.3, aim: 0.24, pest: 0.3, drum: 0.3, chat: 0.6 },
];

// Troublemakers beyond the named cast, so any number can hide in the crowd
const EXTRA_NAMES = ["Baraka", "Chidi", "Akinyi", "Thabo", "Efua", "Juma", "Nia", "Kofi", "Wairimu", "Sekou", "Lindiwe", "Otieno", "Amina", "Tunde", "Zawadi", "Musa", "Adjoa", "Kamau", "Fatou", "Sizwe"];
const EXTRA_COLORS = ["#8e44ad", "#c0392b", "#1e8449", "#2e5fa8", "#d35400", "#9a7d0a"];
export function troubleCast(n) {
  const named = [...CAST].sort(() => Math.random() - 0.5), names = [...EXTRA_NAMES].sort(() => Math.random() - 0.5);
  return Array.from({ length: n }, (_, i) => named[i] || {
    name: names[(i - named.length) % names.length], color: EXTRA_COLORS[i % EXTRA_COLORS.length],
    react: rand(0.3, 0.8), bold: rand(0.12, 0.6), aim: rand(0.15, 0.5), pest: rand(0.15, 0.5), drum: rand(0.2, 0.7), chat: rand(0.2, 0.9),
  });
}

const TALK = {
  start: ["gl hf", "I'm taking first place today", "nobody snitch", "back row gang"],
  hit: ["headshot", "haha got him", "that's how you do it", "clean"],
  hitYou: ["oops, my hand slipped", "that was for you", "say hi to paper", "did that hurt?"],
  teacher: ["I HIT THE TEACHER", "worth it", "did everyone see that??"],
  revenge: ["ok it's on", "you started it", "I saw that", "remember this one"],
  close: ["that was close", "act normal act normal", "he looked right at me"],
  caught: ["nooo", "it wasn't me!!", "I was reading sir", "ah come on"],
  back: ["I'm back", "ok, quieter this time", "that mat is itchy"],
  out: ["gg, my mum is coming", "ok ok, you got me", "gg"],
  youCaught: ["hahaha they got you", "rip", "thanks for the distraction"],
};
export const talkLine = (key) => pick(TALK[key]);

function nextTo(game, { x, z, y }) { // the aisle spot nearest to a desk item
  let best = null, bd = 1.3;
  for (const s of game.seats) { const d = dist2d(s.ax, s.az, x, z, s.y, y); if (d < bd) { bd = d; best = s; } }
  return best ? [best.ax, best.az] : [x, z];
}

// ---------------------------------------------------------------- other players competing with you
export class RivalBrain extends StudentBrain {
  constructor(ch, game, persona) {
    super(ch, game, {});
    this.rival = true;
    this.p = persona; this.name = persona.name; this.color = persona.color;
    this.score = 0; this.loose = 0; this.calmT = 0; this.combo = 0; this.comboT = 0; this.strikes = 0; this.hits = 0;
    this.held = null; this.caughtBy = null; this.grudge = null; this.mood = 0;
    this.dangerT = 0; this.safeT = 1; this.alert = false; this.exposed = false; this.reckless = false; this.writing = new Map();
    this.plan = null; this.planT = 0; this.drumming = 0; this.drumTick = 0; this.drumPts = 0;
    this.talkT = rand(4, 12);
    ch.actingUntil = 0; ch.running = false;
  }
  get free() { return !this.out && !this.gone && !this.detention && !this.caughtBy && !["carried", "flying", "dazed"].includes(this.ch.pose); }
  talk(key, force) {
    if (!force && (this.talkT > 0 || Math.random() > this.p.chat)) return;
    this.talkT = rand(9, 18);
    this.game.chat(this, talkLine(key));
  }
  award(base, label) {
    this.combo++; this.comboT = 6;
    const pts = Math.round(base * (1 + Math.min(4, this.combo - 1) * 0.5));
    this.loose += pts;
    this.game.popAt(this.ch, `+${pts}${label ? " " + label : ""}`, this.color);
  }

  // What this player believes about the teachers. They need time to notice one, and time to trust it is clear.
  sense(dt) {
    let seen = false;
    this.exposed = false; // is any teacher in the room likely to look this way soon?
    for (const t of this.game.teachers) {
      const b = t.brain;
      if (b.busy) continue;
      if (b.canSee(this.ch)) seen = true;
      // a teacher who has just started writing on the board is the best moment there is; it does not last
      const at = this.writing.get(t) || 0;
      this.writing.set(t, b.state === "board" ? at + dt : 0);
      if (dist2d(t.x, t.z, this.ch.x, this.ch.z, t.y, this.ch.y) < 15 && !this.game.world.sightBlocked(t.x, t.z, this.ch.x, this.ch.z, t.y, this.ch.y) && (b.state !== "board" || at > 2.6 + this.p.bold * 2)) this.exposed = true;
    }
    this.dangerT = seen ? this.dangerT + dt : 0;
    this.safeT = seen ? 0 : this.safeT + dt;
    const was = this.alert;
    if (this.dangerT > this.p.react * CASUAL * (1 + this.mood * 0.5)) this.alert = true;
    else if (this.safeT > 0.35 + (1 - this.p.bold) * 0.6) this.alert = false;
    if (!was && this.alert && this.game.now < this.ch.actingUntil + 1.2) this.talk("close");
  }
  get dare() { return !this.alert && (!this.exposed || this.reckless); }
  gamble() { this.reckless = Math.random() < this.p.bold * (0.3 + this.mood * 0.4) * [1, 0.7, 0.25][Math.min(2, this.strikes)]; }

  wronged(by) {
    if (!by || by === this.ch || by.isTeacher) return;
    this.grudge = by; this.grudgeT = this.game.now + 45;
    if (by === this.game.player) this.talk("revenge", Math.random() < 0.6);
  }
  onHit(kind) {
    super.onHit(kind);
    this.stopDrum();
    if (this.state === "stalk") { this.state = "idle"; this.timer = 0.5; }
  }

  // Same rule as you: points are loose until they sit still, and being thrown out drops them.
  bank(dt) {
    const still = this.ch.pose === "sit" && this.drumming <= 0 && this.game.now > this.ch.actingUntil;
    this.calmT = still && this.loose >= 1 ? this.calmT + dt : 0;
    if (this.calmT < 1.6) return;
    this.score += this.loose; this.loose = 0; this.calmT = 0; this.combo = 0;
  }
  // Bold players carry more before they cash in, and everyone wants to be sat down before the bell
  get wantsToBank() { return this.loose > 90 + this.p.bold * 260 || (this.loose > 0 && this.game.timeLeft < 28); }

  // Whenever they are at a loose end (arrived, bored of a seat) they pick something to do.
  chooseNext() {
    const g = this.game, ch = this.ch;
    this.plan = null;
    if (this.grudge && g.now > this.grudgeT) this.grudge = null;
    if (this.wantsToBank) return this.sitDown(false);
    if (this.alert && Math.random() > this.p.bold) return this.blend();
    if (!this.held) {
      if (Math.random() < this.p.drum * 0.6) return this.sitDown(true);
      const near = g.items.filter((i) => i.available).map((i) => [dist2d(ch.x, ch.z, i.x, i.z, ch.y, i.y) + rand(0, 3), i]).sort((a, b) => a[0] - b[0])[0];
      if (!near) return this.sitDown(true);
      this.plan = { kind: "item" };
      const [x, z] = nextTo(g, near[1]);
      return this.go(x, z, null, near[1].y);
    }
    const v = this.moveOn ? null : this.victim();
    this.moveOn = false;
    if (v) return this.stalk(v);
    // nobody worth it here: change room
    const h = pick(WANDER);
    this.go(h.x + rand(-0.5, 0.5), h.z + rand(-0.5, 0.5), null, h.y);
  }
  go(x, z, then, y = this.ch.y) {
    y = this.game.world.surface(x, z, y);
    if (this.ch.pose === "sit") this.standUp();
    this.goTo(x, z, then || (() => this.chooseNext()), !this.alert && Math.random() < 0.55 ? rand(3, 3.5) : 1.45, y);
  }
  sitDown(drum) {
    const ch = this.ch, g = this.game;
    if (ch.pose === "sit") { this.state = "seated"; this.timer = rand(3, 8); this.wantDrum = drum; return; }
    const free = g.freeSeats(ch).sort((a, b) => dist2d(ch.x, ch.z, a.ax, a.az, ch.y, a.y) - dist2d(ch.x, ch.z, b.ax, b.az, ch.y, b.y)).slice(0, 4);
    if (!free.length) { this.state = "hang"; this.timer = rand(2, 4); return; }
    const s = pick(free); s.reserved = ch; this.wantDrum = drum;
    this.go(s.ax, s.az, () => { if (!s.occupant) this.settleInto(s); else { s.reserved = null; this.chooseNext(); } }, s.y);
  }
  sitAt(seat) { super.sitAt(seat); seat.reserved = null; this.timer = rand(3, 8); }
  blend() { // look busy until the coast is clear
    if (Math.random() < 0.55) return this.sitDown(Math.random() < this.p.drum);
    this.state = this.ch.pose === "sit" ? "seated" : "hang"; this.timer = rand(1.5, 4);
    this.ch.headYawTarget = rand(-0.8, 0.8);
  }

  victim() {
    const g = this.game, ch = this.ch;
    let best = null, bs = -Infinity;
    const look = (c, base) => {
      const d = dist2d(c.x, c.z, ch.x, ch.z, c.y, ch.y);
      if (c === ch || d > 11 || ["carried", "flying", "dazed"].includes(c.pose) || g.world.sightBlocked(ch.x, ch.z, c.x, c.z, ch.y, c.y)) return;
      const s = base - Math.abs(d - 4) * 6 + rand(0, 30) + (c === this.grudge ? 90 : 0);
      if (s > bs) { bs = s; best = c; }
    };
    for (const s of g.students) if (!s.brain.out && !s.brain.detention) look(s, s.brain.rival ? 45 : 25);
    if (g.playerFree()) look(g.player, 20 + this.p.pest * 60);
    // 150 points for a teacher with their back turned: tempting, more so when losing
    for (const t of g.teachers) if (!t.brain.busy && !t.brain.canSee(ch, 14, 1.2)) look(t, 20 + (this.p.bold + this.mood) * 70);
    return best;
  }
  stalk(v) { this.state = "stalk"; this.target = v; this.planT = rand(6, 12); this.aimT = rand(0.3, 0.8); this.gamble(); }
  stopDrum() { this.drumming = 0; if (this.ch.acting === "drum") this.ch.action = null; }

  update(dt) {
    const ch = this.ch, g = this.game;
    this.talkT -= dt; this.comboT -= dt;
    if (this.comboT <= 0) this.combo = 0;
    ch.running = false;
    if (!this.free) return;
    this.sense(dt);
    // mood: 0 relaxed, 1 desperate for points
    this.bank(dt);
    const top = Math.max(g.score, ...g.rivals.map((r) => r.brain.score));
    this.mood = Math.max(0, Math.min(1, (top - this.score - 200) / 900)) * Math.min(1, g.elapsed / 120);
    if (this.state === "stalk") this.stalking(dt);
    else if (this.state === "seated" && (this.drumming > 0 || this.wantDrum)) this.drumAlong(dt);
    super.update(dt);
    if (this.state !== "walking") return;
    if (this.alert && this.speed > 1.6) this.speed = 1.45; // stop running when a teacher is looking
    ch.running = this.speed > 2.4;
    this.grab();
    // a shove on the way past is free points
    if (!this.alert && !this.exposed && this.safeT > 0.5 && Math.random() < dt * (0.35 + this.p.bold * 0.5)) this.shoveSomeone();
  }
  grab() {
    if (this.held) return;
    for (const it of this.game.items) if (it.available && dist2d(this.ch.x, this.ch.z, it.x, it.z, this.ch.y, it.y) < 1.3) {
      this.held = this.game.takeItem(this.ch, it);
      if (this.plan) { this.ch.path = null; this.then = null; this.state = "idle"; this.timer = rand(0.2, 0.6); }
      return;
    }
  }
  shoveSomeone() {
    const g = this.game, ch = this.ch;
    const all = g.playerFree() && g.player.pose === "stand" ? g.students.concat([g.player]) : g.students;
    const v = all.find((s) => s !== ch && s.pose === "stand" && !s.brain.detention && s.brain.state !== "settle" && dist2d(s.x, s.z, ch.x, ch.z, s.y, ch.y) < 1.3);
    if (!v) return;
    ch.yaw = angleTo(ch, v.x, v.z);
    g.shove(ch, v);
    ch.actingUntil = g.now + 0.9;
    this.award(30);
  }
  stalking(dt) {
    const g = this.game, ch = this.ch, v = this.target;
    this.planT -= dt;
    const d = dist2d(ch.x, ch.z, v.x, v.z, ch.y, v.y);
    if (this.planT <= 0) this.moveOn = true; // no chance here: try somewhere else
    if (this.planT <= 0 || d > 12 || !this.held || ["carried", "flying"].includes(v.pose) || g.world.sightBlocked(ch.x, ch.z, v.x, v.z, ch.y, v.y)) { this.state = "idle"; this.timer = 0.2; return; }
    if (!this.dare) { ch.headYawTarget = Math.sin(g.now * 0.7) * 0.5; this.aimT = Math.max(this.aimT, 0.3); return; } // act innocent
    if (ch.pose === "stand") ch.faceToward(v.x - ch.x, v.z - ch.z, dt, 9);
    this.aimT -= dt * (1 + this.mood);
    if (this.aimT > 0) return;
    const h = this.held; this.held = null;
    g.rivalThrow(ch, v, h, this.p.aim * (0.6 + d / 8));
    ch.actingUntil = g.now + 0.9;
    this.state = "idle"; this.timer = rand(0.5, 1.1);
  }
  landedHit(c) { // called by the game when their throw connects
    this.hits++;
    if (c.isTeacher) { this.award(150, "TEACHER!"); this.talk("teacher", true); return; }
    this.award(50);
    this.talk(c === this.game.player ? "hitYou" : "hit");
    if (c.brain && c.brain.rival) c.brain.wronged(this.ch);
    if (c === this.grudge) this.grudge = null;
  }
  drumAlong(dt) {
    const g = this.game, ch = this.ch;
    if (this.drumming <= 0) {
      if (!this.dare || this.safeT < 0.5) { this.timer = Math.max(this.timer, 0.3); if ((this.drumWait = (this.drumWait || 0) + dt) > 9) { this.drumWait = 0; this.wantDrum = false; } return; }
      this.drumWait = 0;
      this.drumming = rand(2, 5 + this.p.bold * 4); this.wantDrum = false; this.drumTick = 0; this.drumPts = 1.6;
      ch.play("drum", 0);
    }
    this.drumming -= dt; this.drumTick -= dt; this.drumPts -= dt;
    this.timer = Math.max(this.timer, 0.5);
    ch.actingUntil = g.now + 0.35;
    if (this.drumTick <= 0) {
      this.drumTick = 0.4; g.noise(ch, ch.x, ch.z, 1); g.bang(ch);
      this.loose += 5 * (1 + Math.min(4, Math.max(0, this.combo - 1)) * 0.5);
    }
    if (this.drumPts <= 0) { this.drumPts = 1.6; g.chaosEvent(ch, ch.x, ch.z, "noise"); this.award(15, "drum"); }
    if (this.alert || this.drumming <= 0 || (this.exposed && !this.reckless && (this.nervous = (this.nervous || 0) + dt) > this.p.react)) { this.stopDrum(); this.nervous = 0; }
  }

  caught(teacher) {
    this.caughtBy = teacher;
    this.stopDrum();
    if (this.held) { this.game.dropItem(this.held); this.held = null; }
    if (this.seat) this.standUp();
    for (const s of this.game.seats) if (s.reserved === this.ch) s.reserved = null;
    this.ch.path = null; this.then = null; this.state = "idle"; this.combo = 0;
    this.ch.play("cheer", 10); // hands up
    this.talk("caught", true);
  }
  landed() { // thrown out into the yard; true if that was the third strike
    this.strikes++; this.loose = 0; this.calmT = 0; this.caughtBy = null; this.ch.action = null; this.alert = false; this.dangerT = 0;
    this.state = "idle"; this.timer = rand(0.4, 1.6);
    if (this.strikes >= 3) { this.gone = true; this.talk("out", true); return true; }
    this.talk("back");
    return false;
  }
}

// ---------------------------------------------------------------- hidden troublemakers (you are the teacher)
const RED_HANDED = 12; // seconds after an act during which you can prove it was them
export class HiderBrain extends StudentBrain {
  constructor(ch, game, persona) {
    super(ch, game, { troublemaker: true });
    this.p = persona; this.name = persona.name; this.color = persona.color;
    this.heat = 0; // how watched they feel, 0 to 1
    this.redUntil = -1; // until when a grab counts: they were just up to something
    this.nearT = 0; this.lastD = 99; this.boltCd = 0; this.leaveT = 0; this.coverT = 0;
  }
  get redHanded() { return this.game.now < this.redUntil; }
  acted() { this.redUntil = this.game.now + RED_HANDED; }
  mates() { return this.game.students.filter((s) => s !== this.ch && s.brain.troublemaker && !s.brain.out); }
  quietLeave(run) { // wander off to somewhere the teacher is not looking
    const g = this.game, ch = this.ch, p = g.player;
    const spots = g.hangouts.concat(g.seats.filter((s) => !s.occupant && !s.reserved).map((s) => ({ x: s.ax, z: s.az, y: s.y })));
    let best = spots[0], bs = -Infinity;
    for (let i = 0; i < 10; i++) {
      const s = pick(spots);
      const v = dist2d(s.x, s.z, p.x, p.z, s.y, p.y) - dist2d(s.x, s.z, ch.x, ch.z, s.y, ch.y) * 0.35 + (g.world.sightBlocked(s.x, s.z, p.x, p.z, s.y, p.y) ? 4 : 0);
      if (v > bs) { bs = v; best = s; }
    }
    if (ch.pose === "sit") this.standUp();
    for (const s of g.seats) if (s.reserved === ch) s.reserved = null;
    this.goTo(best.x + rand(-0.4, 0.4), best.z + rand(-0.3, 0.3), () => { this.state = "hang"; this.timer = rand(4, 10); }, run ? 3.1 : 1.45, best.y);
  }
  mischief(dt) {
    const ch = this.ch, g = this.game, p = g.player;
    const d = dist2d(ch.x, ch.z, p.x, p.z, ch.y, p.y), seen = g.playerSees(ch), closing = d < this.lastD - 0.3 * dt;
    this.lastD = d;
    this.heat = Math.max(0, Math.min(1, this.heat + (seen ? (d < 6 ? 0.22 : 0.07) : -0.09) * dt));
    this.nearT = d < 3.4 && closing && !g.playerCarrying ? this.nearT + dt : Math.max(0, this.nearT - dt);
    this.boltCd -= dt; this.leaveT -= dt;

    // 1. the teacher is walking straight at me: cool heads sit still, nervous ones move
    if (this.nearT > this.p.react + 0.25 && this.state !== "settle" && this.leaveT <= 0) {
      this.nearT = 0; this.leaveT = rand(4, 7);
      if (this.drumT > 0) { this.drumT = 0; ch.action = null; }
      if (this.heat > 0.35 && this.boltCd <= 0 && Math.random() < 0.25 + this.p.bold * 0.6) {
        this.boltCd = 14; this.quietLeave(true);
        if (Math.random() < 0.5) g.say(ch, pick(["Toilet, teacher!", "Not me!", "I'm going!"]), 1.4);
      } else if (Math.random() < 0.45) this.quietLeave(false);
      else ch.headYawTarget = rand(-0.6, 0.6);
    }

    // 2. already drumming: stop when looked at, but only after noticing it
    if (this.drumT > 0) {
      this.drumT -= dt; this.noiseT = (this.noiseT || 0) - dt;
      if (this.noiseT <= 0) { this.noiseT = 0.45; g.noise(ch, ch.x, ch.z, 1); g.trouble(1.2); this.acted(); }
      this.seenT = seen && d < 9 ? (this.seenT || 0) + dt : 0;
      if (this.seenT > this.p.react) this.drumT = 0;
      if (this.drumT <= 0) { this.drumT = 0; ch.action = null; this.seenT = 0; }
      return;
    }
    if (this.coverT > 0) { this.coverT -= dt; if (this.coverT <= 0) this.cover(); }

    // 3. make a distraction for a friend who is about to be grabbed
    const mates = this.mates();
    if (this.chaosTimer > 2 && !seen && d > 7 && Math.random() < (dt * 2.4) / Math.max(2, mates.length) && mates.some((m) => dist2d(m.x, m.z, p.x, p.z, m.y, p.y) < 2.6 && m.brain.heat > 0.3)) this.chaosTimer = 0.4;

    this.chaosTimer -= dt * (g.calmUntil > g.now ? 0 : 1);
    if (this.chaosTimer > 0) return;
    // 4. being watched, or it feels too hot: wait, and leave it to the others
    if (seen || d < 5 || this.heat > 0.55 + this.p.bold * 0.3) {
      this.chaosTimer = rand(0.8, 2.2);
      if (mates.length && Math.random() < 0.3) pick(mates).brain.chaosTimer -= 1.5;
      return;
    }
    this.chaosTimer = rand(18, 32) * Math.max(0.5, 1 - g.elapsed / 300);
    this.acted();
    const victims = g.students.filter((s) => s !== ch && !s.brain.out && !s.brain.troublemaker && dist2d(s.x, s.z, ch.x, ch.z, s.y, ch.y) < 8 && !g.world.sightBlocked(ch.x, ch.z, s.x, s.z, ch.y, s.y));
    if (Math.random() < 0.2 + this.p.drum * 0.45 && (ch.pose === "sit" || g.nearDesk(ch.x, ch.z))) {
      this.drumT = rand(2, 4);
      ch.play("drum", this.drumT); g.chaosEvent(ch, ch.x, ch.z, "noise");
    } else if (victims.length) {
      const v = pick(victims);
      if (dist2d(v.x, v.z, ch.x, ch.z, v.y, ch.y) < 1.4 && ch.pose === "stand") g.shove(ch, v);
      else { if (ch.pose === "stand") ch.yaw = angleTo(ch, v.x, v.z); g.npcThrow(ch, v); }
      this.coverT = rand(0.5, 1.1);
    }
  }
  cover() { // after the crime: stare at somebody else, or stroll away
    const g = this.game, ch = this.ch;
    const scape = g.students.find((s) => s !== ch && !s.brain.troublemaker && dist2d(s.x, s.z, ch.x, ch.z, s.y, ch.y) < 4);
    if (scape && Math.random() < 0.6) {
      let rel = angleTo(ch, scape.x, scape.z) - ch.yaw;
      while (rel > Math.PI) rel -= Math.PI * 2;
      while (rel < -Math.PI) rel += Math.PI * 2;
      ch.headYawTarget = Math.max(-1.2, Math.min(1.2, rel));
      this.lookUntil = g.now + rand(1.5, 2.5);
      if (Math.random() < 0.35) g.say(ch, pick(["Was that you?!", "Ooooh, teacher!", "Who did that?"]), 1.6);
    } else if (ch.pose === "stand" && this.state === "hang") this.quietLeave(false);
  }
}

// ---------------------------------------------------------------- the other teacher, on your side
export class PartnerBrain extends TeacherBrain {
  constructor(ch, game, opts) { super(ch, game, opts); this.color = "#1e8449"; this.tipCd = 12; this.seenEv = 0; this.tip = null; }
  update(dt) {
    super.update(dt);
    const g = this.game;
    this.tipCd -= dt;
    this.seenEv = Math.min(this.seenEv, g.events.length);
    while (this.seenEv < g.events.length) {
      const a = g.events[this.seenEv++].actor;
      if (this.tip || this.tipCd > 0 || !a.brain || !a.brain.troublemaker || g.playerCarrying) continue;
      if (this.canSee(a, 16, 1.1)) this.tip = { a, t: rand(0.7, 1.4) };
    }
    if (!this.tip) return;
    this.tip.t -= dt;
    if (this.tip.t > 0) return;
    // she is right about three times in four; otherwise she points at whoever was next to them
    let who = this.tip.a;
    this.tip = null; this.tipCd = rand(16, 24);
    if (!who.brain.troublemaker || who.pose === "carried") return;
    if (Math.random() > 0.75) who = g.students.find((s) => s !== who && dist2d(s.x, s.z, who.x, who.z, s.y, who.y) < 3.5) || who;
    this.ch.play("point", 0.8);
    g.chat(this, pick(["Check that one, I think", "There! Did you see?", "Class 6. I'm nearly sure", "That one looks guilty to me"]));
    g.popAt(who, "👀 this one?", "#1e8449");
  }
}
