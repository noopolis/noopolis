// What the survey measured in a lane that cars drive today: each lamp, post and what hangs on it moves together to the
// nearest free place beside the lane, or is left out where there is none. Metres from the map's north-west corner.
import { cityCarRoutes } from "../src/worlds/engines/street/layout/city-car-routes.ts";
import { HUNG } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import { VEHICLE_SIZES, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { footprintSpots, Spots, type ObjectSpot, type Placed } from "./city-map-bake-survey-objects.ts";

/** What a van needs to either side of the middle of its lane: half its width and 10 cm. */
export const CAR_ROOM = VEHICLE_SIZES.van.width / 2 + .1;
/** How far a thing moves at most, and how far apart bollards stand at least, so that a row does not end up in a heap. */
const REACH = 9, ROW = 1;

/** The pieces of the lanes that cars drive, bends included. */
export const carLanes = (id: string, traffic: Parameters<typeof cityCarRoutes>[1], metres: (p: Point2) => Point2): [Point2, Point2][] =>
  cityCarRoutes(id, traffic).flatMap(({ points }) => Array.from({ length: points.length / 2 - 1 }, (_, i): [Point2, Point2] =>
    [metres([points[2 * i]!, points[2 * i + 1]!]), metres([points[2 * i + 2]!, points[2 * i + 3]!])]));

export interface LaneGround {
  /** Whether a round spot reaches into the way of a car. */
  inWay: (p: Point2, room: number) => boolean;
  /** Whether a round spot is a free place for a post. */
  free: (p: Point2, room: number) => boolean;
}
export interface Beside { /** What stands clear already. */ clear: Placed[]; /** What stands in a lane, with all that hangs on it. */ inLane: Placed[][] }

const isBollard = ({ kind }: Placed): boolean => kind.startsWith("bollard");
const spotsOf = (group: readonly Placed[]): ObjectSpot[] => group.filter(({ detail }) => detail < HUNG).flatMap(footprintSpots);

/** Parts what stands in a car's way from the rest. A sign or a bin on a post goes with it. */
export function partLanes(standing: readonly Placed[], { inWay }: Pick<LaneGround, "inWay">): Beside {
  const groups = standing.filter(({ kind, detail }) => detail < HUNG && !(kind === "bin" && detail === 1)).map((item) => [item]), posts = new Spots(), at = new Map<Point2, Placed[]>();
  for (const group of groups) { posts.add(group[0]!.at, group[0]!.kind); at.set(group[0]!.at, group); }
  for (const item of standing) if (item.detail >= HUNG || item.kind === "bin" && item.detail === 1) {
    const post = at.get(item.at) ?? at.get(posts.find(item.at, .3, (gap, _room, kind) => gap < .3 && kind !== "bin")?.at ?? item.at);
    if (post) post.push(item); else groups.push([item]);
  }
  const held = groups.filter((group) => spotsOf(group).some(({ at, room }) => inWay(at, room))), left = new Set(held.flat());
  return { clear: standing.filter((item) => !left.has(item)), inLane: held };
}

/** Moves each group to its nearest free place; those without one are left out. */
export function moveBeside(groups: readonly (readonly Placed[])[], { inWay, free }: LaneGround): { moved: { from: Point2; group: Placed[] }[]; left: Placed[][] } {
  const moved: { from: Point2; group: Placed[] }[] = [], left: Placed[][] = [], stood = new Spots();
  const shifted = (group: readonly Placed[], x: number, z: number): Placed[] => {
    const at = new Map<Point2, Point2>();
    return group.map((item) => { const to = at.get(item.at) ?? [item.at[0] + x, item.at[1] + z]; at.set(item.at, to); return { ...item, at: to }; });
  };
  const fits = (group: readonly Placed[]): boolean => spotsOf(group).every(({ at, room, of }) => !inWay(at, room) && free(at, room)
    && !stood.find(at, 2, (gap, other, kind) => gap < (kind.startsWith("bollard") && isBollard(of!) ? ROW : room + other + .25)));
  for (const group of groups) {
    let best: Placed[] | undefined;
    for (let reach = .25; !best && reach <= REACH; reach += .25) for (let k = 0; !best && k < 32; k++) {
      const next = shifted(group, reach * Math.cos(k * Math.PI / 16), reach * Math.sin(k * Math.PI / 16));
      if (fits(next)) best = next;
    }
    if (!best) { left.push([...group]); continue; }
    for (const { at, room, of } of spotsOf(best)) stood.add(at, of!.kind, room);
    moved.push({ from: group[0]!.at, group: best });
  }
  return { moved, left };
}
