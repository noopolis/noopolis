// Regression guard verifying every Pompeii wall painting, floor painting and inscription sits on a real wall/floor of its building.
import assert from "node:assert/strict";
import { test } from "vitest";
import { citySolids, inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap, type MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { mapLandmark } from "./city-map-landmarks.ts";
import { housePoint, pompeiiHouseMesh } from "./pompeii-house-kit.ts";
import { pompeiiHouse } from "./pompeii-house-plan.ts";
import { resolvePompeiiPaintings } from "./pompeii-paintings-placements.ts";

interface WallFace {
  a: Point2;
  b: Point2;
  y0: number;
  y1: number;
}

const distSeg = (px: number, pz: number, a: Point2, b: Point2): number => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz;
  const t = l2 > 1e-12 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / l2)) : 0;
  return Math.hypot(px - (a[0] + dx * t), pz - (a[1] + dz * t));
};

function pushSolidsWalls(faces: readonly { points: readonly (readonly number[])[] }[], out: WallFace[], transform?: (p: readonly number[]) => readonly number[]): void {
  for (const f of faces) {
    const pts3 = transform ? f.points.map(transform) : f.points;
    const ys = pts3.map((p) => p[1] ?? 0);
    const y0 = Math.min(...ys), y1 = Math.max(...ys);
    if (y1 - y0 < 0.2) continue;
    const xz: Point2[] = [];
    for (const p of pts3) {
      const x = p[0] ?? 0, z = p[2] ?? 0;
      if (!xz.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1e-3)) xz.push([x, z]);
    }
    if (xz.length === 2) out.push({ a: xz[0]!, b: xz[1]!, y0, y1 });
  }
}

function buildingWallFaces(map: ReturnType<typeof cityMap>, b: MapBuilding, indoor: boolean): WallFace[] {
  const walls: WallFace[] = [];
  const plan = pompeiiHouse(b);
  if (plan && (indoor || b.name === "Casa col Cave canem")) {
    const mesh = pompeiiHouseMesh(plan, indoor);
    pushSolidsWalls(mesh.faces, walls, (p) => housePoint(plan, b.base, [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0]));
    if (indoor) return walls;
  }
  const lm = mapLandmark(map, b);
  if (lm) {
    const solids = citySolids();
    lm.draw(solids, map, b);
    pushSolidsWalls(solids.faces, walls);
    return walls;
  }
  if (walls.length) return walls;
  const outer = b.rings[0] ?? [];
  for (let i = 0; i < outer.length; i++) {
    walls.push({ a: outer[i]!, b: outer[(i + 1) % outer.length]!, y0: -100, y1: 100 });
  }
  return walls;
}

function maxWallDistanceM(corners: readonly (readonly [number, number, number])[], walls: readonly WallFace[]): number {
  const cx = (corners[0]![0] + corners[2]![0]) * 0.5;
  const cz = (corners[0]![2] + corners[2]![2]) * 0.5;
  const cy = (corners[0]![1] + corners[2]![1]) * 0.5;
  let best = Infinity;
  for (const w of walls) {
    if (cy < w.y0 - 0.15 || cy > w.y1 + 0.15) continue;
    const d = Math.max(
      distSeg(corners[0]![0], corners[0]![2], w.a, w.b),
      distSeg(corners[1]![0], corners[1]![2], w.a, w.b),
      distSeg(cx, cz, w.a, w.b),
    );
    if (d < best) best = d;
  }
  return best * CITY_UNIT;
}

test("every Pompeii painting and inscription sits flush on an actual wall or floor of its building", () => {
  const map = cityMap("pompeii");
  const placed = resolvePompeiiPaintings(map);
  assert.ok(placed.inscriptions.length >= 40, `expected >= 40 inscriptions, got ${placed.inscriptions.length}`);
  assert.ok(placed.quads.length >= 200, `expected >= 200 painting quads, got ${placed.quads.length}`);

  const cache = new Map<string, WallFace[]>();
  const wallsFor = (b: MapBuilding, indoor: boolean): WallFace[] => {
    const key = `${b.index}:${indoor ? 1 : 0}`;
    let hit = cache.get(key);
    if (!hit) { hit = buildingWallFaces(map, b, indoor); cache.set(key, hit); }
    return hit;
  };

  for (const ins of placed.inscriptions) {
    const b = map.buildings[ins.buildingIndex]!;
    const distM = maxWallDistanceM(ins.quad.corners, wallsFor(b, false));
    assert.ok(
      distM <= 0.12,
      `inscription ${ins.record.id} on ${ins.buildingName} sits ${distM.toFixed(3)} m from any rendered wall (limit 0.12 m)`,
    );
  }

  const inscQuads = new Set(placed.inscriptions.map((x) => x.quad));
  for (const q of placed.quads) {
    if (inscQuads.has(q)) continue;
    const b = map.buildings[q.buildingIndex]!;
    const ys = q.corners.map((c) => c[1]);
    const isWall = Math.max(...ys) - Math.min(...ys) > 0.1;
    if (isWall) {
      const distM = maxWallDistanceM(q.corners, wallsFor(b, q.tier === "room"));
      assert.ok(
        distM <= 0.12,
        `wall painting ${q.recordId} on ${b.name ?? b.index} sits ${distM.toFixed(3)} m from any rendered wall (limit 0.12 m)`,
      );
      if (b.name === "Temple of Apollo" || b.name === "Building of Eumachia") {
        assert.ok(
          q.corners.every((c) => inFootprint([c[0], c[2]], b.rings)),
          `${b.name} portico fresco ${q.recordId} extends outside building footprint`,
        );
      }
    } else {
      const cx = (q.corners[0][0] + q.corners[2][0]) * 0.5;
      const cz = (q.corners[0][2] + q.corners[2][2]) * 0.5;
      assert.ok(
        inFootprint([cx, cz], b.rings),
        `floor painting ${q.recordId} center falls outside ${b.name ?? b.index}`,
      );
    }
  }

  // Thermopolium CIL IV 7241 must face north onto Via dell'Abbondanza (negative Z normal).
  const thermoInsc = placed.inscriptions.find((x) => x.record.id === "CIL IV 7241");
  assert.ok(thermoInsc, "CIL IV 7241 placed on Thermopolium of Vetutius Placidus");
  assert.ok(thermoInsc.quad.normal[2] < -0.5, `CIL IV 7241 normal ${thermoInsc.quad.normal.join(",")} should face north onto Via dell'Abbondanza`);
});
