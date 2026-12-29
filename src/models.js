// Loads the Blender models (assets/models/*.glb, built by art/blender) and hands them to the rest of the game.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Characters come in levels of detail, nearest first. Phones skip the heaviest set.
const COARSE = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
const LEVELS = COARSE ? ["characters-lite", "characters-far"] : ["characters", "characters-lite", "characters-far"];
// How many characters may use each level at once, and how close they must be (metres); the rest use the last level.
export const LOD_LIMITS = COARSE ? [{ max: 7, near: 9 }] : [{ max: 3, near: 5 }, { max: 9, near: 11 }];
const FAR = LEVELS.length - 1;
const FAR_SKIP = new Set(["glints", "lids", "crest", "shirtTrim", "watch"]); // too small to see far away
const SHADOW_PARTS = ["shadowBody", "shadowLegs", "shadowArms"];
const kits = { s: null, t: null }; // { root, names, inverses, levels: [{ part: [{ geometry, material }] }] }
const props = {}; // name -> [{ geometry, material }]

// Anything people walk on is drawn fully matte, so the ceiling lights never leave white patches on it.
const GROUND = new Set(["BrownFloor", "Concrete", "Clay", "Path", "Tarmac", "Grass", "Grass2", "Mat"]);
const GROUND_PIECES = new Set(["cafeFloor", "detention", "sitMat", "ringPath", "pitch", "court", "parking", "assembly"]);
const matteCopies = new Map();
function matte(m) {
  if (!matteCopies.has(m)) {
    const flat = new THREE.MeshLambertMaterial({ color: m.color, map: m.map, side: m.side, vertexColors: m.vertexColors, emissive: m.emissive, emissiveIntensity: m.emissiveIntensity });
    flat.name = m.name;
    matteCopies.set(m, flat);
  }
  return matteCopies.get(m);
}

async function fetchBuffer(url, onBytes) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const reader = res.body.getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.length;
    onBytes(value.length);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) { out.set(c, at); at += c.length; }
  return out.buffer;
}

// Some hosts don't serve .glb files to every visitor. There, a base64 copy named "<file>.glb.txt" is used instead.
async function fetchModel(url, onBytes) {
  try {
    const buf = await fetchBuffer(url, onBytes);
    if (new TextDecoder().decode(buf.slice(0, 4)) === "glTF") return buf;
  } catch (e) { /* try the text copy */ }
  const text = new TextDecoder().decode(await fetchBuffer(url + ".txt", onBytes));
  return Uint8Array.from(atob(text.trim()), (c) => c.charCodeAt(0)).buffer;
}

export async function loadModels(onBytes = () => {}) {
  const loader = new GLTFLoader();
  const load = async (name) =>
    loader.parseAsync(await fetchModel(new URL(`../assets/models/${name}.glb`, import.meta.url).href, onBytes), "");
  const [school, minigames, ...sets] = await Promise.all(["school", "minigames", ...LEVELS].map(load));

  for (const kind of ["s", "t"]) {
    const kit = { root: null, names: [], inverses: null, levels: [] };
    for (const set of sets) {
      const rig = set.scene.getObjectByName(kind + "_rig");
      const parts = {};
      // The loader numbers bone names that both rigs use ("head_1"), so take the numbers off again
      rig.traverse((o) => { if (o.isBone) o.name = o.name.replace(/_\d+$/, ""); });
      rig.traverse((o) => {
        if (o.isBone && !kit.root) kit.root = o;
        if (!o.isSkinnedMesh) return;
        const names = o.skeleton.bones.map((b) => b.name);
        if (!kit.inverses) { kit.names = names; kit.inverses = o.skeleton.boneInverses; }
        if (names.join() !== kit.names.join()) throw new Error("Character sets have different rigs");
        // A part with several materials arrives as a group of meshes named after the part
        const owner = o.parent.name.startsWith(kind + "_") && o.parent !== rig ? o.parent : o;
        (parts[owner.name.slice(2)] ||= []).push({ geometry: o.geometry, material: o.material.name });
      });
      kit.levels.push(parts);
    }
    kits[kind] = kit;
  }

  for (const node of [...school.scene.children, ...minigames.scene.children]) {
    const list = [];
    node.traverse((o) => {
      if (!o.isMesh) return;
      const ground = GROUND_PIECES.has(node.name) || GROUND.has(o.material.name);
      list.push({ geometry: o.geometry, material: ground ? matte(o.material) : o.material });
    });
    props[node.name] = list;
  }
}

// ---------------------------------------------------------------- school pieces
export const propParts = (name) => {
  if (!props[name]) throw new Error("No model called " + name);
  return props[name];
};

// One stand-alone copy of a school piece.
export function propMesh(name, { cast = true, receive = true } = {}) {
  const g = new THREE.Group();
  for (const { geometry, material } of propParts(name)) {
    const m = new THREE.Mesh(geometry, material);
    m.castShadow = cast;
    m.receiveShadow = receive;
    g.add(m);
  }
  return g;
}

// Collects placements of repeated pieces and draws each piece in one go per material.
export class PropBatch {
  constructor() {
    this.spots = new Map();
  }

  // Copies are drawn together only if they share a `group` (so a room can be hidden as one) and a quarter of the
  // school (so what is behind the camera can be skipped).
  place(name, x, y, z, { yaw = 0, scale = 1, color = null, opts = {}, group = "core" } = {}) {
    const around = Math.hypot(x, z) < 1 ? yaw : Math.atan2(x, z);
    const quarter = Math.floor((((around / Math.PI) * 2) % 4 + 4.5) % 4);
    const key = `${name}|${group}|${group === "core" || group === "yard" ? quarter : ""}`;
    if (!this.spots.has(key)) this.spots.set(key, { name, group, opts, list: [] });
    this.spots.get(key).list.push({ x, y, z, yaw, scale, color });
  }

