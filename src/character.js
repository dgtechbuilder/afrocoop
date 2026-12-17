// Chunky, rounded characters: a bean-shaped body with the head merged in, big eyes and stubby legs.
import * as THREE from "three";
import * as TX from "./textures.js";

const SKINS = ["#4a2a14", "#5a3418", "#6b3f22", "#7a4a2a", "#8d5a35", "#a0683f", "#b07a4f"];
const HAIR = ["#1b1210", "#231710", "#2c1d14", "#140d0a"];
const IRIS = ["#4a2a12", "#5b3415", "#3a2010", "#6b4520"];

const pick = (a) => a[Math.floor(Math.random() * a.length)];
const matCache = new Map();
function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!matCache.has(key)) matCache.set(key, new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...opts }));
  return matCache.get(key);
}
const texCache = {};
const ghostCache = new Map();
function texMat(name, make) {
  if (!texCache[name]) texCache[name] = new THREE.MeshStandardMaterial({ map: make(), roughness: 0.7 });
  return texCache[name];
}

// Shared geometries keep a crowd of thirty characters cheap.
const G = {
  torso: new THREE.CapsuleGeometry(0.3, 0.3, 8, 20),
  head: new THREE.SphereGeometry(0.29, 28, 20),
  eyeWhite: new THREE.SphereGeometry(0.085, 16, 12),
  iris: new THREE.SphereGeometry(0.055, 14, 10),
  pupil: new THREE.SphereGeometry(0.03, 10, 8),
  glint: new THREE.SphereGeometry(0.013, 6, 4),
  nose: new THREE.SphereGeometry(0.04, 10, 8),
  ear: new THREE.SphereGeometry(0.06, 10, 8),
  sleeve: new THREE.SphereGeometry(0.095, 12, 10),
  arm: new THREE.CapsuleGeometry(0.055, 0.2, 4, 10),
  hand: new THREE.SphereGeometry(0.068, 12, 10),
  leg: new THREE.CapsuleGeometry(0.078, 0.16, 4, 10),
  sock: new THREE.CylinderGeometry(0.082, 0.082, 0.09, 12),
  shoe: new THREE.SphereGeometry(0.1, 12, 10),
  shorts: new THREE.CylinderGeometry(0.3, 0.31, 0.2, 24),
  skirt: new THREE.CylinderGeometry(0.29, 0.38, 0.3, 24),
  collar: new THREE.TorusGeometry(0.2, 0.04, 8, 24),
  tie: new THREE.BoxGeometry(0.07, 0.24, 0.03),
  hairCap: new THREE.SphereGeometry(0.305, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.42),
  hairCapShort: new THREE.SphereGeometry(0.298, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.33),
  puff: new THREE.SphereGeometry(0.13, 14, 10),
  braid: new THREE.CapsuleGeometry(0.03, 0.2, 4, 6),
  afro: new THREE.SphereGeometry(0.36, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.55),
  brow: new THREE.BoxGeometry(0.09, 0.018, 0.02),
  mouth: new THREE.TorusGeometry(0.05, 0.012, 6, 12, Math.PI),
  lens: new THREE.TorusGeometry(0.075, 0.012, 6, 16),
  book: new THREE.BoxGeometry(0.2, 0.26, 0.04),
  sweater: new THREE.CapsuleGeometry(0.305, 0.22, 8, 20),
  ring: new THREE.RingGeometry(0.36, 0.44, 28),
};

