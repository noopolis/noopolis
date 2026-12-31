import { cinematicLighting, renderLook } from "../../core/index.ts";
import { lamplight } from "./scene-light.ts";
import type { Vec3 } from "./scene-camera.ts";
import { lunarPosition } from "./moon-position.ts";
import { solarPosition, type SunContext } from "./sun-position.ts";
import type { AirWeather } from "./sky-air.ts";
import { skyLight, type SkyLight } from "./sky-light.ts";

export type { SunContext };

/** Directional sun, sky ambient, shadow and colour-grading parameters derived from solar elevation and weather. */
export interface SunLight {
  /** Daytime strength of live building materials, sky bounce and highlight compression. */
  buildingLight?: number;
  /** Photo-calibrated daylight shade factor (0..1) active only in the Detailed look during daylight. */
  detailedShade?: number;
  /** How far evening shade (EVENING_SHADE) has set in, 0..1, and the sky's own colour against it, for sunlit surfaces. */
  evening?: number;
  eveningSky?: Vec3;
  /** Unit vector toward the sun (+X east, +Y up, +Z south). */
  direction: Vec3;
  /** Unit vector used for shadow projection (elevation clamped to avoid infinite grazing shadows). */
  shadowDirection: Vec3;
  /** The elevation in degrees the lighting follows: the simulation's daylight placed on the sun's path (cityLighting). */
  elevation: number;
  /** Solar azimuth clockwise from North in degrees. */
  azimuth: number;
  /** Direct sunlight RGB irradiance (zero at night or heavy overcast). */
  color: Vec3;
  /** Sky/ambient RGB light (cool shadow tint at golden hour, deep blue at night). */
  ambient: Vec3;
  /** Cast shadow strength 0..1 (softens and vanishes in overcast/rain or near horizon). */
  shadowStrength: number;
  /** Golden-hour warmth 0..1, attenuated by cloud cover and rain. */
  golden: number;
  /** Blue-hour civil twilight factor 0..1. */
  blueHour: number;
  /** Exposure multiplier tuned by sun elevation. */
  exposure: number;
  /** What a still mirror of the sky shows (water, wet stone): the low sky round the compass, from sky-radiance.ts. */
  skyTint: Vec3;
}

/** Moon as a cool directional night source and sky disc; absent when below the horizon or nearly new. */
export interface MoonLight {
  direction: Vec3;
  elevation: number;
  azimuth: number;
  /** Cool directional RGB scaled by altitude, phase and weather (zero when invisible). */
  color: Vec3;
  /** Soft shadow contrast 0..1 (no shadow map; broad self-shading only). */
  shadowStrength: number;
  illuminated: number;
  brightLimb: number;
  /** Toward the sky's north pole, which the moon's own north stays near. */
  north?: Vec3;
  visible: boolean;
}

// One lighting palette drives the streets, interiors, shadows and sky in both painters.
// `center` and `edge` are the sky's CSS colours; the neutral light has none. `sky` is the sky the WebGL view draws
// and hazes with, present with a real sun.
export interface CityLight { gain: Vec3; glow: number; center?: string; edge?: string; sun?: SunLight; moon?: MoonLight; day?: number; minute?: number; sky?: SkyLight }
export interface DaylightLevel { light?: number | undefined; minute?: number | undefined }
export interface CloudCover extends AirWeather { cloud: number; sun: number }

const palettes = new Map<number, CityLight>();
export { lamplight };
export const neutralLight: CityLight = { gain: [1, 1, 1], glow: 0 };

