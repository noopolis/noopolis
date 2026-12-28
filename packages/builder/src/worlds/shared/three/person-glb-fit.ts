// Runtime clothing fit for noopolis.person-glb.v1 characters at rest pose:
// 1. Cleans sleeve weights, adds a collar band and rebuilds torn sleeves.
// 2. Deletes covered body (Exposed) triangles via bone-radial raycasts plus >2 cm deep interior bounds (sleeves,
//    collar, trousers, shoes), and tucks rim vertices strictly inside cloth.
// 3. Gently tucks covered inner shirt (top) vertices inside a visible jacket while keeping the open front chest intact.
import { BufferAttribute, BufferGeometry, Matrix4, SkinnedMesh, Triangle, Vector3, type Object3D } from "three";
import { addCollarAndCuffBands } from "./person-glb-bands.ts";
import { rayCaster, type CastRay } from "./person-glb-raycast.ts";
import { cleanSleeveWeights, cloneGeo, fixSleeveNormals, removeTriangles } from "./person-glb-sleeve-fit.ts";

export const garmentRe = /^(top|jacket|trousers|shoes|coat|skirt|dress)$/i;
const keepSkinBoneRe = /^(head|eye|hair|finger)/;
const wristBoneRe = /^(wrist|finger)/;

interface ClothMeshData { mesh: SkinnedMesh; verts: Vector3[]; cast: CastRay; regions: Uint8Array; min: Vector3; max: Vector3 }
// `cuff`: how far the cloth reaches along the arm, by direction around the forearm.
interface ArmReach { ua: Vector3; lr: Vector3; len0: number; d0: Vector3; d1: Vector3; maxS: number; cuff: Float32Array }
interface InteriorBounds {
  armL?: ArmReach | undefined;
  armR?: ArmReach | undefined;
  neck: Vector3;
  collarBins: Float32Array;
  trouserHemY: number;
  shoeTopY: number;
}

// Body-region bitmask: 1=torso, 2=armL, 4=armR, 8=legL, 16=legR (clavicles match both torso and adjacent arm).
function boneMask(bn: string): number {
  if (/^clavicle.*L$/i.test(bn)) return 3;
  if (/^clavicle.*R$/i.test(bn)) return 5;
  if (/^(upperarm|lowerarm|twist|wrist|finger).*L$/i.test(bn)) return 2;
  if (/^(upperarm|lowerarm|twist|wrist|finger).*R$/i.test(bn)) return 4;
  if (/^(thigh|shin|foot).*L$/i.test(bn)) return 8;
  if (/^(thigh|shin|foot).*R$/i.test(bn)) return 16;
  return 1;
}

function buildClothData(mesh: SkinnedMesh): ClothMeshData {
  const sp = mesh.geometry.getAttribute("position"), idx = mesh.geometry.index;
  const si = mesh.geometry.getAttribute("skinIndex"), sw = mesh.geometry.getAttribute("skinWeight");
  const bones = mesh.skeleton.bones.map((b) => b.name), verts: Vector3[] = [], v = new Vector3(), vMask = new Uint8Array(sp.count);
  const min = new Vector3(Infinity, Infinity, Infinity), max = new Vector3(-Infinity, -Infinity, -Infinity);
  for (let i = 0; i < sp.count; i++) {
    mesh.getVertexPosition(i, v).applyMatrix4(mesh.matrixWorld);
    verts.push(v.clone()); min.min(v); max.max(v);
    let m = 0;
    for (let j = 0; j < 4; j++) if (sw.getComponent(i, j) > .1) m |= boneMask(bones[si.getComponent(i, j)] ?? "");
    vMask[i] = m || 1;
  }
  const count = idx ? idx.count : sp.count, tris: [number, number, number][] = [], regions = new Uint8Array(count / 3);
  for (let t = 0; t < count; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    tris.push([a, b, c]); regions[t / 3] = vMask[a]! | vMask[b]! | vMask[c]!;
  }
  return { mesh, verts, cast: rayCaster(verts, tris), regions, min, max };
}

