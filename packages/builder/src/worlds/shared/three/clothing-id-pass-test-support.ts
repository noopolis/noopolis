// Flat-colour 640 px 8-direction ID-pass rasterizer for clothing-fit verification (plain Node, no WebGL/lighting).
// Draws body skin red (1), inner top blue (2), trousers green (3), outer coat/jacket gold (4), shoes purple (5),
// and head/hands/hair grey (6), then counts skin/slit holes inside garment outlines and inner-through-outer poke-through.
import { PerspectiveCamera, SkinnedMesh, Vector3, type Object3D } from "three";
import type { CityMesh } from "./city-mesh.ts";

export interface IdTriSource {
  positions: Float32Array;
  indices: Uint16Array | Uint32Array;
  partId: number;
  /** Optional per-triangle override (e.g. distinguish head/hand skin from covered torso/limb skin). */
  triPartId?: Uint8Array | undefined;
  doubleSided?: boolean | undefined;
}

export interface IdPassResult {
  skinHoles: number;
  slitHoles: number;
  innerThruOuter: number;
  rgba?: Uint8Array | undefined;
}

export const ID_PALETTE: readonly [number, number, number][] = [
  [18, 20, 26],    // 0: background
  [235, 36, 36],   // 1: body skin (red)
  [44, 130, 246],  // 2: top / shirt (blue)
  [36, 186, 86],   // 3: trousers / lower (green)
  [240, 184, 34],  // 4: outer jacket / coat / skirt / dress (gold)
  [158, 72, 224],  // 5: shoes (purple)
  [152, 158, 168], // 6: uncovered skin (head/neck/hands/bare forearms)
  [112, 118, 128], // 7: hair / eyes / brows / accessories
];

const skinHeadHandRe = /^(head|eye|hair|wrist|finger)/;
const garmentPartId = (name: string): number => {
  const n = name.toLowerCase();
  if (n === "exposed") return 1;
  if (n === "skin") return 6;
  if (n === "top") return 2;
  if (n === "trousers") return 3;
  if (n === "jacket" || n === "coat" || n === "skirt" || n === "dress") return 4;
  if (n === "shoes") return 5;
  return 7;
};

