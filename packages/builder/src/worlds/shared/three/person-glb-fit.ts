// Runtime clothing fit for noopolis.person-glb.v1 characters at rest pose:
// 1. Remaps stray wrist/finger sleeve weights to forearm twist, restores X-clamped sleeves, and drops cross-arm cuff caps.
// 2. Deletes covered body (Exposed) triangles via bone-radial raycasts and tucks rim vertices strictly inside cloth.
// 3. Gently tucks covered inner shirt (top) vertices inside a visible jacket while keeping the open front chest intact.
import { BufferAttribute, BufferGeometry, Matrix4, Ray, SkinnedMesh, Vector3, type Object3D } from "three";

const garmentRe = /^(top|jacket|trousers|shoes|coat|skirt|dress)$/i;
const keepSkinBoneRe = /^(head|eye|hair|finger|wrist)/;
const wristBoneRe = /^(wrist|finger)/;

interface ClothMeshData { mesh: SkinnedMesh; verts: Vector3[]; tris: [number, number, number][]; regions: Uint8Array; min: Vector3; max: Vector3 }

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
  return { mesh, verts, tris, regions, min, max };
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
  const ray = new Ray(origin, dir), hit = new Vector3();
  let minT = Infinity, maxT = -Infinity;
  for (const c of outers) {
    if (origin.y < c.min.y - .06 || origin.y > c.max.y + .06) continue;
    for (let ti = 0; ti < c.tris.length; ti++) {
      if ((c.regions[ti]! & mask) === 0) continue;
      const [a, b, d] = c.tris[ti]!;
      if (!ray.intersectTriangle(c.verts[a]!, c.verts[b]!, c.verts[d]!, false, hit)) continue;
      const t = hit.distanceTo(origin);
      if (t > .005 && t <= maxR) { if (t < minT) minT = t; if (t > maxT) maxT = t; }
    }
  }
  return maxT > 0 ? { minT, maxT } : null;
}

function cloneGeo(mesh: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): BufferGeometry {
  const existing = cloned.get(mesh);
  if (existing) return existing;
  const geo = mesh.geometry.clone();
  mesh.geometry = geo; cloned.set(mesh, geo);
  return geo;
}

