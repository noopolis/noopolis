// What cafés, restaurants and bars put on the pavement before their windows: tables with two chairs, a menu board and a
// deeper awning, written among the objects of the street survey's tiles (packages/registry/cities/<city>/street). The
// shops bake calls it, so it runs after the survey's own bake. A table stands before a window, never before a door, and
// only where walkers keep FREE metres of pavement clear of everything else.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { WALK_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import {
  HUNG, PARKED_CARS, SURVEY_OBJECTS, SURVEY_USES, type CitySurveyIndexFile, type CitySurveyTileFile, type SurveyObjectKind, type SurveyUse,
} from "../src/worlds/engines/street/layout/city-map-survey.ts";
import { AWNING_REACH as REACH, packAwning, packSeats } from "../src/worlds/engines/street/layout/pavement-life.ts";
import { shiftIn, unpackShift } from "../src/worlds/engines/street/layout/city-survey-shift.ts";
import { cityBackdrop } from "../src/worlds/engines/street/three/city-backdrop.ts";
import { AWNING_TOP, facadeRand, inFootprint, shopAwning, SHOP_KINDS, SHOP_VARIANTS, type Point2, type ShopKind } from "../src/worlds/shared/layout/index.ts";
import { unpackFacade } from "../src/worlds/shared/three/index.ts";
import { sampleLines, type WalkPiece } from "./city-map-bake-survey-shift.ts";

/** One stretch of wall with a shop's windows: which shop, its code, the open map's words for it, its two ends and the way out of the house. */
export interface ShopWall { shop: number; code: number; tags: Readonly<Record<string, string>>; from: Point2; to: Point2; out: Point2; first: boolean }

/** Metres: what walkers keep, half a table with its two chairs along the wall and across, its middle from the wall, and from one row to the next. */
const FREE = 1.5, SEATS = [.86, .4] as const, OFF = .62, NEXT = 1.55, WALKER = .28;
const MOST = 5, SERVES = new Set<ShopKind>(["cafe", "restaurant", "bar"]);
/** The open map's words for seats on the pavement; those in a garden or a yard are not before the windows. */
const OUTSIDE = new Set(["yes", "sidewalk", "pedestrian_zone", "street"]);
const OPEN: ReadonlySet<SurveyUse> = new Set(["walk", "square", "island"]);
const HALF: Partial<Record<SurveyObjectKind, readonly [number, number]>> = {
  column: [.62, .62], cabinet: [.43, .2], bench: [.9, .3], bin: [.21, .21], rack: [.9, .5], glass: [.67, .67], stop: [.17, .17], shelter: [2.05, .7],
};
const LYING = new Set<SurveyObjectKind>(["manhole", "gully", "lamp-wall", "cycle-field", "table", "menu", "awning"]), OWN = new Set<number>((["table", "menu", "awning"] as const).map((k) => SURVEY_OBJECTS.indexOf(k)));

/** A box on the ground: its middle, the way it lies and half its length and width. */
interface Box { at: Point2; along: Point2; half: readonly [number, number] }
const box = (at: Point2, yaw: number, half: readonly [number, number]): Box => ({ at, along: [Math.cos(yaw), Math.sin(yaw)], half });
function apart(a: Box, b: Box): boolean {
  const dx = b.at[0] - a.at[0], dz = b.at[1] - a.at[1];
  return [a.along, b.along].some(([c, s]) => [[c, s], [-s, c]].some(([u = 0, v = 0]) => {
    const size = ({ along: [p, q], half: [l, w] }: Box): number => l * Math.abs(p * u + q * v) + w * Math.abs(p * v - q * u);
    return Math.abs(dx * u + dz * v) > size(a) + size(b);
  }));
}

/** The minute after midnight at which a place closes on the first days its opening hours name; 0 where they do not say. */
export function closingMinute(hours = ""): number {
  const last = [...hours.split(";")[0]!.matchAll(/(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})/g)].at(-1);
  if (!last) return 0;
  const [open = 0, close = 0] = [1, 3].map((i) => Number(last[i]) * 60 + Number(last[i + 1]));
  return close <= open ? close + 1440 : close;
}

