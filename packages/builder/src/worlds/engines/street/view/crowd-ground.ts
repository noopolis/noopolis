// What a real city's ground says to its crowd: where the pavement ends, and what stands on it. Where a survey of the
// streets is drawn it answers, elsewhere the map.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { boxCellIndex, boxCells, ringsHold, type Point2 } from "../../../shared/layout/index.ts";
import { BERLIN_RAIL_BRIDGES } from "../layout/berlin-rail-bridges.ts";
import { CITY_UNIT, WAY_BRIDGE } from "../layout/city-map-format.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { groundSurfaceY, onBridgeDeck } from "../layout/city-ground-level.ts";
import { boxOf, lineIndex, pointInRing } from "../layout/city-map-plane.ts";
import { SidewalkObstacles } from "../layout/city-map-sidewalk-obstacles.ts";
import type { CitySurveyTile, SurveyObjectKind, SurveyUse } from "../layout/city-map-survey.ts";
import type { CrowdWalkIndex, WalkPolyline } from "../layout/street-crowd-index.ts";
import { CrowdRoom, type CrowdGround } from "../layout/street-crowd-room.ts";
import { findCityById } from "../layout/city-registry.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { ancientNight } from "../three/ancient-night.ts";
import { hasAncientNight } from "../three/ancient-props.ts";
import { underStone } from "../three/berlin-stone-models.ts";
import { berlinBridgeSites } from "../three/berlin-viaduct-runs.ts";
import { RAIL_VIADUCT_DECK_HALF } from "../three/city-rail-viaduct.ts";
import { surveyChanges, surveyedTrees, surveyedYardTrees, surveyGround } from "../three/city-survey.ts";

const metres = (m: number): number => m / CITY_UNIT;
/** How far a walker's middle stays from the edge of what it passes. */
const BODY = .28;
/** How far from its middle a thing on the pavement reaches, in metres; the rest lies flat or hangs overhead. */
const OBJECTS: Partial<Record<SurveyObjectKind, number>> = {
  bollard: .15, "bollard-chain": .2, mast: .15, signal: .15, sign: .1, column: .7, rack: .95, bench: .8, bin: .35, cabinet: .5,
  "lamp-top": .15, "lamp-arm": .15, "lamp-side": .15, "lamp-double": .15, stop: .2, shelter: 1.7, table: .95, menu: .35, car: 1.9,
};
const FURNITURE = { lamp: .15, bench: .8, bollard: .15, "bike-rack": .95, bin: .35, crossing: 0, signals: .15 } as const;
const WALKED: ReadonlySet<SurveyUse> = new Set(["walk", "square", "island", "driveway"]);
const CLOSED: ReadonlySet<string> = new Set(["grass", "garden", "trees", "flowerbed", "parking", "construction", "playground", "pitch"]);
/** The ancient cities, whose people walk in the street itself. */
const ON_STREET: ReadonlySet<string> = new Set(["rome", "pompeii"]);
const CELL = 4, EDGE = metres(.35);

type Thing = readonly [x: number, z: number, reach: number];
const thingBox = ([x, z, r]: Thing) => [x - r, x + r, z - r, z + r];
const thingCells = (things: readonly Thing[]) => boxCells(things, thingBox, CELL);
const hits = (things: readonly Thing[], x: number, z: number): boolean => {
  for (const [a, b, r] of things) if ((a - x) ** 2 + (b - z) ** 2 < r * r) return true;
  return false;
};

/** What holds a railway bridge up: its steel columns, and its stone piers as a row of round things. The quay beside a
 *  pier may be narrow: people pass close to the stone. */
const STONE = BERLIN_RAIL_BRIDGES.flatMap(({ piers = [] }) => piers.flatMap(([a, b]) => {
  const parts = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / metres(.4));
  return Array.from({ length: parts + 1 }, (_, i): Thing => [a[0] + (b[0] - a[0]) * i / parts, a[1] + (b[1] - a[1]) * i / parts, metres(1)]);
}));
const SUPPORTS = [...STONE, ...BERLIN_RAIL_BRIDGES.flatMap(({ columns = [] }) => columns.flat().map(([x, z]): Thing => [x, z, metres(.4 + BODY)]))];

interface Paved { areas: (x: number, z: number) => readonly { rings: readonly (readonly Point2[])[]; walked: boolean }[]; things: (x: number, z: number) => readonly Thing[] }
const paved = new WeakMap<CitySurveyTile, Paved>();
function pavedOf(tile: CitySurveyTile): Paved {
  let known = paved.get(tile);
  if (!known) paved.set(tile, known = {
    areas: boxCells(tile.areas.map((area) => ({ rings: area.rings, walked: WALKED.has(area.use) })), (area) => boxOf(area.rings[0] ?? []), CELL),
    things: thingCells(tile.objects.flatMap((o): Thing[] => OBJECTS[o.kind] ? [[o.at[0], o.at[1], metres(OBJECTS[o.kind]! + BODY)]] : [])),
  });
  return known;
}

