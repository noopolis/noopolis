// The colour of the sky in any direction, from the sun's place and the air (sky-air.ts): single scattering by air
// molecules (Rayleigh) and by the city's aerosol and droplets (Mie, Henyey-Greenstein) along an exponential atmosphere,
// sunlight reddened on its way in and twilight blued by ozone, a cloud deck that greys it from overhead to the
// horizon, and the city's own lights on its night sky and cloud bases. A pure function of its inputs: the renderer
// samples it into a small table (skyTable) whenever they change, and the lighting reads a few tones from it.
import type { Vec3 } from "./scene-camera.ts";

// A colour or radiance being worked out.
export type Rgb = [number, number, number];
import type { AirLevels } from "./sky-air.ts";

export interface SkySetup {
  // Unit vector toward the sun (x east, y up, z south); below the horizon by twilight and night.
  sun: Vec3;
  // How strongly the moon lights the night sky, 0 to 1.
  moon: number;
  air: AirLevels;
  // How far the eye has set itself to the lamps of a lit street below, 0 to 1: the sky over them is darker and greyer.
  lamps?: number;
}

// Red, green and blue as 680, 550 and 440 nm.
const LAMBDA = [680, 550, 440] as const;
const RAYLEIGH = [5.802e-6, 13.558e-6, 33.1e-6] as const, RAYLEIGH_H = 8000;
// Ozone absorption per metre through an effective layer 15 km thick at about 25 km up (Chappuis band).
const OZONE = [0.65e-6, 1.881e-6, 0.085e-6] as const, OZONE_T = 15000, OZONE_H = 25000;
const EARTH = 6.371e6;
// How deep the lit upper air reaches after sunset: longer than the air's own scale height, standing in for the light
// the high air scatters more than once, so the blue hour lasts as long as it does outdoors.
const TWILIGHT_H = 14000;
const SUN = 22, MIE_G = 0.76;
// Light scattered more than once, as an even share of the phase: much for the air, little for the forward-throwing aerosol.
const MULTIPLE_R = 0.55, MULTIPLE_M = 0.12;
// The sky dome's light on the haze, as a share of the zenith's single scattering (its solid angle times its phase).
const DOME = 0.15;
const DEG = Math.PI / 180;
// Starlight and airglow, and the moon's light on the night sky, relative colours.
const NIGHT = [0.5, 0.7, 1.4] as const, MOON = [0.4, 0.55, 0.9] as const, GREY = [0.97, 0.99, 1.03] as const;

const clamp = (v: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, v));
const smooth = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
// Relative air mass of an exponential layer of scale height h along a ray mu = sin(elevation) above the horizon.
const mass = (mu: number, h: number): number => 1 / (Math.max(mu, 0) + Math.sqrt(2 * h / (Math.PI * EARTH)));
const shellMass = (mu: number): number => 1 / Math.sqrt(Math.max(mu, 0) ** 2 + 2 * OZONE_H / EARTH);

// Linear radiance (arbitrary units) of the clear sky and of the deck, before cloud cover, tone and glow.
interface Parts { clear: [number, number, number]; cloud: [number, number, number]; sunlit: [number, number, number] }
const parts: Parts = { clear: [0, 0, 0], cloud: [0, 0, 0], sunlit: [0, 0, 0] };

