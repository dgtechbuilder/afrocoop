// Behaviour for computer-controlled students and teachers.
import { dist2d } from "./nav.js";
import { DETENTION, PATROL, zoneOf, ROOMS } from "./world.js";

const NPC_LOUD = 0.4; // classmates drum quietly, so half a class of them does not keep every teacher on the move
const CARRY_SPEED = 3.3; // about 17 seconds from a class down to detention
// How sharp teachers are. The rule for players: when a teacher's head is turned away, you are free to act.
const SIGHT = 13;        // metres
const FOV = 0.7;         // radians either side of where the head points
const NOTICE = 0.5;      // seconds their eyes must be on you before anything you do counts
const FORGET = 1.6;      // how fast suspicion drains once they look away (it takes 1 to be caught)
const PATIENCE = 9;      // how much noise they put up with before turning round; drumming makes about 2.5 a second
const watchFor = (d) => (d < 5 ? 2.2 : d < 9 ? 1.5 : 1); // suspicion a second while they watch you misbehave
const RUN_RATE = 0.3;    // the same for running about

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[Math.floor(Math.random() * a.length)];
const angleTo = (from, x, z) => Math.atan2(x - from.x, z - from.z);
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

export const LINES = {
  hit: ["Ow!", "Eish!", "Who threw that?!", "Aiii!", "Haiya!", "Hey! My head!", "Teacher! Someone threw something!"],
  laugh: ["Hahaha!", "Heh heh", "Ooooh!", "Waah!", "Ehh!", "Did you see that?!", "Hehehe"],
  shoved: ["Hey! Stop pushing!", "Ah-ah!", "Watch it!", "Eish, careful!"],
  chat: ["Did you do the homework?", "Lend me your ruler.", "Break time is soon.", "My mum packed chapati!", "Who has a pen?", "I'm so hungry.", "Football after class?"],
  teacherCatch: ["YOU! Come here!", "I saw you!", "Out of my class!", "Noise maker!", "Ah-ah! Not in my lesson!"],
  teacherHit: ["WHO THREW THAT?!", "Who is that?!", "Somebody will confess!"],
  teacherAngry: ["WHO DID THAT?! Stand up!", "I will find you!", "You people! ENOUGH!", "Nobody is going for break!"],
  teacherNoise: ["What is that noise?", "SILENCE!", "Keep quiet!", "Who is making noise?"],
  teacherBoard: ["Copy this into your books.", "Eyes on the board.", "This will be in the exam!", "Are we together?"],
  teacherDrop: ["SILENCE! All of you!", "WHO IS SHOUTING?!", "Enough! ENOUGH!", "This class! Ah-ah!"],
  innocent: ["It wasn't me, sir!", "I was reading!", "Me? I'm innocent!", "Ask anyone!"],
  thrown: ["Wooooah!", "Nooo!", "Sorry teacher!"],
};

// ---------------------------------------------------------------- students
export class StudentBrain {
  constructor(ch, game, { troublemaker = false } = {}) {
    this.ch = ch;
    this.game = game;
    this.troublemaker = troublemaker;
    this.state = "idle";
    this.timer = rand(0, 3);
    this.seat = null;
    this.target = null;
    this.speed = ch.walkSpeed;
    this.excitedUntil = 0;
    this.lastEvent = game.events.length;
    this.chaosTimer = rand(6, 30); // spread out, so they do not all start together
    this.drumT = 0;
    this.out = false;
  }

  sitAt(seat) {
    this.seat = seat;
    seat.occupant = this.ch;
    this.ch.x = seat.x;
    this.ch.z = seat.z;
    this.ch.y = seat.y;
    this.ch.yaw = seat.yaw;
    this.ch.pose = "sit";
    this.state = "seated";
    this.timer = rand(14, 40);
  }

  standUp() {
    if (this.seat) {
      this.seat.occupant = null;
      this.ch.x = this.seat.ax;
      this.ch.z = this.seat.az;
    }
    this.seat = null;
    this.ch.pose = "stand";
  }

  // Step from the aisle onto the bench, then sit.
  settleInto(seat) {
    this.state = "settle";
    this.settleSeat = seat;
    seat.reserved = this.ch;
  }

