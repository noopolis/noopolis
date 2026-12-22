// Garment triangle sampling and exact vertical ray-triangle hand clearance for noopolis.person-glb.v1 characters.
import { Matrix4, Quaternion, SkinnedMesh, Vector3, type Bone, type Object3D } from "three";
import { ridersOf, shown } from "./person-glb-soles.ts";

const garmentMesh = /^(trousers|jacket|top|coat|skirt|dress)$/i;
const upperGarment = /^(jacket|top|coat)$/i;

/** Pre-selected garment triangles for exact, fast live cloth clearance checks. */
export interface ClothMesh { mesh: SkinnedMesh; upper: boolean; verts: Int32Array; tris: Uint32Array }

export interface LiveGarment {
  upper: boolean; minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
  pts: Float32Array; tris: Uint32Array; boxes: Float32Array;
}
export type LiveCloth = readonly LiveGarment[];

/** Collects garment triangles per mesh (excluding forearm/hand cuff vertices so closed torso/leg shells stay intact). */
export function sampleCloth(scene: Object3D): ClothMesh[] {
  scene.updateMatrixWorld(true);
  const out: ClothMesh[] = [];
  scene.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !shown(node, scene) || !garmentMesh.test(node.name)) return;
    const upper = upperGarment.test(node.name), skip = new Set<number>();
    for (const [slot, vertices] of ridersOf(node.geometry)) {
      const bname = node.skeleton.bones[slot]!.name.replace(/([LR])$/, ".$1");
      if (/^(lowerarm|twist|wrist)\.[LR]$|^finger\d+$/.test(bname)) for (const i of vertices) skip.add(i);
    }
    const idx = node.geometry.index, count = idx ? idx.count : node.geometry.getAttribute("position").count;
    const remap = new Map<number, number>(), verts: number[] = [], tris: number[] = [];
    const add = (vi: number): number => {
      let at = remap.get(vi);
      if (at === undefined) { at = verts.length; remap.set(vi, at); verts.push(vi); }
      return at;
    };
    for (let t = 0; t < count; t += 3) {
      const i0 = idx ? idx.getX(t) : t, i1 = idx ? idx.getX(t + 1) : t + 1, i2 = idx ? idx.getX(t + 2) : t + 2;
      if (skip.has(i0) && skip.has(i1) && skip.has(i2)) continue;
      tris.push(add(i0), add(i1), add(i2));
    }
    if (tris.length) out.push({ mesh: node, upper, verts: Int32Array.from(verts), tris: Uint32Array.from(tris) });
  });
  return out;
}

/** Collects finger vertices per hand so cloth clearance sees every fingertip with no missed vertices. */
export function personHands(scene: Object3D, wrists: readonly Bone[], origins: readonly Vector3[]): [Vector3[], Vector3[]] {
  scene.updateMatrixWorld(true);
  const inverse = new Matrix4().copy(scene.matrixWorld).invert(), all = wrists.map((): Vector3[] => []), owner = new Map<Bone, number>();
  wrists.forEach((wrist, f) => wrist.traverse((node) => { if ("isBone" in node && node.isBone) owner.set(node as Bone, f); }));
  scene.traverse((node) => {
    if (!(node instanceof SkinnedMesh) || !shown(node, scene)) return;
    if (!/^(Exposed|Skin|body|hands)$/i.test(node.name)) return;
    const world = new Matrix4().multiplyMatrices(inverse, node.matrixWorld);
    for (const [slot, vertices] of ridersOf(node.geometry)) {
      const bone = node.skeleton.bones[slot]!, f = owner.get(bone);
      if (f !== undefined && /^finger/i.test(bone.name)) {
        for (const i of vertices) all[f]!.push(node.getVertexPosition(i, new Vector3()).applyMatrix4(world).sub(origins[f]!));
      }
    }
  });
  return all as [Vector3[], Vector3[]];
}

