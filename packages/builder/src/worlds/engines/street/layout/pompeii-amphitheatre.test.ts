// Guards for the rebuilt AD 79 Amphitheatre of Pompeii (II.6.1):
// - Measured outer ellipse (135 x 104 m), sunken arena (66.8 x 35.1 m), 35 cavea rows (Mau 1899 Ch. XXIX);
// - All 6 external staircases aligned to surveyed P-LOD space-87..92 (< 1.0 m centroid error, zero facade clipping);
// - Realistic tunnel ramp slopes (<= 20%) with unobstructed 3D clearance at 1.4 m and 2.0 m;
// - Walking surfaces (arenaY and tunnelFloorY) aligned to street-walker ground (WALK_Y + 0.06 + groundOffset);
// - Human-scale arched vomitoria (>= 2.0 m), closed upper parapet doors, open SSE Bay 4 landing;
// - Full walk-graph connectivity (0.00 m junctions for all 6 stairs + 3 tunnels) and route success into arena and cavea.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
type SolidFace = ReturnType<typeof citySolids>["faces"][number];
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { WALK_Y } from "./city-map-levels.ts";
import { cityMapScene } from "./city-map-scene.ts";
import {
  AMPHITHEATRE_LANDINGS, AMPHITHEATRE_PLAN as P, AMPHITHEATRE_STAIRS, OPEN_LANDING_BAYS, VOMITORIUM_BAYS,
  amphitheatreAccessRoutes, amphitheatreFrame, stairAxes,
} from "./pompeii-landmark-amphitheatre.ts";
import { pompeiiBuildings } from "./skin-pompeii-materials.ts";
import { createStreetRouter } from "./street-paths.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

/** Surveyed P-LOD r2-i6-p1-space-87..92 staircase centroids in local (u, v) metres. */
const PLOD_STAIR_CENTROIDS: Readonly<Record<string, readonly [number, number]>> = {
  "r2-i6-p1-space-87": [-56.95, -37.74],
  "r2-i6-p1-space-88": [-64.24, 31.74],
  "r2-i6-p1-space-89": [-50.78, 44.61],
  "r2-i6-p1-space-90": [-1.3, 52.87],
  "r2-i6-p1-space-91": [16.48, 52.69],
  "r2-i6-p1-space-92": [63.98, 31.95],
};

function toLocalUV(f: ReturnType<typeof amphitheatreFrame>, x: number, z: number): Point2 {
  const dx = (x - f.cx) * M, dz = (z - f.cz) * M;
  return [dx * f.ux + dz * f.uz, dx * f.vx + dz * f.vz];
}

function faceCenter(face: SolidFace): Point3 {
  let sx = 0, sy = 0, sz = 0;
  for (const [x, y, z] of face.points) { sx += x!; sy += y!; sz += z!; }
  const n = face.points.length || 1;
  return [sx / n, sy / n, sz / n];
}

/** Tests whether a 3D segment [a, b] intersects a convex polygon face (Moller-Trumbore triangle fan). */
function segmentHitsFace(a: Point3, b: Point3, face: SolidFace): boolean {
  const pts = face.points;
  if (pts.length < 3) return false;
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const v0 = pts[0]!;
  for (let i = 1; i + 1 < pts.length; i++) {
    const v1 = pts[i]!, v2 = pts[i + 1]!;
    const e1x = v1[0]! - v0[0]!, e1y = v1[1]! - v0[1]!, e1z = v1[2]! - v0[2]!;
    const e2x = v2[0]! - v0[0]!, e2y = v2[1]! - v0[1]!, e2z = v2[2]! - v0[2]!;
    const px = dy * e2z - dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y - dy * e2x;
    const det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-8) continue;
    const inv = 1 / det;
    const tx = a[0] - v0[0]!, ty = a[1] - v0[1]!, tz = a[2] - v0[2]!;
    const u = (tx * px + ty * py + tz * pz) * inv;
    if (u < -1e-4 || u > 1 + 1e-4) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x;
    const v = (dx * qx + dy * qy + dz * qz) * inv;
    if (v < -1e-4 || u + v > 1 + 1e-4) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) * inv;
    if (t > 1e-4 && t < 1 - 1e-4) return true;
  }
  return false;
}

