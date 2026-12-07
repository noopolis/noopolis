// Bespoke industrial waterfront landmarks of Amsterdam's NDSM Wharf in Noord:
// - NDSM-loods (Scheepsbouwloods, 1922): 161 m x 131 m converted shipyard assembly hall with sawtooth/clerestory bays,
//   weathered corrugated steel siding, red-orange shipyard steel trusses and open cooperative studio interior.
// - Kraanspoor (Trude Hooykaas / OTH, 2007): 262 m cantilevered glass office slab perched on raw concrete 1952 crane-track pillars.
// - Faralda crane (1950s shipyard crane, a hotel since 2014): a red portal crane on the wharf, its three suites in the machine
//   house 35 m up and its jib reaching out over the IJ.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import type { InteriorFinish } from "../../../shared/layout/interior-types.ts";
import type { FloorFixtures } from "../../../shared/layout/place-frame.ts";
import { prism } from "./amsterdam-landmark-kit.ts";
import type { MapLandmark } from "./city-landmark-types.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { room } from "./city-map-rooms.ts";
import { landmarkFrame } from "./new-york-landmark-towers.ts";
import type { StreetRoom } from "./street-scene.ts";

const mtr = (m: number): number => m / CITY_UNIT;
const cycle = (names: readonly (readonly [string, string])[]) => (_floor: number, slot: number): StreetRoom =>
  room(...names[slot % names.length]!);

const STEEL_CLAD = "#5c646c";
const STEEL_DARK = "#3d444b";
const SHIPYARD_BRICK = "#7d4638";
const GANTRY_ORANGE = "#cc4c2c";
const CLERESTORY = "#8da9b8";
const CLERESTORY_GLOW = illuminated("#ffdfa0");
const CONCRETE = "#9e9c96";
const CONCRETE_DARK = "#7a7974";
const KRAAN_GLASS = "#7495a8";
const KRAAN_LOUVER = "#c8d2d8";
const ROOF_METAL = "#4c5359";

const LOODS_FINISH: InteriorFinish = {
  floors: { lobby: "#94928c", reception: "#94928c", office: "#a49e94", meeting: "#9f998e", workshop: "#86847e", cafe: "#a8927c", gallery: "#9e9b94" },
  planks: "#6d6860", hall: ["#9c9992", "#b84e30"], tiles: "#c4c2bc", beams: "#54585c",
};

const emptyFixtures = (): FloorFixtures[] => [{ faces: [], labels: [] }, { faces: [], labels: [] }];

function drawNdsmLoods(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const [cx, cz] = f.at(0, 0);
  const brickH = mtr(4.5), eaveH = mtr(15.5), bayPeak = mtr(21.5);
  // Lower brick plinth + main corrugated steel shipyard shell.
  prism(m, outer, 0, brickH, SHIPYARD_BRICK, ROOF_METAL);
  prism(m, outer, brickH, eaveH, STEEL_CLAD, ROOF_METAL);

  // Three parallel long-span shipyard hall bays with raised glass clerestory monitors and steel trusses.
  const aisles = 3;
  const aisleW = (f.widT * 0.88) / aisles;
  for (let i = 0; i < aisles; i++) {
    const t = ((i + 0.5) / aisles - 0.5) * f.widT * 0.88;
    const [ax, az] = f.at(0, t);
    // Raised monitor lantern running the length of the hall.
    m.box(ax, eaveH, az, f.lenS * 0.92, mtr(3.4), aisleW * 0.56, CLERESTORY, f.yaw);
    m.box(ax, eaveH + mtr(3.4), az, f.lenS * 0.93, mtr(1.2), aisleW * 0.62, ROOF_METAL, f.yaw);
    // Warm interior studio glow peeking through the clerestory strip.
    m.box(ax, eaveH + mtr(0.9), az, f.lenS * 0.924, mtr(1.5), aisleW * 0.58, CLERESTORY_GLOW, f.yaw);
  }

  // Rhythmic exterior shipyard steel buttresses and tall factory glazing along both long walls.
  const ribs = 14;
  for (let i = 0; i <= ribs; i++) {
    const s = (i / ribs - 0.5) * f.lenS * 0.94;
    for (const side of [-1, 1]) {
      const [rx, rz] = f.at(s, side * (f.widT * 0.5 + 0.08));
      m.box(rx, 0, rz, 0.35, eaveH + 0.3, 0.28, STEEL_DARK, f.yaw);
    }
  }
  for (const side of [-1, 1]) {
    const [wx, wz] = f.at(0, side * (f.widT * 0.5 + 0.06));
    m.box(wx, mtr(7.5), wz, f.lenS * 0.90, mtr(5.0), 0.12, CLERESTORY, f.yaw);
  }

  // Signature red-orange NDSM shipyard steel gantry beam & studio portal framing the waterfront gable end.
  for (const end of [-1, 1]) {
    const [gx, gz] = f.at(end * (f.lenS * 0.5 + 0.14), 0);
    m.box(gx, mtr(13.8), gz, 0.32, mtr(2.4), f.widT * 0.94, GANTRY_ORANGE, f.yaw);
    m.box(gx, 0, gz, 0.26, mtr(9.5), mtr(14), STEEL_DARK, f.yaw);
  }
  void cx;
  void cz;
  return bayPeak;
}

