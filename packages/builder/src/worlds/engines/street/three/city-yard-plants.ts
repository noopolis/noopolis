// The hedges and bushes of the yards in the Detailed look, drawn among the trees with their leaves and their light: leaf
// planes (tree-crown-chunks.ts) over a leafy core, so that no gap shows a dark inside and no leaf is larger than a leaf.
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { seeded, treeColor, treeId } from "../layout/city-tree-plan.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import type { CityYards, YardShrub } from "../layout/city-map-yards.ts";
import { yardsOf } from "../layout/city-yards-detailed.ts";
import { clearOfWalls } from "../layout/city-yards-walls.ts";
import { TREE_FAR, trafficInstanceFloats, type TreeCell, type TreeSource } from "../../../shared/three/index.ts";
import { treeInstance } from "./city-tree-field.ts";

type Point = readonly [x: number, y: number, z: number];
type Rgb = readonly [r: number, g: number, b: number];
type Model = "hedge" | `bush${"" | "-2"}-${0 | 1 | 2 | 3}`;

// Every model is 1 high. A hedge piece is this long and deep; a bush is 1 wide.
const HEDGE_LONG = 0.65, HEDGE_DEEP = 0.34;
// The leaf in metres. A model has as many leaves as a plant of its size needs: a hedge of 2.2 m, a bush up to 0.9 m, 1.4 m
// and 2.4 m wide, and a tall shrub, whose leaves are larger.
const LEAF = 0.05, HEDGE_M = 2.2, BUSH_M = [0.75, 1.15, 1.8, 3] as const;
// Pixels a unit must span for the near models and for any: a bush is smaller than a hedge.
const CELL = 24, OWN = [34, 5] as const, OWN_BUSH = [52, 9] as const;
const CORE = 0.32;
// Evergreen leaves are old and dark in winter.
const WINTER = 0.5;
// A bush stands within this of a wall, a fence or a hedge, in units, or in a group that touches.
const BORDER = 0.4, GROUP = 3;

class Leaves {
  readonly out: number[] = [];
  private planes = 0;
  private readonly metres: number;
  private readonly random: () => number;
  constructor(metres: number, random: () => number) { this.metres = metres; this.random = random; }

  /** A plane of leaves `wide` and `high` around `at` that looks along `front`, tilted by up to `tilt`. */
  plane(at: Point, front: Point, wide: number, high: number, tilt: number, deep = 1): void {
    const r = this.random, [fx, fy, fz] = unit([front[0] + (r() - 0.5) * tilt, front[1] + (r() - 0.5) * tilt, front[2] + (r() - 0.5) * tilt]);
    const side = Math.abs(fy) > 0.9 ? unit([1, 0, -fx / (fz || 1e-3)]) : unit([fz, 0, -fx]);
    const up: Point = [fy * side[2] - fz * side[1], fz * side[0] - fx * side[2], fx * side[1] - fy * side[0]];
    // The leaves near the ground stand in the shade of those above them, and those further in in the shade of the outer ones.
    const shade = (0.42 + 0.6 * Math.min(1, at[1] / 0.8)) * (0.78 + 0.34 * r()) * deep;
    const n = Math.min(15, Math.max(3, Math.round(Math.max(wide, high) * this.metres / LEAF))), seed = -16 * (2 + Math.floor(r() * 20) * 3 + (this.planes++ % 2 ? 1 : 2));
    // The shadow pass takes the planes whose number divides by three (tree-material.ts): every second one here.
    const corner = (u: number, v: number): number[] => {
      const a = (u - 0.5) * wide, b = (v - 0.5) * high;
      return [at[0] + side[0] * a + up[0] * b, at[1] + side[1] * a + up[1] * b, at[2] + side[2] * a + up[2] * b,
        -shade, seed + n * Math.min(0.999, Math.max(0.001, u)), 2 + 16 * n + n * Math.min(0.999, v)];
    };
    const [a, b, c, d] = [corner(0, 0), corner(1, 0), corner(1, 1), corner(0, 1)];
    this.out.push(...a, ...b, ...c, ...a, ...c, ...d);
  }

