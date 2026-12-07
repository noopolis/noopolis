// Bespoke suburban landmarks of Berlin-Zehlendorf:
// - Johanneskirche (Schlachtensee, 1912): warm brick Jugendstil/neo-Romanesque church with slate gable roof and copper spire.
// - Haus am Waldsee (1922): English-country-house brick villa and contemporary art museum overlooking Waldsee.
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { FloorFixtures } from "../../../shared/layout/place-frame.ts";
import { clock, edgesOf, hipRoof, lathe, opening, prism, ridgeRoof } from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { landmarkFrame } from "./new-york-landmark-towers.ts";
import type { StreetRoom } from "./street-scene.ts";

const mtr = (m: number): number => m / CITY_UNIT;
const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const BRICK = "#994e3c";
const BRICK_DARK = "#7d3d2f";
const PLASTER_CREAM = "#e6decb";
const SLATE = "#454c54";
const TERRACOTTA = "#a2523a";
const COPPER = "#588774";
const GLASS = "#56707c";

const VILLA_FINISH: InteriorFinish = {
  floors: { lobby: "#ccb086", gallery: "#d8c9ae", office: "#c49c6e", cafe: "#c8a882", chapel: "#b8aa96" },
  planks: "#8b6642", hall: ["#ece5d6", "#a85a40"], tiles: "#f0ece2", beams: "#684c34",
};

const emptyFixtures = (): FloorFixtures[] => [{ faces: [], labels: [] }, { faces: [], labels: [] }];

function drawJohanneskirche(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const eave = mtr(13.5), roofRise = mtr(8.5);
  prism(m, outer, 0, eave, BRICK, SLATE);
  ridgeRoof(m, outer, eave, roofRise, SLATE, BRICK_DARK);

  // Tall arched church windows along the nave walls.
  for (const e of edgesOf(outer, 4)) {
    const count = Math.max(1, Math.floor(e.length / 4.2));
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.5) / count) * e.length;
      opening(m, e, { at: s, y: mtr(3.5), width: mtr(2.0), height: mtr(7.5), head: "round", glass: GLASS, frame: PLASTER_CREAM, mullions: 1 });
    }
  }

  // Steep brick bell tower + patinated copper Jugendstil lantern spire at one end of the nave.
  const [tx, tz] = f.at(f.lenS * 0.34, 0);
  const towerW = Math.min(f.widT * 0.52, mtr(9.5));
  const towerTop = mtr(27), spireTop = mtr(44);
  m.box(tx, 0, tz, towerW, towerTop, towerW, BRICK, f.yaw);
  m.box(tx, towerTop - 0.3, tz, towerW + 0.35, 0.4, towerW + 0.35, PLASTER_CREAM, f.yaw);
  clock(m, tx + f.u[0] * (towerW * 0.51), mtr(22.5), tz + f.u[1] * (towerW * 0.51), f.u, mtr(1.3), PLASTER_CREAM, "#2e3438");
  lathe(m, tx, tz, [
    [towerW * 0.54, towerTop],
    [towerW * 0.44, mtr(31)],
    [towerW * 0.28, mtr(34)],
    [towerW * 0.22, mtr(38)],
    [0.12, spireTop],
  ], 8, COPPER);
  return spireTop;
}

function drawHausAmWaldsee(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const eave = mtr(10.5), roofRise = mtr(5.5);
  prism(m, outer, 0, mtr(1.4), "#9e9688", TERRACOTTA);
  prism(m, outer, mtr(1.4), eave, BRICK, TERRACOTTA);
  hipRoof(m, outer, eave, roofRise, TERRACOTTA);

  // Country-house mullioned windows and garden veranda cornice.
  for (const e of edgesOf(outer, 3.5)) {
    const count = Math.max(2, Math.floor(e.length / 3.4));
    for (let i = 0; i < count; i++) {
      const s = ((i + 0.5) / count) * e.length;
      opening(m, e, { at: s, y: mtr(2.4), width: mtr(1.7), height: mtr(3.0), head: "square", glass: GLASS, frame: PLASTER_CREAM, mullions: 1, transoms: 1 });
      opening(m, e, { at: s, y: mtr(6.4), width: mtr(1.5), height: mtr(2.6), head: "square", glass: GLASS, frame: PLASTER_CREAM, mullions: 1, transoms: 1 });
    }
  }
  // Twin brick chimneys rising above the hipped terracotta roof.
  for (const side of [-1, 1]) {
    const [cx, cz] = f.at(side * f.lenS * 0.24, 0);
    m.box(cx, eave + mtr(2.0), cz, mtr(1.6), mtr(5.0), mtr(1.6), BRICK_DARK, f.yaw);
  }
  return eave + roofRise + mtr(1.2);
}

const JOHANNESKIRCHE: MapLandmark = {
  top: 44 / CITY_UNIT,
  noRoofName: true,
  draw: drawJohanneskirche,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("chapel", "Kirchenschiff", 3), room("lobby", "Vorhalle", 2)]],
      spare: cycle([["chapel", "Gemeindesaal"], ["office", "Sakristei"]]),
      storeys: 1, eave: mtr(13.5), axis: u, hall: { width: 5, through: b.centre },
      finish: VILLA_FINISH, what: "1912 brick parish church in Schlachtensee with copper spire",
      fixtures: emptyFixtures,
    };
  },
};

const HAUS_AM_WALDSEE: MapLandmark = {
  top: 17.5 / CITY_UNIT,
  noRoofName: true,
  draw: drawHausAmWaldsee,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("lobby", "Foyer", 2), room("gallery", "Gartensaal", 3), room("cafe", "Waldsee Café", 2)],
        [room("gallery", "Obergeschoss Galerie", 2), room("office", "Archiv", 2)],
      ],
      spare: cycle([["gallery", "Ausstellungsraum"], ["meeting", "Atelier"]]),
      storeys: 2, eave: mtr(10.5), axis: u, hall: { width: 4.5, through: b.centre },
      finish: VILLA_FINISH, what: "1922 Zehlendorf brick villa and contemporary art house beside Waldsee",
      fixtures: emptyFixtures,
    };
  },
};

/** Zehlendorf's bespoke landmarks, keyed by city.json landmark id (`berlin-zehlendorf/<name>`). */
export const berlinZehlendorfLandmarks: Readonly<Record<string, MapLandmark>> = {
  "berlin-zehlendorf/johanneskirche": JOHANNESKIRCHE,
  "berlin-zehlendorf/haus-am-waldsee": HAUS_AM_WALDSEE,
};
