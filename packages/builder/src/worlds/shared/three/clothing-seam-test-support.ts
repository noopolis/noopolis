// Measures cloth-to-skin boundary smoothness (<= 4 mm) at collar and cuffs, plus collar-to-neck gap (<= 4 mm)
// and zero interior shirt pixels between band and neck skin across 8 orbit directions (~1 mm/px).
import { PerspectiveCamera, SkinnedMesh, Vector3, type Object3D } from "three";
import { measure3dCollarGapMm } from "./clothing-collar-gap-test-support.ts";
import type { IdTriSource } from "./clothing-id-pass-test-support.ts";

export interface SeamRoughness {
  collarMm: number; cuffLMm: number; cuffRMm: number;
  collarGapMm: number; collarShirtBetweenPx: number; collarSlitPx: number; worstDir: number;
}

interface CollarZoomMetrics { roughMm: number; shirtBetweenPx: number; slitPx: number; airGapMm: number }
interface ZoneSpec {
  name: "collar" | "cuffL" | "cuffR"; center: Vector3; axis: Vector3; radiusM: number;
  triMask?: Map<IdTriSource, Uint8Array>; bandOverride?: Map<IdTriSource, Uint8Array>;
}

function rasterZoomSeam(sources: readonly IdTriSource[], zone: ZoneSpec, yaw: number, mScale: number): CollarZoomMetrics {
  const size = 256, N = size * size, fov = 24, dist = zone.radiusM * 5.2 * mScale;
  const cam = new PerspectiveCamera(fov, 1, .02 * mScale, 20 * mScale);
  cam.position.set(zone.center.x + Math.sin(yaw) * dist, zone.center.y + .02 * mScale, zone.center.z + Math.cos(yaw) * dist);
  cam.lookAt(zone.center); cam.updateMatrixWorld(true);

  const zFull = new Float32Array(N).fill(Infinity), idFull = new Uint8Array(N);
  const view = cam.projectionMatrix.clone().multiply(cam.matrixWorldInverse), viewOnly = cam.matrixWorldInverse;
  const vc = new Vector3(), va = new Vector3(), vb = new Vector3(), vc2 = new Vector3();
  const cx0 = zone.center.x, cy0 = zone.center.y, cz0 = zone.center.z, cullR2 = Math.pow((zone.radiusM + .22) * mScale, 2);

  for (const src of sources) {
    const pos = src.positions, idx = src.indices, tCount = idx.length / 3;
    const mask = zone.triMask?.get(src), bandOv = zone.bandOverride?.get(src);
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
      if (Math.abs(area) < 1e-6 || (area >= 0 && !src.doubleSided)) continue;
      const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(size - 1, Math.ceil(Math.max(ax, bx, cx)));
      const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(size - 1, Math.ceil(Math.max(ay, by, cy)));
      if (x0 > x1 || y0 > y1) continue;
      const pid = bandOv && bandOv[t] ? 8 : (src.triPartId ? src.triPartId[t]! : src.partId), invA = 1 / area;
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
  if (aLen < 8) return { roughMm: 0, shirtBetweenPx: 0, slitPx: 0, airGapMm: 0 };
  const ax = adx / aLen, ay = ady / aLen, tx = -ay, ty = ax;
  const mmPerPx = ((2 * pa.z * Math.tan((fov * Math.PI) / 360)) / size / mScale) * 1000;
  const maxAlongPx = (zone.name === "collar" ? 32 : 20) / Math.max(mmPerPx, .1);
  const maxAcrossPx = (zone.name === "collar" ? 95 : 38) / Math.max(mmPerPx, .1);
  const sx1 = Math.round(ax), sy1 = Math.round(ay), sx2 = Math.round(ax * 2), sy2 = Math.round(ay * 2);

  // Collar checks: (a) shirt pixel visible between band (8) and neck skin (1|6); (b) enclosed air hoop gap.
  let shirtBetweenPx = 0, slitPx = 0, airGapMm = 0;
  if (zone.name === "collar" && zone.bandOverride?.size) {
    // Border flood-fill over background (0) so open sky outside the neck is separated from enclosed collar air hoops.
    const openSky = new Uint8Array(N), q = new Int32Array(N);
    let qh = 0, qt = 0;
    const seedSky = (at: number) => { if (!openSky[at] && idFull[at] === 0) { openSky[at] = 1; q[qt++] = at; } };
    for (let x = 0; x < size; x++) { seedSky(x); seedSky((size - 1) * size + x); }
    for (let y = 0; y < size; y++) { seedSky(y * size); seedSky(y * size + size - 1); }
    while (qh < qt) {
      const p = q[qh++]!, px = p % size, py = (p - px) / size;
      if (px > 0) seedSky(p - 1);
      if (px + 1 < size) seedSky(p + 1);
      if (py > 0) seedSky(p - size);
      if (py + 1 < size) seedSky(p + size);
    }
    const stepUpMax = Math.ceil(24 / Math.max(mmPerPx, .2)), stepOutMax = Math.ceil(36 / Math.max(mmPerPx, .2));
    const maxCollarAlong = 48 / Math.max(mmPerPx, .2), maxCollarAcross = 105 / Math.max(mmPerPx, .2);
    // (c) Any skin, or an opening over 4 mm high and deep, between the outer band edge (above) and the shirt right below it.
    const slitMax = Math.ceil(14 / Math.max(mmPerPx, .2));
    const firstCloth = (x: number, y: number, ux: number, uy: number, reach = slitMax): number => {
      for (let k = 1; k <= reach; k++) {
        const nx = Math.round(x + ux * k), ny = Math.round(y + uy * k);
        if (nx < 0 || nx >= size || ny < 0 || ny >= size) return -1;
        const nat = ny * size + nx;
        if (idFull[nat] === 2 || idFull[nat] === 8) return k;
      }
      return -1;
    };
    const openUnderBand = (x: number, y: number): boolean => {
      const up = firstCloth(x, y, ax, ay), down = firstCloth(x, y, -ax, -ay);
      if (up < 0 || down < 0) return false;
      if (idFull[y * size + x] === 0) {
        const sides = [firstCloth(x, y, tx, ty), firstCloth(x, y, -tx, -ty)].filter((k) => k > 0);
        if (Math.min(up + down - 1, ...sides) * mmPerPx <= 4) return false;
      }
      const above = Math.round(y + ay * up) * size + Math.round(x + ax * up), below = Math.round(y - ay * down) * size + Math.round(x - ax * down);
      if (idFull[y * size + x] !== 0) {
        // Skin of a hand in front, or the bare neck itself above the inner edge, is not a slit.
        const wide = Math.ceil(60 / Math.max(mmPerPx, .2));
        if (Math.abs(zFull[y * size + x]! - zFull[above]!) > .03 * mScale) return false;
        if (firstCloth(x, y, tx, ty, wide) < 0 || firstCloth(x, y, -tx, -ty, wide) < 0) return false;
      }
      return idFull[above] === 8 && idFull[below] === 2 && Math.abs(zFull[above]! - zFull[below]!) < .03 * mScale;
    };
    for (let y = 2; y < size - 2; y++) {
      for (let x = 2; x < size - 2; x++) {
        const at = y * size + x, id = idFull[at]!;
        if (id === 0 || id === 1 || id === 6) { if (openUnderBand(x, y)) slitPx++; continue; }
        if (id !== 2 && id !== 8) continue;
        const dx = x - pa.x, dy = y - pa.y, along = dx * ax + dy * ay, across = dx * tx + dy * ty;
        if (Math.abs(along) > maxCollarAlong || Math.abs(across) > maxCollarAcross) continue;
        const z = zFull[at]!;
        if (Math.abs(z - pa.z) > .09 * mScale) continue;
        if (id === 2) {
          // Shirt pixel lies between band and neck skin iff neck skin (1|6) lies above (+axis) and band (8) lies below (-axis).
          let seesSkinUp = false, seesBandDown = false;
          for (let k = 1; k <= stepUpMax; k++) {
            const nx = Math.round(x + ax * k), ny = Math.round(y + ay * k);
            if (nx < 0 || nx >= size || ny < 0 || ny >= size) break;
            const nat = ny * size + nx, nid = idFull[nat]!;
            if (nid === 8) break;
            if ((nid === 1 || nid === 6) && Math.abs(zFull[nat]! - z) < .024 * mScale) { seesSkinUp = true; break; }
            if (nid !== 2) break;
          }
          if (!seesSkinUp) continue;
          for (let k = 1; k <= stepOutMax; k++) {
            const dx1 = Math.round(x - ax * k), dy1 = Math.round(y - ay * k);
            if (dx1 < 0 || dx1 >= size || dy1 < 0 || dy1 >= size) break;
            const dat = dy1 * size + dx1, did = idFull[dat]!;
            if (did === 8 && Math.abs(zFull[dat]! - z) < .036 * mScale) { seesBandDown = true; break; }
            if (did !== 2 && did !== 0) break;
          }
          if (seesBandDown) shirtBetweenPx++;
        } else if (along < 14 / Math.max(mmPerPx, .2)) {
          // Enclosed background air hole strictly inside the collar band zone (not upper ear/hair crease).
          const inSign = across >= 0 ? -1 : 1;
          let airRun = 0;
          for (let k = 1; k <= stepOutMax; k++) {
            const ix = Math.round(x + tx * inSign * k), iy = Math.round(y + ty * inSign * k);
            if (ix < 0 || ix >= size || iy < 0 || iy >= size) break;
            const iat = iy * size + ix, iid = idFull[iat]!;
            if (iid === 0 && !openSky[iat]) airRun++;
            else if ((iid === 1 || iid === 6) && airRun >= 3 && Math.abs(zFull[iat]! - z) < .020 * mScale) {
              airGapMm = Math.max(airGapMm, airRun * mmPerPx);
              break;
            } else if (iid === 8 && airRun === 0) continue;
            else break;
          }
        }
      }
    }
  }

  const pts: [number, number][] = [];
  for (let y = 2; y < size - 2; y++) {
    for (let x = 2; x < size - 2; x++) {
      const at = y * size + x, id = idFull[at]!;
      if (id !== 2 && id !== 4 && id !== 8) continue;
      const dx = x - pa.x, dy = y - pa.y, along = dx * ax + dy * ay, across = -dx * ay + dy * ax;
      if (Math.abs(along) > maxAlongPx || Math.abs(across) > maxAcrossPx) continue;
      const z = zFull[at]!;
      if (Math.abs(z - pa.z) > .07 * mScale) continue;
      const n1 = (y + sy1) * size + (x + sx1), n2 = (y + sy2) * size + (x + sx2);
      const id1 = idFull[n1]!, id2 = idFull[n2]!;
      if (((id1 === 1 || id1 === 6) && Math.abs(zFull[n1]! - z) < .024 * mScale) || ((id2 === 1 || id2 === 6) && Math.abs(zFull[n2]! - z) < .024 * mScale)) {
        pts.push([across, along]);
      }
    }
  }
  if (pts.length < 14) return { roughMm: 0, shirtBetweenPx, slitPx, airGapMm };

  pts.sort((a, b) => a[0] - b[0]);
  const bins: { t: number; v: number }[] = [];
  for (let i = 0; i < pts.length;) {
    const ti = Math.round(pts[i]![0]), vs: number[] = [];
    while (i < pts.length && Math.round(pts[i]![0]) === ti) { vs.push(pts[i]![1]); i++; }
    vs.sort((a, b) => a - b);
    bins.push({ t: ti, v: vs[vs.length >> 1]! });
  }
  const maxStepPx = 8 / Math.max(mmPerPx, .1);
  let bestStart = 0, bestLen = 1, curStart = 0;
  for (let i = 1; i <= bins.length; i++) {
    if (i === bins.length || bins[i]!.t - bins[i - 1]!.t > 2 || Math.abs(bins[i]!.v - bins[i - 1]!.v) > maxStepPx) {
      if (i - curStart > bestLen) { bestStart = curStart; bestLen = i - curStart; }
      curStart = i;
    }
  }
  const run = bins.slice(bestStart, bestStart + bestLen);
  if (run.length < 12) return { roughMm: 0, shirtBetweenPx, slitPx, airGapMm };

  const lo = Math.max(2, Math.floor(run.length * .16)), hi = Math.min(run.length - 3, Math.ceil(run.length * .84));
  const winPx = Math.max(5, Math.round(14 / Math.max(mmPerPx, .2)));
  let maxDev = 0;
  for (let i = lo; i <= hi; i++) {
    let s0 = 0, s1 = 0, s2 = 0, s3 = 0, s4 = 0, sy = 0, sxy = 0, sx2y = 0;
    const x0 = run[i]!.t;
    for (let j = Math.max(0, i - winPx); j <= Math.min(run.length - 1, i + winPx); j++) {
      const dx = run[j]!.t - x0; if (Math.abs(dx) > winPx) continue;
      const y = run[j]!.v, d2 = dx * dx;
      s0 += 1; s1 += dx; s2 += d2; s3 += d2 * dx; s4 += d2 * d2; sy += y; sxy += dx * y; sx2y += d2 * y;
    }
    if (s0 < 5) continue;
    const dMain = s0 * (s2 * s4 - s3 * s3) - s1 * (s1 * s4 - s2 * s3) + s2 * (s1 * s3 - s2 * s2);
    const fit = Math.abs(dMain) > 1e-4 ? (sy * (s2 * s4 - s3 * s3) - s1 * (sxy * s4 - sx2y * s3) + s2 * (sxy * s3 - sx2y * s2)) / dMain : sy / s0;
    const devMm = Math.abs(run[i]!.v - fit) * mmPerPx;
    if (devMm > maxDev) maxDev = devMm;
  }
  return { roughMm: maxDev, shirtBetweenPx, slitPx, airGapMm };
}

/** Measure cloth-to-skin roughness, collar-to-neck gap (<= 4 mm), and interior shirt pixels across all 8 views. */
export function measureCollarCuffSmoothness(holder: Object3D, sources: readonly IdTriSource[]): SeamRoughness {
  let expNode: SkinnedMesh | null = null;
  const sleeves: SkinnedMesh[] = [], meshList: SkinnedMesh[] = [];
  holder.traverseVisible((n) => {
    if (!(n instanceof SkinnedMesh)) return;
    n.skeleton.update();
    if (n.geometry.getAttribute("position") && n.geometry.index) meshList.push(n);
    if (n.name === "Exposed") expNode = n;
    else if (/^(top|jacket|coat)$/i.test(n.name)) sleeves.push(n);
  });
  if (!expNode || !sleeves.length) return { collarMm: 0, cuffLMm: 0, cuffRMm: 0, collarGapMm: 0, collarShirtBetweenPx: 0, collarSlitPx: 0, worstDir: 0 };
  const byName = new Map((expNode as SkinnedMesh).skeleton.bones.map((b) => [b.name, b.getWorldPosition(new Vector3())]));
  const get = (n: string): Vector3 | undefined => byName.get(n) ?? byName.get(n.replace(".", ""));
  const neck = get("neck01") ?? get("head"), spine = get("spine02") ?? get("spine01");
  const uaL = get("upperarm.L"), lrL = get("lowerarm.L"), wrL = get("wrist.L");
  const uaR = get("upperarm.R"), lrR = get("lowerarm.R"), wrR = get("wrist.R");
  const mScale = Math.max(.1, (expNode as SkinnedMesh).getWorldScale(new Vector3()).y);
  const armScale = uaL && lrL ? Math.max(.2, uaL.distanceTo(lrL) / .27) : mScale;

  const sideMask = (side: "L" | "R"): Map<IdTriSource, Uint8Array> => {
    const map = new Map<IdTriSource, Uint8Array>(), armRe = new RegExp(`^(upperarm|lowerarm|twist|wrist|finger).*${side}$`, "i");
    for (let i = 0; i < Math.min(meshList.length, sources.length); i++) {
      const m = meshList[i]!, src = sources[i]!;
      const si = m.geometry.getAttribute("skinIndex"), sw = m.geometry.getAttribute("skinWeight");
      if (!si || !sw) continue;
      const bn = m.skeleton.bones.map((b) => b.name), vOk = new Uint8Array(si.count);
      for (let v = 0; v < si.count; v++) {
        let w = 0; for (let j = 0; j < 4; j++) if (armRe.test(bn[si.getComponent(v, j)] ?? "")) w += sw.getComponent(v, j);
        if (w > .25) vOk[v] = 1;
      }
      const tCount = src.indices.length / 3, keep = new Uint8Array(tCount);
      for (let t = 0; t < tCount; t++) if (vOk[src.indices[t * 3]!] || vOk[src.indices[t * 3 + 1]!] || vOk[src.indices[t * 3 + 2]!]) keep[t] = 1;
      map.set(src, keep);
    }
    return map;
  };
  const maskL = sideMask("L"), maskR = sideMask("R"), bandOverride = new Map<IdTriSource, Uint8Array>();
  let expSrc: IdTriSource | undefined, topSrc: IdTriSource | undefined, topBandTris: Uint8Array | undefined;
  for (let i = 0; i < Math.min(meshList.length, sources.length); i++) {
    const m = meshList[i]!, src = sources[i]!;
    if (m.name === "Exposed") expSrc = src;
    if (m.name.toLowerCase() === "top" && neck) {
      topSrc = src;
      const col = m.geometry.getAttribute("color");
      if (col) {
        const tCount = src.indices.length / 3, flags = new Uint8Array(tCount), pos = src.positions, idx = src.indices, maxR2 = Math.pow(.18 * mScale, 2);
        let hits = 0;
        for (let t = 0; t < tCount; t++) {
          const a = idx[t * 3]!, b = idx[t * 3 + 1]!, c = idx[t * 3 + 2]!;
          if (a === b || b === c || c === a || col.getX(a) >= .92 || col.getX(b) >= .92 || col.getX(c) >= .92) continue;
          const mx = (pos[a * 3]! + pos[b * 3]! + pos[c * 3]!) / 3 - neck.x;
          const my = (pos[a * 3 + 1]! + pos[b * 3 + 1]! + pos[c * 3 + 1]!) / 3 - neck.y;
          const mz = (pos[a * 3 + 2]! + pos[b * 3 + 2]! + pos[c * 3 + 2]!) / 3 - neck.z;
          if (mx * mx + my * my + mz * mz <= maxR2) { flags[t] = 1; hits++; }
        }
        if (hits > 0) { bandOverride.set(src, flags); topBandTris = flags; }
      }
    }
  }

  const zones: ZoneSpec[] = [];
  let collarGapMm = 0;
  if (neck && spine) {
    const neckAxis = neck.clone().sub(spine).normalize();
    zones.push({ name: "collar", center: neck.clone().addScaledVector(neckAxis, -.04 * mScale), axis: neckAxis, radiusM: .11, bandOverride });
    if (expSrc && topSrc && topBandTris) collarGapMm = measure3dCollarGapMm(expSrc, topSrc, topBandTris, neck, neckAxis, mScale);
  }
  const addCuff = (name: "cuffL" | "cuffR", ua?: Vector3, lr?: Vector3, wr?: Vector3, side?: "L" | "R") => {
    if (!ua || !lr || !wr || !side) return;
    const len0 = ua.distanceTo(lr), d0 = lr.clone().sub(ua).normalize(), d1 = wr.clone().sub(lr).normalize();
    const re = new RegExp(`^(upperarm|lowerarm|twist|wrist).*${side}$`, "i"), v = new Vector3();
    let maxS = 0;
    for (const g of sleeves) {
      const sp = g.geometry.getAttribute("position"), si = g.geometry.getAttribute("skinIndex"), sw = g.geometry.getAttribute("skinWeight"), bn = g.skeleton.bones.map((b) => b.name);
      for (let i = 0; i < sp.count; i++) {
        let aw = 0; for (let j = 0; j < 4; j++) if (re.test(bn[si.getComponent(i, j)] ?? "")) aw += sw.getComponent(i, j);
        if (aw < .3) continue;
        g.getVertexPosition(i, v).applyMatrix4(g.matrixWorld);
        const p1 = v.clone().sub(lr).dot(d1);
        maxS = Math.max(maxS, p1 > 0 ? len0 + p1 : Math.max(0, v.clone().sub(ua).dot(d0)));
      }
    }
    if (maxS < .04 * mScale) return;
    const isLong = maxS > len0 + .05 * mScale;
    zones.push({ name, center: isLong ? lr.clone().addScaledVector(d1, maxS - len0) : ua.clone().addScaledVector(d0, maxS), axis: isLong ? d1 : d0, radiusM: .075, triMask: side === "L" ? maskL : maskR });
  };
  addCuff("cuffL", uaL, lrL, wrL, "L"); addCuff("cuffR", uaR, lrR, wrR, "R");

  let collarMm = 0, cuffLMm = 0, cuffRMm = 0, collarShirtBetweenPx = 0, collarSlitPx = 0, worstDir = 0, worstAny = 0;
  for (let d = 0; d < 8; d++) {
    const yaw = (d * Math.PI) / 4;
    for (const zn of zones) {
      const m = rasterZoomSeam(sources, zn, yaw, zn.name === "collar" ? mScale : armScale);
      if (zn.name === "collar") {
        if (m.roughMm > collarMm) collarMm = m.roughMm;
        if (m.shirtBetweenPx > collarShirtBetweenPx) { collarShirtBetweenPx = m.shirtBetweenPx; worstDir = d * 45; }
        if (m.slitPx > collarSlitPx) { collarSlitPx = m.slitPx; worstDir = d * 45; }
        if (m.airGapMm > collarGapMm) { collarGapMm = m.airGapMm; worstDir = d * 45; }
      }
      if (zn.name === "cuffL" && m.roughMm > cuffLMm) cuffLMm = m.roughMm;
      if (zn.name === "cuffR" && m.roughMm > cuffRMm) cuffRMm = m.roughMm;
      if (m.roughMm > worstAny) { worstAny = m.roughMm; worstDir = d * 45; }
    }
  }
  return { collarMm, cuffLMm, cuffRMm, collarGapMm, collarShirtBetweenPx, collarSlitPx, worstDir };
}
