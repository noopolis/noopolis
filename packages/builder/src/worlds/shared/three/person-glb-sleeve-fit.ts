// Sleeve weight cleanup, outward elbow faces and triangle removal for GLB garments.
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

/** Flip any inverted backface elbow/forearm sleeve triangles outward across all garments so no dark elbow slit appears. */
export function fixSleeveNormals(garment: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>): void {
  if (!/^(top|jacket|coat)$/i.test(garment.name)) return;
  const sp0 = garment.geometry.getAttribute("position") as BufferAttribute, idx0 = garment.geometry.index;
  if (!sp0 || !idx0) return;
  const byName = new Map(garment.skeleton.bones.map((b) => [b.name, b.getWorldPosition(new Vector3())]));
  const get = (n: string): Vector3 | undefined => byName.get(n) ?? byName.get(n.replace(".", ""));
  const lrL = get("lowerarm.L"), wrL = get("wrist.L"), lrR = get("lowerarm.R"), wrR = get("wrist.R");
  if (!lrL || !wrL || !lrR || !wrR) return;
  const verts: Vector3[] = [], v = new Vector3();
  for (let i = 0; i < sp0.count; i++) {
    garment.getVertexPosition(i, v).applyMatrix4(garment.matrixWorld);
    verts.push(v.clone());
  }
  const out = idx0.array.slice() as Uint16Array | Uint32Array;
  const mid = new Vector3(), rad = new Vector3(), eA = new Vector3(), eB = new Vector3(), fn = new Vector3();
  let changed = false;
  for (let t = 0; t < out.length; t += 3) {
    const a = out[t]!, b = out[t + 1]!, d = out[t + 2]!;
    if (a === b || b === d || d === a) continue;
    const va = verts[a]!, vb = verts[b]!, vc = verts[d]!;
    mid.copy(va).add(vb).add(vc).multiplyScalar(1 / 3);
    const isL = mid.x >= 0, lr = isL ? lrL : lrR, wr = isL ? wrL : wrR;
    const ab = wr.clone().sub(lr), len2 = ab.lengthSq();
    const u = mid.clone().sub(lr).dot(ab) / len2;
    if (u < -.2 || u > 1.02) continue;
    rad.copy(mid).sub(lr).addScaledVector(ab, -Math.max(0, Math.min(1, u)));
    const rLen = rad.length();
    if (rLen < .015 || rLen > .11) continue;
    fn.crossVectors(eA.subVectors(vb, va), eB.subVectors(vc, va));
    const fLen = fn.length();
    if (fLen < 1e-9) continue;
    if (fn.dot(rad) / (fLen * rLen) < -.45) { out[t + 1] = d; out[t + 2] = b; changed = true; }
  }
  if (!changed) return;
  const geo = cloneGeo(garment, cloned);
  geo.setIndex(new BufferAttribute(out, 1));
  geo.computeVertexNormals();
}

/** Takes triangles (by their number) out of a geometry's index. */
export function removeTriangles(geo: BufferGeometry, gone: (tri: number) => boolean): void {
  const idx = geo.index!, out = idx.array.slice() as Uint16Array | Uint32Array;
  let n = 0;
  for (let t = 0; t < idx.count; t += 3) if (!gone(t / 3)) for (let k = 0; k < 3; k++) out[n++] = idx.getX(t + k);
  geo.setIndex(new BufferAttribute(out.slice(0, n), 1));
}
