// Heights of the flat layers of the real Amsterdam map, in units. The view's backdrop draws each layer at its
// height and the walk paths follow the same ones, so a walker stands on what is drawn.
import { COVER_KINDS, type CoverKind } from "./amsterdam-map-format.ts";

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
// A railway platform's top, 0.76 m over the rail heads as on Dutch lines.
export const RAILWAY_PLATFORM_Y = TRACK_Y + 0.32;

// A cover polygon's height: later kinds lie over earlier ones.
export const coverY = (kind: CoverKind): number => COVER_Y + COVER_STEP * COVER_KINDS.indexOf(kind);

// Units per robot metre: people at their size on the map, inside a building as in the street. Rooms are furnished at
// the same scale, so people, furniture and storeys keep one proportion.
export const RESIDENT_SCALE = .7;