/** Extract posed world-space triangles from a GLB character scene for flat-colour ID-pass rasterization. */
export function extractGlbIdSources(scene: Object3D, bare?: ReadonlySet<string>): IdTriSource[] {
  scene.updateMatrixWorld(true);
  const out: IdTriSource[] = [], v = new Vector3();
  // Measure each sleeve's furthest posed reach along shoulder->elbow and elbow->wrist so bare wrists / short-sleeve
  // forearms strictly past the cuff are treated as uncovered extremities (6), while all covered skin stays red (1).
  let expNode: SkinnedMesh | null = null;
  const sleeveGarments: SkinnedMesh[] = [];
  scene.traverseVisible((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    node.skeleton.update();
    const nm = node.name.toLowerCase();
    if (nm === "exposed") expNode = node;
    else if (nm === "top" || nm === "jacket" || nm === "coat") sleeveGarments.push(node);
  });
  const cuffReach = new Map<"L" | "R", { seg0: [Vector3, Vector3]; seg1: [Vector3, Vector3]; maxS: number; hasForearm: boolean }>();
  const neckPos = new Vector3();
  const collarBins = new Float32Array(16).fill(-Infinity);
  const cBin = (x: number, z: number): number => Math.floor(((Math.atan2(z - neckPos.z, x - neckPos.x) + Math.PI) / (2 * Math.PI)) * 16) & 15;
  let mScale = 1;
  const ankles: Vector3[] = [];
  scene.traverse((node) => { if ("isBone" in node && /^foot/.test(node.name)) ankles.push(node.getWorldPosition(new Vector3())); });
  if (expNode && sleeveGarments.length) {
    const bones = (expNode as SkinnedMesh).skeleton.bones;
    const byName = new Map(bones.map((b) => [b.name, b.getWorldPosition(new Vector3())]));
    const get = (n: string): Vector3 | undefined => byName.get(n) ?? byName.get(n.replace(".", ""));
    const ua0 = get("upperarm.L"), lr0 = get("lowerarm.L");
    if (ua0 && lr0) mScale = Math.max(.2, ua0.distanceTo(lr0) / .27);
    const neckB = get("neck01") ?? get("head");
    if (neckB) {
      neckPos.copy(neckB);
      for (const g of sleeveGarments) {
        const sp = g.geometry.getAttribute("position");
        for (let i = 0; i < sp.count; i++) {
          g.getVertexPosition(i, v).applyMatrix4(g.matrixWorld);
          if (Math.hypot(v.x - neckPos.x, v.z - neckPos.z) < .16 * mScale && v.y > neckPos.y - .20 * mScale && v.y < neckPos.y + .08 * mScale) {
            const b = cBin(v.x, v.z);
            if (v.y > collarBins[b]!) collarBins[b] = v.y;
          }
        }
      }
      const valid = [...collarBins].filter((y) => y > -Infinity);
      const fb = valid.length ? Math.min(...valid) : neckPos.y - .06 * mScale;
      for (let i = 0; i < 16; i++) if (collarBins[i]! < -1e6) collarBins[i] = fb;
    }
    for (const side of ["L", "R"] as const) {
      const ua = get("upperarm." + side), lr = get("lowerarm." + side), wr = get("wrist." + side);
      if (!ua || !lr || !wr) continue;
      const len0 = ua.distanceTo(lr), d0 = lr.clone().sub(ua).normalize(), d1 = wr.clone().sub(lr).normalize();
      const armPos = (pt: Vector3): number => {
        const p1 = pt.clone().sub(lr).dot(d1);
        return p1 > 0 ? len0 + p1 : Math.max(0, pt.clone().sub(ua).dot(d0));
      };
      let maxS = 0, hasForearm = false;
      const sideRe = new RegExp(`^(upperarm|lowerarm|twist|wrist).*${side}$`, "i");
      const foreRe = new RegExp(`^(lowerarm|twist).*${side}$`, "i");
      for (const g of sleeveGarments) {
        const sp = g.geometry.getAttribute("position"), si = g.geometry.getAttribute("skinIndex"), sw = g.geometry.getAttribute("skinWeight");
        const gBones = g.skeleton.bones.map((b) => b.name);
        for (let i = 0; i < sp.count; i++) {
          let armW = 0, fW = 0;
          for (let j = 0; j < 4; j++) {
            const bnJ = gBones[si.getComponent(i, j)] ?? "", wJ = sw.getComponent(i, j);
            if (sideRe.test(bnJ)) armW += wJ;
            if (foreRe.test(bnJ)) fW += wJ;
          }
          if (fW > .25) hasForearm = true;
          if (armW < .3) continue;
          g.getVertexPosition(i, v).applyMatrix4(g.matrixWorld);
          maxS = Math.max(maxS, armPos(v));
        }
      }
      if (maxS > .02) cuffReach.set(side, { seg0: [ua, lr], seg1: [lr, wr], maxS, hasForearm });
    }
  }

  scene.traverseVisible((node) => {
    if (!(node instanceof SkinnedMesh)) return;
    const sp = node.geometry.getAttribute("position"), idx = node.geometry.index;
    if (!sp || !idx) return;
    const partId = garmentPartId(node.name);
    const positions = new Float32Array(sp.count * 3);
    for (let i = 0; i < sp.count; i++) {
      node.getVertexPosition(i, v).applyMatrix4(node.matrixWorld);
      positions[i * 3] = v.x; positions[i * 3 + 1] = v.y; positions[i * 3 + 2] = v.z;
    }
    const indices = idx.array instanceof Uint32Array ? idx.array : new Uint16Array(idx.array);
    let triPartId: Uint8Array | undefined;
    if (partId === 1) {
      const si = node.geometry.getAttribute("skinIndex"), sw = node.geometry.getAttribute("skinWeight");
      const bones = node.skeleton.bones.map((b) => b.name);
      const vKeep = new Uint8Array(sp.count);
      const p = new Vector3();
      for (let i = 0; i < sp.count; i++) {
        let hh = 0, best = 0;
        for (let j = 0; j < 4; j++) {
          const w = sw.getComponent(i, j);
          if (w > sw.getComponent(i, best)) best = j;
          if (skinHeadHandRe.test(bones[si.getComponent(i, j)] ?? "")) hh += w;
        }
        if (hh > .45) { vKeep[i] = 1; continue; }
        const bn = bones[si.getComponent(i, best)] ?? "";
        const vx = positions[i * 3]!, vy = positions[i * 3 + 1]!, vz = positions[i * 3 + 2]!;
        if (/^(neck01|spine01|spine02|clavicle)/i.test(bn) && Math.hypot(vx - neckPos.x, vz - neckPos.z) < .16 * mScale) {
          const cy = collarBins[cBin(vx, vz)]!;
          if (vy > cy - .038 * mScale) { vKeep[i] = 1; continue; }
        }
        // The ankle between the shoe and the trouser hem is bare.
        if (/^(foot|shin)/i.test(bn) && ankles.some((a) => Math.hypot(vx - a.x, vy - a.y, vz - a.z) < .1 * mScale)) { vKeep[i] = 1; continue; }
        const m = /^(upperarm|lowerarm|twist|wrist).*(L|R)$/i.exec(bn);
        if (m) {
          const reach = cuffReach.get(m[2]!.toUpperCase() as "L" | "R");
          if (reach) {
            p.set(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!);
            const [ua, lr] = reach.seg0, [, wr] = reach.seg1;
            const len0 = ua.distanceTo(lr), d0 = lr.clone().sub(ua).normalize(), d1 = wr.clone().sub(lr).normalize();
            if (!reach.hasForearm && /^(lowerarm|twist|wrist)/i.test(bn)) { vKeep[i] = 1; continue; }
            const p1 = p.clone().sub(lr).dot(d1);
            const s = p1 > 0 ? len0 + p1 : Math.max(0, p.clone().sub(ua).dot(d0));
            const cuffPad = !reach.hasForearm ? .075 : .045; // how far a view into the opening of a cuff reaches
            if (s > reach.maxS - cuffPad * mScale) vKeep[i] = 1;
          }
        }
      }
      triPartId = new Uint8Array(indices.length / 3);
      for (let t = 0; t < triPartId.length; t++) {
        const a = indices[t * 3]!, b = indices[t * 3 + 1]!, c = indices[t * 3 + 2]!;
        triPartId[t] = (vKeep[a] || vKeep[b] || vKeep[c] || bare?.has(`${a},${b},${c}`)) ? 6 : 1;
      }
    }
    const mat = Array.isArray(node.material) ? node.material[0] : node.material;
    out.push({ positions, indices, partId, triPartId, doubleSided: mat?.side === 2 });
  });
  return out;
}