export function randomStudentLook() {
  const outfit = pick(["shorts", "shorts", "trousers", "trousers", "skirt", "dress", "dress", "pinafore"]);
  const hair = outfit === "skirt" || outfit === "dress" || outfit === "pinafore"
    ? pick(["puffs", "braids", "crop", "afro", "bun"])
    : pick(["crop", "crop", "short", "afro"]);
  return {
    kind: "student",
    skin: pick(SKINS),
    hairColor: pick(HAIR),
    iris: pick(IRIS),
    outfit,
    hair,
    sweater: Math.random() < 0.18,
    tie: outfit !== "dress" && Math.random() < 0.35,
    scale: 0.92 + Math.random() * 0.14,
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
    this.body = new THREE.Group();
    this.root.add(this.body);
    this.radius = this.isTeacher ? 0.4 : 0.33;

    // Movement and pose state
    this.x = 0;
    this.z = 0;
    this.y = 0;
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

    this.build();
    this.root.scale.setScalar(look.scale || 1);
  }

  build() {
    const L = this.look;
    const skin = mat(L.skin);
    const white = mat("#fbfbfb");
    const blue = mat("#2e5fa8");
    const navy = mat("#1d3557");
    const black = mat("#151515", { roughness: 0.35 });
    let shirt = white;
    let lower = blue;
    let legMat = skin;
    let socks = true;

    if (L.kind === "student") {
      if (L.outfit === "dress") {
        shirt = texMat("gingham", () => TX.gingham("#3d7fd1", 4));
        lower = shirt;
      } else if (L.outfit === "pinafore") {
        lower = texMat("pinafore", () => TX.gingham("#2e5fa8", 5));
      } else if (L.outfit === "trousers") {
        legMat = navy;
        lower = navy;
        socks = false;
      } else if (L.outfit === "skirt") {
        lower = blue;
      }
      if (L.sweater) shirt = mat("#2b4f8f");
    } else {
      // Teachers: semi-formal
      shirt = L.print ? texMat("print-" + L.print.join(), () => TX.waxPrint(...L.print)) : mat(L.shirt || "#cfe3f7");
      lower = L.lowerTex ? shirt : mat(L.lower || "#3b3b46");
      legMat = L.outfit === "trousers" ? lower : skin;
      socks = false;
    }

    // Legs (pivot at the hips)
    const hipY = 0.34;
    this.legs = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.12, hipY, 0);
      const leg = new THREE.Mesh(G.leg, legMat);
      leg.position.y = -0.14;
      pivot.add(leg);
      if (socks) {
        const sock = new THREE.Mesh(G.sock, white);
        sock.position.y = -0.24;
        pivot.add(sock);
      }
      const shoe = new THREE.Mesh(G.shoe, black);
      shoe.scale.set(0.95, 0.6, 1.35);
      shoe.position.set(0, -0.3, 0.04);
      pivot.add(shoe);
      this.root.add(pivot);
      this.legs.push(pivot);
    }

    // Bean body
    const torso = new THREE.Mesh(G.torso, shirt);
    torso.position.y = 0.76;
    torso.scale.set(1.0, 1.0, 0.86);
    this.body.add(torso);
    if (L.sweater && L.kind === "student") {
      const coll = new THREE.Mesh(G.collar, white);
      coll.rotation.x = Math.PI / 2;
      coll.position.y = 1.0;
      this.body.add(coll);
    } else if (L.kind === "student" && L.outfit !== "dress") {
      const coll = new THREE.Mesh(G.collar, white);
      coll.rotation.x = Math.PI / 2 - 0.25;
      coll.position.set(0, 0.99, 0.02);
      coll.scale.set(1, 1, 0.8);
      this.body.add(coll);
    }
    if (L.tie || (L.kind === "teacher" && L.tieColor)) {
      const tie = new THREE.Mesh(G.tie, mat(L.tieColor || "#1d3557"));
      tie.position.set(0, 0.86, 0.265);
      tie.rotation.x = -0.18;
      this.body.add(tie);
    }

    // Lower clothing over the bottom of the bean
    if (L.outfit === "shorts" || L.outfit === "trousers") {
      const s = new THREE.Mesh(G.shorts, lower);
      s.position.y = 0.42;
      s.scale.z = 0.88;
      this.body.add(s);
    } else {
      const s = new THREE.Mesh(G.skirt, lower);
      s.position.y = 0.4;
      s.scale.z = 0.9;
      this.body.add(s);
      if (L.outfit === "pinafore") {
        const bib = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.26, 0.04), lower);
        bib.position.set(0, 0.7, 0.265);
        this.body.add(bib);
      }
    }

    // Head merged into the top of the body
    const head = new THREE.Group();
    head.position.y = 1.13;
    this.head = head;
    this.body.add(head);
    const skull = new THREE.Mesh(G.head, skin);
    skull.scale.set(1, 1.02, 0.9);
    head.add(skull);
    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(G.ear, skin);
      ear.position.set(side * 0.27, -0.02, -0.02);
      ear.scale.set(0.5, 1, 0.8);
      head.add(ear);
      const eye = new THREE.Group();
      eye.position.set(side * 0.105, 0.04, 0.2);
      const ew = new THREE.Mesh(G.eyeWhite, white);
      ew.scale.set(1, 1.1, 0.75);
      eye.add(ew);
      const iris = new THREE.Mesh(G.iris, mat(L.iris));
      iris.position.z = 0.045;
      iris.scale.z = 0.6;
      eye.add(iris);
      const pupil = new THREE.Mesh(G.pupil, black);
      pupil.position.z = 0.072;
      pupil.scale.z = 0.5;
      eye.add(pupil);
      const glint = new THREE.Mesh(G.glint, white);
      glint.position.set(0.02, 0.025, 0.085);
      eye.add(glint);
      head.add(eye);
      const brow = new THREE.Mesh(G.brow, mat(L.hairColor));
      brow.position.set(side * 0.105, 0.15, 0.24);
      brow.rotation.z = side * -0.12;
      head.add(brow);
      if (L.glasses) {
        const lens = new THREE.Mesh(G.lens, mat("#222"));
        lens.position.set(side * 0.105, 0.04, 0.29);
        head.add(lens);
      }
    }
    const nose = new THREE.Mesh(G.nose, skin);
    nose.position.set(0, -0.04, 0.27);
    nose.scale.set(1.1, 0.8, 0.8);
    head.add(nose);
    const mouth = new THREE.Mesh(G.mouth, mat("#5a1f1a"));
    mouth.position.set(0, -0.095, 0.25);
    mouth.rotation.z = Math.PI;
    this.mouth = mouth;
    head.add(mouth);
    this.buildHair(head);

    // Arms (pivot at the shoulders)
    this.arms = [];
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.position.set(side * 0.31, 0.93, 0);
      pivot.rotation.z = side * 0.12;
      const sleeve = new THREE.Mesh(G.sleeve, shirt);
      pivot.add(sleeve);
      const arm = new THREE.Mesh(G.arm, skin);
      arm.position.y = -0.17;
      pivot.add(arm);
      const hand = new THREE.Mesh(G.hand, skin);
      hand.position.y = -0.31;
      pivot.add(hand);
      this.body.add(pivot);
      this.arms.push(pivot);
    }
    this.handR = new THREE.Object3D();
    this.handR.position.y = -0.36;
    this.arms[1].add(this.handR);

    if (L.kind === "teacher" && L.book) {
      const book = new THREE.Mesh(G.book, mat(L.book));
      book.position.set(0, -0.32, 0.08);
      book.rotation.x = 0.3;
      this.arms[0].add(book);
    }

    this.root.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = false;
      }
    });

    // Ring under the player's own character
    this.marker = new THREE.Mesh(G.ring, new THREE.MeshBasicMaterial({ color: "#ffd36b", transparent: true, opacity: 0.85 }));
    this.marker.rotation.x = -Math.PI / 2;
    this.marker.position.y = 0.03;
    this.marker.visible = false;
    this.root.add(this.marker);
  }

  buildHair(head) {
    const L = this.look;
    const hm = mat(L.hairColor, { roughness: 0.9 });
    const add = (geo, x, y, z, sx = 1, sy = 1, sz = 1) => {
      const m = new THREE.Mesh(geo, hm);
      m.position.set(x, y, z);
      m.scale.set(sx, sy, sz);
      head.add(m);
      return m;
    };
    switch (L.hair) {
      case "afro":
        add(G.afro, 0, 0.02, -0.03, 1, 1, 0.95);
        break;
      case "puffs":
        add(G.hairCap, 0, 0.0, 0, 1, 1, 0.92);
        add(G.puff, -0.2, 0.24, -0.05);
        add(G.puff, 0.2, 0.24, -0.05);
        break;
      case "bun":
        add(G.hairCap, 0, 0.0, 0, 1, 1, 0.92);
        add(G.puff, 0, 0.3, -0.12, 1, 0.9, 1);
        break;
      case "braids": {
        add(G.hairCap, 0, 0.0, 0, 1, 1, 0.92);
        for (let i = 0; i < 7; i++) {
          const a = -1.2 + i * 0.4;
          const b = add(G.braid, Math.sin(a) * 0.26, -0.05, -Math.cos(a) * 0.2 - 0.04);
          b.rotation.x = 0.2;
        }
        break;
      }
      case "short":
        add(G.hairCapShort, 0, 0.03, 0, 1, 1, 0.92);
        break;
      case "bald":
        break;
      case "wrap": {
        const wrap = new THREE.Mesh(G.afro, mat(L.wrapColor || "#c0392b"));
        wrap.position.set(0, 0.06, -0.02);
        wrap.scale.set(1.02, 1.15, 1.0);
        head.add(wrap);
        break;
      }
      default:
        add(G.hairCap, 0, 0.0, 0, 1, 1, 0.92);
    }
  }

  // See-through mode, used when this character stands between the camera and the player.
  setGhost(on) {
    if (this.ghost === on) return;
    this.ghost = on;
    this.root.traverse((o) => {
      if (!o.isMesh || o === this.marker) return;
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
        o.castShadow = true;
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

  // Follow this.path; returns true when the end is reached.
  followPath(dt, speed, world) {
    if (!this.path || !this.path.length) return true;
    const [tx, tz] = this.path[0];
    const dx = tx - this.x;
    const dz = tz - this.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.25) {
      this.path.shift();
      if (!this.path.length) {
        this.path = null;
        return true;
      }
      return false;
    }
    const step = Math.min(d, speed * dt);
    this.x += (dx / d) * step;
    this.z += (dz / d) * step;
    this.faceToward(dx, dz, dt);
    this.speedNow = speed;
    if (world) world.resolve(this, this.radius * 0.8);
    return false;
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
    const running = sp > 2.2;
    this.phase += dt * (running ? 13 : 8.5) * (moving ? 1 : 0);
    const amp = moving ? (running ? 1.0 : 0.6) : 0;
    const swing = Math.sin(this.phase) * amp;

    // Defaults
    let legL = swing;
    let legR = -swing;
    let armLx = -swing * 0.8;
    let armRx = swing * 0.8;
    let armLz = -0.12;
    let armRz = 0.12;
    let bodyY = Math.abs(Math.sin(this.phase)) * 0.04 * amp;
    let lean = running ? 0.18 : 0;
    let roll = 0;

    if (this.pose === "sit") {
      legL = legR = -1.45;
      bodyY = 0.07;
      armLx = armRx = -0.5;
    } else if (this.pose === "dazed") {
      legL = legR = -1.45;
      bodyY = -0.26;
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
          break;
        case "bang":
          armLx = armRx = -1.1 + Math.sin(a.t * 28) * 0.45;
          lean = 0.15;
          break;
        case "shove":
          armLx = armRx = -1.55;
          lean = k < 0.5 ? 0.25 : 0;
          break;
        case "cheer":
          armLz = -2.6 + Math.sin(a.t * 14) * 0.3;
          armRz = 2.6 - Math.sin(a.t * 14) * 0.3;
          armLx = armRx = 0;
          break;
        case "stumble":
          roll = Math.sin(a.t * 18) * 0.3 * (1 - k);
          lean = -0.25 * (1 - k);
          armLz = -1.2;
          armRz = 1.2;
          break;
        case "write":
          armRx = -2.2 + Math.sin(a.t * 6) * 0.15;
          armRz = 0.3 + Math.sin(a.t * 9) * 0.1;
          break;
        case "point":
          armRx = -1.6;
          armRz = 0.05;
          break;
        case "carry":
          armLx = armRx = -3.05;
          armLz = -0.2;
          armRz = 0.2;
          break;
        case "lookaround":
          this.headYaw = Math.sin(a.t * 2.4) * 0.9;
          break;
        case "laugh":
          bodyY += Math.abs(Math.sin(a.t * 20)) * 0.03;
          lean = -0.1;
          break;
        case "drum":
          armLx = -1.1 + Math.sin(a.t * 22) * 0.45;
          armRx = -1.1 - Math.sin(a.t * 22) * 0.45;
          break;
        default:
          break;
      }
      if (a.t >= a.dur && a.dur > 0) this.action = null;
    }

    this.headYaw += (this.headYawTarget - this.headYaw) * Math.min(1, dt * 5);
    if (!a || a.name !== "lookaround") this.head.rotation.y = this.headYaw;
    else this.head.rotation.y = this.headYaw;

    this.legs[0].rotation.x = legL;
    this.legs[1].rotation.x = legR;
    this.arms[0].rotation.x = armLx;
    this.arms[1].rotation.x = armRx;
    this.arms[0].rotation.z = armLz;
    this.arms[1].rotation.z = armRz;
    this.body.position.y = bodyY;
    this.body.rotation.x = lean;
    this.body.rotation.z = roll;

    if (this.pose !== "carried" && this.pose !== "flying") {
      this.root.position.set(this.x, this.y, this.z);
      this.root.rotation.set(0, this.yaw, 0);
    }
    this.speedNow *= 0.5;
  }

  // World position of the head, for speech bubbles and line of sight.
  headPos(out = new THREE.Vector3()) {
    return this.head.getWorldPosition(out);
  }
}
