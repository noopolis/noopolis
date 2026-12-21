// Heights of the flat layers of the real Amsterdam map, in units. The view's backdrop draws each layer at its
// height and the walk paths follow the same ones, so a walker stands on what is drawn.
import { MODEL_PER_METRE } from "../../../shared/layout/index.ts";
import { CITY_UNIT, COVER_KINDS, type CoverKind } from "./city-map-format.ts";

export const GROUND_Y = 0.30;
// Water draws just over the ground it cuts through.
export const WATER_Y = GROUND_Y + 0.004;
export const COVER_Y = 0.302;
export const COVER_STEP = 0.0005;
export const WAY_Y = 0.31;
// A bridge deck: at street level, just over the ways, between low parapets.
export const BRIDGE_Y = WAY_Y + 0.012;
export const RAIL_Y = 0.315;
export const WALK_Y = 0.33;
// Where vehicles ride: just over the drawn way.
export const ROAD_Y = WAY_Y + 0.006;
// The rail heads of the railway, on a raised ballast bed: where trains ride.
export const TRACK_Y = GROUND_Y + 0.2;
// A railway platform's top, 0.76 m over the rail heads.
export const PLATFORM_OVER_TRACK = 0.32;
export const RAILWAY_PLATFORM_Y = TRACK_Y + PLATFORM_OVER_TRACK;
// Continuous elevated urban railway viaducts (e.g. Berlin Stadtbahn, Tokyo JR viaducts): 7.2 m rail head above
// ground with a 1.2 m deck slab (6.0 m soffit clearance, clear of 5.6 m street tram overhead wires).
export const VIADUCT_TRACK_Y = GROUND_Y + 7.2 / CITY_UNIT;
// Lower elevated urban metro steel viaducts (e.g. Paris Metro 6 Pont de Bir-Hakeim, Metro 5 Viaduc d'Austerlitz).
export const METRO_VIADUCT_Y = GROUND_Y + 2.4;
export const VIADUCT_DECK_THICK = 1.2 / CITY_UNIT;
// Viaduct ballast deck top sits 0.095 units below rail heads.
export const VIADUCT_DECK_DROP = 0.095;

// A cover polygon's height: later kinds lie over earlier ones.
export const coverY = (kind: CoverKind): number => COVER_Y + COVER_STEP * COVER_KINDS.indexOf(kind);

// Units per robot metre for the street's life: walking and riding speeds, lanes, queues and stops. The simulation
// keeps it, so trips take the time they always took.
export const RESIDENT_SCALE = .7;
// Units per model unit for what is drawn at a person's size: people and their pets, robots, furniture, rooms and
// vehicles. A model metre (vehicle-sizes.ts) then spans one map metre, so a person 1.72 m tall stands 1.72 m against
// the mapped streets and buildings, inside a building as in the street.
export const PEOPLE_SCALE = 1 / (CITY_UNIT * MODEL_PER_METRE);
