// Chunky, rounded characters: a bean-shaped body with the head merged in, big eyes and stubby legs.
// The bodies, uniforms and hair are modelled and rigged in Blender; this file dresses and animates them.
import * as THREE from "three";
import { CLEAR } from "./nav.js";
import * as TX from "./textures.js";
import { assemble } from "./models.js";

const SKINS = ["#4a2a14", "#5a3418", "#6b3f22", "#7a4a2a", "#8d5a35", "#a0683f", "#b07a4f"];
const HAIR = ["#1b1210", "#231710", "#2c1d14", "#140d0a"];
const IRIS = ["#4a2a12", "#5b3415", "#3a2010", "#6b4520"];

const ACCENTS = ["#2e86de", "#2e86de", "#2e86de", "#1f4f7a", "#e1b12c"];

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const texCache = {};
const ghostCache = new Map();
function texMat(name, make) {
  if (!texCache[name]) {
    const map = make();
    map.repeat.set(1, 1); // the pattern scale is set by the models' UVs
    texCache[name] = new THREE.MeshStandardMaterial({ map, roughness: 0.7 });
  }
  return texCache[name];
}
const ringGeo = new THREE.RingGeometry(0.36, 0.44, 28);

// Which Blender parts (art/blender/characters.py) each outfit is made of.
const BASE = ["head", "eyeWhites", "irises", "pupils", "glints", "lids", "brows", "mouth", "arms", "shoes"];
const SHIRT = ["shirt", "sleevesShort", "collar"];
const BADGE = ["shirtTrim", "crest"];
const BARE = ["legsBare", "socks"];
const STUDENT_OUTFITS = {
  shorts: [...SHIRT, ...BADGE, "pelvis", "legsShorts", ...BARE],
  trousers: [...SHIRT, ...BADGE, "pelvis", "legsTrousers"],
  skirt: [...SHIRT, ...BADGE, "skirtPleated", "legsShorts", ...BARE],
  dress: ["dressTop", "sleevesDress", "collar", "skirtGingham", ...BARE],
  pinafore: [...SHIRT, "skirtGingham", "pinaforeBib", ...BARE],
};
const TEACHER_OUTFITS = {
  trousers: ["shirt", "shirtTrim", "sleevesLong", "collar", "pelvis", "legsTrousers", "watch"],
  skirt: ["shirt", "sleevesShort", "dressSkirt", "legsBare", "watch"],
};
const HIP_Y = 0.36; // rest height of the body bone
const LEG_Y = 0.37; // rest height of the leg bones

// How big the students of each class are. Class 9 is the tallest, 7 and 8 match, 6 is the shortest. Teachers are 1.22.
export const CLASS_SIZE = { 6: 0.8, 7: 0.95, 8: 0.95, 9: 1.11 };
const SEAT_H = HIP_Y + 0.12; // how high a size 1 student's hips are when sitting at a desk

export function randomStudentLook(classNo = pick([6, 7, 8, 9])) {
  const outfit = pick(["shorts", "shorts", "trousers", "trousers", "skirt", "dress", "dress", "pinafore"]);
  const hair = outfit === "skirt" || outfit === "dress" || outfit === "pinafore"
    ? pick(["puffs", "puffs", "braids", "braids", "crop", "afro", "bun", "bantu"])
    : pick(["crop", "crop", "short", "short", "afro", "flattop"]);
  return {
    kind: "student",
    classNo,
    skin: pick(SKINS),
    hairColor: pick(HAIR),
    iris: pick(IRIS),
    outfit,
    hair,
    sweater: (outfit === "shorts" || outfit === "trousers") && Math.random() < 0.3,
    bag: Math.random() < 0.15,
    accent: pick(ACCENTS),
    tie: outfit !== "dress" && Math.random() < 0.35,
    scale: CLASS_SIZE[classNo] * (0.985 + Math.random() * 0.03), // never enough to blur two classes
  };
}