function writeTop4(entries: Map<number, number>, si: BufferAttribute, sw: BufferAttribute, i: number): void {
  const top4 = [...entries.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
  const sum = top4.reduce((s, [, w]) => s + w, 0) || 1;
  for (let j = 0; j < 4; j++) { const pair = top4[j]; si.setComponent(i, j, pair ? pair[0] : 0); sw.setComponent(i, j, pair ? pair[1] / sum : 0); }
}

// Degenerate dropped triangles in-place (a, a, a) so GPU rasterization and raycasts skip them while preserving face indices.
function degenerateMask(mesh: SkinnedMesh, drop: Uint8Array, cloned: Map<SkinnedMesh, BufferGeometry>): void {
  const geo = cloneGeo(mesh, cloned), idx0 = geo.index, sp = geo.getAttribute("position") as BufferAttribute;
  const count = idx0 ? idx0.count : sp.count;
  const out = idx0 ? (idx0.array.slice() as Uint16Array | Uint32Array) : new Uint32Array(count);
  if (!idx0) for (let i = 0; i < count; i++) out[i] = i;
  for (let t = 0; t < count; t += 3) if (drop[t / 3]) { const a = out[t]!; out[t + 1] = a; out[t + 2] = a; }
  geo.setIndex(new BufferAttribute(out, 1));
}

// Remap any stray wrist/finger weights on a sleeve garment onto forearm twist without altering clean shoulder weights.
function cleanSleeveWeights(garment: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): void {
  if (!/^(top|jacket|coat)$/i.test(garment.name)) return;
  const bones = garment.skeleton.bones.map((b) => b.name), byName = new Map(bones.map((n, i) => [n, i]));
  const twistL = byName.get("twistL") ?? byName.get("twist.L") ?? byName.get("lowerarmL") ?? byName.get("lowerarm.L");
  const twistR = byName.get("twistR") ?? byName.get("twist.R") ?? byName.get("lowerarmR") ?? byName.get("lowerarm.R");
  const sp0 = garment.geometry.getAttribute("position") as BufferAttribute;
  const si0 = garment.geometry.getAttribute("skinIndex") as BufferAttribute, sw0 = garment.geometry.getAttribute("skinWeight") as BufferAttribute;
  let needsFix = false;
  for (let i = 0; i < sp0.count && !needsFix; i++) {
    for (let j = 0; j < 4; j++) if (sw0.getComponent(i, j) > 1e-4 && wristBoneRe.test(bones[si0.getComponent(i, j)] ?? "")) needsFix = true;
  }
  if (!needsFix) return;
  const geo = cloneGeo(garment, cloned);
  const si = geo.getAttribute("skinIndex") as BufferAttribute, sw = geo.getAttribute("skinWeight") as BufferAttribute;
  const v = new Vector3();
  const sideOf = (bn: string, x: number): "L" | "R" => bn.endsWith("R") ? "R" : bn.endsWith("L") ? "L" : x >= 0 ? "L" : "R";
  for (let i = 0; i < sp0.count; i++) {
    let dirty = false;
    const remapped = new Map<number, number>();
    for (let j = 0; j < 4; j++) {
      const w = sw.getComponent(i, j), bIdx = si.getComponent(i, j), bn = bones[bIdx] ?? "";
      if (w <= 1e-4) continue;
      if (wristBoneRe.test(bn)) {
        dirty = true;
        garment.getVertexPosition(i, v).applyMatrix4(garment.matrixWorld);
        const t = sideOf(bn, v.x) === "L" ? twistL : twistR;
        if (t !== undefined) remapped.set(t, (remapped.get(t) ?? 0) + w);
      } else remapped.set(bIdx, (remapped.get(bIdx) ?? 0) + w);
    }
    if (dirty && remapped.size) writeTop4(remapped, si, sw, i);
  }
  si.needsUpdate = true;
  sw.needsUpdate = true;
}

// Restore sleeve vertices hard-clamped to a flat ±X plane well short of the wrist back onto a smooth tapered forearm cylinder.
function unclampSleeves(garment: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): void {
  if (!/^(top|jacket|coat)$/i.test(garment.name)) return;
  const sp0 = garment.geometry.getAttribute("position") as BufferAttribute;
  const nAttr = garment.geometry.getAttribute("normal") as BufferAttribute | undefined;
  const bones = garment.skeleton.bones, v = new Vector3();
  const byName = new Map(bones.map((b) => [b.name, b.getWorldPosition(new Vector3())]));
  const get = (n: string): Vector3 | undefined => byName.get(n) ?? byName.get(n.replace(".", ""));
  const wrL = get("wrist.L"), wrR = get("wrist.R"), lrL = get("lowerarm.L"), lrR = get("lowerarm.R");
  if (!wrL || !wrR || !lrL || !lrR) return;
  const verts: Vector3[] = [];
  let maxAbsX = 0;
  for (let i = 0; i < sp0.count; i++) {
    garment.getVertexPosition(i, v).applyMatrix4(garment.matrixWorld);
    verts.push(v.clone());
    if (Math.abs(v.x) > maxAbsX) maxAbsX = Math.abs(v.x);
  }
  if (Math.max(Math.abs(wrL.x), Math.abs(wrR.x)) <= maxAbsX + .03) return;
  const clamped: number[] = [];
  for (let i = 0; i < verts.length; i++) if (Math.abs(Math.abs(verts[i]!.x) - maxAbsX) < .005) clamped.push(i);
  if (clamped.length < 12) return;

  const fallbackN = nAttr ? null : vertexNormals(garment, verts);
  const geo = cloneGeo(garment, cloned);
  const sp = geo.getAttribute("position") as BufferAttribute;
  const inv = garment.matrixWorld.clone().invert();
  const c = new Vector3(), p = new Vector3(), target = new Vector3(), vn = new Vector3();
  for (const i of clamped) {
    const vi = verts[i]!, isL = vi.x >= 0, lr = isL ? lrL : lrR, wr = isL ? wrL : wrR;
    const ab = wr.clone().sub(lr), yz2 = ab.y * ab.y + ab.z * ab.z;
    if (yz2 < 1e-8) continue;
    const u = Math.max(0, Math.min(.94, ((vi.y - lr.y) * ab.y + (vi.z - lr.z) * ab.z) / yz2));
    c.copy(lr).addScaledVector(ab, u);
    const tDir = ab.clone().normalize();
    const e1 = new Vector3(0, -tDir.z, tDir.y).normalize();
    const e2 = new Vector3().crossVectors(tDir, e1).normalize();
    const rTube = .046 * (1 - .14 * u);
    const c1 = Math.max(-rTube, Math.min(rTube, (vi.y - c.y) * e1.y + (vi.z - c.z) * e1.z));
    if (nAttr) vn.fromBufferAttribute(nAttr, i).normalize();
    else vn.copy(fallbackN![i]!);
    const nDot = vn.dot(e2);
    const sgn = Math.abs(nDot) > .05 ? Math.sign(nDot) : (vi.z >= c.z ? 1 : -1) * Math.sign(e2.z || 1);
    target.copy(c).addScaledVector(e1, c1).addScaledVector(e2, sgn * Math.sqrt(Math.max(0, rTube * rTube - c1 * c1)));
    if (Math.abs(target.x) < maxAbsX - .005) continue;
    p.copy(target).applyMatrix4(inv);
    sp.setXYZ(i, p.x, p.y, p.z);
  }
  sp.needsUpdate = true;
  geo.computeVertexNormals();
}

// Remove degenerate cross-tube triangles (decimated sleeve cuff caps) that slice straight across a forearm axis.
function pruneLimbCaps(garment: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): void {
  if (!/^(top|jacket|coat)$/i.test(garment.name)) return;
  const sp = garment.geometry.getAttribute("position") as BufferAttribute, idx = garment.geometry.index;
  const si = garment.geometry.getAttribute("skinIndex") as BufferAttribute, sw = garment.geometry.getAttribute("skinWeight") as BufferAttribute;
  const bones = garment.skeleton.bones.map((b) => b.name), segs = boneSegments(garment);
  const verts: Vector3[] = [], vBone = new Int32Array(sp.count), tmp = new Vector3();
  for (let i = 0; i < sp.count; i++) {
    garment.getVertexPosition(i, tmp).applyMatrix4(garment.matrixWorld);
    verts.push(tmp.clone());
    let best = 0;
    for (let j = 1; j < 4; j++) if (sw.getComponent(i, j) > sw.getComponent(i, best)) best = j;
    vBone[i] = si.getComponent(i, best);
  }
  const count = idx ? idx.count : sp.count, drop = new Uint8Array(count / 3);
  const mid = new Vector3(), oa = new Vector3(), ob = new Vector3(), oc = new Vector3(), om = new Vector3(), spine = new Vector3();
  const isForearm = (bIdx: number): boolean => /^(lowerarm|twist)/.test(bones[bIdx] ?? "");
  let dropped = 0;
  for (let t = 0; t < count; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    if (a === b || b === c || c === a) continue;
    if (isForearm(vBone[a]!) && isForearm(vBone[b]!) && isForearm(vBone[c]!)) {
      const seg = segs.get(vBone[a]!);
      if (seg) {
        const va = verts[a]!, vb = verts[b]!, vc = verts[c]!, bn = bones[vBone[a]!]!;
        mid.copy(va).add(vb).add(vc).multiplyScalar(1 / 3);
        radialOrigin(va, bn, seg, spine, oa); radialOrigin(vb, bn, seg, spine, ob);
        radialOrigin(vc, bn, seg, spine, oc); radialOrigin(mid, bn, seg, spine, om);
        const meanR = (va.distanceTo(oa) + vb.distanceTo(ob) + vc.distanceTo(oc)) / 3;
        const maxEdge = Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va));
        if (meanR > .025 && maxEdge > meanR * 1.45 && mid.distanceTo(om) < meanR * .45) { drop[t / 3] = 1; dropped++; }
      }
    }
  }
  if (dropped) degenerateMask(garment, drop, cloned);
}

