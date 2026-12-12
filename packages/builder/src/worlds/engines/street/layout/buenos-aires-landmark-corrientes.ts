// Two landmarks of Almagro's avenues:
// - Iglesia de Jesús Sacramentado (Avenida Corrientes 4433, cornerstone 1893 to Merry, Raines and Sackmann, opened
//   1904): a neo-Gothic church of grey render, buttressed bays of pointed lancets under a steep slate roof, its front
//   on Corrientes with a pointed portal, a rose window and one tower in the middle under a slate spire.
// - Las Violetas (Avenida Rivadavia 3899, corner of Medrano, a café since 1884): a French corner house of cream stone,
//   the café's tall arched shopfronts with their 1928 stained glass in violet round the corner, its name over them,
//   three storeys of French windows on iron balconies above and a balustrade over the cornice.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { band, cap, edgesOf, landmarkFrame, lathe, onEdge, opening, ridgeRoof, walls, type Edge } from "./city-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { room } from "./city-map-rooms.ts";
import { cafeFixtures, churchFixtures, cross, frenchBalconies, frenchRows, frontEdge, metres, roseWindow, streetDistance, type FrenchRows } from "./buenos-aires-landmark-kit.ts";
import { frontSide } from "./buenos-aires-landmark-san-carlos.ts";
import { lettering, letteringWidth } from "./landmark-lettering.ts";
import { spareProgram } from "./landmark-program.ts";
import { ALMAGRO_PALETTE as P, SAN_CARLOS_FINISH, VIOLETAS_FINISH } from "./skin-buenos-aires-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const CORRIENTES = ["Avenida Corrientes"];
const NAVE_EAVE = metres(15), NAVE_RISE = metres(7.5), TOWER = metres(6.5), TOWER_TOP = metres(30), SPIRE_TOP = metres(41);
export const SACRAMENTADO_TOP = metres(43.5);

export function drawSacramentado(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const f = landmarkFrame(outer), s = frontSide(map, outer, CORRIENTES), yaw = f.yaw;
  walls(m, outer, 0, NAVE_EAVE, P.gothic);
  ridgeRoof(m, outer, NAVE_EAVE, NAVE_RISE, P.slate, P.gothicShade);
  for (const e of edgesOf(outer, 0.4)) {
    band(m, e, metres(1), 0.1, 0.08, P.gothicShade);
    band(m, e, NAVE_EAVE - 0.24, 0.24, 0.2, P.tracery);
  }
  // Buttressed bays of pointed lancets, a pinnacle on each buttress.
  for (const e of edgesOf(outer, 3)) {
    const bays = Math.max(1, Math.floor(e.length / 2.6)), yawE = Math.atan2(e.u[1], e.u[0]);
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: ((i + 0.5) * e.length) / bays, y: metres(3.2), width: 0.7, height: metres(8.6), head: "pointed",
        glass: illuminated(P.glass, i % 2 === 1), frame: P.tracery, mullions: 1, transoms: 1 });
      const [bx, bz] = onEdge(e, (i * e.length) / bays, 0.22);
      if (i) {
        m.box(bx, 0, bz, 0.42, NAVE_EAVE - 0.6, 0.44, P.gothicShade, yawE);
        lathe(m, bx, bz, [[0.24, NAVE_EAVE - 0.6], [0.16, NAVE_EAVE + 0.4], [0, NAVE_EAVE + 1.3]], 4, P.tracery, yawE + Math.PI / 4);
      }
    }
  }
  // The front on Corrientes: the tower in its middle holds the pointed portal, the rose window and the belfry.
  const out: Point2 = [f.u[0] * s, f.u[1] * s];
  const [tx, tz] = f.at(s * (f.halfU - TOWER / 2 + 0.5), 0);
  m.box(tx, 0, tz, TOWER, TOWER_TOP, TOWER, P.gothic, yaw);
  for (const y of [metres(12), metres(21), TOWER_TOP - 0.3]) m.box(tx, y, tz, TOWER + 0.2, 0.25, TOWER + 0.2, P.tracery, yaw);
  const at = (a: number, c: number): Point2 => [tx + f.u[0] * a + f.v[0] * c, tz + f.u[1] * a + f.v[1] * c], h = TOWER / 2;
  const faces = edgesOf([at(-h, -h), at(h, -h), at(h, h), at(-h, h)]);
  for (const e of faces) {
    opening(m, e, { at: h, y: metres(22), width: 0.8, height: metres(6.5), head: "pointed", glass: P.ink, frame: P.tracery, mullions: 1 });
    if (e.n[0] * out[0] + e.n[1] * out[1] > 0.7) {
      opening(m, e, { at: h, y: 0.05, width: 1.9, height: metres(7.4), head: "pointed", glass: P.tracery });
      opening(m, e, { at: h, y: 0.05, width: 1.45, height: metres(7), head: "pointed", glass: illuminated(P.warmGlass, true), frame: P.gothicShade, mullions: 1 });
      roseWindow(m, e, h, metres(15.5), 0.9, P.tracery, illuminated(P.violet, true));
    }
  }
  for (const [a, c] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    const [px, pz] = at(a * (h - 0.2), c * (h - 0.2));
    lathe(m, px, pz, [[0.26, TOWER_TOP], [0.18, TOWER_TOP + metres(2)], [0, TOWER_TOP + metres(4.5)]], 4, P.tracery, yaw + Math.PI / 4);
  }
  lathe(m, tx, tz, [[TOWER * 0.44, TOWER_TOP], [TOWER * 0.36, TOWER_TOP + metres(2)], [0.1, SPIRE_TOP]], 8, P.slate, yaw + Math.PI / 8);
  cross(m, tx, SPIRE_TOP, tz, SACRAMENTADO_TOP - SPIRE_TOP, yaw + Math.PI / 2, P.iron);
  return SACRAMENTADO_TOP;
}

