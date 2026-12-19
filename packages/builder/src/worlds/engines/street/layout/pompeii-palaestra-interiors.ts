// AD 79 interiors and matching exterior details for Pompeii's Palaestra Grande (II.7.9),
// Quadriporticus of the Theatres / Gladiators' Barracks (VIII.7.16), and Samnite Palaestra (VIII.7.29).
import {
  citySolids, inFootprint, illuminated,
  type CitySolids, type FloorFixtures, type PlaceFrame, type Point2,
} from "../../../shared/layout/index.ts";
import { landmarkBaseY, landmarkFrame, lathe } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { createWorkBridge, inscribedRect } from "./pompeii-work-leisure-kit.ts";
import { POMPEII_LM as C } from "./skin-pompeii-landmarks.ts";

const bark = "#6e4e35", canopy = "#547642", canopyHi = "#668b4e";
const timber = "#6d422a", wood = "#7d4f32", coccio = "#b68570";
const ember = illuminated("#eb8639"), iron = "#52504e", red = "#9e3824";

// Surveyed P-LOD perimeter runs and central natatio of Palaestra Grande (II.7.9, Jashemski / Mau 1899).
const PG_RUNS: readonly { a: Point2; b: Point2; portico: boolean; cols: number }[] = [
  { a: [150.9, -0.4], b: [188.0, -23.9], portico: true, cols: 16 },
  { a: [179.9, 48.2], b: [169.1, 30.8], portico: true, cols: 8 },
  { a: [164.2, 22.8], b: [151.1, 1.4], portico: true, cols: 9 },
  { a: [208.0, 35.1], b: [182.6, 56.1], portico: true, cols: 12 },
  { a: [188.6, -23.9], b: [219.4, 25.4], portico: false, cols: 0 },
  { a: [219.4, 25.4], b: [208.3, 34.8], portico: false, cols: 0 },
];
const PG_NATATIO: readonly Point2[] = [[177.5, 12.1], [188.9, 4.8], [193.8, 12.5], [182.4, 19.8]];

function palaestraTreePositions(outer: readonly Point2[]): Point2[] {
  // [excavated] Double rows of Platanus orientalis plane trees excavated as root cavities flanking N, W and S porticoes.
  const pts: Point2[] = [];
  for (const run of PG_RUNS) {
    if (!run.portico) continue;
    const dx = run.b[0] - run.a[0], dz = run.b[1] - run.a[1], len = Math.hypot(dx, dz);
    let inN: Point2 = [-dz / len, dx / len];
    const mid: Point2 = [(run.a[0] + run.b[0]) * 0.5, (run.a[1] + run.b[1]) * 0.5];
    if (!inFootprint([mid[0] + inN[0] * 0.8, mid[1] + inN[1] * 0.8], [outer])) inN = [-inN[0], -inN[1]];
    const count = Math.max(3, Math.round(len / 4.8));
    for (const rowD of [4.2, 7.6]) {
      for (let i = 1; i < count; i++) {
        const t = i / count;
        const px = run.a[0] + dx * t + inN[0] * rowD;
        const pz = run.a[1] + dz * t + inN[1] * rowD;
        if (!inFootprint([px, pz], [outer]) || inFootprint([px, pz], [PG_NATATIO])) continue;
        if (Math.hypot(px - 185.7, pz - 12.3) < 8.5) continue;
        pts.push([px, pz]);
      }
    }
  }
  return pts;
}

/** Draws the excavated double plane-tree rows inside Palaestra Grande (shared by exterior and cutaway). */
export function drawPalaestraPlaneTrees(m: CitySolids, outer: readonly Point2[], y: number): void {
  for (const [tx, tz] of palaestraTreePositions(outer)) {
    lathe(m, tx, tz, [[0.18, y], [0.14, y + 1.15]], 7, bark);
    lathe(m, tx, tz, [[0.14, y + 1.05], [0.95, y + 1.45], [0.85, y + 2.15], [0.35, y + 2.55], [0, y + 2.65]], 8, canopy);
    lathe(m, tx, tz, [[0.65, y + 1.95], [0.42, y + 2.48], [0, y + 2.72]], 7, canopyHi);
  }
}

