// Distance from the upper rim of the collar band to the posed neck skin.
import { Triangle, Vector3 } from "three";
import type { IdTriSource } from "./clothing-id-pass-test-support.ts";

/** Exact 3D distance (mm) from each posed collar-band inner-ring vertex to the nearest posed Exposed skin triangle. */
export function measure3dCollarGapMm(expSrc: IdTriSource, topSrc: IdTriSource, bandTris: Uint8Array, neck: Vector3, neckAxis: Vector3, mScale: number): number {
  const up = Math.abs(neckAxis.y) < .9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
  const e1 = new Vector3().crossVectors(up, neckAxis).normalize(), e2 = new Vector3().crossVectors(neckAxis, e1).normalize();
  const p = new Vector3(), rel = new Vector3(), ePos = expSrc.positions, eIdx = expSrc.indices;
  const expTris: { tri: Triangle; mx: number; my: number; mz: number }[] = [], maxR2 = Math.pow(.15 * mScale, 2);
  for (let t = 0; t < eIdx.length; t += 3) {
    const a = eIdx[t]!, b = eIdx[t + 1]!, c = eIdx[t + 2]!;
    if (a === b || b === c || c === a) continue;
    const va = new Vector3(ePos[a * 3]!, ePos[a * 3 + 1]!, ePos[a * 3 + 2]!);
    const vb = new Vector3(ePos[b * 3]!, ePos[b * 3 + 1]!, ePos[b * 3 + 2]!);
    const vc = new Vector3(ePos[c * 3]!, ePos[c * 3 + 1]!, ePos[c * 3 + 2]!);
    const mx = (va.x + vb.x + vc.x) / 3, my = (va.y + vb.y + vc.y) / 3, mz = (va.z + vb.z + vc.z) / 3;
    if ((mx - neck.x) ** 2 + (my - neck.y) ** 2 + (mz - neck.z) ** 2 <= maxR2) expTris.push({ tri: new Triangle(va, vb, vc), mx, my, mz });
  }
  if (!expTris.length) return 0;

  // Pick the innermost posed vertex of the upper rim (or of the whole band if closed) in each of 16 angular bins.
  const S = 16, binR = new Float32Array(S).fill(Infinity), binPt: (Vector3 | null)[] = Array.from({ length: S }, () => null);
  const seen = new Uint8Array(topSrc.positions.length / 3), tPos = topSrc.positions, tIdx = topSrc.indices;
  const edgeCnt = new Map<number, number>();
  const vCount = seen.length;
  for (let t = 0; t < bandTris.length; t++) {
    if (!bandTris[t]) continue;
    const a = tIdx[t * 3]!, b = tIdx[t * 3 + 1]!, c = tIdx[t * 3 + 2]!;
    for (const [u, w] of [[a, b], [b, c], [c, a]] as const) {
      const key = u < w ? u * vCount + w : w * vCount + u;
      edgeCnt.set(key, (edgeCnt.get(key) ?? 0) + 1);
    }
  }
  const links = new Map<number, number[]>();
  for (const [key, cnt] of edgeCnt) {
    if (cnt !== 1) continue;
    const u = Math.floor(key / vCount), w = key % vCount;
    links.set(u, [...(links.get(u) ?? []), w]); links.set(w, [...(links.get(w) ?? []), u]);
  }
  // Of the open rims around the neck the upper one lies on the skin, the lower one hides under the shirt.
  let rim = new Set<number>(), rimHeight = -Infinity;
  const done = new Set<number>();
  for (const start of links.keys()) {
    if (done.has(start)) continue;
    const loop = new Set<number>(), stack = [start];
    const mid = new Vector3();
    for (let v = stack.pop(); v !== undefined; v = stack.pop()) {
      if (loop.has(v)) continue;
      loop.add(v); done.add(v); stack.push(...links.get(v)!);
      mid.add(rel.set(tPos[v * 3]!, tPos[v * 3 + 1]!, tPos[v * 3 + 2]!).sub(neck));
    }
    mid.divideScalar(loop.size);
    const height = mid.dot(neckAxis), aside = mid.addScaledVector(neckAxis, -height).length();
    if (loop.size >= 16 && aside < .05 * mScale && height > rimHeight) { rim = loop; rimHeight = height; }
  }
  const hasBnd = rim.size > 0;
  let cx = 0, cy = 0, cn = 0;
  for (let t = 0; t < bandTris.length; t++) {
    if (!bandTris[t]) continue;
    for (let k = 0; k < 3; k++) {
      const vi = tIdx[t * 3 + k]!; if (seen[vi]) continue; seen[vi] = 1;
      p.set(tPos[vi * 3]!, tPos[vi * 3 + 1]!, tPos[vi * 3 + 2]!); rel.subVectors(p, neck);
      cx += rel.dot(e1); cy += rel.dot(e2); cn++;
    }
  }
  if (!cn) return 0;
  cx /= cn; cy /= cn; seen.fill(0);
  for (let t = 0; t < bandTris.length; t++) {
    if (!bandTris[t]) continue;
    for (let k = 0; k < 3; k++) {
      const vi = tIdx[t * 3 + k]!; if (seen[vi] || (hasBnd && !rim.has(vi))) continue; seen[vi] = 1;
      p.set(tPos[vi * 3]!, tPos[vi * 3 + 1]!, tPos[vi * 3 + 2]!); rel.subVectors(p, neck);
      const u = rel.dot(e1) - cx, w = rel.dot(e2) - cy, r = Math.hypot(u, w);
      const ang = Math.atan2(w, u), b = Math.floor((((ang < 0 ? ang + Math.PI * 2 : ang) / (Math.PI * 2)) * S)) % S;
      if (r < binR[b]!) { binR[b] = r; binPt[b] = p.clone(); }
    }
  }
  const closest = new Vector3(), preCut2 = Math.pow(.09 * mScale, 2);
  let maxGap = 0;
  for (let b = 0; b < S; b++) {
    const pt = binPt[b]; if (!pt) continue;
    let minD2 = Infinity;
    for (const e of expTris) {
      const cd2 = (e.mx - pt.x) ** 2 + (e.my - pt.y) ** 2 + (e.mz - pt.z) ** 2;
      if (cd2 > preCut2) continue;
      e.tri.closestPointToPoint(pt, closest);
      const d2 = closest.distanceToSquared(pt);
      if (d2 < minD2) minD2 = d2;
    }
    if (Number.isFinite(minD2)) maxGap = Math.max(maxGap, (Math.sqrt(minD2) / mScale) * 1000);
  }
  return maxGap;
}