export const JESUS_SACRAMENTADO: MapLandmark = {
  top: SACRAMENTADO_TOP,
  noRoofName: true,
  draw: drawSacramentado,
  plan(map, b, own) {
    const f = landmarkFrame(b.rings[0] ?? []), s = frontSide(map, b.rings[0] ?? [], CORRIENTES);
    return {
      floors: [[room("chapel", "Nave", 3), room("lobby", "Narthex", 2), ...own.flat()], [room("gallery", "Choir", 2)]],
      spare: spareProgram([[["storage", "Sacristy"], ["chapel", "Adoration chapel"]], [["storage", "Bell room"]]]),
      storeys: 2, eave: metres(11), axis: [f.u[0] * -s, f.u[1] * -s], hall: { width: 4.5, through: b.centre },
      finish: SAN_CARLOS_FINISH, what: "Iglesia de Jesús Sacramentado, the neo-Gothic sanctuary on Avenida Corrientes (1904)",
      fixtures: churchFixtures("Altar of the Blessed Sacrament", "Organ"),
    };
  },
};

const RIVADAVIA = ["Avenida Rivadavia"], MEDRANO = ["Avenida Medrano", "Medrano"];
const CAFE = metres(5.6), STEP = metres(3.4), UPPER = 3;
export const VIOLETAS_TOP = CAFE + UPPER * STEP + metres(1.2);
const VIOLETAS_ROWS: FrenchRows = { from: CAFE + 0.25, storeys: UPPER, step: STEP, bay: 1.3, frame: P.cornice, slab: P.stoneShade,
  balconies: (s) => (s === 0 ? "run" : "each") };
// The café's fronts on its two avenues.
const streetFronts = (map: CityMap, outer: readonly Point2[]): Edge[] =>
  edgesOf(outer, 1).filter((e) => streetDistance(map, onEdge(e, e.length / 2, 1.5), [...RIVADAVIA, ...MEDRANO]) <= 8);

// The café's two street fronts: the edges facing Rivadavia and Medrano.
function fronts(map: CityMap, ring: readonly Point2[]): Edge[] {
  const a = frontEdge(map, ring, RIVADAVIA, 2), b = frontEdge(map, ring, MEDRANO, 2);
  return [a, b].filter((e): e is Edge => !!e && streetDistance(map, onEdge(e, e.length / 2, 1.5), [...RIVADAVIA, ...MEDRANO]) < 8);
}

export function drawVioletas(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [];
  if (outer.length < 3) return b.top;
  const eave = CAFE + UPPER * STEP;
  walls(m, outer, 0, CAFE, P.cream);
  walls(m, outer, CAFE, eave, P.cream);
  walls(m, outer, eave, VIOLETAS_TOP, P.stoneShade);
  cap(m, outer, VIOLETAS_TOP, P.zinc, 0.9);
  for (const e of edgesOf(outer, 0.3)) {
    band(m, e, CAFE - 0.2, 0.2, 0.16, P.cornice);
    band(m, e, eave - 0.3, 0.3, 0.3, P.cornice);
  }
  // The café's shopfronts on both avenues: tall arches, clear below, its violet stained glass in the heads.
  const street = streetFronts(map, outer);
  for (const e of street) {
    const bays = Math.max(1, Math.floor(e.length / 1.9));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays, w = Math.min(1.25, e.length / bays - 0.35);
      opening(m, e, { at, y: 0.1, width: w, height: CAFE - 1.15, head: "round", glass: illuminated(P.violet, true), frame: P.ink, mullions: 2 });
      opening(m, e, { at, y: 0.1, width: w * 0.9, height: (CAFE - 1.15) * 0.6, head: "square", glass: illuminated(P.warmGlass, true), frame: P.ink, mullions: 1 });
    }
  }
  frenchRows(m, outer, VIOLETAS_ROWS, street);
  // Its name over the shopfronts on both avenues.
  for (const e of fronts(map, outer)) {
    const text = "LAS VIOLETAS", pixel = Math.min(0.1, (e.length * 0.8) / letteringWidth(text));
    lettering(m, text, onEdge(e, e.length / 2, 0.05), CAFE - 0.98, e.u, e.n, pixel, 0.05, P.gold);
  }
  return VIOLETAS_TOP;
}

export const LAS_VIOLETAS: MapLandmark = {
  top: VIOLETAS_TOP,
  noRoofName: true,
  draw: drawVioletas,
  balconies: (map, b) => frenchBalconies(VIOLETAS_ROWS, streetFronts(map, b.rings[0] ?? [])),
  plan(map, b, own) {
    const f = landmarkFrame(b.rings[0] ?? []), front = frontEdge(map, b.rings[0] ?? [], RIVADAVIA, 2);
    return {
      floors: [[room("cafe", "Café Las Violetas", 4), ...own.flat()], [room("storage", "Pastry kitchen", 2)]],
      spare: spareProgram([[["kitchen", "Kitchen"], ["storage", "Pantry"]], [["office", "Office"], ["storage", "Store"]]]),
      storeys: 2, eave: metres(9), axis: front?.u ?? f.u, hall: { width: 4, through: b.centre },
      finish: VIOLETAS_FINISH, what: "Las Violetas, the café at Rivadavia and Medrano since 1884",
      fixtures: cafeFixtures("Pastry counter", "Pastry kitchen"),
    };
  },
};
