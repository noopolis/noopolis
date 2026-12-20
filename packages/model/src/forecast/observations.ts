// Ground readings as both forecast methods read them: one shape for the run's own weather and for real station
// records. The KNMI reader turns an hourly station file (UT hours) into local readings on the Amsterdam clock.
import { RAIN_SCALE } from "../project/weather-field.ts";

/** One reading. `from` is where the wind comes from in degrees (NaN in calm or variable air). */
export interface WeatherObservation {
  /** Days since 1970-01-01 for real records, the run's day for a simulation. */
  day: number;
  /** Local minute of the day, 0 to 1439. */
  minute: number;
  /** Cloud cover 0 to 1. */
  cloud: number;
  from: number;
  /** Mean wind speed in m/s. */
  wind: number;
  /** Relative humidity 0 to 1. */
  humidity: number;
  /** Air temperature in degrees Celsius. */
  temperature: number;
  /** Rain over the last reading's span in mm/h. */
  precip: number;
}

/** Measurable rain, as stations count it: 0.1 mm in an hour. */
export const RAIN_MM = 0.1;
export const raining = (o: Pick<WeatherObservation, "precip">): boolean => o.precip >= RAIN_MM;

/**
 * A run's weather sample at a local day and minute. Its `wind` is a level, the speed over 14 m/s (weather_wind in
 * weather-generator.ts), and `direction` is where the wind blows toward. Rain is `precip` in mm/h, else read back from
 * the 0 to 1 `rain` level (1 - exp(-mm/h / RAIN_SCALE)).
 */
export interface RunWeather { cloud: number; wind: number; direction: number; rain: number; humidity?: number | undefined; temperature?: number | undefined; precip?: number | undefined }
export const RUN_WIND_FULL_SCALE = 14;

export function fromRunWeather(day: number, minute: number, w: RunWeather): WeatherObservation {
  const wind = w.wind * RUN_WIND_FULL_SCALE;
  const precip = w.precip ?? (w.rain > 0 ? -RAIN_SCALE * Math.log(Math.max(1e-6, 1 - Math.min(w.rain, 0.999))) : 0);
  return {
    day, minute, cloud: w.cloud, from: wind >= 0.5 ? (w.direction + 180) % 360 : Number.NaN, wind,
    humidity: w.humidity ?? Number.NaN, temperature: w.temperature ?? Number.NaN, precip,
  };
}

/** Days since 1970-01-01 of a calendar date. */
export const dayOf = (year: number, month: number, date: number): number => Math.floor(Date.UTC(year, month - 1, date) / 86_400_000);
/** The calendar date of a day number, as YYYY-MM-DD. */
export const dateOf = (day: number): string => new Date(day * 86_400_000).toISOString().slice(0, 10);

/** Hours Amsterdam is ahead of UT on a day: CEST from the last Sunday of March to the last Sunday of October. */
export function amsterdamOffset(day: number): number {
  const year = new Date(day * 86_400_000).getUTCFullYear();
  const lastSunday = (month: number): number => {
    const last = dayOf(year, month + 1, 0);
    return last - new Date(last * 86_400_000).getUTCDay();
  };
  return day >= lastSunday(3) && day < lastSunday(10) ? 2 : 1;
}

const num = (raw: string | undefined): number | null => {
  const text = raw?.trim();
  return text ? Number(text) : null;
};

/**
 * Readings from a KNMI hourly station file (uurgeg): each row is the hour ending at HH UT, moved to Amsterdam time.
 * Rows missing cloud, wind, humidity or rain are skipped; the change of clocks is taken on the row's own day.
 */
export function readKnmiHourly(text: string): WeatherObservation[] {
  const out: WeatherObservation[] = [];
  for (const line of text.split("\n")) {
    if (!line.trim() || line.startsWith("#")) continue;
    const cells = line.split(",");
    const ymd = cells[1]?.trim(), hh = num(cells[2]);
    if (!ymd || ymd.length !== 8 || hh === null) continue;
    const [dd, fh, t, rh, n, u] = [num(cells[3]), num(cells[4]), num(cells[7]), num(cells[13]), num(cells[16]), num(cells[17])];
    if (dd === null || fh === null || rh === null || n === null || u === null || t === null) continue;
    const utDay = dayOf(Number(ymd.slice(0, 4)), Number(ymd.slice(4, 6)), Number(ymd.slice(6, 8)));
    const local = hh * 60 + amsterdamOffset(utDay) * 60;
    out.push({
      day: utDay + Math.floor(local / 1440), minute: local % 1440, cloud: Math.min(n, 8) / 8,
      from: dd === 0 || dd === 990 ? Number.NaN : dd % 360, wind: fh / 10, humidity: u / 100, temperature: t / 10,
      precip: rh < 0 ? 0 : rh / 10,
    });
  }
  return out;
}

/** Readings grouped by day, each day's in time order. */
export function byDay(readings: readonly WeatherObservation[]): Map<number, WeatherObservation[]> {
  const days = new Map<number, WeatherObservation[]>();
  for (const r of readings) {
    const list = days.get(r.day) ?? [];
    list.push(r);
    days.set(r.day, list);
  }
  for (const list of days.values()) list.sort((a, b) => a.minute - b.minute);
  return days;
}

/** The last reading at or before `minute`, or undefined. */
export const lastAt = (day: readonly WeatherObservation[], minute: number): WeatherObservation | undefined =>
  day.filter((r) => r.minute <= minute).at(-1);
