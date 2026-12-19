// Generic classical industrial and river-commerce kit (layout layer: pure CitySolids, zero three.js, zero DOM,
// no city names). Complements ancient-workshop-kit.ts with three attested Roman facility types:
// - Tannery / Coriaria (open soaking yard with rows of circular cocciopesto tanning vats, unhairing shed & drying racks)
// - Water-Powered Grain Mill / Molinae (aqueduct head-race, parallel wheel-pits with vertical spoked timber waterwheels,
//   basalt rotary millstones, grain hoppers & flour-sacking bay)
// - Riverfront Wine Warehouse / Cellae Vinariae (vaulted brick bays around loading court with sunken dolia defossa,
//   stacked amphora tiers, wine barrels & quay bollards)
import {
  ancientPaint, citySolids, illuminated, inFootprint, type CitySolids, type FloorFixtures, type Material, type PlaceFrame,
} from "../../../shared/layout/index.ts";
import { subRect, type AncientLook } from "./ancient-building-kit.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { jar } from "./ancient-shop-kit.ts";
import { workshopPaletteFrom } from "./ancient-workshop-kit.ts";
import { band, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism, retainingPlinth, walls } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import type { Point2 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / M;

export type IndustryKind = "tannery" | "watermill" | "wine-horrea";

/** Classical Roman tannery (coriaria): walled brick soaking yard with circular cocciopesto tanning vats,
 *  covered unhairing/scraping shed with timber beams, hide-stretching frames & amphorae. */
export function drawTanneryWorkshop(m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const P = workshopPaletteFrom(look);
  const hideMat: Material = "#9a5d36";
  const liquorMat: Material = "#7c5838";
  const wM = f.halfU * 2 * M, dM = f.halfV * 2 * M;
  const wallH = m2u(4.6), shedH = m2u(6.2);
  retainingPlinth(m, map, outer, y0, P.tuff);
  prism(m, outer, y0, y0 + m2u(0.22), P.travertine, P.coccio);

  // Perimeter brick courtyard walls + covered rear unhairing & scraping shed on -v flank.
  const shedD = Math.min(f.halfV * 0.54, m2u(6.4));
  const rearRing = subRect(f, -f.halfU, f.halfU, -f.halfV, -f.halfV + shedD);
  walls(m, outer, y0 + m2u(0.22), y0 + wallH, P.brick);
  walls(m, rearRing, y0 + m2u(0.22), y0 + shedH, P.brick);
  prism(m, rearRing, y0 + shedH, y0 + shedH + m2u(0.32), P.travertine, P.terracotta);
  for (const e of edgesOf(outer)) band(m, e, y0 + wallH - m2u(0.28), m2u(0.28), 0.14, P.travertine);

  const fr = ancientFrame(m, f.at(0, 0), y0 + m2u(0.22), f.yaw);
  const halfW = wM * 0.5, halfD = dM * 0.5;
  // Two rows of 4 circular cylindrical masonry tanning vats (1.4 m diam) filled with amber oak-bark tannin liquor!
  for (let row = 0; row < 2; row++) {
    for (let col = 0; col < 4; col++) {
      const vu = -halfW * 0.54 + col * (wM * 0.24);
      const vv = 0.6 + row * 3.1;
      if (Math.abs(vu) > halfW - 2.2 || vv > halfD - 2.0) continue;
      const [vx, vz] = fr.at(vu, vv);
      lathe(m, vx, vz, [[0.78 / M, y0 + 0.22 / M], [0.82 / M, y0 + 1.25 / M], [0.68 / M, y0 + 1.25 / M]], 10, P.coccio);
      m.oval(vx, y0 + 1.18 / M, vz, 0.62 / M, 0.62 / M, liquorMat, 10);
    }
  }
  // Wooden leather-stretching frames draped with cured reddish-tan hides along the sunlit side court!
  for (let i = 0; i < 3; i++) {
    const fu = halfW - 2.6, fv = -1.2 + i * 2.5;
    if (fv > halfD - 2.2) continue;
    fr.box(fu, fv, 0, 0.18, 0.18, 2.2, P.timber);
    fr.box(fu, fv + 1.6, 0, 0.18, 0.18, 2.2, P.timber);
    fr.box(fu, fv + 0.8, 2.1, 0.22, 1.8, 0.18, P.timber);
    fr.box(fu, fv + 0.8, 0.65, 0.12, 1.35, 1.35, hideMat);
  }
  // Stacked amphorae & night watch brazier near street entry (+v).
  for (let i = 0; i < 4; i++) {
    const [ax, az] = fr.at(-halfW + 2.4 + i * 0.85, halfD - 1.4);
    lathe(m, ax, az, [[0.15 / M, y0 + 0.22 / M], [0.26 / M, y0 + 0.68 / M], [0.11 / M, y0 + 1.05 / M]], 8, P.terracotta);
  }
  fr.box(0, halfD - 1.5, 0, 0.52, 0.52, 0.9, P.bronze);
  fr.box(0, halfD - 1.5, 0.9, 0.34, 0.34, 0.22, illuminated("#ffaa48"));
  return y0 + shedH + m2u(1.4);
}

/** Vertical spoked timber waterwheel drawn in a mill-race wheel pit. */
function drawWaterwheel(
  m: CitySolids,
  fr: ReturnType<typeof ancientFrame>,
  u: number,
  v: number,
  axleZ: number,
  radiusM: number,
  timber: Material,
  bronze: Material,
): void {
  // Axle shaft + outer polygonal wheel rim + 8 radiating wooden spokes & splash paddles.
  fr.box(u, v, axleZ - 0.16, 0.95, 0.32, 0.32, bronze);
  const segs = 12;
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const dv = Math.cos(a) * radiusM;
    const dz = Math.sin(a) * radiusM;
    fr.box(u, v + dv, axleZ + dz - 0.18, 0.68, 0.34, 0.36, timber);
    if (i % 3 === 0) {
      fr.box(u, v + dv * 0.5, axleZ + dz * 0.5 - 0.1, 0.16, Math.abs(dv) + 0.22, Math.abs(dz) + 0.22, timber);
    }
  }
  void m;
}