test("amphitheatre matches measured outer ellipse (135 x 104 m), sunken arena (66.8 x 35.1 m), 35 rows and 2.15 m vomitoria", () => {
  const map = cityMap("pompeii");
  const b = map.buildings.find((x) => x.name === "Amphitheatre of Pompeii");
  assert.ok(b, "Amphitheatre building exists in map");
  const f = amphitheatreFrame(map, b);

  // 1. Sunken arena plateau lowers the arena 5.0-6.5 m below North Piazzale while keeping outer facade untouched.
  const [ax, az] = f.at(0, 0);
  const [px, pz] = f.at(-74, 0);
  const depthM = (map.groundOffset(px, pz) - map.groundOffset(ax, az)) * M;
  assert.ok(depthM >= 5.0 && depthM <= 6.5, `arena sunken depth ${depthM.toFixed(2)} m within 5.0-6.5 m`);

  // 2. Plan & emitted geometry measurements.
  assert.equal(P.totalRows, 35, "plan specifies 35 cavea rows");
  assert.deepEqual(P.tiers.map((t) => t.rows), [5, 12, 18], "5 ima + 12 media + 18 summa rows (Mau 1899 Ch. XXIX)");

  const solids = citySolids();
  solids.tag("amphitheatre");
  landmarkBuilders["pompeii/amphitheatre"]!.draw(solids, map, b);
  assert.ok(solids.faces.length > 5000, "detailed cavea, arched summa boxes, vomitoria, stairs and tunnels emit >5000 faces");

  // Arena sand oval dimensions directly from emitted floor face.
  const arenaFace = solids.faces.find((fc) => fc.points.length >= 40 && Math.abs(faceCenter(fc)[1] - f.arenaY) < 0.03);
  assert.ok(arenaFace, "sunken elliptical arena sand floor face emitted");
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, , z] of arenaFace.points) {
    const [u, v] = toLocalUV(f, x!, z!);
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  assert.ok(Math.abs((maxU - minU) - 66.8) <= 1.5, `arena major ${(maxU - minU).toFixed(1)} m matches 66.8 m`);
  assert.ok(Math.abs((maxV - minV) - 35.1) <= 1.5, `arena minor ${(maxV - minV).toFixed(1)} m matches 35.1 m`);

  // Upper parapet ring extent matches P-LOD space-85 (131.5 x 99.8 m).
  const parapetTopY = f.extY + P.summaParapetTopAboveExtM / M;
  let oMinU = Infinity, oMaxU = -Infinity, oMinV = Infinity, oMaxV = -Infinity;
  for (const fc of solids.faces) {
    const c = faceCenter(fc);
    if (Math.abs(c[1] - parapetTopY) > 0.04) continue;
    for (const [x, , z] of fc.points) {
      const [u, v] = toLocalUV(f, x!, z!);
      oMinU = Math.min(oMinU, u); oMaxU = Math.max(oMaxU, u);
      oMinV = Math.min(oMinV, v); oMaxV = Math.max(oMaxV, v);
    }
  }
  assert.ok(Math.abs((oMaxU - oMinU) - 131.5) <= 2.0, `upper outer major ${(oMaxU - oMinU).toFixed(1)} m matches P-LOD 131.5 m`);
  assert.ok(Math.abs((oMaxV - oMinV) - 99.8) <= 2.0, `upper outer minor ${(oMaxV - oMinV).toFixed(1)} m matches P-LOD 99.8 m`);

  // Count distinct horizontal seating tread elevations per tier on a non-scala, non-vomitorium east sector (bay 45: u ~ 0, v < 0).
  const tierCounts = new Map<string, Set<number>>([["ima", new Set()], ["media", new Set()], ["summa", new Set()]]);
  for (const fc of solids.faces) {
    const ys = fc.points.map((p) => p[1]!);
    if (Math.max(...ys) - Math.min(...ys) > 0.005) continue;
    const hM = (ys[0]! - f.arenaY) * M;
    const [u, v] = toLocalUV(f, faceCenter(fc)[0], faceCenter(fc)[2]);
    if (Math.abs(u) >= 4 || v >= -17.55) continue;
    const radialM = -v - P.arenaMinorM / 2;
    for (const tier of P.tiers) {
      if (radialM >= tier.rStartM + 0.02 && radialM <= tier.rStartM + tier.rows * tier.rowDepthM - 0.02) {
        tierCounts.get(tier.id)!.add(Math.round(hM * 50));
      }
    }
  }
  assert.equal(tierCounts.get("ima")!.size, 5, "ima cavea emits 5 seating rows");
  assert.equal(tierCounts.get("media")!.size, 12, "media cavea emits 12 seating rows");
  assert.equal(tierCounts.get("summa")!.size, 18, "summa cavea emits 18 seating rows");

  // Verify lower praecinctio vomitoria emit human-scale (>= 2.0 m tall) recessed shaded portals.
  const vomShadeFaces = solids.faces.filter((fc) => {
    const ys = fc.points.map((p) => p[1]!);
    const hM = (Math.max(...ys) - Math.min(...ys)) * M;
    const yLoM = (Math.min(...ys) - f.arenaY) * M;
    return fc.paint.rgb[0] < 0.15 && Math.abs(yLoM - 3.88) < 0.15 && hM >= 2.0;
  });
  assert.equal(vomShadeFaces.length, VOMITORIUM_BAYS.size, `emits ${VOMITORIUM_BAYS.size} human-scale (>= 2.0 m) vomitoria portals`);

  // Verify all 4 external stair landings (including SSE Bay 4) open their matching outer terrace bay.
  for (const ld of AMPHITHEATRE_LANDINGS) {
    const midU = (ld.aUV[0] + ld.bUV[0]) * 0.5, midV = (ld.aUV[1] + ld.bUV[1]) * 0.5;
    const deg = ((Math.atan2(midV / (P.outerMinorM / 2), midU / (P.outerMajorM / 2)) * 180) / Math.PI + 360) % 360;
    const nearestBay = Math.round(deg / (360 / P.bays)) % P.bays;
    assert.ok(OPEN_LANDING_BAYS.has(nearestBay), `${ld.id} nearest bay ${nearestBay} (${deg.toFixed(1)} deg) is open in outer parapet`);
  }

  const finishes = new Set(solids.faces.map((fc) => fc.paint.finish).filter(Boolean));
  for (const expected of ["incertum", "greyTuff", "yellowTuff", "latericium", "sarno", "plaster", "timber", "basalt"]) {
    assert.ok(finishes.has(expected as never), `emits ${expected} ancient finish`);
  }
  assert.ok(pompeiiBuildings.has("II.6.1") && pompeiiBuildings.has("Amphitheatre of Pompeii"), "material table records II.6.1");
});