function drawKraanspoor(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer);
  const [cx, cz] = f.at(0, 0);
  const pierH = mtr(13.5), deckH = mtr(15.2), glassTop = mtr(26.8);

  // Raw brutalist 1952 concrete shipyard crane-track runway: rhythmic concrete piers + cantilevered runway deck.
  const piers = 18;
  for (let i = 0; i < piers; i++) {
    const s = ((i + 0.5) / piers - 0.5) * f.lenS * 0.94;
    const [px, pz] = f.at(s, 0);
    m.box(px, 0, pz, mtr(2.6), pierH, f.widT * 0.62, CONCRETE, f.yaw);
    m.box(px, pierH - mtr(1.8), pz, mtr(3.4), mtr(1.8), f.widT * 0.88, CONCRETE_DARK, f.yaw);
  }
  // Continuous concrete runway girder slab.
  m.box(cx, pierH, cz, f.lenS * 0.99, deckH - pierH, f.widT * 0.92, CONCRETE, f.yaw);

  // Floating 3-storey cantilevered transparent glass & white-louvered office pavilion hovering above the crane track.
  const hoverBase = deckH + mtr(1.1);
  // Thin steel transfer stilts creating the signature 1.1 m shadow gap above the concrete track.
  for (let i = 0; i < piers; i++) {
    const s = ((i + 0.5) / piers - 0.5) * f.lenS * 0.92;
    const [sx, sz] = f.at(s, 0);
    m.box(sx, deckH, sz, 0.35, mtr(1.1), f.widT * 0.58, STEEL_DARK, f.yaw);
  }
  m.box(cx, hoverBase, cz, f.lenS * 0.97, glassTop - hoverBase, f.widT * 1.04, KRAAN_GLASS, f.yaw);
  // Horizontal double-skin glass louver bands.
  for (const frac of [0.25, 0.55, 0.85, 0.98]) {
    const y = hoverBase + (glassTop - hoverBase) * frac;
    m.box(cx, y, cz, f.lenS * 0.975, 0.22, f.widT * 1.07, KRAAN_LOUVER, f.yaw);
  }
  return glassTop;
}

const NDSM_LOODS: MapLandmark = {
  top: 22 / CITY_UNIT,
  noRoofName: true,
  draw: drawNdsmLoods,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("lobby", "Shipyard Nave", 3), room("office", "Engineering Bay", 2), room("office", "Design Table", 2)],
        [room("meeting", "Field Research Archive", 2), room("workshop", "Prototype Yard", 2), room("cafe", "Wharf Canteen", 2)],
      ],
      spare: cycle([["office", "Studio Loft"], ["workshop", "Maker Bay"], ["meeting", "Critique Room"]]),
      storeys: 2, eave: mtr(15.5), axis: u, hall: { width: 8, through: b.centre },
      finish: LOODS_FINISH, what: "1922 NDSM shipbuilding hall converted into cooperative studios on the IJ",
      fixtures: emptyFixtures,
    };
  },
};

const KRAANSPOOR: MapLandmark = {
  top: 27.1 / CITY_UNIT,
  noRoofName: true,
  draw: drawKraanspoor,
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [
        [room("lobby", "Crane Track Entry", 2), room("office", "Waterfront Studio", 2)],
        [room("meeting", "IJ Gallery", 2), room("office", "North Wing", 2)],
      ],
      spare: cycle([["office", "Glass Studio"], ["meeting", "Overlook Room"]]),
      storeys: 2, eave: mtr(26.8), axis: u, hall: { width: 3.5, through: b.centre },
      finish: LOODS_FINISH, what: "Cantilevered glass office pavilion built atop the 1952 concrete crane runway",
      fixtures: emptyFixtures,
    };
  },
};

const CRANE_RED = "#b5361f";
const CRANE_WINDOW = illuminated("#ffd9a0");

/** The Faralda crane: four portal legs over the quay, a braced lattice tower, the machine house with its three suites and
 *  roof deck, the jib out over the water (south) with its hook, and the counterweight behind. */
