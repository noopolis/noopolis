// Ambient figures are scenery only. They never enter a resident's history or police reports.
import { clearRetryPause, nextRetryAt, nowMs } from "../../../core/index.ts";
import { inFootprint, pointInRing, type SceneCamera } from "../../../shared/layout/index.ts";
import type { TrafficPose } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { mapBuildingId } from "../layout/city-map-visit.ts";
import { windowRooms } from "../layout/city-map-window-rooms.ts";
import { AMPHITHEATRE, venueBuilding } from "../layout/pompeii-venue-schedule.ts";
import type { NightPose } from "../layout/red-window-figures.ts";
import type { DrawnStands } from "../three/pompeii-stands.ts";
import { shopLife } from "./ancient-shop-life.ts";
import { colosseumPeople } from "./colosseum.ts";
import { shellHides } from "./venue-shell-cull.ts";

interface Spot { x: number; z: number; heading: number }
const cache = new WeakMap<CityMap, { stops: Spot[]; club: boolean }>();

function sites(map: CityMap) {
  const prior = cache.get(map);
  if (prior) return prior;
  const stops: Spot[] = [];
  for (const room of windowRooms(map)) {
    const x = room.x + room.nx * 1.24, z = room.z + room.nz * 1.24;
    if (stops.some(p => Math.hypot(p.x - x, p.z - z) < 2.4)) continue;
    if (map.buildingsNear(x, z).some(b => pointInRing([x, z], b.rings[0]!))) continue;
    stops.push({ x, z, heading: Math.atan2(-room.nz, -room.nx) });
  }
  // The mapped shop on the north side stands in for a fictional club. Its entrance faces the pedestrian way.
  const club = map.ways.some(w => w.kind === "pedestrian" && w.name === "Rembrandtplein")
    && map.buildingsNear(116, 311, 2).some(b => b.use === "shop" && Math.abs(b.box[3] - 311.6) < .1);
  const result = { stops, club };
  cache.set(map, result);
  return result;
}

interface OpenedAs { values(): Iterable<{ readonly id: string; readonly x: number; readonly z: number }> }
const opened = new WeakMap<CityMap, Map<number, string>>();
/** The id a map building opens by: the place a society put in it, else the building itself. */
export function opensAs(map: CityMap, index: number, places: OpenedAs): string {
  let ids = opened.get(map);
  if (!ids) opened.set(map, (ids = new Map()));
  let id = ids.get(index);
  if (!id) {
    const rings = map.buildings[index]?.rings ?? [];
    id = [...places.values()].find((p) => inFootprint([p.x, p.z], rings))?.id ?? mapBuildingId(index);
    ids.set(index, id);
  }
  return id;
}

let loading: Promise<void> | undefined, venues: typeof import("./pompeii-venue-people.ts") | undefined, retryAt = 0;
/** Fetches the code of Pompeii's people, once. */
export const loadVenuePeople = (): Promise<void> =>
  (loading ??= import("./pompeii-venue-people.ts").then((code) => { venues = code; clearRetryPause("night-street-life"); }, (error: unknown) => {
    loading = undefined;
    retryAt = nextRetryAt("night-street-life");
    throw error;
  }));
/** That code once it is in; the first call starts fetching it. */
const venuePeople = (): typeof venues => { if (!venues && nowMs() >= retryAt) void loadVenuePeople().catch(() => {}); return venues; };

const noStands: DrawnStands = { poses: [], items: [] };
/** The thousands of spectators of a Pompeian show, drawn for this camera; none while their building stands open. */
export function venueStands(map: CityMap | undefined, minute: number | undefined, camera: SceneCamera, open: { id?: string | null | undefined; amount?: number | undefined } | undefined, places: OpenedAs): DrawnStands {
  if (map?.city === "rome" && minute !== undefined) {
    const shops = shopLife(map, minute % 1440, camera), house = colosseumPeople(map, minute % 1440, camera);
    return house ? { poses: [...shops, ...house.poses], items: house.items } : { poses: shops, items: [] };
  }
  if (map?.city !== "pompeii" || minute === undefined || minute < 0) return noStands;
  const people = venuePeople();
  if (!people) return noStands;
  const b = (open?.amount ?? 0) > 0.5 ? venueBuilding(map, AMPHITHEATRE) : undefined, eye = camera.perspective?.eye;
  if (b && opensAs(map, b.index, places) === open?.id) return noStands;
  const { poses, items } = people.drawnStands(map, minute % 1440, camera, (shell) => (x, y, z) => !!eye && shellHides(shell, eye, x, y, z)), things = [...people.marketItems(map, minute % 1440, camera), ...people.offeringItems(map, minute % 1440, camera), ...people.wallFootItems(map, camera)];
  return { poses, items: things.length ? [...items, ...things] : items };
}

