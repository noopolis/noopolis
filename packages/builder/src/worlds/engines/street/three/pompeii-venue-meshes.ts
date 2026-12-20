// The scheduled, moving parts of Pompeii's venues, meshed once and drawn as traffic items by the clock:
// the awning of the Large Theatre, deployed or furled. No city-specific branch lives in the shared painter.
import { citySolids } from "../../../shared/layout/index.ts";
import { asMesh, type CityMesh, type TrafficItem } from "../../../shared/three/index.ts";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { landmarkBaseY } from "../layout/city-landmark-kit.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { THEATRE_PLINTH } from "../layout/pompeii-theatre-ad79.ts";
import { theatreFrame } from "../layout/pompeii-theatre-frame.ts";
import { drawVelarium, type VelariumState } from "../layout/pompeii-theatre-velarium.ts";
import { isWarm, venueBuilding, venueState } from "../layout/pompeii-venue-schedule.ts";
import type { Point3 } from "../layout/street-path-types.ts";

/** The two states of the Large Theatre's awning, in coordinates local to the theatre's floor. */
export interface DrawnVenueMeshes {
  readonly at: Point3;
  /** The awning's reach from its centre in world units, for the view cull. */
  readonly radius: number;
  readonly states: Readonly<Record<VelariumState, CityMesh>>;
}

const radiusOf = (mesh: CityMesh): number =>
  mesh.faces.reduce((r, f) => Math.max(r, ...f.points.map((p) => Math.hypot(p[0] ?? 0, p[2] ?? 0))), 1);

/** Meshes the awning of the Large Theatre for a Pompeii map; undefined for any other city. */
export function collectVenueMeshes(map: CityMap): DrawnVenueMeshes | undefined {
  if (map.city !== "pompeii") return undefined;
  const b = venueBuilding(map, "large-theatre");
  if (!b) return undefined;
  const fr = theatreFrame(b.rings[0] ?? []);
  const [cx, cz] = fr.at(0, 0), y0 = landmarkBaseY(map, b) + THEATRE_PLINTH;
  const build = (state: VelariumState): CityMesh => {
    const m = citySolids();
    drawVelarium({ m, fr, P: (su, sv, y) => { const [x, z] = fr.at(su, sv); return [x - cx, y, z - cz]; } }, state);
    const mesh = asMesh(m);
    mesh.radius = radiusOf(mesh);
    return mesh;
  };
  const states = { deployed: build("deployed"), furled: build("furled") };
  return { at: [cx, y0, cz], radius: Math.max(states.deployed.radius ?? 1, states.furled.radius ?? 1), states };
}

/** Smaller on screen than this many pixels across, the awning is not worth a draw. */
const AWNING_MIN_PX = 24;

/** Is the awning's disc on this camera's screen and big enough to see? A centre off the near and far planes stays
 *  drawn (an eye inside the bowl), so the cull never hides an awning a viewer stands under. */
export function awningInView(venues: DrawnVenueMeshes, camera: SceneCamera): boolean {
  const [x, y, z] = venues.at, c = camera.project([x, y, z]);
  if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return !camera.perspective;
  const r = camera.project([x + camera.right[0] * venues.radius, y + camera.right[1] * venues.radius, z + camera.right[2] * venues.radius]);
  const px = Number.isFinite(r.x) ? Math.hypot(r.x - c.x, r.y - c.y) : Infinity;
  return px >= AWNING_MIN_PX && c.x > -px && c.x < camera.w + px && c.y > -px && c.y < camera.h + px;
}

/** The awning item for a clock reading and the frame's weather; none when a cutaway is open or it is out of view. */
export function activeVenueItems(
  venues: DrawnVenueMeshes | undefined, minute: number, weather: { sun?: number; rain?: number; wind?: number } | undefined,
  camera: SceneCamera,
): TrafficItem[] {
  if (!venues || !awningInView(venues, camera)) return [];
  const state = venueState("large-theatre", { minute, warm: isWarm(weather) });
  if (state.velarium === "none") return [];
  return [{ mesh: venues.states[state.velarium], at: venues.at, scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1] }];
}
