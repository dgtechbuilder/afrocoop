// Third-person follow camera that keeps the player in view in tight classrooms,
// under the veranda roof and out in the yard.
//
// Each frame it:
//  1. picks a shoulder (right, left or centre) that has room beside the player,
//  2. shortens its distance indoors and in narrow spaces,
//  3. sweeps a small sphere of rays from the player towards the camera and stops
//     short of any wall, ceiling, roof, pillar or yard wall,
//  4. keeps under ceilings and pushes out of anything solid it ends up inside,
//  5. pulls in instantly but eases back out, so it never pops through walls,
//  6. fades tree canopies and hides characters that block the view or clip the lens.
import * as THREE from "three";

const UP = new THREE.Vector3(0, 1, 0);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

export class FollowCamera {
  constructor(camera, { occluders, fadeables = [], world, roofs, ceilingY }) {
    this.camera = camera;
    this.occluders = occluders;
    this.fadeables = fadeables; // meshes that turn see-through when in the way (tree canopies)
    this.world = world;
    this.roofs = roofs; // [{minX,maxX,minZ,maxZ,y}] areas with a ceiling above
    this.ceilingY = ceilingY;

    this.yaw = 0;
    this.pitch = 0.2;
    this.zoom = 4.2; // the player's preferred distance (mouse wheel)
    this.minZoom = 1.6;
    this.maxZoom = 7;

    this.dist = this.zoom; // actual distance after collisions
    this.shoulder = 0.45; // current sideways offset (+ right)
    this.shoulderPref = 1; // 1 right, -1 left
    this.pivot = new THREE.Vector3();
    this.pivotReady = false;
    this.ray = new THREE.Raycaster();
    this.ray.firstHitOnly = true;
    this.faded = new Set();
    this.hidden = [];
  }

  reset() {
    this.pivotReady = false;
    this.dist = this.zoom;
    this.boost = 0;
  }

  ceilingAt(x, z) {
    for (const r of this.roofs) {
      if (x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ) return r.y;
    }
    return Infinity;
  }

  // Distance along dir from origin to the first occluder, or Infinity.
  cast(origin, dir, far) {
    this.ray.set(origin, dir);
    this.ray.far = far;
    const hit = this.ray.intersectObjects(this.occluders, false);
    return hit.length ? hit[0].distance : Infinity;
  }

  // Sweep a few parallel rays (a rough sphere cast) and return the shortest clear distance.
  sweep(origin, dir, far, radius) {
    let best = this.cast(origin, dir, far);
    const side = tmp.crossVectors(dir, UP);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize();
    const up = tmp2.crossVectors(side, dir).normalize();
    const offsets = [[1, 0], [-1, 0], [0, 1], [0, -1]];
    const o = new THREE.Vector3();
    for (const [a, b] of offsets) {
      o.copy(origin).addScaledVector(side, a * radius).addScaledVector(up, b * radius);
      best = Math.min(best, this.cast(o, dir, far));
    }
    return best;
  }

  // How far can we go sideways from the head before hitting something?
  room(origin, sideways, far) {
    return this.cast(origin, sideways, far);
  }