/** AD 79 open-floor cutaway interior for Palaestra Grande (II.7.9): natatio, plane-tree rows, Ionic portico, exedra, latrina. */
export function palaestraGrandeCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [];
  return (frame) => {
    const w = createWorkBridge(frame, map, b);
    const m = citySolids();
    m.tag("palaestra-grande/interior");
    w.pave(m, outer, C.arenaSand, 0.02, 0.95);

    const portD = 2.4;
    for (const run of PG_RUNS) {
      const dx = run.b[0] - run.a[0], dz = run.b[1] - run.a[1], len = Math.hypot(dx, dz);
      const u: Point2 = [dx / len, dz / len];
      let inN: Point2 = [-dz / len, dx / len];
      const mid: Point2 = [(run.a[0] + run.b[0]) * 0.5, (run.a[1] + run.b[1]) * 0.5];
      if (!inFootprint([mid[0] + inN[0] * 0.8, mid[1] + inN[1] * 0.8], [outer])) inN = [-inN[0], -inN[1]];
      w.wallRun(m, run.a, run.b, 3.8, 0.72, run.portico ? C.tuff : C.tuffDark);
      if (run.portico) {
        const floorQuad: Point2[] = [
          run.a, run.b,
          [run.b[0] + inN[0] * portD, run.b[1] + inN[1] * portD],
          [run.a[0] + inN[0] * portD, run.a[1] + inN[1] * portD],
        ];
        w.pave(m, floorQuad, C.travertine, 0.08, 0.97);
        const pad = Math.min(portD, len * 0.14);
        const p0: Point2 = [run.a[0] + u[0] * pad + inN[0] * (portD - 0.22), run.a[1] + u[1] * pad + inN[1] * (portD - 0.22)];
        const p1: Point2 = [run.b[0] - u[0] * pad + inN[0] * (portD - 0.22), run.b[1] - u[1] * pad + inN[1] * (portD - 0.22)];
        w.colRow(m, p0, p1, run.cols, 4.4, 0.34, "ionic", C.marble, C.marbleShade);
        // Stone spectator benches tucked along the portico back wall.
        const bMid: Point2 = [mid[0] + inN[0] * 0.65, mid[1] + inN[1] * 0.65];
        w.box(m, bMid[0], bMid[1], Math.min(18, len * M * 0.35), 0.52, 0.62, Math.atan2(dz, dx), C.marble);
      }
    }

    // [excavated] Central swimming pool (Natatio) with marble coping and west shallow entry steps.
    const natCx = (177.5 + 188.9 + 193.8 + 182.4) / 4, natCz = (12.1 + 4.8 + 12.5 + 19.8) / 4;
    const natWater: Point2[] = PG_NATATIO.map(([x, z]) => [natCx + (x - natCx) * 0.9, natCz + (z - natCz) * 0.9]);
    w.pave(m, PG_NATATIO, C.marble, 0.28, 0.98);
    w.pave(m, natWater, C.water, 0.36, 0.95);
    // Shallow-end entry steps along the west side of the natatio.
    for (let s = 0; s < 3; s++) {
      const t = 0.08 + s * 0.07;
      const sx = 179.95 + (191.35 - 179.95) * t, sz = 15.95 + (8.65 - 15.95) * t;
      w.box(m, sx, sz, 1.0, 0.34 - s * 0.08, 17.5, Math.atan2(4.8 - 12.1, 188.9 - 177.5), C.marbleShade, 0.04);
    }

    // [excavated] Double rows of Platanus orientalis plane trees flanking the exercise yard.
    for (const [tx, tz] of palaestraTreePositions(outer)) {
      w.lathe(m, tx, tz, [[0.38, 0], [0.28, 2.3]], 7, bark);
      w.lathe(m, tx, tz, [[0.28, 2.1], [1.95, 2.9], [1.75, 4.3], [0.7, 5.1], [0, 5.3]], 8, canopy);
    }

    // [excavated] West-side imperial cult exedra niche & SE communal latrina (forica) trough.
    w.box(m, 166.7, 26.8, 4.8, 0.65, 3.2, -0.58, C.marble);
    w.col(m, 165.4, 24.9, 0.28, 3.8, "corinthian", C.marble, C.marbleShade);
    w.col(m, 168.0, 28.7, 0.28, 3.8, "corinthian", C.marble, C.marbleShade);
    w.box(m, 196.2, 42.6, 11.5, 0.56, 1.35, -0.68, C.travertine);
    w.box(m, 196.2, 42.6, 10.6, 0.12, 0.42, -0.68, C.water, 0.48);

    // [reconstructed] Wooden exercise posts (pali) and discus/halteres rack on the sand court.
    for (const [px, pz] of [[171.2, 16.5], [174.5, 19.2], [177.8, 21.8], [196.5, 18.2], [199.8, 15.6]] as const) {
      w.lathe(m, px, pz, [[0.18, 0], [0.15, 1.85]], 8, timber);
    }

    const lbl = (name: string, at: Point2) => ({ name, at: w.pt(at, 2.2) });
    return [{
      faces: m.faces,
      labels: [
        lbl("Central Natatio", [natCx, natCz]),
        lbl("Palaestra Exercise Yard", [176.2, 23.0]),
        lbl("Plane-Tree Alleys (Platanus)", [170.0, -4.5]),
        lbl("Ionic Portico", [158.0, 11.2]),
        lbl("Imperial Exedra", [166.7, 26.8]),
        lbl("Latrina (Forica)", [196.2, 42.6]),
      ],
    }];
  };
}

