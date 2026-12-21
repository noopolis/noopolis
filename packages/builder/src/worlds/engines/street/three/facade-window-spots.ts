// Where neighbours can stand at the windows of a real map's buildings: the open walls of the buildings near a point,
// each window the facade shader lights after dusk (facade-shader.ts, worked out here by the same rule and the same
// rand), and on fronts the Porteno dressing gives balconies (city-backdrop-porteno.ts) the balcony before it. A spot
// stands inside the opened window (in the lit room behind it) or on the balcony, facing out. DOM-free; looks only.
import type { Point2 } from "../../../shared/layout/index.ts";
import { facadeRand as rand, inFootprint } from "../../../shared/layout/index.ts";
import type { OpenWindows } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { nightWindowFronts } from "../layout/city-map-night-windows.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { drawsLandmark, landmarkOwner } from "./city-backdrop-landmarks.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { dressedShells, heightAt, skippedBuilding, type Shell } from "./city-backdrop-buildings.ts";
import { covers } from "./city-backdrop-roof-line.ts";
import type { PartyWalls } from "./city-backdrop-party.ts";
import { facadeWall } from "./city-backdrop-facades.ts";
import { hashOf } from "./city-backdrop-sink.ts";

/** A place to stand at a lit window: feet `at`, facing `heading` (out along `out`), on a balcony or inside the window.
 * The window's middle on the wall at its storey's floor is `wall`, its pane `half` wide each side from `sill` to `head`
 * high, its sash sliding on a block's window (else two casements). */
export interface WindowSpot {
  id: string; building: number; at: [number, number, number]; heading: number; out: Point2; balcony: boolean; storey: number; reach: number;
  wall: [number, number, number]; half: number; sill: number; head: number; slide: boolean;
  // Near a corner of its front, where only a narrow room fits behind it; a landmark's own glass, which stays shut.
  tight: boolean; shut?: boolean;
}

/** How far inside the wall someone at an opened window stands. */
export const STAND_INSIDE = .2;

// The Porteno balconies' storeys (city-backdrop-porteno.ts) and a front's narrowest length.
const GROUND = 1.65, STOREY = 1.3, LOW = GROUND + 2 * STOREY, FRONT = 1.4, NONE: ReadonlySet<number> = new Set();

interface Window { lit: boolean; y0: number; lo: number; hi: number; hw: number }

/** The facade shader's window at column `col` of storey `k` (k >= 1) for a wall of `style`, `seed` and `bay` under a
 * roof `roof` above the floor, in facade mode `mode`: whether it shows, and if so whether it is lit after dusk. */
export function facadeWindow(mode: number, style: number, seed: number, col: number, k: number, bay: number, roof: number): Window | undefined {
  if (mode === 1 || style < 1 || style > 3 || k < 1) return undefined;
  const s = seed % 512, localFront = mode === 3, zinc = localFront && s >= 256;
  const stucco = localFront ? s >= 128 && s < 256 : mode === 2 && style <= 2;
  const ground = zinc ? 1.09 : 1.65, storey = zinc ? 1.15 : 1.3, y0 = ground + (k - 1) * storey;
  let lo = .3, hi = 1.12, hw = Math.min(.29, .34 * bay);
  if (style === 3) { lo = .32; hi = 1.05; hw = Math.min(.34, .32 * bay); }
  if (stucco) { lo = localFront ? .12 : .26; hi = 1.1; hw = Math.min(.25, .3 * bay); }
  if (zinc) { lo = .12; hi = .91; hw = Math.min(.23, .29 * bay); }
  if (!(hi > lo + .15 && y0 + hi + (zinc ? .06 : .22) <= roof)) return undefined;
  const share = .35 + .2 * rand(s, 1, 1) + .3 * (rand(s, k, 7) - .5);
  return { lit: rand(s, col, k) < share, y0, lo, hi, hw };
}

// A building's outer walls as the backdrop draws them (city-backdrop-buildings.ts walls): each edge with the stretches
// no neighbour covers, as fractions of its length, where the shader draws windows.
interface OpenWall { edge: number; a: Point2; b: Point2; length: number; open: [number, number][] }

