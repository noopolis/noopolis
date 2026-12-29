// The night of Rome and Pompeii in the Detailed look. Neither city had lamp posts: oil lamps hung beside the doors of
// the shops, torches burned on house walls, at temples and at the city gates, and open shops shone onto the street.
// This file says where those lights are. The baked light (city-backdrop-light.ts) and the models take both from here.
import { facadeRand, inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { FacadeStyle, type TileProp } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { GROUND_Y, WALK_Y } from "../layout/city-map-levels.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { wallBay } from "../layout/facade-bays.ts";
import { outwardYaw } from "./ancient-props.ts";
import { isClassicalMonument, outwardNormal } from "./city-backdrop-ancient.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink, rgb, type Rgb } from "./city-backdrop-sink.ts";
import { terrainLayerLift } from "./city-backdrop-terrain.ts";
import { beam, block, post } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import { openShop } from "./rome-street-dressing.ts";

export interface AncientLamp {
  /** Where its light is, seen from above. */
  readonly at: Point2;
  /** An oil lamp on a chain, a torch on a wall, or a fire basket that stands on the ground. */
  readonly kind: "oil-lamp" | "torch" | "fire-basket";
  readonly yaw: number;
  readonly building?: number;
}
export interface LitShop {
  /** The middle of its opening, just before the wall, and the way out of it. */
  readonly at: Point2;
  readonly out: Point2;
  /** Whether it opens beside a street and at its level. On a slope others lie higher, and only their light comes down. */
  readonly level: boolean;
}
export interface AncientNight {
  readonly lamps: readonly AncientLamp[];
  readonly shops: readonly LitShop[];
}

// A lamp hangs this far before its wall. Lamps keep a distance, or the field of the lamps (lamp-field.ts) runs together.
const ARM = 0.2, APART = 5.2;
// A street lies at most two cells from a wall that faces it, with a wide pavement or a square between them.
const CELL = 5.6;
// Shops hang their lamps out to a street this near.
const LAMP_NEAR = 6;
// Fire baskets burn along the sides of great buildings that lie this near to a street, this far apart.
const BASKET_NEAR = 6.5, BASKET_STEP = 8;
const HOUSE_NEAR = 6, LANDMARK_NEAR = 8;
const nights = new WeakMap<CityMap, AncientNight>();

// Whether the facade shader shows light in the open shop of a column (facade-shader.ts `lit`).
function litShop(seed: number, col: number, style: number, pompeii: boolean): boolean {
  const s = seed & 511;
  return (pompeii ? style === FacadeStyle.shop && facadeRand(s, col, 31) >= .28 : openShop(seed, col, style)) && facadeRand(s, col, 0) < .72;
}

/** Gives how far the next street is from a point, or Infinity past some cells. */
function streetDistance(map: CityMap): (at: Point2) => number {
  const cells = new Map<string, Point2[]>(), key = (x: number, z: number): string => Math.floor(x / CELL) + "," + Math.floor(z / CELL);
  for (const { points } of map.ways) for (let i = 0; i + 1 < points.length; i++) {
    const a = points[i]!, b = points[i + 1]!, steps = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 1.2);
    for (let k = 0; k <= steps; k++) {
      const at: Point2 = [a[0] + (b[0] - a[0]) * k / steps, a[1] + (b[1] - a[1]) * k / steps], cell = key(...at);
      const held = cells.get(cell);
      if (held) held.push(at); else cells.set(cell, [at]);
    }
  }
  return ([x, z]) => {
    let near = Infinity;
    for (let i = -2; i <= 2; i++) for (let j = -2; j <= 2; j++)
      for (const at of cells.get(key(x + i * CELL, z + j * CELL)) ?? []) near = Math.min(near, Math.hypot(at[0] - x, at[1] - z));
    return near;
  };
}

const plain = (map: CityMap, b: MapBuilding): boolean =>
  !b.hidden && !b.outline && (b.rings[0]?.length ?? 0) > 2 && !isClassicalMonument(b) && !mapLandmark(map, b);
const covered = (map: CityMap, at: Point2): boolean => map.buildingsNear(...at).some((b) => !b.hidden && !b.outline && inFootprint(at, b.rings));

