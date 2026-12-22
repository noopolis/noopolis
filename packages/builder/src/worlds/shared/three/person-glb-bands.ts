// Closed same-mesh collar (18 mm) and cuff (25 mm long-sleeve / 18 mm short-sleeve) bands for GLB garments.
// Appends watertight bands directly into the garment's BufferGeometry with slightly darker vertex colour (0.84) and
// cloth UV so cut neckline and cuff edges stay smooth (< 4 mm) in every pose with zero extra draw calls.
import { BufferAttribute, BufferGeometry, SkinnedMesh, Vector3, type Material } from "three";
import { cloneGeo } from "./person-glb-sleeve-fit.ts";

interface BandAppend {
  pos: number[];
  uv: number[];
  col: number[];
  si: number[];
  sw: number[];
  idx: number[];
  baseVert: number;
}

const BAND_SHADE = .84;

function boneIdxOf(bones: readonly { name: string }[], names: readonly string[]): number {
  for (const n of names) {
    const i = bones.findIndex((b) => b.name === n || b.name === n.replace(".", ""));
    if (i >= 0) return i;
  }
  return 0;
}

/** Fit low-frequency circular harmonic (modes 0..harmonics) over N uniform angular bins. */
function smoothHarmonic(vals: readonly number[], harmonics: 1 | 2): Float32Array {
  const n = vals.length, out = new Float32Array(n);
  let a0 = 0, a1 = 0, b1 = 0, a2 = 0, b2 = 0;
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2, v = vals[k]!;
    a0 += v;
    a1 += v * Math.cos(th); b1 += v * Math.sin(th);
    if (harmonics === 2) { a2 += v * Math.cos(2 * th); b2 += v * Math.sin(2 * th); }
  }
  a0 /= n; a1 = (2 * a1) / n; b1 = (2 * b1) / n; a2 = (2 * a2) / n; b2 = (2 * b2) / n;
  for (let k = 0; k < n; k++) {
    const th = (k / n) * Math.PI * 2;
    out[k] = a0 + a1 * Math.cos(th) + b1 * Math.sin(th) + (harmonics === 2 ? a2 * Math.cos(2 * th) + b2 * Math.sin(2 * th) : 0);
  }
  return out;
}

function medianUv(geo: BufferGeometry, indices: readonly number[]): [number, number] {
  const uv = geo.getAttribute("uv") as BufferAttribute | undefined;
  if (!uv || !indices.length) return [.5, .5];
  const us: number[] = [], vs: number[] = [];
  for (const i of indices) { us.push(uv.getX(i)); vs.push(uv.getY(i)); }
  us.sort((a, b) => a - b); vs.sort((a, b) => a - b);
  return [us[us.length >> 1]!, vs[vs.length >> 1]!];
}