function scatter(dir: Vec3, s: SkySetup, out: Parts): void {
  const a = s.air, mu = dir[1], muS = s.sun[1];
  const cosG = clamp(dir[0] * s.sun[0] + dir[1] * s.sun[1] + dir[2] * s.sun[2], -1, 1);
  const pR = 3 / (16 * Math.PI) * (1 + cosG * cosG) + MULTIPLE_R / (4 * Math.PI);
  const g2 = MIE_G * MIE_G, pM = (1 - g2) / (4 * Math.PI * (1 + g2 - 2 * MIE_G * cosG) ** 1.5) + MULTIPLE_M / (4 * Math.PI);
  // After sunset the earth's shadow climbs the sky: only air above the height its edge grazes stays lit, and the
  // sunlight reaching it skims over the low air and its aerosol, through the ozone, which blues the twilight.
  const depression = Math.max(0, -Math.asin(clamp(muS, -1, 1))), graze = EARTH * (1 - Math.cos(depression));
  const highLit = Math.exp(-graze / TWILIGHT_H), lowLit = Math.exp(-graze / a.mixing);
  const mvR = mass(mu, RAYLEIGH_H), mvM = mass(mu, a.mixing), msO = shellMass(muS);
  const msR = mass(muS, RAYLEIGH_H) * highLit, msM = mass(muS, a.mixing) * lowLit;
  const sunUp = smooth(-0.6, 0.6, Math.asin(clamp(muS, -1, 1)) / DEG);
  for (let i = 0; i < 3; i++) {
    const lambda = LAMBDA[i] ?? 550, br = RAYLEIGH[i] ?? 0, bo = OZONE[i] ?? 0;
    const aer = a.aerosol * (lambda / 550) ** -a.angstrom, bm = aer + a.water, bms = aer * a.albedo + a.water;
    // Sunlight reaches the scattering air through the column above it: the full column for the low air a level ray
    // crosses, on average half of it for the air straight overhead. The air molecules, spread kilometres up, see the
    // sun over most of the aerosol; the aerosol, low down, sees it through most of the air.
    const air = br * RAYLEIGH_H * msR + bo * OZONE_T * msO, aerosol = bm * a.mixing * msM, over = a.mixing / (a.mixing + RAYLEIGH_H);
    const tauS = air + aerosol, column = (1 - Math.exp(-tauS)) / Math.max(tauS, 1e-9);
    const up = Math.sqrt(Math.max(mu, 0)), lit = (tau: number): number => {
      const ground = Math.exp(-tau);
      return ground + ((1 - ground) / Math.max(tau, 1e-9) - ground) * up;
    };
    const sunR = lit(air + aerosol * over), sunM = lit(air * (1 - over) + aerosol);
    const tR = br * RAYLEIGH_H * mvR, tM = bm * a.mixing * mvM, tMs = bms * a.mixing * mvM, t = tR + tM;
    const filled = 1 - Math.exp(-t);
    // The haze is lit by the blue sky dome as well as by the sun: what keeps a low sun's far haze from going brown.
    const dome = DOME * (sunR * br * RAYLEIGH_H * highLit + 0.5 * sunM * bms * a.mixing * lowLit);
    out.clear[i] = SUN * (sunR * tR * pR * highLit + tMs * (sunM * pM * Math.max(lowLit, 0.2 * highLit) + dome)) / Math.max(t, 1e-9) * filled;
    // A deck lit through from above: the sun's light on its top, a share of it through, brightest overhead (CIE
    // overcast sky), warmed by a low sun as its light crosses more air.
    out.sunlit[i] = SUN * column * (Math.max(muS, 0) * sunUp + 0.04 * highLit);
  }
}

// The cloud a ray sees from under the cover: the cover itself overhead, and more of it toward the horizon, where
// the gaps close up behind each other.
export const coverSeen = (cover: number, mu: number): number => 1 - (1 - clamp(cover)) ** (1 + 3 * (1 - clamp(mu)));

// Tone: straight RGB 0 to 1 from linear radiance with an exposure, compressed on its luminance so the hue holds and
// saturated as a camera or an eye sees the sky (the scattering alone, through a city's aerosol, reads paler).
// Blues take more of it than the warm tones of a low sun, which a camera keeps pale, and less in thick haze.
const SAT_WARM = 1.2, SAT_COOL = 0.8;
const blueSaturation = (a: AirLevels): number => 1 + SAT_COOL / (1 + 3 * Math.max(0, a.aerosol * a.mixing - 0.2));
function tone(v: Rgb, exposure: number, cool: number, out: Rgb): Rgb {
  const y = Math.max(1e-9, 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]), k = (1 - Math.exp(-y * exposure)) / y;
  const saturation = SAT_WARM + (cool - SAT_WARM) * smooth(-0.1, 0.1, (v[2] - v[0]) / y);
  for (let i = 0; i < 3; i++) out[i] = Math.pow(clamp((y + ((v[i] ?? 0) - y) * saturation) * k), 1 / 2.2);
  return out;
}

// The exposure an eye adapted to this sky would see it with: twilight and night are lifted, never to day's level.
function exposureFor(s: SkySetup): number {
  scatter([0, 1, 0], s, parts);
  const lum = (c: Rgb): number => 0.2 * c[0] + 0.7 * c[1] + 0.1 * c[2];
  const deck = lum(parts.sunlit) * 0.12 * (0.72 - 0.34 * s.air.dark), clear = lum(parts.clear);
  const zenith = clear + s.air.cover * (deck - clear) + 1e-6;
  return 0.8 * Math.min(24, Math.max(1, (0.35 / zenith) ** 0.7)) * (1 - 0.32 * (s.lamps ?? 0));
}