/** Where Berlin's elevated railway stands on its brick arches: everywhere but at its bridges and its low ends. */
function brickOf(map: CityMap): (x: number, z: number) => boolean {
  const elev = cityRailElevation(map), sites = berlinBridgeSites(map, RAIL_VIADUCT_DECK_HALF);
  const tracks = map.rails.flatMap((rail, i) => rail.kind !== "metro" && elev.isElevatedRail(i) ? [i] : []);
  const lines = lineIndex(tracks.map((i) => map.rails[i]!.points)), reach = RAIL_VIADUCT_DECK_HALF + metres(BODY);
  return (x, z) => {
    const near = lines.near([x, z], reach);
    return !!near && elev.railYAt(tracks[near.line]!, x, z) > HEADROOM && !sites.some(({ box: [l, r, n, f], ring }) =>
      x >= l && x <= r && z >= n && z <= f && pointInRing([x, z], ring as Point2[]));
  };
}

const stone = thingCells(STONE);
const step: [number, number] = [0, 0], HEADROOM = metres(2.4);

type Ground = CrowdGround & { onSquare(x: number, z: number): boolean };
const grounds = new WeakMap<object, Ground>();
const pending = new WeakMap<object, WorkSteps<Ground>>();

// A synchronous caller can finish what idle preparation started. Never expose a partial grid.
export function* prepareCrowdGround(scene: object, city: string): WorkSteps<Ground> {
  const ready = grounds.get(scene);
  if (ready) return ready;
  let work = pending.get(scene);
  if (!work) pending.set(scene, work = groundOf(city, cityMap(city)));
  while (!grounds.has(scene)) {
    const next = work.next();
    if (next.done) {
      grounds.set(scene, next.value);
      pending.delete(scene);
      return next.value;
    }
    yield;
  }
  return grounds.get(scene)!;
}

const groundFor = (scene: object, city: string): Ground => grounds.get(scene) ?? finishSteps(prepareCrowdGround(scene, city));

/** Squares share the walks' obstacles, but grass and garden paths are open to visitors. */
export function squareObstacles(scene: { readonly mapCity?: string | undefined }): ((x: number, z: number) => boolean) | undefined {
  const city = scene.mapCity;
  if (!city || findCityById(city)?.definition.era === "ancient") return undefined;
  let ground: Ground | undefined;
  return (x, z) => (ground ??= groundFor(scene, city)).onSquare(x, z);
}