  // y: the floor height of the goal, when it may be on the other floor
  goTo(x, z, then, speed = this.ch.walkSpeed, y = this.ch.y) {
    this.ch.path = this.game.world.path(this.ch.x, this.ch.z, x, z, this.ch.y, y);
    if (this.ch.pose === "mat") this.ch.pose = "stand";
    this.state = "walking";
    this.then = then;
    this.speed = speed;
  }

  chooseNext() {
    const g = this.game;
    if (Math.random() < 0.62) {
      const free = g.freeSeats(this.ch);
      if (free.length) {
        const s = pick(free);
        s.reserved = this.ch;
        this.goTo(s.ax, s.az, () => {
          if (!s.occupant) this.settleInto(s);
          else { s.reserved = null; this.chooseNext(); }
        }, undefined, s.y);
        return;
      }
    }
    const h = pick(g.hangouts);
    const j = h.mat ? 0.15 : 0.7;
    this.goTo(h.x + rand(-j, j), h.z + rand(-j, j), () => {
      this.state = "hang";
      this.timer = rand(8, 22);
      if (h.mat && !this.rival) { this.ch.pose = "mat"; this.ch.yaw = h.yaw; } // sit down on the mat to eat
    }, undefined, h.y);
  }

  react(ev) {
    const ch = this.ch;
    if (ev.actor === ch || this.out) return;
    const d = dist2d(ch.x, ch.z, ev.x, ev.z, ch.y, ev.y);
    if (d > 8 || this.game.world.sightBlocked(ch.x, ch.z, ev.x, ev.z, ch.y, ev.y)) return;
    // Everyone turns to look at what happened. This is also the clue for a watchful teacher.
    const a = angleTo(ch, ev.x, ev.z);
    let rel = a - ch.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    ch.headYawTarget = Math.max(-1.2, Math.min(1.2, rel));
    this.lookUntil = this.game.now + rand(1.5, 3);
    this.excitedUntil = this.game.now + 3.5;
    const r = Math.random();
    if (r < 0.35) {
      ch.play(Math.random() < 0.5 ? "laugh" : "cheer", rand(0.8, 1.6));
      if (Math.random() < 0.4) this.game.say(ch, pick(LINES.laugh), 1.4);
    } else if (r < 0.6 && ch.pose === "stand" && this.state !== "walking" && this.state !== "settle") {
      // A few excited students run about, which gives a sneaky student cover.
      const ang = rand(0, Math.PI * 2);
      const tx = ch.x + Math.cos(ang) * rand(2, 4);
      const tz = ch.z + Math.sin(ang) * rand(2, 4);
      this.goTo(tx, tz, () => { this.state = "hang"; this.timer = rand(3, 8); }, rand(2.6, 3.4));
    }
  }

  onHit(kind) {
    const ch = this.ch;
    ch.play("stumble", 0.6);
    this.game.say(ch, pick(kind === "shove" ? LINES.shoved : LINES.hit), 1.6);
  }

  update(dt) {
    const ch = this.ch;
    const g = this.game;
    if (this.out || ch.carriedBy || ch.pose === "carried" || ch.pose === "flying") return;
    if (ch.pose === "dazed") return;

    while (this.lastEvent < g.events.length) this.react(g.events[this.lastEvent++]);
    if (this.lookUntil && g.now > this.lookUntil) {
      ch.headYawTarget = 0;
      this.lookUntil = 0;
    }

    if (this.troublemaker) this.mischief(dt);

    switch (this.state) {
      case "idle":
        this.timer -= dt;
        if (this.timer <= 0) this.chooseNext();
        break;
      case "seated":
        this.timer -= dt;
        if (!this.lookUntil && Math.random() < dt * 0.15) ch.headYawTarget = rand(-0.7, 0.7);
        if (Math.random() < dt * 0.01) g.say(ch, pick(LINES.chat), 2);
        if (this.timer <= 0 && !this.drumT) {
          this.standUp();
          this.chooseNext();
        }
        break;
      case "settle": {
        const s = this.settleSeat;
        const dx = s.x - ch.x;
        const dz = s.z - ch.z;
        const d = Math.hypot(dx, dz);
        if (d < 0.06 || s.occupant) {
          s.reserved = null;
          if (!s.occupant) this.sitAt(s);
          else this.chooseNext();
        } else {
          const st = Math.min(d, dt * 1.4);
          ch.x += (dx / d) * st;
          ch.z += (dz / d) * st;
          ch.faceToward(-Math.sin(s.yaw), -Math.cos(s.yaw), dt);
          ch.speedNow = 1;
        }
        break;
      }
      case "hang":
        this.timer -= dt;
        if (Math.random() < dt * 0.2) ch.headYawTarget = rand(-0.8, 0.8);
        if (Math.random() < dt * 0.015) g.say(ch, pick(LINES.chat), 2);
        if (this.timer <= 0) this.chooseNext();
        break;
      case "walking": {
        const done = ch.followPath(dt, this.speed, g.world);
        if (ch.gaveUp) { // the way is blocked: forget it and do something else
          for (const s of g.seats) if (s.reserved === ch) s.reserved = null;
          this.then = null;
        }
        if (done || !ch.path) {
          this.state = "idle";
          this.timer = 0.2;
          const t = this.then;
          this.then = null;
          if (t) t();
        }
        break;
      }
      default:
        break;
    }
  }