function openWalls(shell: Shell, party: PartyWalls<Shell>): OpenWall[] {
  const ring = shell.building.rings[0] ?? [], walls: OpenWall[] = [];
  const tallest = (neighbour: Shell, at: Point2): number => heightAt(neighbour, at[0], at[1]);
  for (let edge = 0; edge < ring.length; edge++) {
    const a = ring[edge]!, b = ring[(edge + 1) % ring.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]), open: [number, number][] = [];
    if (length < 1e-6) continue;
    for (const { from, to, neighbour, twin } of party.stretches(shell, a, b, tallest, shell.group)) {
      const p: Point2 = [a[0] + (b[0] - a[0]) * from, a[1] + (b[1] - a[1]) * from], r: Point2 = [a[0] + (b[0] - a[0]) * to, a[1] + (b[1] - a[1]) * to];
      if (!neighbour && !(twin && covers(twin, shell, p, r))) open.push([from, to]);
    }
    if (open.length) walls.push({ edge, a, b, length, open });
  }
  return walls;
}

/** A home the view opens: a point in its building, and the floor its household lives on, in world height. */
export interface OpenedHome { at: Point2; floorY: number }

/** Every spot at a lit window on the open walls of the buildings within `reach` of `centre`, nearest first, leaving
 * out the buildings `skip` holds a home in (the view opens it, and it still covers its neighbours' walls). */
export function windowSpots(map: CityMap, centre: Point2, reach: number, skip: readonly OpenedHome[] = []): WindowSpot[] {
  const streetscape = cityStreetscape(map.city), mode = streetscape?.buildingDressing === "classical-masonry" ? 1
    : streetscape?.altbauFronts ? 2 : streetscape?.balconies ? 3 : 0;
  if (mode === 1) return [];
  const drawn = (b: MapBuilding): boolean => !skippedBuilding(b, NONE) && (b.rings[0]?.length ?? 0) >= 3;
  const byIndex = new Map(map.buildings.map((b) => [b.index, b]));
  const outlineOf = (part: MapBuilding): MapBuilding | undefined => part.partOf === undefined ? undefined : byIndex.get(part.partOf);
  const homesIn = (b: MapBuilding): OpenedHome[] => skip.filter((home) => inFootprint(home.at, [b.rings[0]!]));
  const spots: WindowSpot[] = [], plain: MapBuilding[] = [];
  // A landmark draws as its own model: people come out on its balconies, before its own (shut) glass. One a household
  // lives in (Palacio Raggio's flats) keeps the balconies below the household's floor: the view cuts the rest away.
  for (const b of map.buildingsNear(centre[0], centre[1], reach).filter(drawn)) {
    const whole = landmarkOwner(map, b, outlineOf(b)), homes = homesIn(b);
    if (!whole) { if (!homes.length) plain.push(b); continue; }
    if (!drawsLandmark(b, whole)) continue;
    const below = Math.min(Infinity, ...homes.map((home) => home.floorY));
    mapLandmark(map, whole)?.balconies?.(map, whole).forEach(({ at: [x, y, z], out }, i) => y >= below || spots.push({ id: `${whole.index}.lm.${i}`,
      building: b.index, at: [x, Math.max(GROUND_Y, y), z], heading: Math.atan2(out[1], out[0]), out, balcony: true, storey: 1,
      reach: Math.hypot(x - centre[0], z - centre[1]), wall: [x, y, z], half: .3, sill: .2, head: 1.2, slide: false, tight: false, shut: true }));
  }
  const { drawn: shells, party } = dressedShells(plain, map.buildingsNear(centre[0], centre[1], reach + 30).filter(drawn), outlineOf, map);
  const avenues = nightWindowFronts(map);
  for (const shell of shells) {
    const building = shell.building;
    // The Porteno dressing's balconies (city-backdrop-porteno.ts drawPortenoBuildingDetails): on its longest open walls.
    const balconied = !!streetscape?.balconies && shell.area >= 6 && ["house", "shop"].includes(building.use)
      && ((shell.platform?.eave ?? shell.top) - shell.floor > LOW + STOREY || !!shell.platform || shell.seed >= 256);
    const walls = openWalls(shell, party), fronts = walls.filter((w) => w.length >= FRONT).sort((x, y) => y.length - x.length);
    for (const { edge, a, b, length, open } of walls) {
      const style = avenues.get(building.index)?.has(edge) && shell.style <= 3 && shell.style > 0 && shell.porteno ? 2 : shell.style;
      const { bay } = facadeWall(style, shell.seed, length, shell.area, 1, false);
      const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, out: Point2 = [uz, -ux], heading = Math.atan2(out[1], out[0]);
      // The balconies' spans along the front (a running one, or two French balconies), as the dressing draws them.
      const h = hashOf(building.index * 31 + edge), run = (h & 3) !== 0, depth = shell.seed >= 128 && shell.seed < 256 ? .31 : .38;
      const front = fronts.indexOf(fronts.find((f) => f.edge === edge)!);
      const spans: [number, number][] = balconied && front >= 0 && front < (shell.platform ? 2 : 1) && length >= 1.8
        ? (run ? [[.12, .88]] : [[.12, .4], [.6, .88]]) : [];
      for (let k = 1; k < 16; k++) {
        let shown = false;
        for (let col = 0; col < Math.round(length / bay); col++) {
          const t = (col + .5) * bay / length, wx = a[0] + (b[0] - a[0]) * t, wz = a[1] + (b[1] - a[1]) * t;
          const w = facadeWindow(mode, style, shell.seed, col, k, bay, heightAt(shell, wx, wz) - shell.floor);
          if (!w) continue;
          shown = true;
          // Only a whole pane on an open stretch of the wall.
          const pane = w.hw / length, stretch = open.find(([from, to]) => t - pane >= from && t + pane <= to);
          if (!w.lit || !stretch) continue;
          const on = spans.some(([s0, s1]) => t > s0 + .04 && t < s1 - .04);
          const level = on ? GROUND + (k - 1) * STOREY + .06 : w.y0, step = on ? depth * .55 : -STAND_INSIDE;
          if (on && level - .06 + STOREY >= heightAt(shell, wx, wz) - shell.floor - .2) continue;
          spots.push({ id: `${building.index}.${edge}.${k}.${col}`, building: building.index, at: [wx + out[0] * step, shell.floor + level, wz + out[1] * step],
            heading, out, balcony: on, storey: k, reach: Math.hypot(wx - centre[0], wz - centre[1]), wall: [wx, shell.floor + w.y0, wz], half: w.hw, sill: w.lo, head: w.hi, slide: style === 3,
            tight: Math.min(t - stretch[0], stretch[1] - t) * length < .46 });
        }
        if (!shown) break;
      }
    }
  }
  return spots.filter((s) => s.reach <= reach).sort((p, q) => p.reach - q.reach);
}

