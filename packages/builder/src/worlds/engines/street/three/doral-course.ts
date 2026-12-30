import { citySolids, type Point2 } from "../../../shared/layout/index.ts";
import { Surface, surfaceOf } from "../../../shared/three/index.ts";
import type { MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { rgb, type BackdropSink, type GroundSink, type Point3 } from "./city-backdrop-sink.ts";
import { appendFaces } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";

const u = (m: number): number => m / CITY_UNIT;
const clay = rgb("#c8b996"), shadow = rgb("#937d55"), grass = rgb("#647540");
const gravel = surfaceOf(Surface.gravel);

// The raked bed sits below a rounded cut in the turf. Follow each edge, including
// the re-entrant curves of the lobes, instead of scaling about a centre.
export function sandTrap(ground: GroundSink, cover: MapCover): void {
  const bed = GROUND_Y + .011;
  ground.polygon(Layer.cover, cover.rings, bed, clay, gravel);
  for (const [k, ring] of cover.rings.entries()) {
    const area = ring.reduce((sum, [x, z], i) => {
      const [a, b] = ring[(i + 1) % ring.length]!;
      return sum + x * b - a * z;
    }, 0);
    const sign = (area > 0) === (k === 0) ? 1 : -1;
    const edge = (a: Point2, b: Point2): Point2 => {
      const dx = b[0] - a[0], dz = b[1] - a[1], f = sign / (Math.hypot(dx, dz) || 1);
      return [-dz * f, dx * f];
    };
    const rim = ring.map((point, i) => {
      const [a, b] = edge(ring.at(i - 1)!, point), [c, d] = edge(point, ring[(i + 1) % ring.length]!);
      const f = 1 / Math.max(1 + a * c + b * d, .72);
      const at = (offset: number, rise: number): Point3 =>
        [point[0] + u(offset * f * (a + c)), bed + u(rise), point[1] + u(offset * f * (b + d))];
      return [at(-.52, -.026), at(-.08, .16), at(.06, .14), at(.48, .002)] as const;
    });
    for (const [i, a] of rim.entries()) {
      const b = rim.at(i - 1)!;
      ground.quad(Layer.cover, a[0], b[0], b[1], a[1], grass, surfaceOf(Surface.grass));
      ground.quad(Layer.cover, a[1], b[1], b[2], a[2], grass, surfaceOf(Surface.grass));
      ground.quad(Layer.cover, a[2], b[2], b[3], a[3], shadow, gravel);
    }
  }
}

export const COURT_CENTER = [-217.1, 66.45] as const;
export const COURT_Y = GROUND_Y + .042;

export function courtSurround(sink: BackdropSink, ground: GroundSink): void {
  const [x, z] = COURT_CENTER, y = COURT_Y, a = u(21.3), b = u(39.1);
  ground.quad(Layer.cover, [x - a, y, z - b], [x + a, y, z - b], [x + a, y, z + b], [x - a, y, z + b],
    rgb("#476451"), surfaceOf(Surface.paint));
  const m = citySolids(), wire = "#34423c";
  for (const side of [-1, 1]) for (const end of [true, false]) {
    const length = end ? 2 * a : 2 * b;
    const bays = Math.ceil(length / u(3.2)), pitch = length / bays;
    const rail = (t: number, h: number, span: number, rise: number, depth: number, color: string) =>
      m.box(x + (end ? t : side * a), y + u(h), z + (end ? side * b : t),
        end ? span : u(depth), u(rise), end ? u(depth) : span, color);
    const height = end ? 2.9 : 2.05;
    for (let i = 0; i <= bays; i++) {
      const t = i * pitch - length / 2;
      if (!end && i === Math.floor(bays / 2)) continue; // Side gates
      if (end || (i > 0 && i < bays)) rail(t, 0, u(.064), height, .064, wire);
    }
    const gap = end ? 0 : pitch * 2;
    const segment = (h: number, rise: number, depth: number, color: string) => {
      if (end) rail(0, h, length, rise, depth, color);
      else for (const half of [-1, 1]) rail(half * (length + gap) / 4, h, (length - gap) / 2, rise, depth, color);
    };
    segment(-.1, .20, .22, "#b0a896");
    segment(height - .045, .045, .045, wire);
    for (let i = 1; i < height / .16; i++) segment(i * .16, .009, .009, wire);
  }
  appendFaces(sink, m.faces);
}