  // Troublemakers misbehave whenever no teacher is looking. When you play the teacher they are HiderBrains (rivals.js),
  // which are far more careful; this one is the everyday kind you sit among as a student.
  watched() {
    return this.game.teachers.some((t) => !t.brain.busy && t.brain.canSee(this.ch));
  }
  mischief(dt) {
    const ch = this.ch;
    const g = this.game;
    if (this.drumT > 0) {
      this.drumT -= dt;
      this.noiseT = (this.noiseT || 0) - dt;
      if (this.noiseT <= 0) {
        this.noiseT = 0.45;
        g.noise(ch, ch.x, ch.z, NPC_LOUD);
        g.bang(ch);
        if (this.watched()) this.drumT = 0;
      }
      if (this.drumT <= 0) { this.drumT = 0; if (ch.acting === "drum") ch.action = null; }
      return;
    }
    this.chaosTimer -= dt;
    if (this.chaosTimer > 0) return;
    if (ch.action || this.state === "settle" || this.watched()) {
      this.chaosTimer = rand(0.8, 2.5);
      return;
    }
    this.chaosTimer = rand(18, 32);
    const victims = g.students.filter((s) => s !== ch && !s.brain.out && !s.brain.detention && !["carried", "flying"].includes(s.pose) && dist2d(s.x, s.z, ch.x, ch.z, s.y, ch.y) < 8 && !g.world.sightBlocked(ch.x, ch.z, s.x, s.z, ch.y, s.y));
    if (Math.random() < 0.35 && (ch.pose === "sit" || g.nearDesk(ch.x, ch.z, ch.y))) {
      this.drumT = rand(2, 3.5);
      ch.play("drum", this.drumT);
      g.chaosEvent(ch, ch.x, ch.z, "noise");
    } else if (victims.length) {
      const v = pick(victims);
      if (dist2d(v.x, v.z, ch.x, ch.z, v.y, ch.y) < 1.4 && ch.pose === "stand" && v.pose === "stand") {
        g.shove(ch, v);
      } else {
        if (ch.pose === "stand") ch.yaw = angleTo(ch, v.x, v.z);
        g.npcThrow(ch, v);
      }
    }
  }
}

// ---------------------------------------------------------------- teachers
export const REACH = 0.75; // seconds a teacher's arms are out before the grab
export class TeacherBrain {
  constructor(ch, game, { room = null, name = "Teacher" } = {}) {
    this.ch = ch;
    this.game = game;
    this.room = room;
    this.name = name;
    this.state = room ? "board" : "patrol";
    this.timer = rand(2, 5);
    this.detection = 0;
    this.eyesOn = 0;   // seconds they have been looking at the player without a break
    this.bother = 0;   // noise they have put up with so far
    this.turning = false; // on the way round from the board to face the class
    this.anger = 0; // 0 to 3: how many paper hits they are fuming about
    this.angerT = 0;
    this.lastNoise = game.noises.length;
    this.target = null;
    this.patrolIdx = 0;
    this.sweepT = 0;
    if (room) {
      const R = ROOMS[room];
      this.boardSpot = R.board;
      this.boardYaw = R.boardYaw;
    }
  }

  get busy() {
    return ["chase", "reach", "carry", "throwing"].includes(this.state);
  }

  lookDir() {
    return this.ch.yaw + this.ch.head.rotation.y;
  }

