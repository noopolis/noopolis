// What stands in the lanes that a city's cars drive, and the nearest free place beside it: lamps, bollards, racks, bins
// and the live traffic lights, measured by what the app draws and by where its session drives. Scene units, unless a
// name says metres (city-map-bake-clear-lanes.ts).
import { registryEntries } from "#registry";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../src/simulation/catalog/index.ts";
import { prepareSession } from "../src/simulation/live/session-compile.ts";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { cityMap, loadCityMap, type MapFurniture } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { cityMapScene } from "../src/worlds/engines/street/layout/city-map-scene.ts";
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { cityById } from "../src/worlds/engines/street/layout/city-registry.ts";
import { stopClearanceIndex } from "../src/worlds/engines/street/layout/city-stop-clearance.ts";
import { collectCityStopObstacles, pointHitsStop } from "../src/worlds/engines/street/layout/city-stop-obstacles.ts";
import { cityParkedCarObstacles } from "../src/worlds/engines/street/layout/city-stop-real.ts";
import { cityRoadNorms } from "../src/worlds/engines/street/layout/city-traffic-config.ts";
import { buildSessionRoadTraffic } from "../src/worlds/engines/street/layout/street-traffic-placement.ts";
import { BackdropSink, GroundSink } from "../src/worlds/engines/street/three/city-backdrop-sink.ts";
import { drawDetailFurniture, furnitureLook } from "../src/worlds/engines/street/three/city-detail-furniture.ts";
import { DetailIndex } from "../src/worlds/engines/street/three/city-detail-index.ts";
import { LAYERS, groundPalette } from "../src/worlds/engines/street/three/city-ground-layers.ts";
import { coverLookup, junctionsOf } from "../src/worlds/engines/street/three/city-ground-ways.ts";
import { GroundWidths } from "../src/worlds/engines/street/three/city-ground-widths.ts";
import { junctionCores } from "../src/worlds/engines/street/three/city-junction-cores.ts";
import { VEHICLE_SIZES, type Point2 } from "../src/worlds/shared/layout/index.ts";

const metres = (m: number): number => m / CITY_UNIT;
/** Half a van: what stands nearer to the middle of a lane is hit. A moved thing keeps 10 cm more. */
const IN_LANE = metres(VEHICLE_SIZES.van.width / 2), BESIDE = IN_LANE + metres(.1);
/** How far a thing moves at most, and the gaps it keeps to other things and to tree trunks. */
const REACH = metres(13), STEP = metres(.25), GAP = metres(.25), TRUNK = metres(.22) + GAP;
/** A drawn thing stands on what lies below 1.4 m; what hangs higher is clear of the cars. */
const LOW = .6, LIGHT_ROOM = metres(.15);
/** Only what stands this near to a lane can be in it, or in the way of what moves out of it; a signal is drawn farther from its point. */
const DRAWN_NEAR = metres(20);
/** How far from its junction a live light stands at most, and how nearly the lane beside it runs along its own road. */
const JUNCTION = metres(14), OWN_ROAD = .9;

export interface LanePost {
  readonly kind: MapFurniture["kind"] | "live light";
  /** Its place in the map's furniture, or among the live lights. */
  readonly index: number;
  /** Where its foot is drawn, and how far its nearest edge is from the middle of the nearest lane. */
  readonly at: Point2; readonly gap: number;
}
/** The step to a free place, and the look a rack keeps there: its hoops and bicycles. */
export interface Move { readonly step: Point2; readonly look?: number | undefined }
export interface LaneStreets {
  /** What stands in a lane now. */
  posts(): LanePost[];
  /** The nearest free place for a post of `posts`, or undefined where there is none. */
  beside(post: LanePost): Move | undefined;
}

