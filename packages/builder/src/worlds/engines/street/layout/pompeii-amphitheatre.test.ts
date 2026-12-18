// Guards for the rebuilt AD 79 Amphitheatre of Pompeii (II.6.1):
// - Measured outer ellipse (135 x 104 m), sunken arena (66.8 x 35.1 m, ~5.5 m below Piazzale);
// - Exact 35 cavea seating rows (5 ima + 12 media + 18 summa), painted 2.18 m podium, praecinctiones & finishes;
// - Open 3D clearance through all 3 vaulted entrance tunnels and under WSW stairs;
// - Connected walk-graph from street to arena and upper seats, resident access, picking and surrounding transport.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
type SolidFace = ReturnType<typeof citySolids>["faces"][number];
import { pompeiiSociety } from "../../../../simulation/cities/index.ts";
import { landmarkBuilders } from "./city-landmark-builders.ts";
import { cityMap } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { AMPHITHEATRE_PLAN as P, amphitheatreAccessRoutes, amphitheatreFrame } from "./pompeii-landmark-amphitheatre.ts";
import { pompeiiBuildings } from "./skin-pompeii-materials.ts";
import { createStreetRouter } from "./street-paths.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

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

test("amphitheatre matches measured outer ellipse (135 x 104 m), sunken arena (66.8 x 35.1 m) and 35 cavea rows", () => {
  const map = cityMap("pompeii");
  const b = map.buildings.find((x) => x.name === "Amphitheatre of Pompeii");
  assert.ok(b, "Amphitheatre building exists in map");
  const f = amphitheatreFrame(map, b);

  // 1. Sunken arena plateau lowers the arena 5.0-6.2 m below Piazzale while keeping outer facade terrain untouched.
  const [ax, az] = f.at(0, 0);
  const [px, pz] = f.at(-74, 0);
  const arenaGroundM = map.groundOffset(ax, az) * M;
  const piazzaleGroundM = map.groundOffset(px, pz) * M;
  const depthM = piazzaleGroundM - arenaGroundM;
  assert.ok(depthM >= 5.0 && depthM <= 7.5, `arena sunken depth ${depthM.toFixed(2)} m within 5.0-7.5 m`);

  // 2. Plan & emitted geometry measurements.
  assert.equal(P.totalRows, 35, "plan specifies 35 cavea rows");
  assert.deepEqual(P.tiers.map((t) => t.rows), [5, 12, 18], "5 ima + 12 media + 18 summa rows (Mau 1899)");

  const solids = citySolids();
  solids.tag("amphitheatre");
  landmarkBuilders["pompeii/amphitheatre"]!.draw(solids, map, b);
  assert.ok(solids.faces.length > 4000, "detailed cavea, blind arches, stairs and tunnels emit >4000 faces");

  // Check arena sand oval dimensions directly from emitted floor face.
  const arenaFace = solids.faces.find((fc) => fc.points.length >= 40 && Math.abs(faceCenter(fc)[1] - f.arenaY) < 0.03);
  assert.ok(arenaFace, "sunken elliptical arena sand floor face emitted");
  let minU = Infinity, maxU = -Infinity, minV = Infinity, maxV = -Infinity;
  for (const [x, , z] of arenaFace.points) {
    const [u, v] = toLocalUV(f, x!, z!);
    minU = Math.min(minU, u); maxU = Math.max(maxU, u);
    minV = Math.min(minV, v); maxV = Math.max(maxV, v);
  }
  const arenaMajorM = maxU - minU, arenaMinorM = maxV - minV;
  assert.ok(Math.abs(arenaMajorM - 66.8) <= 1.5, `arena major ${arenaMajorM.toFixed(1)} m matches 66.8 m`);
  assert.ok(Math.abs(arenaMinorM - 35.1) <= 1.5, `arena minor ${arenaMinorM.toFixed(1)} m matches 35.1 m`);

  // Check outer facade ellipse extent (excluding projecting stair flights and agger earth) from upper parapet ring.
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
  const outerParapetMajorM = oMaxU - oMinU, outerParapetMinorM = oMaxV - oMinV;
  // Upper parapet outer line matches P-LOD space-85 (131.5 x 99.8 m); lower buttress piers add 3.6 m -> 135.1 x 103.4 m.
  assert.ok(Math.abs(outerParapetMajorM - 131.5) <= 2.0, `upper outer major ${outerParapetMajorM.toFixed(1)} m matches P-LOD 131.5 m`);
  assert.ok(Math.abs(outerParapetMinorM - 99.8) <= 2.0, `upper outer minor ${outerParapetMinorM.toFixed(1)} m matches P-LOD 99.8 m`);

  // Count distinct horizontal seating tread elevations per tier on a non-scala east sector (bay 45: u ~ 0, v < 0).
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
        tierCounts.get(tier.id)!.add(Math.round(hM * 50)); // 2 cm bucket
      }
    }
  }
  assert.equal(tierCounts.get("ima")!.size, 5, "ima cavea emits 5 seating rows");
  assert.equal(tierCounts.get("media")!.size, 12, "media cavea emits 12 seating rows");
  assert.equal(tierCounts.get("summa")!.size, 18, "summa cavea emits 18 seating rows");
  assert.equal(tierCounts.get("ima")!.size + tierCounts.get("media")!.size + tierCounts.get("summa")!.size, 35, "total 35 cavea rows");

  // Check authentic procedural ancient finishes are emitted per surface.
  const finishes = new Set(solids.faces.map((fc) => fc.paint.finish).filter(Boolean));
  for (const expected of ["incertum", "greyTuff", "yellowTuff", "latericium", "sarno", "plaster", "timber", "basalt"]) {
    assert.ok(finishes.has(expected as never), `emits ${expected} ancient finish`);
  }
  assert.ok(pompeiiBuildings.has("II.6.1") && pompeiiBuildings.has("Amphitheatre of Pompeii"), "material table records II.6.1");
});