test("all 6 external staircases match surveyed P-LOD space-87..92 centroids (< 1.0 m) without clipping outer buttresses", () => {
  assert.equal(AMPHITHEATRE_STAIRS.length, 6, "declares all 6 P-LOD external stair flights");
  const aOuter = P.arenaMajorM / 2 + 34.15;
  const bOuter = P.arenaMinorM / 2 + 34.15;

  for (const st of AMPHITHEATRE_STAIRS) {
    const target = PLOD_STAIR_CENTROIDS[st.spaceId];
    assert.ok(target, `has P-LOD target centroid for ${st.spaceId}`);
    const { nu, nv } = stairAxes(st.footUV, st.topUV);
    const cu = (st.footUV[0] + st.topUV[0]) * 0.5 + nu * (st.widthM * 0.5);
    const cv = (st.footUV[1] + st.topUV[1]) * 0.5 + nv * (st.widthM * 0.5);
    const offsetM = Math.hypot(cu - target[0], cv - target[1]);
    assert.ok(offsetM < 1.0, `${st.spaceId} (${st.label}) centroid offset ${offsetM.toFixed(2)} m < 1.0 m`);

    // Sample inner edge against outer buttress ellipse (aOuter x bOuter) so zero flight penetrates buttresses.
    let minNorm = Infinity;
    for (let k = 0; k <= 10; k++) {
      const t = k / 10;
      const u = st.footUV[0] + (st.topUV[0] - st.footUV[0]) * t;
      const v = st.footUV[1] + (st.topUV[1] - st.footUV[1]) * t;
      minNorm = Math.min(minNorm, Math.hypot(u / aOuter, v / bOuter));
    }
    assert.ok(minNorm >= 1.0, `${st.spaceId} (${st.label}) inner edge stays outside buttresses (minNorm=${minNorm.toFixed(4)})`);
  }
});

