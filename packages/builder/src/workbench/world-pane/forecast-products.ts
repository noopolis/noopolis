// What the weather office has to say about one run day, from its log: the modern 11:00 bulletin, the ancient noon
// announcement and, once dusk has passed, both against the rain that fell. Every part that lacks its readings says
// why instead of showing a number. The calendar day is the one the run's weather simulates.
import { parseDocument } from "yaml";
import {
  ancientForecast, climatePreset, firstRainAfter, forecastState, ISSUE_MINUTE, judgeDay, lastAt, modernForecast, normalizeForecast, READINGS_MINUTE,
  simulationSource, sunriseReading, type AncientForecast, type DayVerdict, type ModernForecast, type SimWorld, type Society,
} from "@noopolis/model";
import type { ForecastLog } from "./forecast-log.ts";

export interface ForecastDay {
  day: number;
  /** "Today", "Yesterday" or "Day 3", from where the clock is. */
  when: string;
  /** The simulated calendar day, "16 Apr", or null when the run's weather has none. */
  date: string | null;
  readings: number;
  modern: ModernForecast | null;
  ancient: AncientForecast | null;
  /** Why a part is missing, keyed by part. */
  why: { modern?: string; ancient?: string; verdict?: string };
  sunrise?: number;
  dusk?: number;
  /** First rain after 11:00 and before dusk (or before now, while the day runs). */
  rainAt: number | null;
  verdict: DayVerdict | null;
  /** Whether the clock is past dusk on this day, so the outcome is known. */
  closed: boolean;
}

export interface ForecastWait { wait: string; readings: number }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const clockText = (minute: number): string => {
  const m = Math.floor(minute);
  return String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};

// The run's forecast settings, normalized, or null when it has none it can read.
function runForecast(project: Society): ReturnType<typeof normalizeForecast> | null {
  try {
    const state = forecastState(project, parseDocument(simulationSource(project)).toJS() as SimWorld);
    return state.forecast ? normalizeForecast(state.forecast) : null;
  } catch {
    return null;
  }
}

/** The day of the year (0 = 1 January) the run's weather starts on, or null when it has none (off or authored). */
export function weatherDayOfYear(project: Society): number | null {
  const full = runForecast(project);
  if (!full || (full.mode !== "climate" && full.mode !== "today")) return null;
  if (full.mode === "today") {
    const at = typeof full.observed === "object" && full.observed && "at" in full.observed ? String(full.observed.at) : "";
    const date = new Date(at.slice(0, 10) + "T00:00:00Z");
    return Number.isNaN(date.getTime()) ? null : Math.floor((date.getTime() - Date.UTC(date.getUTCFullYear(), 0, 1)) / 86_400_000);
  }
  return typeof full.day === "number" ? full.day : null;
}

export interface Calibration {
  /** Where the modern method was fitted and its accuracy measured: always Schiphol. */
  source: string;
  /** Whether the run's weather is Amsterdam's, the climate Schiphol records. */
  local: boolean;
  /** The row value: short. */
  short: string;
  /** The full limit, where a forecast is read. */
  limit: string;
}

/** Where the bulletin's numbers come from, and what they do not claim for this run's weather. */
export function calibration(project: Society): Calibration {
  const full = runForecast(project);
  const id = full?.mode === "climate" ? full.preset : undefined;
  const place = id ? climatePreset(id)?.name : undefined;
  const local = id === "amsterdam";
  const source = "KNMI Schiphol hourly records, 2011 to 2022";
  const short = local ? "Schiphol records · Amsterdam" : `Schiphol records · Not checked for ${place ?? "this weather"}`;
  const limit = local
    ? `Fitted on ${source}. Accuracy was measured at Schiphol, on 2023 to 2026.`
    : `Fitted on ${source}. No accuracy is claimed for ${place ?? "this run's weather"}: it was measured at Schiphol only.`;
  return { source, local, short, limit };
}