  /** A closed face of the core. */
  face(...corners: readonly Point[]): void {
    for (let i = 1; i + 1 < corners.length; i++) for (const p of [corners[0]!, corners[i]!, corners[i + 1]!]) this.out.push(...p, -CORE, 0, 1);
  }

  /** Dark leaves flat on the ground, thinner toward the edge: the contact of the plant with the lawn. */
  litter(): void {
    for (const [x, z] of [[0, 0], [0.27, 0.2], [-0.27, 0.22], [0.2, -0.28], [-0.24, -0.24]] as const) this.plane([x, 0.012, z], [0, 1, 0], 0.48, 0.48, 0, 0.3);
  }

  /** A stem of three sides in the bark of the plant. */
  stem(from: Point, to: Point, thick: number): void {
    const at = (p: Point, i: number, k: number): number[] => [p[0] + Math.cos(i * 2.0944) * thick * k, p[1], p[2] + Math.sin(i * 2.0944) * thick * k, 1, -0.7, 0];
    for (let i = 0; i < 3; i++) this.out.push(...at(from, i, 1), ...at(from, i + 1, 1), ...at(to, i, 0.5), ...at(from, i + 1, 1), ...at(to, i + 1, 0.5), ...at(to, i, 0.5));
  }
}

const unit = ([x, y, z]: Point): Point => { const n = Math.hypot(x, y, z) || 1; return [x / n, y / n, z / n]; };

function hedge(s: Leaves, near: boolean): void {
  const x = HEDGE_LONG / 2, z = HEDGE_DEEP * 0.36, top = 0.92, deep = HEDGE_DEEP / 2;
  for (const m of [1, -1]) {
    s.face([-x * m, 0, z * m], [x * m, 0, z * m], [x * m, top, z * m], [-x * m, top, z * m]);
    s.face([x * m, 0, z], [x * m, 0, -z], [x * m, top, -z], [x * m, top, z]);
  }
  s.face([-x, top, z], [x, top, z], [x, top, -z], [-x, top, -z]);
  const [across, rows, wide, high] = near ? [3, 4, 0.33, 0.36] : [1, 2, 0.78, 0.6];
  for (const m of [1, -1]) for (let j = 0; j < rows; j++) for (let i = 0; i < across; i++)
    s.plane([((i + 0.5) / across - 0.5) * HEDGE_LONG, 0.02 + high / 2 + j / Math.max(1, rows - 1) * (0.95 - high), deep * m * (near && (i + j) % 2 ? 0.86 : 1)], [0, 0.12, m], wide, high, near ? 0.45 : 0);
  for (let i = 0; i < across; i++) s.plane([((i + 0.5) / across - 0.5) * HEDGE_LONG, 0.955, 0], [0, 1, 0], near ? 0.34 : 0.78, HEDGE_DEEP * 1.12, near ? 0.3 : 0);
  if (near) for (const m of [1, -1]) for (const y of [0.25, 0.7]) s.plane([x * m, y, 0], [m, 0, 0], HEDGE_DEEP, 0.55, 0.3);
}

/** One bulge of a bush: its middle, its half width and its half height, all in heights of the plant. */
type Bulge = readonly [x: number, y: number, z: number, wide: number, high: number];

/** A bush is four or five uneven bulges that stand in the grass, widest below its half, as rhododendron, laurel and
 *  hydrangea grow. Its stems leave the soil at one spot, and old leaves and shade darken the ground around them. */