function boneSegments(mesh: SkinnedMesh): Map<number, [Vector3, Vector3]> {
  const segs = new Map<number, [Vector3, Vector3]>(), bones = mesh.skeleton.bones, byName = new Map<string, Vector3>();
  const pos = bones.map((b) => { const p = b.getWorldPosition(new Vector3()); byName.set(b.name, p); return p; });
  const get = (n: string): Vector3 | undefined => byName.get(n) ?? byName.get(n.replace(".", ""));
  for (let i = 0; i < bones.length; i++) {
    const b = bones[i]!, p = pos[i]!, s = b.name.endsWith("R") ? "R" : b.name.endsWith("L") ? "L" : "";
    if (/^(lowerarm|twist)/.test(b.name) && s) { const a = get("lowerarm." + s), c = get("wrist." + s); if (a && c) { segs.set(i, [a, c]); continue; } }
    const child = b.children.find((c) => "isBone" in c && c.isBone && !/^(chest|clavicle)/.test(c.name));
    if (child) segs.set(i, [p, child.getWorldPosition(new Vector3())]);
    else if (b.parent && "isBone" in b.parent && b.parent.isBone) segs.set(i, [b.parent.getWorldPosition(new Vector3()), p]);
    else segs.set(i, [p, p.clone().add(new Vector3(0, .1, 0))]);
  }
  return segs;
}

function radialOrigin(p: Vector3, bn: string, seg: [Vector3, Vector3] | undefined, chest: Vector3, out: Vector3): Vector3 {
  if (/^clavicle/.test(bn) || !seg) return out.set(chest.x, p.y, chest.z);
  const ab = seg[1].clone().sub(seg[0]), len2 = ab.lengthSq();
  if (len2 < 1e-10) return out.copy(seg[0]);
  return out.copy(seg[0]).addScaledVector(ab, Math.max(0, Math.min(1, p.clone().sub(seg[0]).dot(ab) / len2)));
}

function castRadialCloth(origin: Vector3, dir: Vector3, maxR: number, mask: number, outers: readonly ClothMeshData[]): { minT: number; maxT: number } | null {
  let minT = Infinity, maxT = -Infinity;
  for (const c of outers) {
    if (origin.y < c.min.y - .06 || origin.y > c.max.y + .06) continue;
    c.cast(origin, dir, maxR, (t, tri) => {
      if (t <= .005 || (c.regions[tri]! & mask) === 0) return;
      if (t < minT) minT = t;
      if (t > maxT) maxT = t;
    });
  }
  return maxT > 0 ? { minT, maxT } : null;
}

function vertexNormals(mesh: SkinnedMesh, verts: readonly Vector3[]): Vector3[] {
  const normals = Array.from({ length: verts.length }, () => new Vector3());
  const idx = mesh.geometry.index, count = idx ? idx.count : verts.length;
  const e1 = new Vector3(), e2 = new Vector3(), fn = new Vector3();
  for (let t = 0; t < count; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    e1.subVectors(verts[b]!, verts[a]!); e2.subVectors(verts[c]!, verts[a]!);
    fn.crossVectors(e1, e2);
    normals[a]!.add(fn); normals[b]!.add(fn); normals[c]!.add(fn);
  }
  for (const n of normals) if (n.lengthSq() > 1e-12) n.normalize();
  return normals;
}

const collarBin = (x: number, z: number, neck: Vector3): number =>
  Math.floor(((Math.atan2(z - neck.z, x - neck.x) + Math.PI) / (2 * Math.PI)) * 8) & 7;

const armArc = (pt: Vector3, a: ArmReach): number => {
  const p1 = pt.clone().sub(a.lr).dot(a.d1);
  return p1 > 0 ? a.len0 + p1 : Math.max(0, pt.clone().sub(a.ua).dot(a.d0));
};

const armBin = (p: Vector3, a: ArmReach): number => {
  const out = p.clone().sub(a.lr), side = new Vector3(0, 0, 1).cross(a.d1).normalize();
  return Math.floor(((Math.atan2(out.dot(a.d1.clone().cross(side)), out.dot(side)) + Math.PI) / (2 * Math.PI)) * 8) & 7;
};

// Whether skin at `p` lies so near the end of the sleeve that a bent wrist or a look into the cuff shows it.
function nearCuff(p: Vector3, bn: string, bounds: InteriorBounds): boolean {
  const arm = !/^(lowerarm|twist|wrist)/i.test(bn) ? undefined : /L$/i.test(bn) ? bounds.armL : bounds.armR;
  if (!arm) return false;
  const b = armBin(p, arm), ends = [arm.cuff[(b + 7) & 7]!, arm.cuff[b]!, arm.cuff[(b + 1) & 7]!].filter((s) => s > arm.maxS - .06);
  return armArc(p, arm) > Math.min(arm.maxS, ...ends) - CUFF;
}

