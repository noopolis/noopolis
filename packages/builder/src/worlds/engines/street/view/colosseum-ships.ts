// The show with ships of the year 80, in a chunk of its own that is fetched when a visitor first starts it: what stands in
// the arena at this second, the water in it, and everybody of the show. It runs on real seconds and ends by itself.
import { citySolids, type SceneCamera } from "../../../shared/layout/index.ts";
import { asMesh, type CityMesh, type Figure, type OwnDraw, type TrafficItem } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { depthOf, PODIUM, SAND, type ColosseumSite } from "../layout/colosseum-plan.ts";
import { basinWater, drawBasin, drawBoards } from "../layout/colosseum-ships-basin.ts";
import { STRIKES } from "../layout/colosseum-ships-course.ts";
import { BASIN, floorAway, SHOW, thrill, waterAt } from "../layout/colosseum-ships-plan.ts";
import { groundPalette } from "../three/city-ground-layers.ts";
import { DrawnFleet } from "../three/colosseum-fleet.ts";
import { drawFleets } from "../three/colosseum-ships-figures.ts";

/** The arena at one second of the show. */
export interface ShipsScene {
  /** The basin and what is left of its floor; none while the sand lies as ever. */
  readonly meshes: readonly CityMesh[];
  /** Where the ground of the city gives way, and the water in it with how far it stands under the arcade floor. */
  readonly groundCut: { readonly cavity: CityMesh; readonly pool?: { readonly vertices: Float32Array; readonly lift: number; readonly clear: number } } | undefined;
}
export interface ShipsShow {
  at(t: number): ShipsScene;
  /** Its people in the bodies of the house, `dressed` while those are drawn, else as plain items, and its boats where `own` cannot draw them yet; `covered`: the awning is out. */
  people(camera: SceneCamera, t: number, covered: boolean, dressed: boolean): { readonly items: readonly TrafficItem[]; readonly crew: readonly Figure[] };
  /** The boats and the water for near eyes. */
  readonly own: OwnDraw;
  /** How loudly the house takes part, 0 to 1. */
  thrill(t: number): number;
}
export const SHOW_LONG = SHOW.end;

/** Water of a few feet over brown mortar, stirred by eight ships: duller than the river's. */
const WATER = [.3, .32, .22] as const;
/** How much of the bed an eye straight above sees through this many metres of it. */
const clearAt = (deep: number): number => .56 * Math.exp(-.5 * deep);
/** In how many steps the boards go. */
const STEPS = 26;
const made = (draw: (m: ReturnType<typeof citySolids>) => void): CityMesh => { const m = citySolids(); draw(m); return asMesh(m); };

export function shipsShow(site: ColosseumSite): ShipsShow {
  const basin = made((m) => { drawBasin(m, site); }), cavity = made((m) => { m.face(Array.from({ length: 80 }, (_, i) => site.at(i, depthOf(PODIUM.front), SAND)), "#000000"); });
  const water = basinWater(site, WATER, groundPalette("rome").water.surface), fleet = new DrawnFleet(site);
  let boards: { readonly step: number; readonly mesh: CityMesh } | undefined;
  return {
    at(t) {
      const away = floorAway(t);
      if (away <= 0) return { meshes: [], groundCut: undefined };
      const step = Math.ceil(away * STEPS), level = waterAt(t);
      if (boards?.step !== step) boards = { step, mesh: made((m) => { drawBoards(m, site, step / STEPS); }) };
      return { meshes: step < STEPS ? [basin, boards.mesh] : [basin], groundCut: { cavity, ...(level !== undefined && !fleet.ready && { pool: { vertices: water, lift: level / CITY_UNIT, clear: clearAt(level - BASIN) } }) } };
    },
    people: (camera, t, covered, dressed) => drawFleets(site, camera, t, fleet, covered ? 1 : 0, dressed),
    own: fleet,
    thrill: (t) => thrill(t, STRIKES),
  };
}
