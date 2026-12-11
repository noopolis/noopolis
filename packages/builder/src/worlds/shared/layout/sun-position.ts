// Standard NOAA/Meeus solar position calculation for any city latitude, longitude, date and local clock time.
// World coordinates match cityProjection (+X east, +Y up, +Z south). Pure maths: no DOM, no three.js.
import type { CityAir } from "@noopolis/model";

export interface SolarInput {
  /** Latitude in degrees north (-90 to 90). */
  lat: number;
  /** Longitude in degrees east (-180 to 180). */
  lon: number;
  /** 1-based day of year (1 = 1 January, 365 = 31 December; up to 366 in leap years). */
  dayOfYear: number;
  /** Local clock minutes since midnight (0..1440). */
  minute: number;
  /** Offset of the local clock from UTC in minutes (e.g. +540 for JST, +60 for CET). Takes precedence over timeZone. */
  utcOffsetMinutes?: number;
  /** IANA time zone (e.g. "Europe/Amsterdam", "Asia/Tokyo") resolved for the given date with DST. */
  timeZone?: string;
  /** Calendar year for Julian century precision (defaults to 2026). */
  year?: number;
}

export interface SolarPosition {
  /** Apparent solar elevation above the horizon in degrees (-90 to 90), with atmospheric refraction near horizon. */
  elevation: number;
  /** Solar azimuth in degrees clockwise from true North (0 = N, 90 = E, 180 = S, 270 = W). */
  azimuth: number;
  /** Unit vector pointing from the ground toward the sun in Noopolis world axes (+X east, +Y up, +Z south). */
  direction: readonly [number, number, number];
}

/** City location and calendar date passed into lighting so every city tracks its own sun arc. */
export interface SunContext {
  lat: number;
  lon: number;
  /** 1-based day of year (1 = 1 January). */
  dayOfYear: number;
  /** Local clock offset from UTC in minutes (e.g. +60 for CET, +540 for JST). Takes precedence over timeZone. */
  utcOffsetMinutes?: number;
  /** IANA time zone (e.g. "Europe/Amsterdam", "Asia/Tokyo") resolved for the session date with DST. */
  timeZone?: string;
  /** The city's own air (city.json `air`), which colours its sky and haze. */
  air?: CityAir | undefined;
}

const DEG = Math.PI / 180;
const RAD = 180 / Math.PI;
const DEFAULT_YEAR = 2026;
const MONTH_DAYS = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334] as const;

const mod = (n: number, period: number): number => ((n % period) + period) % period;
const clamp = (n: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, n));
const isLeapYear = (year: number): boolean => (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;

/** 1-based day of year for a Gregorian calendar date (month 1..12, day 1..31). */
export function dayOfYear(year: number, month: number, day: number): number {
  const base = MONTH_DAYS[clamp(Math.floor(month) - 1, 0, 11)] ?? 0;
  return base + day + (month > 2 && isLeapYear(year) ? 1 : 0);
}

/** Standard solar-meridian UTC offset in minutes from longitude (nearest 15-degree zone). */
export function standardUtcOffsetMinutes(lon: number): number {
  return Math.round(lon / 15) * 60;
}

const zoneFormatters = new Map<string, Intl.DateTimeFormat>();

function zoneFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = zoneFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    zoneFormatters.set(timeZone, formatter);
  }
  return formatter;
}

function offsetAtUtcMs(timeZone: string, utcMs: number): number {
  const parts = zoneFormatter(timeZone).formatToParts(new Date(utcMs));
  let year = 0, month = 1, day = 1, hour = 0, minute = 0, second = 0;
  for (const part of parts) {
    if (part.type === "year") year = Number(part.value);
    else if (part.type === "month") month = Number(part.value);
    else if (part.type === "day") day = Number(part.value);
    else if (part.type === "hour") hour = Number(part.value) % 24;
    else if (part.type === "minute") minute = Number(part.value);
    else if (part.type === "second") second = Number(part.value);
  }
  const localAsUtcMs = Date.UTC(year, month - 1, day, hour, minute, second);
  return Math.round((localAsUtcMs - utcMs) / 60_000);
}

// The last offset asked of each zone. The live view asks every frame, and a clock changes only on a whole minute,
// so one Intl lookup serves every frame within the same local minute.
const lastOffsets = new Map<string, { year: number; doy: number; minute: number; offset: number }>();

/** Local clock UTC offset in minutes for an IANA time zone on a given date and local minute, handling DST. */
export function timeZoneUtcOffsetMinutes(timeZone: string, year: number, doy: number, minute: number): number {
  const whole = Math.floor(minute);
  const last = lastOffsets.get(timeZone);
  if (last && last.year === year && last.doy === doy && last.minute === whole) return last.offset;
  const nominalUtcMs = Date.UTC(year, 0, 1, 0, 0, 0) + ((doy - 1) * 1440 + whole) * 60_000;
  const guess = offsetAtUtcMs(timeZone, nominalUtcMs);
  const offset = offsetAtUtcMs(timeZone, nominalUtcMs - guess * 60_000);
  if (last) Object.assign(last, { year, doy, minute: whole, offset });
  else lastOffsets.set(timeZone, { year, doy, minute: whole, offset });
  return offset;
}