function bush(s: Leaves, near: boolean, seed: number, tall: boolean): void {
  const r = seeded(seed), start = r() * 6.28, count = tall ? 5 : 4, bulges: Bulge[] = [[0.03, tall ? 0.62 : 0.56, -0.02, 0.27, tall ? 0.36 : 0.42]];
  for (let i = 1; i < count; i++) {
    const u = start + (i + 0.35 * r()) / (count - 1) * 6.28, wide = 0.2 + 0.09 * r(), high = 0.24 + 0.17 * ((i * 2) % 3) / 2 + 0.05 * r(), out = 0.27 + 0.07 * r();
    bulges.push([Math.cos(u) * out, high * 0.72, Math.sin(u) * out, wide, high]);
  }
  for (const [x, y, z, wide, high] of bulges) {
    // The dark inside: a spindle in each bulge, closed at the top and open where it stands in the ground.
    const w = wide * 0.46, top: Point = [x, y + high * 0.22, z], sides = near ? 4 : 3, foot = (j: number, k: number, h: number): Point => {
      const u = j / sides * 6.2832 + x * 9;
      return [x + Math.cos(u) * w * k, h, z + Math.sin(u) * w * k];
    };
    for (let j = 0; j < sides; j++) {
      s.face(foot(j + 1, 1, y), foot(j, 1, y), top);
      s.face(foot(j, 0.9, -0.03), foot(j, 1, y), foot(j + 1, 1, y), foot(j + 1, 0.9, -0.03));
    }
  }
  const within = ([x, y, z]: Point, but: Bulge): boolean => bulges.some((b) => b !== but && Math.hypot((x - b[0]) / b[3], (y - b[1]) / b[4], (z - b[2]) / b[3]) < 0.72);
  const each = near ? tall ? 11 : 9 : 3, size = near ? tall ? 0.3 : 0.36 : 0.56;
  for (const bulge of bulges) {
    const [x, y, z, wide, high] = bulge;
    for (let i = 0; i < each; i++) {
      const up = 0.98 - 1.85 * (i + 0.5) / each, u = i * 2.39996 + r() * 0.7 + x * 7, flat = Math.sqrt(1 - up * up), out = 0.68 + r() * 0.3;
      const at: Point = [x + Math.cos(u) * flat * wide * out, Math.max(size * 0.3, y + up * high * out), z + Math.sin(u) * flat * wide * out];
      if (!within(at, bulge)) {
        // Two planes lie along the bulge and the third stands out of it: shoots that break the edge.
        const shoot = i % 3 === 1, front: Point = shoot ? [-Math.sin(u), 0.3, Math.cos(u)] : [Math.cos(u) * flat, up * 0.8 + 0.25, Math.sin(u) * flat];
        s.plane(at, front, size * (0.95 + 0.3 * r()), size * 1.05, near ? 0.9 : 0.4, 0.55 + 1.5 * (out - 0.68));
      }
    }
  }
  // The lowest leaves hang into the grass all around.
  const low = near ? 7 : 3;
  for (let i = 0; i < low; i++) {
    const u = start + i / low * 6.2832, reach = Math.max(...bulges.map(([x, , z, wide]) => x * Math.cos(u) + z * Math.sin(u) + wide * 0.86));
    s.plane([Math.cos(u) * reach, size * 0.36, Math.sin(u) * reach], [Math.cos(u), 0.35, Math.sin(u)], size * (near ? 1.15 : 1.5), size, near ? 0.35 : 0, 0.75);
  }
  if (near) s.litter();
  if (near) for (const [x, y, z] of bulges) s.stem([x * 0.12, -0.02, z * 0.12], [x * 1.1, y, z * 1.1], tall ? 0.016 : 0.012);
}

const built = new Map<string, Float32Array>();
/** A plant 1 high, six floats a corner like a near tree (city-tree-models.ts). */
export function yardPlantModel(model: Model, near: boolean): Float32Array {
  const key = model + near;
  let mesh = built.get(key);
  if (!mesh) {
    const s = new Leaves(model === "hedge" ? HEDGE_M : BUSH_M[Number(model.at(-1)) as 0 | 1 | 2 | 3], seeded(model.length * 7 + 5));
    if (model === "hedge") hedge(s, near);
    else bush(s, near, model.length, model.endsWith("3"));
    built.set(key, (mesh = Float32Array.from(s.out)));
  }
  return mesh;
}

interface Plant { model: Model; x: number; z: number; height: number; wide: number; turn: number; summer: Rgb; winter: Rgb }

