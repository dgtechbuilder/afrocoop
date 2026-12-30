// Lays out the school: a ring of four classes on the first floor, an open cafeteria in the middle of the ground floor,
// one ramp and one stair between them, and a round compound with fields, parking and an assembly area.
// The pieces are modelled in Blender (art/blender/circle.py and school.py); this file turns copies of them into
// place and adds collision, signs, lights and navigation.
//
// Places in the ring are given as (angle, u, r): the angle round the school in degrees (0 faces the gate, positive
// is to the right as you walk out), r metres from the middle, and u metres sideways.
import * as THREE from "three";
import { World2D } from "./nav.js";
import { PropBatch, propParts, propMesh, shadowOnly } from "./models.js";
import * as TX from "./textures.js";

// These match art/blender/circle.py
export const FLOOR2 = 3.6; // height of the first floor
export const CEIL2 = FLOOR2 + 4.48; // ceiling of the classes
const SLAB = 0.35;
const R_VOID = 8.6, R_IN = 14, R_OUT = 27, R_WALL = 54;
const MID = 11.3; // middle of the gallery, clear of the wall and the railing
const DOOR = 1.05, DOOR_H = 2.62; // half the width of a class doorway, and its height
const FRONT_Z = 15; // how far the gallery reaches over the entrance
const RAMP = { x0: -6.6, x1: -2.2, z0: 15, z1: 33 };
const STAIR = { x0: 2.2, x1: 5.8, z0: 15, z1: 21.5 };

const D = Math.PI / 180;
const hw = (r) => r * Math.tan(5 * D);
const loc = (deg, u, r) => { const a = deg * D; return { x: r * Math.sin(a) + u * Math.cos(a), z: r * Math.cos(a) - u * Math.sin(a) }; };

// The four classes. Only the ones with a `room` are open; the others are locked. `no` is the class number, which also
// sets how tall its students are.
export const CLASSES = [
  { no: 9, at: -55, name: "CLASS 9", tree: "BAOBAB", teacher: "Mr. Mensah", room: "A", door: 1 },
  { no: 6, at: 55, name: "CLASS 6", tree: "ACACIA", teacher: "Mrs. Wanjiru", room: "B", door: -1 },
  { no: 7, at: 105, name: "CLASS 7", tree: "MANGO", teacher: "Mr. Okafor", door: -1 },
  { no: 8, at: -105, name: "CLASS 8", tree: "MVULE", teacher: "Mrs. Dlamini", door: 1 },
];
export const classSign = (c) => TX.label([c.name, c.tree], { h: 160 });
export const teacherPlate = (c) => TX.label([c.teacher], { h: 128, bg: "#fff6e4", fg: "#5b3418", accent: "#a8472a", size: 62 });

// Where the teacher stands in the open classes. boardYaw: facing the board. in: just inside the door. peek: outside it.
export const ROOMS = {};
for (const c of CLASSES) {
  if (!c.room) continue;
  ROOMS[c.room] = {
    no: c.no, at: c.at, board: { ...loc(c.at, 0.9, 16), y: FLOOR2 }, boardYaw: c.at * D + Math.PI,
    peek: { ...loc(c.at + c.door * 20, 0, 12), y: FLOOR2 }, peekYaw: (c.at + c.door * 20) * D,
    stroll: [[-6.2, 18.6], [6.2, 18.6], [-6.6, 20], [6.6, 20], [-2.6, 20], [2.6, 20], [0, 22], [-6, 25.2], [6, 25.2], [0, 25.2]].map(([u, r]) => ({ ...loc(c.at, u, r), y: FLOOR2 })),
  };
}
// Caught students are carried down to the big round mat in the cafeteria
export const DETENTION = { x: 0, z: 0, r: 3.3, stand: { x: 0, z: 4.6 }, yaw: Math.PI };
// The patrolling teacher's round: the gallery, down the stair, through the cafeteria and back up the ramp
export const PATROL = [
  { ...loc(0, 0, 12.4), y: FLOOR2 }, { ...ROOMS.B.peek, look: ROOMS.B.peekYaw }, { ...loc(105, 0, MID), y: FLOOR2 }, { ...loc(180, 0, MID), y: FLOOR2, look: 0 },
  { ...loc(-105, 0, MID), y: FLOOR2 }, { ...ROOMS.A.peek, look: ROOMS.A.peekYaw }, { x: 4, z: 23, y: 0 }, { x: 0, z: 6.5, y: 0, look: Math.PI }, { x: -4.4, z: 34.5, y: 0 },
];
// Places the AI players wander to when there is nothing to do where they are
export const WANDER = [
  { ...loc(-55, 0, 25), y: FLOOR2 }, { ...loc(55, 0, 25), y: FLOOR2 }, { ...loc(-55, 5.4, 19), y: FLOOR2 }, { ...loc(55, -5.4, 19), y: FLOOR2 },
  { ...loc(0, 0, MID), y: FLOOR2 }, { x: 5, z: 6, y: 0 }, { x: -5, z: 6, y: 0 },
];