/** Water-powered Roman grain mill complex (molinae): brick head-race channel, parallel wheel-pits with vertical
 *  timber waterwheels, twin pitched grinding halls with basalt millstones & flour-sacking bays. */
export function drawWatermillComplex(m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const P = workshopPaletteFrom(look);
  const basalt: Material = ancientPaint("basalt", "#4c4a46");
  const wM = f.halfU * 2 * M, dM = f.halfV * 2 * M;
  const hallH = m2u(7.6), raceH = m2u(4.4);

  retainingPlinth(m, map, outer, y0, P.tuff);
  prism(m, outer, y0, y0 + m2u(0.35), P.travertine, basalt);

  // Twin parallel brick grinding halls flanking the central open aqueduct mill-race channel!
  const raceHalfV = m2u(2.6);
  const northHall = subRect(f, -f.halfU * 0.96, f.halfU * 0.96, -f.halfV * 0.96, -raceHalfV);
  const southHall = subRect(f, -f.halfU * 0.96, f.halfU * 0.96, raceHalfV, f.halfV * 0.96);
  for (const hall of [northHall, southHall]) {
    walls(m, hall, y0 + m2u(0.35), y0 + hallH, P.brick);
    for (const e of edgesOf(hall)) {
      band(m, e, y0 + hallH - m2u(0.45), m2u(0.45), 0.14, P.travertine);
      if (e.length >= m2u(8)) {
        const bays = Math.max(3, Math.round(e.length / m2u(5.4)));
        for (let i = 0; i < bays; i++) {
          opening(m, e, {
            at: ((i + 0.5) * e.length) / bays, y: y0 + m2u(3.6), width: m2u(1.7), height: m2u(2.2),
            head: "round", glass: i % 2 === 0 ? illuminated(look.dark) : look.dark, frame: P.travertine, arcSteps: 4,
          });
        }
      }
    }
    // Pitched terracotta roof over each grinding hall.
    const hf = landmarkFrame(hall);
    const rise = m2u(2.2);
    prism(m, hall, y0 + hallH, y0 + hallH + m2u(0.22), P.timber, P.terracotta);
    for (const side of [-1, 1] as const) {
      const p0 = hf.at(-hf.halfU, side * hf.halfV), p1 = hf.at(hf.halfU, side * hf.halfV);
      const r0 = hf.at(-hf.halfU, 0), r1 = hf.at(hf.halfU, 0);
      m.face([[p0[0], y0 + hallH + m2u(0.22), p0[1]], [p1[0], y0 + hallH + m2u(0.22), p1[1]],
        [r1[0], y0 + hallH + rise, r1[1]], [r0[0], y0 + hallH + rise, r0[1]]], P.terracotta, side > 0 ? 0.95 : 0.85);
    }
  }

  // Central elevated brick-and-cocciopesto aqueduct mill race & 3 vertical spoked timber waterwheels!
  const fr = ancientFrame(m, f.at(0, 0), y0 + m2u(0.35), f.yaw);
  fr.box(0, 0, 0, wM * 0.94, 4.4, 3.8, P.coccio);
  fr.box(0, 0, 3.72, wM * 0.92, 2.8, 0.22, P.water);
  for (let i = -1; i <= 1; i++) {
    const wu = i * Math.min(8.5, wM * 0.26);
    drawWaterwheel(m, fr, wu, -1.75, 2.5, 1.85, P.timber, P.bronze);
    drawWaterwheel(m, fr, wu, 1.75, 2.5, 1.85, P.timber, P.bronze);
  }
  // Stacked linen wheat/flour sacks & basalt spare millstones at east loading entrance.
  const loadU = wM * 0.42;
  fr.box(loadU, 0, 0, 2.6, 2.8, 1.2, P.linen);
  const [mx, mz] = fr.at(loadU - 1.8, dM * 0.32);
  lathe(m, mx, mz, [[0.72 / M, y0 + 0.35 / M], [0.72 / M, y0 + 0.85 / M]], 10, basalt);
  fr.box(loadU, 0, 1.2, 0.48, 0.48, 0.85, P.bronze);
  fr.box(loadU, 0, 2.05, 0.32, 0.32, 0.22, illuminated("#ffba5a"));
  return y0 + Math.max(hallH + m2u(2.6), raceH + m2u(2.0));
}