/** A stretch of the drawn walls at the ground: its ends with the window column there, its code, and the height at the foot and of a unit of the wall. */
interface Run { a: Point2; b: Point2; from: number; to: number; code: number; foot: number; rise: number }
const CELL = 6, key = (x: number, z: number): string => Math.floor(x / CELL) + "," + Math.floor(z / CELL);
function drawnWalls(map: CityMap): Map<string, Run[]> {
  const { tiles } = cityBackdrop(map, new Set()), found = new Map<string, Run[]>();
  while (tiles.prepare && !tiles.prepare());
  const level = tiles.levels[2]!;
  for (let row = 0; row * level.size < tiles.depth; row++) for (let column = 0; column * level.size < tiles.width; column++) {
    const walls = level.box(column, row) ? level.build(column, row).facades : undefined;
    for (let i = 0; walls && i < walls.length; i += 30) {
      const corners = [0, 10, 20].map((k) => ({ at: [walls[i + k]!, walls[i + k + 2]!] as Point2, y: walls[i + k + 1]!, along: walls[i + k + 6]!, up: walls[i + k + 7]! }));
      const [p, ...rest] = corners, far = rest.find((q) => Math.abs(q.along - p!.along) > 1e-4), over = corners.flatMap((q) => corners.filter((r) => r.up > q.up + .2).map((r) => [q, r] as const))[0];
      if (!p || !far || !over || Math.min(...corners.map((q) => q.up)) > .3) continue;
      const rise = (over[1].y - over[0].y) / (over[1].up - over[0].up), run = { a: p.at, b: far.at, from: p.along, to: far.along, code: walls[i + 9]!, foot: over[0].y - over[0].up * rise, rise };
      const steps = Math.ceil(Math.hypot(far.at[0] - p.at[0], far.at[1] - p.at[1]) / CELL * 2) + 1;
      for (const k of new Set(Array.from({ length: steps + 1 }, (_, s) => key(p.at[0] + (far.at[0] - p.at[0]) * s / steps, p.at[1] + (far.at[1] - p.at[1]) * s / steps)))) found.set(k, [...found.get(k) ?? [], run]);
    }
  }
  return found;
}

interface Column { col: number; at: Point2; wide: number; door: boolean; run: Run }
/** The window columns of a shop's wall, in order along it, each with whether it holds a door. */
function columnsOf({ code, from, to }: ShopWall, walls: ReadonlyMap<string, Run[]>): Column[] {
  const dx = to[0] - from[0], dz = to[1] - from[1], long = Math.hypot(dx, dz), found = new Map<string, Column>();
  const on = ([x, z]: Point2): [number, number] => [((x - from[0]) * dx + (z - from[1]) * dz) / long, Math.abs((x - from[0]) * dz - (z - from[1]) * dx) / long];
  const near = new Set([0, .25, .5, .75, 1].flatMap((t) => [-1, 0, 1].flatMap((u) => [-1, 0, 1].flatMap((v) => walls.get(key(from[0] + dx * t + u * CELL, from[1] + dz * t + v * CELL)) ?? []))));
  for (const run of near) {
    if (on(run.a)[1] > .08 || on(run.b)[1] > .08) continue;
    const { seed, style, red } = unpackFacade(run.code), shops = red && Math.floor(seed / 32) % 2 === 1, step = (run.to - run.from);
    if (style < 1 || style > 3 && style !== 7) continue;
    for (let col = Math.floor(Math.min(run.from, run.to)); col < Math.max(run.from, run.to); col++) {
      const t = (col + .5 - run.from) / step, at: Point2 = [run.a[0] + (run.b[0] - run.a[0]) * t, run.a[1] + (run.b[1] - run.a[1]) * t], [place] = on(at);
      if (t < 0 || t > 1 || place < 0 || place > long) continue;
      const door = style < 2 && !shops && facadeRand(seed, col, 91) < .28 || (col + Math.floor(facadeRand(code, 0, 306) * 3)) % 3 === 0;
      found.set(col + "/" + run.code, { col, at, wide: Math.hypot(run.b[0] - run.a[0], run.b[1] - run.a[1]) / Math.abs(step), door, run });
    }
  }
  return [...found.values()].sort((a, b) => on(a.at)[0] - on(b.at)[0]);
}