export function nightStreetLife(map: CityMap | undefined, minute: number, emit: (pose: NightPose) => void, props: TrafficPose[], places: OpenedAs = []) {
  if (map?.city === "pompeii") venuePeople()?.venueLifePoses(map, minute, (pose) => {
    const roof = pose["indoors"], shut = pose["closedOnly"];
    emit(typeof roof === "number" ? { ...pose, inside: { id: opensAs(map, roof, places), floor: 0 } }
      : typeof shut === "number" ? { ...pose, goneWhenOpen: opensAs(map, shut, places) } : pose);
  });
  if (!map || map.city !== "amsterdam" || minute < 0 || (minute >= 420 && minute < 1200)) return;
  const { stops, club } = sites(map);
  const time = minute < 420 ? minute + 1440 : minute;
  const elapsed = time - 1200;
  const person = (id: string, x: number, z: number, heading: number, activity: string, stride = 0, posture = "standing") => {
    const pose: NightPose = { id: "night." + id, at: [x, WALK_Y, z], heading, mode: "walk", posture,
      moving: activity === "walking", offstage: false, activity, stride };
    emit(pose);
  };
  if (club && time < 1680) {
    // A guest enters every 24 seconds. The line bends along the facade.
    // People at the back react later than the person at the door.
    const turns = Math.round(elapsed * 2.5e6) / 1e6, cycle = Math.floor(turns);
    const count = Math.min(12, 2 + Math.floor(elapsed / 12), Math.ceil((1680 - time) / 5));
    const lane = (n: number) => n < 0 ? 311.54 : 312.42 + Math.sin(n * 1.7) * .19 + Math.min(.95, n * .12);
    person("host", 113.8, 312.1, .45, "listening");
    for (let i = 0; i < count; i++) {
      const guest = cycle + i, wait = (turns - cycle) * 24 - i * .32;
      const step = Math.min(1, Math.max(0, wait / 2.1));
      if (i === 0 && step === 1) continue;
      const walking = step > 0 && step < 1;
      const x = 114.55 + .61 * Math.max(0, i - step);
      const z = lane(i) + (lane(i - 1) - lane(i)) * step;
      const turn = walking ? 0 : .62 * Math.sin(guest * 3.8 + elapsed * .7);
      person("queue." + guest, x, z, (i - step <= 0 ? -Math.PI / 2 : Math.PI) + turn,
        walking ? "walking" : guest % 3 === 1 ? "talking" : "listening", walking ? step * .61 : 0);
    }
  }
  for (const [i, spot] of stops.entries()) {
    const { x, z, heading } = spot;
    const rank = (i * 37 + 13) % 100;
    if (time < 1620) {
      if (rank >= Math.min(82, 15 + elapsed * .6, (1620 - time) * .6)) continue;
      const phase = (elapsed * 60 + i * 19) % 68;
      const offset = .55 + .48 * (1 - Math.min(1, phase / 5, (68 - phase) / 5));
      const walking = phase < 5 || phase > 63;
      const side = i % 2 ? 1 : -1;
      const angle = heading + (phase < 5 ? -1 : 1) * side * Math.PI / 2;
      person("visitor." + i, x - Math.sin(heading) * offset * side, z + Math.cos(heading) * offset * side,
        walking ? angle : heading, walking ? "walking" : "browsing", walking ? offset : 0);
      if (i % 3 === 0) person("friend." + i, x, z, heading + .48 * side, "talking");
    } else {
      if (rank < (1860 - time) * .08) {
        const asleep = i % 4 === 0;
        person("late." + i, x, z, heading + Math.PI / 2 + (asleep ? 0 : .18 * Math.sin(elapsed * 12 + i)),
          asleep ? "resting" : "waiting", 0, asleep ? "sleeping" : "standing");
      }
      if (rank < (1860 - time) * .22) props.push({ id: "discarded." + i, mode: "cart", vehicleModel: "bottle",
        at: [x + Math.cos(heading) * .48, WALK_Y, z + Math.sin(heading) * .48], heading: i * 1.7, parked: true });
    }
  }
}