// Compute garment cuff, per-azimuth collar, trouser-hem, and shoe-top bounds so body triangles inside them are never drawn.
function computeInteriorBounds(exp: SkinnedMesh, outers: readonly ClothMeshData[]): InteriorBounds {
  const byName = new Map(exp.skeleton.bones.map((b) => [b.name, b.getWorldPosition(new Vector3())]));
  const get = (n: string): Vector3 | undefined => byName.get(n) ?? byName.get(n.replace(".", ""));
  const neck = get("neck01") ?? get("head") ?? new Vector3(0, 1.58, 0);
  const makeArm = (side: "L" | "R"): ArmReach | undefined => {
    const ua = get("upperarm." + side), lr = get("lowerarm." + side), wr = get("wrist." + side);
    if (!ua || !lr || !wr) return undefined;
    return { ua, lr, len0: ua.distanceTo(lr), d0: lr.clone().sub(ua).normalize(), d1: wr.clone().sub(lr).normalize(), maxS: -Infinity, cuff: new Float32Array(8).fill(-Infinity) };
  };
  const armL = makeArm("L"), armR = makeArm("R");
  let trouserHemY = Infinity, shoeTopY = -Infinity;
  const collarBins = new Float32Array(8).fill(-Infinity);
  for (const c of outers) {
    const nm = c.mesh.name.toLowerCase();
    if (nm === "top" || nm === "jacket" || nm === "coat") {
      for (const p of c.verts) {
        for (const arm of [p.x > (armL?.ua.x ?? Infinity) && armL, p.x < (armR?.ua.x ?? -Infinity) && armR]) if (arm) {
          const s = armArc(p, arm), b = armBin(p, arm);
          arm.maxS = Math.max(arm.maxS, s);
          arm.cuff[b] = Math.max(arm.cuff[b]!, s);
        }
        if (Math.hypot(p.x - neck.x, p.z - neck.z) < .14 && p.y > neck.y - .18 && p.y < neck.y + .06) {
          const b = collarBin(p.x, p.z, neck);
          if (p.y > collarBins[b]!) collarBins[b] = p.y;
        }
      }
    } else if (nm === "trousers") {
      trouserHemY = Math.min(trouserHemY, c.min.y);
    } else if (nm === "shoes") {
      shoeTopY = Math.max(shoeTopY, c.max.y);
    }
  }
  const valid = [...collarBins].filter((y) => y > -Infinity);
  const fallbackY = valid.length ? Math.min(...valid) : neck.y - .06;
  for (let i = 0; i < 8; i++) if (collarBins[i]! < -1e6) collarBins[i] = fallbackY;
  return {
    armL: armL && armL.maxS > .04 ? armL : undefined,
    armR: armR && armR.maxS > .04 ? armR : undefined,
    neck,
    collarBins,
    trouserHemY,
    shoeTopY,
  };
}

function deepInsideCloth(mid: Vector3, bn: string, b: InteriorBounds, hasBands = false): boolean {
  if (/^(upperarm|lowerarm|twist|wrist).*L$/i.test(bn) && b.armL) return armArc(mid, b.armL) < b.armL.maxS - .005;
  if (/^(upperarm|lowerarm|twist|wrist).*R$/i.test(bn) && b.armR) return armArc(mid, b.armR) < b.armR.maxS - .005;
  if (/^(spine|clavicle|neck01|pelvis|root)/i.test(bn)) {
    const cy = b.collarBins[collarBin(mid.x, mid.z, b.neck)]!;
    const margin = hasBands ? .018 : .012;
    if (mid.y < cy - margin) return true;
  }
  if (/^(thigh|shin|foot)/i.test(bn)) {
    if (b.trouserHemY < Infinity && mid.y > b.trouserHemY + .01) return true;
    if (b.shoeTopY > -Infinity && mid.y < b.shoeTopY + .015) return true;
    if (b.trouserHemY < Infinity && b.shoeTopY > -Infinity && b.trouserHemY <= b.shoeTopY + .08) return true;
  }
  return false;
}

// A large neck triangle can carry the inner collar edge while its corners are far from it: keep them where they are.
const skinTri = new Triangle(), skinPt = new Vector3();
function underCollar(a: Vector3, b: Vector3, c: Vector3, collarIn: readonly Vector3[]): boolean {
  skinTri.set(a, b, c);
  return collarIn.some((p) => skinTri.closestPointToPoint(p, skinPt).distanceToSquared(p) < .003 ** 2);
}

