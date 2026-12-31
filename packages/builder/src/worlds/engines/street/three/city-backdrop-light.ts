// The night light of the Amsterdam map, baked once into a four-channel texture over its ground (map-tiles.ts LightMap):
// each street lamp lays a warm pool round its foot in the first channel, and each red-light window spills red onto
// the street in front of it in the second. The ground, the walls and everything standing in the street sample it by
// their position after dusk. The third and fourth channels mark where the lamp heads and the red windows themselves
// stand, a point each, which the water mirrors (ground-shader.ts), with the lit windows over the quays of a city whose
// canals lie below its streets among the lamp heads.
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { cityById } from "../layout/city-registry.ts";
import { shedFrames, shedLamps } from "../layout/city-map-sheds.ts";
import { boundsRound, FIELD_TEXEL, lampFieldInSteps, LAMP_SPAN, type FieldGround, type LampField, type LampSource, type LightMap, type LitFront } from "../../../shared/three/index.ts";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { cityPalette } from "./city-palettes.ts";
import { litByLamps, withFronts } from "./city-shop-light.ts";
import { splatCityStreetLight, unmappedLamps } from "./city-street-light.ts";
import { sodiumLamp } from "./city-detail-parts.ts";
import { byCaminito } from "./city-caminito.ts";
import { streetDataEnabled, streetTilesIn } from "../layout/city-street-tiles.ts";
import { isSurveyed, surveyedTiles } from "./city-survey.ts";
import { cityStreetscape } from "../layout/city-streetscape.ts";
import { quayEdges } from "./city-quay-walls.ts";
import { doralDrawing } from "./doral-parts.ts";
import { ancientNight, ancientNightInSteps } from "./ancient-night.ts";
import { hasAncientNight } from "./ancient-props.ts";

// Units per texel, maximum texture side (keeps GPU lightmap uploads under ~20 MB on wide maps), and each light's reach/strength.
export const LIGHT_TEXEL = 0.7;
const MAX_LIGHT_DIM = 2624;
const LAMP_REACH = 3.4, LAMP_PEAK = 150, SHED_REACH = 4.2;
const RED_REACH = 1.5, RED_PEAK = 58, RED_OUT = 0.45, RED_STEP = 0.6;
// The lamp heads (the lantern's globe, city-detail-furniture.ts) and the ground-floor red windows
// (facade-shader.ts) over the ground, a red source every so often along a red front, and each source's strength and
// reach: some two and a half texels across, so the texture's filtering keeps its peak wherever it falls on the grid.
export const LAMP_HEAD = 1.5, RED_WINDOW = 0.85;
const RED_SOURCE_STEP = 1.3, LAMP_SOURCE = 255, RED_SOURCE = 170, SOURCE_REACH = 0.8;
// The lit windows of the houses over a quay, which its water mirrors: a source every so often along the quay, some of
// them lit, dimmer and wider than a lamp head, where a house stands within BEHIND of the water.
const WINDOW_STEP = 1.4, WINDOW_SOURCE = 190, WINDOW_REACH = 1.3, WINDOWS_LIT = 0.42, BEHIND = 7;

type Splat = (x: number, z: number, reach: number, peak: number, channel: number) => (readonly [start: number, count: number])[];

// A smooth round splat, added and held at full. Gives the rows of bytes it lies in.
function splatter(data: Uint8Array, width: number, height: number, [l, n]: Point2, texel: number): Splat {
  return (x, z, reach, peak, channel) => {
    const cx = (x - l) / texel, cz = (z - n) / texel, radius = reach / texel, rows: [number, number][] = [];
    const left = Math.max(0, Math.ceil(cx - radius)), right = Math.min(width - 1, Math.floor(cx + radius));
    const bottom = Math.min(height - 1, Math.floor(cz + radius)), radius2 = radius * radius;
    for (let j = Math.max(0, Math.ceil(cz - radius)); j <= bottom && left <= right; j++) {
      const dz2 = (j - cz) ** 2;
      rows.push([(j * width + left) * 4, (right - left + 1) * 4]);
      for (let i = left; i <= right; i++) {
        const d = ((i - cx) ** 2 + dz2) / radius2;
        if (d >= 1) continue;
        const at = (j * width + i) * 4 + channel;
        data[at] = Math.min(255, data[at]! + Math.round(peak * (1 - d) * (1 - d)));
      }
    }
    return rows;
  };
}

