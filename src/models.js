// Loads the Blender models (assets/models/*.glb, built by art/blender) and hands them to the rest of the game.
import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

// Phones and tablets get a version of the characters with half the triangles
const COARSE = !!(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
const FILES = { characters: `assets/models/characters${COARSE ? "-lite" : ""}.glb`, school: "assets/models/school.glb" };
const kits = {}; // "s" and "t": { bones, inverses, parts: { name: [{ geometry, material }] } }
const props = {}; // name -> [{ geometry, material }]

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
  const [chars, school] = await Promise.all([FILES.characters, FILES.school].map(async (url) =>
    loader.parseAsync(await fetchModel(new URL("../" + url, import.meta.url).href, onBytes), "")));

  for (const kind of ["s", "t"]) {
    const rig = chars.scene.getObjectByName(kind + "_rig");
    const kit = { root: null, names: [], inverses: null, parts: {} };
    // The loader numbers bone names that both rigs use ("head_1"), so take the numbers off again
    rig.traverse((o) => { if (o.isBone) o.name = o.name.replace(/_\d+$/, ""); });
    rig.traverse((o) => {
      if (o.isBone && !kit.root) kit.root = o;
      if (!o.isSkinnedMesh) return;
      kit.names = o.skeleton.bones.map((b) => b.name);
      kit.inverses = o.skeleton.boneInverses;
      // A part with several materials arrives as a group of meshes named after the part
      const owner = o.parent.name.startsWith(kind + "_") && o.parent !== rig ? o.parent : o;
      (kit.parts[owner.name.slice(2)] ||= []).push({ geometry: o.geometry, material: o.material.name });
    });
    kits[kind] = kit;
  }

  for (const node of school.scene.children) {
    const list = [];
    node.traverse((o) => { if (o.isMesh) list.push({ geometry: o.geometry, material: o.material }); });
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

  place(name, x, y, z, { yaw = 0, scale = 1, color = null, opts = {} } = {}) {
    if (!this.spots.has(name)) this.spots.set(name, { opts, list: [] });
    this.spots.get(name).list.push({ x, y, z, yaw, scale, color });
  }

  // tinted: the material name that takes each placement's own colour
  addTo(scene, tinted = {}) {
    const o = new THREE.Object3D();
    const c = new THREE.Color();
    for (const [name, { opts, list }] of this.spots) {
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
        scene.add(m);
      }
    }
  }
}

// ---------------------------------------------------------------- characters
// Untextured parts of one character are merged into two meshes (matt and glossy) that carry their colours
// per vertex, so a class of thirty-five students stays cheap to draw.
const GLOSSY = new Set(["Black", "Iris", "Shoe", "Gold", "Accent"]);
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
 * Returns { root, bones, meshes, dispose }.
 */
export function assemble(kind, names, colors, textures = {}) {
  const kit = kits[kind];
  const root = kit.root.clone(true);
  const bones = {};
  root.traverse((b) => { bones[b.name] = b; });
  const skeleton = new THREE.Skeleton(kit.names.map((n) => bones[n]), kit.inverses);

  const groups = new Map();
  for (const n of names) {
    if (!kit.parts[n]) throw new Error("No character part called " + n);
    for (const { geometry, material } of kit.parts[n]) {
      const tex = textures[material];
      const mat = tex || (GLOSSY.has(material) ? shared.glossy : shared.matt);
      if (!groups.has(mat)) groups.set(mat, []);
      let g = geometry;
      if (!tex) g = painted(geometry, colors[material]);
      groups.get(mat).push(g);
    }
  }
  const meshes = [];
  for (const [mat, geos] of groups) {
    const geometry = mergeGeometries(geos);
    const m = new THREE.SkinnedMesh(geometry, mat);
    m.bind(skeleton, new THREE.Matrix4());
    // Generous fixed bounds, so raised arms and tumbling students are never culled early
    m.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.8, 0), 1.4);
    m.castShadow = true;
    meshes.push(m);
  }
  return { root, bones, meshes, dispose() { for (const m of meshes) m.geometry.dispose(); skeleton.dispose(); } };
}
