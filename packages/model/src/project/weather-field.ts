// Where the weather falls. The climate package's Simfile variables describe a moving rain band (a front) and a few
// shower cells around the world's centre; these functions give the rain and cloud cover at any point, so the view
// draws rain where it falls and agents read the same numbers at the centre.
//
// Distances are kilometres from the world's centre: x runs east, z runs south (north is -z). Headings are degrees
// the system moves toward, 0 north and 90 east.

export interface WeatherFront {
  // Direction of travel, degrees.
  heading: number;
  // Along-heading position of the leading edge, km; a point at along-heading s is inside the band while
  // 0 <= edge - s <= width.
  edge: number;
  // Band depth along the heading, km.
  width: number;
  // Rain rate in the band's core, mm/h.
  rate: number;
}

export interface WeatherCell {
  x: number;
  z: number;
  // Radius of the rain shaft, km.
  radius: number;
  // Rain rate at the centre, mm/h.
  rate: number;
}

// A weather sample: levels run 0 to 1 unless noted; direction is degrees the wind blows toward.
export interface WeatherReading {
  cloud: number; rain: number; wet: number; sun: number; wind: number; direction: number;
  fog?: number; gust?: number;
  // Cloud cover away from the front's shield and the showers' towers; `cloud` is the cover at the centre.
  cover?: number;
  // Share of the cloud that is a stratiform deck rather than separate cumulus.
  deck?: number;
  // Air temperature in degrees Celsius and relative humidity 0 to 1.
  temperature?: number; humidity?: number;
  // Rain rate at the centre and the light rain that falls everywhere, mm/h.
  precip?: number; drizzle?: number;
  // A low cloud deck's base over the ground in metres (0 is fog on the ground), how far one sees in metres where
  // the forecast says so, and haze 0 to 1 that thickens the city's own air (docs/weather.md, "Sky and air").
  ceiling?: number; visibility?: number; haze?: number;
  front?: WeatherFront | undefined;
  cells?: WeatherCell[] | undefined;
}

export interface WeatherSpot { rain: number; precip: number; cover: number }

// The band's rain rises over its first eighth and fades over its last fifth.
export const BAND_RISE = 0.12;
export const BAND_FADE = 0.8;
// The band's cloud shield runs ahead of the leading edge by this many band widths.
export const BAND_SHIELD = 1.5;
// A shower's cloud reaches this many rain-shaft radii from its centre.
export const CELL_CLOUD = 1.8;
// mm/h at which the 0-1 rain level reaches 1 - 1/e.
export const RAIN_SCALE = 2.5;

const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
const smoothstep = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

export const rainLevel = (precip: number): number => 1 - Math.exp(-Math.max(0, precip) / RAIN_SCALE);
export const alongHeading = (heading: number, x: number, z: number): number => {
  const angle = heading * Math.PI / 180;
  return x * Math.sin(angle) - z * Math.cos(angle);
};
// Share of the band's core rate at a point `depth` km behind the leading edge.
export const bandProfile = (depth: number, width: number): number => {
  if (!(width > 0)) return 0;
  const u = depth / width;
  return smoothstep(0, BAND_RISE, u) * (1 - smoothstep(BAND_FADE, 1, u));
};
// Share of a shower's centre rate at distance d from its centre.
export const cellProfile = (distance: number, radius: number): number => {
  if (!(radius > 0)) return 0;
  const q = Math.max(0, 1 - (distance / radius) ** 2);
  return q * q;
};

// Rain and cloud at a point. A reading without a front or cells is the same everywhere.
export function weatherAt(reading: WeatherReading, x: number, z: number, out: WeatherSpot = { rain: 0, precip: 0, cover: 0 }): WeatherSpot {
  const { front, cells } = reading;
  if (!front && !cells?.length) {
    out.rain = reading.rain; out.precip = reading.precip ?? 0; out.cover = reading.cloud;
    return out;
  }
  let precip = reading.drizzle ?? 0, cover = reading.cover ?? reading.cloud;
  if (front && front.width > 0) {
    const depth = front.edge - alongHeading(front.heading, x, z);
    precip += front.rate * bandProfile(depth, front.width);
    cover = Math.max(cover, depth >= 0 ? (depth <= front.width ? 1 : 1 - smoothstep(front.width, front.width * 1.25, depth))
      : 1 - smoothstep(0, front.width * BAND_SHIELD, -depth));
  }
  for (const cell of cells ?? []) {
    if (!(cell.radius > 0)) continue;
    const distance = Math.hypot(x - cell.x, z - cell.z);
    precip += cell.rate * cellProfile(distance, cell.radius);
    if (cell.rate > 0) cover = Math.max(cover, (1 - smoothstep(cell.radius, cell.radius * CELL_CLOUD, distance)) * smoothstep(0, 0.5, cell.rate));
  }
  out.precip = precip; out.rain = rainLevel(precip); out.cover = clamp(cover);
  return out;
}
