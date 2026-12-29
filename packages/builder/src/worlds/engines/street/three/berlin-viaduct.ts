// Berlin's elevated railway in the detailed look: yellow-brown brick on round arches between the streets, and an open
// steel bridge over each street and the river, between two abutments. Tracks, decks and heights stay the general ones.
import { renderLook } from "../../../core/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { GROUND_Y, VIADUCT_DECK_DROP, VIADUCT_DECK_THICK } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { rgb, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { beam, block, lerp2, seedAt } from "./city-detail-parts.ts";
import { EAST, WEST, metres, stationFrame } from "./berlin-friedrichstrasse.ts";
import { alongRun, berlinBridgeSites, edgeRuns, type BridgeSite, type EdgeRun } from "./berlin-viaduct-runs.ts";

const BRICK = [rgb("#887456"), rgb("#7f6b50"), rgb("#8f7d60")] as const, ARCH_RING = rgb("#735a42"), INFILL = rgb("#6d5742"), REVEAL = rgb("#5e4a39");
const ABUTMENT = rgb("#6b5140"), COPING = rgb("#a39d90"), STONE = rgb("#8f897d");
const STEEL = rgb("#3a4040"), STEEL_EDGE = rgb("#5a5f5f"), STEEL_DARK = rgb("#2c3030"), RAILING = rgb("#4a4f4f");
const GLASS = rgb("#262d31"), FRAME = rgb("#3b3a36"), DOOR = rgb("#4b3d33");

// The arches of the Stadtbahn, in metres: one every nine and a half, between piers a good metre and a half wide.
const BAY = metres(9.4), PIER = metres(1.7), CROWN_BELOW = metres(1.35), CROWN_MAX = metres(5.5), ARCH_STEPS = 6;
const RECESS = metres(0.5), RAILING_HIGH = metres(1.1), STIFFENER = metres(1.5), CROSS_BEAM = metres(2.6);
// The deck's own underside is 6 m over the street, so no steel hangs higher than this.
const HIGHEST_STEEL = metres(5.75);

/** The bridges of the elevated railway: only in Berlin's detailed look; every other look keeps the general viaduct. */
export const berlinViaduct = (map: CityMap, half: number): readonly BridgeSite[] | undefined =>
  map.city === "berlin" && renderLook() === "detailed" ? berlinBridgeSites(map, half) : undefined;

const steelFrom = (site: BridgeSite): number => GROUND_Y + Math.min(HIGHEST_STEEL, metres(site.bridge.clear));
const lift = ([x, z]: Point2, y: number): Point3 => [x, y, z];

const platforms = new WeakMap<CityMap, readonly MapCover[]>();

// Under a platform, and in the station hall with walls of its own, a track keeps the general low solid parapet: a
// railing would come through the platform's floor.
function inStation(map: CityMap): (at: Point2) => boolean {
  let raised = platforms.get(map);
  if (!raised) {
    const elev = cityRailElevation(map);
    platforms.set(map, (raised = map.cover.filter((cover) => cover.kind === "platform" && elev.platformYAt(cover) !== undefined)));
  }
  const list = raised;
  return (at) => {
    const [u, v] = stationFrame(at);
    return (u > WEST - 1 && u < EAST + 1 && v > -6 && v < 57) || list.some(({ box: [l, r, n, f], rings }) =>
      at[0] >= l && at[0] <= r && at[1] >= n && at[1] <= f && pointInRing(at, rings[0]!));
  };
}

/** Everything that stands beside or under one elevated track, seen from outside. */
export function drawBerlinTrackSides(sink: BackdropSink, map: CityMap, sites: readonly BridgeSite[], centre: readonly Point2[], edges: readonly [readonly Point2[], readonly Point2[]],
  tops: readonly number[], open: (at: Point2, out: Point2) => boolean, drawn: (at: Point2, top: number) => boolean): void {
  const low = inStation(map);
  for (const side of [1, -1] as const) {
    for (const run of edgeRuns(edges[side > 0 ? 0 : 1], tops, side, sites, (at, out, top) => drawn(at, top) && open(at, out))) {
      if (!run.bridge) brickRun(sink, run, low);
      else if (run.bridge.bridge.arch) passageFace(sink, run, run.bridge, low);
      else outerGirder(sink, run, steelFrom(run.bridge), low);
    }
  }
  for (const run of edgeRuns(centre, tops, 1, sites, (at, _out, top) => drawn(at, top))) if (run.bridge && !run.bridge.bridge.arch) trackSteel(sink, run, steelFrom(run.bridge));
}

