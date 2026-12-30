// Collision, line of sight and a waypoint graph for a school with two floors joined by a ramp and a stair.
//
// Everything still works on the ground plan (x, z), but each solid has a bottom and a top (y0, y1) and may be
// turned to any angle. `surface` answers "how high is the floor here, for someone at height y?".
// Heights passed in are floor heights: where someone's feet are.

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

const EYE = 1.15; // eyes above the floor
const LEVELS_APART = 1.7;
export const CLEAR = 0.36; // routes keep this far from walls: a little more than a teacher's body (0.32)

// Distance on the plan. People on different floors count as far apart, even one above the other.
export function dist2d(ax, az, bx, bz, ay = 0, by = 0) {
  const d = Math.hypot(bx - ax, bz - az);
  const dy = Math.abs((by || 0) - (ay || 0));
  return dy > LEVELS_APART ? d + 30 : d;
}

export class World2D {
  constructor({ surface = () => 0, rampAt = () => null, slabCut = () => false } = {}) {
    this.boxes = []; // {cx,cz, hx,hz (half sizes), c,s (turn), y0,y1, tall, solid}
    this.nodes = []; // {x,z,y, edges:[{i,d}]}
    this.surface = surface;
    this.rampAt = rampAt; // names the ramp or stair a point is on
    this.slabCut = slabCut; // is the upper floor in the way of someone looking from one floor to the other at (x, z)?
  }

  // A box turned by yaw: its local x runs along (cos, -sin) and its local z along (sin, cos), as in three.js.
  // tall: it blocks sight. h: height above y0.
  addTurned(cx, cz, hx, hz, yaw, { tall = true, solid = true, y0 = 0, h = tall ? 3.2 : 0.9 } = {}) {
    const b = { cx, cz, hx, hz, c: Math.cos(yaw), s: Math.sin(yaw), y0, y1: y0 + h, tall, solid };
    this.boxes.push(b);
    return b;
  }

  addBox(minX, maxX, minZ, maxZ, opts) {
    return this.addTurned((minX + maxX) / 2, (minZ + maxZ) / 2, (maxX - minX) / 2, (maxZ - minZ) / 2, 0, opts);
  }

  // Where along a->b (0..1) does it pass through the box, grown by pad? null if it misses.
  crossing(ax, az, bx, bz, b, pad) {
    const px = ax - b.cx, pz = az - b.cz, qx = bx - ax, qz = bz - az;
    const lx = px * b.c - pz * b.s, lz = px * b.s + pz * b.c;
    const dx = qx * b.c - qz * b.s, dz = qx * b.s + qz * b.c;
    let t0 = 0, t1 = 1;
    const hx = b.hx + pad, hz = b.hz + pad;
    if (Math.abs(dx) < 1e-9) { if (Math.abs(lx) > hx) return null; }
    else {
      const u = (-hx - lx) / dx, v = (hx - lx) / dx;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      if (t0 > t1) return null;
    }
    if (Math.abs(dz) < 1e-9) { if (Math.abs(lz) > hz) return null; }
    else {
      const u = (-hz - lz) / dz, v = (hz - lz) / dz;
      t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
      if (t0 > t1) return null;
    }
    this.t0 = t0; this.t1 = t1;
    return t0;
  }

  // Walls that block sight (desks, railings and low walls do not).
  sightBlocked(ax, az, bx, bz, ay = 0, by = 0) {
    const ea = (ay || 0) + EYE, eb = (by || 0) + EYE;
    for (const b of this.boxes) {
      if (!b.tall || this.crossing(ax, az, bx, bz, b, 0) === null) continue;
      const y = ea + (eb - ea) * (this.t0 + this.t1) / 2;
      if (y > b.y0 && y < b.y1) return true;
    }
    return this.slabCut(ax, ea, az, bx, eb, bz);
  }

  walkBlocked(ax, az, bx, bz, pad, ay = 0, by = 0) {
    ay = ay || 0; by = by || 0;
    // A change of height is only possible along one ramp or stair
    if (Math.abs(ay - by) > 0.35) {
      const ra = this.rampAt(ax, az, ay), rb = this.rampAt(bx, bz, by);
      if (!ra || ra !== rb) return true;
    }
    for (const b of this.boxes) {
      if (!b.solid || this.crossing(ax, az, bx, bz, b, pad) === null) continue;
      const y = ay + (by - ay) * (this.t0 + this.t1) / 2;
      if (b.y0 < y + 1.3 && b.y1 > y + 0.3) return true;
    }
    return false;
  }

  // Push a circle out of every solid box at its height. r2: how far above the floor to check.
  resolve(pos, r, only = null) {
    const y = pos.y || 0;
    for (const b of this.boxes) {
      if (!b.solid || b.y0 >= y + 1.3 || b.y1 <= y + 0.3 || (only && !only(b))) continue;
      const px = pos.x - b.cx, pz = pos.z - b.cz;
      const lx = px * b.c - pz * b.s, lz = px * b.s + pz * b.c;
      if (Math.abs(lx) > b.hx + r || Math.abs(lz) > b.hz + r) continue;
      const qx = clamp(lx, -b.hx, b.hx), qz = clamp(lz, -b.hz, b.hz);
      let nx = lx - qx, nz = lz - qz;
      const d2 = nx * nx + nz * nz;
      if (d2 >= r * r) continue;
      let ox, oz;
      if (d2 > 1e-8) {
        const k = r / Math.sqrt(d2);
        ox = qx + nx * k; oz = qz + nz * k;
      } else {
        // Centre is inside the box: leave by the shortest side.
        ox = lx; oz = lz;
        if (b.hx - Math.abs(lx) < b.hz - Math.abs(lz)) ox = Math.sign(lx || 1) * (b.hx + r);
        else oz = Math.sign(lz || 1) * (b.hz + r);
      }
      pos.x = b.cx + ox * b.c + oz * b.s;
      pos.z = b.cz - ox * b.s + oz * b.c;
    }
  }

