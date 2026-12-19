// AD 79 open-floor interiors for Pompeii's 11 city-wall defensive towers (Torre II-XII). Per Mau 1899 ch. XXXII
// (Defences, p. 237): rubble of lava with stucco, two storeys with strong vaulted ceilings, inside stairs, the upper
// floor level with the wall top and a battlemented terrace above. Drawn with the map footprint, not Mau's 31 by 25 ft.
// 223 open lots / unexcavated parcels (open ground only, zero room grids), and 23
// unmapped Roman craft officinae (single open reconstructed workshop, zero partition grids).
import {
  citySolids, illuminated,
  type FloorFixtures, type PlaceFrame, type Point2,
} from "../../../shared/layout/index.ts";
import { landmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { createWorkBridge, inscribedRect } from "./pompeii-work-leisure-kit.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

const lava = "#5f5a55", stucco = "#c4b8a4";
const earth = "#a8987e", gravel = "#b5a58a", basalt = "#6f6760", coccio = "#b68570";
const wood = "#7b4e31", bronze = "#ae722f", iron = "#52504e", clay = "#b7653d";
const ember = illuminated("#eb8639");

/** Multi-storey (2-level) Pompeii city-wall defensive tower interior (Torre II-XII): stairs, guard room, rampart deck. */
export function pompeiiWallTowerFixtures(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  const f = landmarkFrame(outer);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.18);
  return (frame) => {
    // Floor 0: Ground guard chamber with lava rubble walls under stucco, vault springers, a stone inside stair, bench & brazier.
    const w0 = createWorkBridge(frame, map, b, 0);
    const m0 = citySolids();
    m0.tag(`tower-${b.index}/floor-0`);
    w0.pave(m0, outer, basalt, 0.02, 0.94);
    for (let i = 0; i < outer.length; i++) {
      w0.wallRun(m0, outer[i]!, outer[(i + 1) % outer.length]!, 0.9, 0.7, lava);
      w0.wallRun(m0, outer[i]!, outer[(i + 1) % outer.length]!, 2.5, 0.66, stucco, 0.9);
    }
    // [reconstructed] Stepped springers for the strong stone vault Mau 1899 ch. XXXII records over each storey.
    for (const side of [-1, 1]) {
      const [hx, hz] = f.at(cu, cv + side * (wid * 0.5 - 0.3));
      w0.box(m0, hx, hz, len * M, 0.3, 0.6, f.yaw, lava, 3.4);
      w0.box(m0, hx, hz, len * M, 0.3, 0.38, f.yaw, lava, 3.7);
    }
    // [attested] Inside stair (Mau 1899 ch. XXXII); stone steps along one inner wall, the exact flight is reconstructed.
    const stairSteps = 9;
    const stairSpan = Math.min(len * 0.72, 2.2);
    const stairV = cv - wid * 0.28;
    for (let s = 0; s < stairSteps; s++) {
      const su = cu - stairSpan * 0.45 + (stairSpan * s) / stairSteps;
      const [sx, sz] = f.at(su, stairV);
      w0.box(m0, sx, sz, (stairSpan / stairSteps) * M * 1.05, 0.34 * (s + 1), Math.min(1.15, wid * M * 0.26), f.yaw, lava);
    }
    // Guard bench, weapon & shield rack, and bronze charcoal brazier.
    const [bx, bz] = f.at(cu - len * 0.16, cv + wid * 0.24);
    w0.box(m0, bx, bz, Math.min(2.2, len * M * 0.42), 0.48, 0.56, f.yaw, wood);
    const [rx, rz] = f.at(cu + len * 0.26, cv + wid * 0.22);
    w0.box(m0, rx, rz, 0.32, 1.45, Math.min(1.6, wid * M * 0.34), f.yaw, iron);
    const [fx, fz] = f.at(cu, cv + wid * 0.04);
    w0.lathe(m0, fx, fz, [[0.32, 0], [0.36, 0.62]], 10, bronze);
    w0.oval(m0, fx, fz, 0.24, 0.24, ember, 0.65, 10);

    // Floor 1: Upper vaulted storey level with the wall top, with the battlemented terrace above it (Mau 1899 ch. XXXII).
    const w1 = createWorkBridge(frame, map, b, 1);
    const m1 = citySolids();
    m1.tag(`tower-${b.index}/floor-1`);
    w1.pave(m1, outer, gravel, 0.02, 0.95);
    // Battlements (merlons and gaps) of lava rubble with stucco round the terrace.
    for (let i = 0; i < outer.length; i++) {
      const a = outer[i]!, c = outer[(i + 1) % outer.length]!;
      const mx = (a[0] + c[0]) * 0.5, mz = (a[1] + c[1]) * 0.5;
      const p1: Point2 = [a[0] + (mx - a[0]) * 0.72, a[1] + (mz - a[1]) * 0.72];
      const p2: Point2 = [c[0] + (mx - c[0]) * 0.72, c[1] + (mz - c[1]) * 0.72];
      w1.wallRun(m1, a, p1, 2.2, 0.58, stucco);
      w1.wallRun(m1, p2, c, 2.2, 0.58, stucco);
      w1.wallRun(m1, p1, p2, 1.05, 0.58, lava);
    }
    // Stair landing balustrade + upper signal brazier & shield rack.
    const [lx, lz] = f.at(cu, stairV + wid * 0.14);
    w1.box(m1, lx, lz, stairSpan * M, 0.92, 0.14, f.yaw, wood);
    const [ux, uz] = f.at(cu, cv + wid * 0.12);
    w1.lathe(m1, ux, uz, [[0.38, 0], [0.42, 0.72]], 10, bronze);
    w1.oval(m1, ux, uz, 0.28, 0.28, ember, 0.75, 10);
    const [sx2, sz2] = f.at(cu + len * 0.24, cv + wid * 0.22);
    w1.box(m1, sx2, sz2, 0.32, 1.35, Math.min(1.5, wid * M * 0.32), f.yaw, iron);

    return [
      {
        faces: m0.faces,
        labels: [
          { name: "Vaulted Guard Chamber & Inside Stair", at: w0.pt(f.at(cu, cv), 1.7) },
        ],
      },
      {
        faces: m1.faces,
        labels: [
          { name: "Upper Vaulted Storey & Battlemented Terrace", at: w1.pt(f.at(cu, cv), 1.6) },
        ],
      },
    ];
  };
}