/** Finds the lamps and the lit shops of a map, some houses at a step. */
export function* ancientNightInSteps(map: CityMap): Generator<void, AncientNight> {
  const kept = nights.get(map);
  if (kept) return kept;
  const lamps: AncientLamp[] = [], shops: LitShop[] = [], cells = new Map<string, Point2[]>(), pompeii = map.city === "pompeii";
  const cell = (v: number): number => Math.floor(v / APART);
  const hang = (lamp: AncientLamp, apart = APART): void => {
    const [x, z] = lamp.at, key = cell(x) + "," + cell(z);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      if (cells.get(cell(x) + i + "," + (cell(z) + j))?.some((o) => Math.hypot(o[0] - x, o[1] - z) < apart)) return;
    cells.set(key, [...cells.get(key) ?? [], lamp.at]);
    lamps.push(lamp);
  };
  const street = streetDistance(map);
  yield;
  // Two fire baskets where a gate, a temple or another great building comes nearest to its street.
  for (const b of map.buildings) {
    const ring = b.rings[0];
    if (!ring || b.hidden || b.outline || !(mapLandmark(map, b) || isClassicalMonument(b))) continue;
    let best: { at: Point2; along: Point2; half: number; distance: number } | undefined;
    ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (length < 1.5) return;
      const n = outwardNormal(a, c, length, b.rings), at: Point2 = [(a[0] + c[0]) / 2 + n[0] * .9, (a[1] + c[1]) / 2 + n[1] * .9], distance = street(at);
      if (distance < (best?.distance ?? Infinity)) best = { at, distance, along: [(c[0] - a[0]) / length, (c[1] - a[1]) / length], half: Math.min(2.4, length * .45) };
    });
    if (best) for (const side of [-1, 1]) {
      const at: Point2 = [best.at[0] + best.along[0] * best.half * side, best.at[1] + best.along[1] * best.half * side];
      if (!covered(map, at) && street(at) > 1.4) hang({ at, kind: "fire-basket", yaw: 0 }, 1.2);
    }
    ring.forEach((a, i) => {
      const c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]), count = Math.floor(length / BASKET_STEP);
      const n = outwardNormal(a, c, length, b.rings);
      for (let k = 0; k < count; k++) {
        const t = (k + .5) / count, at: Point2 = [a[0] + (c[0] - a[0]) * t + n[0] * .9, a[1] + (c[1] - a[1]) * t + n[1] * .9], distance = street(at);
        if (distance > 1.4 && distance < BASKET_NEAR && !covered(map, at)) hang({ at, kind: "fire-basket", yaw: 0 });
      }
    });
  }
  yield;
  // The posts of the map mark the lit places. By a temple or another great building a fire basket stands there.
  const posts = map.furniture.flatMap((item) => item.kind === "lamp" ? [item.at] : []), left: { post: Point2; b: MapBuilding; at: Point2; n: Point2 }[] = [];
  for (const post of posts) {
    let house: { b: MapBuilding; at: Point2; n: Point2; distance: number } | undefined, great = Infinity;
    for (const b of map.buildingsNear(...post, LANDMARK_NEAR)) {
      const ring = b.rings[0], small = plain(map, b);
      if (!ring || b.hidden || b.outline) continue;
      ring.forEach((a, i) => {
        const c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]), { distance, t } = projectOnSegment(post, a, c);
        if (!small) great = Math.min(great, distance);
        else if (length > .8 && distance < (house?.distance ?? HOUSE_NEAR)) {
          const n = outwardNormal(a, c, length, b.rings), u = Math.min(1 - .2 / length, Math.max(.2 / length, t));
          house = { b, n, distance, at: [a[0] + (c[0] - a[0]) * u + n[0] * ARM, a[1] + (c[1] - a[1]) * u + n[1] * ARM] };
        }
      });
    }
    if (great < LANDMARK_NEAR && great < (house?.distance ?? Infinity) + 2) hang({ at: post, kind: "fire-basket", yaw: 0 });
    else if (house) left.push({ post, ...house });
  }
  yield;
  // The lit shops of the streets, with a lamp beside a door here and there.
  let count = 0;
  for (const b of map.buildings) {
    if (++count % 40 === 0) yield;
    if (!plain(map, b)) continue;
    const ring = b.rings[0]!, shell = shellOf(b, b, map.city);
    if (shell.style < FacadeStyle.house || shell.style > FacadeStyle.block || shell.wallFinish && !pompeii) continue;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, c = ring[(i + 1) % ring.length]!, length = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (length < 1.8) continue;
      const n = outwardNormal(a, c, length, b.rings), bay = wallBay(shell.style, length, shell.area);
      const at = (u: number, out: number): Point2 => [a[0] + (c[0] - a[0]) * u / length + n[0] * out, a[1] + (c[1] - a[1]) * u / length + n[1] * out];
      for (let col = 0; (col + 1) * bay < length + .01; col++) {
        if (!litShop(shell.seed, col, shell.style, pompeii)) continue;
        const middle = at((col + .5) * bay, .4);
        const beside = street(middle), over = shell.floor - GROUND_Y - map.groundOffset(...middle);
        if (over < -.3 || over > 1.6 || beside === Infinity || covered(map, at((col + .5) * bay, .8))) continue;
        shops.push({ at: middle, out: n, level: over < .3 && beside < LAMP_NEAR });
        const pier = Math.min(length - .12, (col + 1) * bay);
        if (beside < LAMP_NEAR && !covered(map, at(pier, ARM * 2))) hang({ at: at(pier, ARM), kind: "oil-lamp", yaw: outwardYaw(n), building: b.index });
      }
    }
  }
  // A lit place without a shop near it has a torch on the wall of the house.
  for (const { at, b, n } of left) if (!covered(map, at)) hang({ at, kind: "torch", yaw: outwardYaw(n), building: b.index });
  const night = { lamps, shops };
  nights.set(map, night);
  return night;
}