const dateText = (dayOfYear: number): string => {
  const date = new Date(Date.UTC(2025, 0, 1 + (dayOfYear % 365)));
  return `${date.getUTCDate()} ${MONTHS[date.getUTCMonth()] ?? ""}`;
};

/** The day the office reports on: today once 11:00 has passed, else yesterday; null with the reason before any. */
export function forecastDay(project: Society, log: ForecastLog, startDay = weatherDayOfYear(project)): ForecastDay | ForecastWait {
  const now = log.now;
  if (!now) return { wait: "Play the run. The weather office takes a reading every 15 minutes.", readings: 0 };
  const day = now.minute >= ISSUE_MINUTE ? now.day : now.day - 1;
  const logged = log.day(day);
  if (day < 0 || !logged.readings.length) return { wait: `The first bulletin is issued at 11:00, from the 10:45 readings.`, readings: log.size };
  const doy = startDay === null ? null : startDay + day;
  const passed = (minute: number): boolean => now.day > day || now.minute >= minute;
  const why: ForecastDay["why"] = {};
  // A run that began this day after a reading a method needs: say so, instead of blaming a jump.
  const late = (minute: number): string | null => log.first && log.first.day === day && log.first.minute > minute
    ? `The run began at ${clockText(log.first.minute)}, after the ${clockText(minute)} reading it needs. Tomorrow's report is the first.` : null;
  let modern: ModernForecast | null = null, ancient: AncientForecast | null = null;
  if (doy === null) why.modern = "This run's weather has no calendar day, so the bulletin has no season to read.";
  else {
    try { modern = modernForecast(logged.readings, doy); } catch { why.modern = late(READINGS_MINUTE - 180) ?? `No readings at ${clockText(READINGS_MINUTE)} and three hours before: the clock jumped past them.`; }
  }
  if (!passed(12 * 60)) why.ancient = "The announcer reads the vane and the sky at noon.";
  else if (logged.sunrise === undefined) why.ancient = log.first?.day === day && log.first.minute > 0
    ? `The run began at ${clockText(log.first.minute)} in daylight, after sunrise. Tomorrow's call is the first.` : "No sunrise was seen in this run's light, so there is no morning reading.";
  else {
    try { ancient = ancientForecast(sunriseReading(logged.readings, logged.sunrise), lastAt(logged.readings, 12 * 60)); } catch { why.ancient = "No reading at sunrise or noon: the clock jumped past it."; }
  }
  const closed = logged.dusk !== undefined && passed(logged.dusk);
  const end = closed && logged.dusk !== undefined ? logged.dusk : now.day > day ? 24 * 60 : now.minute;
  const rainAt = firstRainAfter(logged.readings, ISSUE_MINUTE, end);
  let verdict: DayVerdict | null = null;
  if (!closed) why.verdict = logged.dusk === undefined && now.day > day ? "No dusk was seen in this run's light." : "The outcome is known at dusk.";
  else verdict = judgeDay(logged.readings, ancient, modern, ISSUE_MINUTE, logged.dusk ?? 24 * 60);
  return {
    day, when: day === now.day ? "Today" : day === now.day - 1 ? "Yesterday" : `Day ${day + 1}`, date: doy === null ? null : dateText(doy),
    readings: logged.readings.length, modern, ancient, why, rainAt, verdict, closed,
    ...(logged.sunrise !== undefined && { sunrise: logged.sunrise }), ...(logged.dusk !== undefined && { dusk: logged.dusk }),
  };
}

export const isWait = (value: ForecastDay | ForecastWait): value is ForecastWait => "wait" in value;

/** The bulletin's headline, from the chance at its wettest hour. */
export function headline(modern: ModernForecast): string {
  const peak = modern.peak.chance;
  return peak >= 0.6 ? "Rain likely this afternoon" : peak >= 0.3 ? "Showers possible this afternoon" : "A dry afternoon ahead";
}

export const percent = (chance: number): string => `${Math.round(chance * 100)}%`;