  get noticeTime() { return NOTICE - this.anger * 0.05; }
  // Looking at the player for long enough to know what they are up to
  get watchingPlayer() { return this.eyesOn >= this.noticeTime; }

  canSee(c, range = SIGHT, fov = FOV) {
    const ch = this.ch;
    range += this.anger; // an angry teacher watches harder
    fov += this.anger * 0.05;
    const d = dist2d(ch.x, ch.z, c.x, c.z, ch.y, c.y);
    if (d > range) return false;
    if (angleDiff(angleTo(ch, c.x, c.z), this.lookDir()) > fov) return false;
    return !this.game.world.sightBlocked(ch.x, ch.z, c.x, c.z, ch.y, c.y);
  }

  goTo(x, z, then, speed = 1.3, y = this.ch.y) {
    this.ch.path = this.game.world.path(this.ch.x, this.ch.z, x, z, this.ch.y, y);
    this.then = then;
    this.speed = speed;
    this.moving = true;
    this.goal = { x, z, y };
  }

  home() {
    const ch = this.ch;
    ch.headYawTarget = 0;
    if (this.room) {
      this.state = "walkback";
      this.goTo(this.boardSpot.x, this.boardSpot.z, () => { this.state = "board"; this.timer = rand(6, 10); }, 1.6, this.boardSpot.y);
    } else {
      this.state = "patrol";
      this.moving = false;
    }
  }

  investigate(x, z, line, y) {
    if (this.busy) return;
    this.state = "investigate";
    this.bother = 0;
    this.lookSpot = { x, z };
    if (line) this.game.say(this.ch, line, 1.8);
    this.goTo(x, z, () => {
      this.state = "looking";
      this.timer = 3;
      this.ch.play("lookaround", 3);
    }, 1.9, y);
    this.stopShort(1.2);
  }

  // End the walk this many metres before the goal, still on the route, so the spot is never inside a wall or a desk.
  stopShort(gap) {
    const path = this.ch.path;
    while (path.length) {
      const end = path[path.length - 1];
      const [px, pz] = path[path.length - 2] || [this.ch.x, this.ch.z];
      const d = Math.hypot(end[0] - px, end[1] - pz);
      if (d > gap) {
        path[path.length - 1] = [end[0] + ((px - end[0]) / d) * gap, end[1] + ((pz - end[1]) / d) * gap];
        return;
      }
      gap -= d;
      path.pop();
    }
  }

  // Hit by paper. There is a moment before they turn round, which is the thrower's chance to look innocent.
  onHit(fromX, fromZ, angrier = false) {
    if (angrier) { this.anger = Math.min(3, this.anger + 1); this.angerT = 22; }
    if (this.busy) return;
    this.ch.path = null;
    this.moving = false;
    this.then = null;
    this.ch.headYawTarget = 0;
    this.ch.play("stumble", 0.6);
    this.state = "hit";
    this.timer = 1.3 - this.anger * 0.1;
    this.hitFrom = [fromX, fromZ];
  }

  startChase(target) {
    this.state = "chase";
    this.reached = false;
    this.target = target;
    this.ch.action = null;
    this.ch.headYawTarget = 0;
    this.repath = 0;
    this.game.say(this.ch, pick(LINES.teacherCatch), 2);
    this.ch.play("point", 0.8);
  }

  // The class got too loud: let go of whoever is being carried and turn on the class instead
  dropTarget() {
    this.reached = false;
    this.target = null;
    this.moving = false;
    this.then = null;
    this.ch.path = null;
    this.state = "looking";
    this.lookSpot = null;
    this.timer = 3.5;
    this.ch.play("lookaround", 3.5);
    this.game.say(this.ch, pick(LINES.teacherDrop), 2.2);
  }