function drawFaraldaCrane(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const [cx, cz] = b.centre, portal = mtr(4.5), legTop = mtr(9), towerTop = mtr(35), houseTop = mtr(42), half = mtr(2);
  for (const [sx, sz] of [[-1, -1], [-1, 1], [1, -1], [1, 1]] as const) {
    m.box(cx + sx * portal, 0, cz + sz * portal, mtr(0.9), legTop, mtr(0.9), CRANE_RED);
    m.box(cx + sx * half, legTop, cz + sz * half, mtr(0.5), towerTop - legTop, mtr(0.5), CRANE_RED);
  }
  for (const side of [-1, 1]) {
    m.box(cx, legTop - mtr(1.2), cz + side * portal, portal * 2 + mtr(0.9), mtr(1.2), mtr(0.8), CRANE_RED);
    m.box(cx + side * portal, legTop - mtr(1.2), cz, mtr(0.8), mtr(1.2), portal * 2, CRANE_RED);
  }
  for (let y = legTop + mtr(4.5); y < towerTop; y += mtr(4.5)) {
    for (const side of [-1, 1]) {
      m.box(cx, y, cz + side * half, half * 2, mtr(0.3), mtr(0.3), CRANE_RED);
      m.box(cx + side * half, y, cz, mtr(0.3), mtr(0.3), half * 2, CRANE_RED);
    }
  }
  // The machine house of suites, its lit window bands, and the roof deck.
  m.box(cx, towerTop, cz, mtr(8), houseTop - towerTop, mtr(11), CRANE_RED);
  for (const y of [mtr(37), mtr(39.6)]) m.box(cx, y, cz, mtr(8.2), mtr(1.4), mtr(9), CRANE_WINDOW);
  m.box(cx, houseTop, cz, mtr(7), mtr(1.1), mtr(9), STEEL_DARK);
  // The jib reaching 32 m south over the water, braced in bays, with its hook; the counter-jib and weight behind.
  const jib = mtr(32), y0 = mtr(37.5), y1 = mtr(40.5);
  m.box(cx, y0, cz + mtr(5.5) + jib / 2, mtr(1.4), mtr(0.6), jib, CRANE_RED);
  m.box(cx, y1, cz + mtr(5.5) + jib * 0.45, mtr(1), mtr(0.5), jib * 0.9, CRANE_RED);
  for (let along = mtr(7); along < jib; along += mtr(4)) m.box(cx, y0, cz + mtr(5.5) + along, mtr(0.3), y1 - y0, mtr(0.3), CRANE_RED);
  const tip = cz + mtr(5.5) + jib - mtr(1);
  m.box(cx, mtr(26), tip, mtr(0.12), y0 - mtr(26), mtr(0.12), STEEL_DARK);
  m.box(cx, mtr(25), tip, mtr(1), mtr(1.2), mtr(1), "#d9a520");
  m.box(cx, y0, cz - mtr(5.5) - mtr(5), mtr(1.6), mtr(0.8), mtr(10), CRANE_RED);
  m.box(cx, y0 - mtr(3), cz - mtr(13), mtr(3), mtr(3.5), mtr(3), CONCRETE);
  return houseTop + mtr(1.1);
}

const FARALDA_CRANE: MapLandmark = {
  top: 44 / CITY_UNIT,
  noRoofName: true,
  draw: drawFaraldaCrane,
  bounds: (_map, b) => [b.centre[0] - mtr(6), b.centre[0] + mtr(6), b.centre[1] - mtr(18), b.centre[1] + mtr(38)],
  plan(_map, b) {
    const { u } = orientedBox(b.rings[0] ?? []);
    return {
      floors: [[room("lobby", "Crane Foot", 1), room("gallery", "Machine House Suites", 1)]],
      spare: cycle([["gallery", "Free Suite"], ["gallery", "Secret Suite"], ["gallery", "Mystique Suite"]]),
      storeys: 1, eave: mtr(9), axis: u, hall: { width: 2, through: b.centre },
      finish: LOODS_FINISH, what: "1950s NDSM shipyard crane on the wharf, its machine house now three hotel suites",
      fixtures: emptyFixtures,
    };
  },
};

/** NDSM Wharf's bespoke landmarks, keyed by city.json landmark id (`amsterdam-ndsm/<name>`). */
export const amsterdamNdsmLandmarks: Readonly<Record<string, MapLandmark>> = {
  "amsterdam-ndsm/ndsm-loods": NDSM_LOODS,
  "amsterdam-ndsm/kraanspoor": KRAANSPOOR,
  "amsterdam-ndsm/faralda-crane": FARALDA_CRANE,
};
