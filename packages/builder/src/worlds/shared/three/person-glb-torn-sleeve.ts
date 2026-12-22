// Rebuilds the forearm of a torn long sleeve: cuts the garment cleanly above the elbow and continues the cut edge itself
// (same points, same weights) down to a cuff at the wrist. Sleeves that already cover the arm are left as they are.
import { Quaternion, Vector3, type BufferAttribute, type SkinnedMesh } from "three";
import { BAND_SHADE, averageWeights, blendW4, boneIdxOf, copyWeights, emitWeightedRings, medianUv, type BandAppend, type W4 } from "./person-glb-band-mesh.ts";
import { rayCaster, type CastRay, type Tri } from "./person-glb-raycast.ts";

interface Arm { ua: Vector3; lr: Vector3; d0: Vector3; d1: Vector3; len0: number; len1: number; e1: Vector3; e2: Vector3; turn: Quaternion }

const RAYS = 24;
const smooth = (t: number): number => { const x = Math.max(0, Math.min(1, t)); return x * x * (3 - 2 * x); };

/** Centre and turned radial frame of the arm at arc length `s` from the shoulder; the axis bends softly at the elbow. */
function armFrame(arm: Arm, s: number): { at: Vector3; turn: Quaternion } {
  const at = s <= arm.len0 ? arm.ua.clone().addScaledVector(arm.d0, s) : arm.lr.clone().addScaledVector(arm.d1, s - arm.len0);
  return { at, turn: new Quaternion().slerp(arm.turn, smooth((s - arm.len0 + .04) / .08)) };
}

const radial = (arm: Arm, turn: Quaternion, th: number): Vector3 =>
  arm.e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(arm.e2, Math.sin(th)).applyQuaternion(turn);

/** Outermost hit of the arm's triangles in each direction at `s` (0 where nothing is hit). */
function radii(arm: Arm, s: number, angles: readonly number[], cast: CastRay): number[] {
  const { at, turn } = armFrame(arm, s);
  return angles.map((th) => {
    let far = 0;
    cast(at, radial(arm, turn, th), .13, (r) => { if (r > far) far = r; });
    return far;
  });
}

function armTriangles(mesh: SkinnedMesh, side: "L" | "R"): Tri[] {
  const re = new RegExp(`^(upperarm|lowerarm|twist|wrist).*${side}$`, "i"), on = mesh.skeleton.bones.map((b) => re.test(b.name));
  const si = mesh.geometry.getAttribute("skinIndex") as BufferAttribute, sw = mesh.geometry.getAttribute("skinWeight") as BufferAttribute;
  const idx = mesh.geometry.index!, out: Tri[] = [];
  const isArm = (i: number): boolean => {
    let w = 0;
    for (let j = 0; j < 4; j++) if (on[si.getComponent(i, j)]) w += sw.getComponent(i, j);
    return w >= .5;
  };
  for (let t = 0; t < idx.count; t += 3) {
    const a = idx.getX(t), b = idx.getX(t + 1), c = idx.getX(t + 2);
    if (a !== b && b !== c && c !== a && isArm(a) && isArm(b) && isArm(c)) out.push([a, b, c]);
  }
  return out;
}

/** Arc length where the last round slice above the elbow lies, when the sleeve frays out along the forearm. */
function tornFrom(arm: Arm, cast: CastRay): number | null {
  const angles = Array.from({ length: RAYS }, (_, k) => (k / RAYS) * Math.PI * 2);
  let clean = 0, frayed = 0;
  for (let k = 0; k <= 8; k++) {
    const hits = radii(arm, arm.len0 + arm.len1 * (.2 + k * .075), angles, cast).filter((r) => r > 0).length;
    if (hits > 0 && hits < RAYS * .8) frayed++;
  }
  if (frayed < 3) return null;
  for (let t = .5; t <= .9; t += .05) {
    const rs = radii(arm, arm.len0 * t, angles, cast).sort((a, b) => a - b);
    if (rs[0]! < rs[RAYS >> 1]! * .8) break;
    clean = arm.len0 * t;
  }
  return clean || null;
}

