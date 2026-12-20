// The weather office's log of the run: one reading every 15 simulated minutes of each run day, from the live sky
// events the playback sends ("noopolis-live-sky", timeline/mind-bridge.ts), and when the day's light rose past and fell
// below half (sunrise and dusk). Readings the clock jumped over are missing, never filled in: a forecast that needs
// them says so. A quarter seen again (a replay) keeps its newest reading.
import * as React from "react";
import { fromRunWeather, type RunWeather, type WeatherObservation } from "@noopolis/model";
import { LIVE_SKY_EVENT } from "../shared/index.ts";

export interface LoggedDay { day: number; readings: WeatherObservation[]; sunrise?: number; dusk?: number }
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

export class ForecastLog {
  private readonly days = new Map<number, Map<number, WeatherObservation>>();
  private readonly light = new Map<number, [number, number][]>();
  /** The clock's latest day and minute. */
  now: { day: number; minute: number } | null = null;
  /** The clock's earliest day and minute seen: where the run began, or the replay's first frame. */
  first: { day: number; minute: number } | null = null;

  ingest(note: Pick<SkyNote, "day" | "minute" | "weather" | "light">): void {
    const quarter = Math.floor(note.minute / 15);
    const day = this.days.get(note.day) ?? new Map<number, WeatherObservation>();
    day.set(quarter, fromRunWeather(note.day, Math.round(note.minute * 100) / 100, note.weather));
    this.days.set(note.day, day);
    if (note.light !== undefined) {
      const light = this.light.get(note.day) ?? [];
      light.push([note.minute, note.light]);
      this.light.set(note.day, light);
    }
    if (!this.first || note.day < this.first.day || (note.day === this.first.day && note.minute < this.first.minute)) this.first = { day: note.day, minute: note.minute };
    if (!this.now || note.day > this.now.day || (note.day === this.now.day && note.minute > this.now.minute)) this.now = { day: note.day, minute: note.minute };
  }

  /** One run day's readings in time order, with sunrise and dusk once the light crossed half. */
  day(day: number): LoggedDay {
    const readings = [...(this.days.get(day)?.values() ?? [])].sort((a, b) => a.minute - b.minute);
    const light = [...(this.light.get(day) ?? [])].sort((a, b) => a[0] - b[0]);
    const sunrise = light.find(([, level], i) => level >= 0.5 && (light[i - 1]?.[1] ?? 1) < 0.5)?.[0];
    const dusk = light.find(([minute, level], i) => minute > 720 && level < 0.5 && (light[i - 1]?.[1] ?? 1) >= 0.5)?.[0];
    return { day, readings, ...(sunrise !== undefined && { sunrise }), ...(dusk !== undefined && { dusk }) };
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
