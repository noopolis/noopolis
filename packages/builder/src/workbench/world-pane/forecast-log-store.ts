// Where the weather office's log lives while the page runs and across reloads: one log per project, kept when the
// designer switches project and back, saved to this browser's storage as it grows and read again on load, so an
// issued report keeps its readings after a reload. A run that starts over drops the old reports itself (forecast-log.ts).
// Panels read the log as of the tick the timeline shows, from the transmissions detail the dock publishes.
import * as React from "react";
import type { WeatherObservation } from "@noopolis/model";
import { LIVE_SKY_EVENT, useTransmissions } from "../shared/index.ts";
import { emptyLogState, ForecastLog, skyNote, type DayIssues, type DayLight, type Held, type LogState } from "./forecast-log.ts";

const KEY = "noopolis.forecast-log.v1.";
/** Days kept in storage: the newest ones, enough for yesterday's report and the comparisons. */
const KEEP_DAYS = 7;

// JSON keeps NaN (calm air has no wind direction) as null; reading turns it back.
const num = (v: number | null | undefined): number => (typeof v === "number" ? v : Number.NaN);
const observation = (r: Record<keyof WeatherObservation, number | null>): WeatherObservation => ({
  day: num(r.day), minute: num(r.minute), cloud: num(r.cloud), from: num(r.from), wind: num(r.wind),
  humidity: num(r.humidity), temperature: num(r.temperature), precip: num(r.precip),
});

/** The log's state as plain JSON, its newest days only. */
export function saveLog(state: LogState): string {
  const days = [...state.days.keys()].sort((a, b) => b - a).slice(0, KEEP_DAYS);
  const pick = <V>(m: Map<number, V>): [number, V][] => [...m].filter(([d]) => days.includes(d));
  return JSON.stringify({ v: 1, now: state.now, first: state.first, events: state.events,
    days: pick(state.days).map(([d, marks]) => [d, [...marks]]), light: pick(state.light), issues: pick(state.issues) });
}

/** A saved log read back, or an empty one when the text is not a saved log. */
export function loadLog(text: string | null): LogState {
  try {
    const raw = JSON.parse(text ?? "null") as { v?: number; now: LogState["now"]; first: LogState["first"]; events: number;
      days: [number, [number, Held][]][]; light: [number, DayLight][]; issues: [number, DayIssues][] } | null;
    if (raw?.v !== 1) return emptyLogState();
    const held = (h: Held): Held => ({ reading: observation(h.reading), tick: h.tick });
    const issued = (i: DayIssues): DayIssues => Object.fromEntries(Object.entries(i).map(([k, v]) => [k, { ...v, readings: v.readings.map(observation),
      ...(v.sunrise && { sunrise: observation(v.sunrise) }) }]));
    return { now: raw.now, first: raw.first, events: raw.events,
      days: new Map(raw.days.map(([d, marks]) => [d, new Map(marks.map(([m, h]) => [m, held(h)]))])),
      light: new Map(raw.light.map(([d, l]) => [d, { ...l, ...(l.sunrise && { sunrise: held(l.sunrise) }) }])),
      issues: new Map(raw.issues.map(([d, i]) => [d, issued(i)])) };
  } catch {
    return emptyLogState();
  }
}

const logs = new Map<string, ForecastLog>();
const storage = (): Storage | null => { try { return typeof localStorage === "undefined" ? null : localStorage; } catch { return null; } };

/** The project's log: the one this page already keeps, else the one saved for it, else a new one. */
export function projectLog(projectId: string): ForecastLog {
  let log = logs.get(projectId);
  if (!log) logs.set(projectId, log = new ForecastLog(loadLog(storage()?.getItem(KEY + projectId) ?? null)));
  return log;
}

/** The project's forecast log, listening for as long as the world's tools are mounted and saved whenever it changes. */
export function useForecastLog(projectId: string): { log: ForecastLog; version: number } {
  const log = React.useMemo(() => projectLog(projectId), [projectId]);
  const [version, setVersion] = React.useState(log.version);
  React.useEffect(() => {
    const onSky = (event: Event): void => {
      const note = event instanceof CustomEvent ? skyNote(event.detail) : null;
      if (!note || note.projectId !== projectId) return;
      const before = log.version;
      log.ingest(note);
      if (log.version === before) return;
      try { storage()?.setItem(KEY + projectId, saveLog(log.state)); } catch { /* storage full: the page keeps the log */ }
      setVersion(log.version);
    };
    window.addEventListener(LIVE_SKY_EVENT, onSky);
    return () => window.removeEventListener(LIVE_SKY_EVENT, onSky);
  }, [log, projectId]);
  return { log, version };
}

/** The log as of the tick the timeline shows: a replay of 10:58 reads no 11:00 report. */
export function useShownLog(log: ForecastLog, projectId: string): ForecastLog {
  const { tick, minute } = useTransmissions(projectId);
  return minute === undefined ? log : log.asOf({ day: Math.floor(minute / 1440), minute: minute % 1440, tick });
}