/** The baked light of the map's lamps and of the red-light fronts, yielded in small chunks so large maps never stall a frame. */
export function* bakeLightInSteps(map: CityMap, red: ReadonlyMap<number, ReadonlySet<number>>): Generator<void, LightMap> {
  const [l, r, n, f] = map.bounds;
  // The texel is sized for the box the city covered before a district was added, so a late district never coarsens
  // the light of the streets that were already there.
  const [cl, cr, cn, cf] = map.core ?? map.bounds;
  const texel = Math.max(LIGHT_TEXEL, (cr - cl) / (MAX_LIGHT_DIM - 1), (cf - cn) / (MAX_LIGHT_DIM - 1));
  const width = Math.max(1, Math.ceil((r - l) / texel) + 1), height = Math.max(1, Math.ceil((f - n) / texel) + 1);
  const data = new Uint8Array(width * height * 4);
  yield;
  const splatOn = (light: Uint8Array): Splat => splatter(light, width, height, [l, n], texel), splat = splatOn(data);
  let ops = 0;
  const mixedLamps = cityStreetscape(map.city)?.portenoPavement;
  for (const item of map.furniture) {
    if (item.kind !== "lamp") continue;
    const led = mixedLamps && !sodiumLamp(...item.at) && !byCaminito(map, item.at);
    splat(item.at[0], item.at[1], led ? 4.1 : LAMP_REACH, LAMP_PEAK, led ? 1 : 0);
    splat(item.at[0], item.at[1], SOURCE_REACH, LAMP_SOURCE, 2);
    if (++ops % 80 === 0) yield;
  }
  // The lamps hung under the train sheds light their platforms and the trains alongside, wider than a street lamp.
  for (const frame of shedFrames(map)) {
    for (const { at: [x, z] } of shedLamps(map, frame)) {
      splat(x, z, SHED_REACH, LAMP_PEAK, 0);
      if (++ops % 80 === 0) yield;
    }
  }
  if (red.size) yield;
  let redCount = 0;
  const redMode = cityPalette(map.city).signatureRedWindows;
  const spillChannel = redMode ? 1 : 0, sourceChannel = redMode ? 3 : 2;
  const spillPeak = redMode ? RED_PEAK : 75, spillReach = redMode ? RED_REACH : 1.9;
  const spillStep = redMode ? RED_STEP : 1.6, sourceStep = redMode ? RED_SOURCE_STEP : 2.4;
  for (const [index, edges] of red) {
    const ring = map.buildings[index]?.rings[0];
    if (!ring) continue;
    for (const edge of edges) {
      const a = ring[edge], b = ring[(edge + 1) % ring.length];
      if (!a || !b) continue;
      // The outline runs counter-clockwise, so the street lies to the right of each edge.
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1, nx = dz / length, nz = -dx / length;
      const steps = Math.max(1, Math.round(length / spillStep));
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps;
        splat(a[0] + dx * t + nx * RED_OUT, a[1] + dz * t + nz * RED_OUT, spillReach, spillPeak, spillChannel);
      }
      const windows = Math.max(1, Math.round(length / sourceStep));
      for (let k = 0; k < windows; k++) {
        const t = (k + 0.5) / windows;
        splat(a[0] + dx * t, a[1] + dz * t, SOURCE_REACH, RED_SOURCE, sourceChannel);
      }
    }
    if (++redCount % 60 === 0) yield;
  }
  // Florence's signature night light: warm golden-amber monumental grazing and Arno embankment reflections.
  const florence = map.city === "florence";
  if (florence) {
    for (const way of map.ways) {
      if (!way.name || !/^Lungarno\b|Ponte Vecchio|Ponte Santa Trinita|Ponte alla Carraia|Ponte alle Grazie/i.test(way.name)) continue;
      for (let i = 0; i + 1 < way.points.length; i++) {
        const a = way.points[i]!, b = way.points[i + 1]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
        const steps = Math.max(1, Math.round(len / 9));
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
          splat(x, z, LAMP_REACH * 1.15, LAMP_PEAK, 0);
          splat(x, z, SOURCE_REACH, LAMP_SOURCE, 2);
        }
      }
    }
    const monuments = new Set([
      "Cattedrale di Santa Maria del Fiore", "Campanile di Giotto", "Battistero di San Giovanni",
      "Palazzo Vecchio", "Galleria degli Uffizi", "Ponte Vecchio", "Palazzo Pitti",
      "Basilica di Santa Croce", "Basilica di Santa Maria Novella", "Stazione di Santa Maria Novella",
    ]);
    for (const b of map.buildings) {
      if (!b.name || !monuments.has(b.name) || b.partOf !== undefined) continue;
      const ring = b.rings[0] ?? [];
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, c = ring[(i + 1) % ring.length]!, len = Math.hypot(c[0] - a[0], c[1] - a[1]);
        const steps = Math.max(1, Math.round(len / 8));
        for (let k = 0; k < steps; k++) {
          const t = (k + 0.5) / steps, x = a[0] + (c[0] - a[0]) * t, z = a[1] + (c[1] - a[1]) * t;
          splat(x, z, LAMP_REACH * 1.4, 120, 1);
          splat(x, z, SOURCE_REACH, 180, 3);
        }
      }
    }
  }
  // Where the canals lie below the quays, the lit windows of the houses along them shine back from the water.
  let quays = 0;
  for (const [a, b, nx, nz] of quayEdges(map, map.water)) {
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]), steps = Math.max(1, Math.round(length / WINDOW_STEP));
    const mx = (a[0] + b[0]) / 2 - nx * BEHIND / 2, mz = (a[1] + b[1]) / 2 - nz * BEHIND / 2;
    if (map.buildingsNear(mx, mz, BEHIND / 2).length)
      for (let k = 0; k < steps; k++) {
        const t = (k + 0.5) / steps, x = a[0] + (b[0] - a[0]) * t, z = a[1] + (b[1] - a[1]) * t;
        if (lit(x, z) < WINDOWS_LIT) splat(x, z, WINDOW_REACH, WINDOW_SOURCE, 2);
      }
    if (++quays % 200 === 0) yield;
  }
  doralDrawing(map.city)?.nightGlows((x, z, reach, peak) => {
    splat(x, z, reach, peak, 0);
    splat(x, z, SOURCE_REACH * 1.4, LAMP_SOURCE, 2);
  });
  const nightCfg = (() => {
    try { return cityById(map.city).definition.night; } catch { return undefined; }
  })();
  if (nightCfg?.streetLight) yield* splatCityStreetLight(map, nightCfg.streetLight, splat);
  // Texel i holds the light at l + i texels, so the texture's edge lies half a texel further out.
  const half = texel / 2;
  const accent: readonly [number, number, number] | undefined = nightCfg?.accent
    ?? (florence ? [0.95, 0.68, 0.22]
      : map.city === "paris" ? [0.95, 0.68, 0.30]
      : map.city === "berlin" ? [1.0, 0.80, 0.44]
      // De Wallen's tubes are a plain deep red, not pink: the spill on the paving reads red.
      : map.city === "amsterdam" ? [0.95, 0.1, 0.09] : undefined);
  if (hasAncientNight(map.city)) {
    yield* ancientNightInSteps(map);
    const light: LightMap = {
      width, height, data, frame: [l - half, n - half, width * texel, height * texel], floor: GROUND_Y, sources: [LAMP_HEAD, RED_WINDOW],
      lamps: ancientSource(map, () => light, [l, n], texel),
    };
    return light;
  }
  return {
    width, height, data, frame: [l - half, n - half, width * texel, height * texel], floor: GROUND_Y,
    sources: [mixedLamps ? 3.035 : LAMP_HEAD, RED_WINDOW],
    ...(accent && { accent }),
    ...(litByLamps(map.city) && { lamp: LAMP_COLOR[map.city] ?? LAMP_COLOR["other"]!, lamps: lampSource(map, splatOn) }),
  };
}