export function ancientNight(map: CityMap): AncientNight {
  const steps = ancientNightInSteps(map);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

const BRONZE = rgb("#6b5638"), IRON = rgb("#37332f"), TIMBER = rgb("#6a4c33"), CLAY = rgb("#b98261");
const FLAME: Rgb = [0.98, 0.72, -1 - 0.32];
/** How high over the street each light is. */
const LIGHT_Y: Record<AncientLamp["kind"], number> = { "oil-lamp": 1.16, torch: 1.1, "fire-basket": 0.74 };
const MODELS: Record<AncientLamp["kind"], (s: BackdropSink) => void> = {
  // An iron arm out of the wall, a chain, a clay lamp with its flame at the spout. The model's wall lies at z = -ARM.
  "oil-lamp": (s) => {
    const y = LIGHT_Y["oil-lamp"];
    beam(s, [0, y + .2, -ARM], [0, y + .22, .02], .014, IRON);
    beam(s, [0, y + .22, 0], [0, y + .03, 0], .007, IRON);
    post(s, 0, y - .04, 0, .056, .045, CLAY);
    post(s, 0, y + .005, 0, .034, .02, BRONZE);
    post(s, 0, y + .005, .062, .02, .065, FLAME);
  },
  // A pitched staff in an iron ring.
  torch: (s) => {
    const y = LIGHT_Y.torch;
    beam(s, [0, y - .34, -ARM + .02], [0, y - .02, -.03], .026, TIMBER);
    beam(s, [0, y - .2, -ARM], [0, y - .18, -.08], .016, IRON);
    post(s, 0, y - .04, -.03, .034, .05, IRON);
    post(s, 0, y + .01, -.03, .03, .1, FLAME);
  },
  // Three legs under an open iron basket of burning wood.
  "fire-basket": (s) => {
    const y = LIGHT_Y["fire-basket"];
    for (let k = 0; k < 3; k++) {
      const a = k / 3 * 2 * Math.PI, c = Math.cos(a), d = Math.sin(a);
      beam(s, [c * .15, -.05, d * .15], [c * .07, y - .1, d * .07], .02, IRON);
      beam(s, [c * .07, y - .1, d * .07], [c * .12, y + .04, d * .12], .016, IRON);
    }
    post(s, 0, y - .11, 0, .08, .025, IRON);
    block(s, 0, y - .085, 0, .15, .05, .05, TIMBER, .4);
    post(s, 0, y - .04, 0, .055, .13, FLAME);
  },
};

const models = new Map<string, Float32Array>();
function model(kind: AncientLamp["kind"]): Float32Array {
  let made = models.get(kind);
  if (!made) {
    const sink = new BackdropSink(1 << 10);
    MODELS[kind](sink);
    models.set(kind, made = sink.result());
  }
  return made;
}

/** Stands the lamps of a box of the map (left, right, near, far) in its tile. */
export function drawAncientLamps(sink: BackdropSink, map: CityMap, [l, r, n, f]: readonly [number, number, number, number]): void {
  const walk = WALK_Y + (map.hasTerrain ? terrainLayerLift(Layer.sidewalk) : 0);
  for (const { at: [x, z], kind, yaw, building } of ancientNight(map).lamps) {
    if (x < l || x >= r || z < n || z >= f) continue;
    const vertices = model(kind);
    const prop: TileProp = {
      near: vertices, far: vertices, at: [x, walk + map.groundOffset(x, z), z], scale: 1, yaw, look: "detailed", ...(building !== undefined && { building }),
      masonry: { length: 1, riseX: 0, riseZ: 0, heightScale: 1, keepFar: true },
    };
    sink.props.push(prop);
  }
}
