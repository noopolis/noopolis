// The weather office's log of the run, from the live sky events the playback sends (shared/live-sky.ts): for each
// quarter-hour mark of each run day, the latest frame at or before it (the 10:45 mark keeps the 10:45:00 frame, never
// 10:45:05, so nothing after a mark is read), the reading taken when the light rose past half (sunrise) and the minute
// it fell below half again (dusk). Clock minutes are kept to the second. Marks the clock jumped over keep an older
// frame, with its own time: a forecast that needs a fresher one says so. A frame seen again (a replay) replaces itself.
// The office issues each report once, on the first frame at or after its time (11:00, noon) that the clock reaches
// from before it, and keeps what it had then: the readings so far and the sunrise reading. Later frames, replays and
// light seen later never change an issued report. A light crossing counts only between frames at most a quarter apart.
// Each issue has an id for the run (its kind, day and the tick of the frame that issued it), so two issues with the
// same text stay apart and a page opened again names the same issue.
import * as React from "react";
import { fromRunWeather, type RunWeather, type WeatherObservation } from "@noopolis/model";
import { LIVE_SKY_EVENT } from "../shared/index.ts";

/** What the office had when it issued a report: its id for the run, the tick and clock time of the frame that issued it,
 *  the day's readings so far and the sunrise reading. */
export interface Issued { id: string; tick: number; at: number; readings: WeatherObservation[]; sunrise?: WeatherObservation }
export interface LoggedDay {
  day: number; readings: WeatherObservation[]; sunrise?: number; sunriseReading?: WeatherObservation; dusk?: number;
  /** The 11:00 bulletin's and the noon announcement's issue, once the clock reached them from before. */
  bulletin?: Issued; announcement?: Issued;
}

/** When the office issues each report: the bulletin at 11:00, the announcement at noon. */
export const ISSUE_TIMES = { bulletin: 11 * 60, announcement: 12 * 60 } as const;
/** The longest gap between two light readings that may still place a sunrise or dusk between them. */
const LIGHT_GAP = 15;
export interface SkyNote { projectId: string; tick: number; day: number; minute: number; weather: RunWeather; light?: number }

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A live sky event read as a note, or null when it is not one. */
export function skyNote(detail: unknown): SkyNote | null {
  if (!isRecord(detail) || typeof detail.projectId !== "string" || !finite(detail.tick) || !isRecord(detail.moment) || !isRecord(detail.weather)) return null;
  const { day, minute } = detail.moment, w = detail.weather;
  if (!finite(day) || !finite(minute) || !finite(w.cloud) || !finite(w.wind) || !finite(w.direction) || !finite(w.rain)) return null;
  const weather: RunWeather = { cloud: w.cloud, wind: w.wind, direction: w.direction, rain: w.rain,
    ...(finite(w.humidity) && { humidity: w.humidity }), ...(finite(w.temperature) && { temperature: w.temperature }), ...(finite(w.precip) && { precip: w.precip }) };
  return { projectId: detail.projectId, tick: detail.tick, day, minute, weather, ...(finite(detail.light) && { light: detail.light }) };
}

/** A clock minute to the second: frames carry minutes like 644.9999 for 10:45:00. */
const toSecond = (minute: number): number => Math.round(minute * 60) / 60;

interface DayLight { last?: [number, number]; sunrise?: WeatherObservation; dusk?: number }
interface DayIssues { bulletin?: Issued; announcement?: Issued }

export class ForecastLog {
  private readonly days = new Map<number, Map<number, WeatherObservation>>();
  private readonly light = new Map<number, DayLight>();
  private readonly issues = new Map<number, DayIssues>();
  private events = 0;
  /** The clock's latest day and minute. */
  now: { day: number; minute: number } | null = null;
  /** The clock's earliest day and minute seen: where the run began, or the replay's first frame. */
  first: { day: number; minute: number } | null = null;