// NOAA atmospheric refraction correction in degrees for geometric elevation `el` (degrees).
function refractionDegrees(el: number): number {
  if (el > 85) return 0;
  if (el > 5) {
    const t = Math.tan(el * DEG);
    return (58.1 / t - 0.07 / (t ** 3) + 0.000086 / (t ** 5)) / 3600;
  }
  if (el > -0.575) {
    return (1735 + el * (-518.2 + el * (103.4 + el * (-12.79 + el * 0.711)))) / 3600;
  }
  return (-20.774 / Math.tan(el * DEG)) / 3600;
}

// Core NOAA/Meeus solar ephemeris from Julian Day (UT) and geographic coordinates.
function solarAtJulianDay(lat: number, lon: number, jd: number): SolarPosition {
  const t = (jd - 2451545.0) / 36525.0;
  const l0 = mod(280.46646 + t * (36000.76983 + 0.0003032 * t), 360);
  const m = 357.52911 + t * (35999.05029 - 0.0001537 * t);
  const mRad = m * DEG;
  const ecc = 0.016708634 - t * (0.000042037 + 0.0000001267 * t);
  const center =
    Math.sin(mRad) * (1.914602 - t * (0.004817 + 0.000014 * t)) +
    Math.sin(2 * mRad) * (0.019993 - 0.000101 * t) +
    Math.sin(3 * mRad) * 0.000289;
  const trueLon = l0 + center;
  const omega = 125.04 - 1934.136 * t;
  const apparentLon = trueLon - 0.00569 - 0.00478 * Math.sin(omega * DEG);
  const eps0 = 23 + (26 + (21.448 - t * (46.815 + t * (0.00059 - t * 0.001813))) / 60) / 60;
  const eps = eps0 + 0.00256 * Math.cos(omega * DEG);
  const epsRad = eps * DEG;
  const sinDec = Math.sin(epsRad) * Math.sin(apparentLon * DEG);
  const dec = Math.asin(clamp(sinDec, -1, 1));

  const y = Math.tan(epsRad / 2) ** 2;
  const l0Rad = l0 * DEG;
  const eqTime = 4 * RAD * (
    y * Math.sin(2 * l0Rad) -
    2 * ecc * Math.sin(mRad) +
    4 * ecc * y * Math.sin(mRad) * Math.cos(2 * l0Rad) -
    0.5 * y * y * Math.sin(4 * l0Rad) -
    1.25 * ecc * ecc * Math.sin(2 * mRad)
  );

  // Fractional UTC minutes of day from Julian Day (JD integer + 0.5 is 00:00 UTC).
  const utcMinutes = mod((jd + 0.5) * 1440, 1440);
  const trueSolarTime = mod(utcMinutes + eqTime + 4 * lon, 1440);
  const hourAngleDeg = trueSolarTime / 4 - 180;
  const ha = hourAngleDeg * DEG;
  const latRad = lat * DEG;

  const sinAlt = clamp(Math.sin(latRad) * Math.sin(dec) + Math.cos(latRad) * Math.cos(dec) * Math.cos(ha), -1, 1);
  const geomElevation = Math.asin(sinAlt) * RAD;
  const elevation = geomElevation + (geomElevation > -1.0 ? refractionDegrees(geomElevation) : 0);

  // Azimuth clockwise from North: 0 = N, 90 = E, 180 = S, 270 = W.
  const azimuth = mod(Math.atan2(-Math.sin(ha), Math.tan(dec) * Math.cos(latRad) - Math.cos(ha) * Math.sin(latRad)) * RAD, 360);

  // World unit vector toward sun: +X east, +Y up, +Z south.
  const elRad = elevation * DEG;
  const azRad = azimuth * DEG;
  const cosEl = Math.cos(elRad);
  const direction: readonly [number, number, number] = [
    cosEl * Math.sin(azRad),
    Math.sin(elRad),
    -cosEl * Math.cos(azRad),
  ];

  return { elevation, azimuth, direction };
}

/** Solar position for an exact UTC instant (JavaScript Date). */
export function solarPositionAtDate(lat: number, lon: number, date: Date): SolarPosition {
  const jd = date.getTime() / 86_400_000 + 2440587.5;
  return solarAtJulianDay(lat, lon, jd);
}

/** Solar position from latitude, longitude, 1-based day of year, local minute and optional time zone or UTC offset. */
export function solarPosition({ lat, lon, dayOfYear: doy, minute, utcOffsetMinutes, timeZone, year = DEFAULT_YEAR }: SolarInput): SolarPosition {
  const offset = utcOffsetMinutes ?? (timeZone ? timeZoneUtcOffsetMinutes(timeZone, year, doy, minute) : standardUtcOffsetMinutes(lon));
  const jan1UtcMs = Date.UTC(year, 0, 1, 0, 0, 0);
  const instantMs = jan1UtcMs + ((doy - 1) * 1440 + minute - offset) * 60_000;
  const jd = instantMs / 86_400_000 + 2440587.5;
  return solarAtJulianDay(lat, lon, jd);
}