/** Extract posed triangles from procedural CityMesh parts (e.g. seated coat + trousers on Ingrid Braun). */
export function extractProceduralIdSources(parts: readonly CityMesh[]): IdTriSource[] {
  const out: IdTriSource[] = [];
  for (let pi = 0; pi < parts.length; pi++) {
    const m = parts[pi]!;
    const pts: number[] = [], idx: number[] = [];
    let minY = Infinity, maxY = -Infinity;
    for (const f of m.faces) {
      const n = f.points.length;
      if (n < 3) continue;
      const base = pts.length / 3;
      for (const p of f.points) {
        const y = p[1] ?? 0;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        pts.push(p[0] ?? 0, y, p[2] ?? 0);
      }
      for (let i = 1; i < n - 1; i++) idx.push(base, base + i, base + i + 1);
    }
    if (!idx.length) continue;
    // Authored person parts order: 0=torso, 1=arms, 2=legs, 3=head, 4+=hat/frames/coat/scarf/bag.
    const isCoat = pi >= 4 && minY > .20 && maxY < .88 && idx.length >= 60;
    const partId = isCoat ? 4 : pi === 2 ? 3 : pi <= 1 ? 2 : 6;
    out.push({ positions: new Float32Array(pts), indices: new Uint32Array(idx), partId, doubleSided: false });
  }
  return out;
}