// Prefects are the only students in a blazer. It is the blue of the uniform, and so is whatever they wear below it.
export function prefectLook(classNo) {
  const outfit = pick(["shorts", "trousers", "skirt"]);
  return {
    ...randomStudentLook(classNo), // as tall as the rest of their class
    outfit,
    hair: outfit === "skirt" ? pick(["bun", "braids", "crop"]) : pick(["crop", "short", "flattop"]),
    lower: "#2e5fa8",
    blazer: true,
    tie: true,
    sweater: false,
    bag: false,
  };
}

export function teacherLook(style) {
  return {
    kind: "teacher",
    skin: pick(SKINS),
    hairColor: pick(HAIR),
    iris: pick(IRIS),
    ...style,
    scale: 1.22,
  };
}

export class Character {
  constructor(look) {
    this.look = look;
    this.isTeacher = look.kind === "teacher";
    this.root = new THREE.Group();
    this.radius = this.isTeacher ? 0.4 : 0.33;

    // Movement and pose state
    this.x = 0;
    this.z = 0;
    this.y = 0;
    this.lift = 0; // height above the floor, when up on a desk
    this.yaw = 0;
    this.vx = 0;
    this.vz = 0;
    this.speedNow = 0;
    this.phase = Math.random() * 10;
    this.pose = "stand"; // stand | sit | carried | dazed | flying
    this.action = null; // {name, t, dur}
    this.headYaw = 0;
    this.headYawTarget = 0;
    this.path = null;
    this.walkSpeed = 1.35;
    this.carriedBy = null;
    this.bubble = null;
    this.talkT = 0; // seconds of talking left, moves the mouth
    this.blinkT = Math.random() * 4;

    this.build();
    this.root.scale.setScalar(look.scale || 1);
  }