// The sky's colour, straight RGB 0 to 1, looking along the unit vector `dir`; rays under the horizon see its haze.
export function skyRadiance(dir: Vec3, s: SkySetup, exposure = exposureFor(s), out: Rgb = [0, 0, 0]): Rgb {
  const mu = Math.max(dir[1], 0), ray: Vec3 = [dir[0], mu, dir[2]], a = s.air;
  scatter(ray, s, parts);
  const seen = coverSeen(a.cover, mu), trans = 0.72 - 0.34 * a.dark, overhead = (2 + mu) / 3;
  // The clear sky's own horizon haze lies over a distant deck.
  const far = (1 - mu) ** 4 * 0.55;
  const night = clamp(1 - (s.sun[1] + 0.12) / 0.2), v: Rgb = [0, 0, 0];
  // A deck's base is near grey: the light inside a cloud is scattered many times over. Broken cloud keeps more of the
  // sun's own colour, so cloud bases warm at sunrise and sunset.
  const lit = parts.sunlit, y = Math.max(1e-9, 0.2126 * lit[0] + 0.7152 * lit[1] + 0.0722 * lit[2]), warm = 0.15 + 0.6 * (1 - a.deck);
  for (let i = 0; i < 3; i++) {
    const deck = y * 0.12 * trans * overhead * ((GREY[i] ?? 1) + warm * ((lit[i] ?? 0) / y - (GREY[i] ?? 1)));
    // Under a closed deck the air toward the horizon is lit by the deck, not by the sun: its haze is the deck's grey.
    const haze = (parts.clear[i] ?? 0) + a.cover * (deck * 1.08 - (parts.clear[i] ?? 0)), cloud = deck + far * (haze - deck);
    let c = (parts.clear[i] ?? 0) + seen * (cloud - (parts.clear[i] ?? 0));
    // The night: starlight and airglow, the moon's blue, and the city's light thrown back by haze and cloud.
    const glow = a.glowLevel * (a.glow[i] ?? 0) * (0.3 + 0.7 * Math.exp(-mu * 5)) * (0.25 + 2.2 * seen + 0.6 * Math.min(1, 4000 / a.visibility));
    c += night * (0.0003 * (NIGHT[i] ?? 0) + s.moon * (1 - 0.7 * (s.lamps ?? 0)) * 0.004 * (MOON[i] ?? 0) + 0.0035 * glow);
    v[i] = c;
  }
  if (s.lamps) {
    const y = 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2];
    for (let i = 0; i < 3; i++) v[i] = v[i]! + (y - v[i]!) * 0.55 * s.lamps;
  }
  return tone(v, exposure, blueSaturation(a), out);
}

// The renderer's table: COLS bearings from the sun (0 to 180 degrees) by ROWS elevations (0 to 90 degrees, squeezed
// toward the horizon as sqrt), RGBA bytes.
export const SKY_COLS = 32, SKY_ROWS = 24;
export const skyRowElevation = (row: number): number => 90 * (row / (SKY_ROWS - 1)) ** 2;

export function skyTable(s: SkySetup, out = new Uint8Array(SKY_COLS * SKY_ROWS * 4)): Uint8Array {
  const exposure = exposureFor(s), az = Math.atan2(s.sun[0], -s.sun[2]), rgb: Rgb = [0, 0, 0];
  for (let row = 0; row < SKY_ROWS; row++) {
    const el = skyRowElevation(row) * DEG, ce = Math.cos(el), se = Math.sin(el);
    for (let col = 0; col < SKY_COLS; col++) {
      const b = az + Math.PI * col / (SKY_COLS - 1);
      skyRadiance([ce * Math.sin(b), se, -ce * Math.cos(b)], s, exposure, rgb);
      const k = (row * SKY_COLS + col) * 4;
      out[k] = Math.round(rgb[0] * 255); out[k + 1] = Math.round(rgb[1] * 255); out[k + 2] = Math.round(rgb[2] * 255); out[k + 3] = 255;
    }
  }
  return out;
}

export interface SkyTones {
  // Straight up, the horizon and 40 degrees up averaged round the compass, and what a still mirror (water, wet
  // stone) shows: the low sky averaged round the compass.
  zenith: Vec3; horizon: Vec3; high: Vec3; mirror: Vec3;
  // The inside of a low deck or fog, lit from above by day and by the city by night; null without one.
  deck: Vec3 | null;
}

const average = (s: SkySetup, exposure: number, elevation: number): Rgb => {
  const sum: Rgb = [0, 0, 0], rgb: Rgb = [0, 0, 0], ce = Math.cos(elevation * DEG), se = Math.sin(elevation * DEG);
  for (let k = 0; k < 8; k++) {
    const b = k * Math.PI / 4;
    skyRadiance([ce * Math.sin(b), se, -ce * Math.cos(b)], s, exposure, rgb);
    sum[0] += rgb[0] / 8; sum[1] += rgb[1] / 8; sum[2] += rgb[2] / 8;
  }
  return sum;
};

export function skyTones(s: SkySetup): SkyTones {
  const exposure = exposureFor(s);
  const horizon = average(s, exposure, 1), high = average(s, exposure, 40), mirror = average(s, exposure, 12);
  const zenith = skyRadiance([0, 1, 0], s, exposure);
  // Inside the deck the light is the one under it, a little brighter and greyer.
  const grey = (zenith[0] + zenith[1] + zenith[2]) / 3, inside = (i: 0 | 1 | 2): number => {
    const v = 0.5 * zenith[i] + 0.5 * horizon[i];
    return clamp(1.06 * (v + 0.4 * (grey - v)));
  };
  const deck: Vec3 | null = s.air.ceiling === null ? null : [inside(0), inside(1), inside(2)];
  return { zenith, horizon, high, mirror, deck };
}

// The sun's unit vector from the elevation the lighting follows and the azimuth (clockwise from north). The
// simulation's night sits at -8.5 degrees (city-lighting.ts); the sky stretches it to the true -18 of full night.
export function skySun(elevation: number, azimuth: number): Vec3 {
  const el = (elevation < 0 ? elevation * 2.1 : elevation) * DEG, az = azimuth * DEG;
  return [Math.cos(el) * Math.sin(az), Math.sin(el), -Math.cos(el) * Math.cos(az)];
}