/** Unblocked North theatre-passage entrance for Quadriporticus (snaps to [4.4, 96.4] footway, clear of #937). */
export function quadriporticusEntry(): Point2 {
  return [4.4, 96.4];
}

/** Draws the upper timber gallery walkway and corner stairs inside Quadriporticus exterior. The wooden gallery and the stairway are attested (Mau 1899 ch. XXIII, pp. 157-164); the deck width and balustrade are reconstructed. */
export function drawQuadriporticusGallery(m: CitySolids, map: CityMap, b: MapBuilding): void {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), base = landmarkBaseY(map, b);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.25);
  const y = base + 0.1, h = 2.45, wing = Math.min(2.4, Math.min(len, wid) * 0.2);
  const balY = y + h * 0.56;
  // [attested: Mau 1899 ch. XXIII, low wooden gallery to the upper rooms; deck width reconstructed] Upper timber gallery deck & balustrade inside the 4 barracks ranges.
  for (const side of [-1, 1] as const) {
    const gv = cv + side * (wid / 2 - wing - 0.56);
    const [gx, gz] = f.at(cu, gv);
    m.box(gx, balY, gz, len - wing * 2.1, 0.1, 0.55, timber, f.yaw);
    const [rx, rz] = f.at(cu, cv + side * (wid / 2 - wing - 0.8));
    m.box(rx, balY + 0.38, rz, len - wing * 2.1, 0.08, 0.08, wood, f.yaw);
  }
  for (const end of [-1, 1] as const) {
    const gu = cu + end * (len / 2 - wing - 0.56);
    const [gx, gz] = f.at(gu, cv);
    m.box(gx, balY, gz, 0.55, 0.1, wid - wing * 2.1, timber, f.yaw);
    const [rx, rz] = f.at(cu + end * (len / 2 - wing - 0.8), cv);
    m.box(rx, balY + 0.38, rz, 0.08, 0.08, wid - wing * 2.1, wood, f.yaw);
  }
}

