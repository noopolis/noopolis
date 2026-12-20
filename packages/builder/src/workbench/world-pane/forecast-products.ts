// What the weather office has to say about one run day, from its log: the modern 11:00 bulletin, the ancient noon
// announcement and, once dusk has passed, both against the rain that fell. Every part that lacks its readings says
// why instead of showing a number. The calendar day is the one the run's weather simulates.
import { parseDocument } from "yaml";
import {
  ancientForecast, climatePreset, firstRainAfter, forecastState, ISSUE_MINUTE, judgeDay, lastAt, modernForecast, normalizeForecast, READINGS_MINUTE,
  simulationSource, type AncientForecast, type WeatherObservation, type DayVerdict, type ModernForecast, type SimWorld, type Society,
} from "@noopolis/model";
import { ISSUE_TIMES, type ForecastLog, type Issued } from "./forecast-log.ts";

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
  /** When each reading a method read was actually taken (clock minutes, to the second). */
  observed: { modern?: { earlier: number; now: number }; sunrise?: number; noon?: number };
  /** When each report was actually issued: the clock frame that reached 11:00 or noon. */
  issued: { modern?: number; ancient?: number };
  /** Which issue each report is: its id for the run and the tick that issued it, once it stands. */
  issue: { modern?: { id: string; tick: number }; ancient?: { id: string; tick: number } };
}

export interface ForecastWait { wait: string; readings: number }

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
export const clockText = (minute: number): string => {
  const m = Math.floor(minute);
  return String(Math.floor(m / 60) % 24).padStart(2, "0") + ":" + String(m % 60).padStart(2, "0");
};

/** A reading's own time: "10:45" on the minute, "10:44:55" when it was taken between minutes. */
export const clockTime = (minute: number): string => {
  const seconds = Math.round((minute - Math.floor(minute)) * 60);
  return seconds === 0 || seconds === 60 ? clockText(Math.round(minute)) : `${clockText(minute)}:${String(seconds).padStart(2, "0")}`;
};

/** How fresh a run reading must be for its mark: one quarter. */
const RUN_WINDOW = 15;