  update(dt) {
    const ch = this.ch;
    const g = this.game;
    const p = g.player;

    if (this.angerT > 0) {
      this.angerT -= dt;
      if (this.angerT <= 0 && --this.anger > 0) this.angerT = 12; // cools down one step at a time
    }

    // Hearing. One noise is nothing; it has to go on for a while. At the board they turn round first, which is the
    // warning to stop. Only if it still goes on do they come over.
    this.bother = Math.max(0, this.bother - dt * 0.6);
    while (this.lastNoise < g.noises.length) {
      const n = g.noises[this.lastNoise++];
      if (this.busy || ["investigate", "looking", "hit"].includes(this.state)) continue;
      const blocked = g.world.sightBlocked(ch.x, ch.z, n.x, n.z, ch.y, n.y);
      const range = (blocked ? 7 : 14) * n.loud;
      if (dist2d(ch.x, ch.z, n.x, n.z, ch.y, n.y) < range) {
        this.bother += n.loud;
        const limit = PATIENCE - this.anger * 1.5;
        if (this.bother < limit) continue;
        if (this.state === "board") {
          this.bother = limit * 0.5;
          this.faceClass();
          g.say(ch, pick(LINES.teacherNoise), 1.8);
        } else this.investigate(n.x, n.z, Math.random() < 0.5 ? pick(LINES.teacherNoise) : null, n.y);
      }
    }

    // Watching the player student
    if (g.mode === "student" && p && !this.busy && g.playerFree() && g.now > g.graceUntil) {
      const sees = this.canSee(p);
      const d = dist2d(ch.x, ch.z, p.x, p.z, ch.y, p.y);
      this.eyesOn = sees ? this.eyesOn + dt : 0;
      const watching = this.watchingPlayer;
      let rate = 0;
      if (watching && g.playerActing() && g.now > g.unseenUntil) rate = watchFor(d);
      else if (watching && g.playerRunning() && !g.chaosNearby(p.x, p.z)) rate = RUN_RATE;
      rate = g.watchRate(rate, watching, this);
      this.seesPlayer = sees;
      this.detection = rate > 0 ? Math.min(1, this.detection + rate * dt) : Math.max(0, this.detection - dt * (sees ? 0.5 : FORGET));
      if (this.detection >= 1) {
        this.detection = 0;
        g.caught(p, this);
        this.startChase(p);
      }
    } else {
      this.seesPlayer = false;
      this.eyesOn = 0;
      this.detection = Math.max(0, this.detection - dt * 0.5);
    }

    this.watchRivals(dt);

    if (this.moving) {
      const done = ch.followPath(dt, this.speed, g.world);
      if (ch.gaveUp && ["carry", "walkback"].includes(this.state)) {
        // These have to end in the right place, so keep trying
        this.ch.path = g.world.path(ch.x, ch.z, this.goal.x, this.goal.z, ch.y, this.goal.y);
      } else if (done) {
        this.moving = false;
        const t = this.then;
        this.then = null;
        if (t) t();
      }
    }

    switch (this.state) {
      case "board":
        this.turnTo(this.boardYaw, dt, 7); // quick to turn away, slower to turn back
        if (!ch.action) ch.play("write", 0);
        this.timer -= dt;
        if (this.timer <= 0) {
          this.faceClass();
          if (Math.random() < 0.3) g.say(ch, pick(LINES.teacherBoard), 2);
        }
        break;
      case "face":
        this.turnTo(this.boardYaw + Math.PI, dt, 3);
        this.turning = angleDiff(ch.yaw, this.boardYaw + Math.PI) > 0.5;
        this.sweepT += dt;
        ch.headYawTarget = Math.sin(this.sweepT * 0.9) * 0.65;
        this.timer -= dt;
        if (this.timer <= 0) {
          ch.headYawTarget = 0;
          if (Math.random() < 0.25) this.stroll();
          else { this.state = "board"; this.timer = rand(6, 10); }
        }
        break;
      case "patrol":
        if (!this.moving) {
          const stop = PATROL[this.patrolIdx++ % PATROL.length];
          this.goTo(stop.x, stop.z, () => {
            if (stop.look !== undefined) {
              this.state = "peek";
              this.timer = rand(2.5, 4.5);
              this.peekYaw = stop.look;
              this.sweepT = 0;
            }
          }, 1.9, stop.y);
        }
        break;
      case "peek":
        this.turnTo(this.peekYaw, dt, 4);
        this.sweepT += dt;
        ch.headYawTarget = Math.sin(this.sweepT * 1.1) * 0.5;
        this.timer -= dt;
        if (this.timer <= 0) { ch.headYawTarget = 0; this.state = "patrol"; }
        break;
      case "stroll":
        if (!this.moving) this.home();
        break;
      case "hit":
        this.timer -= dt;
        if (this.timer <= 0) {
          // They only know roughly where it came from
          const [x, z] = this.hitFrom;
          this.investigate(x + rand(-1.5, 1.5), z + rand(-1.5, 1.5), pick(this.anger > 1 ? LINES.teacherAngry : LINES.teacherHit));
        }
        break;
      case "looking":
        if (this.lookSpot) ch.faceToward(this.lookSpot.x - ch.x, this.lookSpot.z - ch.z, dt, 4);
        this.timer -= dt;
        if (this.timer <= 0) this.home();
        break;
      case "chase": {
        const t = this.target;
        this.repath -= dt;
        if (this.repath <= 0) {
          this.repath = 0.4;
          this.goTo(t.x, t.z, null, 3.4 + this.anger * 0.4, t.y);
        }
        if (dist2d(ch.x, ch.z, t.x, t.z, ch.y, t.y) < 1.3) {
          this.moving = false;
          ch.path = null;
          if (t === g.player && !g.noEscape && !this.reached) { // arms out first: a chance to duck
            this.reached = true;
            this.state = "reach";
            this.reachT = 0;
            ch.yaw = angleTo(ch, t.x, t.z);
            ch.play("reach", REACH);
            g.reaching(this);
            break;
          }
          this.reached = false;
          g.pickUp(this, t);
          this.state = "carry";
          ch.play("carry", 0);
          // Down to the cafeteria: far enough that a student has time to get the class shouting
          this.goTo(DETENTION.stand.x + rand(-0.8, 0.8), DETENTION.stand.z, () => {
            this.state = "throwing";
            this.timer = 0.4;
            ch.yaw = DETENTION.yaw;
          }, CARRY_SPEED, 0);
        }
        break;
      }
      case "reach":
        this.reachT += dt;
        if (this.reachT >= REACH) { g.duck = null; this.state = "chase"; this.repath = 0; }
        break;
      case "carry":
        // A noisy class slows the teacher down
        if (this.target === g.player) this.speed = g.noEscape ? CARRY_SPEED * 1.3 : CARRY_SPEED * (1 - 0.35 * g.escape);
        break;
      case "throwing":
        this.timer -= dt;
        if (this.timer <= 0) {
          ch.action = null;
          ch.play("throw", 0.5);
          g.throwOut(this.target, this);
          this.target = null;
          this.home();
        }
        break;
      default:
        break;
    }
  }