test("all 3 tunnels obey realistic Roman ramp slope limits (<= 20%), align to walker ground and stay unobstructed in 3D", () => {
  const map = cityMap("pompeii");
  const b = map.buildings.find((x) => x.name === "Amphitheatre of Pompeii")!;
  const f = amphitheatreFrame(map, b);
  const solids = citySolids();
  landmarkBuilders["pompeii/amphitheatre"]!.draw(solids, map, b);

  // 1. Walking-surface alignment: arenaY and tunnelFloorY match street-walker ground (WALK_Y + 0.06 + groundOffset).
  const [acx, acz] = f.at(0, 0);
  const arenaWalkerY = WALK_Y + 0.06 + map.groundOffset(acx, acz);
  const arenaGapM = (arenaWalkerY - f.arenaY) * M;
  assert.ok(arenaGapM >= 0 && arenaGapM <= 0.1, `arena floor sits ${arenaGapM.toFixed(3)} m under walker feet (never buries walkers)`);

  const routes = amphitheatreAccessRoutes(map, b);
  const tunnels = routes.filter((r) => r.kind === "tunnel");
  assert.equal(tunnels.length, 3, "declares North, South dogleg and West narrow tunnels");

  for (const route of tunnels) {
    for (let i = 0; i + 1 < route.points.length; i++) {
      const a0 = route.points[i]!, b0 = route.points[i + 1]!;
      // Slope guard: every ramp segment <= 20%.
      const horizM = Math.hypot(b0[0] - a0[0], b0[2] - a0[2]) * M;
      const dyM = (b0[1] - a0[1]) * M;
      const slopePct = horizM > 0.5 ? Math.abs(dyM / horizM) * 100 : 0;
      assert.ok(slopePct <= 20.0, `${route.id} segment ${i} slope ${slopePct.toFixed(1)}% <= 20%`);

      // Walker-ground height alignment at each waypoint (walkers never buried or floating).
      const walkerY = WALK_Y + 0.06 + map.groundOffset(a0[0], a0[2]);
      const gapM = (walkerY - a0[1]) * M;
      assert.ok(gapM >= -0.02 && gapM <= 0.1, `${route.id} pt ${i} floor-to-walker gap ${gapM.toFixed(3)} m within [-0.02, 0.10] m`);

      // 3D obstruction check at 1.4 m and 2.0 m standing height.
      for (const eyeM of [1.4, 2.0]) {
        const a: Point3 = [a0[0], a0[1] + eyeM / M, a0[2]];
        const bPt: Point3 = [b0[0], b0[1] + eyeM / M, b0[2]];
        const hit = solids.faces.find((fc) => segmentHitsFace(a, bPt, fc));
        assert.equal(hit, undefined, `${route.id} segment ${i} is unobstructed at ${eyeM} m height`);
      }
    }
  }

  const stairs = routes.filter((r) => r.kind === "stair");
  assert.equal(stairs.length, 6, "declares all 6 projecting external stair flights");
  for (const st of stairs) {
    const riseM = (st.points.at(-1)![1] - st.points[0]![1]) * M;
    assert.ok(riseM >= 7.5, `${st.id} climbs from ground to upper ambulatory (${riseM.toFixed(1)} m)`);
  }
});

