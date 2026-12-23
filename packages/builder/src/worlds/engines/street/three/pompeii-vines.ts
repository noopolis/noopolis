// The vineyards round Pompeii. In the detailed look: rows of vines on stakes near the town, low strips of leaves far off, where a plant is
// less than a pixel. In the other looks: hedges. Attested: vines on stakes, from the root and stake holes of the vineyards dug inside the walls.
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { rotBox } from "./city-backdrop-horizon-features.ts";
import { type BackdropSink, rgb, type Rgb } from "./city-backdrop-sink.ts";

type HeightFn = (x: number, z: number) => number;
const VINE_DARK: Rgb = rgb("#4a6330"), VINE_LIGHT: Rgb = rgb("#66803f"), TIMBER: Rgb = rgb("#6d4d32"), TIMBER_DARK: Rgb = rgb("#4e3622");

export function hash01(seed: number): number {
  const s = Math.sin(seed * 91.37 + 17.13) * 43758.5453;
  return s - Math.floor(s);
}

const HEDGE_DARK: Rgb = rgb("#456630"), HEDGE_LIGHT: Rgb = rgb("#5a7c3d");
/** A planting of vines as one clipped hedge with a stake at each end. */
export function drawVineRow(sink: BackdropSink, _map: CityMap, x: number, z: number, w: number, d: number, h: number, yaw: number, sampleH: HeightFn): void {
  const y = GROUND_Y + sampleH(x, z);
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const shade = ((Math.round(x * 0.2 + z * 0.2) & 1) === 0) ? HEDGE_DARK : HEDGE_LIGHT;
  // Lower vine trellis hedge + slightly narrower sunlit upper canopy crest + timber end stakes.
  rotBox(sink, x, z, y - 0.25, w, d, h * 0.72 + 0.25, yaw, shade, HEDGE_LIGHT);
  rotBox(sink, x, z, y + h * 0.7, w * 0.96, d * 0.62, h * 0.34, yaw, HEDGE_LIGHT, HEDGE_LIGHT);
  for (const end of [-0.48, 0.48] as const) {
    rotBox(sink, x + c * w * end, z + s * w * end, y - 0.25, 0.28, 0.28, h * 1.08 + 0.25, yaw, TIMBER_DARK, TIMBER);
  }
}

/** Vines within this of the town are drawn plant by plant, further off as low strips: world units. */
const VINE_DETAIL = 420 / CITY_UNIT;
const VINE_ROW_GAP = 3 / CITY_UNIT, VINE_STEP = 4.6 / CITY_UNIT;

/** A planting of vines, as wide as a few rows: posts with a crown of leaves each, and strips of leaves from afar. */
export function drawVines(sink: BackdropSink, map: CityMap, x: number, z: number, w: number, d: number, h: number, yaw: number, sampleH: HeightFn): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (along: number, off: number): [number, number] => [x + c * along - s * off, z + s * along + c * off];
  if (!map.outline.some(([px, pz]) => Math.hypot(px - x, pz - z) < VINE_DETAIL)) {
    for (const row of [-1, 0, 1]) {
      const [rx, rz] = at(0, row * VINE_ROW_GAP);
      rotBox(sink, rx, rz, GROUND_Y + sampleH(rx, rz) - 0.25, w * (0.94 + 0.03 * row), 0.42, h * 0.78 + 0.25, yaw, row ? VINE_DARK : VINE_LIGHT, VINE_LIGHT);
    }
    return;
  }
  const count = Math.max(2, Math.round(w / VINE_STEP));
  for (const row of [-0.5, 0.5]) for (let i = 0; i < count; i++) {
    const seed = Math.round(x * 7 + z * 13) + i * 31 + (row > 0 ? 977 : 0), r = hash01(seed), q = hash01(seed + 5);
    const [vx, vz] = at((i - (count - 1) / 2) * (w / count) + (r - 0.5) * 0.3, row * VINE_ROW_GAP + (q - 0.5) * 0.14);
    drawVine(sink, vx, vz, GROUND_Y + sampleH(vx, vz), yaw, r, q);
  }
}

/** One vine on its stake: two crossed boards for the stem and stake, and an uneven crown of leaves tied along the row. */
function drawVine(sink: BackdropSink, x: number, z: number, y: number, yaw: number, r: number, q: number): void {
  const c = Math.cos(yaw), s = Math.sin(yaw), at = (along: number, up: number, off: number): [number, number, number] => [x + c * along - s * off, y + up, z + s * along + c * off];
  const thick = 0.022, top = 0.7 + r * 0.12;
  sink.quad(at(-thick, -0.12, -thick), at(thick, -0.12, thick), at(thick, top, thick), at(-thick, top, -thick), TIMBER);
  sink.quad(at(-thick, -0.12, thick), at(thick, -0.12, -thick), at(thick, top, -thick), at(-thick, top, thick), TIMBER_DARK);
  const low = 0.24 + q * 0.12, mid = 0.46 + r * 0.08, half = 0.5 + q * 0.42, wide = 0.2 + r * 0.12, sway = (q - 0.5) * 0.2;
  const ends = [at(-half, mid - 0.04, sway), at(sway, mid, wide), at(half * (0.7 + r * 0.3), mid + 0.05, -sway), at(-sway, mid + 0.03, -wide)] as const;
  const over = at(sway, top + 0.03, 0), under = at(-sway, low, 0);
  ends.forEach((a, i) => {
    const b = ends[(i + 1) % 4]!, leaf = (i + Math.round(r * 3)) % 2 ? VINE_DARK : VINE_LIGHT;
    sink.triangle(a, over, b, leaf);
    sink.triangle(a, b, under, VINE_DARK);
  });
}