type Walk = ReturnType<typeof alongRun>;
const upright = (sink: BackdropSink, a: Point2, b: Point2, y0: number, a1: number, b1: number, color: Rgb, light: number, b0 = y0): void =>
  sink.quad(lift(a, y0), lift(b, b0), lift(b, b1), lift(a, a1), color, light);
const lightAt = (walk: Walk, s: number): number => { const [x, z] = walk.out(s); return wallLight(x, z); };

type Where = (at: Point2) => boolean;

function brickRun(sink: BackdropSink, run: EdgeRun, low: Where): void {
  const walk = alongRun(run), bays = Math.max(1, Math.round(walk.length / BAY)), bay = walk.length / bays;
  for (let k = 0; k < bays; k++) {
    const s0 = k * bay, s1 = s0 + bay, mid = (s0 + s1) / 2, light = lightAt(walk, mid), seed = seedAt(...walk.at(mid), 17);
    const brick = BRICK[seed % BRICK.length]!, half = (bay - PIER) / 2;
    const crown = Math.min(CROWN_MAX, Math.min(walk.top(s0), walk.top(s1)) - GROUND_Y - CROWN_BELOW);
    if (half < metres(1.2) || crown < metres(2.4)) {
      upright(sink, walk.at(s0), walk.at(s1), GROUND_Y, walk.top(s0), walk.top(s1), brick, light);
      continue;
    }
    const rise = Math.min(half, crown - metres(1.2)), spring = GROUND_Y + crown - rise, from = mid - half, to = mid + half;
    upright(sink, walk.at(s0), walk.at(from), GROUND_Y, walk.top(s0), walk.top(from), brick, light);
    upright(sink, walk.at(to), walk.at(s1), GROUND_Y, walk.top(to), walk.top(s1), brick, light);
    const curve = (wider: number): (readonly [number, number])[] => Array.from({ length: ARCH_STEPS + 1 }, (_, i) => {
      const angle = Math.PI * (1 - i / ARCH_STEPS);
      return [mid + (half + wider) * Math.cos(angle), spring + (rise + wider) * Math.sin(angle)] as const;
    });
    const arch = curve(0), ring = curve(metres(0.5));
    for (let i = 0; i < ARCH_STEPS; i++) {
      const [a, ya] = arch[i]!, [b, yb] = arch[i + 1]!;
      sink.quad(lift(walk.at(a), ya), lift(walk.at(b), yb), lift(walk.at(b), walk.top(b)), lift(walk.at(a), walk.top(a)), brick, light);
      const [c, yc] = ring[i + 1]!, [d, yd] = ring[i]!;
      sink.quad(lift(walk.at(a, 0.02), ya), lift(walk.at(b, 0.02), yb), lift(walk.at(c, 0.02), yc), lift(walk.at(d, 0.02), yd), ARCH_RING, light);
      sink.quad(lift(walk.at(a), ya), lift(walk.at(b), yb), lift(walk.at(b, -RECESS), yb), lift(walk.at(a, -RECESS), ya), REVEAL, 0.8);
    }
    for (const s of [from, to]) upright(sink, walk.at(s), walk.at(s, -RECESS), GROUND_Y, spring, spring, REVEAL, light);
    archFill(sink, walk, from, to, spring, GROUND_Y + crown, light, seed >> 3);
  }
  topEdge(sink, walk, true, low);
}

// What closes an arch: a shop's window and door in most, plain brick in the others.
function archFill(sink: BackdropSink, walk: Walk, from: number, to: number, spring: number, crown: number, light: number, seed: number): void {
  const shop = seed % 5 < 3, back = -RECESS;
  upright(sink, walk.at(from, back), walk.at(to, back), GROUND_Y, crown, crown, shop ? GLASS : INFILL, light);
  if (!shop) return;
  const strip = (a: number, b: number, y0: number, y1: number, color: Rgb): void =>
    upright(sink, walk.at(a, back + 0.02), walk.at(b, back + 0.02), y0, y1, y1, color, light);
  const wide = to - from, door = from + wide * (seed % 2 ? 0.12 : 0.62), bar = metres(0.07);
  strip(from, to, GROUND_Y, GROUND_Y + metres(0.55), INFILL);
  strip(door, door + wide * 0.26, GROUND_Y, GROUND_Y + metres(2.4), DOOR);
  strip(from, to, Math.min(spring, GROUND_Y + metres(2.5)), Math.min(spring, GROUND_Y + metres(2.5)) + bar * 2, FRAME);
  for (const f of [0.25, 0.5, 0.75]) strip(from + wide * f - bar / 2, from + wide * f + bar / 2, GROUND_Y + metres(0.55), crown, FRAME);
}

