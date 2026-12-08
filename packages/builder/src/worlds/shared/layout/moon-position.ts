// Low-precision lunar position and illuminated fraction for a city latitude, longitude, date and local time.
// Ephemeris follows Jean Meeus, Astronomical Algorithms, 2nd ed., Willmann-Bell, 1998, Chapter 47 (truncated periodic series).
// World axes match cityProjection (+X east, +Y up, +Z south). Pure maths: no DOM, no three.js.

import {
  solarPosition,
  solarPositionAtDate,
  timeZoneUtcOffsetMinutes,
  standardUtcOffsetMinutes,
  type SolarInput,
} from "./sun-position.ts";

export interface LunarPosition {
  /** Apparent elevation above the horizon in degrees. */
  elevation: number;
  /** Azimuth clockwise from North in degrees. */
  azimuth: number;
  /** Unit vector toward the moon in Noopolis world axes. */
  direction: readonly [number, number, number];
  /** Illuminated fraction 0..1 (0 at new moon, 1 at full). */
  illuminated: number;
  /** Angle in radians from bright limb toward the sun, in the horizontal plane (for sky disc). */
  brightLimb: number;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const DEFAULT_YEAR = 2026;

const mod = (n: number, period: number): number => ((n % period) + period) % period;
const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));

function julianDayFromInstantMs(ms: number): number {
  return ms / 86_400_000 + 2440587.5;
}

/** Geocentric ecliptic longitude (deg), latitude (deg) and distance (km) from the truncated Meeus lunar theory. */
function lunarGeocentric(jd: number): { lonDeg: number; latDeg: number; distKm: number } {
  const T = (jd - 2451545.0) / 36525.0;
  const Lp = mod(218.3164477 + 481267.88123421 * T, 360);
  const D = mod(297.8501921 + 445267.1114034 * T, 360);
  const M = mod(357.5291092 + 35999.0502909 * T, 360);
  const Mp = mod(134.9633964 + 477198.8675055 * T, 360);
  const F = mod(93.2720950 + 483202.0175233 * T, 360);
  const E = 1 - 0.002516 * T - 0.0000074 * T * T;
  const Mr = M * DEG;
  const Mpr = Mp * DEG;
  const Dr = D * DEG;
  const Fr = F * DEG;
  const Em = E * Mr;

  const lonDeg = Lp
    + 6.288750 * Math.sin(Mpr)
    + 1.274018 * Math.sin(2 * Dr - Mpr)
    + 0.658309 * Math.sin(2 * Dr)
    + 0.213616 * Math.sin(2 * Mpr)
    - 0.185596 * Math.sin(Em)
    - 0.114336 * Math.sin(2 * Fr)
    + 0.058793 * Math.sin(2 * Dr - 2 * Mpr)
    + 0.057212 * Math.sin(2 * Dr - Em - Mpr)
    + 0.053320 * Math.sin(2 * Dr + Mpr)
    + 0.045874 * Math.sin(2 * Dr - Em)
    + 0.041024 * Math.sin(Mpr - Em)
    - 0.034718 * Math.sin(Dr)
    - 0.030465 * Math.sin(Em + Mpr)
    + 0.015326 * Math.sin(2 * Dr - 2 * Fr)
    - 0.012528 * Math.sin(2 * Fr + Mpr)
    - 0.010980 * Math.sin(2 * Fr - Mpr);

  const latDeg = 5.128189 * Math.sin(Fr)
    + 0.280606 * Math.sin(Mpr + Fr)
    + 0.277693 * Math.sin(Mpr - Fr)
    + 0.173238 * Math.sin(2 * Dr - Fr)
    + 0.055413 * Math.sin(2 * Dr + Fr - Mpr)
    + 0.046272 * Math.sin(2 * Dr - Fr - Mpr);

  const distKm = 385000.56
    - 20905.355 * Math.cos(Mpr)
    - 3699.111 * Math.cos(2 * Dr - Mpr)
    - 2955.968 * Math.cos(2 * Dr)
    - 569.925 * Math.cos(2 * Mpr);

  return { lonDeg: mod(lonDeg, 360), latDeg, distKm };
}

function obliquityDeg(T: number): number {
  return 23.439291 - 0.0130042 * T;
}

function greenwichMeanSiderealDeg(jd: number): number {
  const T = (jd - 2451545.0) / 36525.0;
  const theta = 280.46061837 + 360.98564736629 * (jd - 2451545.0)
    + 0.000387933 * T * T - (T * T * T) / 38_710_000;
  return mod(theta, 360);
}