// Compute smooth outward vertex normals in posed world space for secondary normal-ray occlusion tests.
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

// Delete inner triangles radially covered by outer cloth (Exposed), or tuck covered inner layers (top under jacket)
// strictly inside the outer garment so no inner cloth pokes through and open cuffs never show hollow jacket backfaces.
function pruneAndTuckRadial(inner: SkinnedMesh, outers: readonly ClothMeshData[], tuckDepth: number,
  isBody: boolean, cloned: Map<SkinnedMesh, BufferGeometry>, keepArmShell = false): void {
  if (!outers.length) return;
  const sp0 = inner.geometry.getAttribute("position") as BufferAttribute;
  const si = inner.geometry.getAttribute("skinIndex") as BufferAttribute, sw = inner.geometry.getAttribute("skinWeight") as BufferAttribute;
  const bones = inner.skeleton.bones.map((b) => b.name), segs = boneSegments(inner);
  const spineBone = inner.skeleton.bones.find((b) => b.name === "spine02")
    ?? inner.skeleton.bones.find((b) => b.name === "spine01")
    ?? inner.skeleton.bones.find((b) => b.name === "root");
  const spine = spineBone ? spineBone.getWorldPosition(new Vector3()) : new Vector3();
  const verts: Vector3[] = [], v = new Vector3();
  for (let i = 0; i < sp0.count; i++) {
    inner.getVertexPosition(i, v).applyMatrix4(inner.matrixWorld);
    verts.push(v.clone());
  }
  const normals = isBody ? null : vertexNormals(inner, verts);
  const covered = new Uint8Array(sp0.count), upper = new Uint8Array(sp0.count);
  const tuckPos = new Map<number, Vector3>();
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
    if (isBody && (keepSkinBoneRe.test(bn) || wristW > .35)) continue;
    v.copy(verts[i]!);
    radialOrigin(v, bn, segs.get(bIdx), spine, orig);
    dir.subVectors(v, orig);
    const rSkin = dir.length();
    if (rSkin < 1e-4) continue;
    dir.divideScalar(rSkin);
    const mask = vMask || boneMask(bn);
    if (mask & 7) upper[i] = 1;
    const hit = castRadialCloth(orig, dir, rSkin + .075, mask, outers);
    if (hit && hit.maxT >= rSkin - .055 && hit.minT <= rSkin + .070) {
      covered[i] = 1;
      const targetR = Math.max(.008, Math.min(rSkin, hit.minT - tuckDepth));
      if (targetR < rSkin - 1e-4) tuckPos.set(i, orig.clone().addScaledVector(dir, targetR));
      continue;
    }
    // Under an open-front jacket, armpit rays from the spine can exit the open A-pose sleeve; cast along outward normal.
    if (normals && normals[i]!.lengthSq() > .5) {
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

  const idx0 = inner.geometry.index;
  const count = idx0 ? idx0.count : sp0.count;
  const drop = new Uint8Array(count / 3);
  let dropped = 0;
  if (isBody) {
    for (let t = 0; t < count; t += 3) {
      const a = idx0 ? idx0.getX(t) : t, b = idx0 ? idx0.getX(t + 1) : t + 1, c = idx0 ? idx0.getX(t + 2) : t + 2;
      if (a === b || b === c || c === a) continue;
      if (keepArmShell && (upper[a] || upper[b] || upper[c])) continue;
      if (covered[a] && covered[b] && covered[c]) { drop[t / 3] = 1; dropped++; }
    }
  }
  if (!dropped && !tuckPos.size) return;

  if (dropped) degenerateMask(inner, drop, cloned);
  if (tuckPos.size) {
    const geo = cloneGeo(inner, cloned);
    const sp = geo.getAttribute("position") as BufferAttribute;
    const bm = inner.skeleton.boneMatrices;
    const skinArr = new Float32Array(16), skinMat = new Matrix4(), full = new Matrix4();
    const p = new Vector3(), pCur = new Vector3(), pNew = new Vector3();
    for (const [i, worldPt] of tuckPos) {
      if (bm) {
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
    }
    sp.needsUpdate = true;
  }
}

/** Cleans rest-pose sleeve weights and hides covered body/undershirt geometry on a character scene once. */
export function fitPersonClothing(scene: Object3D): BufferGeometry[] {
  if (scene.userData["__clothFitted"]) return [];
  scene.userData["__clothFitted"] = true;
  scene.updateMatrixWorld(true);
  let exposed: SkinnedMesh | null = null, topMesh: SkinnedMesh | null = null, jacketMesh: SkinnedMesh | null = null;
  const garments: SkinnedMesh[] = [];
  scene.traverseVisible((n) => {
    if (!(n instanceof SkinnedMesh)) return;
    n.skeleton.update();
    if (n.name === "Exposed") exposed = n;
    else if (garmentRe.test(n.name)) {
      garments.push(n);
      if (n.name === "top") topMesh = n;
      if (n.name === "jacket") jacketMesh = n;
    }
  });
  if (!exposed || !garments.length) return [];
  const exp = exposed as SkinnedMesh;
  const cloned = new Map<SkinnedMesh, BufferGeometry>();

  // 1. Remap stray wrist/finger sleeve weights to forearm twist, restore X-clamped sleeves, and drop cuff caps.
  for (const g of garments) {
    cleanSleeveWeights(g, cloned);
    unclampSleeves(g, cloned);
    pruneLimbCaps(g, cloned);
  }

  // 2. When an outer jacket is visible, gently tuck inner shirt vertices strictly inside the jacket (keeping the shirt
  //    solid so open cuffs and lapels never expose hollow jacket backfaces).
  if (topMesh && jacketMesh) {
    pruneAndTuckRadial(topMesh, [buildClothData(jacketMesh)], .010, false, cloned, false);
  }

  // 3. Delete covered Exposed body triangles under garments; keep full-thickness tucked upper body shell inside
  //    open-front morph-fitted jackets so open cuffs and lapels never expose hollow inner walls.
  const clothData = garments.map(buildClothData);
  const keepUpper = Boolean(jacketMesh && (jacketMesh as SkinnedMesh).morphTargetInfluences?.length);
  pruneAndTuckRadial(exp, clothData, keepUpper ? .015 : .012, true, cloned, keepUpper);
  for (const m of cloned.keys()) m.skeleton.update();
  return [...cloned.values()];
}
