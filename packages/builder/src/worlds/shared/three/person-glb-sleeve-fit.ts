// Sleeve weight cleanup, welded X-clamped forearm restoration, and collar-rim skin clearance for GLB garments.
import { BufferAttribute, BufferGeometry, SkinnedMesh, Vector3 } from "three";

const wristBoneRe = /^(wrist|finger)/;

export function cloneGeo(mesh: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): BufferGeometry {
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

/** Build welded coincident-vertex groups (`x,y,z` rounded to 0.1 mm) so UV-seam twins always move together. */
function weldGroups(verts: readonly Vector3[]): { rep: Int32Array; members: Map<number, number[]> } {
  const byKey = new Map<string, number>(), rep = new Int32Array(verts.length), members = new Map<number, number[]>();
  for (let i = 0; i < verts.length; i++) {
    const p = verts[i]!;
    const key = `${Math.round(p.x * 1e4)},${Math.round(p.y * 1e4)},${Math.round(p.z * 1e4)}`;
    let r = byKey.get(key);
    if (r === undefined) { r = i; byKey.set(key, r); members.set(r, [i]); }
    else members.get(r)!.push(i);
    rep[i] = r;
  }
  return { rep, members };
}

/** Remap any stray wrist/finger weights on a sleeve garment onto forearm twist without altering clean shoulder weights. */
export function cleanSleeveWeights(garment: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): void {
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

/** Restore X-clamped sleeve vertices back onto a tapered forearm cylinder while keeping UV-seam twins welded together. */
export function unclampSleeves(garment: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): void {
  if (!/^(top|jacket|coat)$/i.test(garment.name)) return;
  const sp0 = garment.geometry.getAttribute("position") as BufferAttribute, idx = garment.geometry.index;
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
  const { rep, members } = weldGroups(verts);
  const clampedReps = new Set<number>();
  let clampedVerts = 0;
  for (let i = 0; i < verts.length; i++) {
    if (Math.abs(Math.abs(verts[i]!.x) - maxAbsX) < .005) { clampedReps.add(rep[i]!); clampedVerts++; }
  }
  if (clampedVerts < 12) return;

  const cand = new Map<number, { pPos: Vector3; pNeg: Vector3; lr: Vector3; ab: Vector3; ids: number[] }>();
  const c = new Vector3(), vn = new Vector3();
  for (const r of clampedReps) {
    const ids = members.get(r)!, vi = verts[r]!, isL = vi.x >= 0, lr = isL ? lrL : lrR, wr = isL ? wrL : wrR;
    const ab = wr.clone().sub(lr), yz2 = ab.y * ab.y + ab.z * ab.z;
    if (yz2 < 1e-8) continue;
    const u = Math.max(0, Math.min(.97, ((vi.y - lr.y) * ab.y + (vi.z - lr.z) * ab.z) / yz2));
    c.copy(lr).addScaledVector(ab, u);
    const tDir = ab.clone().normalize(), e1 = new Vector3(0, -tDir.z, tDir.y).normalize();
    const e2 = new Vector3().crossVectors(tDir, e1).normalize();
    const rTube = .052 * (1 - .10 * u);
    const c1 = Math.max(-rTube, Math.min(rTube, (vi.y - c.y) * e1.y + (vi.z - c.z) * e1.z));
    const c2 = Math.sqrt(Math.max(0, rTube * rTube - c1 * c1));
    const pPos = c.clone().addScaledVector(e1, c1).addScaledVector(e2, c2);
    const pNeg = c.clone().addScaledVector(e1, c1).addScaledVector(e2, -c2);
    let nDot = 0;
    if (nAttr) for (const id of ids) nDot += vn.fromBufferAttribute(nAttr, id).normalize().dot(e2);
    const init = nDot >= 0 ? pPos : pNeg;
    for (const id of ids) verts[id] = init.clone();
    cand.set(r, { pPos, pNeg, lr, ab, ids });
  }
  // Pick one consistent outward-facing half of the forearm cylinder for every welded group (prevents UV-seam rips).
  const inc = new Map<number, [number, number, number][]>(), triCount = idx ? idx.count : sp0.count;
  for (let t = 0; t < triCount; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, d = idx ? idx.getX(t + 2) : t + 2;
    const seen = new Set<number>();
    for (const k of [rep[a]!, rep[b]!, rep[d]!]) {
      if (!cand.has(k) || seen.has(k)) continue;
      seen.add(k);
      const list = inc.get(k);
      if (list) list.push([a, b, d]); else inc.set(k, [[a, b, d]]);
    }
  }
  const mid = new Vector3(), rad = new Vector3(), eA = new Vector3(), eB = new Vector3(), fn = new Vector3();
  const score = (r: number, pt: Vector3): number => {
    const { lr, ab, ids } = cand.get(r)!, len2 = ab.lengthSq(), saved = verts[ids[0]!]!;
    for (const id of ids) verts[id] = pt;
    let s = 0;
    for (const [a, b, d] of inc.get(r) ?? []) {
      const va = verts[a]!, vb = verts[b]!, vc = verts[d]!;
      mid.copy(va).add(vb).add(vc).multiplyScalar(1 / 3);
      const u = Math.max(0, Math.min(1, mid.clone().sub(lr).dot(ab) / len2));
      rad.copy(mid).sub(lr).addScaledVector(ab, -u);
      fn.crossVectors(eA.subVectors(vb, va), eB.subVectors(vc, va));
      s += (fn.dot(rad) > 0 ? 1 : -2) - (va.distanceTo(vb) + vb.distanceTo(vc) + vc.distanceTo(va)) * 2;
    }
    for (const id of ids) verts[id] = saved;
    return s;
  };
  for (let pass = 0; pass < 3; pass++) {
    for (const [r, { pPos, pNeg, ids }] of cand) {
      const best = score(r, pPos) >= score(r, pNeg) ? pPos : pNeg;
      for (const id of ids) verts[id] = best.clone();
    }
  }
  const geo = cloneGeo(garment, cloned), sp = geo.getAttribute("position") as BufferAttribute;
  const inv = garment.matrixWorld.clone().invert(), p = new Vector3();
  for (const [, { ids }] of cand) {
    const target = verts[ids[0]!]!;
    if (Math.abs(target.x) < maxAbsX - .005) continue;
    p.copy(target).applyMatrix4(inv);
    for (const id of ids) sp.setXYZ(id, p.x, p.y, p.z);
  }
  if (geo.index) {
    const out = geo.index.array.slice() as Uint16Array | Uint32Array;
    let changed = false;
    for (let t = 0; t < out.length; t += 3) {
      const a = out[t]!, b = out[t + 1]!, d = out[t + 2]!;
      if (a === b || b === d || d === a) continue;
      const va = verts[a]!, vb = verts[b]!, vc = verts[d]!;
      mid.copy(va).add(vb).add(vc).multiplyScalar(1 / 3);
      if (Math.abs(mid.x) < maxAbsX - .06) continue;
      const isL = mid.x >= 0, lr = isL ? lrL : lrR, wr = isL ? wrL : wrR;
      const ab = wr.clone().sub(lr), len2 = ab.lengthSq();
      const u = mid.clone().sub(lr).dot(ab) / len2;
      if (u < .05 || u > 1.05) continue;
      rad.copy(mid).sub(lr).addScaledVector(ab, -Math.max(0, Math.min(1, u)));
      fn.crossVectors(eA.subVectors(vb, va), eB.subVectors(vc, va));
      const fLen = fn.length(), rLen = rad.length();
      if (fLen < 1e-9 || rLen < 1e-6) continue;
      const dot = fn.dot(rad) / (fLen * rLen);
      if (u > .93 && Math.abs(dot) < .15) { out[t + 1] = a; out[t + 2] = a; changed = true; continue; }
      if (dot < -.4 || (dot < 0 && (cand.has(rep[a]!) || cand.has(rep[b]!) || cand.has(rep[d]!)))) {
        out[t + 1] = d; out[t + 2] = b; changed = true;
      }
    }
    if (changed) geo.setIndex(new BufferAttribute(out, 1));
  }
  sp.needsUpdate = true;
  geo.computeVertexNormals();
}

/** Lift welded collar-rim vertices on a shirt/top strictly clear of the neck skin so the neckline never tears. */
export function clearCollarRim(garment: SkinnedMesh, exposed: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): void {
  const neckBone = garment.skeleton.bones.find((b) => b.name === "neck01")
    ?? garment.skeleton.bones.find((b) => b.name === "head");
  if (!neckBone) return;
  const neck = neckBone.getWorldPosition(new Vector3());
  const sp0 = garment.geometry.getAttribute("position") as BufferAttribute, idx = garment.geometry.index;
  if (!idx) return;
  const verts: Vector3[] = [], v = new Vector3();
  for (let i = 0; i < sp0.count; i++) {
    garment.getVertexPosition(i, v).applyMatrix4(garment.matrixWorld);
    verts.push(v.clone());
  }
  const { rep, members } = weldGroups(verts);
  const edgeCnt = new Map<string, number>();
  for (let t = 0; t < idx.count; t += 3) {
    const a = rep[idx.getX(t)]!, b = rep[idx.getX(t + 1)]!, c = rep[idx.getX(t + 2)]!;
    if (a === b || b === c || c === a) continue;
    for (const [u, w] of [[a, b], [b, c], [c, a]] as const) {
      const k = u < w ? `${u}_${w}` : `${w}_${u}`;
      edgeCnt.set(k, (edgeCnt.get(k) ?? 0) + 1);
    }
  }
  const collarReps = new Set<number>();
  for (const [k, cnt] of edgeCnt) {
    if (cnt !== 1) continue;
    const [u, w] = k.split("_").map(Number) as [number, number];
    const pu = verts[u]!;
    if (pu.y > neck.y - .14 && pu.y < neck.y + .06 && Math.hypot(pu.x - neck.x, pu.z - neck.z) < .14) {
      collarReps.add(u); collarReps.add(w);
    }
  }
  if (!collarReps.size) return;
  const spE = exposed.geometry.getAttribute("position") as BufferAttribute;
  const neckSkin: Vector3[] = [];
  for (let i = 0; i < spE.count; i++) {
    exposed.getVertexPosition(i, v).applyMatrix4(exposed.matrixWorld);
    if (v.y > neck.y - .16 && v.y < neck.y + .08 && Math.hypot(v.x - neck.x, v.z - neck.z) < .16) neckSkin.push(v.clone());
  }
  if (!neckSkin.length) return;
  const pushes = new Map<number, Vector3>();
  for (const r of collarReps) {
    const p = verts[r]!, dx = p.x - neck.x, dz = p.z - neck.z, rTop = Math.hypot(dx, dz);
    if (rTop < 1e-4) continue;
    const ang = Math.atan2(dz, dx);
    let maxSkinR = 0;
    for (const s of neckSkin) {
      if (Math.abs(s.y - p.y) > .028) continue;
      const sx = s.x - neck.x, sz = s.z - neck.z;
      let da = Math.abs(Math.atan2(sz, sx) - ang);
      if (da > Math.PI) da = 2 * Math.PI - da;
      if (da < .45) maxSkinR = Math.max(maxSkinR, Math.hypot(sx, sz));
    }
    const wantR = maxSkinR + .003;
    if (maxSkinR > 0 && rTop < wantR) {
      const s = wantR / rTop;
      pushes.set(r, new Vector3(neck.x + dx * s, p.y, neck.z + dz * s));
    }
  }
  if (!pushes.size) return;
  const geo = cloneGeo(garment, cloned), sp = geo.getAttribute("position") as BufferAttribute;
  const inv = garment.matrixWorld.clone().invert(), tmp = new Vector3();
  for (const [r, worldPt] of pushes) {
    tmp.copy(worldPt).applyMatrix4(inv);
    for (const id of members.get(r)!) sp.setXYZ(id, tmp.x, tmp.y, tmp.z);
  }
  sp.needsUpdate = true;
  geo.computeVertexNormals();
}
