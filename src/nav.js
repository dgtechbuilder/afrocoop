// 2D collision, line of sight and a small waypoint graph for walking around desks and walls.
// Everything here works on the ground plane (x, z).

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const dist2d = (ax, az, bx, bz) => Math.hypot(bx - ax, bz - az);

// Does segment a->b cross the axis-aligned box (grown by pad)?
export function segHitsBox(ax, az, bx, bz, b, pad = 0) {
  const minX = b.minX - pad;
  const maxX = b.maxX + pad;
  const minZ = b.minZ - pad;
  const maxZ = b.maxZ + pad;
  const dx = bx - ax;
  const dz = bz - az;
  const p = [-dx, dx, -dz, dz];
  const q = [ax - minX, maxX - ax, az - minZ, maxZ - az];
  let t0 = 0;
  let t1 = 1;
  for (let i = 0; i < 4; i++) {
    if (p[i] === 0) {
      if (q[i] < 0) return false;
    } else {
      const t = q[i] / p[i];
      if (p[i] < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return true;
}

export class World2D {
  constructor() {
    this.boxes = []; // {minX,maxX,minZ,maxZ, tall, solid}
    this.nodes = []; // {x,z, edges:[{i,d}]}
  }

  // h: height in metres (used by the camera to avoid clipping into things)
  addBox(minX, maxX, minZ, maxZ, { tall = true, solid = true, h = tall ? 3.2 : 0.9 } = {}) {
    const b = { minX, maxX, minZ, maxZ, tall, solid, h };
    this.boxes.push(b);
    return b;
  }

  // Walls that block sight (desks and low walls do not).
  sightBlocked(ax, az, bx, bz) {
    for (const b of this.boxes) {
      if (b.tall && segHitsBox(ax, az, bx, bz, b, 0)) return true;
    }
    return false;
  }

  walkBlocked(ax, az, bx, bz, pad) {
    for (const b of this.boxes) {
      if (b.solid && segHitsBox(ax, az, bx, bz, b, pad)) return true;
    }
    return false;
  }

  // Push a circle out of every solid box.
  resolve(pos, r) {
    for (const b of this.boxes) {
      if (!b.solid) continue;
      const cx = clamp(pos.x, b.minX, b.maxX);
      const cz = clamp(pos.z, b.minZ, b.maxZ);
      let dx = pos.x - cx;
      let dz = pos.z - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= r * r) continue;
      if (d2 > 1e-8) {
        const d = Math.sqrt(d2);
        pos.x = cx + (dx / d) * r;
        pos.z = cz + (dz / d) * r;
      } else {
        // Centre is inside the box: leave by the shortest side.
        const opts = [
          [pos.x - b.minX + r, -1, 0],
          [b.maxX - pos.x + r, 1, 0],
          [pos.z - b.minZ + r, 0, -1],
          [b.maxZ - pos.z + r, 0, 1],
        ].sort((a, c) => a[0] - c[0]);
        pos.x += opts[0][1] * opts[0][0];
        pos.z += opts[0][2] * opts[0][0];
      }
    }
  }

  inBox(x, z, b) {
    return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ;
  }

  pointInTall(x, z) {
    return this.boxes.some((b) => b.tall && this.inBox(x, z, b));
  }

  addNode(x, z) {
    this.nodes.push({ x, z, edges: [] });
  }

  buildGraph(pad = 0.32) {
    const n = this.nodes;
    for (let i = 0; i < n.length; i++) {
      for (let j = i + 1; j < n.length; j++) {
        const d = dist2d(n[i].x, n[i].z, n[j].x, n[j].z);
        if (d > 18) continue;
        if (!this.walkBlocked(n[i].x, n[i].z, n[j].x, n[j].z, pad)) {
          n[i].edges.push({ i: j, d });
          n[j].edges.push({ i, d });
        }
      }
    }
  }

  // Returns a list of [x,z] points to walk through, ending at the goal.
  path(ax, az, bx, bz, pad = 0.3) {
    if (!this.walkBlocked(ax, az, bx, bz, pad)) return [[bx, bz]];
    const n = this.nodes;
    const near = (x, z) => {
      const vis = [];
      let best = -1;
      let bd = Infinity;
      for (let i = 0; i < n.length; i++) {
        const d = dist2d(x, z, n[i].x, n[i].z);
        if (d < bd) { bd = d; best = i; }
        if (d < 16 && !this.walkBlocked(x, z, n[i].x, n[i].z, pad * 0.6)) vis.push({ i, d });
      }
      return vis.length ? vis : [{ i: best, d: bd }];
    };
    const starts = near(ax, az);
    const ends = near(bx, bz);
    const endCost = new Map(ends.map((e) => [e.i, e.d]));
    // Dijkstra over the small graph
    const dist = new Array(n.length).fill(Infinity);
    const prev = new Array(n.length).fill(-1);
    const done = new Array(n.length).fill(false);
    for (const s of starts) dist[s.i] = s.d;
    let bestEnd = -1;
    let bestTotal = Infinity;
    for (;;) {
      let u = -1;
      let ud = Infinity;
      for (let i = 0; i < n.length; i++) {
        if (!done[i] && dist[i] < ud) { ud = dist[i]; u = i; }
      }
      if (u < 0 || ud >= bestTotal) break;
      done[u] = true;
      if (endCost.has(u) && ud + endCost.get(u) < bestTotal) {
        bestTotal = ud + endCost.get(u);
        bestEnd = u;
      }
      for (const e of n[u].edges) {
        const nd = ud + e.d;
        if (nd < dist[e.i]) { dist[e.i] = nd; prev[e.i] = u; }
      }
    }
    if (bestEnd < 0) return [[bx, bz]];
    const pts = [];
    for (let u = bestEnd; u >= 0; u = prev[u]) pts.unshift([n[u].x, n[u].z]);
    pts.push([bx, bz]);
    return pts;
  }
}