  // Is the point (at height y, not a floor height) within this box, grown by pad?
  inBox(x, z, b, pad = 0) {
    const px = x - b.cx, pz = z - b.cz;
    return Math.abs(px * b.c - pz * b.s) <= b.hx + pad && Math.abs(px * b.s + pz * b.c) <= b.hz + pad;
  }

  pointInTall(x, z, y) {
    return this.boxes.some((b) => b.tall && y > b.y0 && y < b.y1 && this.inBox(x, z, b));
  }

  addNode(x, z, y = 0) {
    this.nodes.push({ x, z, y, edges: [] });
  }

  buildGraph(pad = CLEAR) {
    pad = Math.max(pad, CLEAR);
    const n = this.nodes;
    for (let i = 0; i < n.length; i++) {
      for (let j = i + 1; j < n.length; j++) {
        const d = Math.hypot(n[i].x - n[j].x, n[i].z - n[j].z);
        if (d > 19) continue;
        if (!this.walkBlocked(n[i].x, n[i].z, n[j].x, n[j].z, pad, n[i].y, n[j].y)) {
          n[i].edges.push({ i: j, d });
          n[j].edges.push({ i, d });
        }
      }
    }
    // Forget spots cut off from the rest (behind a desk, say), so no route starts or ends in a dead end
    const part = new Array(n.length).fill(-1), size = [];
    for (let i = 0; i < n.length; i++) {
      if (part[i] >= 0) continue;
      const todo = [i], id = size.length;
      part[i] = id; size.push(0);
      while (todo.length) { size[id]++; for (const e of n[todo.pop()].edges) if (part[e.i] < 0) { part[e.i] = id; todo.push(e.i); } }
    }
    const main = size.indexOf(Math.max(...size)), index = new Map();
    this.nodes = n.filter((q, i) => part[i] === main && index.set(i, index.size));
    for (const q of this.nodes) for (const e of q.edges) e.i = index.get(e.i);
  }

  // The nearest spot to (x, z) where someone can stand without touching a wall, a railing or furniture.
  freeSpot(x, z, y = 0, r = CLEAR) {
    const p = { x, z, y };
    const clear = () => !this.walkBlocked(p.x, p.z, p.x, p.z, r - 0.02, y, y);
    for (let i = 0; i < 6 && !clear(); i++) this.resolve(p, r);
    // Wedged between two things: look around in growing circles
    for (let d = 0.3; d < 3 && !clear(); d += 0.3) {
      for (let a = 0; a < 12; a++) {
        p.x = x + Math.sin(a * Math.PI / 6) * d;
        p.z = z + Math.cos(a * Math.PI / 6) * d;
        if (clear()) break;
      }
    }
    return p;
  }

  // Move something by (dx, dz) in short steps, so even a hard shove can't put it through a wall.
  slide(pos, dx, dz, r) {
    const n = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
    for (let i = 0; i < n; i++) {
      pos.x += dx / n;
      pos.z += dz / n;
      this.resolve(pos, r);
    }
  }

  // Returns a list of [x,z,y] points to walk through. The last one is the goal, moved to the nearest spot a body fits.
  // If there is no way there, the route ends at the closest point that can be reached.
  path(ax, az, bx, bz, ay = 0, by = ay, pad = CLEAR) {
    const from = this.freeSpot(ax, az, ay, pad), goal = this.freeSpot(bx, bz, by, pad);
    const last = [goal.x, goal.z, by];
    if (!this.walkBlocked(from.x, from.z, goal.x, goal.z, pad - 0.02, ay, by)) return [last];
    const n = this.nodes;
    const near = (p, y) => {
      for (const room of [pad - 0.02, pad * 0.6]) {
        const vis = [];
        for (let i = 0; i < n.length; i++) {
          const d = Math.hypot(p.x - n[i].x, p.z - n[i].z);
          if (d < 19 && !this.walkBlocked(p.x, p.z, n[i].x, n[i].z, room, y, n[i].y)) vis.push({ i, d });
        }
        if (vis.length) return vis;
      }
      return [];
    };
    const closest = (p, y, ok) => {
      let best = -1, bd = Infinity;
      for (let i = 0; i < n.length; i++) {
        const d = dist2d(p.x, p.z, n[i].x, n[i].z, y, n[i].y);
        if (d < bd && ok(i)) { bd = d; best = i; }
      }
      return best;
    };
    let starts = near(from, ay);
    if (!starts.length) starts = [{ i: closest(from, ay, () => true), d: 0 }];
    const endCost = new Map(near(goal, by).map((e) => [e.i, e.d]));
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
    const pts = bestEnd < 0 ? [] : [last];
    if (bestEnd < 0) bestEnd = closest(goal, by, (i) => done[i]);
    for (let u = bestEnd; u >= 0; u = prev[u]) pts.unshift([n[u].x, n[u].z, n[u].y]);
    return pts;
  }
}
