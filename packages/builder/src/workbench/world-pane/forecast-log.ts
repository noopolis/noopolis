// The weather office's log of the run, from the live sky events the playback sends (shared/live-sky.ts): for each
// quarter-hour mark of each run day, the latest frame at or before it (the 10:45 mark keeps the 10:45:00 frame, never
// 10:45:05, so nothing after a mark is read), the reading taken when the light rose past half (sunrise) and the minute
// it fell below half again (dusk). Clock minutes are kept to the second. Marks the clock jumped over keep an older
// frame, with its own time: a forecast that needs a fresher one says so. A frame seen again (a replay) replaces itself.
import * as React from "react";
import { fromRunWeather, type RunWeather, type WeatherObservation } from "@noopolis/model";
import { LIVE_SKY_EVENT } from "../shared/index.ts";

export interface LoggedDay { day: number; readings: WeatherObservation[]; sunrise?: number; sunriseReading?: WeatherObservation; dusk?: number }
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

export class ForecastLog {
  private readonly days = new Map<number, Map<number, WeatherObservation>>();
  private readonly light = new Map<number, DayLight>();
  /** The clock's latest day and minute. */
  now: { day: number; minute: number } | null = null;
  /** The clock's earliest day and minute seen: where the run began, or the replay's first frame. */
  first: { day: number; minute: number } | null = null;

  ingest(note: Pick<SkyNote, "day" | "minute" | "weather" | "light">): void {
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
      if (light.last && light.last[0] < minute) {
        if (!light.sunrise && light.last[1] < 0.5 && note.light >= 0.5) light.sunrise = reading;
        if (light.dusk === undefined && minute > 720 && light.last[1] >= 0.5 && note.light < 0.5) light.dusk = minute;
      }
      if (!light.last || light.last[0] < minute) light.last = [minute, note.light];
      this.light.set(note.day, light);
    }
    if (!this.first || note.day < this.first.day || (note.day === this.first.day && minute < this.first.minute)) this.first = { day: note.day, minute };
    if (!this.now || note.day > this.now.day || (note.day === this.now.day && minute > this.now.minute)) this.now = { day: note.day, minute };
  }

  /** One run day's readings in time order, with sunrise (and the reading taken then) and dusk once the light crossed half. */
  day(day: number): LoggedDay {
    const readings = [...(this.days.get(day)?.values() ?? [])].sort((a, b) => a.minute - b.minute);
    const light = this.light.get(day);
    return { day, readings, ...(light?.sunrise && { sunrise: light.sunrise.minute, sunriseReading: light.sunrise }), ...(light?.dusk !== undefined && { dusk: light.dusk }) };
  }

  get size(): number {
    let n = 0;
    for (const day of this.days.values()) n += day.size;
    return n;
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
      const before = log.size;
      log.ingest(note);
      if (log.size !== before) setVersion((v) => v + 1);
    };
    window.addEventListener(LIVE_SKY_EVENT, onSky);
    return () => window.removeEventListener(LIVE_SKY_EVENT, onSky);
  }, [log, projectId]);
  return { log, version };
}