/** Computes each hand's rest-pose forward (wrist to knuckles) and palm-outward unit vectors. */
export function handAxes(bones: ReadonlyMap<string, Bone>, at: (name: string) => Vector3): {
  ahead: [Vector3, Vector3]; palm: [Vector3, Vector3];
} {
  const ahead: [Vector3, Vector3] = [new Vector3(0, -1, 0), new Vector3(0, -1, 0)];
  const palm: [Vector3, Vector3] = [new Vector3(-1, 0, 0), new Vector3(1, 0, 0)];
  (["L", "R"] as const).forEach((side, i) => {
    const wrist = at("wrist." + side), knuckles = new Vector3(), sign = i ? -1 : 1;
    const fingers = bones.get("wrist." + side)!.children.filter((child) => /^finger\d+$/.test(child.name));
    if (!fingers.length) return;
    let maxZ = -Infinity, minZ = Infinity, thumb = wrist, pinky = wrist;
    for (const finger of fingers) {
      const p = at(finger.name);
      knuckles.add(p);
      if (p.z > maxZ) { maxZ = p.z; thumb = p; }
      if (p.z < minZ) { minZ = p.z; pinky = p; }
    }
    const dir = knuckles.divideScalar(fingers.length).sub(wrist).normalize();
    ahead[i] = dir;
    const across = thumb.clone().sub(pinky), n = new Vector3().crossVectors(sign > 0 ? dir : across, sign > 0 ? across : dir);
    if (n.lengthSq() > 1e-8) palm[i] = n.normalize();
  });
  return { ahead, palm };
}

/** Evaluates exact skinned garment triangles in character space once torso, legs and arms are posed. */
export function liveCloth(scene: Object3D, cloth: readonly ClothMesh[]): LiveCloth {
  scene.updateMatrixWorld(true);
  const inv = new Matrix4().copy(scene.matrixWorld).invert(), p = new Vector3();
  const out: LiveGarment[] = [];
  for (const g of cloth) {
    const m = new Matrix4().multiplyMatrices(inv, g.mesh.matrixWorld);
    const pts = new Float32Array(g.verts.length * 3);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < g.verts.length; i++) {
      g.mesh.getVertexPosition(g.verts[i]!, p).applyMatrix4(m);
      pts[i * 3] = p.x; pts[i * 3 + 1] = p.y; pts[i * 3 + 2] = p.z;
      if (p.x < minX) minX = p.x; if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y; if (p.y > maxY) maxY = p.y;
      if (p.z < minZ) minZ = p.z; if (p.z > maxZ) maxZ = p.z;
    }
    const triCount = g.tris.length / 3, boxes = new Float32Array(triCount * 4);
    for (let t = 0; t < triCount; t++) {
      const a = g.tris[t * 3]! * 3, b = g.tris[t * 3 + 1]! * 3, c = g.tris[t * 3 + 2]! * 3;
      const ax = pts[a]!, az = pts[a + 2]!, bx = pts[b]!, bz = pts[b + 2]!, cx = pts[c]!, cz = pts[c + 2]!;
      boxes[t * 4] = Math.min(ax, bx, cx); boxes[t * 4 + 1] = Math.max(ax, bx, cx);
      boxes[t * 4 + 2] = Math.min(az, bz, cz); boxes[t * 4 + 3] = Math.max(az, bz, cz);
    }
    out.push({ upper: g.upper, minX, maxX, minY, maxY, minZ, maxZ, pts, tris: g.tris, boxes });
  }
  return out;
}