/** The facade shader's grid of opened windows (scene-frame.ts OpenWindows) for some spots, within `reach` of `centre`,
 * written into `reuse` when it is an earlier grid's bits of the same size. */
export function openWindowGrid(spots: readonly WindowSpot[], centre: Point2, reach: number, key: string, reuse?: Uint8Array): OpenWindows {
  const cell = .12, size = Math.ceil((2 * reach + 4) / cell), origin: [number, number] = [centre[0] - size * cell / 2, centre[1] - size * cell / 2];
  const bits = reuse?.length === size * size * 4 ? reuse.fill(0) : new Uint8Array(size * size * 4);
  for (const { storey, out: [ox, oz], wall, half, shut } of spots) {
    if (shut || storey < 1 || storey > 32) continue;
    const byte = (storey - 1) >> 3, bit = 1 << ((storey - 1) & 7);
    // Every cell the pane's line passes near, along the wall (-oz, ox) and a little either side of it.
    for (let d = -half; d <= half + 1e-6; d += cell / 3) for (const n of [-.07, 0, .07]) {
      const gx = Math.floor((wall[0] - oz * d + ox * n - origin[0]) / cell), gz = Math.floor((wall[2] + ox * d + oz * n - origin[1]) / cell);
      if (gx >= 0 && gz >= 0 && gx < size && gz < size) bits[(gz * size + gx) * 4 + byte]! |= bit;
    }
  }
  return { key, origin, cell, size, bits };
}