/** Build 8 orbit cameras around `[cx, cy, cz]` at `dist` metres. */
export function orbitCameras8(cx: number, cy: number, cz: number, dist: number, fov = 32): PerspectiveCamera[] {
  const cams: PerspectiveCamera[] = [];
  for (let k = 0; k < 8; k++) {
    const yaw = (k * Math.PI) / 4;
    const cam = new PerspectiveCamera(fov, 1, .05, 30);
    cam.position.set(cx + Math.sin(yaw) * dist, cy + .08, cz + Math.cos(yaw) * dist);
    cam.lookAt(cx, cy, cz);
    cam.updateMatrixWorld(true);
    cams.push(cam);
  }
  return cams;
}

/** Rasterize one 640 px ID-pass view and count skin holes, slit holes, and inner-through-outer cloth pokes. */
export function renderIdPass(
  sources: readonly IdTriSource[],
  camera: PerspectiveCamera,
  size = 640,
  opts: { checkOuter?: "closed" | "open" | "seatedCoat"; withRgba?: boolean; depthTol?: number } = {},
): IdPassResult {
  const N = size * size;
  const zFull = new Float32Array(N).fill(Infinity);
  const idFull = new Uint8Array(N);
  const zClothMin = new Float32Array(N).fill(Infinity);
  const zClothMax = new Float32Array(N).fill(-Infinity);
  const clothMask = new Uint8Array(N);
  const zOuterMin = new Float32Array(N).fill(Infinity);
  const zOuterMax = new Float32Array(N).fill(-Infinity);
  const view = camera.projectionMatrix.clone().multiply(camera.matrixWorldInverse);
  const viewOnly = camera.matrixWorldInverse;
  const v = new Vector3(), vc = new Vector3();

  for (const src of sources) {
    const vCount = src.positions.length / 3;
    const sx = new Float32Array(vCount), sy = new Float32Array(vCount), sz = new Float32Array(vCount);
    for (let i = 0; i < vCount; i++) {
      vc.set(src.positions[i * 3]!, src.positions[i * 3 + 1]!, src.positions[i * 3 + 2]!);
      v.copy(vc).applyMatrix4(view);
      vc.applyMatrix4(viewOnly);
      sx[i] = (v.x * .5 + .5) * size; sy[i] = (.5 - v.y * .5) * size; sz[i] = -vc.z;
    }
    const idx = src.indices, tCount = idx.length / 3;
    const isGarmentSrc = src.partId >= 2 && src.partId <= 5;
    for (let t = 0; t < tCount; t++) {
      const a = idx[t * 3]!, b = idx[t * 3 + 1]!, c = idx[t * 3 + 2]!;
      if (a === b || b === c || c === a) continue;
      const ax = sx[a]!, ay = sy[a]!, bx = sx[b]!, by = sy[b]!, cx = sx[c]!, cy = sy[c]!;
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-6) continue;
      const pid = src.triPartId ? src.triPartId[t]! : src.partId;
      const front = area < 0; // y-down screen space: CCW world front face has area < 0
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
      if (x0 > x1 || y0 > y1) continue;
      const invA = 1 / area, za = sz[a]!, zb = sz[b]!, zc = sz[c]!;
      const isCloth = isGarmentSrc || (pid >= 2 && pid <= 5);
      const isOuter = pid === 4;
      for (let y = y0; y <= y1; y++) {
        const py = y + .5;
        for (let x = x0; x <= x1; x++) {
          const px = x + .5;
          const wa = ((bx - px) * (cy - py) - (cx - px) * (by - py)) * invA;
          if (wa < 0) continue;
          const wb = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) * invA;
          if (wb < 0 || wa + wb > 1) continue;
          const z = wa * za + wb * zb + (1 - wa - wb) * zc;
          if (z <= .01) continue;
          const at = y * size + x;
          if (isCloth) {
            clothMask[at] = 1;
            if (z < zClothMin[at]!) zClothMin[at] = z;
            if (z > zClothMax[at]!) zClothMax[at] = z;
          }
          if (isOuter) {
            if (z < zOuterMin[at]!) zOuterMin[at] = z;
            if (z > zOuterMax[at]!) zOuterMax[at] = z;
          }
          if ((front || src.doubleSided) && z < zFull[at]!) {
            zFull[at] = z;
            idFull[at] = pid;
          }
        }
      }
    }
  }

  // Border flood-fill through non-garment pixels to detect enclosed holes/slits inside garment outlines.
  const outside = new Uint8Array(N);
  const queue = new Int32Array(N);
  let qh = 0, qt = 0;
  const isSolidCloth = (at: number) => idFull[at]! >= 2 && idFull[at]! <= 5;
  const seed = (at: number) => { if (!outside[at] && !isSolidCloth(at)) { outside[at] = 1; queue[qt++] = at; } };
  for (let x = 0; x < size; x++) { seed(x); seed((size - 1) * size + x); }
  for (let y = 0; y < size; y++) { seed(y * size); seed(y * size + size - 1); }
  while (qh < qt) {
    const p = queue[qh++]!, x = p % size, y = (p - x) / size;
    if (x > 0) seed(p - 1);
    if (x + 1 < size) seed(p + 1);
    if (y > 0) seed(p - size);
    if (y + 1 < size) seed(p + size);
  }

  // Outer-garment flood fill for inner-through-outer detection on closed coats / seated coats / jacket interiors.
  const outerMode = opts.checkOuter ?? "open";
  const outOutside = new Uint8Array(N);
  if (outerMode !== "open") {
    qh = 0; qt = 0;
    const seedO = (at: number) => { if (!outOutside[at] && idFull[at] !== 4) { outOutside[at] = 1; queue[qt++] = at; } };
    for (let x = 0; x < size; x++) { seedO(x); seedO((size - 1) * size + x); }
    for (let y = 0; y < size; y++) { seedO(y * size); seedO(y * size + size - 1); }
    while (qh < qt) {
      const p = queue[qh++]!, x = p % size, y = (p - x) / size;
      if (x > 0) seedO(p - 1);
      if (x + 1 < size) seedO(p + 1);
      if (y > 0) seedO(p - size);
      if (y + 1 < size) seedO(p + size);
    }
  }

  let skinHoles = 0, slitHoles = 0, innerThruOuter = 0;
  const depthTol = opts.depthTol ?? .025;
  for (let p = 0; p < N; p++) {
    const id = idFull[p]!;
    // 1. Body skin (red = 1) enclosed inside cloth OR poking out in front of a cloth surface within depthTol behind it.
    if (id === 1) {
      if (!outside[p]) skinHoles++;
      else if (clothMask[p] && zClothMin[p]! <= zFull[p]! + depthTol && zClothMax[p]! >= zFull[p]! - depthTol) skinHoles++;
    }
    // 2. Background slit enclosed inside a garment where double-sided cloth covers the pixel (ripped UV seam / flipped face).
    if (id === 0 && !outside[p] && clothMask[p]) slitHoles++;
    // 3. Inner garment showing through outer garment.
    if (outerMode === "closed" && id === 2 && (!outOutside[p] || (zOuterMin[p]! <= zFull[p]! + depthTol && zOuterMax[p]! >= zFull[p]! - depthTol))) {
      innerThruOuter++;
    } else if (outerMode === "seatedCoat" && id === 3 && zOuterMin[p]! < Infinity && zOuterMin[p]! <= zFull[p]! + depthTol && zOuterMax[p]! >= zFull[p]! - depthTol) {
      innerThruOuter++;
    }
  }

  let rgba: Uint8Array | undefined;
  if (opts.withRgba) {
    rgba = new Uint8Array(N * 4);
    for (let p = 0; p < N; p++) {
      const [r, g, b] = ID_PALETTE[idFull[p]!] ?? ID_PALETTE[0]!;
      rgba[p * 4] = r; rgba[p * 4 + 1] = g; rgba[p * 4 + 2] = b; rgba[p * 4 + 3] = 255;
    }
  }
  return { skinHoles, slitHoles, innerThruOuter, rgba };
}