/** The latest reading at or before a mark, if it was taken within the quarter before it. */
function readingAt(readings: readonly WeatherObservation[], mark: number): { reading?: WeatherObservation; stale?: string } {
  const reading = lastAt(readings, mark);
  if (reading && reading.minute > mark - RUN_WINDOW) return { reading };
  return { stale: `No reading in the quarter before ${clockText(mark)}${reading ? `: the last was at ${clockTime(reading.minute)}` : ""}.` };
}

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
  const observed: ForecastDay["observed"] = {}, issued: ForecastDay["issued"] = {}, issue: ForecastDay["issue"] = {};
  // Why a report was not issued at all, or was issued too late to stand for its time.
  const unissued = (given: Issued | undefined, at: number, name: string): string | null => {
    if (!given) return log.first?.day === day && log.first.minute >= at ? `The run began at ${clockTime(log.first.minute)}, after ${clockText(at)}. Tomorrow's ${name} is the first.`
      : `The clock jumped past ${clockText(at)}, so no ${name} was issued.`;
    return given.at - at > RUN_WINDOW ? `The clock jumped from before ${clockText(at)} to ${clockTime(given.at)}, so no ${name} was issued.` : null;
  };
  const bulletin = logged.bulletin;
  if (doy === null) why.modern = "This run's weather has no calendar day, so the bulletin has no season to read.";
  else {
    const gone = unissued(bulletin, ISSUE_TIMES.bulletin, "bulletin");
    const now = bulletin && readingAt(bulletin.readings, READINGS_MINUTE), earlier = bulletin && readingAt(bulletin.readings, READINGS_MINUTE - 180);
    const lacking = [now?.reading, earlier?.reading].find((r) => r && !Number.isFinite(r.humidity));
    if (gone || !bulletin || !now || !earlier) why.modern = gone ?? "";
    else if (!now.reading || !earlier.reading) why.modern = late(READINGS_MINUTE - 180) ?? `${earlier.stale ?? now.stale ?? ""} The clock jumped past it, so there is no bulletin.`;
    else if (lacking) why.modern = `The ${clockTime(lacking.minute)} reading has no humidity, so there is no bulletin.`;
    else {
      modern = modernForecast(bulletin.readings, doy, undefined, RUN_WINDOW);
      observed.modern = { earlier: earlier.reading.minute, now: now.reading.minute };
      issued.modern = bulletin.at;
      issue.modern = { id: bulletin.id, tick: bulletin.tick };
    }
  }
  const announcement = logged.announcement;
  if (!passed(ISSUE_TIMES.announcement)) why.ancient = "The announcer reads the vane and the sky at noon.";
  else {
    const gone = unissued(announcement, ISSUE_TIMES.announcement, "call");
    const noon = announcement && readingAt(announcement.readings, ISSUE_TIMES.announcement);
    if (gone || !announcement || !noon) why.ancient = gone ?? "";
    else if (!announcement.sunrise) why.ancient = log.first?.day === day && log.first.minute > 0 && !logged.sunriseReading && log.first.minute < ISSUE_TIMES.announcement
      ? `The run began at ${clockTime(log.first.minute)} in daylight, after sunrise. Tomorrow's call is the first.` : "No sunrise was seen before noon in this run's light, so there is no morning reading.";
    else if (!noon.reading) why.ancient = `${noon.stale ?? ""} The clock jumped past noon, so there is no call.`;
    else {
      ancient = ancientForecast(announcement.sunrise, noon.reading);
      observed.sunrise = announcement.sunrise.minute;
      observed.noon = noon.reading.minute;
      issued.ancient = announcement.at;
      issue.ancient = { id: announcement.id, tick: announcement.tick };
    }
  }
  const closed = logged.dusk !== undefined && passed(logged.dusk);
  const end = closed && logged.dusk !== undefined ? logged.dusk : now.day > day ? 24 * 60 : now.minute;
  const rainAt = firstRainAfter(logged.readings, ISSUE_MINUTE, end);
  let verdict: DayVerdict | null = null;
  if (!closed) why.verdict = logged.dusk === undefined && now.day > day ? "No dusk was seen in this run's light." : "The outcome is known at dusk.";
  else verdict = judgeDay(logged.readings, ancient, modern, ISSUE_MINUTE, logged.dusk ?? 24 * 60);
  return {
    day, when: day === now.day ? "Today" : day === now.day - 1 ? "Yesterday" : `Day ${day + 1}`, date: doy === null ? null : dateText(doy),
    readings: logged.readings.length, modern, ancient, why, rainAt, verdict, closed, observed, issued, issue,
    ...(logged.sunrise !== undefined && { sunrise: logged.sunrise }), ...(logged.dusk !== undefined && { dusk: logged.dusk }),
  };
}

/** The bulletin's state for its header: issued only when there is a report. */
export const bulletinLine = (state: ForecastDay | ForecastWait): string =>
  !isWait(state) && state.modern && state.issued.modern !== undefined ? `Issued ${clockTime(state.issued.modern)}` : "No bulletin";

export const isWait = (value: ForecastDay | ForecastWait): value is ForecastWait => "wait" in value;

/** The bulletin's headline, from the chance at its wettest hour. */
export function headline(modern: ModernForecast): string {
  const peak = modern.peak.chance;
  return peak >= 0.6 ? "Rain likely this afternoon" : peak >= 0.3 ? "Showers possible this afternoon" : "A dry afternoon ahead";
}

export const percent = (chance: number): string => `${Math.round(chance * 100)}%`;

/** The issued bulletin as residents read it: headline, wettest hour and issue time, or null before one stands. */
export function bulletinText(day: ForecastDay): string | null {
  const m = day.modern, at = day.issued.modern;
  return m && at !== undefined ? `${headline(m)}. ${percent(m.peak.chance)} chance of rain at ${m.peak.hour}:00. Weather office bulletin, issued ${clockText(at)}.` : null;
}
