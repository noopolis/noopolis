// What stands along the house fronts of Rome in the Detailed look: linen awnings over the shops, jars, baskets and
// benches against the piers between them. The shader opens the shops (rome-wall-chunks.ts); this file finds the same
// ones. Every piece is an instance of one shared model, so a street of them costs a few draws.
import { facadeRand, inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { FacadeStyle, type TileProp } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { wallBay } from "../layout/facade-bays.ts";
import { isClassicalMonument, outwardNormal } from "./city-backdrop-ancient.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink, hashOf, rgb, wallLight, type Rgb } from "./city-backdrop-sink.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { beam, block } from "./city-detail-parts.ts";
import type { DetailIndex } from "./city-detail-index.ts";
import { Layer } from "./city-ground-layers.ts";
import { outwardYaw } from "./ancient-props.ts";

const CLAY = rgb("#b98261"), PALE_CLAY = rgb("#c9a57f"), WICKER = rgb("#9a7a4c"), TIMBER = rgb("#6a4c33"), STONE = rgb("#bdb19a"), KERB = rgb("#eae0cc");
export const LINEN = [rgb("#d8c7a2"), rgb("#c99a5b"), rgb("#a9563c"), rgb("#cfc2ab")];
/** How far the pieces on the ground reach out from the wall. */
export const DRESSING_DEPTH = 0.2;

// A turned vessel: radius and height of each ring from the ground up.
function turned(s: BackdropSink, x: number, z: number, rings: readonly (readonly [radius: number, y: number])[], color: Rgb, sides = 8): void {
  for (let k = 0; k + 1 < rings.length; k++) {
    const [r0, y0] = rings[k]!, [r1, y1] = rings[k + 1]!;
    for (let i = 0; i < sides; i++) {
      const a = i / sides * 2 * Math.PI, b = (i + 1) / sides * 2 * Math.PI;
      const at = (r: number, y: number, t: number): [number, number, number] => [x + Math.cos(t) * r, y, z + Math.sin(t) * r];
      s.quad(at(r0, y0, a), at(r0, y0, b), at(r1, y1, b), at(r1, y1, a), color, wallLight(Math.cos((a + b) / 2), Math.sin((a + b) / 2)) + .1);
    }
  }
}
const amphora = (s: BackdropSink, x: number, z: number, h: number, color: Rgb): void => {
  turned(s, x, z, [[.02, -.05], [.045, .1 * h], [.07, .42 * h], [.068, .6 * h], [.028, .78 * h], [.022, .93 * h], [.034, h], [.012, h - .01]], color);
  for (const side of [-1, 1]) beam(s, [x + side * .026, .92 * h, z], [x + side * .066, .64 * h, z], .012, color);
};
const MODELS = {
  jars: (s) => { amphora(s, -.085, .09, .42, CLAY); amphora(s, .075, .1, .38, PALE_CLAY); },
  dolium: (s) => turned(s, 0, .11, [[.05, -.05], [.1, .06], [.115, .17], [.09, .27], [.075, .29], [.085, .31], [.06, .3]], CLAY, 10),
  baskets: (s) => {
    for (const [x, color] of [[-.1, rgb("#8d9a4c")], [.1, rgb("#b0793a")]] as const) {
      turned(s, x, .1, [[.055, -.05], [.075, .13]], WICKER);
      turned(s, x, .1, [[.072, .12], [.04, .155], [0, .165]], color);
    }
  },
  bench: (s) => { for (const x of [-.24, .24]) block(s, x, -.05, .1, .07, .2, .15, STONE); block(s, 0, .15, .1, .66, .045, .17, STONE); },
  board: (s) => { for (const x of [-.2, .2]) beam(s, [x, -.05, .1], [x, .3, .1], .03, TIMBER); block(s, 0, .3, .1, .52, .025, .19, TIMBER); turned(s, -.12, .1, [[.04, .325], [.05, .37], [.045, .4]], PALE_CLAY); turned(s, .1, .1, [[.05, .325], [.065, .355], [0, .375]], WICKER); },
} satisfies Record<string, (s: BackdropSink) => void>;
type Piece = keyof typeof MODELS;

const models = new Map<string, Float32Array>();
function model(key: string, build: (s: BackdropSink) => void): Float32Array {
  let made = models.get(key);
  if (!made) {
    const sink = new BackdropSink(1 << 12);
    build(sink);
    models.set(key, made = sink.result());
  }
  return made;
}
// Linen over a pole on two brackets, sagging between them. Unit width.
const awning = (cloth: number): Float32Array => model("awning" + cloth, (s) => {
  const color = LINEN[cloth]!, out = .36;
  for (let i = 0; i < 4; i++) {
    const x0 = -.5 + i / 4, x1 = x0 + .25, sag = (x: number): number => -.045 * (1 - (2 * x) ** 2);
    s.quad([x0, .2, 0], [x1, .2, 0], [x1, .09 + sag(x1), out * .55], [x0, .09 + sag(x0), out * .55], color, 1);
    s.quad([x0, .09 + sag(x0), out * .55], [x1, .09 + sag(x1), out * .55], [x1, 0, out], [x0, 0, out], color, .97);
    s.quad([x0, 0, out], [x1, 0, out], [x1, -.055, out + .005], [x0, -.055, out + .005], color, .88);
  }
  for (const x of [-.48, .48]) { beam(s, [x, -.12, 0], [x, 0, out - .01], .02, TIMBER); beam(s, [x, .2, 0], [x, 0, out - .01], .014, TIMBER); }
});

/** How high the threshold of a street door lies over the floor line of its house, as the facade shader draws it. */
export const SILL = .06;
const RISER = .115, TREAD = .125;
/** Worn blocks before a door, one tread less than there are risers. Unit width and height. */
const steps = (treads: number): Float32Array => model("steps" + treads, (s) => {
  // On a slope the lowest reaches down into the ground. Their paint is that of the kerbs, which the shader wears and stains.
  for (let k = 0; k < treads; k++) block(s, 0, k ? k / (treads + 1) : -1, (treads - k) * TREAD / 2, 1 - .05 * k, k ? 1 / (treads + 1) : 1 + 1 / (treads + 1), (treads - k) * TREAD, KERB);
});
/** How many treads lead from the walk up to a door, or 0 where none are needed or they would run out into the street. */
export function treadsTo(rise: number): number {
  const treads = Math.ceil(rise / RISER) - 1;
  return treads > 0 && treads < 4 ? treads : 0;
}

/** Whether column `col` on the ground floor of a street wall has a door or a shop, open or closed. */
export function streetDoor(seed: number, col: number, style: number): boolean {
  const s = seed & 511, use = facadeRand(s, col, 91);
  if (style > 0.5 && style < 2.5) return true;
  return style > 2.5 && style < 3.5 && (use < .16 || use < .42 + .38 * facadeRand(s, 3, 77));
}

/** Whether column `col` on the ground floor of a street wall is an open shop, as the facade shader draws it. */
export function openShop(seed: number, col: number, style: number): boolean {
  const s = seed & 511;
  if (style > 0.5 && style < 2.5) return facadeRand(s, col, 31) >= .34;
  if (style < 2.5 || style > 3.5 || facadeRand(s, col, 91) < .16) return false;
  return facadeRand(s, col, 91) < .42 + .38 * facadeRand(s, 3, 77) && facadeRand(s, col, 31) >= .42;
}

/** Dresses the street fronts of a tile's houses. Nothing stands in a carriageway, on a path or in another building. */
export function drawRomanFronts(sink: BackdropSink, map: CityMap, index: DetailIndex, buildings: readonly MapBuilding[]): void {
  const reach = (k: number, pick: (...of: number[]) => number): number => pick(...buildings.map((b) => b.box[k]!));
  const l = reach(0, Math.min) - 1, r = reach(1, Math.max) + 1, n = reach(2, Math.min) - 1, f = reach(3, Math.max) + 1;
  // Torches, basins, benches and trunks that stand there already.
  const standing = [...map.furniture.map((item) => item.at), ...map.trees].filter(([x, z]) => x > l && x < r && z > n && z < f);
  for (const b of buildings) {
    const ring = b.rings[0];
    if (!ring || ring.length < 3 || b.hidden || b.outline || isClassicalMonument(b) || mapLandmark(map, b)) continue;
    const shell = shellOf(b, b, map.city);
    if (shell.style < FacadeStyle.house || shell.style > FacadeStyle.block || shell.wallFinish) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, p = ring[(i + 1) % ring.length]!, length = Math.hypot(p[0] - a[0], p[1] - a[1]);
      if (length < 1.8) continue;
      const n = outwardNormal(a, p, length, b.rings), bay = wallBay(shell.style, length, shell.area), yaw = outwardYaw(n);
      const at = (u: number, out = 0): Point2 => [a[0] + (p[0] - a[0]) * u / length + n[0] * out, a[1] + (p[1] - a[1]) * u / length + n[1] * out];
      const ground = (at: Point2): number => map.groundOffset(at[0], at[1]);
      const free = (u: number, half: number, out: number, onGround: boolean): boolean => [-half, 0, half].every((side) => {
        const [x, z] = at(u + side, out), road = index.nearestRoad(x, z, 5);
        if (road && road.distance < index.groundHalf(road.line, x, z) + .1) return false;
        if (onGround && index.nearest(x, z, 2, (items) => items.ways, index.wayLines, (line) => line !== road?.line && index.groundHalf(line, x, z) < .7)) return false;
        if (onGround && (index.nearest(x, z, .3, (items) => items.barriers, index.barrierLines) || standing.some((s) => Math.hypot(s[0] - x, s[1] - z) < .45))) return false;
        return !map.buildingsNear(x, z).some((o) => o !== b && !o.outline && !o.hidden && inFootprint([x, z], o.rings));
      });
      const put = (vertices: Float32Array, u: number, y: number, width = 1, heightScale = 1): void => {
        const [x, z] = at(u);
        const prop: TileProp = { near: vertices, far: vertices, at: [x, y, z], scale: 1, yaw, building: b.index, look: "detailed", masonry: { length: width, riseX: 0, riseZ: 0, heightScale } };
        sink.props.push(prop);
      };
      for (let col = 0; col * bay < length - .5 * bay; col++) {
        const pick = hashOf(shell.seed * 131 + i * 17 + col), middle = (col + .5) * bay, shop = openShop(shell.seed, col, shell.style);
        const walk = WALK_Y + ground(at(middle, .1)) + (map.hasTerrain ? terrainLayerLift(Layer.sidewalk) : 0), rise = shell.floor + SILL - walk, treads = treadsTo(rise);
        if (treads && streetDoor(shell.seed, col, shell.style) && free(middle, .3, treads * TREAD, true)) put(steps(treads), middle, walk, Math.min(bay * .82, .98), rise);
        const doorstep = Math.abs(shell.floor - .3 - ground(at(middle))) < .12;
        if (!doorstep) continue;
        if (shop && pick % 100 < 38 && free(middle, bay * .45, .38, false)) put(awning((pick >>> 7) % LINEN.length), middle, shell.floor + 1.2, bay * .94);
        // On the pier after this opening, where nobody walks through a door.
        const pier = (col + 1) * bay, piece = ((pick >>> 11) % 100);
        if (pier > length - .3) continue;
        const kind: Piece | undefined = piece < 16 ? "jars" : piece < 26 ? "dolium" : piece < 36 ? "baskets" : undefined;
        if (kind && (shop || openShop(shell.seed, col + 1, shell.style)) && free(pier, .16, DRESSING_DEPTH, true))
          put(model(kind, MODELS[kind]), pier, WALK_Y + ground(at(pier, .1)) + (map.hasTerrain ? terrainLayerLift(Layer.sidewalk) : 0));
        else if (!shop && shell.style === FacadeStyle.block && facadeRand(shell.seed & 511, col, 91) >= .16 && piece > 72 && free(middle, .34, DRESSING_DEPTH, true)) {
          const flat = piece > 88 ? "board" : "bench";
          put(model(flat, MODELS[flat]), middle, walk);
        }
      }
    }
  }
}