/** Open-lot / unexcavated Pompeii parcel: packed volcanic earth/gravel and low kerb stones only (zero partitions/furniture). */
export function pompeiiOpenLotFixtures(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const w = createWorkBridge(frame, map, b, 0);
    const m = citySolids();
    m.tag(`open-lot-${b.index}/ground`);
    w.pave(m, outer, (b.index % 2 === 0 ? earth : gravel), 0.02, 0.95);
    // Low boundary Nocera tuff kerb stones tracing the open lot edge (no roofed partitions or rooms).
    for (let i = 0; i < outer.length; i++) {
      w.wallRun(m, outer[i]!, outer[(i + 1) % outer.length]!, 0.42, 0.32, C.tuff);
    }
    return [{
      faces: m.faces,
      labels: [{ name: "Open Ground", at: w.pt(b.centre, 1.3) }],
    }];
  };
}

/** Reconstructed single-space Roman craft officina for unmapped Pompeii `works` parcels (zero partition grids). */
export function pompeiiReconstructedWorkshopFixtures(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  const f = landmarkFrame(outer);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.2);
  return (frame) => {
    const w = createWorkBridge(frame, map, b, 0);
    const m = citySolids();
    m.tag(`officina-${b.index}/interior`);
    w.pave(m, outer, coccio, 0.02, 0.95);
    for (let i = 0; i < outer.length; i++) {
      w.wallRun(m, outer[i]!, outer[(i + 1) % outer.length]!, 2.9, 0.42, C.plaster);
    }
    // [reconstructed] Masonry brick hearth, heavy timber workbench, stone water trough & terracotta amphorae.
    const s = Math.min(1, Math.min(len * M, wid * M) / 4.2);
    const [hx, hz] = f.at(cu - len * 0.22, cv - wid * 0.16);
    w.box(m, hx, hz, 1.25 * s, 0.82, 0.95 * s, f.yaw, C.brick);
    w.oval(m, hx, hz, 0.32 * s, 0.26 * s, ember, 0.85, 10);
    const [wx, wz] = f.at(cu + len * 0.12, cv + wid * 0.14);
    w.box(m, wx, wz, 1.85 * s, 0.78, 0.82 * s, f.yaw, wood);
    const [tx, tz] = f.at(cu + len * 0.24, cv - wid * 0.2);
    w.box(m, tx, tz, 0.88 * s, 0.56, 0.64 * s, f.yaw, C.travertine);
    w.box(m, tx, tz, 0.66 * s, 0.06, 0.44 * s, f.yaw, C.water, 0.52);
    for (const off of [-0.26, 0.06]) {
      const [ax, az] = f.at(cu - len * 0.24, cv + wid * (0.18 + off * 0.4));
      w.lathe(m, ax, az, [[0.14 * s, 0], [0.22 * s, 0.35], [0.16 * s, 0.72], [0.09 * s, 0.92]], 8, clay);
    }
    return [{
      faces: m.faces,
      labels: [{ name: "Officina (Reconstructed)", at: w.pt(f.at(cu, cv), 1.6) }],
    }];
  };
}
