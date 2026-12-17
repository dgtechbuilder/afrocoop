// Builds the school: two bright classrooms, an open veranda corridor and the dusty yard.
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/addons/RoundedBoxGeometry.js";
import { World2D } from "./nav.js";
import * as TX from "./textures.js";

export const WALL_H = 3.2;

// Room layout (metres). Classroom A is on the left, B on the right, both open onto the veranda.
export const ROOMS = {
  A: { minX: -14, maxX: 0, minZ: -11, maxZ: 0, door: -3, boardX: -13.85, face: -1 },
  B: { minX: 0, maxX: 14, minZ: -11, maxZ: 0, door: 3, boardX: 13.85, face: 1 },
};
export const HALL = { minZ: 0, maxZ: 4.2 };
export const YARD_THROW = { x: 0, z: 12.5 }; // where caught students land

export function zoneOf(x, z) {
  if (z < 0) return x < 0 ? "A" : "B";
  if (z < HALL.maxZ) return "hall";
  return "yard";
}

const DESK_ROWS = [-9.3, -7.1, -4.9, -2.7]; // x for room A (mirrored for B)
const DESK_COLS = [-9.2, -6.6, -4.0]; // z

export function buildWorld(scene) {
  const w2 = new World2D();
  const occluders = [];
  const fans = [];
  const seats = [];
  const itemSpots = [];
  const deskTops = [];

  const mat = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, ...extra });
  const M = {
    wood: mat("#b7793f"),
    woodDark: mat("#7b4a25"),
    metal: mat("#3a3f44", { roughness: 0.5, metalness: 0.4 }),
    cream: mat("#f4e7c4"),
    blue: mat("#3f8fc9"),
    navy: mat("#1f4f7a"),
    white: mat("#fafafa"),
    ceiling: mat("#fbf7ee", { emissive: "#efe9dc", emissiveIntensity: 0.55 }),
    glass: new THREE.MeshStandardMaterial({ color: "#bfe6ff", emissive: "#9fd4ff", emissiveIntensity: 0.7, roughness: 0.2 }),
    tube: new THREE.MeshStandardMaterial({ color: "#ffffff", emissive: "#ffffff", emissiveIntensity: 1.2 }),
    leaf: mat("#3f7d2c"),
    leaf2: mat("#5a9a35"),
    bark: mat("#6b4428"),
    stone: mat("#ffffff"),
    rust: mat("#8a4b2a", { roughness: 0.6, metalness: 0.3 }),
  };

  const add = (geo, m, x, y, z, { cast = true, receive = true } = {}) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    scene.add(mesh);
    return mesh;
  };
  const box = (sx, sy, sz, m, x, y, z, opt) => add(new THREE.BoxGeometry(sx, sy, sz), m, x, y, z, opt);
  const rbox = (sx, sy, sz, m, x, y, z, r = 0.04, opt) =>
    add(new RoundedBoxGeometry(sx, sy, sz, 2, Math.min(r, sx / 2, sy / 2, sz / 2)), m, x, y, z, opt);

  const occ = (m) => { occluders.push(m); return m; };
  const fadeables = [];
  const wallTex = TX.wall();
  function wall(minX, maxX, minZ, maxZ, h = WALL_H, { lowerColor = null, collide = true, tall = true } = {}) {
    const sx = maxX - minX;
    const sz = maxZ - minZ;
    const len = Math.max(sx, sz);
    const t = (lowerColor ? TX.wall(lowerColor) : wallTex).clone();
    t.repeat.set(Math.max(1, len / 3), 1);
    t.needsUpdate = true;
    const m = new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 });
    const mesh = box(sx, h, sz, m, (minX + maxX) / 2, h / 2, (minZ + maxZ) / 2);
    if (collide) w2.addBox(minX, maxX, minZ, maxZ, { tall });
    if (tall) occluders.push(mesh);
    return mesh;
  }

  // ---------------------------------------------------------------- ground
  const floorTex = TX.redFloor();
  const floor = add(new THREE.PlaneGeometry(28.6, 15.4), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35, metalness: 0.05 }), 0, 0.01, -3.5, { cast: false });
  floor.rotation.x = -Math.PI / 2;
  const yard = add(new THREE.PlaneGeometry(80, 60), new THREE.MeshStandardMaterial({ map: TX.dirt(), roughness: 1 }), 0, 0, 10, { cast: false });
  yard.rotation.x = -Math.PI / 2;

  // ---------------------------------------------------------------- walls
  const T = 0.15;
  wall(-14.3, 14.3, -11 - T, -11 + T); // back wall
  wall(-14 - T, -14 + T, -11, 4.2); // left end
  wall(14 - T, 14 + T, -11, 4.2); // right end
  wall(-T, T, -11, 0); // partition between classrooms
  // Front wall with doors
  wall(-14, ROOMS.A.door - 0.8, -T, T);
  wall(ROOMS.A.door + 0.8, ROOMS.B.door - 0.8, -T, T);
  wall(ROOMS.B.door + 0.8, 14, -T, T);
  for (const d of [ROOMS.A.door, ROOMS.B.door]) {
    // Lintel above the door and a door leaf swung open against the wall
    occ(box(1.6, WALL_H - 2.25, 2 * T, M.cream, d, 2.25 + (WALL_H - 2.25) / 2, 0, { cast: false }));
    occ(rbox(0.08, 2.15, 0.85, M.navy, d + 0.85, 1.08, 0.55, 0.02));
    w2.addBox(d + 0.8, d + 0.9, 0.1, 1.0, { tall: false, h: 2.15 });
  }

  // Windows: louvred glass with burglar bars
  function windowOn(x, z, facing, width = 2.2) {
    const g = new THREE.Group();
    const frame = new THREE.Mesh(new THREE.BoxGeometry(width + 0.16, 1.36, 0.08), M.navy);
    g.add(frame);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(width, 1.2), M.glass);
    glass.position.z = 0.045;
    g.add(glass);
    for (let i = 0; i < 6; i++) {
      const slat = new THREE.Mesh(new THREE.BoxGeometry(width, 0.03, 0.05), M.white);
      slat.position.set(0, -0.5 + i * 0.2, 0.07);
      slat.rotation.x = 0.5;
      g.add(slat);
    }
    for (let i = 0; i <= 6; i++) {
      const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 1.2, 6), M.metal);
      bar.position.set(-width / 2 + (i * width) / 6, 0, 0.1);
      g.add(bar);
    }
    g.position.set(x, 1.75, z);
    g.rotation.y = facing;
    scene.add(g);
  }
  for (const x of [-11.5, -7.5, -3.5, 3.5, 7.5, 11.5]) windowOn(x, -11 + T + 0.01, 0);
  for (const x of [-11.5, -7, 7, 11.5]) {
    windowOn(x, T + 0.01, 0, 1.8);
    windowOn(x, -T - 0.01, Math.PI, 1.8);
  }

  // ---------------------------------------------------------------- ceilings, fans and lights
  const ceil = add(new THREE.PlaneGeometry(28.3, 11), M.ceiling, 0, WALL_H, -5.5, { cast: false });
  ceil.rotation.x = Math.PI / 2;
  occ(ceil);
  const vroof = add(new THREE.PlaneGeometry(28.3, 4.6), mat("#e9e2d4", { emissive: "#d9cfc0", emissiveIntensity: 0.5 }), 0, WALL_H - 0.02, 2.1, { cast: false });
  vroof.rotation.x = Math.PI / 2;
  occ(vroof);
  // Tin roof above, seen from the yard
  const roofTex = TX.corrugated();
  const roofMat = new THREE.MeshStandardMaterial({ map: roofTex, roughness: 0.55, metalness: 0.4, side: THREE.DoubleSide });
  const roof = add(new THREE.PlaneGeometry(29.5, 17), roofMat, 0, WALL_H + 0.9, -3.4, { cast: true, receive: false });
  roof.rotation.x = -Math.PI / 2 + 0.11;
  occ(roof);
  // Fascia board along the veranda edge
  occ(box(28.6, 0.35, 0.12, M.navy, 0, WALL_H + 0.02, 4.4, { cast: false }));

  for (const room of ["A", "B"]) {
    const s = room === "A" ? -1 : 1;
    for (const zf of [-8, -3.5]) {
      const fx = s * 7;
      const fan = new THREE.Group();
      fan.add(new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.4, 6), M.metal));
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.1, 12), M.white);
      hub.position.y = -0.22;
      fan.add(hub);
      const blades = new THREE.Group();
      for (let i = 0; i < 3; i++) {
        const b = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.015, 0.14), M.white);
        b.position.x = 0.45;
        const holder = new THREE.Group();
        holder.rotation.y = (i * Math.PI * 2) / 3;
        holder.add(b);
        blades.add(holder);
      }
      blades.position.y = -0.24;
      fan.add(blades);
      fan.position.set(fx, WALL_H - 0.2, zf);
      scene.add(fan);
      fans.push(blades);
    }
    for (const zf of [-9, -5.5, -2]) {
      for (const xf of [4, 10]) box(1.2, 0.05, 0.1, M.tube, s * xf, WALL_H - 0.05, zf, { cast: false });
    }
  }

  // ---------------------------------------------------------------- classroom furniture
  const exerciseColors = ["#2e86de", "#e84118", "#44bd32", "#fbc531", "#8c7ae6"];
  for (const room of ["A", "B"]) {
    const s = room === "A" ? 1 : -1; // mirror x for room B
    const faceYaw = room === "A" ? -Math.PI / 2 : Math.PI / 2; // students look at the board
    for (const rx of DESK_ROWS) {
      for (const cz of DESK_COLS) {
        const dx = rx * s;
        // Desk top, front panel, legs
        rbox(0.55, 0.06, 1.36, M.wood, dx, 0.74, cz, 0.02);
        rbox(0.04, 0.4, 1.3, M.woodDark, dx - 0.25 * s, 0.5, cz, 0.01);
        for (const lz of [-0.6, 0.6]) {
          box(0.04, 0.72, 0.04, M.metal, dx - 0.22 * s, 0.36, cz + lz, { cast: false });
          box(0.04, 0.72, 0.04, M.metal, dx + 0.22 * s, 0.36, cz + lz, { cast: false });
        }
        // Bench behind the desk
        const bx = dx + 0.62 * s;
        rbox(0.32, 0.05, 1.36, M.wood, bx, 0.42, cz, 0.02);
        for (const lz of [-0.58, 0.58]) box(0.26, 0.42, 0.04, M.metal, bx, 0.21, cz + lz, { cast: false });
        const minX = Math.min(dx - 0.28 * s, bx + 0.17 * s);
        const maxX = Math.max(dx - 0.28 * s, bx + 0.17 * s);
        w2.addBox(minX, maxX, cz - 0.68, cz + 0.68, { tall: false });
        for (const sz of [-0.34, 0.34]) {
          // ax/az: the spot in the gap behind the bench where you step in to sit
          seats.push({ x: bx, z: cz + sz, ax: dx + 1.35 * s, az: cz + sz, yaw: faceYaw, room, occupant: null });
        }
        deskTops.push({ x: dx, z: cz, room });
        // A couple of exercise books on each desk
        for (const bz of [-0.3, 0.32]) {
          if (Math.random() < 0.7) {
            const b = box(0.2, 0.02, 0.28, mat(exerciseColors[Math.floor(Math.random() * 5)]), dx + (Math.random() - 0.5) * 0.1, 0.785, cz + bz, { cast: false });
            b.rotation.y = (Math.random() - 0.5) * 0.4;
          }
        }
        if (Math.random() < 0.55) itemSpots.push({ x: dx, y: 0.82, z: cz + (Math.random() - 0.5) * 0.8, room });
      }
    }

    // Chalkboard and teacher's desk
    const bxw = ROOMS[room].boardX;
    const board = add(new THREE.PlaneGeometry(6, 2.3), new THREE.MeshStandardMaterial({ map: TX.chalkboard(room), roughness: 0.95 }), bxw + 0.03 * s, 1.75, -5.5, { cast: false });
    board.rotation.y = room === "A" ? Math.PI / 2 : -Math.PI / 2;
    box(0.06, 2.46, 6.16, M.woodDark, bxw, 1.75, -5.5, { cast: false });
    box(0.16, 0.05, 6, M.woodDark, bxw + 0.08 * s, 0.6, -5.5, { cast: false });
    itemSpots.push({ x: bxw + 0.1 * s, y: 0.66, z: -4.5, room, kind: "chalk" });
    itemSpots.push({ x: bxw + 0.1 * s, y: 0.66, z: -6.6, room, kind: "chalk" });

    const tdx = -11.6 * s;
    rbox(0.9, 0.08, 1.7, M.woodDark, tdx, 0.8, -8.6, 0.03);
    rbox(0.84, 0.72, 1.6, M.wood, tdx, 0.4, -8.6, 0.03);
    w2.addBox(tdx - 0.45, tdx + 0.45, -9.45, -7.75, { tall: false });
    box(0.3, 0.04, 0.22, mat("#c0392b"), tdx, 0.86, -8.3, { cast: false }); // register
    const vase = add(new THREE.CylinderGeometry(0.06, 0.05, 0.18, 10), mat("#e1b12c"), tdx, 0.93, -9.1);
    vase.castShadow = true;
    add(new THREE.SphereGeometry(0.13, 10, 8), M.leaf2, tdx, 1.1, -9.1);

    // A tall cupboard at the back
    occ(rbox(0.5, 2.0, 1.4, M.woodDark, 13.5 * -s, 1.0, -9.9, 0.03));
    w2.addBox(Math.min(13.25 * -s, 13.75 * -s), Math.max(13.25 * -s, 13.75 * -s), -10.6, -9.2, { tall: false, h: 2.0 });
  }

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
  const placePoster = (x, z, rotY) => {
    const p = posters[pi++ % posters.length];
    const m = add(new THREE.PlaneGeometry(0.75, 1.0), new THREE.MeshStandardMaterial({ map: TX.poster(...p), roughness: 0.8 }), x, 1.95, z, { cast: false });
    m.rotation.y = rotY;
    m.rotation.z = (Math.random() - 0.5) * 0.06;
  };
  // Inside classrooms
  for (const s of [-1, 1]) {
    placePoster(s * 0.17 * 1, -8.5, s < 0 ? -Math.PI / 2 : Math.PI / 2);
    placePoster(s * 0.17, -3.5, s < 0 ? -Math.PI / 2 : Math.PI / 2);
    placePoster(s * 9.4, -10.84, 0);
    placePoster(s * 5.5, -10.84, 0);
    placePoster(s * 13.84, -1.8, s < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  // On the veranda side of the front wall
  for (const x of [-9.2, -5, 0, 5, 9.2]) placePoster(x, 0.17, 0);

  // ---------------------------------------------------------------- veranda
  const pillarXs = [-13.6, -10, -6, -2, 2, 6, 10, 13.6];
  for (const x of pillarXs) {
    occ(rbox(0.35, WALL_H, 0.35, M.cream, x, WALL_H / 2, 4.1, 0.05));
    box(0.37, 1.0, 0.37, M.blue, x, 0.5, 4.1, { cast: false });
    w2.addBox(x - 0.18, x + 0.18, 3.92, 4.28, { tall: false, h: WALL_H });
  }
  // Low wall with gaps for the steps
  const gaps = [[-9.2, -6.8], [-1, 1], [6.8, 9.2]];
  let start = -13.9;
  for (const [g0, g1] of [...gaps, [13.9, 13.9]]) {
    if (g0 > start) {
      const len = g0 - start;
      box(len, 0.75, 0.22, M.blue, start + len / 2, 0.375, 4.1);
      box(len, 0.06, 0.3, M.cream, start + len / 2, 0.78, 4.1, { cast: false });
      w2.addBox(start, g0, 3.99, 4.21, { tall: false });
    }
    start = g1;
  }
  for (const [g0, g1] of gaps) rbox(g1 - g0, 0.12, 0.6, mat("#b9a88f"), (g0 + g1) / 2, 0.06, 4.55, 0.02);
  // Benches against the front wall
  for (const x of [-11, 0, 11]) {
    rbox(2.0, 0.06, 0.4, M.wood, x, 0.45, 0.55, 0.02);
    box(1.9, 0.42, 0.06, M.metal, x, 0.21, 0.55, { cast: false });
    w2.addBox(x - 1, x + 1, 0.35, 0.75, { tall: false });
  }
  // The school bell: an old wheel rim hung from the veranda beam
  const rim = add(new THREE.TorusGeometry(0.28, 0.06, 8, 20), M.rust, 12.4, 2.3, 3.9);
  rim.rotation.y = Math.PI / 2;
  box(0.02, 0.5, 0.02, M.metal, 12.4, 2.83, 3.9, { cast: false });

  // ---------------------------------------------------------------- yard
  const yardWall = (minX, maxX, minZ, maxZ) => {
    const t = TX.wall("#3f8fc9").clone();
    t.repeat.set(Math.max(1, (maxX - minX + maxZ - minZ) / 3), 1);
    t.needsUpdate = true;
    occ(box(maxX - minX, 2.0, maxZ - minZ, new THREE.MeshStandardMaterial({ map: t, roughness: 0.9 }), (minX + maxX) / 2, 1.0, (minZ + maxZ) / 2));
    w2.addBox(minX, maxX, minZ, maxZ, { tall: false, h: 2.0 });
  };
  yardWall(-20, -3, 21, 21.3);
  yardWall(3, 20, 21, 21.3);
  yardWall(-20.3, -20, 4.2, 21.3);
  yardWall(20, 20.3, 4.2, 21.3);
  yardWall(-20.3, -14, 4.2, 4.5);
  yardWall(14, 20.3, 4.2, 4.5);
  // Gate
  for (const x of [-3, 3]) occ(rbox(0.4, 2.4, 0.4, M.cream, x, 1.2, 21.15, 0.04));
  for (let i = 0; i < 10; i++) box(0.04, 1.8, 0.04, M.metal, -2.7 + i * 0.6, 0.9, 21.1, { cast: false });
  box(6, 0.06, 0.06, M.metal, 0, 1.75, 21.1, { cast: false });
  w2.addBox(-3, 3, 21, 21.3, { tall: false, h: 2.4 });

  // Flagpole with the school flag
  add(new THREE.CylinderGeometry(0.05, 0.06, 6, 8), M.white, -5, 3, 12);
  const flag = add(new THREE.PlaneGeometry(1.2, 0.75), new THREE.MeshStandardMaterial({ map: TX.flag(), side: THREE.DoubleSide }), -4.4, 5.5, 12, { cast: true });
  w2.addBox(-5.1, -4.9, 11.9, 12.1, { tall: false, h: 6 });
  // Painted white stones around the flag
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const st = add(new THREE.SphereGeometry(0.14, 8, 6), M.stone, -5 + Math.cos(a) * 1.2, 0.06, 12 + Math.sin(a) * 1.2);
    st.scale.y = 0.6;
  }

  // Big mango tree with a bench under it
  const tree = (x, z, s = 1) => {
    occ(add(new THREE.CylinderGeometry(0.28 * s, 0.4 * s, 2.6 * s, 10), M.bark, x, 1.3 * s, z));
    const blobs = [[0, 3.4, 0, 1.6], [1.1, 3.0, 0.4, 1.1], [-1.0, 3.1, -0.3, 1.2], [0.2, 3.0, 1.0, 1.1], [-0.3, 3.2, -1.0, 1.1], [0.4, 4.1, 0.2, 1.0]];
    // Each tree gets its own leaf materials so the camera can fade one canopy at a time
    const leafA = M.leaf.clone();
    const leafB = M.leaf2.clone();
    blobs.forEach(([bx, by, bz, r], i) => fadeables.push(add(new THREE.SphereGeometry(r * s, 14, 10), i % 2 ? leafA : leafB, x + bx * s, by * s, z + bz * s)));
    w2.addBox(x - 0.4 * s, x + 0.4 * s, z - 0.4 * s, z + 0.4 * s, { tall: false, h: 2.6 * s });
  };
  tree(9, 13, 1.1);
  tree(-15, 17, 0.9);
  rbox(2.2, 0.06, 0.45, M.wood, 9, 0.45, 15, 0.02);
  box(2.0, 0.42, 0.06, M.metal, 9, 0.21, 15, { cast: false });
  w2.addBox(7.9, 10.1, 14.75, 15.25, { tall: false });

  // School sign on two posts
  for (const x of [-3, 3]) add(new THREE.CylinderGeometry(0.07, 0.07, 3, 8), M.metal, x, 1.5, 19.6);
  const signMesh = add(new THREE.PlaneGeometry(6.4, 1.6), new THREE.MeshStandardMaterial({ map: TX.sign(["UMOJA DAY SCHOOL", "Motto: Discipline & Excellence"]), side: THREE.DoubleSide }), 0, 2.4, 19.6);
  signMesh.rotation.y = Math.PI;

  // ---------------------------------------------------------------- navigation graph
  for (const s of [-1, 1]) {
    const aisleZ = [-10.37, -7.9, -5.3, -1.9];
    for (const z of aisleZ) {
      w2.addNode(s * 12.4, z);
      w2.addNode(s * 10.3, z);
      // Nodes in the gaps between desk rows, so students can reach every bench
      for (const rx of DESK_ROWS) w2.addNode(-s * (rx + 1.35), z);
    }
    w2.addNode(s * 3, -0.6);
    w2.addNode(s * 3, 0.9);
    w2.addNode(s * 12.4, -0.9);
  }
  for (const x of [-12.5, -8, -4.5, 0, 4.5, 8, 12.5]) w2.addNode(x, 2.2);
  for (const x of [-8, 0, 8]) w2.addNode(x, 5.0);
  for (const [x, z] of [[-11, 8], [-2, 9], [5, 9], [13, 8], [-12, 15], [0, 15], [12, 17], [-6, 18], [6, 18]]) w2.addNode(x, z);
  w2.buildGraph(0.3);

  // Spots where students hang out when they leave their desks
  const hangouts = [
    { x: -11, z: 1.2, zone: "hall" }, { x: -6, z: 2.6, zone: "hall" }, { x: -1.5, z: 1.6, zone: "hall" },
    { x: 1.8, z: 2.8, zone: "hall" }, { x: 6.5, z: 1.4, zone: "hall" }, { x: 11, z: 2.4, zone: "hall" },
    { x: -12.4, z: -1.0, zone: "A" }, { x: -2, z: -10.2, zone: "A" }, { x: 2, z: -10.2, zone: "B" }, { x: 12.4, z: -1.0, zone: "B" },
    { x: 8, z: 11.5, zone: "yard" }, { x: -9, z: 9, zone: "yard" }, { x: 3, z: 8, zone: "yard" },
  ];

  // Areas with a ceiling or roof overhead (the camera stays under these)
  const roofs = [{ minX: -14.3, maxX: 14.3, minZ: -11.3, maxZ: 4.45, y: WALL_H }];

  return { w2, occluders, fadeables, roofs, fans, seats, itemSpots, deskTops, hangouts, flag };
}

export function addLights(scene) {
  scene.background = new THREE.Color("#9fd3f5");
  scene.fog = new THREE.Fog("#cfe7f5", 30, 70);
  const hemi = new THREE.HemisphereLight("#fff6e5", "#c08a5a", 1.5);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight("#fff1d6", 2.4);
  sun.position.set(-10, 22, 18);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const c = sun.shadow.camera;
  c.left = -26;
  c.right = 26;
  c.top = 26;
  c.bottom = -26;
  c.near = 1;
  c.far = 70;
  sun.shadow.bias = -0.0008;
  sun.shadow.normalBias = 0.03;
  sun.target.position.set(0, 0, 2);
  scene.add(sun, sun.target);
  // Soft fill inside the classrooms (the ceiling would otherwise darken them)
  for (const x of [-7, 7]) {
    const p = new THREE.PointLight("#fff8ec", 18, 16, 1.6);
    p.position.set(x, 2.8, -5.5);
    scene.add(p);
  }
  const hall = new THREE.PointLight("#fff1dd", 10, 18, 1.6);
  hall.position.set(0, 2.7, 2);
  scene.add(hall);
}