/** AD 79 open-floor cutaway for Quadriporticus of the Theatres / Gladiators' Barracks (VIII.7.16). */
export function quadriporticusCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.25);
  const wing = Math.min(2.4, Math.min(len, wid) * 0.2);
  const portD = 1.65;
  return (frame) => {
    const w = createWorkBridge(frame, map, b);
    const m = citySolids();
    m.tag("quadriporticus/interior");
    w.pave(m, outer, C.travertine, 0.02, 0.94);

    // Central open-air gladiator training yard (packed sand).
    const cHalfU = len * 0.5 - wing - portD, cHalfV = wid * 0.5 - wing - portD;
    const courtRing: Point2[] = [
      f.at(cu - cHalfU, cv - cHalfV), f.at(cu + cHalfU, cv - cHalfV),
      f.at(cu + cHalfU, cv + cHalfV), f.at(cu - cHalfU, cv + cHalfV),
    ];
    w.pave(m, courtRing, C.arenaSand, 0.06, 0.96);

    // [excavated] Four-sided Doric colonnade around the training courtyard.
    for (const side of [-1, 1] as const) {
      const colV = cv + side * (wid * 0.5 - wing - portD + 0.15);
      w.colRow(m, f.at(cu - cHalfU, colV), f.at(cu + cHalfU, colV), 12, 4.1, 0.32, "doric", C.marble, C.marbleShade);
      // Outer masonry perimeter wall + inner cell front wall.
      const outV = cv + side * (wid * 0.5 - 0.12), cellFrontV = cv + side * (wid * 0.5 - wing);
      w.wallRun(m, f.at(cu - len * 0.5, outV), f.at(cu + len * 0.5, outV), 3.6, 0.55, C.ochre);
      w.wallRun(m, f.at(cu - len * 0.5 + wing, cellFrontV), f.at(cu + len * 0.5 - wing, cellFrontV), 2.7, 0.38, C.plaster);
      // [excavated] Individual gladiator barracks cells (cellae, ~3.8 m each) with cots, armor chests & weapon racks.
      const cellCount = 9, span = len - wing * 2;
      for (let i = 0; i <= cellCount; i++) {
        const uDiv = cu - span * 0.5 + (span * i) / cellCount;
        w.wallRun(m, f.at(uDiv, outV), f.at(uDiv, cellFrontV), 2.7, 0.32, C.plaster);
        if (i < cellCount) {
          const cellU = uDiv + span / (cellCount * 2);
          const cellV = cv + side * (wid * 0.5 - wing * 0.5);
          const [cx, cz] = f.at(cellU, cellV);
          // Skip cell furnishings in the SE corner mess hall (i === cellCount - 1 && side === 1).
          if (side === 1 && i >= cellCount - 2) continue;
          const [bx, bz] = f.at(cellU - 0.35, cellV + side * 0.35);
          w.box(m, bx, bz, 1.95, 0.48, 0.88, f.yaw, wood);
          w.box(m, bx, bz, 1.75, 0.12, 0.72, f.yaw, red, 0.48);
          const [chx, chz] = f.at(cellU + 0.52, cellV - side * 0.25);
          w.box(m, chx, chz, 0.88, 0.55, 0.52, f.yaw, timber);
          w.box(m, cx + 0.05, cz, 0.22, 1.1, 0.65, f.yaw, iron);
        }
      }
      // [attested: Mau 1899 ch. XXIII; balcony depth reconstructed] Upper timber gallery walkway along the cell front wall.
      const galV = cv + side * (wid * 0.5 - wing - 0.55);
      const [gx, gz] = f.at(cu, galV);
      w.box(m, gx, gz, (len - wing * 2) * M, 0.22, 1.35, f.yaw, timber, 2.75);
      const [rx, rz] = f.at(cu, cv + side * (wid * 0.5 - wing - 1.15));
      w.box(m, rx, rz, (len - wing * 2) * M, 0.18, 0.14, f.yaw, wood, 3.65);
    }

    for (const end of [-1, 1] as const) {
      const colU = cu + end * (len * 0.5 - wing - portD + 0.15);
      w.colRow(m, f.at(colU, cv - cHalfV), f.at(colU, cv + cHalfV), 9, 4.1, 0.32, "doric", C.marble, C.marbleShade);
      const outU = cu + end * (len * 0.5 - 0.12), cellFrontU = cu + end * (len * 0.5 - wing);
      w.wallRun(m, f.at(outU, cv - wid * 0.5), f.at(outU, cv + wid * 0.5), 3.6, 0.55, C.ochre);
      w.wallRun(m, f.at(cellFrontU, cv - wid * 0.5 + wing), f.at(cellFrontU, cv + wid * 0.5 - wing), 2.7, 0.38, C.plaster);
      const cellCount = 8, span = wid - wing * 2;
      for (let i = 0; i <= cellCount; i++) {
        const vDiv = cv - span * 0.5 + (span * i) / cellCount;
        w.wallRun(m, f.at(outU, vDiv), f.at(cellFrontU, vDiv), 2.7, 0.32, C.plaster);
        if (i < cellCount) {
          const cellV = vDiv + span / (cellCount * 2);
          const cellU = cu + end * (len * 0.5 - wing * 0.5);
          if (end === 1 && (i === 3 || i === 4)) continue; // East central exedra / schola.
          const [bx, bz] = f.at(cellU + end * 0.28, cellV - 0.3);
          w.box(m, bx, bz, 0.88, 0.48, 1.95, f.yaw, wood);
          w.box(m, bx, bz, 0.72, 0.12, 1.75, f.yaw, C.plaster, 0.48);
          const [chx, chz] = f.at(cellU - end * 0.25, cellV + 0.45);
          w.box(m, chx, chz, 0.52, 0.55, 0.85, f.yaw, timber);
        }
      }
      // Upper timber gallery along East & West wings.
      const [gx, gz] = f.at(cu + end * (len * 0.5 - wing - 0.55), cv);
      w.box(m, gx, gz, 1.35, 0.22, (wid - wing * 2) * M, f.yaw, timber, 2.75);
      const [rx, rz] = f.at(cu + end * (len * 0.5 - wing - 1.15), cv);
      w.box(m, rx, rz, 0.14, 0.18, (wid - wing * 2) * M, f.yaw, wood, 3.65);
    }

    // [attested: Mau 1899 ch. XXIII, broad stairway to the wooden gallery; corner placement reconstructed] Wooden staircases rising to the upper gallery.
    for (const [su, sv] of [[cu - cHalfU + 0.6, cv - cHalfV - 0.8], [cu + cHalfU - 0.6, cv + cHalfV + 0.8]] as const) {
      for (let st = 0; st < 8; st++) {
        const [sx, sz] = f.at(su + st * 0.16, sv);
        w.box(m, sx, sz, 0.38, 0.34 * (st + 1), 1.15, f.yaw, timber);
      }
    }

    // [excavated] SE Barracks Culina & communal mess hall (hearth, amphorae & long mess tables).
    const [kx, kz] = f.at(cu + len * 0.32, cv + wid * 0.5 - wing * 0.5);
    w.box(m, kx, kz, 2.4, 0.92, 1.45, f.yaw, C.brick);
    w.oval(m, kx, kz, 0.55, 0.42, ember, 0.96, 10);
    const [tx, tz] = f.at(cu + len * 0.16, cv + wid * 0.5 - wing * 0.5);
    w.box(m, tx, tz, 4.4, 0.78, 1.05, f.yaw, wood);

    // [excavated] East central exedra / schola with stone benches.
    const [ex, ez] = f.at(cu + len * 0.5 - wing * 0.5, cv);
    w.box(m, ex, ez, 2.6, 0.52, 4.8, f.yaw, C.marble);

    // [reconstructed] Gladiator training pali, stone water basin & weapon rack in the central sand court.
    for (const [pu, pv] of [[-2.4, -1.8], [0, -1.8], [2.4, -1.8], [-2.4, 1.8], [0, 1.8], [2.4, 1.8]] as const) {
      const [px, pz] = f.at(cu + pu, cv + pv);
      w.lathe(m, px, pz, [[0.18, 0], [0.14, 1.75]], 8, timber);
    }
    const [wx, wz] = f.at(cu, cv);
    w.lathe(m, wx, wz, [[1.35, 0], [1.35, 0.65], [1.1, 0.65], [1.1, 0.18]], 14, C.travertine);
    w.oval(m, wx, wz, 1.1, 1.1, C.water, 0.58, 14);

    const lbl = (name: string, uOff: number, vOff: number) => ({ name, at: w.pt(f.at(cu + uOff, cv + vOff), 2.1) });
    return [{
      faces: m.faces,
      labels: [
        lbl("Gladiator Training Court", 0, 0),
        lbl("Doric Portico", 0, -(wid * 0.5 - wing - portD * 0.5)),
        lbl("Gladiator Cellae", -len * 0.25, -(wid * 0.5 - wing * 0.5)),
        lbl("Upper Timber Gallery", len * 0.25, -(wid * 0.5 - wing - 0.55)),
        lbl("Barracks Culina & Mess", len * 0.24, wid * 0.5 - wing * 0.5),
        lbl("Armory & Exedra", len * 0.5 - wing * 0.5, 0),
      ],
    }];
  };
}

