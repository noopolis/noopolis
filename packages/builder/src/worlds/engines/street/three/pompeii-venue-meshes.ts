// The scheduled, moving parts of Pompeii's venues, meshed once and drawn as traffic items by the clock:
// the awnings of the Large Theatre and the Amphitheatre, deployed or furled. No city-specific branch lives in the shared painter.
import { citySolids, type CitySolids } from "../../../shared/layout/index.ts";
import { asMesh, type CityMesh, type TrafficItem } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { landmarkBaseY } from "../layout/city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { THEATRE_PLINTH } from "../layout/pompeii-theatre-ad79.ts";
import { theatreFrame } from "../layout/pompeii-theatre-frame.ts";
import { amphitheatreFrame } from "../layout/pompeii-amphitheatre-plan.ts";
import { drawAmphitheatreVelarium } from "../layout/pompeii-amphitheatre-velarium.ts";
import { drawVelarium, type VelariumState } from "../layout/pompeii-theatre-velarium.ts";
import { AMPHITHEATRE, LARGE_THEATRE, POMPEII_VENUE_DATA, isWarm, venueBuilding, venueState, type VenueData, type VenueId } from "../layout/pompeii-venue-schedule.ts";
import type { Point3 } from "../layout/street-path-types.ts";

/** The two states of a venue's awning, in coordinates local to the venue's floor. */
export interface DrawnAwning {
  readonly at: Point3;
  /** The awning's reach from its centre in world units, for the view cull. */
  readonly radius: number;
  readonly states: Readonly<Record<VelariumState, CityMesh>>;
}

/** Every venue's awning, by venue id. */
export interface DrawnVenueMeshes {
  readonly awnings: Readonly<Record<VenueId, DrawnAwning>>;
}

/** How a venue's awning is meshed: one builder per venue, registered next to its row in the venue table. */
export type AwningKit = (map: CityMap, b: MapBuilding) => DrawnAwning;

const radiusOf = (mesh: CityMesh): number =>
  mesh.faces.reduce((r, f) => Math.max(r, ...f.points.map((p) => Math.hypot(p[0] ?? 0, p[2] ?? 0))), 1);

function theatreAwning(map: CityMap, b: MapBuilding): DrawnAwning {
  const fr = theatreFrame(b.rings[0] ?? []);
  const [cx, cz] = fr.at(0, 0), y0 = landmarkBaseY(map, b) + THEATRE_PLINTH;
  return awning([cx, y0, cz], (m, state) => { drawVelarium({ m, fr, P: (su, sv, y) => { const [x, z] = fr.at(su, sv); return [x - cx, y, z - cz]; } }, state); });
}

function amphitheatreAwning(map: CityMap, b: MapBuilding): DrawnAwning {
  const f = amphitheatreFrame(map, b);
  return awning([f.cx, f.arenaY, f.cz], (m, state) => { drawAmphitheatreVelarium(m, f, state); });
}

/** Both states of an awning meshed, each drawn round `at`. */
function awning(at: Point3, draw: (m: CitySolids, state: VelariumState) => void): DrawnAwning {
  const build = (state: VelariumState): CityMesh => {
    const m = citySolids();
    draw(m, state);
    const mesh = asMesh(m);
    mesh.radius = radiusOf(mesh);
    return mesh;
  };
  const states = { deployed: build("deployed"), furled: build("furled") };
  return { at, radius: Math.max(states.deployed.radius ?? 1, states.furled.radius ?? 1), states };
}

export const VENUE_AWNINGS: Readonly<Record<VenueId, AwningKit>> = { [LARGE_THEATRE]: theatreAwning, [AMPHITHEATRE]: amphitheatreAwning };

/** Meshes the awning of every venue that has one on a Pompeii map; undefined for any other city or when none is found. */
export function collectVenueMeshes(
  map: CityMap, data: VenueData = POMPEII_VENUE_DATA, kits: Readonly<Record<VenueId, AwningKit>> = VENUE_AWNINGS,
): DrawnVenueMeshes | undefined {
  if (map.city !== "pompeii") return undefined;
  const awnings: Record<VenueId, DrawnAwning> = {};
  for (const [venue, kit] of Object.entries(kits)) {
    const b = venueBuilding(map, venue, data);
    if (b) awnings[venue] = kit(map, b);
  }
  return Object.keys(awnings).length ? { awnings } : undefined;
}

/** Smaller on screen than this many pixels across, the awning is not worth a draw. */
const AWNING_MIN_PX = 24;

/** Is the awning's disc on this camera's screen and big enough to see? A centre off the near and far planes stays
 *  drawn (an eye inside the bowl), so the cull never hides an awning a viewer stands under. */
export function awningInView(awning: DrawnAwning, camera: SceneCamera): boolean {
  const [x, y, z] = awning.at, c = camera.project([x, y, z]);
  if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return !camera.perspective;
  const r = camera.project([x + camera.right[0] * awning.radius, y + camera.right[1] * awning.radius, z + camera.right[2] * awning.radius]);
  const px = Number.isFinite(r.x) ? Math.hypot(r.x - c.x, r.y - c.y) : Infinity;
  return px >= AWNING_MIN_PX && c.x > -px && c.x < camera.w + px && c.y > -px && c.y < camera.h + px;
}

/** The awning items for a clock reading and the frame's weather, one per venue that shows one; none when a cutaway is open
 *  or the awning is out of view. */
export function activeVenueItems(
  venues: DrawnVenueMeshes | undefined, minute: number, weather: { sun?: number; rain?: number; wind?: number } | undefined,
  camera: SceneCamera, data: VenueData = POMPEII_VENUE_DATA,
): TrafficItem[] {
  if (!venues) return [];
  const warm = isWarm(weather), items: TrafficItem[] = [];
  for (const [venue, awning] of Object.entries(venues.awnings)) {
    if (!awningInView(awning, camera)) continue;
    const state = venueState(venue, { minute, warm }, data);
    if (state.velarium !== "none") items.push({ mesh: awning.states[state.velarium], at: awning.at, scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1] });
  }
  return items;
}
