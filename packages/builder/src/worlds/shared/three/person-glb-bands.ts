// Closed same-mesh collar bands and rebuilt torn sleeves for GLB garments with UV-seam normal welding and zero extra draw calls.
import { BufferAttribute, BufferGeometry, SkinnedMesh, Vector3 } from "three";
import type { BandAppend, W4 } from "./person-glb-band-mesh.ts";
import { buildCollarBand } from "./person-glb-collar.ts";
import { cloneGeo, removeTriangles } from "./person-glb-sleeve-fit.ts";
import { rebuildTornSleeves } from "./person-glb-torn-sleeve.ts";

function weldSmoothNormals(geo: BufferGeometry, count: number): void {
  const sp = geo.getAttribute("position") as BufferAttribute, nAttr = geo.getAttribute("normal") as BufferAttribute | undefined;
  if (!sp || !nAttr) return;
  const groups = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    const k = `${Math.round(sp.getX(i) * 5e3)},${Math.round(sp.getY(i) * 5e3)},${Math.round(sp.getZ(i) * 5e3)}`;
    const arr = groups.get(k); if (arr) arr.push(i); else groups.set(k, [i]);
  }
  const acc = new Vector3(), cur = new Vector3();
  for (const ids of groups.values()) {
    if (ids.length < 2) continue;
    acc.set(0, 0, 0);
    for (const id of ids) acc.add(cur.fromBufferAttribute(nAttr, id));
    if (acc.lengthSq() > 1e-8) { acc.normalize(); for (const id of ids) nAttr.setXYZ(id, acc.x, acc.y, acc.z); }
  }
  nAttr.needsUpdate = true;
}

/** Faces that moving the `tucked` corners under the band turned inside out: they would show the dark back of the cloth. */
function turnedOver(idx: BufferAttribute, from: readonly Vector3[], to: readonly Vector3[], tucked: ReadonlyMap<number, Vector3>): number[] {
  const facing = (at: readonly Vector3[], [a, b, c]: readonly [number, number, number]): Vector3 => at[b]!.clone().sub(at[a]!).cross(at[c]!.clone().sub(at[a]!));
  return Array.from({ length: idx.count / 3 }, (_, t) => t).filter((t) => {
    const face = [idx.getX(t * 3), idx.getX(t * 3 + 1), idx.getX(t * 3 + 2)] as const;
    return face.some((i) => tucked.has(i)) && facing(from, face).dot(facing(to, face)) < 0;
  });
}