  // tinted: the material name that takes each placement's own colour
  // groups: name -> THREE.Group to put that group's pieces in
  addTo(groups, tinted = {}) {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    for (const { name, group, opts, list } of this.spots.values()) {
      for (const { geometry, material } of propParts(name)) {
        const tint = tinted[name] === material.name;
        let mat = material;
        if (tint) { mat = material.clone(); mat.color.set("#ffffff"); }
        const m = new THREE.InstancedMesh(geometry, mat, list.length);
        list.forEach((s, i) => {
          o.position.set(s.x, s.y, s.z);
          o.rotation.y = s.yaw;
          o.scale.setScalar(s.scale);
          o.updateMatrix();
          m.setMatrixAt(i, o.matrix);
          if (tint) m.setColorAt(i, c.set(s.color));
        });
        m.castShadow = opts.cast !== false;
        m.receiveShadow = true;
        m.name = name;
        groups[group].add(m);
      }
    }
  }
}

// ---------------------------------------------------------------- characters
// Untextured parts of one character are merged into two meshes (matt and glossy) that carry their colours
// per vertex, so a class of thirty-five students stays cheap to draw.
const GLOSSY = new Set(["Black", "Iris", "Shoe", "Gold", "Accent"]);
export const shadowOnly = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
const shared = {
  matt: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }),
  glossy: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3 }),
};
const color = new THREE.Color();

function painted(geometry, hex) {
  const g = new THREE.BufferGeometry();
  for (const n of ["position", "normal", "skinIndex", "skinWeight"]) g.setAttribute(n, geometry.attributes[n]);
  g.setIndex(geometry.index);
  color.set(hex);
  const n = geometry.attributes.position.count;
  const a = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) {
    a[i * 4] = color.r * 255; a[i * 4 + 1] = color.g * 255; a[i * 4 + 2] = color.b * 255; a[i * 4 + 3] = 255;
  }
  g.setAttribute("color", new THREE.BufferAttribute(a, 4, true));
  return g;
}

/**
 * Assemble a rigged character.
 * kind: "s" (student) or "t" (teacher); names: parts to wear;
 * colors: material name -> hex; textures: material name -> THREE.Material.
 * Returns { root, bones, meshes, shadow, setLevel, dispose }.
 */
export function assemble(kind, names, colors, textures = {}) {
  const kit = kits[kind];
  const root = kit.root.clone(true);
  const bones = {};
  root.traverse((b) => { bones[b.name] = b; });
  const skeleton = new THREE.Skeleton(kit.names.map((n) => bones[n]), kit.inverses);
  // Generous fixed bounds, so raised arms and tumbling students are never culled early
  const bounds = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.4);
  const skinned = (geometry, material) => {
    const m = new THREE.SkinnedMesh(geometry, material);
    m.bind(skeleton, new THREE.Matrix4());
    m.boundingSphere = bounds;
    return m;
  };

  // Merged geometry for one level of detail: material -> geometry
  const buildLevel = (level) => {
    const groups = new Map();
    for (const n of names) {
      if (level === FAR && FAR_SKIP.has(n)) continue;
      const list = kit.levels[level][n];
      if (!list) throw new Error("No character part called " + n);
      for (const { geometry, material } of list) {
        const tex = textures[material];
        const mat = tex || (GLOSSY.has(material) ? shared.glossy : shared.matt);
        if (!groups.has(mat)) groups.set(mat, []);
        groups.get(mat).push(tex ? geometry : painted(geometry, colors[material]));
      }
    }
    for (const [mat, geos] of groups) groups.set(mat, mergeGeometries(geos));
    return groups;
  };

  const levels = [];
  levels[FAR] = buildLevel(FAR);
  const slots = [...levels[FAR]].map(([mat, geometry]) => ({ mat, mesh: skinned(geometry, mat) }));
  let current = FAR;

  // One simple body casts the shadow, whatever level is showing
  const shadow = skinned(shadowGeometry(kind), shadowOnly);
  shadow.castShadow = true;

  return {
    root, bones, shadow,
    meshes: slots.map((s) => s.mesh),
    get level() { return current; },
    setLevel(level) {
      if (level === current) return;
      levels[level] ||= buildLevel(level);
      for (const { mat, mesh } of slots) mesh.geometry = levels[level].get(mat);
      current = level;
    },
    dispose() {
      for (const l of levels) if (l) for (const g of l.values()) g.dispose();
      skeleton.dispose();
    },
  };
}

const shadowCache = {};
function shadowGeometry(kind) {
  return (shadowCache[kind] ||= mergeGeometries(SHADOW_PARTS.flatMap((n) => kits[kind].levels[FAR][n]).map(({ geometry }) => {
    const g = geometry.clone();
    g.deleteAttribute("uv");
    return g;
  })));
}

// Gives the nearest characters the most detail. Runs every frame.
const ranked = [];
export function updateDetail(chars, eye) {
  ranked.length = 0;
  for (const c of chars) {
    const p = c.root.position;
    c.eyeDist = Math.hypot(p.x - eye.x, p.y + 0.8 - eye.y, p.z - eye.z) - (c.rig.level < FAR ? 0.6 : 0); // the 0.6 stops flickering between levels
    ranked.push(c);
  }
  ranked.sort((a, b) => a.eyeDist - b.eyeDist);
  let i = 0;
  LOD_LIMITS.forEach(({ max, near }, level) => {
    for (let n = 0; n < max && i < ranked.length && ranked[i].eyeDist < near; n++) ranked[i++].rig.setLevel(level);
  });
  while (i < ranked.length) ranked[i++].rig.setLevel(FAR);
}