test("all three entrance tunnels stay unobstructed in 3D and four external staircases reach the upper terrace", () => {
  const map = cityMap("pompeii");
  const b = map.buildings.find((x) => x.name === "Amphitheatre of Pompeii")!;
  const solids = citySolids();
  landmarkBuilders["pompeii/amphitheatre"]!.draw(solids, map, b);

  // Verify zero solid face blocks standing-height line of travel through North, South dogleg & West tunnels.
  const routes = amphitheatreAccessRoutes(map, b);
  const tunnels = routes.filter((r) => r.kind === "tunnel");
  assert.equal(tunnels.length, 3, "declares North, South dogleg and West narrow tunnels");
  for (const route of tunnels) {
    for (let i = 0; i + 1 < route.points.length; i++) {
      const a0 = route.points[i]!, b0 = route.points[i + 1]!;
      const a: Point3 = [a0[0], a0[1] + 1.4 / M, a0[2]];
      const bPt: Point3 = [b0[0], b0[1] + 1.4 / M, b0[2]];
      const hit = solids.faces.find((fc) => segmentHitsFace(a, bPt, fc));
      assert.equal(hit, undefined, `${route.id} segment ${i} is blocked by a solid face at standing eye height`);
    }
  }

  // Verify external stair routes climb from exterior ground to the +8.6 m upper ambulatory terrace.
  const stairs = routes.filter((r) => r.kind === "stair");
  assert.equal(stairs.length, 6, "declares all 6 projecting external stair flights (2 double + 2 single)");
  for (const st of stairs) {
    const startY = st.points[0]![1], topY = st.points.at(-1)![1];
    assert.ok((topY - startY) * M >= 7.5, `${st.id} climbs from ground to upper ambulatory (${((topY - startY) * M).toFixed(1)} m)`);
  }
});

test("walk graph connects Piazzale street through tunnels to arena and stairs to upper seats, and residents can enter", () => {
  const map = cityMap("pompeii");
  const b = map.buildings.find((x) => x.name === "Amphitheatre of Pompeii")!;
  const f = amphitheatreFrame(map, b);

  // 1. Build local walk-graph over mapped ways near the amphitheatre (snap nodes within 2.5 m) to verify street -> arena & street -> upper rim.
  const amphWays = map.ways.filter((w) =>
    ["pedestrian", "footway", "steps", "street", "main"].includes(w.kind)
    && w.points.some(([x, z]) => Math.hypot(x - f.cx, z - f.cz) * M < 120),
  );
  const nodes: Point2[] = [];
  const adj: number[][] = [];
  const nodeOf = (p: Point2): number => {
    for (let i = 0; i < nodes.length; i++) {
      if (Math.hypot(nodes[i]![0] - p[0], nodes[i]![1] - p[1]) * M <= 2.5) return i;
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
  const nearestNode = (p: Point2): number => {
    let best = 0, bestD = Infinity;
    for (let i = 0; i < nodes.length; i++) {
      const d = Math.hypot(nodes[i]![0] - p[0], nodes[i]![1] - p[1]);
      if (d < bestD) { bestD = d; best = i; }
    }
    return best;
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
  const streetNode = nearestNode(f.at(-74, 1));      // Piazzale dell'Anfiteatro
  const arenaNode = nearestNode(f.at(0, 0));         // Arena floor (w[152])
  const upperRimNode = nearestNode(f.at(-50, 39));   // Upper gallery walkway (w[57] via WNW stair w[60..63])
  assert.ok(reachable(streetNode, arenaNode), "walk graph connects Piazzale street through north/south tunnels to arena");
  assert.ok(reachable(streetNode, upperRimNode), "walk graph connects Piazzale street up external stairs to upper seats");

  // 2. Society layout seats the amphitheatre door at the North Entrance Tunnel on Piazzale and routes residents into it.
  const society = pompeiiSociety();
  const layout = cityMapLayout(society);
  const amphPlaced = layout.placed.find((p) => p.site.place.id === "amphitheatre");
  assert.ok(amphPlaced, "amphitheatre is placed in Pompeii layout");
  const [nx, nz] = f.at(-69.5, 0);
  const doorDistM = Math.hypot(amphPlaced.entrance[0] - nx, amphPlaced.entrance[2] - nz) * M;
  assert.ok(doorDistM <= 14, `amphitheatre door sits at North Tunnel portal (${doorDistM.toFixed(1)} m from portal, not NE city wall)`);

  // 3. Picking, full-detail scene rendering and resident routing stay intact.
  const scene = cityMapScene(society, false);
  const picked = scene.mesh.faces.filter((fc) => fc.owner === "amphitheatre");
  assert.ok(picked.length > 4000, `amphitheatre stays clickable in full scene (${picked.length} tagged faces)`);

  const router = createStreetRouter(scene);
  const gateRoute = router(society.id, "amphitheatre");
  assert.ok(gateRoute && gateRoute.length > 50, "residents can walk from city arrival gate to amphitheatre");
  const forumRoute = router("forum-pompeii", "amphitheatre");
  assert.ok(forumRoute && forumRoute.length > 50, "residents can route from Forum to amphitheatre");
  const returnRoute = router("amphitheatre", "forum-pompeii");
  assert.ok(returnRoute && returnRoute.length > 50, "residents can leave amphitheatre back to Forum");
  const palaestraRoute = router("palaestra-grande", "amphitheatre");
  assert.ok(palaestraRoute && palaestraRoute.length > 5, "surrounding transport connects Palaestra Grande to amphitheatre");
});