// Append a smooth tube (closed 4-ring band when `closed=true`, or open sleeve bridge when `closed=false`).
function emitRings(
  buf: BandAppend,
  rings: readonly (readonly Vector3[])[],
  ringWeights: readonly (readonly [number, number, number, number])[],
  uvPair: readonly [number, number],
  invWorld: SkinnedMesh["matrixWorld"],
  shade: number,
  closed: boolean,
): void {
  const segs = rings[0]!.length, base = buf.baseVert + buf.pos.length / 3, p = new Vector3();
  for (let r = 0; r < rings.length; r++) {
    const ring = rings[r]!, wts = ringWeights[r]!;
    for (let k = 0; k < segs; k++) {
      p.copy(ring[k]!).applyMatrix4(invWorld);
      buf.pos.push(p.x, p.y, p.z); buf.uv.push(uvPair[0], uvPair[1]); buf.col.push(shade, shade, shade);
      buf.si.push(wts[0], wts[2], 0, 0); buf.sw.push(wts[1], wts[3], 0, 0);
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

/** Build a smooth closed 18 mm collar band around the neck on `top` and tuck jagged raw neckline spikes inside it. */
function buildCollarBand(
  garment: SkinnedMesh,
  exposed: SkinnedMesh,
  gVerts: Vector3[],
  expVerts: readonly Vector3[],
  buf: BandAppend,
  tucked: Map<number, Vector3>,
): void {
  const bones = garment.skeleton.bones;
  const neckBone = bones.find((b) => b.name === "neck01") ?? bones.find((b) => b.name === "head");
  if (!neckBone) return;
  const neckIdx = bones.indexOf(neckBone);
  const parentIdx = bones.findIndex((b) => b === neckBone.parent);
  const spineIdx = parentIdx >= 0 ? parentIdx : boneIdxOf(bones, ["spine01", "spine02"]);
  const neck = neckBone.getWorldPosition(new Vector3());

  const S = 24;
  const binOf = (x: number, z: number): number => {
    const a = Math.atan2(-(z - neck.z), x - neck.x);
    return Math.floor((((a < 0 ? a + Math.PI * 2 : a) / (Math.PI * 2)) * S)) % S;
  };
  const topMaxY = new Float32Array(S).fill(-Infinity);
  const collarVerts: number[] = [];
  for (let i = 0; i < gVerts.length; i++) {
    const p = gVerts[i]!, r = Math.hypot(p.x - neck.x, p.z - neck.z);
    if (r < .135 && p.y > neck.y - .15 && p.y < neck.y + .055) {
      collarVerts.push(i);
      const b = binOf(p.x, p.z);
      if (p.y > topMaxY[b]!) topMaxY[b] = p.y;
    }
  }
  const validY = [...topMaxY].filter((y) => y > -Infinity);
  if (validY.length < 8) return;
  const medY = validY.slice().sort((a, b) => a - b)[validY.length >> 1]!;
  for (let k = 0; k < S; k++) if (topMaxY[k]! < -1e6) topMaxY[k] = medY;

  const ySmooth = smoothHarmonic([...topMaxY], 1);
  // Measure neck skin radius around the smooth neckline so the collar band clears skin cleanly at every angle.
  const skinR = new Float32Array(S).fill(0);
  for (const p of expVerts) {
    const r = Math.hypot(p.x - neck.x, p.z - neck.z);
    if (r > .14 || p.y < medY - .05 || p.y > medY + .04) continue;
    const b = binOf(p.x, p.z);
    if (Math.abs(p.y - ySmooth[b]!) < .026 && r > skinR[b]!) skinR[b] = r;
  }
  const validSkin = [...skinR].filter((r) => r > 0);
  const fbSkin = validSkin.length ? validSkin.reduce((a, b) => a + b, 0) / validSkin.length : .062;
  const rawR = new Float32Array(S);
  for (let k = 0; k < S; k++) {
    const sk = skinR[k]! > 0 ? skinR[k]! : fbSkin;
    rawR[k] = sk + .011;
  }
  const rSmooth = smoothHarmonic([...rawR], 2);
  let rBias = 0;
  for (let k = 0; k < S; k++) {
    const sk = skinR[k]! > 0 ? skinR[k]! : fbSkin;
    rBias = Math.max(rBias, (sk + .0055) - rSmooth[k]!);
  }

  // Tuck jagged raw collar vertices strictly below and inside the smooth closed collar band.
  const bandH = .018;
  for (const i of collarVerts) {
    const p = gVerts[i]!, b = binOf(p.x, p.z);
    const yT = ySmooth[b]! + .003, yB = yT - bandH, rO = rSmooth[b]! + rBias;
    const dx = p.x - neck.x, dz = p.z - neck.z, r = Math.hypot(dx, dz);
    if (p.y > yB - .004 && r < rO + .034) {
      const ny = Math.min(p.y, yT - .005);
      const nr = r > .01 ? Math.min(r, rO - .002) : r;
      if (ny < p.y - 1e-4 || nr < r - 1e-4) {
        const s = r > 1e-5 ? nr / r : 1;
        const pt = new Vector3(neck.x + dx * s, ny, neck.z + dz * s);
        gVerts[i] = pt; tucked.set(i, pt);
      }
    }
  }

  const r0: Vector3[] = [], r1: Vector3[] = [], r2: Vector3[] = [], r3: Vector3[] = [];
  for (let k = 0; k < S; k++) {
    const th = ((k + .5) / S) * Math.PI * 2, cx = Math.cos(th), cz = -Math.sin(th);
    const yT = ySmooth[k]! + .003, yB = yT - bandH;
    const rOut = rSmooth[k]! + rBias;
    const sk = skinR[k]! > 0 ? skinR[k]! : fbSkin;
    const rIn = Math.max(sk + .001, rOut - .005);
    r0.push(new Vector3(neck.x + cx * (rOut + .008), yB - .005, neck.z + cz * (rOut + .008)));
    r1.push(new Vector3(neck.x + cx * rOut, yT, neck.z + cz * rOut));
    r2.push(new Vector3(neck.x + cx * rIn, yT - .002, neck.z + cz * rIn));
    r3.push(new Vector3(neck.x + cx * rIn, yB + .002, neck.z + cz * rIn));
  }
  const wBot = [spineIdx, .60, neckIdx, .40] as const;
  const wTop = [neckIdx, .75, spineIdx, .25] as const;
  emitRings(buf, [r0, r1, r2, r3], [wBot, wTop, wTop, wBot], medianUv(garment.geometry, collarVerts), garment.matrixWorld.clone().invert(), BAND_SHADE, true);
}

/** Build smooth closed 25 mm wrist cuffs (or 18 mm short-sleeve hem bands) on both sleeves and tuck jagged spikes. */
function buildCuffBands(
  garment: SkinnedMesh,
  gVerts: Vector3[],
  expVerts: readonly Vector3[],
  buf: BandAppend,
  tucked: Map<number, Vector3>,
  isOuterJacket: boolean,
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

    const isLong = maxS > len0 + len1 * .45;
    const armScale = Math.min(1, len0 / .26);
    const orig = isLong ? lr : ua, axis = isLong ? d1 : d0, segLen = isLong ? len1 : len0;
    const rawEnd = isLong ? maxS - len0 : maxS;
    const bandLen = (isLong ? .025 : .018) * armScale;
    const sEnd = isLong ? Math.min(segLen * .95, Math.max(rawEnd, segLen * .92)) : Math.min(segLen - .015 * armScale, rawEnd + .003 * armScale);
    const sStart = Math.max(.02 * armScale, sEnd - bandLen);

    // Measure exposed limb skin radius and cloth radius around the cuff span.
    let rSkin = 0;
    const clothRs: number[] = [], nearIds: number[] = [];
    const perp = new Vector3();
    for (const p of expVerts) {
      const s = p.clone().sub(orig).dot(axis);
      if (s < sStart - .012 || s > sEnd + .012) continue;
      perp.copy(p).sub(orig).addScaledVector(axis, -s);
      const r = perp.length();
      if (r < .11 && r > rSkin) rSkin = r;
    }
    for (const i of armVerts) {
      const p = gVerts[i]!, s = p.clone().sub(orig).dot(axis);
      if (s < sStart - .025 || s > sEnd + .02) continue;
      perp.copy(p).sub(orig).addScaledVector(axis, -s);
      const r = perp.length();
      if (r < .12) { clothRs.push(r); nearIds.push(i); }
    }
    clothRs.sort((a, b) => a - b);
    const rCloth = clothRs.length ? clothRs[Math.min(clothRs.length - 1, Math.floor(clothRs.length * .85))]! : .045 * armScale;
    const minR = (isLong ? .044 : .052) * Math.max(.62, armScale);
    const rDist = Math.max(rSkin + (isOuterJacket ? .007 : .0055), rCloth + .0015, minR);
    const rProx = rDist + .002;
    const rIn = Math.max(rSkin + .001, rDist - .0045);

    // Tuck raw sleeve end spikes strictly inside the closed cuff band.
    for (const i of armVerts) {
      const p = gVerts[i]!, s = p.clone().sub(orig).dot(axis);
      if (s < sStart - .004) continue;
      perp.copy(p).sub(orig).addScaledVector(axis, -s);
      const r = perp.length();
      if (r > .12) continue;
      const ns = Math.min(s, sEnd - .007);
      const nr = Math.min(r, rDist - .004);
      if (ns < s - 1e-4 || nr < r - 1e-4) {
        const pt = orig.clone().addScaledVector(axis, ns).addScaledVector(perp, r > 1e-5 ? nr / r : 1);
        gVerts[i] = pt; tucked.set(i, pt);
      }
    }

    // Orthonormal frame (e1, e2, axis) with e1 x e2 = +axis.
    const up = Math.abs(axis.y) < .9 ? new Vector3(0, 1, 0) : new Vector3(1, 0, 0);
    const e1 = new Vector3().crossVectors(up, axis).normalize();
    const e2 = new Vector3().crossVectors(axis, e1).normalize();
    const S = 20;
    const r0: Vector3[] = [], r1: Vector3[] = [], r2: Vector3[] = [], r3: Vector3[] = [];
    const cStart = orig.clone().addScaledVector(axis, sStart);
    const cEnd = orig.clone().addScaledVector(axis, sEnd);
    const cInEnd = orig.clone().addScaledVector(axis, sEnd - .002);
    const cInStart = orig.clone().addScaledVector(axis, sStart + .002);
    for (let k = 0; k < S; k++) {
      const th = (k / S) * Math.PI * 2, rad = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
      r0.push(cStart.clone().addScaledVector(rad, rProx));
      r1.push(cEnd.clone().addScaledVector(rad, rDist));
      r2.push(cInEnd.clone().addScaledVector(rad, rIn));
      r3.push(cInStart.clone().addScaledVector(rad, rIn));
    }
    const uaI = boneIdxOf(bones, ["upperarm." + side, "upperarm" + side]);
    const lrI = boneIdxOf(bones, ["lowerarm." + side, "lowerarm" + side]);
    const twI = boneIdxOf(bones, ["twist." + side, "twist" + side, "lowerarm." + side]);
    const wProx: readonly [number, number, number, number] = isLong ? [twI, .75, lrI, .25] : [uaI, 1, 0, 0];
    const wDist: readonly [number, number, number, number] = isLong ? [twI, 1, 0, 0] : [uaI, 1, 0, 0];
    const uvPair = medianUv(garment.geometry, nearIds), invW = garment.matrixWorld.clone().invert();
    emitRings(buf, [r0, r1, r2, r3], [wProx, wDist, wDist, wProx], uvPair, invW, BAND_SHADE, true);
    // Bridge sparse distal forearms (e.g. restored X-clamped sleeves) smoothly into the cuff band so no blade pinch forms.
    if (isLong && sStart > segLen * .45) {
      let midCount = 0;
      for (const i of armVerts) {
        const s = gVerts[i]!.clone().sub(orig).dot(axis);
        if (s > segLen * .55 && s < sStart - .005) midCount++;
      }
      if (midCount < 14) {
        const b0: Vector3[] = [], b1: Vector3[] = [], b2: Vector3[] = [];
        const sB0 = segLen * .48, sB1 = (sB0 + sStart) * .5, rB0 = rProx + .006 * armScale, rB1 = rProx + .003 * armScale;
        const cB0 = orig.clone().addScaledVector(axis, sB0), cB1 = orig.clone().addScaledVector(axis, sB1);
        for (let k = 0; k < S; k++) {
          const th = (k / S) * Math.PI * 2, rad = e1.clone().multiplyScalar(Math.cos(th)).addScaledVector(e2, Math.sin(th));
          b0.push(cB0.clone().addScaledVector(rad, rB0)); b1.push(cB1.clone().addScaledVector(rad, rB1));
          b2.push(cStart.clone().addScaledVector(rad, rProx - .001));
        }
        emitRings(buf, [b0, b1, b2], [[lrI, .70, twI, .30], [lrI, .45, twI, .55], wProx], uvPair, invW, 1, false);
      }
    }
  }
}

/** Append closed collar and cuff bands into `garment`'s own BufferGeometry & Material (zero extra draw calls). */
export function addCollarAndCuffBands(
  garment: SkinnedMesh,
  exposed: SkinnedMesh,
  cloned: Map<SkinnedMesh, BufferGeometry>,
  owned: Material[],
  opts: { collar: boolean; cuffs: boolean; isOuterJacket?: boolean },
): void {
  const sp0 = garment.geometry.getAttribute("position") as BufferAttribute;
  const idx0 = garment.geometry.index;
  if (!sp0 || !idx0) return;
  const v = new Vector3();
  const gVerts: Vector3[] = [], expVerts: Vector3[] = [];
  for (let i = 0; i < sp0.count; i++) {
    garment.getVertexPosition(i, v).applyMatrix4(garment.matrixWorld);
    gVerts.push(v.clone());
  }
  const spE = exposed.geometry.getAttribute("position") as BufferAttribute;
  for (let i = 0; i < spE.count; i++) {
    exposed.getVertexPosition(i, v).applyMatrix4(exposed.matrixWorld);
    expVerts.push(v.clone());
  }

  const buf: BandAppend = { pos: [], uv: [], col: [], si: [], sw: [], idx: [], baseVert: sp0.count };
  const tucked = new Map<number, Vector3>();
  if (opts.collar) buildCollarBand(garment, exposed, gVerts, expVerts, buf, tucked);
  if (opts.cuffs) buildCuffBands(garment, gVerts, expVerts, buf, tucked, Boolean(opts.isOuterJacket));
  if (!buf.pos.length) return;

  const geo = cloneGeo(garment, cloned);
  const sp = geo.getAttribute("position") as BufferAttribute;
  const invWorld = garment.matrixWorld.clone().invert();
  for (const [i, worldPt] of tucked) {
    v.copy(worldPt).applyMatrix4(invWorld);
    sp.setXYZ(i, v.x, v.y, v.z);
  }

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
  siArr.set(buf.si, origN * 4); swArr.set(buf.sw, origN * 4);
  geo.setAttribute("skinIndex", new BufferAttribute(siArr, 4)); geo.setAttribute("skinWeight", new BufferAttribute(swArr, 4));
  const colOld = geo.getAttribute("color") as BufferAttribute | undefined, colArr = new Float32Array(totalN * 3);
  for (let i = 0; i < origN; i++) {
    colArr[i * 3] = colOld ? colOld.getX(i) : 1; colArr[i * 3 + 1] = colOld ? colOld.getY(i) : 1; colArr[i * 3 + 2] = colOld ? colOld.getZ(i) : 1;
  }
  colArr.set(buf.col, origN * 3); geo.setAttribute("color", new BufferAttribute(colArr, 3));
  for (const key of ["position", "normal", "color"] as const) {
    const list = geo.morphAttributes[key]; if (!list) continue;
    geo.morphAttributes[key] = list.map((attr) => {
      const next = new Float32Array(totalN * attr.itemSize);
      for (let i = 0; i < origN; i++) for (let j = 0; j < attr.itemSize; j++) next[i * attr.itemSize + j] = attr.getComponent(i, j);
      return new BufferAttribute(next, attr.itemSize);
    });
  }
  const oldIdx = geo.index!.array;
  const nextIdx = totalN > 65535 ? new Uint32Array(oldIdx.length + buf.idx.length) : new Uint16Array(oldIdx.length + buf.idx.length);
  nextIdx.set(oldIdx, 0); nextIdx.set(buf.idx, oldIdx.length);
  geo.setIndex(new BufferAttribute(nextIdx, 1)); geo.computeVertexNormals();
  if (!Array.isArray(garment.material)) {
    const mat = owned.includes(garment.material) ? garment.material : garment.material.clone();
    if (mat !== garment.material) { garment.material = mat; owned.push(mat); }
    mat.vertexColors = true; mat.needsUpdate = true;
  }
}
