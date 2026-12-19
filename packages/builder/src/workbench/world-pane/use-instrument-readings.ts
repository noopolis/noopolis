// Feeds the place readings from the live frame notes while the world plays, and keeps the installed instruments per project.
import * as React from "react";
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

/** A live frame note read as readings input, or null when the note is not for this project. */
export function readingFrame(detail: unknown, projectId: string): ReadingFrame | null {
  if (!isRecord(detail) || detail.projectId !== projectId || typeof detail.tick !== "number" || !Array.isArray(detail.agents)) return null;
  const agents = detail.agents.flatMap((raw: unknown) => readingAgent(raw) ?? []);
  return { tick: detail.tick, time: typeof detail.time === "string" ? detail.time : "", agents };
}

/** What this browser keeps per project: installed kinds, how often each reads and the one or two places each watches (none: the busiest). */
export interface InstrumentPrefs { installed: string[]; sampling: Record<string, Sampling>; places: Record<string, string[]> }
const DEFAULT_PREFS: InstrumentPrefs = { installed: ["queue", "visits"], sampling: { queue: 5, visits: 1 }, places: {} };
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
      return { installed, sampling, places };
    }
  } catch {
    // Storage can be blocked; the defaults still work.
  }
  return { installed: [...DEFAULT_PREFS.installed], sampling: { ...DEFAULT_PREFS.sampling }, places: {} };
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
      store.ingest(frame);
      if (enabledRef.current) setVersion((v) => v + 1);
    };
    window.addEventListener("noopolis-live-frame", onFrame);
    return () => window.removeEventListener("noopolis-live-frame", onFrame);
  }, [store, projectId]);
  return { store, version };
}