// The light of the lamps of a city on its pale paving, as street photographs at night show it.
const LAMP_COLOR: Record<string, readonly [number, number, number]> = {
  berlin: [1, 0.82, 0.55], amsterdam: [1, 0.80, 0.58], paris: [1, 0.80, 0.52], "new-york": [1, 0.86, 0.66], tokyo: [1, 0.93, 0.82], other: [1, 0.81, 0.54],
};

interface LateLamps { readonly lamps: readonly Point2[]; readonly instead?: (lamp: Point2) => boolean }

// The lamps that come with the tiles near the eye: a street tile adds its own, a surveyed one draws them in place of the map's.
function* lateLamps(city: string, seen: Set<string>): Generator<LateLamps> {
  for (const [key, { furniture }] of streetTilesIn(city)) {
    if (seen.has(key)) continue;
    seen.add(key);
    yield { lamps: furniture.filter(({ kind }) => kind === "street-lamp").map(({ at }) => at) };
  }
  for (const [key, { corner: [l, n], size, objects }] of surveyedTiles(city)) {
    if (seen.has(key)) continue;
    seen.add(key);
    yield { lamps: objects.filter(({ kind }) => kind.startsWith("lamp-") && kind !== "lamp-wall").map(({ at }) => at),
      instead: ([x, z]) => x >= l && x < l + size && z >= n && z < n + size };
  }
}