  ingest(note: Pick<SkyNote, "tick" | "day" | "minute" | "weather" | "light">): void {
    const minute = toSecond(note.minute), reading = fromRunWeather(note.day, minute, note.weather);
    // The mark this frame stands for: the next quarter at or after it.
    const mark = Math.ceil(minute / 15) * 15;
    const day = this.days.get(note.day) ?? new Map<number, WeatherObservation>();
    const held = day.get(mark);
    if (!held || held.minute <= minute) day.set(mark, reading);
    this.days.set(note.day, day);
    if (note.light !== undefined) {
      const light = this.light.get(note.day) ?? {};
      // Crossings count only between frames in clock order, so a replayed earlier frame changes nothing.
      if (light.last && light.last[0] < minute && minute - light.last[0] <= LIGHT_GAP) {
        if (!light.sunrise && light.last[1] < 0.5 && note.light >= 0.5) light.sunrise = reading;
        if (light.dusk === undefined && minute > 720 && light.last[1] >= 0.5 && note.light < 0.5) light.dusk = minute;
      }
      if (!light.last || light.last[0] < minute) light.last = [minute, note.light];
      this.light.set(note.day, light);
    }
    const before = this.now;
    if (before && (before.day < note.day || before.minute < minute)) this.issue(note.day, minute, note.tick, before);
    if (!this.first || note.day < this.first.day || (note.day === this.first.day && minute < this.first.minute)) this.first = { day: note.day, minute };
    if (!this.now || note.day > this.now.day || (note.day === this.now.day && minute > this.now.minute)) this.now = { day: note.day, minute };
  }

  // Issues the day's reports this frame reaches from before their time, with what the log holds now.
  private issue(day: number, minute: number, tick: number, before: { day: number; minute: number }): void {
    const issues = this.issues.get(day) ?? {};
    for (const kind of ["bulletin", "announcement"] as const) {
      const at = ISSUE_TIMES[kind];
      if (issues[kind] || minute < at || (before.day === day && before.minute >= at)) continue;
      const sunrise = this.light.get(day)?.sunrise;
      issues[kind] = { id: `${kind}-d${day}-t${tick}`, tick, at: minute, readings: this.readings(day), ...(sunrise && { sunrise }) };
      this.events++;
    }
    this.issues.set(day, issues);
  }

  private readings(day: number): WeatherObservation[] {
    return [...(this.days.get(day)?.values() ?? [])].sort((a, b) => a.minute - b.minute);
  }

  /** One run day's readings in time order, with sunrise (and the reading taken then) and dusk once the light crossed half. */
  day(day: number): LoggedDay {
    const light = this.light.get(day), issues = this.issues.get(day);
    return { day, readings: this.readings(day), ...(light?.sunrise && { sunrise: light.sunrise.minute, sunriseReading: light.sunrise }),
      ...(light?.dusk !== undefined && { dusk: light.dusk }), ...(issues?.bulletin && { bulletin: issues.bulletin }), ...(issues?.announcement && { announcement: issues.announcement }) };
  }

  get size(): number {
    let n = 0;
    for (const day of this.days.values()) n += day.size;
    return n;
  }

  /** Changes whenever a reading is added or a report is issued. */
  get version(): number {
    return this.size + this.events;
  }
}

/** The project's forecast log, listening for as long as the world's tools are mounted; `version` changes per reading. */
export function useForecastLog(projectId: string): { log: ForecastLog; version: number } {
  const log = React.useMemo(() => new ForecastLog(), [projectId]);
  const [version, setVersion] = React.useState(0);
  React.useEffect(() => {
    const onSky = (event: Event): void => {
      const note = event instanceof CustomEvent ? skyNote(event.detail) : null;
      if (!note || note.projectId !== projectId) return;
      const before = log.version;
      log.ingest(note);
      if (log.version !== before) setVersion((v) => v + 1);
    };
    window.addEventListener(LIVE_SKY_EVENT, onSky);
    return () => window.removeEventListener(LIVE_SKY_EVENT, onSky);
  }, [log, projectId]);
  return { log, version };
}
