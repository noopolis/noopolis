// Closed same-mesh collar and cuff bands for GLB garments with UV-seam normal welding and zero extra draw calls.
import { BufferAttribute, BufferGeometry, SkinnedMesh, Vector3, type Material } from "three";
import { BAND_SHADE, boneIdxOf, emitWeightedRings, medianUv, type BandAppend, type W4 } from "./person-glb-band-mesh.ts";
import { buildCollarBand } from "./person-glb-collar.ts";
import { cloneGeo } from "./person-glb-sleeve-fit.ts";

/** Build smooth closed 25 mm wrist cuffs (or 18 mm short-sleeve hem bands) and bridge sparse forearms cleanly. */
function buildCuffBands(
  garment: SkinnedMesh, gVerts: Vector3[], expVerts: readonly Vector3[],
  buf: BandAppend, tucked: Map<number, Vector3>, isOuterJacket: boolean,
): void {
  const bones = garment.skeleton.bones;
  const posByName = new Map(bones.map((b) => [b.name, b.getWorldPosition(new Vector3())]));
  const getPos = (n: string): Vector3 | undefined => posByName.get(n) ?? posByName.get(n.replace(".", ""));
  const si = garment.geometry.getAttribute("skinIndex") as BufferAttribute;
  const sw = garment.geometry.getAttribute("skinWeight") as BufferAttribute;
  const bNames = bones.map((b) => b.name);

  for (const side of ["L", "R"] as const) {
    const ua = getPos("upperarm." + side), lr = getPos("lowerarm." + side), wr = getPos("wrist." + side);
    if (!ua || !lr || !wr) continue;
    const len0 = ua.distanceTo(lr), len1 = lr.distanceTo(wr);
    if (len0 < .05 || len1 < .05) continue;
    const d0 = lr.clone().sub(ua).normalize(), d1 = wr.clone().sub(lr).normalize();
    const armRe = new RegExp(`^(upperarm|lowerarm|twist|wrist).*${side}$`, "i");
    const armVerts: number[] = [];
    let maxS = 0;
    for (let i = 0; i < gVerts.length; i++) {
      let aw = 0;
      for (let j = 0; j < 4; j++) if (armRe.test(bNames[si.getComponent(i, j)] ?? "")) aw += sw.getComponent(i, j);
      if (aw < .3) continue;
      armVerts.push(i);
      const p = gVerts[i]!, p1 = p.clone().sub(lr).dot(d1);
      const s = p1 > 0 ? len0 + p1 : Math.max(0, p.clone().sub(ua).dot(d0));
      if (s > maxS) maxS = s;
    }
    if (maxS < .05 || armVerts.length < 10) continue;

    const isLong = maxS > len0 + len1 * .45, armScale = Math.min(1, len0 / .26);
    const orig = isLong ? lr : ua, axis = isLong ? d1 : d0, segLen = isLong ? len1 : len0;
    const rawEnd = isLong ? maxS - len0 : maxS, bandLen = (isLong ? .025 : .018) * armScale;
    const sEnd = isLong ? Math.min(segLen * .95, Math.max(rawEnd, segLen * .92)) : Math.min(segLen - .015 * armScale, rawEnd + .003 * armScale);
    const sStart = Math.max(.02 * armScale, sEnd - bandLen);

    let rSkin = 0;
    const clothRs: number[] = [], nearIds: number[] = [], perp = new Vector3();
    for (const p of expVerts) {
      const s = p.clone().sub(orig).dot(axis);
      if (s < sStart - .012 || s > sEnd + .012) continue;
      perp.copy(p).sub(orig).addScaledVector(axis, -s);
      if (perp.length() < .11 && perp.length() > rSkin) rSkin = perp.length();
    }
    for (const i of armVerts) {
      const p = gVerts[i]!, s = p.clone().sub(orig).dot(axis);
      if (s < sStart - .025 || s > sEnd + .02) continue;
      perp.copy(p).sub(orig).addScaledVector(axis, -s);
      if (perp.length() < .12) { clothRs.push(perp.length()); nearIds.push(i); }
    }
    clothRs.sort((a, b) => a - b);
    const rCloth = clothRs.length ? clothRs[Math.min(clothRs.length - 1, Math.floor(clothRs.length * .85))]! : .045 * armScale;
    const minR = (isLong ? .044 : .052) * Math.max(.62, armScale);
    const rDist = Math.max(rSkin + (isOuterJacket ? .007 : .0055), rCloth + .0015, minR);
    const rProx = rDist + .002, rIn = Math.max(rSkin + .001, rDist - .0045);

    let midCount = 0;
    if (isLong && sStart > segLen * .45) {
      for (const i of armVerts) { const s = gVerts[i]!.clone().sub(orig).dot(axis); if (s > segLen * .55 && s < sStart - .005) midCount++; }
    }
    const needsBridge = isLong && sStart > segLen * .45 && midCount < 14, sB0 = segLen * .32;
    for (const i of armVerts) {
      const p = gVerts[i]!, s = p.clone().sub(orig).dot(axis);
      if (s < (needsBridge ? sB0 + .015 : sStart - .004)) continue;
      perp.copy(p).sub(orig).addScaledVector(axis, -s);
      const r = perp.length();
      if (r > .12) continue;
      const ns = Math.min(s, sEnd - .013), nr = Math.min(r, rDist - .005);
      if (ns < s - 1e-4 || nr < r - 1e-4) {
        const pt = orig.clone().addScaledVector(axis, ns).addScaledVector(perp, r > 1e-5 ? nr / r : 1);
        gVerts[i] = pt; tucked.set(i, pt);
      }
    }

    const up = Math.abs(axis.y) < .9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    const e1 = new Vector3().crossVectors(up, axis).normalize(), e2 = new Vector3().crossVectors(axis, e1).normalize();
    const S = 20, r0: Vector3[] = [], r1: Vector3[] = [], r2: Vector3[] = [], r3: Vector3[] = [];
    const cStart = orig.clone().addScaledVector(axis, sStart), cEnd = orig.clone().addScaledVector(axis, sEnd);
    const cInEnd = orig.clone().addScaledVector(axis, sEnd - .002), cInStart = orig.clone().addScaledVector(axis, sStart + .002);
    for (let k = 0; k < S; k++) {
      const th = (k / S) * Math.PI * 2, rad = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
      r0.push(cStart.clone().addScaledVector(rad, rProx)); r1.push(cEnd.clone().addScaledVector(rad, rDist));
      r2.push(cInEnd.clone().addScaledVector(rad, rIn)); r3.push(cInStart.clone().addScaledVector(rad, rIn));
    }
    const uaI = boneIdxOf(bones, ["upperarm." + side, "upperarm" + side]);
    const lrI = boneIdxOf(bones, ["lowerarm." + side, "lowerarm" + side]);
    const twI = boneIdxOf(bones, ["twist." + side, "twist" + side, "lowerarm." + side]);
    const mkW = (i0: number, w0: number, i1 = 0, w1 = 0): W4[] => Array.from({ length: S }, () => [i0, i1, 0, 0, w0, w1, 0, 0] as W4);
    const wProx = isLong ? mkW(twI, .75, lrI, .25) : mkW(uaI, 1), wDist = isLong ? mkW(twI, 1) : mkW(uaI, 1);
    const uvPair = medianUv(garment.geometry, nearIds), invW = garment.matrixWorld.clone().invert();
    emitWeightedRings(buf, [r0, r1, r2, r3], [wProx, wDist, wDist, wProx], uvPair, invW, BAND_SHADE, true);
    if (needsBridge) {
      // The first ring sits right below the elbow: sparse sleeves fold inward there and would show a dark slit.
      const bE: Vector3[] = [], b0: Vector3[] = [], b1: Vector3[] = [], b2: Vector3[] = [];
      const sB1 = (sB0 + sStart) * .5, rB0 = rProx + .004 * armScale, rB1 = rProx + .002 * armScale;
      const cE = orig.clone().addScaledVector(axis, segLen * .03), rE = rB0 + .012 * armScale;
      const cB0 = orig.clone().addScaledVector(axis, sB0), cB1 = orig.clone().addScaledVector(axis, sB1);
      for (let k = 0; k < S; k++) {
        const th = (k / S) * Math.PI * 2, rad = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
        bE.push(cE.clone().addScaledVector(rad, rE)); b0.push(cB0.clone().addScaledVector(rad, rB0)); b1.push(cB1.clone().addScaledVector(rad, rB1));
        b2.push(cStart.clone().addScaledVector(rad, rProx - .001));
      }
      emitWeightedRings(buf, [bE, b0, b1, b2], [mkW(lrI, .70, uaI, .30), mkW(lrI, .82, twI, .18), mkW(lrI, .50, twI, .50), wProx], uvPair, invW, 1, false);
    }
  }
}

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