/** AD 79 open-floor cutaway for the Samnite Palaestra / Area et porticus of Vibius Vinicus (VIII.7.29). */
export function samnitePalaestraCutaway(map: CityMap, b: MapBuilding): (frame: PlaceFrame) => FloorFixtures[] {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const { cu, cv, len, wid } = inscribedRect(f, outer, 0.25);
  const westSign = f.u[0] <= 0 ? 1 : -1;
  const roomLen = Math.min(2.1, len * 0.22);
  const yardU = cu - westSign * (roomLen * 0.48), yardLen = len - roomLen;
  const portD = Math.min(1.35, wid * 0.22);
  return (frame) => {
    const w = createWorkBridge(frame, map, b);
    const m = citySolids();
    m.tag("samnite-palaestra/interior");
    w.pave(m, outer, C.travertine, 0.02, 0.95);
    const yHalfU = yardLen * 0.5 - portD * 0.6, yHalfV = wid * 0.5 - portD;
    w.pave(m, [
      f.at(yardU - yHalfU, cv - yHalfV), f.at(yardU + yHalfU, cv - yHalfV),
      f.at(yardU + yHalfU, cv + yHalfV), f.at(yardU - yHalfU, cv + yHalfV),
    ], C.arenaSand, 0.06, 0.96);

    // [excavated] Three-sided Doric portico (North, East, South).
    for (const side of [-1, 1] as const) {
      w.wallRun(m, f.at(yardU - yardLen * 0.5, cv + side * (wid * 0.5 - 0.14)), f.at(yardU + yardLen * 0.5, cv + side * (wid * 0.5 - 0.14)), 3.2, 0.45, C.plaster);
      w.colRow(m, f.at(yardU - yardLen * 0.42, cv + side * (wid * 0.5 - portD + 0.18)), f.at(yardU + yardLen * 0.42, cv + side * (wid * 0.5 - portD + 0.18)), 8, 3.8, 0.28, "doric", C.limestone, C.marbleShade);
    }
    const eastU = cu - westSign * (len * 0.5 - 0.14);
    w.wallRun(m, f.at(eastU, cv - wid * 0.5), f.at(eastU, cv + wid * 0.5), 3.2, 0.45, C.plaster);
    w.colRow(m, f.at(cu - westSign * (len * 0.5 - portD + 0.18), cv - wid * 0.34), f.at(cu - westSign * (len * 0.5 - portD + 0.18), cv + wid * 0.34), 5, 3.8, 0.28, "doric", C.limestone, C.marbleShade);

    // [excavated] Stepped south honorific statue podium + athletic wash basin & pali.
    const southV = cv + (f.v[1] >= 0 ? 1 : -1) * (wid * 0.24);
    const [px, pz] = f.at(yardU, southV);
    w.box(m, px, pz, 3.2, 0.85, 2.0, f.yaw, C.travertine);
    w.box(m, px, pz, 2.0, 0.85, 1.3, f.yaw, C.marble, 0.85);
    const [bx, bz] = f.at(yardU + westSign * 1.4, cv);
    w.lathe(m, bx, bz, [[0.52, 0], [0.78, 0.88]], 12, C.marble);
    w.oval(m, bx, bz, 0.65, 0.65, C.water, 0.90, 12);

    // [excavated] West rooms (spaces 2-5): dressing room, central exedra & elaeothesium oiling room.
    const westU = cu + westSign * (len * 0.5 - roomLen * 0.5);
    w.pave(m, [
      f.at(westU - roomLen * 0.48, cv - wid * 0.46), f.at(westU + roomLen * 0.48, cv - wid * 0.46),
      f.at(westU + roomLen * 0.48, cv + wid * 0.46), f.at(westU - roomLen * 0.48, cv + wid * 0.46),
    ], coccio, 0.06, 0.95);
    for (const divV of [-wid * 0.18, wid * 0.18]) {
      w.wallRun(m, f.at(westU - roomLen * 0.48, cv + divV), f.at(westU + roomLen * 0.48, cv + divV), 2.9, 0.34, C.pompeianRed);
    }
    const [ex, ez] = f.at(westU, cv);
    w.box(m, ex, ez, 1.6, 0.52, 2.8, f.yaw, C.marble);
    const [ox, oz] = f.at(westU, cv - wid * 0.32);
    w.box(m, ox, oz, 1.8, 0.74, 0.95, f.yaw, wood);

    const lbl = (name: string, u: number, v: number) => ({ name, at: w.pt(f.at(u, v), 1.9) });
    return [{
      faces: m.faces,
      labels: [
        lbl("Samnite Athletic Court", yardU, cv),
        lbl("Doric Portico", yardU, cv - wid * 0.42),
        lbl("Honorific Podium", yardU, southV),
        lbl("West Exedra & Elaeothesium", westU, cv),
      ],
    }];
  };
}