/** Writes the tables, boards and awnings of `shops` into the city's street tiles, in place of those there; tells the shops with an awning. */
export function bakePavementLife(home: string, map: CityMap, shops: readonly ShopWall[], walks: readonly WalkPiece[]): { awnings: ReadonlySet<number>; tally: Record<string, number> } {
  const index = JSON.parse(readFileSync(path.join(home, "street.json"), "utf8")) as CitySurveyIndexFile, { unit, tileSize, origin } = index, side = tileSize * unit;
  const metres = ([x, z]: Point2): Point2 => [(x - origin[0]) * unit, (z - origin[1]) * unit], tileAt = ([x, z]: Point2): string => Math.floor(x / side) + "_" + Math.floor(z / side);
  interface Tile { name: string; text: string; file: CitySurveyTileFile; areas: { use: SurveyUse; rings: Point2[][]; box: number[] }[]; things: Box[]; walkers: Point2[]; own: number[][] }
  const tiles = new Map<string, Tile | null>(), moved = new Map((index.trees ?? []).map(([tree = 0, x, z]) => [tree, x === undefined || z === undefined ? null : [x / 100, z / 100] as Point2]));
  const trees = new Map<string, Box[]>(), lines = new Map<string, Point2[]>();
  for (const { at } of sampleLines(walks.map(({ from, to, kind }) => ({ from: metres(from), to: metres(to), kind })))) lines.set(tileAt(at), [...lines.get(tileAt(at)) ?? [], at]);
  map.trees.forEach((tree, i) => {
    const at = moved.has(i) ? moved.get(i) : metres([tree[0], tree[1]]);
    if (at) trees.set(tileAt(at), [...trees.get(tileAt(at)) ?? [], box(at, 0, [.25, .25])]);
  });
  const tileOf = (name: string): Tile | null => {
    const known = tiles.get(name), place = path.join(home, "street", name + ".json");
    if (known !== undefined) return known;
    if (!existsSync(place)) { tiles.set(name, null); return null; }
    const text = readFileSync(place, "utf8"), file = JSON.parse(text) as CitySurveyTileFile, [column = 0, row = 0] = name.split("_").map(Number), corner: Point2 = [column * side, row * side];
    const line = (packed: readonly number[]): Point2[] => { let [x, z] = corner; const out: Point2[] = []; for (let i = 0; i + 1 < packed.length; i += 2) out.push([x += packed[i]! / 100, z += packed[i + 1]! / 100]); return out; };
    const spread = (ring: readonly Point2[]): number[] => [Math.min(...ring.map(([x]) => x)), Math.max(...ring.map(([x]) => x)), Math.min(...ring.map(([, z]) => z)), Math.max(...ring.map(([, z]) => z))];
    const areas = (file.a ?? []).map(([head = [], ...rings]) => { const own = rings.map(line); return { use: SURVEY_USES[head[1] ?? 0] ?? "road", rings: own, box: spread(own[0] ?? []) }; });
    const things = (file.o ?? []).flatMap(([kind = 0, x = 0, z = 0, yaw = 0, detail = 0]) => {
      const name = SURVEY_OBJECTS[kind] ?? "mast";
      if (LYING.has(name) || name === "sign" && detail >= HUNG) return [];
      return [box([corner[0] + x / 100, corner[1] + z / 100], yaw / 1000, name === "car" ? [PARKED_CARS[detail % 8]!.length / 2, .92] : HALF[name] ?? [.12, .12])];
    });
    const pits = (file.p ?? []).map((ring) => { const [l = 0, r = 0, n = 0, f = 0] = spread(line(ring)); return box([(l + r) / 2, (n + f) / 2], 0, [(r - l) * .4, (f - n) * .4]); });
    const grid = file.w && unpackShift(file.w), step: Point2 = [0, 0];
    const walkers = (lines.get(name) ?? []).map(([x, z]): Point2 => {
      if (grid) shiftIn(grid, (x - corner[0]) / side, (z - corner[1]) / side, step);
      return [x + step[0], z + step[1]];
    });
    const tile: Tile = { name, text, file, areas, walkers, things: [...things, ...pits, ...trees.get(name) ?? []], own: [] };
    tiles.set(name, tile);
    return tile;
  };
  const around = ([x, z]: Point2): Tile[] => [...new Set([-5, 5].flatMap((u) => [-5, 5].map((v) => tileAt([x + u, z + v]))))].flatMap((name) => tileOf(name) ?? []);
  const useAt = (p: Point2): SurveyUse | undefined => tileOf(tileAt(p))?.areas.find(({ rings, box: [l = 0, r = 0, n = 0, f = 0] }) => p[0] >= l && p[0] <= r && p[1] >= n && p[1] <= f && inFootprint(p, rings))?.use;
  /** Whether a box before a wall is all pavement with nothing on it; the survey may leave out the first centimetres at a wall. */
  const clear = (wall: Point2, out: Point2, middle: number, off: number, half: readonly [number, number], drive: boolean): boolean => {
    const along: Point2 = [out[1], -out[0]], spot = (a: number, b: number): Point2 => [wall[0] + along[0] * a + out[0] * b, wall[1] + along[1] * a + out[1] * b], own = box(spot(middle, off), Math.atan2(along[1], along[0]), half);
    const across = Math.ceil(half[1] * 8), wide = Math.ceil(half[0] * 4);
    for (let i = 0; i <= across; i++) for (let j = 0; j <= wide; j++) {
      const b = off + half[1] * (i / across * 2 - 1), use = useAt(spot(middle + half[0] * (j / wide * 2 - 1), b));
      if (use ? !OPEN.has(use) && !(drive && use === "driveway") : b > .45) return false;
    }
    return around(own.at).every(({ things }) => things.every((thing) => apart(thing, own)));
  };
  /** Whether nobody walks through a box on the pavement: their lines lie WALKER metres off it, their samples up to a metre apart. */
  const unwalked = (at: Point2, yaw: number, [long, wide]: readonly [number, number]): boolean => around(at).every(({ walkers }) => walkers.every(([x, z]) => {
    const dx = x - at[0], dz = z - at[1], c = Math.cos(yaw), s = Math.sin(yaw);
    return Math.abs(c * dx + s * dz) > long + WALKER + .2 || Math.abs(c * dz - s * dx) > wide + WALKER;
  }));
  const tally: Record<string, number> = {}, put = (kind: "table" | "menu" | "awning", p: Point2, yaw: number, detail: number, solid?: readonly [number, number]): void => {
    const tile = tileOf(tileAt(p));
    if (!tile) return;
    const [column = 0, row = 0] = tile.name.split("_").map(Number);
    tile.own.push([SURVEY_OBJECTS.indexOf(kind), Math.round((p[0] - column * side) * 100), Math.round((p[1] - row * side) * 100), Math.round(yaw * 1000), detail]);
    if (solid) tile.things.push(box(p, yaw, solid));
    tally[kind] = (tally[kind] ?? 0) + 1;
  };
  const walls = drawnWalls(map), awnings = new Set<number>(), pieces = new Map<number, { shop: ShopWall; columns: Column[] }[]>();
  for (const shop of shops) if (SERVES.has(SHOP_KINDS[Math.floor(shop.code / SHOP_VARIANTS) - 1]!)) pieces.set(shop.shop, [...pieces.get(shop.shop) ?? [], { shop, columns: columnsOf(shop, walls) }]);
  // An awning over each stretch of a shop's windows, where all of them have room.
  for (const [id, walled] of pieces) {
    const cloth = shopAwning(walled[0]!.shop.code), open = walled.flatMap(({ shop: { out }, columns }) => {
      const [head] = columns, last = columns.at(-1);
      if (!head || !last) return [];
      const wide = columns.reduce((sum, { wide: own }) => sum + own, 0) * unit, ends = Math.hypot(last.at[0] - head.at[0], last.at[1] - head.at[1]) * unit;
      const at = metres([(last.at[0] + head.at[0]) / 2, (last.at[1] + head.at[1]) / 2]), high = (last.run.foot + AWNING_TOP * last.run.rise - WALK_Y) * unit;
      const fits = Math.abs(ends + (head.wide + last.wide) * unit / 2 - wide) < .3 && high < 5 && clear(at, out, 0, REACH / 2 + .1, [wide / 2 - .1, REACH / 2], true);
      return [{ at, out, wide, high, fits }];
    });
    if (!cloth || !open.length || !open.every(({ fits }) => fits)) continue;
    awnings.add(id);
    for (const { at: [x, z], out, wide, high } of open) put("awning", [x + out[0] * .02, z + out[1] * .02], Math.atan2(-out[0], out[1]), packAwning({ cloth: cloth.tone, striped: cloth.striped, wide: wide - .08, high }));
  }
  for (const { shop, columns } of [...pieces.values()].flat()) {
    const { out, tags } = shop, yaw = Math.atan2(-out[0], out[1]), closes = closingMinute(tags["opening_hours"]), look = shop.code % SHOP_VARIANTS;
    const off = (at: Point2, by: number, along = 0): Point2 => { const [x, z] = metres(at); return [x + out[0] * by + out[1] * along, z + out[1] * by - out[0] * along]; };
    let tables = 0;
    if (OUTSIDE.has(tags["outdoor_seating"] ?? "")) for (const { at, wide, door } of columns) for (let row = 0; row < 2 && tables < MOST; row++) {
      const middle = OFF + row * NEXT, wall = metres(at);
      if (door || wide * unit < SEATS[0] * 2 + .1 || !clear(wall, out, 0, middle, SEATS, false) || !clear(wall, out, 0, middle + SEATS[1] + FREE / 2 + .02, [SEATS[0], FREE / 2], true) || !unwalked(off(at, middle), yaw, SEATS)) break;
      put("table", off(at, middle), yaw, packSeats(look % 8, closes), SEATS);
      tables++;
    }
    // The board stands beside the door, across the way of the walkers.
    const beside = columns.findIndex(({ door }) => door), next = columns[beside + 1] ? 1 : -1, board = columns[beside];
    if (board && shop.first && tags["outdoor_seating"] !== "no" && (tables || facadeRand(shop.code, columns.length, 7) < .5)) {
      const along = next * board.wide * unit / 2, wall = metres(board.at);
      for (const place of [along, -along]) {
        if (!clear(wall, out, place, .5, [.3, .34], false) || !clear(wall, out, place, .84 + FREE / 2, [.3, FREE / 2], true) || !unwalked(off(board.at, .5, place), yaw, [.3, .34])) continue;
        put("menu", off(board.at, .5, place), yaw + Math.PI / 2, packSeats(look % 4, closes), [.34, .3]);
        break;
      }
    }
  }
  for (const name of index.tiles) if (!name.startsWith("far")) tileOf(name);
  for (const tile of tiles.values()) {
    if (!tile) continue;
    const kept = (tile.file.o ?? []).filter(([kind = 0]) => !OWN.has(kind)), o = [...kept, ...tile.own], text = JSON.stringify({ ...tile.file, ...(o.length || tile.file.o ? { o } : {}) }) + "\n";
    if (text !== tile.text) writeFileSync(path.join(home, "street", tile.name + ".json"), text);
  }
  return { awnings, tally };
}
