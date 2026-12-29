// Feeds the place readings from the live frame notes while the world plays, and keeps the installed instruments per project.
import * as React from "react";
import { CASE_LEVELS, DEFAULT_OPTIONS, HEALTH_THRESHOLDS, incidentPoint, type InstrumentOptions, type ReadingVitals } from "../shared/index.ts";
import type { Reading, SavedReports, SavedWindows } from "../shared/index.ts";
import { PlaceReadingStore, type ReadingAgent, type ReadingFrame, type Sampling } from "../shared/index.ts";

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

const windowsKey = (projectId: string): string => `noopolis:instrument-windows:${projectId}`;
// Past this many characters the windows are not kept: a reopened page then starts them over, and says so by counting from there.
const WINDOWS_LIMIT = 1_500_000;

/** The 24 hour windows saved for this project's run, or undefined when none, malformed or too old to trust. Strict. */
export function loadWindows(projectId: string): SavedWindows | undefined {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(windowsKey(projectId)) ?? "null");
    if (!isRecord(raw) || !num(raw.tickMinutes) || !num(raw.lastTick) || !isRecord(raw.places)) return undefined;
    const places: SavedWindows["places"] = {};
    for (const [id, w] of Object.entries(raw.places)) {
      if (!isRecord(w) || !Array.isArray(w.people) || !Array.isArray(w.entries) || !num(w.resolution)) return undefined;
      const people = w.people.filter((x: unknown): x is string => typeof x === "string");
      const index = (list: unknown): list is number[] => Array.isArray(list) && list.every((i) => num(i) && Number.isInteger(i) && i >= 0 && i < people.length);
      const entries: SavedWindows["places"][string]["entries"] = [];
      for (const e of w.entries) {
        if (!isRecord(e) || !num(e.tick) || !num(e.minute) || !num(e.n) || !num(e.mood) || !index(e.ids) || !Array.isArray(e.low) || e.low.length !== 3) return undefined;
        const [l30, l44, l60]: unknown[] = e.low;
        if (!index(l30) || !index(l44) || !index(l60)) return undefined;
        entries.push({ tick: e.tick, minute: e.minute, n: e.n, mood: e.mood, ids: e.ids, low: [l30, l44, l60] });
      }
      places[id] = { people, resolution: w.resolution, entries, dropped: num(w.dropped) ? w.dropped : null, ...(num(w.unreadEnd) && { unreadEnd: w.unreadEnd }) };
    }
    const visits: NonNullable<SavedWindows["visits"]> = {};
    if (isRecord(raw.visits)) {
      for (const [id, v] of Object.entries(raw.visits)) {
        const pair = (x: unknown): x is [unknown, unknown] => Array.isArray(x) && x.length === 2;
        if (!isRecord(v) || !Array.isArray(v.people) || !Array.isArray(v.log)) return undefined;
        const people: [string, number][] = [], log: [number, number][] = [];
        for (const x of v.people) { if (!pair(x) || typeof x[0] !== "string" || !num(x[1])) return undefined; people.push([x[0], x[1]]); }
        for (const x of v.log) { if (!pair(x) || !num(x[0]) || !num(x[1])) return undefined; log.push([x[0], x[1]]); }
        visits[id] = { people, log };
      }
    }
    const series: NonNullable<SavedWindows["series"]> = {};
    if (isRecord(raw.series)) {
      const list = (x: unknown): Reading[] | undefined => {
        if (!Array.isArray(x)) return undefined;
        const out: Reading[] = [];
        for (const r of x) { if (!isRecord(r) || !num(r.tick) || typeof r.time !== "string" || !num(r.value) || (r.weight !== undefined && !num(r.weight))) return undefined; out.push({ tick: r.tick, time: r.time, value: r.value, ...(num(r.weight) && { weight: r.weight }) }); }
        return out;
      };
      for (const [id, v] of Object.entries(raw.series)) {
        if (!isRecord(v) || !isRecord(v.low)) return undefined;
        const mood = list(v.mood), a = list(v.low["30"]), b = list(v.low["44"]), c = list(v.low["60"]);
        if (!mood || !a || !b || !c) return undefined;
        series[id] = { mood, low: { 30: a, 44: b, 60: c } };
      }
    }
    const unread: [number, number][] = [];
    const current = Array.isArray(raw.unread);
    if (Array.isArray(raw.unread)) for (const x of raw.unread) { if (!Array.isArray(x) || x.length !== 2 || !num(x[0]) || !num(x[1])) return undefined; unread.push([x[0], x[1]]); }
    return { tickMinutes: raw.tickMinutes, lastTick: raw.lastTick, ...(current && { unread }), ...(num(raw.firstTick) && { firstTick: raw.firstTick }), places, visits, series };
  } catch { return undefined; }
}