  update(dt, focus, { indoors, chars = [], self = null }) {
    const cam = this.camera;

    // Smooth the point we orbit around (the player's head)
    if (!this.pivotReady) {
      this.pivot.copy(focus);
      this.pivotReady = true;
    } else {
      this.pivot.lerp(focus, Math.min(1, dt * 18));
    }
    const P = this.pivot;
    // Keep the pivot out of walls: rays that start inside a wall see straight through it
    if (this.world) {
      const q = { x: P.x, z: P.z };
      for (const b of this.world.boxes) {
        if (!b.tall && (b.h || 0) < 2) continue;
        if (q.x > b.minX - 0.2 && q.x < b.maxX + 0.2 && q.z > b.minZ - 0.2 && q.z < b.maxZ + 0.2) this.world.resolve(q, 0.22);
      }
      P.x = q.x;
      P.z = q.z;
    }
    // Never orbit from inside a ceiling
    const ceilP = this.ceilingAt(P.x, P.z);
    if (P.y > ceilP - 0.3) P.y = ceilP - 0.3;

    const right = new THREE.Vector3(-Math.cos(this.yaw), 0, Math.sin(this.yaw));

    // 1. Shoulder: use the preferred side if there is room, else the other, else centre.
    const want = 0.45;
    const roomPref = this.room(P, right.clone().multiplyScalar(this.shoulderPref), want + 0.35);
    const roomOther = this.room(P, right.clone().multiplyScalar(-this.shoulderPref), want + 0.35);
    let target = 0;
    if (roomPref > want + 0.3) target = want * this.shoulderPref;
    else if (roomOther > want + 0.3) target = -want * this.shoulderPref;
    else target = Math.max(0, Math.min(roomPref, roomOther) - 0.3) * this.shoulderPref;
    this.shoulder += (target - this.shoulder) * Math.min(1, dt * 6);
    const T = P.clone().addScaledVector(right, this.shoulder);
    // The shoulder point itself must not be past a door frame or pillar
    const toShoulder = T.clone().sub(P);
    const sh = toShoulder.length();
    if (sh > 0.01) {
      const hs = this.cast(P, toShoulder.clone().normalize(), sh + 0.2);
      if (hs < sh + 0.2) T.copy(P).addScaledVector(toShoulder.normalize(), Math.max(0, hs - 0.2));
    }

    // How long can the camera arm be at a given pitch?
    const armFor = (pitch, yaw = this.yaw) => {
      const cp = Math.cos(pitch);
      const back = new THREE.Vector3(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
      // 2. Preferred distance: a little closer indoors, and closer when looking up
      let pref = this.zoom * (indoors ? 0.82 : 1);
      if (pitch < 0) pref *= 1 + pitch * 0.8;
      pref = Math.max(this.minZoom * 0.8, pref);
      // 3. Sweep a small sphere from the shoulder back towards the camera
      let allowed = pref;
      const hit = this.sweep(T, back, pref + 0.3, 0.2);
      if (hit < Infinity) allowed = Math.max(0.3, hit - 0.3);
      // 4. Stay under ceilings and above the floor
      for (let i = 0; i < 8; i++) {
        const c = T.clone().addScaledVector(back, allowed);
        const ceil = this.ceilingAt(c.x, c.z);
        if (c.y <= ceil - 0.22 && c.y >= 0.3) break;
        allowed *= 0.8;
      }
      // 4b. The head itself must be visible, not just the shoulder point
      for (let i = 0; i < 10 && allowed > 0.3; i++) {
        const c = T.clone().addScaledVector(back, allowed);
        const toC = c.clone().sub(P);
        const len = toC.length();
        if (this.cast(P, toC.normalize(), len) >= len) break;
        allowed = Math.max(0.3, allowed * 0.8 - 0.05);
      }
      return { allowed, pref };
    };

    // When backed into a corner or against a tree, rise up over the player's head
    // instead of jamming the lens into their back.
    let best = null;
    for (const boost of [0, 0.3, 0.6, 0.9]) {
      const pitch = Math.min(1.25, this.pitch + boost);
      const r = armFor(pitch);
      r.boost = pitch - this.pitch;
      if (!best || r.allowed > best.allowed + 0.25) best = r;
      if (r.allowed >= Math.min(1.6, r.pref * 0.9)) break;
    }
    // Still boxed in (back against a tree trunk or a wall end)? Swing round to the
    // nearest side with a clear view, a little each frame so it feels natural.
    if (best.allowed < 1.0) {
      for (const off of [0.5, -0.5, 1.0, -1.0, 1.6, -1.6, 2.3, -2.3]) {
        const r = armFor(Math.min(1.25, this.pitch + 0.3), this.yaw + off);
        if (r.allowed >= 1.4) {
          this.yaw += Math.sign(off) * Math.min(Math.abs(off), dt * 2.2);
          break;
        }
      }
    }
    this.boost = (this.boost || 0) + (best.boost - (this.boost || 0)) * Math.min(1, dt * 5);
    const pitch = this.pitch + this.boost;
    const allowed = Math.min(best.allowed, armFor(pitch).allowed);
    const cp = Math.cos(pitch);
    const dir = new THREE.Vector3(Math.sin(this.yaw) * cp, -Math.sin(pitch), Math.cos(this.yaw) * cp);
    const back = dir.clone().negate();

    // 5. Snap in, ease out
    if (allowed < this.dist) this.dist = allowed;
    else this.dist += (allowed - this.dist) * Math.min(1, dt * 2.5);

    const pos = T.clone().addScaledVector(back, this.dist);
    // Push out of any solid box taller than the camera (pillars, wall ends, yard walls)
    if (this.world) {
      const p2 = { x: pos.x, z: pos.z };
      for (const b of this.world.boxes) {
        if ((b.h || 0) < pos.y - 0.1) continue;
        const r = 0.22;
        const cx = Math.max(b.minX, Math.min(p2.x, b.maxX));
        const cz = Math.max(b.minZ, Math.min(p2.z, b.maxZ));
        const dx = p2.x - cx;
        const dz = p2.z - cz;
        const d2 = dx * dx + dz * dz;
        if (d2 < r * r) {
          if (d2 > 1e-8) {
            const d = Math.sqrt(d2);
            p2.x = cx + (dx / d) * r;
            p2.z = cz + (dz / d) * r;
          } else {
            // Inside: move back towards the player instead
            p2.x = T.x;
            p2.z = T.z;
          }
        }
      }
      pos.x = p2.x;
      pos.z = p2.z;
    }
    const ceil = this.ceilingAt(pos.x, pos.z);
    pos.y = Math.min(pos.y, ceil - 0.2);
    pos.y = Math.max(0.3, pos.y);

    cam.position.copy(pos);
    cam.lookAt(T.x + dir.x * 4, T.y + dir.y * 4, T.z + dir.z * 4);

    // 6. Fade tree canopies between the camera and the player
    const nowFaded = new Set();
    if (this.fadeables.length) {
      const toP = P.clone().sub(pos);
      const len = toP.length();
      this.ray.set(pos, toP.normalize());
      this.ray.far = len;
      for (const h of this.ray.intersectObjects(this.fadeables, false)) nowFaded.add(h.object.material);
      // Also fade anything the camera itself sits inside
      for (const m of this.fadeables) {
        if (m.geometry.boundingSphere == null) m.geometry.computeBoundingSphere();
        const r = m.geometry.boundingSphere.radius * m.scale.x;
        if (m.position.distanceTo(pos) < r + 0.2) nowFaded.add(m.material);
      }
    }
    for (const mat of this.faded) {
      if (!nowFaded.has(mat)) {
        mat.opacity = Math.min(1, mat.opacity + dt * 3);
        if (mat.opacity >= 1) { mat.transparent = false; mat.depthWrite = true; this.faded.delete(mat); }
        mat.needsUpdate = true;
      }
    }
    for (const mat of nowFaded) {
      if (!mat.transparent) { mat.transparent = true; mat.depthWrite = false; mat.needsUpdate = true; }
      mat.opacity = Math.max(0.22, mat.opacity - dt * 4);
      this.faded.add(mat);
    }

    // Hide characters the lens is inside, and the player when the camera is right on top of them.
    // Characters standing between the camera and the player turn see-through.
    for (const c of this.hidden) c.root.visible = true;
    this.hidden.length = 0;
    const seg = P.clone().sub(pos);
    const segLen = seg.length();
    seg.normalize();
    for (const c of chars) {
      if (c !== self) {
        const s = c.root.scale.y;
        const mid = tmp.set(c.x, (c.pose === "sit" ? 0.8 : 0.85) * s, c.z).sub(pos);
        const along = mid.dot(seg);
        let block = false;
        if (along > 0.2 && along < segLen - 0.3) {
          const off = mid.addScaledVector(seg, -along);
          block = Math.hypot(off.x, off.z) < 0.42 * s && Math.abs(off.y) < 0.75 * s;
        }
        c.setGhost(block);
      }
      const s = c.root.scale.y;
      const dx = c.x - pos.x;
      const dz = c.z - pos.z;
      const near = dx * dx + dz * dz < (0.55 * s) ** 2 && pos.y < 1.6 * s + 0.2;
      const tooClose = c === self && this.dist < 0.75;
      if ((near && c !== self) || tooClose) {
        c.root.visible = false;
        this.hidden.push(c);
      }
    }
    return pos;
  }
}
