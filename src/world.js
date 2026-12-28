// Lays out the school: two bright classrooms, an open veranda corridor and the dusty yard.
// The pieces are modelled in Blender (art/blender/school.py); this file places them and adds collision,
// posters, ground and navigation.
import * as THREE from "three";
import { World2D } from "./nav.js";
import { PropBatch, propParts, propMesh } from "./models.js";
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
const INDOORS = { cast: false }; // the sun never reaches these, so they cast no shadow
const CANOPY_Y = 3.3; // height of the canopy model's centre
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
    ceiling: mat("#fbf7ee", { emissive: "#efe9dc", emissiveIntensity: 0.55 }),
  };
  const batch = new PropBatch();
  const place = (name, x, y, z, o) => batch.place(name, x, y, z, o);

  // Materials that need more than their Blender colour
  const wallTex = TX.wall();
  wallTex.flipY = false;
  for (const { material } of propParts("shell")) {
    if (material.name === "Wall") { material.map = wallTex; material.color.set("#ffffff"); material.needsUpdate = true; }
  }
  const add = (geo, m, x, y, z, { cast = true, receive = true } = {}) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = receive;
    scene.add(mesh);
    return mesh;
  };
  // Invisible stand-ins for the solid parts of the models. The camera checks these instead of the detailed
  // meshes, which keeps it fast and stops it catching on small details.
  const proxyMat = new THREE.MeshBasicMaterial();
  const solid = (sx, sy, sz, x, y, z) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), proxyMat);
    m.position.set(x, y, z);
    m.visible = false;
    scene.add(m);
    occluders.push(m);
    return m;
  };
  const occ = (m) => { occluders.push(m); return m; };
  const fadeables = [];
  function wall(minX, maxX, minZ, maxZ) {
    solid(maxX - minX, WALL_H, maxZ - minZ, (minX + maxX) / 2, WALL_H / 2, (minZ + maxZ) / 2);
    w2.addBox(minX, maxX, minZ, maxZ, { tall: true });
  }

  // ---------------------------------------------------------------- ground
  const floorTex = TX.redFloor();
  const floor = add(new THREE.PlaneGeometry(28.6, 15.4), new THREE.MeshStandardMaterial({ map: floorTex, roughness: 0.35, metalness: 0.05 }), 0, 0.01, -3.5, { cast: false });
  floor.rotation.x = -Math.PI / 2;
  const yard = add(new THREE.PlaneGeometry(80, 60), new THREE.MeshStandardMaterial({ map: TX.dirt(), roughness: 1 }), 0, 0, 10, { cast: false });
  yard.rotation.x = -Math.PI / 2;

  // ---------------------------------------------------------------- walls
  const T = 0.15;
  for (const n of ["shell", "roof", "yardWall"]) scene.add(propMesh(n));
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
    solid(1.6, WALL_H - 2.25, 2 * T, d, 2.25 + (WALL_H - 2.25) / 2, 0);
    solid(0.08, 2.15, 0.85, d + 0.85, 1.08, 0.55);
    place("door", d + 0.85, 0, 0.12);
    w2.addBox(d + 0.8, d + 0.9, 0.1, 1.0, { tall: false, h: 2.15 });
  }

  // Windows: louvred glass with burglar bars
  for (const x of [-11.5, -7.5, -3.5, 3.5, 7.5, 11.5]) place("windowWide", x, 1.75, -11 + T, { opts: INDOORS });
  for (const x of [-11.5, -7, 7, 11.5]) {
    place("windowNarrow", x, 1.75, T, { opts: INDOORS });
    place("windowNarrow", x, 1.75, -T, { yaw: Math.PI });
  }

  // ---------------------------------------------------------------- ceilings, fans and lights
  const ceil = add(new THREE.PlaneGeometry(28.3, 11), M.ceiling, 0, WALL_H, -5.5, { cast: false });
  ceil.rotation.x = Math.PI / 2;
  occ(ceil);
  const vroof = add(new THREE.PlaneGeometry(28.3, 4.6), mat("#e9e2d4", { emissive: "#d9cfc0", emissiveIntensity: 0.5 }), 0, WALL_H - 0.02, 2.1, { cast: false });
  vroof.rotation.x = Math.PI / 2;
  occ(vroof);
  // Stand-in for the tin roof above
  const roof = solid(29.5, 0.05, 17, 0, WALL_H + 0.95, -3.4);
  roof.rotation.x = 0.11;

  for (const room of ["A", "B"]) {
    const s = room === "A" ? -1 : 1;
    for (const zf of [-8, -3.5]) {
      const fx = s * 7;
      place("fanRod", fx, WALL_H - 0.2, zf, { opts: INDOORS });
      const blades = propMesh("fanBlades", INDOORS);
      blades.position.set(fx, WALL_H - 0.4, zf);
      scene.add(blades);
      fans.push(blades);
    }
    for (const zf of [-9, -5.5, -2]) {
      for (const xf of [4, 10]) place("tubeLight", s * xf, WALL_H - 0.06, zf, { opts: INDOORS });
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
        // A desk and its bench are one model, facing the board
        const bx = dx + 0.62 * s;
        place("desk", dx, 0, cz, { yaw: room === "A" ? 0 : Math.PI, opts: INDOORS });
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
            place("book", dx + (Math.random() - 0.5) * 0.1, 0.772, cz + bz, {
              yaw: (Math.random() - 0.5) * 0.4 + (room === "A" ? Math.PI : 0),
              color: exerciseColors[Math.floor(Math.random() * 5)],
              opts: INDOORS,
            });
          }
        }
        if (Math.random() < 0.55) itemSpots.push({ x: dx, y: 0.83, z: cz + (Math.random() - 0.5) * 0.8, room });
      }
    }

    // Chalkboard and teacher's desk
    const bxw = ROOMS[room].boardX;
    const board = add(new THREE.PlaneGeometry(6, 2.3), new THREE.MeshStandardMaterial({ map: TX.chalkboard(room), roughness: 0.95 }), bxw + 0.035 * s, 1.75, -5.5, { cast: false });
    board.rotation.y = room === "A" ? Math.PI / 2 : -Math.PI / 2;
    place("boardFrame", bxw, 1.75, -5.5, { yaw: board.rotation.y, opts: INDOORS });
    itemSpots.push({ x: bxw + 0.1 * s, y: 0.64, z: -4.5, room, kind: "chalk" });
    itemSpots.push({ x: bxw + 0.1 * s, y: 0.64, z: -6.6, room, kind: "chalk" });

    const tdx = -11.6 * s;
    place("teacherDesk", tdx, 0, -8.6, { yaw: room === "A" ? 0 : Math.PI, opts: INDOORS });
    w2.addBox(tdx - 0.45, tdx + 0.45, -9.45, -7.75, { tall: false });
    // A tall cupboard at the back
    place("cupboard", 13.5 * -s, 0, -9.9, { yaw: room === "A" ? Math.PI : 0, opts: INDOORS });
    solid(0.5, 2.0, 1.4, 13.5 * -s, 1.0, -9.9);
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
    place("posterFrame", x, 1.95, z, { yaw: rotY, opts: INDOORS });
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
    solid(0.35, WALL_H, 0.35, x, WALL_H / 2, 4.1);
    w2.addBox(x - 0.18, x + 0.18, 3.92, 4.28, { tall: false, h: WALL_H });
  }
  // Low wall with gaps for the steps
  const gaps = [[-9.2, -6.8], [-1, 1], [6.8, 9.2]];
  let start = -13.9;
  for (const [g0, g1] of [...gaps, [13.9, 13.9]]) {
    if (g0 > start) {
      w2.addBox(start, g0, 3.99, 4.21, { tall: false });
    }
    start = g1;
  }
  // Benches against the front wall
  for (const x of [-11, 0, 11]) {
    place("bench", x, 0, 0.55);
    w2.addBox(x - 1, x + 1, 0.35, 0.75, { tall: false });
  }
  // The school bell: an old wheel rim hung from the veranda beam
  place("bell", 12.4, 2.3, 4.0, { yaw: Math.PI / 2 });

  // ---------------------------------------------------------------- yard
  const yardWall = (minX, maxX, minZ, maxZ) => {
    solid(maxX - minX, 2.0, maxZ - minZ, (minX + maxX) / 2, 1.0, (minZ + maxZ) / 2);
    w2.addBox(minX, maxX, minZ, maxZ, { tall: false, h: 2.0 });
  };
  yardWall(-20, -3, 21, 21.3);
  yardWall(3, 20, 21, 21.3);
  yardWall(-20.3, -20, 4.2, 21.3);
  yardWall(20, 20.3, 4.2, 21.3);
  yardWall(-20.3, -14, 4.2, 4.5);
  yardWall(14, 20.3, 4.2, 4.5);
  // Gate
  for (const x of [-3, 3]) solid(0.4, 2.4, 0.4, x, 1.2, 21.15);
  place("gate", 0, 0, 21.15);
  w2.addBox(-3, 3, 21, 21.3, { tall: false, h: 2.4 });

  // Flagpole with the school flag
  place("flagpole", -5, 0, 12);
  const flag = add(new THREE.PlaneGeometry(1.2, 0.75), new THREE.MeshStandardMaterial({ map: TX.flag(), side: THREE.DoubleSide }), -4.4, 5.5, 12, { cast: true });
  w2.addBox(-5.1, -4.9, 11.9, 12.1, { tall: false, h: 6 });
  // Painted white stones around the flag
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    place("stone", -5 + Math.cos(a) * 1.2, 0, 12 + Math.sin(a) * 1.2, { yaw: a * 5, scale: 0.9 + (i % 3) * 0.12 });
  }

  // Big mango trees, one with a bench under it. Each canopy gets its own material so the camera can fade one at a time.
  const tree = (x, z, s = 1) => {
    solid(0.6 * s, 2.6 * s, 0.6 * s, x, 1.3 * s, z);
    place("treeTrunk", x, 0, z, { scale: s, yaw: x });
    const [{ geometry, material }] = propParts("treeCanopy");
    const leaves = add(geometry, material.clone(), x, CANOPY_Y * s, z);
    leaves.scale.setScalar(s);
    leaves.rotation.y = x;
    leaves.userData.fadeRadius = 1.7 * s;
    fadeables.push(leaves);
    w2.addBox(x - 0.4 * s, x + 0.4 * s, z - 0.4 * s, z + 0.4 * s, { tall: false, h: 2.6 * s });
  };
  tree(9, 13, 1.1);
  tree(-15, 17, 0.9);
  place("bench", 9, 0, 15);
  w2.addBox(7.9, 10.1, 14.75, 15.25, { tall: false });

  // School sign on two posts
  place("signPosts", 0, 0, 19.66);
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

  batch.addTo(scene, { book: "BookCover" });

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