/** Cuts the arm triangles at `cut`, keeps the shoulder part and returns the new edge ordered around the arm. */
function cutSleeve(
  garment: SkinnedMesh, arm: Arm, cut: number, verts: readonly Vector3[], tris: readonly Tri[], triIds: ReadonlyMap<Tri, number>,
  buf: BandAppend, drop: Set<number>, inv: SkinnedMesh["matrixWorld"],
): { p: Vector3; w: W4; th: number; r: number }[] {
  const uv = garment.geometry.getAttribute("uv") as BufferAttribute | undefined, bones = garment.skeleton.bones;
  const height = (i: number): number => verts[i]!.clone().sub(arm.ua).dot(arm.d0) - cut;
  const edge = new Map<string, { p: Vector3; w: W4 }>(), made = new Map<string, number>(), local = new Vector3();
  const split = (a: number, b: number): number => {
    const id = a < b ? `${a}|${b}` : `${b}|${a}`, had = made.get(id);
    if (had !== undefined) return had;
    const [lo, hi] = a < b ? [a, b] : [b, a], t = height(lo) / (height(lo) - height(hi));
    const p = verts[lo]!.clone().lerp(verts[hi]!, t), w = blendW4(copyWeights(garment, lo, bones), copyWeights(garment, hi, bones), t);
    const at = buf.baseVert + buf.pos.length / 3;
    local.copy(p).applyMatrix4(inv);
    buf.pos.push(local.x, local.y, local.z); buf.col.push(1, 1, 1);
    buf.uv.push(uv ? uv.getX(lo) + (uv.getX(hi) - uv.getX(lo)) * t : .5, uv ? uv.getY(lo) + (uv.getY(hi) - uv.getY(lo)) * t : .5);
    buf.si.push(w[0], w[1], w[2], w[3]); buf.sw.push(w[4], w[5], w[6], w[7]);
    edge.set(`${Math.round(p.x * 5e3)},${Math.round(p.y * 5e3)},${Math.round(p.z * 5e3)}`, { p, w });
    made.set(id, at);
    return at;
  };
  for (const tri of tris) {
    const above = tri.map((i) => height(i) <= 0), kept = above.filter(Boolean).length;
    if (kept === 3) continue;
    drop.add(triIds.get(tri)!);
    if (!kept) continue;
    const ring: number[] = [];
    for (let e = 0; e < 3; e++) {
      const a = tri[e]!, b = tri[(e + 1) % 3]!;
      if (above[e]) ring.push(a);
      if (above[e] !== above[(e + 1) % 3]) ring.push(split(a, b));
    }
    for (let k = 1; k + 1 < ring.length; k++) buf.idx.push(ring[0]!, ring[k]!, ring[k + 1]!);
  }
  const { at } = armFrame(arm, cut), rel = new Vector3();
  return [...edge.values()].map(({ p, w }) => {
    rel.copy(p).sub(at);
    const x = rel.dot(arm.e1), y = rel.dot(arm.e2);
    return { p, w, th: Math.atan2(y, x), r: Math.hypot(x, y) };
  }).sort((a, b) => a.th - b.th);
}

/** A smooth closed rim (mean and three waves) through the radii `r`, moved out just enough to clear all of them. */
function evenRim(angles: readonly number[], r: readonly number[]): number[] {
  const n = angles.length, gap = angles.map((_, k) => (angles[(k + 1) % n]! - angles[(k + n - 1) % n]! + Math.PI * 4) % (Math.PI * 2) / 2);
  const share = gap.map((g, k) => (r[k]! > 0 ? g : 0)), whole = share.reduce((a, b) => a + b, 0);
  const wave = (f: (th: number) => number): number => share.reduce((sum, g, k) => sum + g * r[k]! * f(angles[k]!), 0) / whole;
  const waves = [1, 2, 3].map((m) => [m, 2 * wave((th) => Math.cos(m * th)), 2 * wave((th) => Math.sin(m * th))] as const), mid = wave(() => 1);
  const even = angles.map((th) => waves.reduce((sum, [m, c, s]) => sum + c * Math.cos(m * th) + s * Math.sin(m * th), mid));
  const lift = Math.max(0, ...even.map((v, k) => r[k]! - v));
  return even.map((v) => v + lift);
}