// Skin moves in this far at most: cloth found deeper is another fold, and following it would hollow the body out.
const MAX_TUCK = .025;
// Bare ankle kept this far into the shoe and up the trouser leg: a step shows it.
const ANKLE = .04;
// Bare wrist kept this far up the sleeve: further, it comes through a tight cuff.
const CUFF = .0075;
// A triangle goes only where cloth lies outside its middle and beside each of its corners.
const spots = [[1 / 3, 1 / 3, 1 / 3], [.8, .1, .1], [.1, .8, .1], [.1, .1, .8]] as const;

// Delete covered body triangles (>2 cm inside cloth or radially occluded), and gently tuck inner-layer rim vertices.
function pruneAndTuckRadial(inner: SkinnedMesh, outers: readonly ClothMeshData[], tuckDepth: number,
  isBody: boolean, cloned: Map<SkinnedMesh, BufferGeometry>, keepArmShell = false, hasBands = false,
  collarIn: readonly Vector3[] = []): void {
  if (!outers.length) return;
  const sp0 = inner.geometry.getAttribute("position") as BufferAttribute;
  const si = inner.geometry.getAttribute("skinIndex") as BufferAttribute, sw = inner.geometry.getAttribute("skinWeight") as BufferAttribute;
  const bones = inner.skeleton.bones.map((b) => b.name), segs = boneSegments(inner);
  const spineBone = inner.skeleton.bones.find((b) => b.name === "spine02")
    ?? inner.skeleton.bones.find((b) => b.name === "spine01")
    ?? inner.skeleton.bones.find((b) => b.name === "root");
  const spine = spineBone ? spineBone.getWorldPosition(new Vector3()) : new Vector3();
  const verts: Vector3[] = [], v = new Vector3(), vBestBone: string[] = [];
  for (let i = 0; i < sp0.count; i++) {
    inner.getVertexPosition(i, v).applyMatrix4(inner.matrixWorld);
    verts.push(v.clone());
  }
  const normals = isBody ? null : vertexNormals(inner, verts);
  const bounds = isBody ? computeInteriorBounds(inner, outers) : null;
  const headBone = inner.skeleton.bones.find((b) => b.name === "head");
  const neckBone = inner.skeleton.bones.find((b) => b.name === "neck01");
  const neckSc = headBone && neckBone ? Math.max(.55, Math.min(1.15, headBone.getWorldPosition(new Vector3()).distanceTo(neckBone.getWorldPosition(new Vector3())) / .105)) : 1;
  const rProt2 = (.017 * neckSc) ** 2, dyProt = .010 * neckSc;
  const covered = new Uint8Array(sp0.count), upper = new Uint8Array(sp0.count), keepSkin = new Uint8Array(sp0.count);
  const tuckPos = new Map<number, Vector3>(), vMasks = new Uint8Array(sp0.count), vSegs = new Uint16Array(sp0.count);
  const bodyIdx = inner.geometry.index;
  if (isBody && collarIn.length && bodyIdx) {
    for (let t = 0; t < bodyIdx.count; t += 3) {
      const tri = [bodyIdx.getX(t), bodyIdx.getX(t + 1), bodyIdx.getX(t + 2)] as const;
      if (underCollar(verts[tri[0]]!, verts[tri[1]]!, verts[tri[2]]!, collarIn)) for (const i of tri) keepSkin[i] = 1;
    }
  }
  const orig = new Vector3(), dir = new Vector3(), outN = new Vector3();

  for (let i = 0; i < sp0.count; i++) {
    let bestBone = 0, wristW = 0, vMask = 0;
    for (let j = 0; j < 4; j++) {
      const w = sw.getComponent(i, j), bnJ = bones[si.getComponent(i, j)] ?? "";
      if (w > sw.getComponent(i, bestBone)) bestBone = j;
      if (w > .08) vMask |= boneMask(bnJ);
      if (wristBoneRe.test(bnJ)) wristW += w;
    }
    const bIdx = si.getComponent(i, bestBone), bn = bones[bIdx] ?? "";
    vBestBone.push(bn);
    if (isBody && (keepSkinBoneRe.test(bn) || wristW > .55)) continue;
    v.copy(verts[i]!);
    vMasks[i] = vMask || boneMask(bn);
    vSegs[i] = bIdx;
    // Without a band the garment's own open collar shows the neck behind it: leave that skin as authored.
    if (bounds && !hasBands && Math.hypot(v.x - bounds.neck.x, v.z - bounds.neck.z) < .15 * neckSc
      && v.y > bounds.collarBins[collarBin(v.x, v.z, bounds.neck)]! - .06 * neckSc) keepSkin[i] = 1;
    else if (bounds && /^(shin|foot)/.test(bn) && v.y > Math.min(bounds.shoeTopY, bounds.trouserHemY) - ANKLE && v.y < Math.max(bounds.shoeTopY, bounds.trouserHemY) + ANKLE) keepSkin[i] = 1;
    else if (/^(clavicle|upperarm)/i.test(bn)) keepSkin[i] = 0;
    else if (isBody && collarIn.length) {
      for (const cp of collarIn) {
        if (v.y >= cp.y - dyProt && v.distanceToSquared(cp) < rProt2) { keepSkin[i] = 1; break; }
      }
    }
    if (keepSkin[i]) continue;
    radialOrigin(v, bn, segs.get(bIdx), spine, orig);
    dir.subVectors(v, orig);
    const rSkin = dir.length();
    if (rSkin < 1e-4) continue;
    dir.divideScalar(rSkin);
    const mask = vMasks[i]!;
    if ((mask & 7) && !/^twist/i.test(bn)) upper[i] = 1;
    const hit = castRadialCloth(orig, dir, rSkin + .075, mask, outers);
    if (hit && hit.maxT >= rSkin - .055 && hit.minT <= rSkin + .070) {
      covered[i] = 1;
      const targetR = Math.max(.008, rSkin - MAX_TUCK, Math.min(rSkin, hit.minT - tuckDepth));
      if (targetR < rSkin - 1e-4) tuckPos.set(i, orig.clone().addScaledVector(dir, targetR));
    } else if (normals && normals[i]!.lengthSq() > .5) {
      outN.copy(normals[i]!);
      if (outN.dot(dir) < 0) outN.negate();
      orig.copy(v).addScaledVector(outN, -.045);
      const nHit = castRadialCloth(orig, outN, .115, 7, outers);
      if (nHit && nHit.minT <= .105) {
        covered[i] = 1;
        const shift = nHit.minT - .045 - tuckDepth;
        if (shift < -1e-4) tuckPos.set(i, v.clone().addScaledVector(outN, shift));
      }
    }
  }

  const idx0 = inner.geometry.index, count = idx0 ? idx0.count : sp0.count;
  const drop = new Uint8Array(count / 3);
  let dropped = 0;
  if (isBody) {
    const mid = new Vector3();
    for (let t = 0; t < count; t += 3) {
      const a = idx0 ? idx0.getX(t) : t, b = idx0 ? idx0.getX(t + 1) : t + 1, c = idx0 ? idx0.getX(t + 2) : t + 2;
      if (a === b || b === c || c === a) continue;
      if (keepArmShell && (upper[a] || upper[b] || upper[c])) continue;
      if (keepSkin[a] || keepSkin[b] || keepSkin[c]) continue;
      const ba = vBestBone[a]!;
      if ([ba, vBestBone[b]!, vBestBone[c]!].some((n) => keepSkinBoneRe.test(n))) continue;
      mid.copy(verts[a]!).add(verts[b]!).add(verts[c]!).multiplyScalar(1 / 3);
      if (!(covered[a] && covered[b] && covered[c]) && !(bounds && deepInsideCloth(mid, ba, bounds, hasBands))) continue;
      const mask = vMasks[a]! | vMasks[b]! | vMasks[c]!;
      const hidden = spots.every(([wa, wb, wc]) => {
        v.set(0, 0, 0).addScaledVector(verts[a]!, wa).addScaledVector(verts[b]!, wb).addScaledVector(verts[c]!, wc);
        radialOrigin(v, ba, segs.get(vSegs[a]!), spine, orig);
        const r = dir.subVectors(v, orig).length();
        if (r < 1e-4) return true;
        const hit = castRadialCloth(orig, dir.divideScalar(r), r + .12, mask, outers);
        return Boolean(hit && hit.maxT >= r - .02);
      });
      if (!hidden || bounds && [a, b, c].some((i) => nearCuff(verts[i]!, vBestBone[i]!, bounds))) continue;
      outN.subVectors(verts[b]!, verts[a]!).cross(dir.subVectors(verts[c]!, verts[a]!)).normalize();
      if (castRadialCloth(orig.copy(mid).addScaledVector(outN, -.02), outN, .14, 255, outers)) { drop[t / 3] = 1; dropped++; }
    }
  }
  if (!dropped && !tuckPos.size) return;

  if (dropped) removeTriangles(cloneGeo(inner, cloned), (t) => drop[t] === 1);
  if (tuckPos.size) {
    const geo = cloneGeo(inner, cloned), sp = geo.getAttribute("position") as BufferAttribute;
    const bm = inner.skeleton.boneMatrices;
    const skinArr = new Float32Array(16), skinMat = new Matrix4(), full = new Matrix4();
    const p = new Vector3(), pCur = new Vector3(), pNew = new Vector3();
    for (const [i, worldPt] of tuckPos) {
      if (!bm) continue;
      skinArr.fill(0);
      for (let j = 0; j < 4; j++) {
        const w = sw.getComponent(i, j);
        if (w <= 0) continue;
        const off = si.getComponent(i, j) * 16;
        for (let k = 0; k < 16; k++) skinArr[k]! += w * bm[off + k]!;
      }
      skinMat.fromArray(skinArr);
      full.copy(inner.matrixWorld).multiply(inner.bindMatrixInverse).multiply(skinMat).multiply(inner.bindMatrix);
      if (Math.abs(full.determinant()) > 1e-12) {
        full.invert();
        pCur.copy(verts[i]!).applyMatrix4(full);
        pNew.copy(worldPt).applyMatrix4(full);
        p.fromBufferAttribute(sp, i).add(pNew.sub(pCur));
        sp.setXYZ(i, p.x, p.y, p.z);
      }
    }
    sp.needsUpdate = true;
  }
}