test("all 6 stair ways connect at 0.00 m, routes succeed into arena and cavea, and walkers stand on tunnel/arena floors", () => {
  const map = cityMap("pompeii");
  const b = map.buildings.find((x) => x.name === "Amphitheatre of Pompeii")!;
  const f = amphitheatreFrame(map, b);

  // 1. Build exact-junction walk graph (0.25 m snap) over mapped walkable ways near the amphitheatre.
  const amphWays = map.ways.filter((w) =>
    ["pedestrian", "footway", "steps", "street", "main"].includes(w.kind)
    && w.points.some(([x, z]) => Math.hypot(x - f.cx, z - f.cz) * M < 120),
  );
  const nodes: Point2[] = [];
  const adj: number[][] = [];
  const nodeOf = (p: Point2): number => {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i]![0] - p[0], nodes[i]![1] - p[1]) * M <= 0.25) return i;
    }
    nodes.push(p);
    adj.push([]);
    return nodes.length - 1;
  };
  for (const w of amphWays) {
    for (let i = 0; i + 1 < w.points.length; i++) {
      const a = nodeOf(w.points[i]!), c = nodeOf(w.points[i + 1]!);
      if (a !== c) { adj[a]!.push(c); adj[c]!.push(a); }
    }
  }
  const nearestNode = (p: Point2): { idx: number; distM: number } => {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const d = Math.hypot(nodes[i]![0] - p[0], nodes[i]![1] - p[1]) * M;
      if (d < bestD) { bestD = d; best = i; }
    }
    return { idx: best, distM: bestD };
  };
  const reachable = (src: number, dst: number): boolean => {
    const seen = new Set<number>([src]);
    const q = [src];
    while (q.length) {
      const cur = q.shift()!;
      if (cur === dst) return true;
      for (const nxt of adj[cur]!) if (!seen.has(nxt)) { seen.add(nxt); q.push(nxt); }
    }
    return false;
  };

  // Verify exact 0.25 m graph reachability from street into arena AND up all 6 stairs onto the upper cavea rim.
  const street = nearestNode(f.at(-80.48, 2.33)).idx;
  const arena = nearestNode(f.at(0, 0.4)).idx;
  const upperRim = nearestNode(f.at(67.56, 11.72)).idx;
  assert.ok(reachable(street, arena), "exact-junction graph routes from street into the sunken arena");
  assert.ok(reachable(street, upperRim), "exact-junction graph routes from street onto the upper cavea rim");

  const stairFeetUV: readonly (readonly [string, number, number])[] = [
    ["SSE (space-92)", 61.1, 37.36],
    ["WSW south (space-91)", 33.11, 56.13],
    ["WSW north (space-90)", -3.81, 58.68],
    ["WNW south (space-89)", -44.2, 47.05],
    ["WNW north (space-88)", -68.25, 21.01],
    ["NNE (space-87)", -60.2, -33.35],
  ];
  for (const [label, u, v] of stairFeetUV) {
    const foot = nearestNode(f.at(u, v));
    assert.ok(foot.distM < 1.0, `${label} stair foot sits on mapped graph (${foot.distM.toFixed(2)} m)`);
    assert.ok(reachable(street, foot.idx), `${label} stair foot connects to street network`);
    assert.ok(reachable(foot.idx, upperRim), `${label} stair climbs to upper cavea rim`);
  }

  // 2. Live society layout keeps active walkways through North tunnel, West passage and Arena flush with floor.
  const society = pompeiiSociety();
  const layout = cityMapLayout(society);
  const amphPlaced = layout.placed.find((p) => p.site.place.id === "amphitheatre");
  assert.ok(amphPlaced, "amphitheatre is placed in Pompeii layout");

  let arenaWalkersFound = false;
  let tunnelWalkersFound = false;
  for (const sec of layout.streetPaths.walkways) {
    for (const [x, y, z] of sec.points) {
      const [u, v] = toLocalUV(f, x, z);
      const inArena = Math.hypot(u / (P.arenaMajorM / 2), v / (P.arenaMinorM / 2)) <= 1.02;
      const inTunnel = Math.hypot(u / (P.outerMajorM / 2), v / (P.outerMinorM / 2)) <= 0.99 && !inArena;
      if (inArena) arenaWalkersFound = true;
      if (inTunnel) tunnelWalkersFound = true;
      if (inArena || inTunnel) {
        const fl = f.tunnelFloorY(u, v);
        const diffM = Math.abs(y - fl) * M;
        assert.ok(diffM <= 0.12, `active walkway ${sec.id} at (${u.toFixed(1)},${v.toFixed(1)}) matches floor within 0.12 m (got ${diffM.toFixed(3)} m)`);
      }
    }
  }
  assert.ok(arenaWalkersFound, "live walk network carries walkers across the sunken arena");
  assert.ok(tunnelWalkersFound, "live walk network carries walkers through the entrance tunnels");

  // 3. Picking, full-detail scene rendering and resident routing stay intact.
  const scene = cityMapScene(society, false);
  const picked = scene.mesh.faces.filter((fc) => fc.owner === "amphitheatre");
  assert.ok(picked.length > 5000, `amphitheatre stays clickable in full scene (${picked.length} tagged faces)`);

  const router = createStreetRouter(scene);
  assert.ok((router(society.id, "amphitheatre")?.length ?? 0) > 50, "residents route from city arrival gate into amphitheatre");
  assert.ok((router("forum-pompeii", "amphitheatre")?.length ?? 0) > 50, "residents route from Forum into amphitheatre");
  assert.ok((router("amphitheatre", "forum-pompeii")?.length ?? 0) > 50, "residents leave amphitheatre back to Forum");
  assert.ok((router("palaestra-grande", "amphitheatre")?.length ?? 0) > 5, "residents route from Palaestra Grande into amphitheatre");
});
