// Measures cloth-to-skin boundary smoothness (mm deviation from each seam's own smoothed curve) at the collar and
// cuffs across 8 orbit directions using zoomed linear-depth ID-pass renders (~1 mm/px).
import { PerspectiveCamera, SkinnedMesh, Vector3, type Object3D } from "three";
import type { IdTriSource } from "./clothing-id-pass-test-support.ts";

export interface SeamRoughness {
  collarMm: number;
  cuffLMm: number;
  cuffRMm: number;
  worstDir: number;
}

interface ZoneSpec {
  name: "collar" | "cuffL" | "cuffR";
  center: Vector3;
  axis: Vector3;
  radiusM: number;
  triMask?: Map<IdTriSource, Uint8Array>;
}

// Rasterize zoomed ID-pass around `target` at ~1 mm/px (256x256 over a ~0.26 m frustum) and measure max deviation (mm)
// of the cloth-to-skin boundary pixels from their own locally smoothed quadratic curve.
function rasterZoomSeam(
  sources: readonly IdTriSource[],
  zone: ZoneSpec,
  yaw: number,
  mScale: number,
): number {
  const size = 256, N = size * size, fov = 24;
  const dist = zone.radiusM * 5.2 * mScale;
  const cam = new PerspectiveCamera(fov, 1, .02 * mScale, 20 * mScale);
  cam.position.set(
    zone.center.x + Math.sin(yaw) * dist,
    zone.center.y + .02 * mScale,
    zone.center.z + Math.cos(yaw) * dist,
  );
  cam.lookAt(zone.center);
  cam.updateMatrixWorld(true);

  const zFull = new Float32Array(N).fill(Infinity);
  const idFull = new Uint8Array(N);
  const view = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse);
  const viewOnly = cam.matrixWorldInverse;
  const vc = new Vector3();

  const cx0 = zone.center.x, cy0 = zone.center.y, cz0 = zone.center.z;
  const cullR2 = Math.pow((zone.radiusM + .07) * mScale, 2);
  for (const src of sources) {
    const pos = src.positions, idx = src.indices, tCount = idx.length / 3;
    const mask = zone.triMask?.get(src);
    const va = new Vector3(), vb = new Vector3(), vc2 = new Vector3();
    for (let t = 0; t < tCount; t++) {
      if (mask && !mask[t]) continue;
      const a = idx[t * 3]!, b = idx[t * 3 + 1]!, c = idx[t * 3 + 2]!;
      if (a === b || b === c || c === a) continue;
      const ax0 = pos[a * 3]!, ay0 = pos[a * 3 + 1]!, az0 = pos[a * 3 + 2]!;
      const bx0 = pos[b * 3]!, by0 = pos[b * 3 + 1]!, bz0 = pos[b * 3 + 2]!;
      const cx1 = pos[c * 3]!, cy1 = pos[c * 3 + 1]!, cz1 = pos[c * 3 + 2]!;
      const mx = (ax0 + bx0 + cx1) / 3 - cx0, my = (ay0 + by0 + cy1) / 3 - cy0, mz = (az0 + bz0 + cz1) / 3 - cz0;
      if (mx * mx + my * my + mz * mz > cullR2) continue;
      vc.set(ax0, ay0, az0); va.copy(vc).applyMatrix4(view); vc.applyMatrix4(viewOnly);
      const ax = (va.x * .5 + .5) * size, ay = (.5 - va.y * .5) * size, za = -vc.z;
      vc.set(bx0, by0, bz0); vb.copy(vc).applyMatrix4(view); vc.applyMatrix4(viewOnly);
      const bx = (vb.x * .5 + .5) * size, by = (.5 - vb.y * .5) * size, zb = -vc.z;
      vc.set(cx1, cy1, cz1); vc2.copy(vc).applyMatrix4(view); vc.applyMatrix4(viewOnly);
      const cx = (vc2.x * .5 + .5) * size, cy = (.5 - vc2.y * .5) * size, zc = -vc.z;
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 1e-6) continue;
      if (area >= 0 && !src.doubleSided) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
      if (x0 > x1 || y0 > y1) continue;
      const pid = src.triPartId ? src.triPartId[t]! : src.partId;
      const invA = 1 / area;
      for (let y = y0; y <= y1; y++) {
        const py = y + .5;
        for (let x = x0; x <= x1; x++) {
          const px = x + .5;
          const wa = ((bx - px) * (cy - py) - (cx - px) * (by - py)) * invA;
          if (wa < 0) continue;
          const wb = ((cx - px) * (ay - py) - (ax - px) * (cy - py)) * invA;
          if (wb < 0 || wa + wb > 1) continue;
          const z = wa * za + wb * zb + (1 - wa - wb) * zc;
          if (z <= .01 * mScale) continue;
          const at = y * size + x;
          if (z < zFull[at]!) { zFull[at] = z; idFull[at] = pid; }
        }
      }
    }
  }

  const proj = (p: Vector3) => {
    const q = p.clone().applyMatrix4(view), c = p.clone().applyMatrix4(viewOnly);
    return { x: (q.x * .5 + .5) * size, y: (.5 - q.y * .5) * size, z: -c.z };
  };
  const pa = proj(zone.center), pb = proj(zone.center.clone().addScaledVector(zone.axis, .05 * mScale));
  const adx = pb.x - pa.x, ady = pb.y - pa.y, aLen = Math.hypot(adx, ady);
  // Skip views looking straight down the tube axis (seam is foreshortened into a circle rather than a line).
  if (aLen < 8) return 0;
  const ax = adx / aLen, ay = ady / aLen;
  const tanHalf = Math.tan((fov * Math.PI) / 360);
  const mmPerPx = ((2 * pa.z * tanHalf) / size / mScale) * 1000;
  const maxAlongPx = (zone.name === "collar" ? 32 : 20) / Math.max(mmPerPx, .1);
  const maxAcrossPx = (zone.name === "collar" ? 95 : 38) / Math.max(mmPerPx, .1);
  const sx1 = Math.round(ax), sy1 = Math.round(ay), sx2 = Math.round(ax * 2), sy2 = Math.round(ay * 2);

  const pts: [number, number][] = [];
  for (let y = 2; y < size - 2; y++) {
    for (let x = 2; x < size - 2; x++) {
      const at = y * size + x, id = idFull[at]!;
      if (id !== 2 && id !== 4) continue;
      const dx = x - pa.x, dy = y - pa.y;
      const along = dx * ax + dy * ay;
      const across = -dx * ay + dy * ax;
      if (Math.abs(along) > maxAlongPx || Math.abs(across) > maxAcrossPx) continue;
      const z = zFull[at]!;
      if (Math.abs(z - pa.z) > .07 * mScale) continue;
      // Require actual skin (1 or 6, never hair=7) strictly on the +axis (distal/neck) side of the cloth pixel.
      const n1 = (y + sy1) * size + (x + sx1), n2 = (y + sy2) * size + (x + sx2);
      const id1 = idFull[n1]!, id2 = idFull[n2]!;
      const ok1 = (id1 === 1 || id1 === 6) && Math.abs(zFull[n1]! - z) < .024 * mScale;
      const ok2 = (id2 === 1 || id2 === 6) && Math.abs(zFull[n2]! - z) < .024 * mScale;
      if (!ok1 && !ok2) continue;
      pts.push([across, along]);
    }
  }
  if (pts.length < 14) return 0;

  // Group into 1-px bins along the seam tangent (`across`), keeping the skin-side boundary pixel per bin.
  pts.sort((a, b) => a[0] - b[0]);
  const bins: { t: number; v: number }[] = [];
  for (let i = 0; i < pts.length;) {
    const ti = Math.round(pts[i]![0]), vs: number[] = [];
    while (i < pts.length && Math.round(pts[i]![0]) === ti) { vs.push(pts[i]![1]); i++; }
    vs.sort((a, b) => a - b);
    bins.push({ t: ti, v: vs[vs.length >> 1]! });
  }
  // Keep the longest contiguous run where adjacent steps jump by <= 8 mm (isolates the seam curve from unrelated edges).
  const maxStepPx = 8 / Math.max(mmPerPx, .1);
  let bestStart = 0, bestLen = 1, curStart = 0;
  for (let i = 1; i <= bins.length; i++) {
    const split = i === bins.length || bins[i]!.t - bins[i - 1]!.t > 2 || Math.abs(bins[i]!.v - bins[i - 1]!.v) > maxStepPx;
    if (split) {
      if (i - curStart > bestLen) { bestStart = curStart; bestLen = i - curStart; }
      curStart = i;
    }
  }
  const run = bins.slice(bestStart, bestStart + bestLen);
  if (run.length < 12) return 0;

  // Trim 16% at both grazing silhouette ends where the cylinder wraps around the limb/neck.
  const lo = Math.max(2, Math.floor(run.length * .16));
  const hi = Math.min(run.length - 3, Math.ceil(run.length * .84));
  const winPx = Math.max(5, Math.round(14 / Math.max(mmPerPx, .2)));
  let maxDev = 0;
  for (let i = lo; i <= hi; i++) {
    // Fit local quadratic over [i - winPx, i + winPx] so smooth curved necklines/cuffs have ~0 mm error while spikes fail.
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, sy = 0, sxy = 0, sx2y = 0;
    const x0 = run[i]!.t;
    for (let j = Math.max(0, i - winPx); j <= Math.min(run.length - 1, i + winPx); j++) {
      const dx = run[j]!.t - x0;
      if (Math.abs(dx) > winPx) continue;
      const y = run[j]!.v, d2 = dx * dx;
      s0 += 1; s1 += dx; s2 += d2; s3 += d2 * dx; s4 += d2 * d2;
      sy += y; sxy += dx * y; sx2y += d2 * y;
    }
    if (s0 < 5) continue;
    // Solve 3x3 normal equations for intercept c0 at dx = 0 via Cramer's rule.
    const dMain = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s2 * s3) + s2 * (s1 * s3 - s2 * s2);
    const fit = Math.abs(dMain) > 1e-4
      ? (sy * (s2 * s4 - s3 * s3) - s1 * (sxy * s4 - sx2y * s3) + s2 * (sxy * s3 - sx2y * s2)) / dMain
      : sy / s0;
    const devMm = Math.abs(run[i]!.v - fit) * mmPerPx;
    if (devMm > maxDev) maxDev = devMm;
  }
  return maxDev;
}