/** Riverfront vaulted brick wine warehouse (Cellae Vinariae): U-shaped two-storey vaulted cellar wings framing
 *  an open travertine loading court onto the river quay with mooring bollards, sunken dolia & wine casks. */
export function drawWineHorrea(m: CitySolids, map: CityMap, b: MapBuilding, look: AncientLook): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const P = workshopPaletteFrom(look);
  const wM = f.halfU * 2 * M, dM = f.halfV * 2 * M;
  const h = m2u(10.5), topY = y0 + h;
  retainingPlinth(m, map, outer, y0, P.tuff);
  prism(m, outer, y0, y0 + m2u(0.32), P.travertine, P.travertine);

  const wingU = Math.min(f.halfU * 0.42, m2u(10.5));
  const wingV = Math.min(f.halfV * 0.42, m2u(8.5));
  const wings = [
    subRect(f, -f.halfU, -f.halfU + wingU, -f.halfV, f.halfV),
    subRect(f, f.halfU - wingU, f.halfU, -f.halfV, f.halfV),
    subRect(f, -f.halfU + wingU, f.halfU - wingU, f.halfV - wingV, f.halfV),
  ];
  for (const wing of wings) {
    walls(m, wing, y0 + m2u(0.32), topY, P.brick);
    for (const e of edgesOf(wing)) {
      band(m, e, y0 + m2u(5.2), m2u(0.38), 0.14, P.travertine);
      band(m, e, topY - m2u(0.45), m2u(0.45), 0.18, P.travertine);
      const bays = Math.max(2, Math.round(e.length / m2u(5.2)));
      for (let i = 0; i < bays; i++) {
        const at = ((i + 0.5) * e.length) / bays;
        opening(m, e, {
          at, y: y0 + m2u(0.35), width: Math.min(m2u(2.8), (e.length / bays) * 0.58), height: m2u(4.0),
          head: "round", glass: i % 2 === 0 ? illuminated(look.dark, false) : look.dark, frame: P.travertine, arcSteps: 4,
        });
        opening(m, e, {
          at, y: y0 + m2u(6.0), width: m2u(0.65), height: m2u(1.4), head: "square", glass: look.dark, frame: P.travertine,
        });
      }
    }
    prism(m, wing, topY, topY + m2u(0.35), P.travertine, P.terracotta);
  }

  // Open riverfront quay court (-v edge) with bronze mooring bollards, sunken dolia defossa & Gallic oak wine barrels!
  const fr = ancientFrame(m, f.at(0, 0), y0 + m2u(0.32), f.yaw);
  const halfD = dM * 0.5;
  for (let i = -2; i <= 2; i++) {
    fr.box(i * (wM * 0.12), -halfD + 0.7, 0, 0.55, 0.55, 0.65, P.bronze);
  }
  // Rows of sunken terracotta wine dolia & stacked oak cupae barrels in the central loading courtyard.
  for (let r = 0; r < 2; r++) {
    for (let c = -2; c <= 2; c++) {
      const du = c * 2.8, dv = -halfD * 0.45 + r * 3.2;
      const [dx, dz] = fr.at(du, dv);
      lathe(m, dx, dz, [[0.55 / M, y0 + 0.32 / M], [0.76 / M, y0 + 0.9 / M], [0.42 / M, y0 + 1.35 / M]], 10, P.terracotta);
    }
  }
  for (let c = -1; c <= 1; c++) {
    fr.box(c * 2.2, halfD * 0.18, 0, 1.45, 0.95, 0.95, P.timber);
  }
  fr.box(0, -halfD + 2.0, 0, 0.52, 0.52, 0.95, P.bronze);
  fr.box(0, -halfD + 2.0, 0.95, 0.34, 0.34, 0.24, illuminated("#ffba5a"));
  return topY + m2u(1.2);
}

