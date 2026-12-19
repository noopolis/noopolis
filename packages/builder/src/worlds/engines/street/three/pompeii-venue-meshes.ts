// The scheduled, moving parts of Pompeii's venues, meshed once and drawn as traffic items by the clock:
// the awning of the Large Theatre, deployed or furled. No city-specific branch lives in the shared painter.
import { citySolids } from "../../../shared/layout/index.ts";
import { asMesh, type CityMesh, type TrafficItem } from "../../../shared/three/index.ts";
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
  return { at: [cx, y0, cz], states: { deployed: build("deployed"), furled: build("furled") } };
}

/** The awning item for a clock reading and the frame's weather; none when a cutaway is open. */
export function activeVenueItems(
  venues: DrawnVenueMeshes | undefined, minute: number, weather: { sun?: number; rain?: number; wind?: number } | undefined,
): TrafficItem[] {
  if (!venues) return [];
  const state = venueState("large-theatre", { minute, warm: isWarm(weather) });
  if (state.velarium === "none") return [];
  return [{ mesh: venues.states[state.velarium], at: venues.at, scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1] }];
}