/** Exact vertical ray-triangle cloth clearance: zero penetration across all garments and 2 to 4 mm lap float. */
export function handClothDelta(cloth: LiveCloth, handPoints: readonly Vector3[], wrist: Vector3, handTurn: Quaternion,
  lap: boolean, thigh: Vector3, sideSign: number, allowLower = true, prevUp = false, unitRig = 1): { dx: number; dy: number; dz: number } {
  const n = handPoints.length, qx = new Float32Array(n), qy = new Float32Array(n), qz = new Float32Array(n), q = new Vector3();
  let hx0 = Infinity, hx1 = -Infinity, hy0 = Infinity, hy1 = -Infinity, hz0 = Infinity, hz1 = -Infinity;
  for (let h = 0; h < n; h++) {
    q.copy(handPoints[h]!).applyQuaternion(handTurn).add(wrist);
    qx[h] = q.x; qy[h] = q.y; qz[h] = q.z;
    if (q.x < hx0) hx0 = q.x; if (q.x > hx1) hx1 = q.x;
    if (q.y < hy0) hy0 = q.y; if (q.y > hy1) hy1 = q.y;
    if (q.z < hz0) hz0 = q.z; if (q.z > hz1) hz1 = q.z;
  }
  let needUp = 0, needFwd = 0, needOut = 0, minGap = Infinity;
  const active: number[] = [];
  for (const g of cloth) {
    if (hx1 < g.minX || hx0 > g.maxX || hz1 < g.minZ || hz0 > g.maxZ) continue;
    if (!lap && (hy1 < g.minY || hy0 > g.maxY)) continue;
    const { pts, tris, boxes } = g, triCount = tris.length / 3;
    active.length = 0;
    for (let t = 0; t < triCount; t++) {
      const bi = t * 4;
      if (hx1 >= boxes[bi]! && hx0 <= boxes[bi + 1]! && hz1 >= boxes[bi + 2]! && hz0 <= boxes[bi + 3]!) active.push(t);
    }
    if (!active.length) continue;
    for (let h = 0; h < n; h++) {
      const px = qx[h]!, py = qy[h]!, pz = qz[h]!;
      let upHits = 0, dnHits = 0, nearUp = Infinity, nearDn = Infinity;
      for (let k = 0; k < active.length; k++) {
        const t = active[k]!, bi = t * 4;
        if (px < boxes[bi]! || px > boxes[bi + 1]! || pz < boxes[bi + 2]! || pz > boxes[bi + 3]!) continue;
        const a = tris[t * 3]! * 3, b = tris[t * 3 + 1]! * 3, c = tris[t * 3 + 2]! * 3;
        const ax = pts[a]!, ay = pts[a + 1]!, az = pts[a + 2]!, bx = pts[b]!, by = pts[b + 1]!, bz = pts[b + 2]!, cx = pts[c]!, cy = pts[c + 1]!, cz = pts[c + 2]!;
        const d = (bx - ax) * (cz - az) - (bz - az) * (cx - ax);
        if (Math.abs(d) < 1e-10) continue;
        const u = ((px - ax) * (cz - az) - (pz - az) * (cx - ax)) / d;
        const w = ((bx - ax) * (pz - az) - (bz - az) * (px - ax)) / d;
        if (u < 0 || w < 0 || u + w > 1) continue;
        const y = ay + u * (by - ay) + w * (cy - ay);
        if (y >= py) { upHits++; if (y - py < nearUp) nearUp = y - py; }
        else { dnHits++; if (py - y < nearDn) nearDn = py - y; }
      }
      if (upHits % 2 === 1 && dnHits % 2 === 1) {
        if (!g.upper || nearUp < .075 * unitRig) needUp = Math.max(needUp, nearUp + .005 * unitRig);
        else {
          let frontZ = pz, outerX = px * sideSign;
          for (let i = 0; i < pts.length; i += 3) {
            const gx = pts[i]!, gy = pts[i + 1]!, gz = pts[i + 2]!;
            if (Math.abs(gy - py) <= .04 * unitRig) {
              if (Math.abs(gx - px) <= .04 * unitRig && gz > frontZ) frontZ = gz;
              if (Math.abs(gz - pz) <= .04 * unitRig && gx * sideSign > outerX) outerX = gx * sideSign;
            }
          }
          const dFwd = frontZ + .016 * unitRig - pz, dOut = outerX + .016 * unitRig - px * sideSign;
          if (dOut > 0 && dOut < dFwd * 1.15 && dOut < .14 * unitRig) needOut = Math.max(needOut, dOut);
          else {
            needFwd = Math.max(needFwd, dFwd);
            if (px * sideSign < thigh.x * sideSign + .08 * unitRig) needOut = Math.max(needOut, Math.min(.04 * unitRig, Math.max(.02 * unitRig, dOut * .5)));
          }
        }
      } else if (dnHits > 0 && dnHits % 2 === 0) {
        if (nearDn < minGap) minGap = nearDn;
      }
    }
  }
  if (needUp === 0 && needFwd === 0 && needOut === 0 && minGap < .0018 * unitRig) needUp = .0026 * unitRig - minGap;
  const canLower = allowLower && needFwd === 0 && needOut === 0 && lap && Number.isFinite(minGap) && minGap > (prevUp ? .0027 : .0025) * unitRig;
  const dy = needUp > 0 ? needUp : canLower ? (.002 * unitRig - minGap) * (prevUp ? .75 : .9) : 0;
  return { dx: needOut * sideSign, dy, dz: needFwd };
}