// The stone coping of a brick wall or the steel edge of a bridge, with an open railing on it.
function topEdge(sink: BackdropSink, walk: Walk, stone: boolean, station: Where): void {
  const pieces = Math.max(1, Math.round(walk.length / metres(4.8))), step = walk.length / pieces;
  for (let k = 0; k < pieces; k++) {
    const s0 = k * step, s1 = s0 + step, a = walk.top(s0), b = walk.top(s1), light = lightAt(walk, (s0 + s1) / 2);
    const high = Math.min(1, Math.max(0, (Math.min(a, b) - GROUND_Y - 0.12) / 0.45));
    if (high < 0.02) continue;
    if (stone) {
      const out = metres(0.14), low = metres(0.3), up = metres(0.16) * high;
      sink.quad(lift(walk.at(s0, out), a - low), lift(walk.at(s1, out), b - low), lift(walk.at(s1, out), b + up), lift(walk.at(s0, out), a + up), COPING, light);
      sink.quad(lift(walk.at(s0, out), a + up), lift(walk.at(s1, out), b + up), lift(walk.at(s1, -out * 2), b + up), lift(walk.at(s0, -out * 2), a + up), COPING);
      sink.quad(lift(walk.at(s0, out), a - low), lift(walk.at(s1, out), b - low), lift(walk.at(s1), b - low), lift(walk.at(s0), a - low), COPING, 0.6);
    }
    if ([s0, s0 + step * 0.25, (s0 + s1) / 2, s1 - step * 0.25, s1].some((s) => station(walk.at(s)))) {
      upright(sink, walk.at(s0), walk.at(s1), a, a + metres(0.72), b + metres(0.72), STEEL_EDGE, light, b);
      continue;
    }
    for (const f of [0.35, 0.68, 1]) {
      const y = RAILING_HIGH * f * high, thick = metres(f === 1 ? 0.07 : 0.04);
      upright(sink, walk.at(s0), walk.at(s1), a + y - thick, a + y, b + y, RAILING, light, b + y - thick);
    }
    for (const s of [s0, (s0 + s1) / 2]) {
      upright(sink, walk.at(s), walk.at(Math.min(s1, s + metres(0.07))), walk.top(s), walk.top(s) + RAILING_HIGH * high, walk.top(s) + RAILING_HIGH * high, RAILING, light);
    }
  }
}

// The bridge's outer side: a deep dark plate girder set back under a lighter edge beam, with a stiffener every metre and a half.
function outerGirder(sink: BackdropSink, run: EdgeRun, low: number, station: Where): void {
  const walk = alongRun(run), pieces = Math.max(1, Math.round(walk.length / STIFFENER)), step = walk.length / pieces, back = -metres(0.32);
  for (let k = 0; k <= pieces; k++) {
    const s0 = k * step, light = lightAt(walk, s0), a = walk.top(s0), lip = Math.max(low + metres(0.3), a - metres(0.72));
    sink.quad(lift(walk.at(s0, back), low), lift(walk.at(s0, back / 3), lip - metres(0.12)), lift(walk.at(s0, 0), lip), lift(walk.at(s0, back), lip), STEEL_EDGE, 0.8);
    if (k === pieces) break;
    const s1 = s0 + step, b = walk.top(s1);
    upright(sink, walk.at(s0, back), walk.at(s1, back), low, lip, lip, STEEL, light);
    sink.quad(lift(walk.at(s0, back), lip), lift(walk.at(s1, back), lip), lift(walk.at(s1), lip), lift(walk.at(s0), lip), STEEL_DARK, 0.7);
    upright(sink, walk.at(s0), walk.at(s1), lip, a + metres(0.12), b + metres(0.12), STEEL_EDGE, light);
    for (const y of [low, low + metres(0.05)]) sink.quad(lift(walk.at(s0, back - metres(0.2)), y), lift(walk.at(s1, back - metres(0.2)), y),
      lift(walk.at(s1, back + metres(0.2)), y), lift(walk.at(s0, back + metres(0.2)), y), STEEL_DARK, y === low ? 0.65 : 1);
  }
  topEdge(sink, walk, false, station);
}

// Under each track two long girders below the rails, and beams from side to side.
function trackSteel(sink: BackdropSink, run: EdgeRun, low: number): void {
  const walk = alongRun(run), pieces = Math.max(1, Math.round(walk.length / CROSS_BEAM)), step = walk.length / pieces;
  const under = (s: number): number => walk.top(s) + VIADUCT_DECK_DROP - VIADUCT_DECK_THICK;
  for (let k = 0; k < pieces; k++) {
    const s0 = k * step, s1 = s0 + step, wide = metres(3), flange = metres(0.17);
    for (const off of [-metres(0.75), metres(0.75)]) {
      upright(sink, walk.at(s0, off), walk.at(s1, off), low, under(s0), under(s1), STEEL, 0.72);
      sink.quad(lift(walk.at(s0, off - flange), low), lift(walk.at(s1, off - flange), low), lift(walk.at(s1, off + flange), low), lift(walk.at(s0, off + flange), low), STEEL_DARK, 0.7);
    }
    const y = under(s0), foot = Math.max(low, y - metres(0.5));
    if (y - foot > 0.01) upright(sink, walk.at(s0, -wide), walk.at(s0, wide), foot, y, y, STEEL_DARK, 0.8);
  }
}