/** A map's street lamps: those it holds, and those of its tiles as they load. */
function lampSource(map: CityMap, splatOn: (light: Uint8Array) => Splat): LampSource {
  const own = map.furniture.flatMap((item) => item.kind === "lamp" ? [item.at] : []);
  doralDrawing(map.city)?.nightGlows((x, z) => own.push([x, z]));
  const seen = new Set<string>(), ground = fieldGround(map);
  let standing: readonly Point2[] = own, late: Point2[] = [], lit: readonly LitFront[] = [];
  return {
    all() {
      seen.clear(); standing = own; late = [];
      return withFronts(map, function* (fronts) {
        lit = fronts;
        return yield* lampField(map, map.bounds, standing = [...own, ...yield* unmappedLamps(map, own)], ground, fronts);
      });
    },
    // Lamps come in later only with the tiles of a surveyed city.
    fixed: () => !streetDataEnabled(map.city) && !isSurveyed(map.city),
    more() {
      for (const { lamps, instead } of lateLamps(map.city, seen)) {
        const gone = new Set(instead ? own.filter(instead) : []);
        if (!lamps.length && !gone.size) continue;
        late.push(...lamps);
        standing = [...standing.filter((lamp) => !gone.has(lamp)), ...lamps];
        const box = boundsRound(map.bounds, [...lamps, ...gone]), [l, r, n, f] = box;
        const near = (a: Point2, b: Point2): boolean => Math.max(a[0], b[0]) > l - LAMP_SPAN && Math.min(a[0], b[0]) < r + LAMP_SPAN
          && Math.max(a[1], b[1]) > n - LAMP_SPAN && Math.min(a[1], b[1]) < f + LAMP_SPAN;
        return lampField(map, box, standing.filter((lamp) => near(lamp, lamp)), ground, lit.filter(([a, b]) => near(a, b)));
      }
      return undefined;
    },
    later: () => late,
    lay: (light, lamps) => {
      const splat = splatOn(light);
      return lamps.flatMap(([x, z]) => [...splat(x, z, LAMP_REACH, LAMP_PEAK, 0), ...splat(x, z, SOURCE_REACH, LAMP_SOURCE, 2)]);
    },
  };
}

/** The field of some street lamps, no light passing through the map's houses. */
function lampField(map: CityMap, bounds: CityMap["bounds"], lamps: readonly Point2[], ground?: FieldGround, fronts?: readonly LitFront[]): Generator<void, LampField> {
  return lampFieldInSteps(bounds, lamps, ([x, z], reach) => map.buildingsNear(x, z, reach).flatMap((house) => {
    if (house.hidden || !house.rings[0]) return [];
    const walls = house.rings.flatMap((ring) => ring.map((a, i): readonly [Point2, Point2] => [a, ring[(i + 1) % ring.length]!]));
    // A lamp under a roof (an arcade, a gate) shines out of the side it stands at, not through the rooms behind it.
    const away = ([a, b]: readonly [Point2, Point2]): number => projectOnSegment([x, z], a, b).distance;
    const open = inFootprint([x, z], house.rings) ? walls.reduce((near, wall) => away(wall) < away(near) ? wall : near) : undefined;
    // Its other walls stand nearer to it here, so that what the field lays behind a wall ends inside the house.
    const inward = ([px, pz]: Point2): Point2 => [x + (px - x) * 0.35, z + (pz - z) * 0.35];
    const shut = open ? walls.filter((wall) => wall !== open).map(([a, b]): readonly [Point2, Point2] => [inward(a), inward(b)]) : walls;
    return shut.filter(([a, b]) => Math.max(a[0], b[0]) > x - reach && Math.min(a[0], b[0]) < x + reach
      && Math.max(a[1], b[1]) > z - reach && Math.min(a[1], b[1]) < z + reach);
  }), ground, fronts);
}