const FLOOR = 0.136;
type Rings = readonly (readonly Point2[])[];
function fits(rings: Rings, x: number, z: number, w: number, d: number): boolean {
  const hw = w / 2 + 0.04, hd = d / 2 + 0.04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], rings));
}

function ringBounds(rings: Rings): { minX: number; maxX: number; minZ: number; maxZ: number } {
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const [rx, rz] of rings[0] ?? []) {
    if (rx < minX) minX = rx; if (rx > maxX) maxX = rx;
    if (rz < minZ) minZ = rz; if (rz > maxZ) maxZ = rz;
  }
  return { minX, maxX, minZ, maxZ };
}

/** Detailed cutaway interior fixtures for tannery, watermill, or riverfront wine warehouse (zero modern desks). */
export function industryInteriorFixtures(frame: PlaceFrame, look: AncientLook, kind: IndustryKind): FloorFixtures[] {
  const P = workshopPaletteFrom(look);
  const { minX, maxX, minZ, maxZ } = ringBounds(frame.rings);
  const cx = (minX + maxX) * 0.5, cz = (minZ + maxZ) * 0.5;
  const spanX = Math.max(3, maxX - minX - 0.8), spanZ = Math.max(2.4, maxZ - minZ - 0.8);
  const m = citySolids();

  if (kind === "tannery") {
    m.ground(cx, cz, spanX, spanZ, FLOOR + 0.004, P.coccio);
    // Two rows of circular cocciopesto tanning vats with oak-bark liquor + scraping beams + stretched leather racks.
    for (const rz of [-spanZ * 0.18, spanZ * 0.18]) {
      for (let i = -2; i <= 2; i++) {
        const vx = cx + i * Math.min(1.5, spanX * 0.17);
        if (!fits(frame.rings, vx, cz + rz, 0.9, 0.9)) continue;
        lathe(m, vx, cz + rz, [[0.42, FLOOR], [0.44, FLOOR + 0.55], [0.36, FLOOR + 0.55]], 10, P.coccio);
        m.oval(vx, FLOOR + 0.52, cz + rz, 0.34, 0.34, "#7c5838", 10);
      }
    }
    const benchZ = maxZ - 1.4;
    if (fits(frame.rings, cx, benchZ, spanX * 0.6, 0.7)) {
      m.box(cx - spanX * 0.16, FLOOR, benchZ, 1.5, 0.52, 0.55, P.timber);
      m.box(cx + spanX * 0.16, FLOOR, benchZ, 1.6, 1.15, 0.16, "#9a5d36");
    }
    return [{
      faces: m.faces,
      labels: [
        { name: "Circular Cocciopesto Tanning Vats", at: [cx, 0.9, cz] },
        { name: "Unhairing Beams & Hide Racks", at: [cx, 1.2, benchZ] },
      ],
    }];
  }

  if (kind === "watermill") {
    const basalt = ancientPaint("basalt", "#4c4a46");
    m.ground(cx, cz, spanX, spanZ, FLOOR + 0.004, basalt);
    // Central flowing mill race with 3 vertical timber waterwheels + flanking basalt millstones & flour sacks!
    m.box(cx, FLOOR, cz, spanX * 0.92, 0.34, 1.45, P.coccio);
    m.ground(cx, cz, spanX * 0.9, 1.1, FLOOR + 0.36, P.water);
    for (let i = -1; i <= 1; i++) {
      const wx = cx + i * Math.min(2.6, spanX * 0.26);
      if (!fits(frame.rings, wx, cz, 1.4, 2.6)) continue;
      // Vertical timber waterwheel beside race + horizontal basalt millstone & suspended timber hopper!
      m.box(wx, FLOOR + 0.18, cz, 0.32, 1.65, 1.15, P.timber);
      for (const side of [-1, 1] as const) {
        const mz = cz + side * Math.min(1.65, spanZ * 0.3);
        if (!fits(frame.rings, wx, mz, 0.95, 0.95)) continue;
        lathe(m, wx, mz, [[0.44, FLOOR], [0.44, FLOOR + 0.52], [0.34, FLOOR + 0.62]], 10, basalt);
        m.box(wx, FLOOR + 0.62, mz, 0.42, 0.36, 0.42, P.timber);
      }
    }
    if (fits(frame.rings, maxX - 1.4, cz + spanZ * 0.25, 1.1, 1.1)) {
      m.box(maxX - 1.4, FLOOR, cz + spanZ * 0.25, 0.95, 0.52, 0.95, P.linen);
    }
    return [{
      faces: m.faces,
      labels: [
        { name: "Aqua Traiana Mill Race & Waterwheels", at: [cx, 1.5, cz] },
        { name: "Basalt Millstones & Grain Hoppers", at: [cx, 1.0, cz + Math.min(1.65, spanZ * 0.3)] },
      ],
    }];
  }

  // Wine warehouse (Cellae Vinariae): travertine court, sunken terracotta dolia defossa, oak barrels & stacked amphorae!
  const outerOnly: Rings = frame.rings[0] ? [frame.rings[0]] : frame.rings;
  m.ground(cx, cz, spanX, spanZ, FLOOR + 0.004, P.travertine);
  for (const rz of [-spanZ * 0.28, spanZ * 0.28]) {
    for (let i = -3; i <= 3; i++) {
      const dx = cx + i * Math.min(1.85, spanX * 0.135);
      if (!fits(outerOnly, dx, cz + rz, 0.95, 0.95)) continue;
      lathe(m, dx, cz + rz, [[0.36, FLOOR], [0.48, FLOOR + 0.44], [0.26, FLOOR + 0.68]], 10, P.terracotta);
    }
  }
  for (let i = -2; i <= 2; i++) {
    const bx = cx + i * 1.5;
    if (!fits(outerOnly, bx, cz, 0.9, 0.7)) continue;
    m.box(bx, FLOOR, cz, 0.84, 0.56, 0.58, P.timber);
  }
  const sub = citySolids();
  jar(sub, 0, 0, 0, 0.22, "#b7653d");
  for (const face of sub.faces) {
    m.faces.push({
      ...face,
      points: face.points.map(([px = 0, py = 0, pz = 0]) => [maxX - 1.5 + px / M, FLOOR + py / M, cz + pz / M]),
    });
  }
  return [{
    faces: m.faces,
    labels: [
      { name: "Sunken Dolia Defossa Bays", at: [cx, 0.9, cz - spanZ * 0.24] },
      { name: "Wine Barrels & Amphora Quay", at: [cx, 0.9, cz] },
    ],
  }];
}
