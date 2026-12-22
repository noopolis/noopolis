// Sloped rounded collar band (18-25 mm, neck skin +2 mm to shirt +1 mm) with weight transfer and interior shirt hiding.
import { Ray, Triangle, Vector3, type BufferAttribute, type SkinnedMesh } from "three";
import {
  BAND_SHADE, blendW4, copyTriWeights, copyWeights, emitWeightedRings, medianUv, nearestIdx, type BandAppend, type W4,
} from "./person-glb-band-mesh.ts";
function smoothHarmonic(vals: readonly number[], harmonics: 1 | 2): Float32Array {
  const n = vals.length, out = new Float32Array(n);
  let a0 = 0, a1 = 0, b1 = 0, a2 = 0, b2 = 0;
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2, v = vals[k]!;
    a0 += v; a1 += v * Math.cos(th); b1 += v * Math.sin(th);
    if (harmonics === 2) { a2 += v * Math.cos(2 * th); b2 += v * Math.sin(2 * th); }
  }
  a0 /= n; a1 = (2 * a1) / n; b1 = (2 * b1) / n; a2 = (2 * a2) / n; b2 = (2 * b2) / n;
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2;
    out[k] = a0 + a1 * Math.cos(th) + b1 * Math.sin(th) + (harmonics === 2 ? a2 * Math.cos(2 * th) + b2 * Math.sin(2 * th) : 0);
  }
  return out;
}

function rayTris(orig: Vector3, dir: Vector3, verts: readonly Vector3[], tris: readonly [number, number, number][], minT: number, maxT: number, pick: "min" | "max" = "min"): number | null {
  const ray = new Ray(orig, dir), hit = new Vector3();
  let best = pick === "min" ? Infinity : -Infinity;
  for (const [a, b, c] of tris) {
    if (!ray.intersectTriangle(verts[a]!, verts[b]!, verts[c]!, false, hit)) continue;
    const t = hit.distanceTo(orig);
    if (t > minT && t <= maxT) best = pick === "min" ? Math.min(best, t) : Math.max(best, t);
  }
  return Number.isFinite(best) && best > 0 ? best : null;
}

function fillCyclic(arr: Float32Array, isValid: (v: number) => boolean, fallback: number): void {
  const n = arr.length;
  for (let k = 0; k < n; k++) {
    if (isValid(arr[k]!)) continue;
    let l = 1, r = 1;
    while (l < n && !isValid(arr[(k - l + n) % n]!)) l++;
    while (r < n && !isValid(arr[(k + r) % n]!)) r++;
    arr[k] = l < n && r < n ? (arr[(k - l + n) % n]! * r + arr[(k + r) % n]! * l) / (l + r) : fallback;
  }
}

/** Open shirt edge at the neck after the drop: every rim loop that touches a tucked vertex, also where a tear hangs low. */
function openRim(
  idx: BufferAttribute, verts: readonly Vector3[], drop: ReadonlySet<number>, pool: readonly number[], tuckV: Uint8Array,
): number[] {
  const key = (i: number): string => { const p = verts[i]!; return `${Math.round(p.x * 5e3)},${Math.round(p.y * 5e3)},${Math.round(p.z * 5e3)}`; };
  const byKey = new Map<string, number[]>();
  for (const i of pool) { const k = key(i), l = byKey.get(k); if (l) l.push(i); else byKey.set(k, [i]); }
  const edges = new Map<string, [string, string, number]>();
  for (let t = 0; t < idx.count; t += 3) {
    if (drop.has(t / 3)) continue;
    const ks = [key(idx.getX(t)), key(idx.getX(t + 1)), key(idx.getX(t + 2))];
    if (ks[0] === ks[1] || ks[1] === ks[2] || ks[2] === ks[0]) continue;
    for (let e = 0; e < 3; e++) {
      const a = ks[e]!, b = ks[(e + 1) % 3]!, id = a < b ? `${a}|${b}` : `${b}|${a}`, hit = edges.get(id);
      if (hit) hit[2]++; else edges.set(id, [a, b, 1]);
    }
  }
  const next = new Map<string, string[]>();
  for (const [a, b, n] of edges.values()) {
    if (n !== 1 || !byKey.has(a) || !byKey.has(b)) continue;
    next.set(a, [...(next.get(a) ?? []), b]); next.set(b, [...(next.get(b) ?? []), a]);
  }
  const seen = new Set<string>(), queue = [...next.keys()].filter((k) => byKey.get(k)!.some((i) => tuckV[i]));
  for (let k = queue.pop(); k !== undefined; k = queue.pop()) {
    if (seen.has(k)) continue;
    seen.add(k); queue.push(...next.get(k)!);
  }
  return [...seen].flatMap((k) => byKey.get(k)!);
}

