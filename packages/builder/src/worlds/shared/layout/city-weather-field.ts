import { alongHeading, cellProfile, rainLevel, weatherAt, type WeatherReading, type WeatherSpot } from "@noopolis/model";
import { clamp, smooth } from "./city-weather-geometry.ts";
import type { LandMask } from "./city-weather-shadow.ts";

// The weather over the cloud domain on a coarse grid, eased toward each new reading: how much cloud, rain, deck
// (stratiform share), shower tower and wet ground each place has. The GPU reads it as two textures (clouds, their
// shadows, the rain veil and wet darkening); rain streaks and puddles sample it. A reading without a front or cells
// gives the same values everywhere.
export interface WeatherTexels {
  size: number;
  // Four bytes a texel, row by row from the domain's back left corner: cover, rain, deck share, tower.
  air: Uint8Array;
  // Two bytes a texel: wet ground, and land under the sky (clouds thin out past the map's edge).
  wet: Uint8Array;
  revision: number;
}

export interface WeatherMap extends WeatherTexels {
  // Most rain and wet ground anywhere on the map, mean rain and cover.
  maxRain: number;
  meanRain: number;
  maxWet: number;
  meanCover: number;
  // Rain level and wet ground at a world point, 0 to 1.
  rainAt(x: number, z: number): number;
  wetAt(x: number, z: number): number;
  // Moves the clouds a share `k` of the way to a reading (1 lands on it), rain and wet ground all the way; false when
  // nothing changed.
  update(reading: WeatherReading, k: number): boolean;
}

// cover, rain, deck, tower, wet.
const channels = 5;
const settled = 1 / 512;

// Rain a front or shower left on the ground at a point (km from the centre): wet under the band, drying behind it.
function trail(r: WeatherReading, x: number, z: number): number {
  let wet = 0;
  const front = r.front;
  if (front && front.width > 0) {
    const depth = front.edge - alongHeading(front.heading, x, z);
    if (depth > 0) wet = (depth <= front.width ? smooth(0, front.width * .3, depth) : Math.exp(-(depth - front.width) / (1.5 * front.width)))
      * smooth(0, .5, front.rate);
  }
  const cells = r.cells;
  if (cells) for (const cell of cells) {
    if (!(cell.radius > 0)) continue;
    wet = Math.max(wet, Math.sqrt(cellProfile(Math.hypot(x - cell.x, z - cell.z), cell.radius * 1.4)) * smooth(0, .5, cell.rate));
  }
  return Math.max(.9 * wet, .8 * rainLevel(r.drizzle ?? 0));
}