  build() {
    const L = this.look;
    const kind = this.isTeacher ? "t" : "s";
    const names = [...BASE, ...(this.isTeacher ? TEACHER_OUTFITS : STUDENT_OUTFITS)[L.outfit], "hair_" + L.hair];
    if (L.tie || L.tieColor) names.push("tie");
    if (L.glasses) names.push("glasses");
    if (L.book) names.push("book");
    if (L.bag) names.push("backpack");
    if (L.sweater) {
      for (const n of BADGE) names.splice(names.indexOf(n), 1);
      names.push("vest");
    }
    if (L.blazer) {
      for (const n of [...BADGE, "sleevesShort"]) names.splice(names.indexOf(n), 1);
      names.push("blazer", "sleevesBlazer");
    }
    const colors = {
      Skin: L.skin, Hair: L.hairColor, Iris: L.iris, White: "#fbfbfb", Shirt: L.shirt || "#fbfbfb",
      Lower: L.lower || (L.outfit === "trousers" ? "#1d3557" : "#2e5fa8"),
      Tie: L.tieColor || "#1d3557", Accent: L.accent || "#2e86de", Wrap: L.wrapColor || "#c0392b", Book: L.book || "#c0392b",
      Gold: "#f2c230", Black: "#151515", Shoe: "#17181c", Mouth: "#5a1f1a", Tongue: "#d9675f",
    };
    const textures = {
      Gingham: L.outfit === "pinafore" ? texMat("pinafore", () => TX.gingham("#2e5fa8")) : texMat("gingham", () => TX.gingham("#3d7fd1")),
    };
    if (L.print) textures.Shirt = texMat("print-" + L.print.join(), () => TX.waxPrint(...L.print));

    const rig = assemble(kind, names, colors, textures);
    this.rig = rig;
    this.root.add(rig.root, ...rig.meshes, rig.shadow);
    const b = rig.bones;
    this.body = b.body;
    this.head = b.head;
    this.eyes = b.eyes;
    this.brows = b.brows;
    this.mouth = b.mouth;
    this.arms = [b.armL, b.armR];
    this.fores = [b.foreL, b.foreR];
    this.legs = [b.legL, b.legR];
    this.shins = [b.shinL, b.shinR];
    this.browY = this.brows.position.y;
    this.handR = new THREE.Object3D();
    this.handR.position.set(0, -0.21, 0.03);
    b.foreR.add(this.handR);

    // Ring under the player's own character
    this.marker = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: "#ffd36b", transparent: true, opacity: 0.85 }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.03;
    this.marker.visible = false;
    this.root.add(this.marker);
  }

  // Frees this character's own geometry once it has left the game.
  dispose() {
    this.rig.dispose();
    this.marker.material.dispose();
  }

  // See-through mode, used when this character stands between the camera and the player.
  setGhost(on) {
    if (this.ghost === on) return;
    this.ghost = on;
    this.root.traverse((o) => {
      if (!o.isMesh || o === this.marker || o === this.rig.shadow) return;
      if (on) {
        o.userData.solidMat = o.material;
        if (!ghostCache.has(o.material)) {
          const g = o.material.clone();
          g.transparent = true;
          g.opacity = 0.28;
          g.depthWrite = false;
          ghostCache.set(o.material, g);
        }
        o.material = ghostCache.get(o.material);
      } else if (o.userData.solidMat) {
        o.material = o.userData.solidMat;
      }
    });
  }

  setPosition(x, z) {
    this.x = x;
    this.z = z;
  }

  play(name, dur) {
    this.action = { name, t: 0, dur };
  }

  get acting() {
    return this.action ? this.action.name : null;
  }

  // Follow this.path; returns true when the end is reached. If something keeps blocking the way it plans a new route,
  // and after a few tries it stops where it is and sets `gaveUp`, so nobody walks on the spot for ever.
  followPath(dt, speed, world) {
    this.gaveUp = false;
    if (!this.path || !this.path.length) return true;
    // Cut the corner as soon as the point after next is in clear reach
    this.lookT = (this.lookT || 0) - dt;
    if (this.path.length > 1 && this.lookT <= 0) {
      this.lookT = 0.2;
      const [nx, nz, ny = this.y] = this.path[1];
      if (!world.walkBlocked(this.x, this.z, nx, nz, CLEAR - 0.02, this.y, ny)) this.path.shift();
    }
    const [tx, tz] = this.path[0];
    const dx = tx - this.x;
    const dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.25) {
      this.path.shift();
      if (this.path.length) return false;
      return this.endWalk();
    }
    // Hardly moved for a second?
    const m = this.blockedAt || (this.blockedAt = { x: this.x, z: this.z, t: 0, tries: 0 });
    m.t += dt;
    if (Math.hypot(this.x - m.x, this.z - m.z) > 0.4) this.blockedAt = null;
    else if (m.t > 0.9) {
      m.t = 0;
      if (++m.tries > 3) { this.gaveUp = true; return this.endWalk(); }
      const [ex, ez, ey = this.y] = this.path[this.path.length - 1];
      this.path = world.path(this.x, this.z, ex, ez, this.y, ey);
      return false;
    }
    const step = Math.min(d, speed * dt);
    world.slide(this, (dx / d) * step, (dz / d) * step, this.radius * 0.8);
    this.faceToward(dx, dz, dt);
    this.speedNow = speed;
    return false;
  }

  endWalk() {
    this.path = null;
    this.blockedAt = null;
    return true;
  }

  faceToward(dx, dz, dt, rate = 10) {
    const target = Math.atan2(dx, dz);
    let d = target - this.yaw;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    this.yaw += d * Math.min(1, dt * rate);
  }

  update(dt) {
    const sp = this.speedNow;
    const moving = sp > 0.1 && this.pose === "stand";
    // The player walks faster than other characters run, so speed alone can't pick their stride
    const running = this.isPlayer ? !!this.running : sp > 2.2;
    const cadence = (running ? 13 : 8.5) * (this.isPlayer ? 1.4 : 1);
    this.phase += dt * cadence * (moving ? 1 : 0);
    const amp = moving ? (running ? 1.0 : 0.6) : 0;
    const swing = Math.sin(this.phase) * amp;

    // Defaults
    let legL = swing;
    let legR = -swing;
    let armLx = -swing * 0.8;
    let armRx = swing * 0.8;
    let armLz = -0.3;
    let armRz = 0.3;
    // Knees and elbows bend with the stride
    let kneeL = Math.max(0, Math.cos(this.phase)) * amp * 0.9;
    let kneeR = Math.max(0, -Math.cos(this.phase)) * amp * 0.9;
    let elbow = running ? -1.1 : -0.22;
    let legsDrop = 0;
    let smile = 0.42;
    let browUp = 0;
    let bodyY = Math.abs(Math.sin(this.phase)) * 0.04 * amp;
    let lean = running ? 0.18 : 0;
    let roll = 0;

    if (this.pose === "sit") {
      legL = legR = -1.4;
      kneeL = kneeR = 1.3;
      bodyY = legsDrop = 0.12;
      armLx = armRx = -0.55;
      elbow = -0.45;
    } else if (this.pose === "mat") {
      legL = legR = -1.45;
      kneeL = kneeR = 0.35;
      bodyY = legsDrop = -0.24;
      armLx = armRx = -0.5;
      elbow = -0.6;
    } else if (this.pose === "dazed") {
      legL = legR = -1.45;
      bodyY = legsDrop = -0.24;
      smile = 0.3;
      browUp = 0.012;
      roll = Math.sin(performance.now() / 200) * 0.15;
      armLz = -0.9;
      armRz = 0.9;
    } else if (this.pose === "carried" || this.pose === "flying") {
      const k = performance.now() / 70;
      legL = Math.sin(k) * 0.9;
      legR = -Math.sin(k) * 0.9;
      armLz = -1.4 + Math.sin(k * 1.3) * 0.5;
      armRz = 1.4 - Math.sin(k * 1.3) * 0.5;
      armLx = armRx = 0;
      kneeL = kneeR = 0.5;
      smile = 1.25;
      browUp = 0.02;
    }

    // One-off actions layered on top
    const a = this.action;
    if (a) {
      a.t += dt;
      const k = a.t / a.dur;
      switch (a.name) {
        case "throw":
          armRx = k < 0.4 ? -2.8 * (k / 0.4) : -2.8 + 3.6 * Math.min(1, (k - 0.4) / 0.3);
          armRz = 0.2;
          elbow = k < 0.4 ? -0.9 : -0.1;
          smile = 0.8;
          break;
        case "aim": // arm back, ready to throw
          armRx = -2.7 + Math.sin(a.t * 5) * 0.06;
          armRz = 0.25;
          elbow = -0.9;
          armLx = -1.2;
          lean = -0.08;
          smile = 0.7;
          break;
        case "dance": {
          const b = a.t * 11.7; // two steps to a beat of the score
          armLx = armRx = -2.6;
          armLz = -0.5 + Math.sin(b) * 0.5;
          armRz = 0.5 + Math.sin(b) * 0.5;
          elbow = -0.6 + Math.cos(b) * 0.3;
          legL = Math.max(0, Math.sin(b)) * -0.7;
          legR = Math.max(0, -Math.sin(b)) * -0.7;
          kneeL = -legL;
          kneeR = -legR;
          roll = Math.sin(b) * 0.16;
          bodyY += Math.abs(Math.sin(b)) * 0.07;
          smile = 1.1;
          browUp = 0.012;
          break;
        }
        case "bang":
          armLx = armRx = -1.1 + Math.sin(a.t * 28) * 0.45;
          elbow = -0.5;
          smile = 1;
          lean = 0.15;
          break;
        case "reach": // both hands out, leaning in
          armLx = armRx = -1.5 * Math.min(1, a.t * 5);
          armLz = 0.18; armRz = -0.18;
          elbow = 0;
          lean = 0.3 * Math.min(1, a.t * 3);
          break;
        case "duck":
          armLx = armRx = -2.4;
          elbow = -1.6;
          lean = 0.95;
          break;
        case "shove":
          armLx = armRx = -1.55;
          elbow = k < 0.35 ? -0.8 : 0;
          lean = k < 0.5 ? 0.25 : 0;
          break;
        case "cheer":
          armLz = -2.6 + Math.sin(a.t * 14) * 0.3;
          armRz = 2.6 - Math.sin(a.t * 14) * 0.3;
          armLx = armRx = 0;
          elbow = -0.2;
          smile = 1.2;
          browUp = 0.012;
          break;
        case "stumble":
          roll = Math.sin(a.t * 18) * 0.3 * (1 - k);
          lean = -0.25 * (1 - k);
          smile = 0.9;
          browUp = 0.02;
          armLz = -1.2;
          armRz = 1.2;
          break;
        case "write":
          armRx = -2.2 + Math.sin(a.t * 6) * 0.15;
          armRz = 0.3 + Math.sin(a.t * 9) * 0.1;
          break;
        case "point":
          armRx = -1.6;
          elbow = 0;
          armRz = 0.05;
          break;
        case "carry":
          armLx = armRx = -3.05;
          elbow = 0;
          armLz = -0.2;
          armRz = 0.2;
          break;
        case "lookaround":
          this.headYaw = Math.sin(a.t * 2.4) * 0.9;
          break;
        case "laugh":
          bodyY += Math.abs(Math.sin(a.t * 20)) * 0.03;
          lean = -0.1;
          smile = 0.7 + Math.abs(Math.sin(a.t * 20)) * 0.6;
          break;
        case "drum":
          armLx = -1.1 + Math.sin(a.t * 22) * 0.45;
          armRx = -1.1 - Math.sin(a.t * 22) * 0.45;
          elbow = -0.5;
          break;
        default:
          break;
      }
      if (a.t >= a.dur && a.dur > 0) this.action = null;
    }

    this.headYaw += (this.headYawTarget - this.headYaw) * Math.min(1, dt * 5);
    this.head.rotation.y = this.headYaw;

    this.legs[0].rotation.x = legL;
    this.legs[1].rotation.x = legR;
    this.arms[0].rotation.x = armLx;
    this.arms[1].rotation.x = armRx;
    this.arms[0].rotation.z = armLz;
    this.arms[1].rotation.z = armRz;
    for (const f of this.fores) f.rotation.x = elbow;
    this.shins[0].rotation.x = kneeL;
    this.shins[1].rotation.x = kneeR;
    for (const l of this.legs) l.position.y = LEG_Y + legsDrop;
    this.body.position.y = HIP_Y + bodyY;
    this.body.rotation.x = lean;
    this.body.rotation.z = roll;

    // Face: blinking, talking and eyebrows
    if (this.talkT > 0) {
      this.talkT -= dt;
      smile = 0.55 + Math.abs(Math.sin(this.talkT * 13)) * 0.7;
    }
    this.blinkT -= dt;
    if (this.blinkT < 0) this.blinkT = 1.8 + Math.random() * 3.5;
    this.eyes.scale.y = this.blinkT < 0.12 ? 0.12 : 1;
    this.mouth.scale.y += (smile - this.mouth.scale.y) * Math.min(1, dt * 18 + (dt === 0 ? 1 : 0));
    this.brows.position.y = this.browY + browUp;

    if (this.pose !== "carried" && this.pose !== "flying") {
      // The benches are one height, so small students are lifted onto them and tall ones sit lower
      const seat = this.pose === "sit" ? SEAT_H * (1 - this.root.scale.y) : 0;
      this.root.position.set(this.x, this.y + this.lift + seat, this.z);
      this.root.rotation.set(0, this.yaw, 0);
    }
    // The roof keeps the sun off the first floor, so nobody up there needs a shadow
    this.rig.shadow.visible = this.root.position.y < 2.5;
    this.speedNow *= 0.5;
  }

  // World position of the head, for speech bubbles and line of sight.
  headPos(out = new THREE.Vector3()) {
    return this.head.getWorldPosition(out);
  }
}