/** Measure worst cloth-to-skin boundary roughness (mm) at collar and both cuffs across all 8 directions. */
export function measureCollarCuffSmoothness(holder: Object3D, sources: readonly IdTriSource[]): SeamRoughness {
  let expNode: SkinnedMesh | null = null;
  const sleeves: SkinnedMesh[] = [];
  holder.traverseVisible((n) => {
    if (!(n instanceof SkinnedMesh)) return;
    n.skeleton.update();
    if (n.name === "Exposed") expNode = n;
    else if (/^(top|jacket|coat)$/i.test(n.name)) sleeves.push(n);
  });
  if (!expNode || !sleeves.length) return { collarMm: 0, cuffLMm: 0, cuffRMm: 0, worstDir: 0 };
  const byName = new Map((expNode as SkinnedMesh).skeleton.bones.map((b) => [b.name, b.getWorldPosition(new Vector3())]));
  const get = (n: string): Vector3 | undefined => byName.get(n) ?? byName.get(n.replace(".", ""));
  const neck = get("neck01") ?? get("head");
  const spine = get("spine02") ?? get("spine01");
  const uaL = get("upperarm.L"), lrL = get("lowerarm.L"), wrL = get("wrist.L");
  const uaR = get("upperarm.R"), lrR = get("lowerarm.R"), wrR = get("wrist.R");
  const mScale = uaL && lrL ? Math.max(.2, uaL.distanceTo(lrL) / .27) : 1;

  // Build per-side arm triangle masks so cuff checks isolate sleeve-to-wrist seams from unrelated hip/torso hems.
  const meshList: SkinnedMesh[] = [];
  holder.traverseVisible((n) => {
    if (!(n instanceof SkinnedMesh)) return;
    if (n.geometry.getAttribute("position") && n.geometry.index) meshList.push(n);
  });
  const sideMask = (side: "L" | "R"): Map<IdTriSource, Uint8Array> => {
    const map = new Map<IdTriSource, Uint8Array>();
    const armRe = new RegExp(`^(upperarm|lowerarm|twist|wrist|finger).*${side}$`, "i");
    for (let i = 0; i < Math.min(meshList.length, sources.length); i++) {
      const m = meshList[i]!, src = sources[i]!;
      const si = m.geometry.getAttribute("skinIndex"), sw = m.geometry.getAttribute("skinWeight");
      if (!si || !sw) continue;
      const bn = m.skeleton.bones.map((b) => b.name);
      const vOk = new Uint8Array(si.count);
      for (let v = 0; v < si.count; v++) {
        let w = 0;
        for (let j = 0; j < 4; j++) if (armRe.test(bn[si.getComponent(v, j)] ?? "")) w += sw.getComponent(v, j);
        if (w > .25) vOk[v] = 1;
      }
      const tCount = src.indices.length / 3, keep = new Uint8Array(tCount);
      for (let t = 0; t < tCount; t++) {
        const a = src.indices[t * 3]!, b = src.indices[t * 3 + 1]!, c = src.indices[t * 3 + 2]!;
        if (vOk[a] || vOk[b] || vOk[c]) keep[t] = 1;
      }
      map.set(src, keep);
    }
    return map;
  };
  const maskL = sideMask("L"), maskR = sideMask("R");

  const zones: ZoneSpec[] = [];
  if (neck && spine) {
    const neckAxis = neck.clone().sub(spine).normalize();
    zones.push({ name: "collar", center: neck.clone().addScaledVector(neckAxis, -.04 * mScale), axis: neckAxis, radiusM: .11 });
  }
  const addCuff = (name: "cuffL" | "cuffR", ua?: Vector3, lr?: Vector3, wr?: Vector3, side?: "L" | "R") => {
    if (!ua || !lr || !wr || !side) return;
    const len0 = ua.distanceTo(lr), d0 = lr.clone().sub(ua).normalize(), d1 = wr.clone().sub(lr).normalize();
    const re = new RegExp(`^(upperarm|lowerarm|twist|wrist).*${side}$`, "i"), v = new Vector3();
    let maxS = 0;
    for (const g of sleeves) {
      const sp = g.geometry.getAttribute("position"), si = g.geometry.getAttribute("skinIndex"), sw = g.geometry.getAttribute("skinWeight");
      const bn = g.skeleton.bones.map((b) => b.name);
      for (let i = 0; i < sp.count; i++) {
        let aw = 0;
        for (let j = 0; j < 4; j++) if (re.test(bn[si.getComponent(i, j)] ?? "")) aw += sw.getComponent(i, j);
        if (aw < .3) continue;
        g.getVertexPosition(i, v).applyMatrix4(g.matrixWorld);
        const p1 = v.clone().sub(lr).dot(d1);
        const s = p1 > 0 ? len0 + p1 : Math.max(0, v.clone().sub(ua).dot(d0));
        if (s > maxS) maxS = s;
      }
    }
    if (maxS < .04 * mScale) return;
    const isLong = maxS > len0 + .05 * mScale;
    const center = isLong ? lr.clone().addScaledVector(d1, maxS - len0) : ua.clone().addScaledVector(d0, maxS);
    zones.push({ name, center, axis: isLong ? d1 : d0, radiusM: .075, triMask: side === "L" ? maskL : maskR });
  };
  addCuff("cuffL", uaL, lrL, wrL, "L");
  addCuff("cuffR", uaR, lrR, wrR, "R");

  let collarMm = 0, cuffLMm = 0, cuffRMm = 0, worstDir = 0, worstAny = 0;
  for (let d = 0; d < 8; d++) {
    const yaw = (d * Math.PI) / 4;
    for (const zn of zones) {
      const dev = rasterZoomSeam(sources, zn, yaw, mScale);
      if (zn.name === "collar" && dev > collarMm) collarMm = dev;
      if (zn.name === "cuffL" && dev > cuffLMm) cuffLMm = dev;
      if (zn.name === "cuffR" && dev > cuffRMm) cuffRMm = dev;
      if (dev > worstAny) { worstAny = dev; worstDir = d * 45; }
    }
  }
  return { collarMm, cuffLMm, cuffRMm, worstDir };
}
