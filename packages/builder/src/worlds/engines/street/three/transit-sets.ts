// The city fleets a live tram, metro or train is drawn as, each measured after the real one in metres like the
// train sets (train-sets.ts), and the scale it draws at. Urban fleets stand beside the people who ride them, so they
// draw at the people's own metre (vehicle-sizes.ts); main-line sets keep the railway's, under its contact wire.
import { renderLook } from "../../../core/index.ts";
import { MODEL_PER_METRE } from "../../../shared/layout/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PEOPLE_SCALE } from "../layout/city-map-levels.ts";
import { TRAM_WIRE } from "./city-detail-rails.ts";
import { TRAIN_SETS, type TrainLivery, type TrainSet } from "./train-sets.ts";

// The street tram wire's height over the rails on the map (city-detail-rails.ts), in a people-scale fleet's metres.
export const TRAM_WIRE_M = TRAM_WIRE / (MODEL_PER_METRE * PEOPLE_SCALE);

const BVG_YELLOW = "#efc319", BVG_DARK = "#1d2126", BVG_ROOF = "#e4e7ea", UNDERFRAME = "#34393e";

// A five-module low-floor tram: two cab modules and three between, joined on their bogies, one door a module a side.
function lowFloorTram(model: string, name: string, length: number, cab: number, livery: TrainLivery): TrainSet {
  return {
    model, name, cars: 5, cab, middle: (length - 2 * cab) / 3, width: 2.4, height: 3.3, underside: .3, floor: .35,
    rows: [[.95, 2.6]], pitch: 1.45, pillar: .12, doors: 1, doorInset: 0, doorWidth: 1.3, doorHeight: 2.1, centreDoors: true, leaves: true,
    nose: 1.7, form: "blunt", articulated: true, pivot: 2.4, wheelbase: 1.8, wheel: .31, pantographs: [2], contact: TRAM_WIRE_M, livery,
  };
}

// A metro unit: steel cars on two bogies each, fed from a third rail.
function metro(model: string, name: string, cars: number, car: number, width: number, height: number, livery: TrainLivery): TrainSet {
  return {
    model, name, cars, cab: car, middle: car, width, height, underside: .55, floor: 1.0, rows: [[1.4, 2.45]], pitch: 1.5, pillar: .16,
    doors: 2, doorInset: car / 4.4, doorWidth: 1.3, doorHeight: 1.92, leaves: true, nose: .7, form: "blunt", articulated: false, pivot: 2.1,
    wheelbase: 1.9, wheel: .38, pantographs: [], livery,
  };
}

export type TransitModel = "gvb-15g" | "bvg-flexity" | "bvg-hk" | "bvg-ik" | "subte-200" | "ratp-metro";