function saveWindows(projectId: string, store: PlaceReadingStore): void {
  try {
    const out = store.exportWindows();
    const text = out ? JSON.stringify(out) : "";
    if (text && text.length <= WINDOWS_LIMIT) localStorage.setItem(windowsKey(projectId), text);
    else localStorage.removeItem(windowsKey(projectId));
  } catch { /* storage is full or off: the windows stay in this page only */ }
}

export type DirectoryFrame = ReadingFrame & { incidents?: { at: [number, number]; street: string; time: string }[] };

/** A live frame note read as readings input, or null when the note is not for this project. */
export function readingFrame(detail: unknown, projectId: string): DirectoryFrame | null {
  if (!isRecord(detail) || detail.projectId !== projectId || typeof detail.tick !== "number" || !Array.isArray(detail.agents)) return null;
  const agents = detail.agents.flatMap((raw: unknown) => readingAgent(raw) ?? []);
  const vitals = readingVitals(detail.vitals);
  const incidents = Array.isArray(detail.incidents) ? detail.incidents.flatMap((item: unknown) => {
    const at = incidentPoint(item);
    return at && isRecord(item) && typeof item.street === "string" && typeof item.time === "string"
      ? [{ at, street: item.street, time: item.time }] : [];
  }) : undefined;
  return { ...(incidents && { incidents }), tick: detail.tick, time: typeof detail.time === "string" ? detail.time : "", agents, ...(vitals && { vitals }), ...(num(detail.tickMinutes) && detail.tickMinutes > 0 && { tickMinutes: detail.tickMinutes }) };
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
    let lastSave = 0;
    const onFrame = (event: Event): void => {
      if (!(event instanceof CustomEvent)) return;
      const frame = readingFrame(event.detail, projectId);
      if (!frame) return;
      // A reopened page gets one frame (the saved moment), not the run so far: take back the reports filed up to it.
      if (store.tick < 0) {
        const windows = loadWindows(projectId);
        // The same tick length means the same run's clock; the saved entries up to this frame's tick are the 24 hours before it.
        if (windows && frame.tickMinutes === windows.tickMinutes) store.importWindows(windows, frame.tick);
      }
      if (store.tick < 0) { const saved = loadReports(projectId); const usable = saved && reportsAt(saved, frame.tick); if (usable) store.importReports(usable); }
      const resets = store.resets, filed = store.reportVersion;
      store.ingest(frame);
      try {
        if (store.resets !== resets) { localStorage.removeItem(reportsKey(projectId)); localStorage.removeItem(windowsKey(projectId)); }
        if (store.reportVersion !== filed) { const out = store.exportReports(); if (out) localStorage.setItem(reportsKey(projectId), JSON.stringify(out)); }
      } catch { /* storage is full or off: the reports stay in this page only */ }
      // Saved at most once a second of real time, and when the page is hidden or closed.
      const now = Date.now();
      if (now - lastSave > 1000) { lastSave = now; saveWindows(projectId, store); }
      if (enabledRef.current) setVersion((v) => v + 1);
    };
    const onHide = (): void => { if (store.tick >= 0) saveWindows(projectId, store); };
    window.addEventListener("noopolis-live-frame", onFrame);
    window.addEventListener("pagehide", onHide);
    return () => { window.removeEventListener("noopolis-live-frame", onFrame); window.removeEventListener("pagehide", onHide); };
  }, [store, projectId]);
  return { store, version };
}