// Yew, laurel, box, privet and hydrangea; and a hornbeam or beech hedge, which holds its brown leaves through the winter.
const GREENS = ["#2f4a22", "#3d5a29", "#4a6630", "#2a4024", "#5f7038", "#3b5638", "#6b7a3e"].map(treeColor), HEDGE_GREEN = ["#3f5c2c", "#48662f"].map(treeColor);
const BEECH = ["#567334", "#5f7c38"].map(treeColor), BEECH_WINTER = treeColor("#80603f");
// Lilac, hazel and elder are a lighter, warmer green than the clipped evergreens.
const TALL_GREENS = ["#4a6630", "#5f7038", "#6b7a3e", "#567334"].map(treeColor);
const inked = (ink: Rgb, k: number): Rgb => [ink[0] * k, ink[1] * k, ink[2] * k];

function* along(points: readonly Point2[], piece: number): Generator<{ x: number; z: number; turn: number; long: number }> {
  const at = [0];
  for (let i = 1; i < points.length; i++) at.push(at[i - 1]! + Math.hypot(points[i]![0] - points[i - 1]![0], points[i]![1] - points[i - 1]![1]));
  const total = at.at(-1)!, n = Math.max(1, Math.round(total / piece));
  const spot = (s: number): Point2 => {
    const i = Math.max(1, at.findIndex((d) => d >= s - 1e-9)), a = points[i - 1]!, b = points[i]!, t = (s - at[i - 1]!) / (at[i]! - at[i - 1]! || 1);
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  };
  for (let k = 0; k < n; k++) {
    const a = spot(total * k / n), b = spot(total * (k + 1) / n);
    yield { x: (a[0] + b[0]) / 2, z: (a[1] + b[1]) / 2, turn: Math.atan2(b[1] - a[1], b[0] - a[0]), long: Math.hypot(b[0] - a[0], b[1] - a[1]) };
  }
}

/** Bushes stand in the borders and in beds: the middle of a yard stays free of a lone one. */
function planted(map: CityMap, { dividers, shrubs }: CityYards, { at, radius }: YardShrub): boolean {
  const [x, z] = at, reach = radius + BORDER;
  if (clearOfWalls(map, x, z, reach) < reach) return true;
  if (dividers.some(({ box, points }) => x > box[0] - reach && x < box[1] + reach && z > box[2] - reach && z < box[3] + reach
    && points.some((p, i) => i > 0 && projectOnSegment(at, points[i - 1]!, p).distance < reach))) return true;
  return shrubs.filter((other) => Math.hypot(other.at[0] - x, other.at[1] - z) < (other.radius + radius) * 1.25).length >= GROUP;
}

function plantsOf(map: CityMap): Plant[] {
  const yards = yardsOf(map), plants: Plant[] = [];
  for (const { kind, points, height } of yards?.dividers ?? []) {
    if (kind !== "hedge-deciduous" && kind !== "hedge-evergreen") continue;
    const id = treeId(...points[0]!), tint = 0.92 + seeded(id)() * 0.16, green = kind === "hedge-evergreen";
    const summer = inked((green ? HEDGE_GREEN : BEECH)[id % 2]!, tint), winter = green ? inked(summer, WINTER) : inked(BEECH_WINTER, tint);
    let k = 0;
    for (const { x, z, turn, long } of along(points, HEDGE_LONG * height)) {
      const high = height * (0.95 + 0.05 * Math.sin(k * 2.1));
      plants.push({ model: "hedge", x, z, height: high, wide: Math.max(0.7, long / HEDGE_LONG / high * 1.02), turn: turn + (k++ % 2 ? Math.PI : 0), summer, winter });
    }
  }
  return [...plants, ...bushesOf((yards?.shrubs ?? []).filter((shrub) => planted(map, yards!, shrub)))].filter(({ x, z }) => clearOfWalls(map, x, z) > 0);
}