/** Rebuilds each torn forearm sleeve of `garment` over the arm of `exposed`; does nothing on whole or short sleeves. */
export function rebuildTornSleeves(
  garment: SkinnedMesh, exposed: SkinnedMesh, gVerts: readonly Vector3[], expVerts: readonly Vector3[], buf: BandAppend, drop: Set<number>,
): void {
  const bones = garment.skeleton.bones, at = new Map(bones.map((b) => [b.name.replace(".", ""), b.getWorldPosition(new Vector3())]));
  const idx = garment.geometry.index!, idOf = new Map<string, number>(), inv = garment.matrixWorld.clone().invert();
  for (let t = 0; t < idx.count; t += 3) idOf.set(`${idx.getX(t)},${idx.getX(t + 1)},${idx.getX(t + 2)}`, t / 3);
  for (const side of ["L", "R"] as const) {
    const ua = at.get("upperarm" + side), lr = at.get("lowerarm" + side), wr = at.get("wrist" + side);
    if (!ua || !lr || !wr) continue;
    const d0 = lr.clone().sub(ua), len0 = d0.length(), d1 = wr.clone().sub(lr), len1 = d1.length();
    if (len0 < .05 || len1 < .05) continue;
    d0.divideScalar(len0); d1.divideScalar(len1);
    const e1 = new Vector3(0, 0, 1).cross(d0).normalize(), e2 = d0.clone().cross(e1);
    const arm: Arm = { ua, lr, d0, d1, len0, len1, e1, e2, turn: new Quaternion().setFromUnitVectors(d0, d1) };
    const tris = armTriangles(garment, side), cut = tornFrom(arm, rayCaster(gVerts, tris));
    if (cut === null) continue;
    const edge = cutSleeve(garment, arm, cut, gVerts, tris, new Map(tris.map((t) => [t, idOf.get(t.join())!])), buf, drop, inv);
    if (edge.length < 8) continue;

    const angles = edge.map((e) => e.th), skin = rayCaster(expVerts, armTriangles(exposed, side)), end = len0 + len1 * .925, cuff = end - .024;
    const steps = Math.max(4, Math.ceil((cuff - cut) / .026)), rows: { s: number; limb: number[]; hits: number }[] = [];
    for (let k = 1; k <= steps; k++) {
      const s = cut + ((cuff - cut) * k) / steps, limb = radii(arm, s, angles, skin);
      rows.push({ s, limb, hits: limb.filter((r) => r > 0).length / limb.length });
    }
    const tip = radii(arm, end, angles, skin), full = rows.find((r) => r.hits > .95);
    if (!full || tip.some((r) => r <= 0)) continue;
    const soften = (r: readonly number[]): number[] => evenRim(angles, r);
    const ease = Math.min(.003, .12 * tip.reduce((a, b) => a + b, 0) / tip.length);
    const loose = soften(full.limb).map((r) => r + ease);

    const lower = boneIdxOf(bones, ["lowerarm." + side]), foreW: W4 = [lower, 0, 0, 0, 1, 0, 0, 0];
    const limbW = (s: number): W4 => averageWeights(exposed, expVerts, bones, side,
      (p) => p.distanceTo(armFrame(arm, s).at) < .05 && Math.abs(p.clone().sub(armFrame(arm, s).at).dot(d1)) < .014) ?? foreW;
    const ring = (s: number, r: readonly number[]): Vector3[] => {
      const f = armFrame(arm, s);
      return angles.map((th, k) => f.at.clone().addScaledVector(radial(arm, f.turn, th), r[k]!));
    };
    const rings = [edge.map((e) => e.p)], weights = [edge.map((e) => e.w)];
    let last = edge.map((e) => e.r);
    for (const row of rows) {
      const u = smooth((row.s - cut) / Math.max(.01, full.s - cut)), below = row.s >= full.s ? soften(row.limb) : row.limb;
      last = edge.map((e, k) => row.s >= full.s ? below[k]! + ease : Math.max(e.r + (loose[k]! - e.r) * u, below[k]! > 0 ? below[k]! + ease : 0));
      const bend = smooth((row.s - cut) / (len0 + .05 - cut)), w = row.s > len0 + .05 ? limbW(row.s) : foreW;
      rings.push(ring(row.s, last)); weights.push(edge.map((e) => blendW4(e.w, w, bend)));
    }
    const nearUv = tris.flat().filter((i) => Math.abs(gVerts[i]!.clone().sub(ua).dot(d0) - cut) < .05);
    const uv = medianUv(garment.geometry, nearUv);
    emitWeightedRings(buf, rings, weights, uv, inv, 1, false);
    const rim = soften(tip), wEnd = edge.map(() => limbW(end)), wCuff = weights[weights.length - 1]!, lift = .0012;
    emitWeightedRings(buf, [
      ring(cuff, last), ring(cuff + .0015, last.map((r) => r + lift)), ring(end - .002, rim.map((r) => r + ease + lift)),
      ring(end, rim.map((r) => r + ease)), ring(end - .001, rim.map((r) => r + ease - .0025)), ring(end - .016, rim.map((r) => r + .001)),
    ], [wCuff, wCuff, wEnd, wEnd, wEnd, wEnd], uv, inv, BAND_SHADE, false);
  }
}
