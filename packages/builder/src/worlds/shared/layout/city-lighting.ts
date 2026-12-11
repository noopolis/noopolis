import { lamplight } from "./scene-light.ts";
import type { Vec3 } from "./scene-camera.ts";
import { lunarPosition } from "./moon-position.ts";
import { solarPosition, type SunContext } from "./sun-position.ts";

export type { SunContext };

/** Directional sun, sky ambient, shadow and colour-grading parameters derived from solar elevation and weather. */
export interface SunLight {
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
  /** Sky/horizon tint RGB matched to sun elevation for haze, fog and water Fresnel reflection. */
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
  visible: boolean;
}

// One lighting palette drives the streets, interiors, shadows and sky in both painters.
// `center` and `edge` are the sky's CSS colours; the neutral light has none.
export interface CityLight { gain: Vec3; glow: number; center?: string; edge?: string; sun?: SunLight; moon?: MoonLight; day?: number }
export interface DaylightLevel { light?: number | undefined; minute?: number | undefined }
export interface CloudCover { cloud: number; sun: number; rain?: number | undefined; fog?: number | undefined }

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
export function cityLighting(daylight: DaylightLevel | null | undefined, weather?: CloudCover | null, sunContext?: SunContext | null): CityLight {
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

  // Direct sun hue shifts from deep golden-amber near the horizon to crisp warm white at high elevation.
  const lowSunHue: Vec3 = [1.22, 0.54, 0.19];
  const midSunHue: Vec3 = [1.08, 0.78, 0.46];
  const highSunHue: Vec3 = [1.0, 0.95, 0.87];
  const sunHue = real < 10
    ? mix3(lowSunHue, midSunHue, smoothstep(1.0, 10.0, real))
    : mix3(midSunHue, highSunHue, smoothstep(10.0, 28.0, real));
  const directPower = mix(1.06, 0.72, smoothstep(5.0, 35.0, el)) * sunAbove * clearness;
  const sunColor: Vec3 = [sunHue[0] * directPower, sunHue[1] * directPower, sunHue[2] * directPower];

  // Ambient / shadow fill: deep night matches legacy [0.36, 0.45, 0.66]; blue hour lifts cool cobalt;
  // clear golden hour casts cool slate-blue shadows; clear midday casts soft sky-blue shadows;
  // overcast/rain replaces direct sunlight with cool diffuse daytime sky fill.
  const nightAmbient: Vec3 = [0.36, 0.45, 0.66];
  const blueAmbient: Vec3 = [0.35, 0.48, 0.79];
  const goldenShadow: Vec3 = [0.37, 0.43, 0.60];
  const dayShadow: Vec3 = [0.49, 0.55, 0.65];
  const overcastFill: Vec3 = [0.76 - 0.14 * rain, 0.80 - 0.13 * rain, 0.85 - 0.10 * rain];

  let clearAmbient = mix3(nightAmbient, blueAmbient, blueHour);
  clearAmbient = mix3(clearAmbient, goldenShadow, smoothstep(-1.0, 4.0, el) * (1 - smoothstep(10.0, 24.0, el)));
  clearAmbient = mix3(clearAmbient, dayShadow, smoothstep(10.0, 26.0, el));
  const ambient = mix3(clearAmbient, overcastFill, overcast * dayAmount);

  // Shadow strength ramps smoothly above horizon and softens/vanishes in overcast or rain.
  const shadowStrength = smoothstep(0.0, 4.0, el) * clearness;

  // Elevation-based exposure: mild lift during golden hour, neutral at noon and night.
  const exposure = 1.0 + 0.14 * golden - 0.03 * smoothstep(25.0, 65.0, el);

  // Shadow projection direction shares azimuth but clamps minimum elevation to 6.5 deg for crisp long shadows.
  const shadowEl = Math.max(real, MIN_SHADOW_ELEVATION) * DEG;
  const azRad = pos.azimuth * DEG;
  const cosSh = Math.cos(shadowEl);
  const shadowDirection: Vec3 = [cosSh * Math.sin(azRad), Math.sin(shadowEl), -cosSh * Math.cos(azRad)];

  // Sky gradient (CSS center/edge) and atmospheric fog/water reflection tint matched to solar elevation.
  const nightCenter: Vec3 = [20, 28, 50], nightEdge: Vec3 = [10, 14, 28];
  const blueCenter: Vec3 = [34, 58, 108], blueEdge: Vec3 = [14, 24, 58];
  const goldCenter: Vec3 = [176, 104, 58], goldEdge: Vec3 = [46, 52, 90];
  const dayCenter: Vec3 = [70, 96, 128], dayEdge: Vec3 = [30, 44, 68];
  const cloudCenter: Vec3 = [60 - 12 * rain, 65 - 12 * rain, 74 - 10 * rain];
  const cloudEdge: Vec3 = [34 - 8 * rain, 38 - 8 * rain, 45 - 6 * rain];

  let cCenter = mix3(nightCenter, blueCenter, blueHour);
  cCenter = mix3(cCenter, goldCenter, goldenArc * (1 - 0.72 * overcast));
  cCenter = mix3(cCenter, dayCenter, smoothstep(10.0, 28.0, el));
  cCenter = mix3(cCenter, cloudCenter, overcast * dayAmount);

  let cEdge = mix3(nightEdge, blueEdge, blueHour);
  cEdge = mix3(cEdge, goldEdge, goldenArc * (1 - 0.72 * overcast));
  cEdge = mix3(cEdge, dayEdge, smoothstep(10.0, 28.0, el));
  cEdge = mix3(cEdge, cloudEdge, overcast * dayAmount);

  const skyTint: Vec3 = [cCenter[0] / 255, cCenter[1] / 255, cCenter[2] / 255];

  // Effective average gain for the 2D software fallback painter.
  const avgSun = 0.55 * smoothstep(0.0, 35.0, el) + 0.35 * sunAbove;

  const sun: SunLight = {
    // A real sun under that floor would light the city from below the horizon while the simulation's day is up.
    direction: real >= MIN_SHADOW_ELEVATION ? pos.direction : shadowDirection,
    shadowDirection,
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
  const moonAltBoost = mix(0.35, 1.0, smoothstep(4.0, 35.0, moonPos.elevation));
  const moonColor: Vec3 = [
    moonHue[0] * moonPower * moonAltBoost * 1.55,
    moonHue[1] * moonPower * moonAltBoost * 1.55,
    moonHue[2] * moonPower * moonAltBoost * 1.55,
  ];
  const moonShadowStrength = moonVisible ? moonPower * 0.4 * smoothstep(6.0, 28.0, moonPos.elevation) : 0;
  const moonGlow = moonPower * 26;
  const skyCenter: Vec3 = [cCenter[0] + moonGlow * 0.55, cCenter[1] + moonGlow * 0.7, cCenter[2] + moonGlow];
  const skyEdge: Vec3 = [cEdge[0] + moonGlow * 0.35, cEdge[1] + moonGlow * 0.45, cEdge[2] + moonGlow * 0.7];
  sun.skyTint = [skyCenter[0] / 255, skyCenter[1] / 255, skyCenter[2] / 255];
  const moonAmbientLift: Vec3 = [
    moonColor[0] * 0.22,
    moonColor[1] * 0.22,
    moonColor[2] * 0.26,
  ];
  const ambientWithMoon: Vec3 = [
    ambient[0] + moonAmbientLift[0],
    ambient[1] + moonAmbientLift[1],
    ambient[2] + moonAmbientLift[2],
  ];
  sun.ambient = ambientWithMoon;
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
    visible: true,
  } : undefined;

  return { gain: gainWithMoon, glow, center: rgbCss(skyCenter), edge: rgbCss(skyEdge), sun, ...(moon ? { moon } : {}), day: sunContext.dayOfYear };
}