const bushesOf = (shrubs: readonly YardShrub[]): Plant[] => shrubs.map(({ at: [x, z], radius, height }) => {
  const id = treeId(x, z), r = seeded(id);
  const high = Math.max(height, radius) * (1.05 + 0.3 * r()), wide = Math.max(0.7, Math.min(1.7, radius * 2 / high));
  const metres = high * Math.max(1, wide) * CITY_UNIT, size = metres < 0.9 ? 0 : metres < 1.4 ? 1 : metres < 2.4 ? 2 : 3;
  const greens = size === 3 ? TALL_GREENS : GREENS, summer = inked(greens[id % greens.length]!, 0.9 + r() * 0.2);
  return { model: `bush${id % 2 || size === 0 || size === 3 ? "" : "-2"}-${size}`, x, z, height: high, wide, turn: r() * 6.28, summer, winter: inked(summer, WINTER) };
});

/** The hedges and bushes of the city's file as a field beside the trees, or null where it has none. */
export const cityYardPlants = (map: CityMap): TreeSource | null => plantField(map, plantsOf(map));

/** The bushes of the street tile at `corner`: their places are known to stand free. Those that stand `under` a crown have
 *  their own cells, which a view from high above leaves out. */
export const yardBushes = (map: CityMap, shrubs: readonly YardShrub[], corner: Point2, under: (at: Point2) => boolean): TreeSource | null =>
  plantField(map, bushesOf(shrubs), OWN_BUSH, corner, ({ x, z }) => under([x, z]));

function plantField(map: CityMap, plants: readonly Plant[], own: TreeCell["own"] = OWN, [left, near]: Point2 = [0, 0], under: (p: Plant) => boolean = () => false): TreeSource | null {
  if (!plants.length) return null;
  const byCell = new Map<string, number[]>();
  plants.forEach((plant, i) => {
    const key = Math.floor((plant.x - left) / CELL) + "," + Math.floor((plant.z - near) / CELL) + (under(plant) ? "u" : ""), list = byCell.get(key);
    if (list) list.push(i);
    else byCell.set(key, [i]);
  });
  const ground = (p: Plant): number => GROUND_Y + (map.hasTerrain ? map.groundOffset(p.x, p.z) : 0);
  const cells = [...byCell].map(([key, trees]): TreeCell => {
    const some = trees.map((i) => plants[i]!), reach = 1.2, xs = some.map((p) => p.x), zs = some.map((p) => p.z);
    return { box: [Math.min(...xs) - reach, Math.max(...xs) + reach, Math.min(...zs) - reach, Math.max(...zs) + reach], trees, own, ...(key.endsWith("u") && { underCrowns: true }),
      floor: Math.min(...some.map(ground)), ceiling: Math.max(...some.map((p) => ground(p) + p.height * 1.1)) };
  });
  let day = NaN, instances: Float32Array;
  return {
    cells, count: plants.length, stride: trafficInstanceFloats,
    model: (plant, lod) => {
      const { model } = plants[plant]!, near = lod !== TREE_FAR;
      // Far off a leaf is under a pixel: two bushes do for all sizes, and each model less is a draw less in each pass.
      return yardPlantModel(near || model === "hedge" ? model : model.endsWith("3") ? "bush-3" : "bush-1", near);
    },
    instances(on) {
      if (on === day) return instances;
      day = on;
      instances = new Float32Array(plants.length * trafficInstanceFloats);
      plants.forEach((p, i) => {
        const at = i * trafficInstanceFloats, leaf = on < 80 || on > 330 ? p.winter : p.summer;
        // The leaf and the light of a tree (city-tree-field.ts), as wide as it is and without a bare trunk.
        treeInstance({ id: 0, kind: "elm", variant: 0, x: p.x, y: ground(p), z: p.z, height: p.height, width: p.wide * (p.model === "hedge" ? HEDGE_DEEP * 1.6 : 1), trunk: 0.1,
          turn: [Math.cos(p.turn), Math.sin(p.turn)], lean: [0, 0], tint: [1, 1, 1], phase: 0, tone: 0, density: 1, south: false }, on, instances, at);
        instances.set([...leaf, instances[at + 10]!, p.wide, 1, 0], at + 7);
        instances[at + 24] = 1;
      });
      return instances;
    },
  };
}