/** Append a closed collar band and rebuilt torn sleeves into `garment`'s own BufferGeometry & Material (zero extra draw calls). */
export function addCollarAndCuffBands(
  garment: SkinnedMesh, exposed: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>,
  opts: { collar: boolean },
): Vector3[] {
  const sp0 = garment.geometry.getAttribute("position") as BufferAttribute, idx0 = garment.geometry.index;
  if (!sp0 || !idx0) return [];
  const v = new Vector3(), gVerts: Vector3[] = [], expVerts: Vector3[] = [];
  for (let i = 0; i < sp0.count; i++) { garment.getVertexPosition(i, v).applyMatrix4(garment.matrixWorld); gVerts.push(v.clone()); }
  const asWorn = [...gVerts];
  const spE = exposed.geometry.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < spE.count; i++) { exposed.getVertexPosition(i, v).applyMatrix4(exposed.matrixWorld); expVerts.push(v.clone()); }

  const buf: BandAppend = { pos: [], uv: [], col: [], si: [], sw: [], idx: [], baseVert: sp0.count };
  const tucked = new Map<number, Vector3>(), dropTris = new Set<number>(), tuckedW = new Map<number, W4>();
  const collarIn = opts.collar ? buildCollarBand(garment, exposed, gVerts, expVerts, buf, tucked, dropTris, tuckedW) : [];
  rebuildTornSleeves(garment, exposed, gVerts, expVerts, buf, dropTris);
  if (!buf.pos.length) return collarIn;

  const geo = cloneGeo(garment, cloned), sp = geo.getAttribute("position") as BufferAttribute;
  const invWorld = garment.matrixWorld.clone().invert();
  for (const [i, worldPt] of tucked) { v.copy(worldPt).applyMatrix4(invWorld); sp.setXYZ(i, v.x, v.y, v.z); }

  const origN = sp.count, addN = buf.pos.length / 3, totalN = origN + addN;
  const posArr = new Float32Array(totalN * 3); posArr.set(sp.array as Float32Array, 0); posArr.set(buf.pos, origN * 3);
  geo.setAttribute("position", new BufferAttribute(posArr, 3));
  const uvOld = geo.getAttribute("uv") as BufferAttribute | undefined;
  if (uvOld) {
    const uvArr = new Float32Array(totalN * 2);
    for (let i = 0; i < origN; i++) { uvArr[i * 2] = uvOld.getX(i); uvArr[i * 2 + 1] = uvOld.getY(i); }
    uvArr.set(buf.uv, origN * 2); geo.setAttribute("uv", new BufferAttribute(uvArr, 2));
  }
  const siOld = geo.getAttribute("skinIndex") as BufferAttribute, swOld = geo.getAttribute("skinWeight") as BufferAttribute;
  const siArr = new Uint16Array(totalN * 4), swArr = new Float32Array(totalN * 4);
  for (let i = 0; i < origN; i++) for (let j = 0; j < 4; j++) { siArr[i * 4 + j] = siOld.getComponent(i, j); swArr[i * 4 + j] = swOld.getComponent(i, j); }
  for (const [i, w] of tuckedW) { siArr.set(w.slice(0, 4), i * 4); swArr.set(w.slice(4), i * 4); }
  siArr.set(buf.si, origN * 4); swArr.set(buf.sw, origN * 4);
  geo.setAttribute("skinIndex", new BufferAttribute(siArr, 4)); geo.setAttribute("skinWeight", new BufferAttribute(swArr, 4));
  const colOld = geo.getAttribute("color") as BufferAttribute | undefined, colArr = new Float32Array(totalN * 3);
  for (let i = 0; i < origN; i++) { colArr[i * 3] = colOld ? colOld.getX(i) : 1; colArr[i * 3 + 1] = colOld ? colOld.getY(i) : 1; colArr[i * 3 + 2] = colOld ? colOld.getZ(i) : 1; }
  colArr.set(buf.col, origN * 3); geo.setAttribute("color", new BufferAttribute(colArr, 3));
  for (const key of ["position", "normal", "color"] as const) {
    const list = geo.morphAttributes[key]; if (!list) continue;
    geo.morphAttributes[key] = list.map((attr) => {
      const next = new Float32Array(totalN * attr.itemSize);
      for (let i = 0; i < origN; i++) for (let j = 0; j < attr.itemSize; j++) next[i * attr.itemSize + j] = attr.getComponent(i, j);
      return new BufferAttribute(next, attr.itemSize);
    });
  }
  const index = geo.index!;
  for (const t of turnedOver(index, asWorn, gVerts, tucked)) {
    const b = index.getX(t * 3 + 1);
    index.setX(t * 3 + 1, index.getX(t * 3 + 2)); index.setX(t * 3 + 2, b);
  }
  removeTriangles(geo, (t) => dropTris.has(t));
  const oldIdx = geo.index!.array as Uint16Array | Uint32Array;
  const nextIdx = totalN > 65535 ? new Uint32Array(oldIdx.length + buf.idx.length) : new Uint16Array(oldIdx.length + buf.idx.length);
  nextIdx.set(oldIdx, 0); nextIdx.set(buf.idx, oldIdx.length);
  geo.setIndex(new BufferAttribute(nextIdx, 1)); geo.computeVertexNormals(); weldSmoothNormals(geo, totalN);
  if (!Array.isArray(garment.material)) {
    garment.material = garment.material.clone();
    garment.material.vertexColors = true;
  }
  return collarIn;
}