const angleAt = (x, z) => Math.abs(Math.atan2(x, z)) / D; // away from the front, 0..180
const inRect = (R, x, z, pad = 0) => x > R.x0 - pad && x < R.x1 + pad && z > R.z0 - pad && z < R.z1 + pad;
function overSlab(x, z) { // is there an upper floor here?
  const r = Math.hypot(x, z);
  if (r < R_VOID || r > R_OUT) return false;
  return r < R_IN || angleAt(x, z) > 30 || z < FRONT_Z;
}

// How high is the floor at (x, z), for someone whose feet are at about y?
export function surface(x, z, y = 0) {
  for (const R of [RAMP, STAIR]) if (inRect(R, x, z)) return FLOOR2 * (R.z1 - z) / (R.z1 - R.z0);
  return (y || 0) > FLOOR2 / 2 && overSlab(x, z) ? FLOOR2 : 0;
}
function rampAt(x, z, y = 0) {
  for (const R of [RAMP, STAIR]) {
    if (inRect(R, x, z)) return R;
    if (x > R.x0 && x < R.x1 && ((y > FLOOR2 / 2 && z > R.z0 - 1.6 && z <= R.z0) || (y < 0.3 && z >= R.z1 && z < R.z1 + 1.9))) return R;
  }
  return null;
}
// Someone upstairs and someone downstairs see each other over the railing, but not through the floor
function slabCut(ax, ea, az, bx, eb, bz) {
  const h = FLOOR2 - SLAB / 2;
  if ((ea - h) * (eb - h) >= 0) return false;
  const t = (h - ea) / (eb - ea);
  const x = ax + (bx - ax) * t, z = az + (bz - az) * t;
  return overSlab(x, z) && !inRect(RAMP, x, z) && !inRect(STAIR, x, z);
}
// The lowest ceiling over a point that is itself at height y
export function ceilingAt(x, z, y) {
  const slab = overSlab(x, z);
  if (y < FLOOR2 - SLAB) return slab ? FLOOR2 - SLAB : Infinity;
  const r = Math.hypot(x, z);
  if (r < R_VOID - 1.7 || r > 29.6 || (angleAt(x, z) < 30 && r > 20.2)) return Infinity;
  return CEIL2;
}

export function zoneOf(x, z, y = 0) {
  const r = Math.hypot(x, z);
  if ((y || 0) > FLOOR2 / 2) {
    if (r > R_IN) for (const k in ROOMS) if (Math.abs(((Math.atan2(x, z) / D - ROOMS[k].at + 540) % 360) - 180) < 25) return k;
    return "hall";
  }
  return r < R_IN ? "cafeteria" : "yard";
}

const DESK_ROWS = [18.4, 20.6, 22.8]; // r
const DESK_COLS = [-3.9, -1.3, 1.3, 3.9]; // u
const INDOORS = { cast: false }; // the sun never reaches these, so they cast no shadow
const CANOPY_Y = 3.3; // height of the canopy model's centre