/** Append closed collar and cuff bands into `garment`'s own BufferGeometry & Material (zero extra draw calls). */
export function addCollarAndCuffBands(
  garment: SkinnedMesh, exposed: SkinnedMesh, cloned: Map<SkinnedMesh, BufferGeometry>,
  owned: Material[], opts: { collar: boolean; cuffs: boolean; isOuterJacket?: boolean },
): Vector3[] {
  const sp0 = garment.geometry.getAttribute("position") as BufferAttribute, idx0 = garment.geometry.index;
  if (!sp0 || !idx0) return [];
  const v = new Vector3(), gVerts: Vector3[] = [], expVerts: Vector3[] = [];
  for (let i = 0; i < sp0.count; i++) { garment.getVertexPosition(i, v).applyMatrix4(garment.matrixWorld); gVerts.push(v.clone()); }
  const spE = exposed.geometry.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < spE.count; i++) { exposed.getVertexPosition(i, v).applyMatrix4(exposed.matrixWorld); expVerts.push(v.clone()); }

  const buf: BandAppend = { pos: [], uv: [], col: [], si: [], sw: [], idx: [], baseVert: sp0.count };
  const tucked = new Map<number, Vector3>(), dropTris = new Set<number>(), tuckedW = new Map<number, W4>();
  const collarIn = opts.collar ? buildCollarBand(garment, exposed, gVerts, expVerts, buf, tucked, dropTris, tuckedW) : [];
  if (opts.cuffs) buildCuffBands(garment, gVerts, expVerts, buf, tucked, Boolean(opts.isOuterJacket));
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
  const oldIdx = geo.index!.array.slice() as Uint16Array | Uint32Array;
  for (const t of dropTris) { const a = oldIdx[t * 3]!; oldIdx[t * 3 + 1] = a; oldIdx[t * 3 + 2] = a; }
  const nextIdx = totalN > 65535 ? new Uint32Array(oldIdx.length + buf.idx.length) : new Uint16Array(oldIdx.length + buf.idx.length);
  nextIdx.set(oldIdx, 0); nextIdx.set(buf.idx, oldIdx.length);
  geo.setIndex(new BufferAttribute(nextIdx, 1)); geo.computeVertexNormals(); weldSmoothNormals(geo, origN);
  if (!Array.isArray(garment.material)) {
    const mat = owned.includes(garment.material) ? garment.material : garment.material.clone();
    if (mat !== garment.material) { garment.material = mat; owned.push(mat); }
    mat.vertexColors = true; mat.needsUpdate = true;
  }
  return collarIn;
}