function* groundOf(city: string, map: CityMap): WorkSteps<Ground> {
  const obstacles = yield* SidewalkObstacles.prepare(Object.create(map, { rails: { value: map.rails.filter((rail) => !(rail.flags & WAY_BRIDGE)) } }) as CityMap);
  const covers = boxCellIndex((cover: CityMap["cover"][number]) => cover.box, 24);
  let count = 0;
  for (const cover of map.cover) {
    if (++count % 256 === 0) yield;
    if (CLOSED.has(cover.kind)) covers.add(cover);
  }
  const closed = covers.at;
  const ancient = hasAncientNight(city);
  const furniture: Thing[] = [];
  for (const f of map.furniture) {
    if (++count % 256 === 0) yield;
    if (FURNITURE[f.kind]) furniture.push([f.at[0], f.at[1], metres((ancient && f.kind === "lamp" ? 0.5 : FURNITURE[f.kind]) + BODY)]);
  }
  const braziers: Thing[] = ancient
    ? ancientNight(map).lamps.filter((l) => l.kind === "fire-basket").map((l): Thing => [l.at[0], l.at[1], metres(0.55 + BODY)])
    : [];
  const brazierWall = ancient
    ? thingCells([
      ...braziers.map(([x, z]): Thing => [x, z, metres(0.5)]),
      ...map.furniture.filter((f) => f.kind === "lamp").map((f): Thing => [f.at[0], f.at[1], metres(0.5)]),
    ])
    : undefined;
  function* trees(): WorkSteps<ReturnType<typeof thingCells>> {
    const moved = surveyedTrees(city), yard = surveyedYardTrees(city), index = boxCellIndex(thingBox, CELL);
    const at = (p: readonly number[]): Thing => [p[0]!, p[1]!, metres(.3 + BODY)];
    for (const list of [furniture, braziers, city === "berlin" ? SUPPORTS : []]) for (const thing of list) {
      if (++count % 128 === 0) yield;
      index.add(thing);
    }
    for (let i = 0; i < map.trees.length; i++) {
      if (++count % 128 === 0) yield;
      const place = moved?.has(i) ? moved.get(i) : map.trees[i];
      if (place) index.add(at(place));
    }
    for (const tree of yard ?? []) {
      if (++count % 128 === 0) yield;
      index.add(at(tree.at));
    }
    return index.at;
  }
  let known = surveyedTrees(city), standing = yield* trees();
  yield;
  // A walk is read again when a tile of the survey comes or goes near it: the tiles are asked for at its nodes.
  const probes = new WeakMap<WalkPolyline, { spots: readonly number[]; changes: number; stamp: number }>();
  // A bridge or an upper floor high enough to walk under is no wall.
  const under = (x: number, z: number): boolean => {
    const over = map.buildingsNear(x, z, .5).filter((b) => !b.outline && !b.hidden && ringsHold(b.rings, x, z));
    return over.length > 0 && over.every((b) => b.base - (map.hasTerrain ? map.groundOffset(b.centre[0], b.centre[1]) : 0) >= HEADROOM);
  };
  const brick = city === "berlin" ? brickOf(map) : (): boolean => false;
  const house = (x: number, z: number): boolean => (obstacles.inBuilding(x, z) && !under(x, z)) || brick(x, z) || underStone(city, [x, z], BODY);
  const wall = (x: number, z: number): boolean => house(x, z) || (obstacles.inWater(x, z) && !onBridgeDeck(map, x, z)) || obstacles.inRail(x, z)
    || (!!brazierWall && hits(brazierWall(x, z), x, z));
  return {
    wall,
    onSquare(x, z) {
      return obstacles.inBuilding(x, z) || obstacles.inWater(x, z) || obstacles.inRail(x, z) || brick(x, z) || underStone(city, [x, z], BODY)
        || this.thing(x, z) || closed(x, z).some((c) => c.kind === "flowerbed" && ringsHold(c.rings, x, z));
    },
    house: (x, z) => house(x, z) || (city === "berlin" && hits(stone(x, z), x, z)),
    blocked(x, z, strip) {
      const tile = surveyGround(city, x, z);
      if (tile?.areas.length) {
        // Of areas that lie on each other the last one is seen.
        const top = pavedOf(tile).areas(x, z).findLast((area) => ringsHold(area.rings, x, z));
        return (top ? !top.walked : !strip) || house(x, z);
      }
      return wall(x, z) || (!ON_STREET.has(city) && !!obstacles.roadHit(x, z, -1, strip ? 0 : EDGE))
        || (!strip && closed(x, z).some((cover) => ringsHold(cover.rings, x, z)));
    },
    thing(x, z) {
      if (hits(standing(x, z), x, z)) return true;
      const tile = surveyGround(city, x, z);
      return !!tile && hits(pavedOf(tile).things(x, z), x, z);
    },
    shift(x, z) { surveyGround(city, x, z, step); return step; },
    ...(map.hasTerrain && { groundY: (x: number, z: number) => groundSurfaceY(map, x, z) }),
    stamp(walk) {
      if (surveyedTrees(city) !== known) { known = surveyedTrees(city); standing = finishSteps(trees()); }
      if (!known) return 0;
      let probe = probes.get(walk);
      if (!probe) {
        const spots: number[] = [];
        for (let x = walk.minX - 24; x < walk.maxX + 72; x += 48) for (let z = walk.minZ - 24; z < walk.maxZ + 72; z += 48) spots.push(x, z);
        probes.set(walk, probe = { spots, changes: -1, stamp: 0 });
      }
      if (probe.changes === surveyChanges()) return probe.stamp;
      let stamp = 1;
      for (let i = 0; i < probe.spots.length; i += 2) if (surveyGround(city, probe.spots[i]!, probe.spots[i + 1]!)) stamp += i + 1;
      probe.changes = surveyChanges();
      probe.stamp = stamp;
      return stamp;
    },
  };
}

/** The free ground of a real city's walks, or nothing for a town without a map. */
export function crowdRoom(city: { readonly mapCity?: string | undefined }): (index: CrowdWalkIndex) => CrowdRoom | undefined {
  let room: CrowdRoom | undefined, of: CrowdWalkIndex | undefined;
  return (index) => {
    if (!city.mapCity) return undefined;
    if (of !== index) [room, of] = [new CrowdRoom(index, groundFor(city, city.mapCity)), index];
    return room;
  };
}

/** Exact drawn ground surface elevation lookup on terrain maps, or undefined on flat cities. */
export function terrainGroundAt(city: { readonly mapCity?: string | undefined }): ((x: number, z: number) => number) | undefined {
  const id = city.mapCity;
  if (!id) return undefined;
  const map = cityMap(id);
  return map.hasTerrain ? (x, z) => groundSurfaceY(map, x, z) : undefined;
}