// `domain` is [x, z, width, depth] in world units; `unit` metres per world unit; `centre` the world point weatherAt
// reads as (0, 0).
export function weatherMap(domain: readonly number[], centre: readonly number[], unit: number, mask: LandMask, size = 48): WeatherMap {
  const [x0 = 0, z0 = 0, width = 1, depth = 1] = domain, dx = width / size, dz = depth / size, n = size * size;
  const km = unit / 1000, cx = centre[0] ?? 0, cz = centre[1] ?? 0;
  const kx = new Float64Array(size), kz = new Float64Array(size), land = new Float32Array(n);
  for (let i = 0; i < size; i++) {
    kx[i] = (x0 + (i + .5) * dx - cx) * km;
    kz[i] = (z0 + (i + .5) * dz - cz) * km;
  }
  for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) land[j * size + i] = mask.at(x0 + (i + .5) * dx, z0 + (j + .5) * dz);
  const target = new Float32Array(n * channels), shown = new Float32Array(n * channels);
  const spot: WeatherSpot = { rain: 0, precip: 0, cover: 0 };
  // The reading with only its front, or only its cells: which cloud is a front's stratiform shield, which a tower.
  const part: WeatherReading = { cloud: 0, rain: 0, wet: 0, sun: 0, wind: 0, direction: 0 };
  const seen = new Float64Array(64);
  let known = 0, fresh = true;

  // A front or shower that moved less than a quarter texel keeps the map: they sweep a little every frame.
  const nudge = .25 * Math.min(dx, dz) * km;
  function signature(r: WeatherReading): boolean {
    let k = 0, same = !fresh;
    const put = (v: number | undefined, tolerance = 0): void => {
      const value = v ?? -1;
      if (!(Math.abs((seen[k] ?? NaN) - value) <= tolerance)) { same = false; seen[k] = value; }
      k++;
    };
    put(r.cloud); put(r.rain); put(r.wet); put(r.cover); put(r.deck); put(r.drizzle);
    const f = r.front;
    put(f ? 1 : 0); put(f?.heading); put(f?.edge, nudge); put(f?.width, nudge); put(f?.rate, .02);
    const cells = r.cells;
    put(cells?.length ?? 0);
    if (cells) for (let i = 0; i < cells.length && k + 4 <= seen.length; i++) {
      const c = cells[i];
      put(c?.x, nudge); put(c?.z, nudge); put(c?.radius, nudge); put(c?.rate, .02);
    }
    if (k !== known) same = false;
    known = k; fresh = false;
    return same;
  }

  function fill(r: WeatherReading): void {
    const cells = r.cells?.length ? r.cells : undefined, structured = !!r.front || !!cells;
    const background = clamp(r.cover ?? r.cloud), room = 1 - background + 1e-3;
    part.cloud = r.cloud; part.cover = background; part.rain = r.rain; part.drizzle = r.drizzle ?? 0;
    const centreWet = structured ? trail(r, 0, 0) : 0;
    for (let j = 0; j < size; j++) for (let i = 0; i < size; i++) {
      const x = kx[i] ?? 0, z = kz[j] ?? 0, k = j * size + i, o = k * channels;
      weatherAt(r, x, z, spot);
      const cover = spot.cover, rain = spot.rain;
      let deck = r.deck ?? smooth(.55, .95, cover), tower = 0;
      if (r.front) {
        part.front = r.front; part.cells = undefined;
        const shield = cells ? weatherAt(part, x, z, spot).cover : cover;
        deck = Math.max(deck, clamp((shield - background) / room));
      }
      if (cells) {
        part.front = undefined; part.cells = cells;
        const cloud = r.front ? weatherAt(part, x, z, spot).cover : cover;
        tower = clamp((cloud - background) / room);
      }
      target[o] = cover;
      target[o + 1] = rain;
      target[o + 2] = deck * (1 - tower);
      target[o + 3] = tower;
      target[o + 4] = structured ? Math.max(trail(r, x, z), r.wet - centreWet) : r.wet;
    }
    part.front = undefined; part.cells = undefined;
  }

  function write(): void {
    let maxRain = 0, sumRain = 0, maxWet = 0, sumCover = 0;
    for (let k = 0; k < n; k++) {
      const o = k * channels, a = k * 4;
      const cover = shown[o] ?? 0, rain = shown[o + 1] ?? 0, wet = shown[o + 4] ?? 0;
      map.air[a] = Math.round(clamp(cover) * 255); map.air[a + 1] = Math.round(clamp(rain) * 255);
      map.air[a + 2] = Math.round(clamp(shown[o + 2] ?? 0) * 255); map.air[a + 3] = Math.round(clamp(shown[o + 3] ?? 0) * 255);
      map.wet[k * 2] = Math.round(clamp(wet) * 255); map.wet[k * 2 + 1] = Math.round(clamp(land[k] ?? 0) * 255);
      maxRain = Math.max(maxRain, rain); maxWet = Math.max(maxWet, wet); sumRain += rain; sumCover += cover * (land[k] ?? 0);
    }
    let landed = 0;
    for (let k = 0; k < n; k++) landed += land[k] ?? 0;
    map.maxRain = maxRain; map.maxWet = maxWet; map.meanRain = sumRain / n; map.meanCover = sumCover / Math.max(1e-3, landed);
    map.revision++;
  }

  function sample(channel: number, x: number, z: number): number {
    const u = clamp((x - x0) / dx - .5, 0, size - 1), v = clamp((z - z0) / dz - .5, 0, size - 1);
    const i = Math.min(size - 2, Math.floor(u)), j = Math.min(size - 2, Math.floor(v)), fu = u - i, fv = v - j;
    const at = (a: number, b: number): number => shown[((j + b) * size + i + a) * channels + channel] ?? 0;
    return (at(0, 0) * (1 - fu) + at(1, 0) * fu) * (1 - fv) + (at(0, 1) * (1 - fu) + at(1, 1) * fu) * fv;
  }

  const map: WeatherMap = {
    size, air: new Uint8Array(n * 4), wet: new Uint8Array(n * 2), revision: 0,
    maxRain: 0, meanRain: 0, maxWet: 0, meanCover: 0,
    rainAt: (x, z) => sample(1, x, z),
    wetAt: (x, z) => sample(4, x, z),
    update(reading, k) {
      // A jump in time lays the reading exactly, so the same frame always draws the same map.
      if (!signature(reading) || k >= 1) fill(reading);
      let moved = false;
      for (let i = 0; i < shown.length; i++) {
        const from = shown[i] ?? 0, to = target[i] ?? 0;
        if (from === to) continue;
        // Clouds ease; rain and wet ground follow the reading, which the live session already blends between ticks.
        const c = i % channels, snap = k >= 1 || c === 1 || c === 4;
        const next = snap || Math.abs(to - from) < settled ? to : from + (to - from) * k;
        if (next !== from) { shown[i] = next; moved = true; }
      }
      if (moved || map.revision === 0) write();
      return moved;
    },
  };
  return map;
}