// The round arch of a passage: its height over the street at a fraction of the way from one abutment to the other.
const passageHeight = (site: BridgeSite, f: number): number => {
  const spring = metres(2.6), rise = metres(site.bridge.clear + 0.9) - spring;
  return GROUND_Y + spring + rise * Math.sqrt(Math.max(0, 1 - (2 * f - 1) ** 2));
};

function passageFace(sink: BackdropSink, run: EdgeRun, site: BridgeSite, low: Where): void {
  const walk = alongRun(run), light = lightAt(walk, walk.length / 2);
  const away = ([x, z]: Point2, [a, b]: readonly [Point2, Point2]): number =>
    Math.abs((b[0] - a[0]) * (z - a[1]) - (b[1] - a[1]) * (x - a[0])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) || 1);
  const height = (s: number): number => {
    const p = walk.at(s), a = away(p, site.ends[0]), b = away(p, site.ends[1]);
    return passageHeight(site, a / (a + b || 1));
  };
  for (let i = 0; i < 12; i++) {
    const a = walk.length * i / 12, b = walk.length * (i + 1) / 12;
    sink.quad(lift(walk.at(a), height(a)), lift(walk.at(b), height(b)), lift(walk.at(b), walk.top(b)), lift(walk.at(a), walk.top(a)), BRICK[0], light);
  }
  topEdge(sink, walk, true, low);
}

/** What all tracks of a bridge share, drawn by the tile that owns its first track: abutments, piers, columns, arch. */
export function drawBerlinBridgeSupports(sink: BackdropSink, map: CityMap, sites: readonly BridgeSite[], rails: ReadonlySet<number>, stands: Where = () => true): void {
  const elev = cityRailElevation(map);
  for (const site of sites) {
    if (!rails.has(site.owner)) continue;
    const { bridge, ends } = site, [first, last] = ends, low = steelFrom(site);
    const deck = (p: Point2): number => elev.railYAt(site.owner, p[0], p[1]) - VIADUCT_DECK_THICK;
    for (const [a, b] of ends) {
      if (!stands(lerp2(a, b, 0.5))) continue;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, light = wallLight(Math.abs(dz) / length, Math.abs(dx) / length);
      upright(sink, a, b, GROUND_Y, bridge.arch ? passageHeight(site, 0) : deck(a), bridge.arch ? passageHeight(site, 0) : deck(b), ABUTMENT, light * 0.9);
      if (!bridge.arch) beam(sink, lift(a, low - metres(0.2)), lift(b, low - metres(0.2)), metres(0.4), STONE);
    }
    if (bridge.arch && stands(bridge.ring[0])) for (let i = 0; i < ARCH_STEPS; i++) {
      const [f, g] = [i, i + 1].map((k) => (1 - Math.cos(Math.PI * k / ARCH_STEPS)) / 2) as [number, number];
      const at = (s: 0 | 1, t: number): Point3 => lift(lerp2(first[s], last[s], t), passageHeight(site, t));
      sink.quad(at(0, f), at(0, g), at(1, g), at(1, f), INFILL, 0.72);
    }
    for (const row of bridge.columns ?? []) {
      if (!stands(row[0]!)) continue;
      for (const [x, z] of row) {
        block(sink, x, GROUND_Y, z, metres(0.42), low - GROUND_Y, metres(0.42), STEEL_EDGE);
        block(sink, x, GROUND_Y, z, metres(0.8), metres(0.25), metres(0.8), STONE);
      }
      if (row.length > 1) beam(sink, lift(row[0]!, low + metres(0.2)), lift(row.at(-1)!, low + metres(0.2)), metres(0.4), STEEL);
    }
    for (const [a, b] of bridge.piers ?? []) {
      if (!stands(lerp2(a, b, 0.5))) continue;
      const yaw = Math.atan2(b[1] - a[1], b[0] - a[0]), [x, z] = lerp2(a, b, 0.5), long = Math.hypot(b[0] - a[0], b[1] - a[1]);
      block(sink, x, GROUND_Y - metres(1), z, long, low - GROUND_Y + metres(0.7), metres(1.7), STONE, yaw);
      block(sink, x, low - metres(0.3), z, long + metres(0.3), metres(0.3), metres(2), COPING, yaw);
    }
  }
}