export function buildWorld(scene) {
  const w2 = new World2D({ surface, rampAt, slabCut });
  const occluders = [];
  const fans = [];
  const seats = [];
  const itemSpots = [];
  const deskTops = [];
  const fadeables = [];
  const batch = new PropBatch();
  // Pieces are kept in groups, so a class nobody can see into, or the compound seen from inside a class, isn't drawn
  const groups = { core: new THREE.Group(), yard: new THREE.Group(), A: new THREE.Group(), B: new THREE.Group() };
  scene.add(...Object.values(groups));
  let group = "core";
  const layout = []; // single pieces and signs, for the Blender preview (art/blender/export_layout.cjs)
  const place = (name, x, y, z, o) => batch.place(name, x, y, z, { group, ...o });
  const bay = (name, deg, opts = INDOORS) => place(name, 0, 0, 0, { yaw: deg * D, opts });

  // Pictures for the materials that need more than their Blender colour
  const PICTURES = { Earth: TX.earth(), Tile: TX.roofTiles(), Plank: TX.planks(), Stone: TX.stonework(), Imigongo: TX.imigongo(), BrownFloor: TX.brownFloor(), Mat: TX.mat() };
  for (const k in PICTURES) PICTURES[k].flipY = false;
  const pictured = new Set();
  const dress = (name) => {
    for (const { material } of propParts(name)) {
      const map = PICTURES[material.name];
      if (map && !pictured.has(material)) { material.map = map; material.color.set("#ffffff"); material.needsUpdate = true; pictured.add(material); }
    }
  };
  for (const n of ["bayOuter", "bayInner", "bayDoor", "bayLower", "gallery", "frontSlab", "pier", "partition", "endWallR", "endWallL", "classFloor", "ceilingBay", "boardWall", "roofFold",
    "roofFoldFront", "frontPost", "ramp", "stair", "planter", "cafeFloor", "sitMat", "kitchen", "yardWall", "gateWall", "gate", "podium", "bus", "bed"]) dress(n);

  const add = (geo, m, x, y, z, { cast = true, receive = true } = {}) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    groups[group].add(mesh);
    return mesh;
  };
  const board = (w, h, map, x, y, z, yaw, extra = {}) => {
    const m = add(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map, roughness: 0.85, ...extra }), x, y, z, { cast: false });
    m.rotation.y = yaw;
    layout.push({ board: map.image, w, h, x, y, z, yaw });
    return m;
  };
  const single = (name, o) => layout.push({ name, x: o.position.x, y: o.position.y, z: o.position.z, yaw: o.rotation.y, sy: o.scale.y, sz: o.scale.z, scale: o.scale.x });

  // Invisible stand-ins for the solid parts of the models. The camera checks these instead of the detailed
  // meshes, which keeps it fast and stops it catching on small details.
  const proxyMat = new THREE.MeshBasicMaterial();
  const unit = new THREE.BoxGeometry(1, 1, 1);
  const shade = []; // boxes that also cast the building's shadow
  const solid = (cx, cz, hx, hz, yaw, y0, y1, { shadow = false } = {}) => {
    const m = new THREE.Mesh(unit, proxyMat);
    m.position.set(cx, (y0 + y1) / 2, cz);
    m.scale.set(hx * 2, y1 - y0, hz * 2);
    m.rotation.y = yaw;
    m.visible = false;
    scene.add(m);
    m.updateMatrixWorld(true);
    m.userData.reach = Math.hypot(hx, hz, (y1 - y0) / 2);
    occluders.push(m);
    if (shadow) shade.push(m.matrixWorld);
    return m;
  };
  // A solid wall: blocks people, sight and the camera
  const wall = (deg, u, r, hu, hr, y0, y1, { tall = true, camera = true, shadow = false } = {}) => {
    const p = loc(deg, u, r);
    w2.addTurned(p.x, p.z, hu, hr, deg * D, { tall, y0, h: y1 - y0 });
    if (camera) solid(p.x, p.z, hu, hr, deg * D, y0, y1, { shadow });
  };
  const low = (deg, u, r, hu, hr, y0, h) => wall(deg, u, r, hu, hr, y0, y0 + h, { tall: false, camera: false });

  // ---------------------------------------------------------------- ground
  const dirt = TX.dirt();
  dirt.repeat.set(24, 24);
  const yard = add(new THREE.CircleGeometry(100, 48), new THREE.MeshLambertMaterial({ map: dirt }), 0, 0, 0, { cast: false });
  yard.rotation.x = -Math.PI / 2;
  for (const n of ["cafeFloor", "ringPath", "detention"]) scene.add(propMesh(n, INDOORS));

  // ---------------------------------------------------------------- the ring
  const openBays = new Set();
  const doorBays = new Map();
  for (const c of CLASSES) {
    if (c.room) for (let k = -2; k <= 2; k++) openBays.add((c.at + k * 10 + 360) % 360);
    doorBays.set((c.at + c.door * 20 + 360) % 360, c);
  }
  // The staff room, the science lab and the library (all locked) fill the gaps between classes
  const EXTRA = new Map([[135, "STAFF ROOM"], [155, "SCIENCE LAB"], [215, "LIBRARY"]]);
  for (let deg = 5; deg < 360; deg += 10) {
    const front = deg < 30 || deg > 330;
    bay("gallery", deg);
    low(deg, 0, R_VOID + 0.07, hw(R_VOID + 0.12), 0.08, FLOOR2, 1);
    const g = loc(deg, 0, (R_VOID + 14) / 2);
    solid(g.x, g.z, hw(14.1), (14.1 - R_VOID) / 2, deg * D, FLOOR2 - SLAB, FLOOR2, { shadow: true });
    bay(front ? "roofFoldFront" : "roofFold", deg, { cast: true });
    if (front) continue;
    const door = doorBays.get(deg), extra = EXTRA.get(deg);
    bay("bayOuter", deg);
    bay("bayLower", deg);
    bay(door || extra ? "bayDoor" : "bayInner", deg);
    wall(deg, 0, 27, hw(27.3), 0.2, 0, 8.4, { shadow: true });
    wall(deg, 0, 13.95, hw(14.1), 0.2, 0, FLOOR2 - SLAB);
    const f = loc(deg, 0, 20.5);
    solid(f.x, f.z, hw(27), 6.6, deg * D, FLOOR2 - SLAB, FLOOR2);
    if (door && door.room) {
      for (const s of [-1, 1]) wall(deg, s * (DOOR + hw(14.1)) / 2, 14, (hw(14.1) - DOOR) / 2, 0.16, FLOOR2, CEIL2);
      const p = loc(deg, 0, 14);
      solid(p.x, p.z, DOOR, 0.16, deg * D, FLOOR2 + DOOR_H, CEIL2);
    } else wall(deg, 0, 14, hw(14.1), 0.16, FLOOR2, CEIL2);
    if (openBays.has(deg)) {
      bay("classFloor", deg);
      bay("ceilingBay", deg);
      solid(f.x, f.z, hw(27), 6.6, deg * D, CEIL2, CEIL2 + 0.1);
    }
    // Names: the class above the door, the teacher on the door
    const label = door || (extra && { name: extra });
    if (label) {
      const p = loc(deg, 0, 13.62);
      place("nameBoard", p.x, 6.68, p.z, { yaw: deg * D, opts: INDOORS });
      const q = loc(deg, 0, 13.57);
      board(2, 0.6, door ? classSign(door) : TX.label([extra], { h: 154, size: 64 }), q.x, 6.68, q.z, deg * D + Math.PI);
      // The leaf is hinged on the jamb at u = +0.8 or -0.8; open ones lie back flat against the gallery wall
      const side = door ? -door.door : 1;
      const open = door && door.room;
      const on = open ? deg + side * 10 : deg; // an open leaf rests on the next bay of the wall
      const h = open ? loc(on, -side * 1.1, 13.72) : loc(deg, side * (DOOR + 0.04), 13.9);
      const leaf = propMesh("door", INDOORS);
      leaf.position.set(h.x, FLOOR2, h.z);
      leaf.scale.set(1, 1.2, open ? 1 : 2.42); // a locked door is a double leaf across the whole opening
      leaf.rotation.y = on * D + (open ? side : -side) * Math.PI / 2;
      scene.add(leaf);
      single("door", leaf);
      if (door) {
        const t = loc(on, open ? -side * 0.64 : 0, open ? 13.655 : 13.84);
        board(open ? 0.72 : 1.0, open ? 0.2 : 0.25, teacherPlate(door), t.x, FLOOR2 + 1.94, t.z, on * D + Math.PI);
      }
    }
  }
  scene.add(propMesh("frontSlab", INDOORS));
  solid(0, 14.4, 8.4, 0.6, 0, FLOOR2 - SLAB, FLOOR2, { shadow: true });
  for (const [x0, x1] of [[-8.7, RAMP.x0 - 0.2], [RAMP.x1 + 0.2, STAIR.x0 - 0.2], [STAIR.x1 + 0.2, 8.7]]) w2.addBox(x0, x1, 14.82, 14.98, { tall: false, y0: FLOOR2, h: 1 });

  // Columns of the arcade, with their timber posts upstairs
  for (let deg = 20; deg <= 340; deg += 20) {
    bay("pier", deg);
    wall(deg, 0, R_VOID + 0.45, 0.32, 0.32, 0, FLOOR2 - SLAB, { tall: false });
  }
  // Walls between the classes
  for (const deg of [80, 130, 150, 200, 230, 280]) {
    bay("partition", deg);
    wall(deg, 0, 20.5, 0.17, 6.5, FLOOR2, CEIL2);
  }
  bay("endWallR", 30);
  bay("endWallL", 330);
  for (const deg of [30, -30]) wall(deg, 0, 20.5, 0.19, 6.7, 0, 8.4, { shadow: true });
  for (const x of [-7.7, 7.7]) {
    place("frontPost", x, 0, 18.6, { opts: INDOORS });
    w2.addBox(x - 0.35, x + 0.35, 18.25, 18.95, { tall: false, h: 6 });
    solid(x, 18.6, 0.34, 0.34, 0, 0, 6, { shadow: true });
  }

  // ---------------------------------------------------------------- the ramp and the stair
  scene.add(propMesh("ramp", INDOORS), propMesh("stair", INDOORS));
  for (const [R, n] of [[RAMP, 9], [STAIR, 5]]) {
    for (let i = 0; i < n; i++) { // the side walls step down with the slope
      const z0 = R.z0 + (R.z1 - R.z0) * i / n, z1 = R.z0 + (R.z1 - R.z0) * (i + 1) / n;
      const y = FLOOR2 * (1 - (i + 0.5) / n), top = FLOOR2 * (1 - i / n);
      for (const x of [R.x0 - 0.12, R.x1 + 0.12]) w2.addBox(x - 0.12, x + 0.12, z0, z1 + (i === n - 1 ? 0.28 : 0), { tall: false, h: top + 0.9 });
      solid((R.x0 + R.x1) / 2, (z0 + z1) / 2, (R.x1 - R.x0) / 2 + 0.24, (z1 - z0) / 2, 0, 0, Math.max(0.05, y + 0.1), { shadow: true });
    }
    w2.addBox(R.x0, R.x1, R.z0 - 0.15, R.z0 + 0.05, { tall: true, h: FLOOR2 - SLAB }); // the tall end, seen from the cafeteria
  }
  for (const s of [-1, 1]) {
    place("planter", s * 8.3, 0, 21.6 - (s > 0 ? 1 : 0), { opts: INDOORS });
    w2.addBox(s * 8.3 - 1, s * 8.3 + 1, 18, 24.4, { tall: false, h: 0.8 });
    for (let i = 0; i < 4; i++) place(i % 2 ? "shrub" : "papyrus", s * 8.3 + (i % 2 ? 0.3 : -0.2), 0.65, 19.6 + i * 1.3 - (s > 0 ? 1 : 0), { yaw: i * 2, scale: 0.9, opts: INDOORS });
  }

  // ---------------------------------------------------------------- the two open classes
  const exerciseColors = ["#2e86de", "#e84118", "#44bd32", "#fbc531", "#8c7ae6"];
  for (const c of CLASSES) {
    if (!c.room) continue;
    const room = group = c.room, at = c.at, a = at * D, dirDoor = c.door;
    const toBoard = a - Math.PI / 2; // turns the furniture, which is modelled facing -x, towards the board
    const spot = (u, r) => loc(at, u, r);
    bay("boardWall", at);
    wall(at, 0, 14.3, 3.4, 0.35, FLOOR2, CEIL2);
    const bf = spot(0, 14.68), bp = spot(0, 14.72);
    place("boardFrame", bf.x, FLOOR2 + 1.85, bf.z, { yaw: a, opts: INDOORS });
    board(6, 2.3, TX.chalkboard(room), bp.x, FLOOR2 + 1.85, bp.z, a);
    for (const u of [-1.1, 1.1]) itemSpots.push({ ...spot(u, 14.86), fy: FLOOR2, y: FLOOR2 + 0.74, room, kind: "chalk" });
    for (const r of DESK_ROWS) {
      for (const u of DESK_COLS) {
        const p = spot(u, r);
        place("desk", p.x, FLOOR2, p.z, { yaw: toBoard, opts: INDOORS });
        low(at, u, r + 0.255, 0.68, 0.535, FLOOR2, 0.9);
        for (const du of [-0.34, 0.34]) {
          const s = spot(u + du, r + 0.62), step = spot(u + du, r + 1.35);
          // ax/az: the spot in the gap behind the bench where you step in to sit
          seats.push({ x: s.x, z: s.z, y: FLOOR2, ax: step.x, az: step.z, yaw: a + Math.PI, room, no: c.no, occupant: null });
          if (Math.random() < 0.7) {
            const b = spot(u + du * 0.9, r + (Math.random() - 0.5) * 0.1);
            place("book", b.x, FLOOR2 + 0.772, b.z, { yaw: toBoard + Math.PI + (Math.random() - 0.5) * 0.4, color: exerciseColors[Math.floor(Math.random() * 5)], opts: INDOORS });
          }
        }
        deskTops.push({ x: p.x, z: p.z, y: FLOOR2, room });
        if (Math.random() < 0.55) itemSpots.push({ ...spot(u + (Math.random() - 0.5) * 0.8, r), y: FLOOR2 + 0.83, fy: FLOOR2, room });
      }
    }
    const td = spot(-dirDoor * 5.2, 16.6);
    place("teacherDesk", td.x, FLOOR2, td.z, { yaw: toBoard, opts: INDOORS });
    low(at, -dirDoor * 5.2, 16.6, 0.88, 0.48, FLOOR2, 0.95);
    // Cupboard and bookshelves stand against the outer wall, clear of the walkways
    const cu = spot(-dirDoor * 9.4, 25.95);
    place("cupboard", cu.x, FLOOR2, cu.z, { yaw: toBoard - dirDoor * 0.17, opts: INDOORS });
    wall(at - dirDoor * 20, 0, 26.3, 0.72, 0.28, FLOOR2, FLOOR2 + 2);
    for (const k of [-10, 10]) {
      const p = loc(at + k, 0, 26.45);
      place("shelf", p.x, FLOOR2, p.z, { yaw: (at + k) * D + Math.PI, opts: INDOORS });
      low(at + k, 0, 26.45, 1.02, 0.24, FLOOR2, 1.25);
    }
    // Fans and lights hang from the beams
    for (const [u, r] of [[-3, 19], [3, 19], [0, 23.6]]) {
      const p = spot(u, r);
      place("fanRod", p.x, CEIL2 - 0.95, p.z, { opts: INDOORS });
      const blades = propMesh("fanBlades", INDOORS);
      blades.position.set(p.x, CEIL2 - 1.15, p.z);
      groups[room].add(blades);
      single("fanBlades", blades);
      fans.push(blades);
    }
    for (const [u, r] of [[-4.5, 21.8], [4.5, 21.8], [0, 17.4]]) { const p = spot(u, r); place("tubeLight", p.x, CEIL2 - 0.42, p.z, { yaw: a, opts: INDOORS }); }
  }

  group = "core";

  // ---------------------------------------------------------------- posters
  const posters = [
    ["AN EMPTY VESSEL", "makes the most noise.", "#ffd36b", "#1f4f7a", "🏺"],
    ["SILENCE", "is golden. Noise makers will be listed.", "#ffffff", "#c0392b", "🤫"],
    ["NO RUNNING", "in the corridor. Walk like a scholar.", "#c8f7c5", "#1e6f3a", "🚶"],
    ["PUNCTUALITY", "is the soul of business. Late comers: slash the grass.", "#fde2e4", "#6d214f", "⏰"],
    ["WASH YOUR HANDS", "before and after break time.", "#d6eaff", "#1f4f7a", "🧼"],
    ["WHO TOOK THE CHALK?", "Return it to the staffroom. No questions asked.", "#fff3c4", "#7a4b00", "🖍"],
    ["KNOWLEDGE IS POWER", "Read every day. Even the dictionary.", "#e8daff", "#3d2a7a", "📚"],
    ["SPEAK SOFTLY", "Shouting is for football, not for class.", "#ffe0c2", "#a0400b", "📢"],
    ["TIMES TABLES", "7 x 8 = 56. Do not argue with the chart.", "#ffffff", "#1e6f3a", "✖"],
    ["RESPECT YOUR ELDERS", "and the class prefect, sometimes.", "#d4f1f4", "#05445e", "🙏"],
  ];
  let pi = 0;
  const placePoster = (deg, r, y, facing, u = 0) => { // facing: +1 looks outwards (inside a class), -1 looks at the middle
    const p = posters[pi++ % posters.length];
    const yaw = deg * D + (facing < 0 ? Math.PI : 0);
    const q = loc(deg, u, r + facing * 0.02);
    const m = board(0.75, 1, TX.poster(...p), q.x, y, q.z, yaw);
    m.rotation.z = (Math.random() - 0.5) * 0.06;
    place("posterFrame", q.x, y, q.z, { yaw, opts: INDOORS });
  };
  for (const c of CLASSES) {
    if (!c.room) continue;
    group = c.room;
    placePoster(c.at - c.door * 20, 14.15, FLOOR2 + 1.95, 1);
    placePoster(c.at + c.door * 10, 14.15, FLOOR2 + 1.95, 1, c.door * 1.05);
    for (const k of [-15, 5, 15]) placePoster(c.at + k, 26.7, FLOOR2 + 1.95, -1); // on the corner posts between windows
  }
  group = "core";
  for (const deg of [85, 115, 165, 195, 255, 285]) placePoster(deg, 13.83, FLOOR2 + 1.95, -1, 0.75);
  for (const deg of [50, 90, 130, 230, 270, 310]) placePoster(deg + 5, 13.7, 1.45, -1);

  // ---------------------------------------------------------------- cafeteria
  const matColors = ["#d8573a", "#2f7f8f", "#e0a030", "#4f8a4a", "#b5446e", "#3f6fb0"];
  const mats = [];
  for (let i = 0; i < 8; i++) {
    const deg = 22.5 + i * 45;
    const m = loc(deg, 0, 6.4);
    place("lowTable", m.x, 0, m.z, { yaw: deg * D });
    low(deg, 0, 6.4, 0.85, 0.32, 0, 0.42);
    itemSpots.push({ x: m.x, y: 0.46, z: m.z, fy: 0, kind: "paper" });
    for (const s of [-1, 1]) {
      const p = loc(deg, 0, 6.4 + s * 1.2);
      place("sitMat", p.x, 0, p.z, { yaw: deg * D, color: matColors[(i * 2 + (s > 0 ? 1 : 0)) % 6] });
      for (const u of [-0.55, 0.55]) mats.push({ ...loc(deg, u, 6.4 + s * 1.15), y: 0, yaw: deg * D + (s > 0 ? Math.PI : 0), mat: true });
    }
  }
  bay("kitchen", 175);
  low(175, 0, 13.1, 3.3, 0.8, 0, 2.9);
  { const p = loc(175, 0, 12.62); board(3.4, 0.5, TX.label(["CAFETERIA"], { w: 768, h: 112, size: 70 }), p.x, 3.0, p.z, 175 * D + Math.PI); }
  // The detention sign stands on two posts behind the mat, facing the entrance
  for (const s of [0, 1]) board(2.6, 0.75, TX.label(["DETENTION", "Sit. Think. Repent."], { h: 148, bg: "#8e2b1e" }), 0, 1.55, s ? -4.13 : -4.1, s * Math.PI);
  for (const x of [-1.2, 1.2]) add(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 6), new THREE.MeshStandardMaterial({ color: "#7b4a25" }), x, 0.95, -4.15);
  w2.addBox(-1.3, 1.3, -4.25, -4.0, { tall: false, h: 1.9 });
  { const p = loc(-15, 0, 11.4); place("bell", p.x, 2.4, p.z, { yaw: 1.2, opts: INDOORS }); }
  for (const deg of [70, 110, 250, 290]) {
    const p = loc(deg, 0, 13.2);
    place("bench", p.x, 0, p.z, { yaw: deg * D, opts: INDOORS });
    low(deg, 0, 13.2, 1, 0.22, 0, 0.5);
  }

  // ---------------------------------------------------------------- compound
  group = "yard";
  for (let deg = 15; deg <= 345; deg += 10) {
    bay("yardWall", deg);
    wall(deg, 0, 54, hw(54.2), 0.22, 0, 2.05);
  }
  scene.add(propMesh("gateWall", INDOORS));
  place("gate", 0, 0, 53.33, { opts: INDOORS });
  w2.addBox(-9.5, 9.5, 53.1, 53.55, { tall: true, h: 2.2 });
  solid(0, 53.33, 9.5, 0.22, 0, 0, 2.2);
  place("signPosts", 0, 0.9, 53.0, { opts: INDOORS });
  board(6.4, 1.6, TX.sign(["UMOJA DAY SCHOOL", "Motto: Discipline & Excellence"], "#5b3418"), 0, 3.3, 52.92, Math.PI);
  board(6.4, 1.6, TX.sign(["UMOJA DAY SCHOOL", "Motto: Discipline & Excellence"], "#5b3418"), 0, 3.3, 52.96, 0);

  // Assembly area with the flag
  const AS = loc(-32, 0, 43.4);
  const flat = (name, p, yaw = 0) => place(name, p.x, 0, p.z, { yaw, opts: INDOORS });
  flat("assembly", AS, -32 * D);
  place("flagpole", AS.x, 0, AS.z);
  w2.addBox(AS.x - 0.3, AS.x + 0.3, AS.z - 0.3, AS.z + 0.3, { tall: false, h: 6 });
  const flag = add(new THREE.PlaneGeometry(1.2, 0.75), new THREE.MeshStandardMaterial({ map: TX.flag(), side: THREE.DoubleSide }), AS.x + 0.6, 5.5, AS.z);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    place("stone", AS.x + Math.cos(a) * 1.2, 0, AS.z + Math.sin(a) * 1.2, { yaw: a * 5, scale: 0.9 + (i % 3) * 0.12, opts: INDOORS });
  }
  { const p = loc(-32, 0, 48.2); place("podium", p.x, 0, p.z, { yaw: -32 * D + Math.PI }); low(-32, 0, 48.2, 1.7, 0.95, 0, 1); }

  // Parking by the gate
  const PK = 33;
  flat("parking", loc(PK, 0, 43.5), PK * D);
  const cars = ["#c0392b", "#f4f1e8", "#2e6f95", null, "#4f6f52", "#d9a441"];
  cars.forEach((color, i) => {
    if (!color) return;
    const u = -8.1 + i * 2.7, p = loc(PK, u, 40.6);
    place("car", p.x, 0, p.z, { yaw: PK * D, color });
    wall(PK, u, 40.6, 0.88, 2, 0, 1.45, { tall: false });
  });
  { const p = loc(PK, 4.5, 47.6); place("bus", p.x, 0, p.z, { yaw: PK * D + Math.PI / 2 }); wall(PK, 4.2, 47.6, 3.7, 1.1, 0, 2.4); }

  // Fields to play on
  flat("pitch", loc(92, 0, 42), 92 * D);
  for (const s of [-1, 1]) { const p = loc(92, s * 13, 42); place("goal", p.x, 0, p.z, { yaw: 92 * D + (s > 0 ? Math.PI : 0) }); low(92, s * 13.4, 42, 0.5, 1.7, 0, 1.9); }
  flat("court", loc(-88, 0, 42), -88 * D);
  for (const s of [-1, 1]) { const p = loc(-88, s * 8.6, 42); place("hoop", p.x, 0, p.z, { yaw: -88 * D + (s > 0 ? Math.PI : 0) }); low(-88, s * 9.1, 42, 0.12, 0.12, 0, 2.9); }
  for (const deg of [150, 160]) { const p = loc(deg, 0, 40); place("swings", p.x, 0, p.z, { yaw: deg * D }); low(deg, 0, 40, 2.6, 0.5, 0, 2.4); }
  for (let i = 0; i < 8; i++) { // the school garden, as on the farm campus in Rwanda
    const u = -6 + (i % 2) * 6.4, r = 37.5 + Math.floor(i / 2) * 2.6, p = loc(-150, u, r);
    place("bed", p.x, 0, p.z, { yaw: -150 * D, opts: INDOORS });
    low(-150, u, r, 2.5, 0.6, 0, 0.4);
  }

  // Trees. Each mango canopy gets its own material so the camera can fade one at a time.
  const tree = (deg, r, s = 1) => {
    const { x, z } = loc(deg, 0, r);
    solid(x, z, 0.3 * s, 0.3 * s, 0, 0, 2.6 * s);
    place("treeTrunk", x, 0, z, { scale: s, yaw: x });
    const [{ geometry, material }] = propParts("treeCanopy");
    const leaves = add(geometry, material.clone(), x, CANOPY_Y * s, z);
    leaves.scale.setScalar(s);
    leaves.rotation.y = x;
    leaves.userData.fadeRadius = 1.7 * s;
    fadeables.push(leaves);
    single("treeCanopy", leaves);
    w2.addBox(x - 0.4 * s, x + 0.4 * s, z - 0.4 * s, z + 0.4 * s, { tall: false, h: 2.6 * s });
  };
  tree(62, 47, 1.15);
  tree(-60, 37, 1.1);
  { const p = loc(-60, 0, 39.4); place("bench", p.x, 0, p.z, { yaw: -60 * D }); low(-60, 0, 39.4, 1, 0.22, 0, 0.5); }
  for (const [deg, r, s] of [[12, 45, 1], [-13, 47, 0.95], [68, 36, 1.05], [122, 45, 1.15], [138, 48, 0.95], [175, 43, 1.1], [-125, 46, 1.05], [-112, 36, 0.95], [-170, 50, 1.1]]) {
    const p = loc(deg, 0, r);
    place("acacia", p.x, 0, p.z, { scale: s, yaw: deg });
    w2.addBox(p.x - 0.3, p.x + 0.3, p.z - 0.3, p.z + 0.3, { tall: false, h: 2.6 });
  }
  for (let deg = 38; deg < 330; deg += 12) if (deg % 5) { const p = loc(deg, 0, 28.15); place("shrub", p.x, 0, p.z, { yaw: deg, scale: 0.9 + (deg % 3) * 0.15, opts: INDOORS }); low(deg, 0, 28.05, 0.4, 0.35, 0, 0.6); }
  for (const deg of [20, 74, 145, 190, -72, -140]) { const p = loc(deg, 0, 52.3); place("papyrus", p.x, 0, p.z, { yaw: deg, opts: INDOORS }); }

  group = "core";

  // One plain shape casts the building's shadow; the detailed walls only receive it
  const shadeMesh = new THREE.InstancedMesh(unit, shadowOnly, shade.length);
  shade.forEach((m, i) => shadeMesh.setMatrixAt(i, m));
  shadeMesh.castShadow = true;
  scene.add(shadeMesh);

  // ---------------------------------------------------------------- navigation graph
  const up = FLOOR2;
  const node = (p, y = 0) => w2.addNode(p.x, p.z, y);
  for (const c of CLASSES) {
    if (!c.room) continue;
    for (const r of [16.6, 19.75, 21.95, 24.75]) for (const u of [-6.6, -5.4, -2.6, 0, 2.6, 5.4, 6.6]) if (Math.abs(u) < r * Math.tan(25 * D) - 0.7) node(loc(c.at, u, r), up);
    node(loc(c.at + c.door * 20, 0, 15.3), up);
    node(loc(c.at + c.door * 20, 0, 12.7), up);
  }
  for (let deg = 0; deg < 360; deg += 10) node(loc(deg, 0, MID), up);
  for (const R of [RAMP, STAIR]) {
    const x = (R.x0 + R.x1) / 2;
    w2.addNode(x, R.z0 - 0.7, up);
    w2.addNode(x, R.z1 + 1.2, 0);
  }
  for (const z of [5.3, 12.5, 17, 24, 30, 35.5, 40, 46, 51]) w2.addNode(0, z);
  w2.addNode(4, 27);
  w2.addNode(8.5, 27);
  w2.addNode(-8.5, 35);
  for (let deg = 0; deg < 360; deg += 45) { node(loc(deg, 0, 10.4)); node(loc(deg, 0, 5)); }
  for (let deg = 10; deg < 360; deg += 20) node(loc(deg, 0, 11.4));
  for (let deg = 30; deg <= 330; deg += 15) node(loc(deg, 0, 30.6));
  for (let deg = 15; deg <= 345; deg += 15) { node(loc(deg, 0, 35)); node(loc(deg, 0, 51.4)); }
  w2.buildGraph(0.3);

  // Spots where students hang out when they leave their desks
  const hangouts = [
    ...[[-85, 9.9], [-10, 9.9], [15, 9.9], [80, 9.9], [140, 9.9], [-140, 9.9]].map(([d, r]) => ({ ...loc(d, 0, r), y: up, zone: "hall" })),
    { ...loc(-55, 5.8, 24.8), y: up, zone: "A" }, { ...loc(-55, -5.4, 20), y: up, zone: "A" }, { ...loc(55, 5.4, 20), y: up, zone: "B" }, { ...loc(55, -5.8, 24.8), y: up, zone: "B" },
    ...mats.filter((_, i) => i % 2 === 0).map((m) => ({ ...m, zone: "cafeteria" })),
    { ...loc(-40, 0, 38), y: 0, zone: "yard" }, { ...loc(45, 0, 33), y: 0, zone: "yard" }, { ...loc(92, 0, 40), y: 0, zone: "yard" }, { ...loc(-88, 0, 41), y: 0, zone: "yard" },
  ];

  batch.addTo(groups, { book: "BookCover", car: "CarPaint", sitMat: "Mat" });

  // Hide what the camera can't see: a class is only visible from inside it or from the gallery near its door, and
  // the windows are frosted, so the compound is not visible from inside a class.
  const seen = { A: true, B: true, yard: true };
  function cull(eye) {
    const zone = zoneOf(eye.x, eye.z, eye.y - 1);
    for (const k in ROOMS) {
      const p = ROOMS[k].peek;
      seen[k] = zone === k || (zone === "hall" && Math.hypot(eye.x - p.x, eye.z - p.z) < 15);
      groups[k].visible = seen[k];
    }
    seen.yard = zone !== "A" && zone !== "B";
    groups.yard.visible = seen.yard;
    return seen;
  }
  for (const n of ["cafeFloor", "ringPath", "detention", "frontSlab", "ramp", "stair", "gateWall"]) layout.push({ name: n, x: 0, y: 0, z: 0, yaw: 0, scale: 1 });
  for (const { name, list } of batch.spots.values()) for (const s of list) layout.push({ name, ...s });
  return { layout, cull, w2, occluders, fadeables, ceilingAt, fans, seats, itemSpots, deskTops, hangouts, mats, flag };
}

export function addLights(scene) {
  scene.background = new THREE.Color("#9fd3f5");
  scene.fog = new THREE.Fog("#cfe7f5", 45, 130);
  const hemi = new THREE.HemisphereLight("#fff6e5", "#c08a5a", 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff1d6", 2.4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -26;
  c.right = 26;
  c.top = 26;
  c.bottom = -26;
  c.near = 1;
  c.far = 90;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);
  // The compound is bigger than one sharp shadow map, so the sun follows the player in steps
  const follow = (x, z) => {
    const s = 4;
    const tx = Math.round(x / s) * s, tz = Math.round(z / s) * s;
    if (sun.target.position.x === tx && sun.target.position.z === tz && sun.position.y) return;
    sun.target.position.set(tx, 2, tz);
    sun.position.set(tx - 14, 34, tz + 22);
  };
  follow(0, 6);
  // Soft fill inside the classrooms (the ceiling would otherwise darken them)
  for (const at of [-55, 55]) {
    const q = loc(at, 0, 20.5);
    const p = new THREE.PointLight("#fff8ec", 34, 22, 1.5);
    p.position.set(q.x, FLOOR2 + 3.4, q.z);
    scene.add(p);
  }
  return { follow };
}