/** Cleans rest-pose sleeve weights, adds the closed collar band, rebuilds torn sleeves and hides covered body geometry.
 * Returns the new geometry by mesh name; the meshes of `scene` already wear it. */
export function fitPersonClothing(scene: Object3D): Map<string, BufferGeometry> {
  scene.updateMatrixWorld(true);
  let exposed: SkinnedMesh | null = null, topMesh: SkinnedMesh | null = null, jacketMesh: SkinnedMesh | null = null, trousersMesh: SkinnedMesh | null = null;
  const garments: SkinnedMesh[] = [];
  scene.traverseVisible((n) => {
    if (!(n instanceof SkinnedMesh)) return;
    n.skeleton.update();
    if (n.name === "Exposed") exposed = n;
    else if (garmentRe.test(n.name)) {
      garments.push(n);
      if (n.name === "top") topMesh = n;
      if (n.name === "jacket") jacketMesh = n;
      if (n.name === "trousers") trousersMesh = n;
    }
  });
  if (!exposed || !garments.length) return new Map();
  const exp = exposed as SkinnedMesh;
  const cloned = new Map<SkinnedMesh, BufferGeometry>();

  // 1. Clean stray sleeve weights and fix inverted elbow/forearm faces.
  for (const g of garments) {
    cleanSleeveWeights(g, cloned);
    fixSleeveNormals(g, cloned);
  }
  const keepUpper = Boolean(jacketMesh && (jacketMesh as SkinnedMesh).morphTargetInfluences?.length);

  // 2. Append the closed collar band and rebuild torn sleeves inside the same garment mesh and material on decimated
  //    garments whose raw neckline is coarse; high-res sculpted bases keep their own rims.
  const useBands = Boolean(topMesh && ((topMesh as SkinnedMesh).geometry.index?.count ?? 0) <= 6000);
  let collarIn: Vector3[] = [];
  if (useBands) {
    if (topMesh) collarIn = addCollarAndCuffBands(topMesh, exp, cloned, { collar: true });
    if (jacketMesh) addCollarAndCuffBands(jacketMesh, exp, cloned, { collar: false });
  }

  // 3. Tuck inner shirt vertices strictly inside an outer jacket, and trouser waistband inside an untucked shirt.
  if (topMesh && jacketMesh) {
    pruneAndTuckRadial(topMesh, [buildClothData(jacketMesh)], .010, false, cloned, false, useBands);
  }
  if (trousersMesh && topMesh) {
    pruneAndTuckRadial(trousersMesh, [buildClothData(topMesh)], .008, false, cloned, false, useBands);
  }

  // 4. Delete covered Exposed body triangles inside sleeves, collar, trousers, and shoes, and tuck rim vertices.
  const clothData = garments.map(buildClothData);
  pruneAndTuckRadial(exp, clothData, keepUpper ? .020 : .014, true, cloned, keepUpper, useBands, collarIn);
  for (const m of cloned.keys()) m.skeleton.update();
  return new Map([...cloned].map(([mesh, geometry]) => [mesh.name, geometry]));
}
