// Feeds the place readings from the live frame notes while the world plays, and keeps the installed instruments per project.
import * as React from "react";
import { CASE_LEVELS, DEFAULT_OPTIONS, HEALTH_THRESHOLDS, type InstrumentOptions, type ReadingVitals } from "./instrument-vitals.ts";
import type { SavedReports } from "./instrument-reports.ts";
import { PlaceReadingStore, type ReadingAgent, type ReadingFrame, type Sampling } from "./instrument-readings.ts";

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;

function readingAgent(raw: unknown): ReadingAgent | null {
  if (!isRecord(raw) || typeof raw.id !== "string") return null;
  return {
    id: raw.id,
    moving: raw.moving === true,
    ...(typeof raw.place === "string" && { place: raw.place }),
    ...(typeof raw.to === "string" && { to: raw.to }),
    ...(raw.waiting === true && { waiting: true }),
  };
}

const num = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

function readingVitals(raw: unknown): Record<string, ReadingVitals> | undefined {
  if (!isRecord(raw)) return undefined;
  const out: Record<string, ReadingVitals> = {};
  for (const [id, v] of Object.entries(raw)) {
    if (isRecord(v) && num(v.mood) && num(v.energy) && num(v.hunger)) out[id] = { mood: v.mood, energy: v.energy, hunger: v.hunger };
  }
  return out;
}

const reportsKey = (projectId: string): string => `noopolis:stress-reports:${projectId}`;

/** Reports saved for this project's run, or undefined when none or malformed. Strict: anything off is dropped, never repaired. */
export function loadReports(projectId: string): SavedReports | undefined {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(reportsKey(projectId)) ?? "null");
    if (!isRecord(raw) || !num(raw.offset) || !num(raw.lastTick) || !Array.isArray(raw.filed) || !Array.isArray(raw.reports)) return undefined;
    const filed = raw.filed.flatMap((x: unknown): [string, number][] => (Array.isArray(x) && typeof x[0] === "string" && num(x[1]) ? [[x[0], x[1]]] : []));
    const reports = raw.reports.flatMap((r: unknown) => (isRecord(r) && typeof r.id === "string" && typeof r.place === "string" && num(r.tick) && num(r.day) && num(r.stress) && r.stress >= 0 && r.stress <= 10 ? [{ id: r.id, place: r.place, tick: r.tick, day: r.day, stress: r.stress }] : []));
    return { offset: raw.offset, lastTick: raw.lastTick, filed, reports };
  } catch { return undefined; }
}

/** The saved reports a page that reopens at `tick` may use: only those filed by then, with who filed when rebuilt from them. */
export function reportsAt(saved: SavedReports, tick: number): SavedReports | undefined {
  const reports = saved.reports.filter((r) => r.tick <= tick);
  if (reports.length === 0) return undefined;
  const filed = new Map<string, number>();
  for (const r of reports) filed.set(r.id, Math.max(filed.get(r.id) ?? -1, r.day));
  return { offset: saved.offset, lastTick: tick, filed: [...filed], reports };
}

/** A live frame note read as readings input, or null when the note is not for this project. */
export function readingFrame(detail: unknown, projectId: string): ReadingFrame | null {
  if (!isRecord(detail) || detail.projectId !== projectId || typeof detail.tick !== "number" || !Array.isArray(detail.agents)) return null;
  const agents = detail.agents.flatMap((raw: unknown) => readingAgent(raw) ?? []);
  const vitals = readingVitals(detail.vitals);
  return { tick: detail.tick, time: typeof detail.time === "string" ? detail.time : "", agents, ...(vitals && { vitals }), ...(num(detail.tickMinutes) && detail.tickMinutes > 0 && { tickMinutes: detail.tickMinutes }) };
}

/** What this browser keeps per project: installed kinds, how often each reads and the one or two places each watches (none: the busiest). */
export interface InstrumentPrefs { installed: string[]; sampling: Record<string, Sampling>; places: Record<string, string[]>; options: InstrumentOptions }
const DEFAULT_PREFS: InstrumentPrefs = { installed: ["queue", "visits"], sampling: { queue: 5, visits: 1 }, places: {}, options: DEFAULT_OPTIONS };
const prefsKey = (projectId: string): string => `noopolis:instruments:${projectId}`;

export function loadPrefs(projectId: string): InstrumentPrefs {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(prefsKey(projectId)) ?? "null");
    if (isRecord(raw) && Array.isArray(raw.installed) && isRecord(raw.sampling)) {
      const installed = raw.installed.filter((id: unknown): id is string => typeof id === "string");
      const sampling: Record<string, Sampling> = {};
      for (const [id, value] of Object.entries(raw.sampling)) if (value === 1 || value === 5) sampling[id] = value;
      const places: Record<string, string[]> = {};
      if (isRecord(raw.places)) {
        for (const [id, list] of Object.entries(raw.places)) {
          if (Array.isArray(list)) places[id] = list.filter((v: unknown): v is string => typeof v === "string").slice(0, 2);
        }
      }
      const saved = isRecord(raw.options) ? raw.options : {};
      const options: InstrumentOptions = {
        threshold: HEALTH_THRESHOLDS.find((t) => t === saved.threshold) ?? DEFAULT_OPTIONS.threshold,
        level: CASE_LEVELS.find((l) => l === saved.level) ?? DEFAULT_OPTIONS.level,
        transit: saved.transit === true,
      };
      return { installed, sampling, places, options };
    }
  } catch {
    // Storage can be blocked; the defaults still work.
  }
  return { installed: [...DEFAULT_PREFS.installed], sampling: { ...DEFAULT_PREFS.sampling }, places: {}, options: DEFAULT_OPTIONS };
}

export function savePrefs(projectId: string, prefs: InstrumentPrefs): void {
  try {
    localStorage.setItem(prefsKey(projectId), JSON.stringify(prefs));
  } catch {
    // Not saving is fine; the choice lasts until the page closes.
  }
}

/** The readings store for a project, listening for as long as the tools bar is mounted; `version` changes on each frame. */
export function useInstrumentReadings(projectId: string, enabled: boolean, placeIds: readonly string[]): { store: PlaceReadingStore; version: number } {
  const store = React.useMemo(() => new PlaceReadingStore(), [projectId]);
  store.watch(placeIds);
  const [version, setVersion] = React.useState(0);
  const enabledRef = React.useRef(enabled);
  enabledRef.current = enabled;
  React.useEffect(() => {
    const onFrame = (event: Event): void => {
      if (!(event instanceof CustomEvent)) return;
      const frame = readingFrame(event.detail, projectId);
      if (!frame) return;
      // A reopened page gets one frame (the saved moment), not the run so far: take back the reports filed up to it.
      if (store.tick < 0) { const saved = loadReports(projectId); const usable = saved && reportsAt(saved, frame.tick); if (usable) store.importReports(usable); }
      const resets = store.resets, filed = store.reportVersion;
      store.ingest(frame);
      try {
        if (store.resets !== resets) localStorage.removeItem(reportsKey(projectId));
        if (store.reportVersion !== filed) { const out = store.exportReports(); if (out) localStorage.setItem(reportsKey(projectId), JSON.stringify(out)); }
      } catch { /* storage is full or off: the reports stay in this page only */ }
      if (enabledRef.current) setVersion((v) => v + 1);
    };
    window.addEventListener("noopolis-live-frame", onFrame);
    return () => window.removeEventListener("noopolis-live-frame", onFrame);
  }, [store, projectId]);
  return { store, version };
}