function lunarHorizontal(lat: number, lon: number, jd: number): { elevation: number; azimuth: number } {
  const T = (jd - 2451545.0) / 36525.0;
  const { lonDeg, latDeg } = lunarGeocentric(jd);
  const eps = obliquityDeg(T) * DEG;
  const lonRad = lonDeg * DEG;
  const latRad = latDeg * DEG;
  const sinDec = Math.sin(latRad) * Math.cos(eps) + Math.cos(latRad) * Math.sin(eps) * Math.sin(lonRad);
  const dec = Math.asin(clamp(sinDec, -1, 1));
  const y = Math.sin(lonRad) * Math.cos(eps) - Math.tan(latRad) * Math.sin(eps);
  const x = Math.cos(lonRad);
  const raDeg = mod(Math.atan2(y, x) * RAD, 360);

  const lstDeg = mod(greenwichMeanSiderealDeg(jd) + lon, 360);
  const haDeg = mod(lstDeg - raDeg + 540, 360) - 180;
  const ha = haDeg * DEG;
  const latR = lat * DEG;

  const sinAlt = clamp(Math.sin(latR) * Math.sin(dec) + Math.cos(latR) * Math.cos(dec) * Math.cos(ha), -1, 1);
  const elevation = Math.asin(sinAlt) * RAD;
  const azimuth = mod(Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(latR) - Math.cos(ha) * Math.sin(latR)) * RAD, 360);
  return { elevation, azimuth };
}

function directionFromHorizon(elevation: number, azimuth: number): readonly [number, number, number] {
  const el = elevation * DEG;
  const az = azimuth * DEG;
  const cosEl = Math.cos(el);
  return [cosEl * Math.sin(az), Math.sin(el), -cosEl * Math.cos(az)];
}

function illuminatedFraction(
  moonDir: readonly [number, number, number],
  sunDir: readonly [number, number, number],
): number {
  let dot = moonDir[0] * sunDir[0] + moonDir[1] * sunDir[1] + moonDir[2] * sunDir[2];
  dot = clamp(dot, -1, 1);
  const elongation = Math.acos(dot);
  return (1 - Math.cos(elongation)) / 2;
}

function brightLimbAngle(
  moonDir: readonly [number, number, number],
  sunDir: readonly [number, number, number],
): number {
  const mx = moonDir[0];
  const mz = moonDir[2];
  const sx = sunDir[0];
  const sz = sunDir[2];
  return Math.atan2(sz - mz, sx - mx);
}

function lunarAtJulianDay(lat: number, lon: number, jd: number): LunarPosition {
  const { elevation, azimuth } = lunarHorizontal(lat, lon, jd);
  const direction = directionFromHorizon(elevation, azimuth);
  const sun = solarPositionAtDate(lat, lon, new Date((jd - 2440587.5) * 86_400_000));
  const illuminated = illuminatedFraction(direction, sun.direction);
  const brightLimb = brightLimbAngle(direction, sun.direction);
  return { elevation, azimuth, direction, illuminated, brightLimb };
}

/** Moon position for an exact UTC instant. */
export function lunarPositionAtDate(lat: number, lon: number, date: Date): LunarPosition {
  return lunarAtJulianDay(lat, lon, julianDayFromInstantMs(date.getTime()));
}

/** Moon position from latitude, longitude, day of year, local minute and optional time zone or UTC offset. */
export function lunarPosition(input: SolarInput): LunarPosition {
  const {
    lat, lon, dayOfYear: doy, minute, utcOffsetMinutes, timeZone, year = DEFAULT_YEAR,
  } = input;
  const offset = utcOffsetMinutes ?? (timeZone ? timeZoneUtcOffsetMinutes(timeZone, year, doy, minute) : standardUtcOffsetMinutes(lon));
  const jan1UtcMs = Date.UTC(year, 0, 1, 0, 0, 0);
  const instantMs = jan1UtcMs + ((doy - 1) * 1440 + minute - offset) * 60_000;
  const jd = julianDayFromInstantMs(instantMs);
  const moon = lunarAtJulianDay(lat, lon, jd);
  const sun = solarPosition({
    lat, lon, dayOfYear: doy, minute, year,
    ...(utcOffsetMinutes !== undefined ? { utcOffsetMinutes } : {}),
    ...(timeZone ? { timeZone } : {}),
  });
  return {
    ...moon,
    illuminated: illuminatedFraction(moon.direction, sun.direction),
    brightLimb: brightLimbAngle(moon.direction, sun.direction),
  };
}