  // The AI players (rivals.js) are watched by exactly the same rules as the human player.
  watchRivals(dt) {
    const g = this.game;
    if (g.mode !== "student" || this.busy) return;
    if (!this.suspects) { this.suspects = new Map(); this.rivalEyes = new Map(); }
    for (const r of g.rivals) {
      const b = r.brain;
      let k = this.suspects.get(r) || 0;
      if (!b.free) { this.suspects.set(r, 0); this.rivalEyes.set(r, 0); continue; }
      const sees = this.canSee(r);
      const d = dist2d(this.ch.x, this.ch.z, r.x, r.z, this.ch.y, r.y);
      const eyes = sees ? (this.rivalEyes.get(r) || 0) + dt : 0;
      this.rivalEyes.set(r, eyes);
      const watching = eyes >= this.noticeTime;
      let rate = 0;
      if (watching && r.actingUntil > g.now) rate = watchFor(d);
      else if (watching && r.running && !g.chaosNearby(r.x, r.z, r)) rate = RUN_RATE;
      k = rate > 0 ? k + rate * dt : Math.max(0, k - dt * (sees ? 0.5 : FORGET));
      this.suspects.set(r, k >= 1 ? 0 : k);
      if (k >= 1) { g.rivalCaught(r, this); this.startChase(r); return; }
    }
  }

  turnTo(yaw, dt, rate) {
    this.ch.faceToward(Math.sin(yaw), Math.cos(yaw), dt, rate);
  }

  faceClass() {
    this.ch.action = null;
    this.state = "face";
    this.timer = rand(3, 5); // includes the time it takes to turn round
    this.sweepT = 0;
    this.turning = true;
  }

  stroll() {
    const pts = ROOMS[this.room].stroll;
    const a = pick(pts);
    this.state = "stroll";
    this.goTo(a.x, a.z, () => {
      const b = pick(pts);
      this.goTo(b.x, b.z, null, 1.2);
    }, 1.2);
  }
}

export { zoneOf };
