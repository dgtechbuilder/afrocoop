// Prefects: one per class, the only students in a blazer. They keep to their own class and watch it.
//
// You are a student:  a prefect who sees you misbehave fills up a notebook. When it is full they walk over to the
//                     teacher and tell on you. The teacher comes to look and keeps an eye on you for a while, so
//                     anything you do then gets you caught. Hit or shove the prefect on the way and they forget it.
//                     Annoy one often enough and they lose their temper and stop watching for a bit.
// You are the teacher: they come and tell YOU who is making trouble. They are right about three times in four.
import { dist2d } from "./nav.js";
import { ROOMS } from "./world.js";
import { StudentBrain } from "./ai.js";

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const angleTo = (from, x, z) => Math.atan2(x - from.x, z - from.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const PREFECTS = ["Prefect Amani", "Prefect Kwame", "Prefect Neema", "Prefect Sipho", "Prefect Abena"];

const TELL_WINDUP = 1.1;   // seconds of "I'm telling!" before setting off, your chance to stop them
const TELL_SPEED = 2;      // metres a second on the way to the teacher
const WATCHED = 12;        // seconds the teacher stays suspicious of you after a report
const SUSPICION = 0.55;    // how full the teacher's eye stays during that time
const HIT_ANGER = 0.36;    // three hits make them lose their temper
const SHOVE_ANGER = 0.24;

const SAY = {
  watch: ["I'm watching you.", "I'm writing names!", "Back to your seat!", "No noise, please!", "Tuck in your shirt!"],
  saw: ["I SAW that!", "I'm telling!", "Teacher will hear about this!"],
  go: ["Teacher! Teacher!", "Excuse me, teacher!"],
  report: ["It was THEM, teacher!", "That one! Over there!", "I have the name here, teacher!"],
  thanks: ["Thank you, prefect. YOU there!", "Is that so? Let me see."],
  hit: ["My blazer!", "Not the blazer!", "WHO threw that?!", "Stop it! I'm a prefect!"],
  forgot: ["What was I saying?", "Now I've lost my notes!", "Ah! My notebook!"],
  rage: ["I QUIT!", "Nobody respects me!", "It was ironed! IRONED!", "I'm telling my mum!"],
  calm: ["Right. Back to work.", "I am calm. I am calm."],
};

export class PrefectBrain extends StudentBrain {
  constructor(ch, game, { room, name }) {
    super(ch, game);
    this.prefect = true;
    this.room = room;
    this.name = name;
    this.color = "#2e5fa8";
    this.posts = ROOMS[room].stroll;
    const n = this.posts.length;
    this.centre = { x: this.posts.reduce((s, p) => s + p.x, 0) / n, z: this.posts.reduce((s, p) => s + p.z, 0) / n };
    this.notes = 0;     // how sure they are about you, 0 to 1; at 1 they go and tell
    this.anger = 0;     // 0 to 1; at 1 they lose their temper
    this.quietUntil = 0;
    this.watch = null;  // the teacher they told, who stays suspicious until watch.until
    const p = pick(this.posts);
    ch.setPosition(p.x, p.z);
    ch.y = p.y;
    this.standGuard();
  }

  get telling() { return this.state === "tell" || this.state === "fetch"; }

  // ---------------------------------------------------------------- keeping watch
  standGuard() {
    this.state = "hang";
    this.timer = rand(4, 9);
    this.guardYaw = angleTo(this.ch, this.centre.x, this.centre.z) + rand(-0.5, 0.5);
  }
  chooseNext() {
    const p = pick(this.posts);
    this.goTo(p.x, p.z, () => this.standGuard(), 1.3, p.y);
  }
  // Prefects don't laugh or run about like the others: they only look
  react(ev) {
    const ch = this.ch;
    if (ev.actor === ch || this.telling || this.state === "sulk") return;
    if (dist2d(ch.x, ch.z, ev.x, ev.z, ch.y, ev.y) > 10 || this.game.world.sightBlocked(ch.x, ch.z, ev.x, ev.z, ch.y, ev.y)) return;
    this.lookAt(ev.x, ev.z);
    if (this.game.mode === "teacher") this.noticeTrouble(ev.actor);
    if (Math.random() < 0.15 && !ch.bubble) this.game.say(ch, pick(SAY.watch), 1.6);
  }
  lookAt(x, z) {
    this.ch.headYawTarget = Math.max(-1.2, Math.min(1.2, wrap(angleTo(this.ch, x, z) - this.ch.yaw)));
    this.lookUntil = this.game.now + rand(1.2, 2.2);
  }
  sees(c, range = 11, fov = 1.0) {
    const ch = this.ch;
    const d = dist2d(ch.x, ch.z, c.x, c.z, ch.y, c.y);
    if (d > range) return false;
    if (d > 1.2 && Math.abs(wrap(angleTo(ch, c.x, c.z) - ch.yaw - ch.head.rotation.y)) > fov) return false;
    return !this.game.world.sightBlocked(ch.x, ch.z, c.x, c.z, ch.y, c.y);
  }

  update(dt) {
    const g = this.game, ch = this.ch;
    if (ch.pose === "stand") {
      this.anger = Math.max(0, this.anger - dt * 0.012);
      if (g.mode === "student") this.watchPlayer(dt);
      else this.adviseTeacher(dt);
      if (this.state === "hang") ch.faceToward(Math.sin(this.guardYaw), Math.cos(this.guardYaw), dt, 4);
      else if (this.state === "tell") this.windUp(dt);
      else if (this.state === "fetch") this.fetchTeacher(dt);
      else if (this.state === "sulk") this.sulk(dt);
    }
    super.update(dt); // walking, looking around, and noticing events
  }

  watchPlayer(dt) {
    const g = this.game, p = g.player;
    this.keepWatched();
    if (this.telling || this.state === "sulk" || !p) return;
    const canTell = g.playerFree() && g.now > this.quietUntil && g.now > g.graceUntil;
    if (canTell && g.playerActing() && this.sees(p)) {
      const d = dist2d(this.ch.x, this.ch.z, p.x, p.z, this.ch.y, p.y);
      this.notes = Math.min(1, this.notes + dt * (d < 5 ? 0.65 : 0.45));
      this.lookAt(p.x, p.z);
      if (this.notes >= 1) this.startTelling();
    } else this.notes = Math.max(0, this.notes - dt * 0.06);
  }

  // ---------------------------------------------------------------- telling on you
  startTelling() {
    const g = this.game, p = g.player;
    this.leave();
    this.state = "tell";
    this.timer = TELL_WINDUP;
    this.seenAt = { x: p.x, z: p.z, y: p.y };
    this.ch.play("point", TELL_WINDUP);
    g.say(this.ch, pick(SAY.saw), 1.6);
    if (g.snitchTip) g.chat(this, "is going to tell on you!", true);
    else g.banner("SNITCH!", `${this.name} is going to tell. Hit or shove them!`, 2);
    g.snitchTip = true; // the big message is only needed once a lesson
  }
  leave() { // drop whatever they were doing
    this.ch.path = null;
    this.then = null;
    this.lookUntil = 0;
    this.ch.headYawTarget = 0;
  }
  windUp(dt) {
    this.ch.faceToward(this.seenAt.x - this.ch.x, this.seenAt.z - this.ch.z, dt);
    this.timer -= dt;
    if (this.timer > 0) return;
    this.state = "fetch";
    this.timer = 14; // gives up after this long
    this.repath = 0;
    this.game.say(this.ch, pick(SAY.go), 1.8);
  }
  // The class teacher if they are about, otherwise any teacher close by
  nearestTeacher() {
    const ch = this.ch;
    const far = (t) => dist2d(ch.x, ch.z, t.x, t.z, ch.y, t.y) + (t.brain.room === this.room ? 0 : 8);
    return this.game.teachers.filter((t) => !t.brain.busy && far(t) < 22).sort((a, b) => far(a) - far(b))[0];
  }
  fetchTeacher(dt) {
    const g = this.game, ch = this.ch;
    this.timer -= dt;
    if (this.timer <= 0 || !g.playerFree()) return this.giveUp();
    const t = this.nearestTeacher();
    if (!t) return this.giveUp();
    if (dist2d(ch.x, ch.z, t.x, t.z, ch.y, t.y) < 1.9 && !g.world.sightBlocked(ch.x, ch.z, t.x, t.z, ch.y, t.y)) return this.report(t);
    this.repath -= dt;
    if (this.repath <= 0 || !ch.path) {
      this.repath = 0.6;
      ch.path = g.world.path(ch.x, ch.z, t.x, t.z, ch.y, t.y);
    }
    ch.followPath(dt, TELL_SPEED, g.world);
  }
  report(t) {
    const g = this.game, p = g.player, ch = this.ch;
    // They point at where you are now if they can see you, or else at where you did it
    const at = this.sees(p, 16, Math.PI) ? p : this.seenAt;
    ch.yaw = angleTo(ch, at.x, at.z);
    ch.play("point", 1.4);
    g.say(ch, pick(SAY.report), 2);
    t.brain.investigate(at.x, at.z, pick(SAY.thanks), at.y);
    t.brain.detection = Math.max(t.brain.detection, SUSPICION);
    this.watch = { t, until: g.now + WATCHED };
    g.banner("SNITCHED ON!", `${t.brain.name} is watching you. Act innocent!`, 2.2);
    this.finish(9);
  }
  // While the teacher is suspicious, one wrong move is enough
  keepWatched() {
    if (!this.watch) return;
    const b = this.watch.t.brain;
    if (this.game.now > this.watch.until || b.busy || this.game.now < this.game.graceUntil) this.watch = null;
    else b.detection = Math.max(b.detection, SUSPICION);
  }
  giveUp() { this.finish(4); }
  finish(rest) {
    this.leave();
    this.notes = 0;
    this.quietUntil = this.game.now + rest;
    this.standGuard();
    this.timer = 2.5;
  }

  // ---------------------------------------------------------------- being annoyed
  // Returns the points it is worth to whoever did it.
  onHit(kind, by) {
    const g = this.game, ch = this.ch;
    if (this.state === "sulk") {
      ch.play("stumble", 0.5);
      return { pts: 30, label: "" };
    }
    const stopped = this.telling;
    if (stopped) g.banner("", "", 0.01); // take the warning down
    this.anger += kind === "shove" ? SHOVE_ANGER : HIT_ANGER;
    ch.play("stumble", 0.6);
    if (this.anger >= 1) {
      this.leave();
      this.notes = 0;
      this.anger = 1;
      this.state = "sulk";
      this.timer = 8;
      g.say(ch, pick(SAY.rage), 2.4);
      return { pts: 150, label: "PREFECT LOST IT!" };
    }
    if (stopped) {
      g.say(ch, pick(SAY.forgot), 1.8);
      this.finish(5);
      return { pts: 100, label: "SNITCH STOPPED!" };
    }
    g.say(ch, pick(SAY.hit), 1.6);
    // If they were looking your way they know who did it; otherwise they spin round to find out
    if (by && by === g.player && g.mode === "student" && g.now > this.quietUntil && this.sees(by)) this.notes = Math.min(0.95, this.notes + 0.4);
    else if (by && this.state === "hang") this.guardYaw = angleTo(ch, by.x, by.z) + rand(-0.9, 0.9);
    return { pts: 75, label: "PREFECT!" };
  }
  sulk(dt) {
    const ch = this.ch;
    this.timer -= dt;
    if (!ch.action) ch.play("bang", 1); // stamping and waving their fists
    ch.faceToward(ch.x - this.centre.x, ch.z - this.centre.z, dt, 5); // back turned to the class
    if (this.timer > 0) return;
    this.anger = 0;
    ch.action = null;
    this.game.say(ch, pick(SAY.calm), 1.8);
    this.finish(2);
  }

  // ---------------------------------------------------------------- when you are the teacher
  noticeTrouble(actor) {
    if (this.tip || this.game.now < this.quietUntil || !actor.brain || !actor.brain.troublemaker || this.game.playerCarrying) return;
    if (this.sees(actor)) this.tip = { who: actor, t: rand(0.8, 1.6) };
  }
  adviseTeacher(dt) {
    if (!this.tip || this.state === "sulk") return;
    this.tip.t -= dt;
    if (this.tip.t > 0) return;
    const g = this.game, ch = this.ch, p = g.player;
    let who = this.tip.who;
    this.tip = null;
    this.quietUntil = g.now + rand(18, 28);
    if (!who.brain.troublemaker || ["carried", "flying"].includes(who.pose)) return;
    // Only useful to you if you are near enough to hear it
    if (dist2d(ch.x, ch.z, p.x, p.z, ch.y, p.y) > 18) return;
    if (Math.random() > 0.75) who = g.students.find((s) => s !== who && s !== ch && dist2d(s.x, s.z, who.x, who.z, s.y, who.y) < 3.5) || who;
    ch.yaw = angleTo(ch, who.x, who.z);
    ch.play("point", 1.4);
    g.chat(this, "Teacher! It was that one!");
    g.popAt(who, "👉 this one!", this.color);
  }
}

// The badge over a prefect's head: a notebook that fills up as they watch you, or how annoyed they are.
export function prefectMark(c, layer, project, canCameraSee) {
  const b = c.brain;
  if (!c.noteMark) {
    c.noteMark = document.createElement("div");
    c.noteMark.className = "eye prefect";
    c.noteMark.innerHTML = '<div class="fill"></div><div class="mark"></div>';
    layer.appendChild(c.noteMark);
  }
  const sulking = b.state === "sulk";
  let show = b.game.mode === "student" && c.pose === "stand" && (b.telling || sulking || b.notes > 0.02);
  if (show) {
    const head = c.headPos();
    head.y += 0.8 * c.root.scale.y;
    const s = project(head);
    // Someone on their way to tell on you is worth seeing through a wall
    show = s.visible && (b.telling || canCameraSee(c));
    c.noteMark.style.left = s.x + "px";
    c.noteMark.style.top = s.y + "px";
  }
  c.noteMark.style.display = show ? "block" : "none";
  if (!show) return;
  c.noteMark.querySelector(".fill").style.height = (b.telling ? 100 : sulking ? 0 : b.notes * 100) + "%";
  c.noteMark.querySelector(".mark").textContent = sulking ? "💢" : b.telling ? "📢" : "📝";
}
