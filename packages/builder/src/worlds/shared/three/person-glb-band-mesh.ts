// Ring triangles and skin weights shared by the collar and cuff bands.
import { BufferAttribute, BufferGeometry, SkinnedMesh, Triangle, Vector3 } from "three";

export interface BandAppend { pos: number[]; uv: number[]; col: number[]; si: number[]; sw: number[]; idx: number[]; baseVert: number }
export type W4 = readonly [number, number, number, number, number, number, number, number];
export const BAND_SHADE = .88;

export function boneIdxOf(bones: readonly { name: string }[], names: readonly string[]): number {
  for (const n of names) {
    const i = bones.findIndex((b) => b.name === n || b.name === n.replace(".", ""));
    if (i >= 0) return i;
  }
  return 0;
}

export function medianUv(geo: BufferGeometry, indices: readonly number[]): [number, number] {
  const uv = geo.getAttribute("uv") as BufferAttribute | undefined;
  if (!uv || !indices.length) return [.5, .5];
  const us = indices.map((i) => uv.getX(i)).sort((a, b) => a - b);
  const vs = indices.map((i) => uv.getY(i)).sort((a, b) => a - b);
  return [us[us.length >> 1]!, vs[vs.length >> 1]!];
}

export function emitWeightedRings(
  buf: BandAppend, rings: readonly (readonly Vector3[])[], weights: readonly (readonly W4[])[],
  uvPair: readonly [number, number], invWorld: SkinnedMesh["matrixWorld"], shade: number, closed: boolean,
): void {
  const segs = rings[0]!.length, base = buf.baseVert + buf.pos.length / 3, p = new Vector3();
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r]!, wRow = weights[r]!;
    for (let k = 0; k < segs; k++) {
      p.copy(ring[k]!).applyMatrix4(invWorld);
      const w = wRow[k]!;
      buf.pos.push(p.x, p.y, p.z); buf.uv.push(uvPair[0], uvPair[1]); buf.col.push(shade, shade, shade);
      buf.si.push(w[0], w[1], w[2], w[3]); buf.sw.push(w[4], w[5], w[6], w[7]);
    }
  }
  const nPairs = closed ? rings.length : rings.length - 1;
  for (let r = 0; r < nPairs; r++) {
    const rA = base + r * segs, rB = base + ((r + 1) % rings.length) * segs;
    for (let k = 0; k < segs; k++) {
      const k1 = (k + 1) % segs;
      buf.idx.push(rA + k, rA + k1, rB + k1, rA + k, rB + k1, rB + k);
    }
  }
}

function top4W(map: Map<number, number>): W4 {
  const top = [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top.reduce((s, [, w]) => s + w, 0) || 1;
  const idx = [0, 0, 0, 0], wt = [0, 0, 0, 0];
  for (let j = 0; j < top.length; j++) { idx[j] = top[j]![0]; wt[j] = top[j]![1] / sum; }
  return [idx[0]!, idx[1]!, idx[2]!, idx[3]!, wt[0]!, wt[1]!, wt[2]!, wt[3]!];
}

export function copyWeights(src: SkinnedMesh, vi: number, dstBones: readonly { name: string }[]): W4 {
  const si = src.geometry.getAttribute("skinIndex") as BufferAttribute;
  const sw = src.geometry.getAttribute("skinWeight") as BufferAttribute;
  const sBones = src.skeleton.bones, map = new Map<number, number>();
  for (let j = 0; j < 4; j++) {
    const w = sw.getComponent(vi, j);
    if (w <= 1e-4) continue;
    const di = boneIdxOf(dstBones, [sBones[si.getComponent(vi, j)]?.name ?? ""]);
    map.set(di, (map.get(di) ?? 0) + w);
  }
  return top4W(map);
}

/** Mean arm weights of the vertices `near` accepts; hand weights count as forearm, so a cuff does not bend with the hand. */
export function averageWeights(
  src: SkinnedMesh, verts: readonly Vector3[], dstBones: readonly { name: string }[], side: "L" | "R", near: (p: Vector3) => boolean,
): W4 | null {
  const si = src.geometry.getAttribute("skinIndex") as BufferAttribute, sw = src.geometry.getAttribute("skinWeight") as BufferAttribute;
  const twist = boneIdxOf(dstBones, ["twist." + side, "lowerarm." + side]), map = new Map<number, number>();
  for (let i = 0; i < verts.length; i++) {
    if (!near(verts[i]!)) continue;
    for (let j = 0; j < 4; j++) {
      const w = sw.getComponent(i, j), name = src.skeleton.bones[si.getComponent(i, j)]?.name ?? "";
      if (w <= 1e-4) continue;
      const to = /^(wrist|finger)/.test(name) ? twist : boneIdxOf(dstBones, [name]);
      map.set(to, (map.get(to) ?? 0) + w);
    }
  }
  return map.size ? top4W(map) : null;
}

export function copyTriWeights(
  src: SkinnedMesh, tri: readonly [number, number, number], pt: Vector3, verts: readonly Vector3[], dstBones: readonly { name: string }[],
): W4 {
  const bary = new Vector3();
  Triangle.getBarycoord(pt, verts[tri[0]]!, verts[tri[1]]!, verts[tri[2]]!, bary);
  const bw = [Math.max(0, bary.x), Math.max(0, bary.y), Math.max(0, bary.z)];
  const si = src.geometry.getAttribute("skinIndex") as BufferAttribute;
  const sw = src.geometry.getAttribute("skinWeight") as BufferAttribute;
  const sBones = src.skeleton.bones, map = new Map<number, number>();
  for (let c = 0; c < 3; c++) {
    const f = bw[c]!;
    if (f <= 1e-4) continue;
    const vi = tri[c]!;
    for (let j = 0; j < 4; j++) {
      const w = sw.getComponent(vi, j) * f;
      if (w <= 1e-4) continue;
      const di = boneIdxOf(dstBones, [sBones[si.getComponent(vi, j)]?.name ?? ""]);
      map.set(di, (map.get(di) ?? 0) + w);
    }
  }
  return top4W(map);
}

export function blendW4(a: W4, b: W4, t: number): W4 {
  const map = new Map<number, number>();
  for (let j = 0; j < 4; j++) {
    if (a[4 + j]! > 1e-4) map.set(a[j]!, (map.get(a[j]!) ?? 0) + a[4 + j]! * (1 - t));
    if (b[4 + j]! > 1e-4) map.set(b[j]!, (map.get(b[j]!) ?? 0) + b[4 + j]! * t);
  }
  return top4W(map);
}

export function nearestIdx(pt: Vector3, verts: readonly Vector3[], pool: readonly number[]): number {
  let best = pool[0] ?? 0, bestD = Infinity;
  for (const i of pool) { const d = verts[i]!.distanceToSquared(pt); if (d < bestD) { bestD = d; best = i; } }
  return best;
}