/** Build a sloped rounded collar band from neck skin +2 mm to shirt +1 mm and hide all interior shirt triangles. */
export function buildCollarBand(
  garment: SkinnedMesh, exposed: SkinnedMesh, gVerts: Vector3[], expVerts: readonly Vector3[],
  buf: BandAppend, tucked: Map<number, Vector3>, dropTris: Set<number>, tuckedW: Map<number, W4>,
): Vector3[] {
  const bones = garment.skeleton.bones;
  const neckBone = bones.find((b) => b.name === "neck01") ?? bones.find((b) => b.name === "head");
  const headBone = bones.find((b) => b.name === "head");
  if (!neckBone) return [];
  const neck = neckBone.getWorldPosition(new Vector3());
  const head = headBone ? headBone.getWorldPosition(new Vector3()) : neck.clone().add(new Vector3(0, .10, 0));
  const sc = Math.max(.55, Math.min(1.15, neck.distanceTo(head) / .105));

  // Estimate neck-skin centerline (cx(y), cz(y)) directly from Exposed neck cylinder vertices.
  const neckExpIdx: number[] = [];
  let hiX = 0, hiZ = 0, hiN = 0, loX = 0, loZ = 0, loN = 0;
  for (let i = 0; i < expVerts.length; i++) {
    const p = expVerts[i]!, r = Math.hypot(p.x - neck.x, p.z - neck.z);
    if (r > .14 * sc || p.y < neck.y - .12 * sc || p.y > neck.y + .06 * sc) continue;
    neckExpIdx.push(i);
    if (r < .092 * sc && p.y >= neck.y && p.y <= neck.y + .040 * sc) { hiX += p.x; hiZ += p.z; hiN++; }
    if (r < .098 * sc && p.y >= neck.y - .035 * sc && p.y < neck.y) { loX += p.x; loZ += p.z; loN++; }
  }
  if (hiN < 4 && loN < 4) return [];
  const cxH = hiN >= 4 ? hiX / hiN : loX / loN, czH = hiN >= 4 ? hiZ / hiN : loZ / loN;
  const cxL = loN >= 4 ? loX / loN : cxH, czL = loN >= 4 ? loZ / loN : czH;
  const yH = neck.y + .020 * sc, yL = neck.y - .018 * sc;
  const centerAtY = (y: number): [number, number] => {
    const t = Math.max(-.5, Math.min(1.1, (y - yL) / Math.max(1e-4, yH - yL)));
    return [cxL + (cxH - cxL) * t, czL + (czH - czL) * t];
  };
  const [ncx, ncz] = centerAtY(neck.y);

  const collectTris = (m: SkinnedMesh, vs: readonly Vector3[], rMax: number, yMin: number, yMax: number) => {
    const idx = m.geometry.index, out: [number, number, number][] = [];
    if (!idx) return out;
    for (let t = 0; t < idx.count; t += 3) {
      const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
      if (a === b || b === c || c === a) continue;
      const va = vs[a]!, vb = vs[b]!, vc = vs[c]!;
      const my = (va.y + vb.y + vc.y) / 3, mr = Math.hypot((va.x + vb.x + vc.x) / 3 - ncx, (va.z + vb.z + vc.z) / 3 - ncz);
      if (mr < rMax && my > yMin && my < yMax) out.push([a, b, c]);
    }
    return out;
  };
  const expTris = collectTris(exposed, expVerts, .16 * sc, neck.y - .15 * sc, neck.y + .06 * sc);
  const topTris = collectTris(garment, gVerts, .20 * sc, neck.y - .18 * sc, neck.y + .06 * sc);
  if (!expTris.length || !topTris.length) return [];

  const S = 32;
  const binOf = (x: number, z: number, cx = ncx, cz = ncz): number => {
    const a = Math.atan2(-(z - cz), x - cx);
    return Math.floor((((a < 0 ? a + Math.PI * 2 : a) / (Math.PI * 2)) * S)) % S;
  };
  const topMaxY = new Float32Array(S).fill(-Infinity);
  const collarVerts: number[] = [];
  for (let i = 0; i < gVerts.length; i++) {
    const p = gVerts[i]!, r = Math.hypot(p.x - ncx, p.z - ncz);
    if (r < .16 * sc && p.y > neck.y - .16 * sc && p.y < neck.y + .068 * sc) {
      collarVerts.push(i);
      if (r < .105 * sc) { const b = binOf(p.x, p.z); if (p.y > topMaxY[b]!) topMaxY[b] = p.y; }
    }
  }
  const validY = [...topMaxY].filter((y) => y > -Infinity);
  if (validY.length < 6) return [];
  const medY = validY.slice().sort((a, b) => a - b)[validY.length >> 1]!;
  fillCyclic(topMaxY, (y) => y > -1e6, medY);

  // Smooth sloped inner neckline (higher at back/sides, lower in front), raised where needed to sit on real Exposed skin.
  const y1 = smoothHarmonic([...topMaxY], 1), y2 = smoothHarmonic([...topMaxY], 2);
  const yEnv = smoothHarmonic(Array.from({ length: S }, (_, k) => Math.max(y1[k]!, y2[k]!)), 2);
  const yIn = new Float32Array(S), rSkinRaw = new Float32Array(S);
  const orig = new Vector3(), dir = new Vector3();
  const neckTris = expTris.map(([a, b, c]) => new Triangle(expVerts[a]!, expVerts[b]!, expVerts[c]!));
  for (let k = 0; k < S; k++) {
    const th = ((k + .5) / S) * Math.PI * 2, sinT = Math.sin(th), cx = Math.cos(th), cz = -Math.sin(th);
    const maxY = neck.y + (.026 + .008 * sinT) * sc;
    let y = Math.min(maxY, yEnv[k]! + .006 * sc);
    let rHit: number | null = null;
    for (let step = 0; step <= 14; step++) {
      const yTry = y + step * .003 * sc;
      if (yTry > neck.y + .042 * sc) break;
      const [ox, oz] = centerAtY(yTry);
      orig.set(ox, yTry, oz); dir.set(cx, 0, cz);
      const h = rayTris(orig, dir, expVerts, expTris, .022 * sc, .098 * sc, "max");
      if (h !== null) { y = step === 0 ? yTry : yTry + .003 * sc; rHit = h; break; }
    }
    yIn[k] = y;
    rSkinRaw[k] = rHit ?? 0;
  }
  const yInSm = smoothHarmonic([...yIn], 2);
  for (let k = 0; k < S; k++) yIn[k] = Math.max(yIn[k]!, yInSm[k]!);
  for (let k = 0; k < S; k++) {
    const th = ((k + .5) / S) * Math.PI * 2, cx = Math.cos(th), cz = -Math.sin(th);
    const [ox, oz] = centerAtY(yIn[k]!);
    orig.set(ox, yIn[k]!, oz); dir.set(cx, 0, cz);
    rSkinRaw[k] = rayTris(orig, dir, expVerts, expTris, .022 * sc, .098 * sc, "max") ?? rSkinRaw[k]!;
  }
  const goodSkin = [...rSkinRaw].filter((r) => r > .022 * sc);
  const fbSkin = goodSkin.length ? goodSkin.reduce((a, b) => a + b, 0) / goodSkin.length : .055 * sc;
  fillCyclic(rSkinRaw, (r) => r > .022 * sc, fbSkin);
  const rSkinSmooth = smoothHarmonic([...rSkinRaw], 2);

  const bandW = .022 * sc;
  const rInArr = new Float32Array(S), rOutArr = new Float32Array(S), yOutArr = new Float32Array(S);
  for (let k = 0; k < S; k++) {
    const th = ((k + .5) / S) * Math.PI * 2, cx = Math.cos(th), cz = -Math.sin(th);
    const rI = Math.max(rSkinRaw[k]! + .0016, Math.min(rSkinRaw[k]! + .0024, rSkinSmooth[k]! + .0020));
    rInArr[k] = rI;
    const [ox, oz] = centerAtY(yIn[k]!);
    // Probe solid shirt surface ~20 mm down-and-out along the neck-to-shoulder slope (stays flush on vertical back/chest).
    orig.set(ox + cx * (rI + bandW * .70), yIn[k]! + .020 * sc, oz + cz * (rI + bandW * .70));
    dir.set(-cx * .65, -.76, -cz * .65).normalize();
    const hitT = rayTris(orig, dir, gVerts, topTris, .004, .085 * sc, "min");
    if (hitT !== null) {
      const hx = orig.x + dir.x * hitT, hy = orig.y + dir.y * hitT, hz = orig.z + dir.z * hitT;
      const [bx, bz] = centerAtY(hy);
      rOutArr[k] = Math.max(rI + .001, Math.hypot(hx - bx, hz - bz) + .0012);
      yOutArr[k] = Math.min(yIn[k]! - .008 * sc, hy);
    } else {
      const hy = yIn[k]! - bandW * .85;
      const [bx, bz] = centerAtY(hy);
      orig.set(bx, hy, bz); dir.set(cx, 0, cz);
      const hr = rayTris(orig, dir, gVerts, topTris, .025 * sc, .14 * sc, "max");
      rOutArr[k] = hr !== null ? hr + .0012 : rI + .005 * sc;
      yOutArr[k] = hy;
    }
  }
  const rOutSmooth = smoothHarmonic([...rOutArr], 2), yOutSmooth = smoothHarmonic([...yOutArr], 2);

  const pIn: Vector3[] = [], pOut: Vector3[] = [], wIn: W4[] = [], wOut: W4[] = [];
  const shirtPool = collarVerts.filter((i) => gVerts[i]!.y <= yOutSmooth[binOf(gVerts[i]!.x, gVerts[i]!.z)]! + .004 * sc);
  const wPool = shirtPool.length >= 8 ? shirtPool : collarVerts;
  const cp = new Vector3(), bestCp = new Vector3();
  const cpArr: Vector3[] = [], cpTri: number[] = [];
  for (let k = 0; k < S; k++) {
    const th = ((k + .5) / S) * Math.PI * 2, cx = Math.cos(th), cz = -Math.sin(th);
    const [ix, iz] = centerAtY(yIn[k]!);
    const pi = new Vector3(ix + cx * rInArr[k]!, yIn[k]!, iz + cz * rInArr[k]!);
    let minD2 = Infinity, bestT = 0;
    for (let ti = 0; ti < neckTris.length; ti++) {
      neckTris[ti]!.closestPointToPoint(pi, cp);
      const d2 = cp.distanceToSquared(pi);
      if (d2 < minD2) { minD2 = d2; bestCp.copy(cp); bestT = ti; }
    }
    cpArr.push(bestCp.clone());
    cpTri.push(bestT);
    const [bx, bz] = centerAtY(bestCp.y);
    const rx = bestCp.x - bx, rz = bestCp.z - bz, rLen = Math.hypot(rx, rz);
    const ux = rLen > 1e-4 ? rx / rLen : cx, uz = rLen > 1e-4 ? rz / rLen : cz;
    pi.set(bestCp.x + ux * .0018, bestCp.y, bestCp.z + uz * .0018);
    pIn.push(pi);
  }
  // Smooth inner-edge Y gently while keeping each vertex within 0.8 mm of its closest Exposed skin point.
  const ySnapSm = smoothHarmonic(pIn.map((p) => p.y), 2);
  for (let k = 0; k < S; k++) {
    const pi = pIn[k]!, c = cpArr[k]!;
    pi.y = Math.max(c.y - .0008, Math.min(c.y + .0008, ySnapSm[k]!));
    const th = ((k + .5) / S) * Math.PI * 2, cx = Math.cos(th), cz = -Math.sin(th);
    const [ox, oz] = centerAtY(yOutSmooth[k]!);
    const rO = Math.max(rInArr[k]! + .001, rOutSmooth[k]!);
    let po = new Vector3(ox + cx * rO, yOutSmooth[k]!, oz + cz * rO);
    const dv = po.clone().sub(pi), len = dv.length();
    if (len < .019 * sc) po = pi.clone().addScaledVector(dv.normalize(), .019 * sc);
    else if (len > .025 * sc) po = pi.clone().addScaledVector(dv.normalize(), .025 * sc);
    const [px, pz] = centerAtY(po.y);
    orig.set(px, po.y, pz); dir.set(cx, 0, cz);
    const rShirtHere = rayTris(orig, dir, gVerts, topTris, .025 * sc, .14 * sc, "max");
    if (rShirtHere !== null) {
      const wantR = rShirtHere + .0012;
      po.x = px + cx * wantR; po.z = pz + cz * wantR;
    }
    pOut.push(po);
    wIn.push(copyTriWeights(exposed, expTris[cpTri[k]!]!, c, expVerts, bones));
    wOut.push(copyWeights(garment, nearestIdx(po, gVerts, wPool), bones));
  }

  // Hide every shirt triangle strictly inside the band toward the neck and overlap border vertices cleanly under the band.
  const insideV = new Uint8Array(gVerts.length), tuckV = new Uint8Array(gVerts.length);
  for (const i of collarVerts) {
    const p = gVerts[i]!, b = binOf(p.x, p.z), pi = pIn[b]!, po = pOut[b]!;
    const [ox, oz] = centerAtY(p.y);
    const r = Math.hypot(p.x - ox, p.z - oz), rO = Math.hypot(po.x - ox, po.z - oz);
    if (r < rO + .006 * sc && p.y > po.y - .001 * sc) { insideV[i] = 1; tuckV[i] = 1; }
    else if ((r < rO + .030 * sc && p.y > pi.y + .001 * sc) || (r < rO + .022 * sc && p.y > po.y - .005 * sc)) tuckV[i] = 1;
  }
  const idx0 = garment.geometry.index!;
  for (let t = 0; t < idx0.count; t += 3) {
    const a = idx0.getX(t), b = idx0.getX(t + 1), c = idx0.getX(t + 2);
    if (a === b || b === c || c === a) continue;
    if (insideV[a] && insideV[b] && insideV[c]) dropTris.add(t / 3);
  }
  for (const i of openRim(idx0, gVerts, dropTris, collarVerts, tuckV)) tuckV[i] = 1;
  for (const i of collarVerts) {
    if (!tuckV[i]) continue;
    const p = gVerts[i]!, b = binOf(p.x, p.z), pi = pIn[b]!, po = pOut[b]!;
    const th = ((b + .5) / S) * Math.PI * 2, rad = new Vector3(Math.cos(th), 0, -Math.sin(th));
    const tang = new Vector3(-Math.sin(th), 0, -Math.cos(th));
    const nOut = new Vector3().crossVectors(tang, po.clone().sub(pi)).normalize();
    if (nOut.dot(rad) + nOut.y < 0) nOut.negate();
    // Anchor border shirt vertex underneath the opaque middle of the band while staying >= 4.2 mm outside Exposed skin.
    const wideCollar = insideV[i] && Math.hypot(po.x - pi.x, po.z - pi.z) > .048 * sc;
    const target = po.clone().lerp(pi, .23).addScaledVector(nOut, -(wideCollar ? .0066 : .0054) * sc);
    const [tx, tz] = centerAtY(target.y);
    orig.set(tx, target.y, tz); dir.set(target.x - tx, 0, target.z - tz);
    const curRT = dir.length();
    if (curRT > 1e-4) {
      dir.divideScalar(curRT);
      const skT = rayTris(orig, dir, expVerts, expTris, .020 * sc, .14 * sc, "max");
      if (skT !== null && curRT < skT + .0042) { target.x = tx + dir.x * (skT + .0042); target.z = tz + dir.z * (skT + .0042); }
    }
    gVerts[i] = target; tucked.set(i, target); tuckedW.set(i, blendW4(wIn[b]!, wOut[b]!, .77));
  }

  // Emit smooth rounded cross-section (outward-facing: pOut -> pIn) with inner edge locked at neck skin +1.8 mm;
  // the last three rings close the outer edge down through the tucked shirt rim.
  const profile: readonly [number, number, number][] = [
    [0, 0, 0], [.16, .0024, 0], [.44, .0048, .32], [.74, .0042, .72], [.95, .0018, .96], [1, -.0006, 1], [.99, -.0075, .97], [.77, -.0072, .77], [.74, -.0200, .77],
  ];
  const rings: Vector3[][] = profile.map(() => []), wRows: W4[][] = profile.map(() => []);
  const probeO = new Vector3();
  const shirtTris = topTris.filter(([a, b, c]) => !(insideV[a] && insideV[b] && insideV[c]));
  for (let k = 0; k < S; k++) {
    const th = ((k + .5) / S) * Math.PI * 2, cx = Math.cos(th), cz = -Math.sin(th);
    const rad = new Vector3(cx, 0, cz), tang = new Vector3(-Math.sin(th), 0, -Math.cos(th));
    const pi = pIn[k]!, po = pOut[k]!, span = po.clone().sub(pi);
    const nOut = new Vector3().crossVectors(tang, span).normalize();
    if (nOut.dot(rad) + nOut.y < 0) nOut.negate();
    // The tuck lets the coarse shirt sink a little beside the band: lay the outer edge back on it.
    probeO.copy(po).addScaledVector(nOut, .003 * sc); dir.copy(nOut).negate();
    const sink = rayTris(probeO, dir, gVerts, shirtTris, 1e-4, .022 * sc, "min");
    if (sink !== null) po.addScaledVector(nOut, .003 * sc - sink - .0008);
    for (let r = 0; r < profile.length; r++) {
      const [u, h, wa] = profile[r]!;
      const pt = pi.clone().lerp(po, u).addScaledVector(nOut, h * sc);
      if (r >= 2 && r <= 4) {
        const [bx, bz] = centerAtY(pt.y);
        orig.set(bx, pt.y, bz); dir.set(cx, 0, cz);
        const curR = Math.hypot(pt.x - bx, pt.z - bz);
        const skHere = rayTris(orig, dir, expVerts, expTris, .025 * sc, .095 * sc, "max");
        if (skHere !== null && curR < skHere + .0024) {
          pt.x = bx + cx * (skHere + .0024); pt.z = bz + cz * (skHere + .0024);
        }
      }
      if (r >= 1 && r <= 4) {
        const back = .020 * sc;
        probeO.copy(pt).addScaledVector(nOut, -back);
        const hitT = rayTris(probeO, nOut, gVerts, topTris, .002, back + .012 * sc, "min");
        if (hitT !== null) {
          const push = hitT - back + .0018;
          if (push > 0) pt.addScaledVector(nOut, Math.min(.006 * sc, push));
        }
      }
      rings[r]!.push(pt);
      wRows[r]!.push(blendW4(wIn[k]!, wOut[k]!, wa));
    }
  }
  rings.reverse(); wRows.reverse();
  emitWeightedRings(buf, rings, wRows, medianUv(garment.geometry, wPool), garment.matrixWorld.clone().invert(), BAND_SHADE, false);
  return pIn;
}