export const TRANSIT_SETS: Readonly<Record<TransitModel, TrainSet>> = {
  // GVB 15G, CAF Urbos 100: 30.0 m in five modules, 2.40 m wide, white with a dark window band and a blue foot.
  "gvb-15g": lowFloorTram("gvb-15g", "GVB 15G tram", 30.0, 7.9, { body: "#eef0ee", skirt: UNDERFRAME, roof: "#c9ced1", glass: "#1b2329",
    door: "#eef0ee", band: "#23292e", pad: [.08, .2], foot: "#1d4a9b", mask: "#16191c", nose: "#eef0ee", brow: "#23292e" }),
  // BVG Flexity Berlin: 30.8 m in five modules, 2.40 m wide, traffic yellow with a charcoal window band.
  "bvg-flexity": lowFloorTram("bvg-flexity", "BVG Flexity tram", 30.8, 8.2, { body: BVG_YELLOW, skirt: UNDERFRAME, roof: BVG_ROOF,
    glass: "#1b2126", door: BVG_YELLOW, band: BVG_DARK, pad: [.06, .16], mask: BVG_DARK, nose: BVG_YELLOW, brow: BVG_DARK }),
  // BVG HK, the small-profile U-Bahn: 12.8 m cars, 2.30 m wide, 3.40 m tall, in yellow.
  "bvg-hk": metro("bvg-hk", "BVG HK small-profile U-Bahn", 4, 12.8, 2.3, 3.4, { body: BVG_YELLOW, skirt: UNDERFRAME, roof: "#b9bec2",
    glass: "#1b2126", door: BVG_YELLOW, band: BVG_DARK, pad: [.08, .1], mask: BVG_DARK, nose: BVG_YELLOW, brow: BVG_DARK }),
  // BVG IK, the large-profile U-Bahn: 16.5 m cars, 2.65 m wide, 3.45 m tall.
  "bvg-ik": metro("bvg-ik", "BVG IK large-profile U-Bahn", 4, 16.5, 2.65, 3.45, { body: BVG_YELLOW, skirt: UNDERFRAME, roof: "#b9bec2",
    glass: "#1b2126", door: BVG_YELLOW, band: BVG_DARK, pad: [.08, .1], mask: BVG_DARK, nose: BVG_YELLOW, brow: BVG_DARK }),
  // Subte Line A, CITIC-CNR 200 series: 17.6 m cars in fives, 2.60 m wide, white with the line's sky-blue stripe.
  "subte-200": metro("subte-200", "Subte 200 series", 5, 17.6, 2.6, 3.7, { body: "#eceeea", skirt: UNDERFRAME, roof: "#b6bcc0",
    glass: "#161b20", door: "#d7dbdc", band: "#1b2024", pad: [.06, .1], stripe: { color: "#22a7dd", y: .95, h: .26 }, mask: "#161b20",
    nose: "#eceeea", brow: "#22a7dd" }),
  // RATP Paris Metro Line 6 (Detailed look only): five 15.1 m cars on rubber tyres, 2.44 m wide, dark with a jade band
  // over a cream foot and a white roof, three doors a side.
  "ratp-metro": { ...metro("ratp-line6", "RATP Metro Line 6", 5, 15.1, 2.44, 3.48, { body: "#2a2826", skirt: UNDERFRAME, roof: "#e9e9e4",
    glass: "#28333c", door: "#2a2826", stripe: { color: "#21a58a", y: 1.36, h: .18 }, foot: "#dedccf", mask: "#161617",
    nose: "#2a2826", brow: "#21a58a" }), floor: .82, doors: 3, doorInset: 3.15, doorHeight: 2.1 },
};

// Live line models drawn as a skin's main-line sets.
const MAIN_LINE: Readonly<Record<string, keyof typeof TRAIN_SETS>> = {
  icng: "ns-icng", intercity: "ns-virm", "sprinter-sng": "ns-sng", "sbahn-br481": "sbahn-br481",
  "jr-e235": "jr-e235", "jr-e233": "jr-e233", "jr-e233-kt": "jr-e233-kt",
};
const liveSets = new Map(Object.entries(MAIN_LINE).map(([id, model]) => [id, { ...TRAIN_SETS[model], leaves: true }]));

/** A set and how many world units one of its metres spans, for a live vehicle at the people's `scale`. */
export interface TransitDraw { set: TrainSet; unit: number }

/** The set a live tram, metro or train draws as in a city, or undefined to draw its plain model. */
export function transitSetOf(cityId: string | undefined, vehicleModel: string | undefined, mode: string | undefined, scale: number): TransitDraw | undefined {
  if (!cityId || !vehicleModel) return undefined;
  const people = MODEL_PER_METRE * scale, railway = 1 / CITY_UNIT;
  const city = cityId.startsWith("amsterdam") ? "amsterdam" : cityId.startsWith("berlin") ? "berlin" : cityId.startsWith("buenos-aires") ? "buenos-aires" : cityId;
  if (vehicleModel === "tram" && mode === "tram" && city === "amsterdam") return { set: TRANSIT_SETS["gvb-15g"], unit: people };
  if (vehicleModel === "yellow-tram") return { set: TRANSIT_SETS["bvg-flexity"], unit: people };
  if (vehicleModel === "metro-small" && city === "berlin") return { set: TRANSIT_SETS["bvg-hk"], unit: people };
  if (vehicleModel === "metro-large" && city === "berlin") return { set: TRANSIT_SETS["bvg-ik"], unit: people };
  if (vehicleModel === "metro-large" && city === "buenos-aires") return { set: TRANSIT_SETS["subte-200"], unit: people };
  if (vehicleModel === "ratp-metro" && city === "paris" && renderLook() === "detailed") return { set: TRANSIT_SETS["ratp-metro"], unit: railway };
  const set = liveSets.get(vehicleModel);
  return set ? { set, unit: railway } : undefined;
}