const clamp = (n: number, lo = 0, hi = 1): number => Math.max(lo, Math.min(hi, n));
const smoothstep = (lo: number, hi: number, x: number): number => {
  const t = clamp((x - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const mix3 = (a: Vec3, b: Vec3, t: number): Vec3 => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const rgbCss = (c: Vec3): string => `rgb(${Math.round(clamp(c[0], 0, 255))},${Math.round(clamp(c[1], 0, 255))},${Math.round(clamp(c[2], 0, 255))})`;

const DEG = Math.PI / 180;
const MIN_SHADOW_ELEVATION = 6.5;
// The simulation's daylight on the elevations the curves below read: its night sits where blue hour begins and its full
// day at the real sun, or at least this high when the real sun is lower than the simulation's day.
const NIGHT_ELEVATION = -8.5, DAY_ELEVATION = 12;

// The most of the sky's fill that live daylight gives to the sun: firmer shade under the same total light.
const SKY_TO_SUN = 0.07;

/** Named photo-calibrated daylight shade constants for the Detailed look (shared for material calibration). */
export const DAYLIGHT_SHADE = {
  dayShadowInteractive: [0.655, 0.660, 0.672] as Vec3,
  dayShadowCinematic: [0.640, 0.648, 0.665] as Vec3,
  highSunHueInteractive: [0.99, 0.97, 0.94] as Vec3,
  highSunHueCinematic: [0.99, 0.97, 0.94] as Vec3,
  midSunHueInteractive: [1.08, 0.84, 0.56] as Vec3,
  midSunHueCinematic: [1.11, 0.86, 0.58] as Vec3,
  directPowerInteractive: [0.87, 0.525] as readonly [number, number],
  directPowerCinematic: [1.05, 0.855] as readonly [number, number],
  goldenShadowInteractive: [0.44, 0.48, 0.57] as Vec3,
  goldenShadowCinematic: [0.42, 0.46, 0.56] as Vec3,
  overcastBase: [0.81, 0.81, 0.82] as Vec3,
  overcastRainDrop: [0.12, 0.12, 0.11] as Vec3,
  skyZenithTint: [1.02, 1.02, 1.05] as Vec3,
  groundBounceTint: [0.96, 0.93, 0.89] as Vec3,
  wallBounceTint: [1.02, 1.00, 0.97] as Vec3,
  dayAoStrength: 0.40,
  dayShadowToeBlend: 0.18,
} as const;

/** Evening shade in the Detailed look, as street photos show it under a sun 2 to 20 degrees high: walls near grey, floors a
 * little cooler, stones and joints apart. It sets in after four o'clock with the low sun and ends with the dusk. A closed
 * sky has none of it: that light is grey already. */
export const EVENING_SHADE = {
  clock: [960, 1065], lowSun: [16, 46], dusk: [1080, 1140],
  /** White balance of open shade, and what a floor adds to it from the sky overhead. */
  hue: [0.953, 0.983, 1.078] as Vec3,
  floorTint: [0.95, 1.0, 1.06] as Vec3,
  /** The brightness range (log2) over which the eye's gain fades from dark stone and joints to pale walls, and what is left of
   * it there: a gain that goes on falling takes the stones out of a pale wall. */
  dark: -5.2, pale: -1.5, rest: 0.4,
  /** More stops for the darkest tones, faded over the brightness range below, so asphalt and dark brick stay readable. */
  lift: 0.9, black: -8, dim: -3.4,
  /** In far views, from here on a surface counts as sunlit and keeps the day's curve. Near views ask the shadow map. */
  sunlit: [0.2, 0.34],
  /** The dark at feet and wall foots: its strength, and its reach in map units. */
  contact: 1, reach: 0.45,
  /** How much wider and darker the soft spot under a person's feet gets. */
  spot: [0.9, 0.6],
} as const;

/** The night of a lamp-lit city in the Detailed look: its own light, thrown back by the air and the walls, is near grey,
 * and the moon hardly adds to it. A city whose air holds no such glow (city.json `air.glowLevel`) keeps the moon's blue. */
export const CITY_NIGHT = { ambient: [0.43, 0.42, 0.41] as Vec3, blueHour: [0.36, 0.495, 0.62] as Vec3, moon: 0.15, from: 0.1, full: 0.3 } as const;
const luma = (c: Vec3): number => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
const scaled = (c: Vec3, k: number): Vec3 => [c[0] * k, c[1] * k, c[2] * k];

// Moves a share of the sky's light into the sun, each keeping its colour. Level ground in the open receives as much
// light as before, so a city of pale stone or grey roofs is as bright and as neutral as in the standard light.
function skyToSun(sun: Vec3, sky: Vec3, height: number, share: number): { sun: Vec3; sky: Vec3 } {
  const direct = luma(sun);
  if (share <= 0 || direct <= 1e-6) return { sun, sky };
  // How much of the sun level surfaces take: between a roof's cosine and the ground's softer response. The sky gives
  // that much less under a low sun, when most of a city lies in shade.
  const level = clamp(height * 1.4 + 0.2);
  return { sun: scaled(sun, 1 + share * luma(sky) / direct), sky: scaled(sky, 1 - share * level) };
}

// Legacy ambient-only lighting when no minute/location solar context is supplied (keeps unit and lamp tests stable).
function legacyLighting(daylight: DaylightLevel | null | undefined, weather?: CloudCover | null): CityLight {
  const light = Math.round((daylight?.light ?? 1) * 128);
  const cover = weather ? Math.round(16 * weather.cloud * (1 - 0.6 * weather.sun)) : 0;
  if (!daylight && !cover) return neutralLight;
  const key = light * 17 + cover;
  let palette = palettes.get(key);
  if (!palette) {
    const day = light / 128, dusk = 4 * day * (1 - day), shade = cover / 16;
    const gain: Vec3 = [0.36 + 0.64 * day + 0.25 * dusk, 0.45 + 0.55 * day + 0.014 * dusk, 0.66 + 0.34 * day - 0.16 * dusk];
    const lift: Vec3 = [1, 5, 14], veil = (v: number, k: number): number => v * (1 - day * shade * k);
    const sky = (night: Vec3, noon: Vec3, amber: Vec3): string => "rgb(" + night.map((v, i) =>
      Math.round(v + day * ((noon[i] ?? 0) - v) + dusk * (amber[i] ?? 0) * (1 - 0.65 * shade) +
        day * shade * (lift[i] ?? 0))).join(",") + ")";
    palette = {
      gain: [veil(gain[0], 0.24), veil(gain[1], 0.16), veil(gain[2], 0.08)], glow: (1 - day) ** 1.4,
      center: sky([20, 28, 50], [42, 47, 60], [52, 26, 18]),
      edge: sky([10, 14, 28], [20, 22, 30], [26, 12, 12]),
    };
    palettes.set(key, palette);
  }
  return palette;
}

/** Lighting palette and directional sun state for a moment of the day, weather and city location. */
export function cityLighting(
  daylight: DaylightLevel | null | undefined,
  weather?: CloudCover | null,
  sunContext?: SunContext | null,
  mode: boolean | "interactive" = cinematicLighting(),
  detailed = renderLook() === "detailed",
): CityLight {
  if (!daylight && !weather) return neutralLight;
  if (!sunContext || daylight?.minute === undefined || !Number.isFinite(daylight.minute)) {
    return legacyLighting(daylight, weather);
  }
  const pos = solarPosition({
    lat: sunContext.lat,
    lon: sunContext.lon,
    dayOfYear: sunContext.dayOfYear,
    minute: daylight.minute,
    ...(sunContext.utcOffsetMinutes !== undefined ? { utcOffsetMinutes: sunContext.utcOffsetMinutes } : {}),
    ...(sunContext.timeZone ? { timeZone: sunContext.timeZone } : {}),
  });
  // The simulation's clock decides how dark it is, so its night lights the windows and lamps whatever the real sun at
  // that minute does; the real sun keeps only its bearing and its colour.
  const real = pos.elevation, light = daylight.light;
  const el = light === undefined || !Number.isFinite(light) ? real : mix(NIGHT_ELEVATION, Math.max(real, DAY_ELEVATION), clamp(light));
  const cloud = clamp(weather?.cloud ?? 0);
  const rain = clamp(weather?.rain ?? 0);
  const fog = clamp(weather?.fog ?? 0);
  const overcast = clamp(smoothstep(0.22, 0.95, cloud) * 0.85 + smoothstep(0.05, 0.55, rain) * 0.65 + smoothstep(0.1, 0.7, fog) * 0.45);
  const clearness = 1 - overcast;

  // Smooth transitions across night (<-6 deg), blue hour (-6..0), golden hour (0..15) and full day (>15).
  const dayAmount = smoothstep(-5.5, 9.0, el);
  const sunAbove = smoothstep(-0.8, 4.5, el);
  const goldenArc = smoothstep(-1.5, 2.5, el) * (1 - smoothstep(7.5, 22.0, el));
  const golden = goldenArc * (0.2 + 0.8 * clearness);
  const blueHour = smoothstep(-8.5, -3.0, el) * (1 - smoothstep(-0.6, 4.0, el));
  const glow = smoothstep(4.0, -6.0, el);
  // Fade in the extra daytime terms as the lamps go out.
  const buildingLight = mode === "interactive" ? smoothstep(-1, 4, el) : 0;
  const cinematic = mode === true;

  // Direct sun hue shifts from deep golden-amber near the horizon to crisp warm white at high elevation.
  const lowSunHue: Vec3 = cinematic ? [1.26, 0.58, 0.22] : [1.22, 0.54, 0.19];
  const midSunHue: Vec3 = detailed
    ? (cinematic ? DAYLIGHT_SHADE.midSunHueCinematic : DAYLIGHT_SHADE.midSunHueInteractive)
    : (cinematic ? [1.14, 0.85, 0.52] : [1.08, 0.78, 0.46]);
  const highSunHue: Vec3 = detailed
    ? (cinematic ? DAYLIGHT_SHADE.highSunHueCinematic : DAYLIGHT_SHADE.highSunHueInteractive)
    : (cinematic ? [1.05, 0.98, 0.88] : [1.0, 0.95, 0.87]);
  const sunHue = real < 10
    ? mix3(lowSunHue, midSunHue, smoothstep(1.0, 10.0, real))
    : mix3(midSunHue, highSunHue, smoothstep(10.0, 28.0, real));
  const [pLo, pHi] = detailed
    ? (cinematic ? DAYLIGHT_SHADE.directPowerCinematic : DAYLIGHT_SHADE.directPowerInteractive)
    : (cinematic ? [1.24, 1.08] : [1.06, 0.72]);
  const directPower = mix(pLo, pHi, smoothstep(5.0, cinematic ? 40.0 : 35.0, el)) * sunAbove * clearness;
  const directSun: Vec3 = [sunHue[0] * directPower, sunHue[1] * directPower, sunHue[2] * directPower];

  // Ambient / shadow fill: deep night and blue hour stay untouched; in Detailed daylight, camera white balance
  // keeps clear shade and overcast light neutral grey instead of deep blue.
  const lampLit = detailed ? smoothstep(CITY_NIGHT.from, CITY_NIGHT.full, sunContext.air?.glowLevel ?? 0) : 0;
  // The street turns grey through the whole dusk. The sky over it darkens last, when its own fall has slowed down.
  const cityGlow = lampLit * smoothstep(2, -8, el), skyGlow = lampLit * smoothstep(-5.5, -8.5, el);
  const nightAmbient = mix3([0.36, 0.45, 0.66], CITY_NIGHT.ambient, cityGlow);
  const blueAmbient = mix3([0.35, 0.48, 0.79], CITY_NIGHT.blueHour, lampLit);
  const goldenShadow: Vec3 = detailed
    ? (cinematic ? DAYLIGHT_SHADE.goldenShadowCinematic : DAYLIGHT_SHADE.goldenShadowInteractive)
    : (cinematic ? [0.31, 0.39, 0.57] : [0.37, 0.43, 0.60]);
  const dayShadow: Vec3 = detailed
    ? (cinematic ? DAYLIGHT_SHADE.dayShadowCinematic : DAYLIGHT_SHADE.dayShadowInteractive)
    : (cinematic ? [0.40, 0.49, 0.64] : [0.49, 0.55, 0.65]);
  const overcastFill: Vec3 = detailed
    ? [
      DAYLIGHT_SHADE.overcastBase[0] - DAYLIGHT_SHADE.overcastRainDrop[0] * rain,
      DAYLIGHT_SHADE.overcastBase[1] - DAYLIGHT_SHADE.overcastRainDrop[1] * rain,
      DAYLIGHT_SHADE.overcastBase[2] - DAYLIGHT_SHADE.overcastRainDrop[2] * rain,
    ]
    : [0.76 - 0.14 * rain, 0.80 - 0.13 * rain, 0.85 - 0.10 * rain];
  const detailedShade = detailed ? smoothstep(0.0, 10.0, el) : 0;

  let clearAmbient = mix3(nightAmbient, blueAmbient, blueHour);
  clearAmbient = mix3(clearAmbient, goldenShadow, smoothstep(-1.0, 4.0, el) * (1 - smoothstep(10.0, 24.0, el)));
  clearAmbient = mix3(clearAmbient, dayShadow, smoothstep(10.0, 26.0, el));
  const skyFill = mix3(clearAmbient, overcastFill, overcast * dayAmount);

  // Shadow strength ramps smoothly above horizon and softens/vanishes in overcast or rain.
  const shadowStrength = smoothstep(0.0, 4.0, el) * clearness;

  // Elevation-based exposure: mild lift during golden hour, neutral at noon and night.
  const exposure = cinematic
    ? 1.04 + 0.10 * golden - 0.02 * smoothstep(30.0, 65.0, el)
    : 1.0 + 0.14 * golden - 0.03 * smoothstep(25.0, 65.0, el);

  // Shadow projection direction shares azimuth but clamps minimum elevation to 6.5 deg for crisp long shadows.
  const shadowEl = Math.max(real, MIN_SHADOW_ELEVATION) * DEG;
  const azRad = pos.azimuth * DEG;
  const cosSh = Math.cos(shadowEl);
  const shadowDirection: Vec3 = [cosSh * Math.sin(azRad), Math.sin(shadowEl), -cosSh * Math.cos(azRad)];

  // A real sun under that floor would light the city from below the horizon while the simulation's day is up.
  const direction = real >= MIN_SHADOW_ELEVATION ? pos.direction : shadowDirection;
  const { sun: sunColor, sky: ambient } = detailed
    ? { sun: directSun, sky: skyFill }
    : skyToSun(directSun, skyFill, direction[1], SKY_TO_SUN * buildingLight * clearness);

  // The sky the city sees: its colour, its haze and its mirror on water (sky-radiance.ts); set once the moon is known.
  const skyTint: Vec3 = [0, 0, 0];

  // Effective average gain for the 2D software fallback painter.
  const avgSun = 0.55 * smoothstep(0.0, 35.0, el) + 0.35 * sunAbove;

  const sun: SunLight = {
    direction,
    shadowDirection,
    ...(buildingLight > 0 && { buildingLight }),
    ...(detailedShade > 0 && { detailedShade }),
    elevation: el,
    azimuth: pos.azimuth,
    color: sunColor,
    ambient,
    shadowStrength,
    golden,
    blueHour,
    exposure,
    skyTint,
  };

  const moonPos = lunarPosition({
    lat: sunContext.lat,
    lon: sunContext.lon,
    dayOfYear: sunContext.dayOfYear,
    minute: daylight.minute,
    ...(sunContext.utcOffsetMinutes !== undefined ? { utcOffsetMinutes: sunContext.utcOffsetMinutes } : {}),
    ...(sunContext.timeZone ? { timeZone: sunContext.timeZone } : {}),
  });
  const moonUp = smoothstep(-1.0, 5.0, moonPos.elevation);
  const nightSky = smoothstep(2.0, -4.0, el);
  const moonLit = moonPos.illuminated;
  const moonVisible = moonUp > 0.04 && moonLit > 0.04;
  const moonPower = nightSky * moonUp * moonLit * clearness;
  const moonHue: Vec3 = [0.52, 0.58, 0.78];
  const moonAltBoost = mix(0.35, 1.0, smoothstep(4.0, 35.0, moonPos.elevation)) * mix(1, CITY_NIGHT.moon, cityGlow);
  const moonColor: Vec3 = [
    moonHue[0] * moonPower * moonAltBoost * 0.22,
    moonHue[1] * moonPower * moonAltBoost * 0.22,
    moonHue[2] * moonPower * moonAltBoost * 0.22,
  ];
  const moonShadowStrength = moonVisible ? moonPower * 0.4 * smoothstep(6.0, 28.0, moonPos.elevation) : 0;
  const sky = skyLight(el, pos.azimuth, moonPower, weather, sunContext.air, skyGlow), { mirror, high } = sky.tones;
  sun.skyTint = [mirror[0], mirror[1], mirror[2]];
  const byte = (c: Vec3): Vec3 => [c[0] * 255, c[1] * 255, c[2] * 255];
  const moonAmbientLift: Vec3 = [
    moonColor[0] * 0.12,
    moonColor[1] * 0.12,
    moonColor[2] * 0.16,
  ];
  const ambientWithMoon: Vec3 = [
    ambient[0] + moonAmbientLift[0],
    ambient[1] + moonAmbientLift[1],
    ambient[2] + moonAmbientLift[2],
  ];
  sun.ambient = ambientWithMoon;
  const { clock, lowSun, dusk, hue } = EVENING_SHADE;
  const evening = detailed
    ? smoothstep(clock[0], clock[1], daylight.minute) * (1 - smoothstep(lowSun[0], lowSun[1], el)) * (1 - smoothstep(dusk[0], dusk[1], daylight.minute)) * clearness
    : 0;
  if (evening > 0) {
    sun.evening = evening;
    sun.ambient = mix3(ambientWithMoon, scaled(hue, luma(ambientWithMoon) / luma(hue)), evening);
    sun.eveningSky = [ambientWithMoon[0] / sun.ambient[0], ambientWithMoon[1] / sun.ambient[1], ambientWithMoon[2] / sun.ambient[2]];
  }
  const gainWithMoon: Vec3 = [
    clamp((ambientWithMoon[0] + sunColor[0] * avgSun + moonColor[0]) * exposure, 0.25, 1.15),
    clamp((ambientWithMoon[1] + sunColor[1] * avgSun + moonColor[1]) * exposure, 0.25, 1.15),
    clamp((ambientWithMoon[2] + sunColor[2] * avgSun + moonColor[2]) * exposure, 0.25, 1.15),
  ];

  const moon: MoonLight | undefined = moonVisible ? {
    direction: [...moonPos.direction],
    elevation: moonPos.elevation,
    azimuth: moonPos.azimuth,
    color: moonColor,
    shadowStrength: moonShadowStrength,
    illuminated: moonLit,
    brightLimb: moonPos.brightLimb,
    north: [0, Math.sin(sunContext.lat * Math.PI / 180), -Math.cos(sunContext.lat * Math.PI / 180)],
    visible: true,
  } : undefined;

  return { gain: gainWithMoon, glow, center: rgbCss(byte(mirror)), edge: rgbCss(byte(high)), sun, ...(moon ? { moon } : {}), day: sunContext.dayOfYear, minute: daylight.minute, sky };
}