/** Adjusts a seated arm goal iteratively so every finger clears all cloth and lap hands rest 2 to 4 mm above it. */
export function clearHandCloth(cloth: LiveCloth, handPoints: readonly Vector3[], root: Vector3, goal: Vector3,
  thighAt: Vector3, kneeAt: Vector3 | undefined, lap: boolean, onDesk: boolean, maxReach: number, sideSign: number,
  unitRig: number, atEnd: () => Vector3, turnEnd: () => Quaternion, solve: () => void): void {
  if (lap && kneeAt) {
    const minZ = Math.min(thighAt.z + (kneeAt.z - thighAt.z) * .42, root.z + maxReach * .5), minX = Math.abs(thighAt.x) * .68;
    let shifted = false;
    if (goal.z < minZ) { goal.z = minZ; shifted = true; }
    if (goal.x * sideSign < minX) { goal.x = minX * sideSign; shifted = true; }
    if (shifted) solve();
  }
  let prevUp = false;
  for (let pass = 0; pass < 14; pass++) {
    const { dx, dy, dz } = handClothDelta(cloth, handPoints, atEnd(), turnEnd(), lap && !onDesk, thighAt, sideSign, pass < 11, prevUp, unitRig);
    const liftY = onDesk ? Math.max(0, dy) : dy;
    if (Math.abs(liftY) < .0004 && dz < .0004 && Math.abs(dx) < .0004) break;
    prevUp = liftY > 0;
    goal.x += dx;
    goal.y += liftY;
    if (dz > 0) goal.z += dz;
    const span = goal.clone().sub(root);
    if (span.length() > maxReach) {
      if (dz > 0) { goal.x += sideSign * .025; goal.y += .015; }
      else if (lap && !onDesk && liftY < 0) {
        goal.z = Math.max(thighAt.z + .04, goal.z - Math.min(.045, -liftY * 3));
        goal.x += (thighAt.x - goal.x) * .25;
      }
      const s2 = goal.clone().sub(root);
      if (s2.length() > maxReach) {
        const remSq = maxReach * maxReach - s2.x * s2.x - s2.y * s2.y;
        if (remSq > 0) goal.z = root.z + Math.sign(s2.z || 1) * Math.sqrt(remSq);
        else if (liftY > 0 && Math.abs(s2.y) < maxReach) {
          const rHoriz = Math.sqrt(maxReach * maxReach - s2.y * s2.y), curH = Math.hypot(s2.x, s2.z) || 1;
          goal.x = root.x + s2.x / curH * rHoriz;
          goal.z = root.z + s2.z / curH * rHoriz;
        } else goal.copy(root).addScaledVector(s2.normalize(), maxReach);
      }
    }
    solve();
  }
}