/** What a map's field knows of the ground: its hills, or the roofs of its stations. */
function fieldGround(map: CityMap): FieldGround {
  if (map.hasTerrain) return { hills: { rise: Math.max(1, map.maxGroundOffset), at: map.groundOffset } };
  const roofs = shedFrames(map).map(({ building }) => building);
  // One texel of eaves: a vault stands with its feet on the outline, where the grid would tell roof and sky by turns.
  const m = FIELD_TEXEL, about: readonly Point2[] = [[0, 0], [m, m], [m, -m], [-m, m], [-m, -m]];
  return { roofed: (x, z) => roofs.some(({ box: [l, r, n, f], rings }) => x >= l - m && x <= r + m && z >= n - m && z <= f + m
    && about.some(([dx, dz]) => inFootprint([x + dx, z + dz], rings))) };
}

// The light of a lit shop on the street before it: warm, wide and low.
const SHOP_REACH = 2, SHOP_PEAK = 70, SHOP_LIGHT: readonly [number, number, number] = [1, 0.56, 0.2];

/** The oil lamps, torches and fire baskets of Rome and Pompeii, with a baked light of their own that knows the hills. */
function ancientSource(map: CityMap, plain: () => LightMap, corner: Point2, texel: number): LampSource {
  const { lamps, shops } = ancientNight(map), hills = { rise: Math.max(1, map.maxGroundOffset), at: map.groundOffset, old: true };
  return {
    all: () => lampField(map, map.bounds, lamps.map(({ at }) => at), { hills }),
    more: () => undefined,
    later: () => [],
    lay: () => [],
    *light() {
      const { width, height, ...rest } = plain(), data = new Uint8Array(width * height * 4);
      yield;
      const splat = splatter(data, width, height, corner, texel);
      // The height of the ground goes a little past the light, so the filter never blends it with none.
      const ground = ([x, z]: Point2, reach: number): void => {
        const cx = (x - corner[0]) / texel, cz = (z - corner[1]) / texel, radius = Math.ceil(reach / texel) + 1;
        for (let j = Math.max(0, Math.floor(cz) - radius); j <= Math.min(height - 1, cz + radius); j++)
          for (let i = Math.max(0, Math.floor(cx) - radius); i <= Math.min(width - 1, cx + radius); i++) {
            const at = (j * width + i) * 4 + 3;
            data[at] ||= Math.round(255 / hills.rise * hills.at(corner[0] + i * texel, corner[1] + j * texel));
          }
      };
      let count = 0;
      for (const { at } of lamps) {
        splat(...at, LAMP_REACH, LAMP_PEAK, 0);
        splat(...at, SOURCE_REACH, LAMP_SOURCE, 2);
        ground(at, LAMP_REACH);
        if (++count % 8 === 0) yield;
      }
      for (const { at } of shops) {
        splat(...at, SHOP_REACH, SHOP_PEAK, 1);
        ground(at, SHOP_REACH);
        if (++count % 8 === 0) yield;
      }
      return { ...rest, width, height, data, accent: SHOP_LIGHT, rise: hills.rise };
    },
  };
}

// A steady fraction in [0, 1) for a point, the same every bake.
function lit(x: number, z: number): number {
  const h = Math.sin(Math.round(x * 8) * 12.9898 + Math.round(z * 8) * 78.233) * 43758.5453;
  return h - Math.floor(h);
}

/** The baked light of the map's lamps and of the red-light fronts (building index to outline edge indices). */
export function bakeLight(map: CityMap, red: ReadonlyMap<number, ReadonlySet<number>>): LightMap {
  const steps = bakeLightInSteps(map, red);
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}