/** A city's streets as a visitor gets them. */
export async function laneStreets(id: string): Promise<LaneStreets> {
  await loadCityMap(id);
  const map = cityMap(id), layout = "layout/" + cityById(id).definition.layout;
  const society = registryEntries.find((e) => e.kind === "society" && e.slug === id) ?? registryEntries.find((e) => e.kind === "society" && e.layout === layout);
  if (!society) throw Error(`No society runs on ${id}'s layout.`);
  const project = validateSociety(structuredClone(registryDocument(`society/${society.slug}`))), { input } = prepareSession(project), scene = cityMapScene(project);
  const { trafficDriveSide: driveSide, trafficSignals: signals, trafficPlaces: places, trafficRoad: road } = input?.settings ?? {};
  const traffic = buildSessionRoadTraffic({ driveSide, signals, places, road });
  const lines = (traffic?.routes ?? []).map(({ points }) => Array.from({ length: points.length / 2 }, (_, i): Point2 => [points[2 * i]!, points[2 * i + 1]!]));
  const lanes = lineIndex(lines, 4), gapAt = (p: Point2): number => lanes.near(p, metres(20))?.distance ?? Infinity;

  const index = new DetailIndex(map);
  index.junctionCores = junctionCores(junctionsOf(map.ways, groundPalette(id), id, coverLookup(map.cover)), cityRoadNorms(id).kerbRadiusU);
  index.wayWidths = new GroundWidths(map);
  /** The ground under what one item of the map draws, in points a few centimetres apart. */
  const foot = (item: MapFurniture): Point2[] => {
    const sink = new BackdropSink(1 << 12, id), found = new Map<string, Point2>();
    drawDetailFurniture(sink, new GroundSink(LAYERS, 1 << 10, map.hasTerrain ? map.groundNormal : undefined), index,
      { ways: [], rails: [], barriers: [], quays: [], platforms: [], box: [0, 0, 0, 0], square: [0, 0, 0, 0], furniture: [item] });
    const drawn = sink.result(), corner = (i: number): readonly number[] => [drawn[i]!, drawn[i + 1]!, drawn[i + 2]!];
    let top = Infinity;
    for (let i = 1; i < drawn.length; i += 6) top = Math.min(top, drawn[i]! + LOW);
    for (let i = 0; i + 17 < drawn.length; i += 18) for (const [from, to] of [[0, 6], [6, 12], [12, 0]] as const) {
      const a = corner(i + from), b = corner(i + to), n = Math.max(1, Math.ceil(Math.hypot(b[0]! - a[0]!, b[2]! - a[2]!) / .08));
      if (Math.min(a[1]!, b[1]!) <= top) for (let k = 0; k <= n; k++) {
        const [x, y, z] = a.map((v, axis) => v + (b[axis]! - v) * k / n) as [number, number, number];
        if (y <= top) found.set(Math.round(x * 100) + "," + Math.round(z * 100), [x, z]);
      }
    }
    return [...found.values()];
  };
  const middle = (points: readonly Point2[]): Point2 => [0, 1].map((k) => points.reduce((sum, p) => sum + p[k]!, 0) / points.length) as [number, number];

  // Everything that stands: each thing's ground points, in cells of one unit.
  const standing = new Map<string, { owner: string; p: Point2 }[]>(), feet = new Map<string, Point2[]>(), cell = (x: number, z: number): string => Math.floor(x) + "," + Math.floor(z);
  const stand = (owner: string, points: Point2[]): void => {
    for (const p of feet.get(owner) ?? []) standing.set(cell(...p), standing.get(cell(...p))!.filter((one) => one.owner !== owner));
    feet.set(owner, points);
    for (const p of points) { const key = cell(...p), list = standing.get(key); if (list) list.push({ owner, p }); else standing.set(key, [{ owner, p }]); }
  };
  map.furniture.forEach((item, n) => { if (item.kind === "signals" || item.kind !== "crossing" && gapAt(item.at) < DRAWN_NEAR) stand("map " + n, foot(item)); });
  const lights = (traffic?.signals ?? []).map(({ poleAt: [x, , z], at, heading }) => ({ pole: [x, z] as Point2, at: [at[0], at[2]] as Point2, heading }));
  const round = ([x, z]: Point2): Point2[] => Array.from({ length: 9 }, (_, k): Point2 => k ? [x + LIGHT_ROOM * Math.cos(k * Math.PI / 4), z + LIGHT_ROOM * Math.sin(k * Math.PI / 4)] : [x, z]);
  lights.forEach(({ pole }, n) => stand("light " + n, round(pole)));

  const clear = stopClearanceIndex(map), stops = collectCityStopObstacles(scene), scale = scene.residentScale ?? .7;
  clear.noteParkedCars([...cityParkedCarObstacles(id), ...Object.values(places ?? {}).flatMap(({ spots }) => spots.flatMap(([x, , z, yaw]) => [x, z, yaw, metres(VEHICLE_SIZES.van.length / 2), metres(VEHICLE_SIZES.van.width / 2)]))]);
  clear.noteDoors([...scene.buildings.values()].map(({ entrance }) => [entrance[0], entrance[2]]));
  const free = (p: Point2, owner: string): boolean => {
    const [x, z] = p;
    if (gapAt(p) < BESIDE || index.onCarriageway(x, z, -metres(.1)) || index.junctionCores.onRoad(x, z) || index.inBuilding(x, z)) return false;
    // Stops keep three metres from a tree and two from a crossing's middle; a post only has to stand clear of the trunk.
    if (clear.pointViolations(x, z).some((why) => why !== "tree") || clear.localObstacles(p, TRUNK).trees.some((t) => Math.hypot(t[0] - x, t[1] - z) < TRUNK)) return false;
    if (pointHitsStop(stops, x, z, .28, .5 * scale)) return false;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      if (standing.get(cell(x + i, z + j))?.some((other) => other.owner !== owner && Math.hypot(other.p[0] - x, other.p[1] - z) < GAP)) return false;
    return true;
  };
  /** A light stays at its junction, beside its own road and on the side where it stands: the lane next to it is the one it faces. */
  const ownLane = (p: Point2, { at, pole, heading }: (typeof lights)[number]): boolean => {
    const ahead = [Math.cos(heading), Math.sin(heading)] as const, side = (q: Point2): number => (q[1] - at[1]) * ahead[0] - (q[0] - at[0]) * ahead[1];
    const next = lanes.near(p, JUNCTION), a = next && lines[next.line]![next.segment]!, b = next && lines[next.line]![next.segment + 1]!;
    return !!a && !!b && Math.hypot(p[0] - at[0], p[1] - at[1]) < JUNCTION && side(p) * side(pole) > 0
      && Math.abs((b[0] - a[0]) * ahead[0] + (b[1] - a[1]) * ahead[1]) > OWN_ROAD * Math.hypot(b[0] - a[0], b[1] - a[1]);
  };
  const ownerOf = ({ kind, index: n }: LanePost): string => (kind === "live light" ? "light " : "map ") + n;

  return {
    posts: () => [...feet].flatMap(([owner, points]): LanePost[] => {
      const n = Number(owner.split(" ")[1]), kind = owner.startsWith("light") ? "live light" as const : map.furniture[n]!.kind;
      // One mapped signal draws a pole at each arm of its junction: the worst of them counts.
      const near = points.map((p) => [gapAt(p), p] as const).sort((a, b) => a[0] - b[0])[0];
      return near && near[0] < IN_LANE ? [{ kind, index: n, gap: near[0], at: kind === "signals" ? near[1] : middle(points) }] : [];
    }),
    beside(post) {
      const owner = ownerOf(post), light = post.kind === "live light" ? lights[post.index]! : undefined, item = light ? undefined : map.furniture[post.index]!;
      // The app works out the poles of a mapped signal from its junction: no other point would move one of them alone.
      if (item?.kind === "signals") return undefined;
      const from = light?.pole ?? item!.at, own = feet.get(owner)!, [cx, cz] = middle(own);
      // A rack keeps its bicycles; where it has no room for them, its new place picks the ones that fit.
      for (const look of item?.kind === "bike-rack" ? [furnitureLook(item), undefined] : [undefined]) for (let reach = STEP; reach <= REACH; reach += STEP) for (let k = 0; k < 32; k++) {
        // As the files keep them: lights to a thousandth of a unit, the map to a tenth.
        const digits = light ? 1000 : 10, to = [from[0] + reach * Math.cos(k * Math.PI / 16), from[1] + reach * Math.sin(k * Math.PI / 16)].map((v) => Math.round(v * digits) / digits) as [number, number];
        const step: Point2 = [to[0] - from[0], to[1] - from[1]];
        if (!free([cx + step[0], cz + step[1]], owner) || light && !ownLane(to, light)) continue;
        const points = light ? round(to) : foot({ kind: item!.kind, at: to, ...(look !== undefined && { look }) });
        if (!points.length || !points.every((p) => free(p, owner))) continue;
        stand(owner, points);
        return { step, look };
      }
      return undefined;
    },
  };
}
