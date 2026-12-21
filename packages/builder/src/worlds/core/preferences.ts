// Per-browser user preferences (camera transition, minimap visibility, etc.).
// Drawing/UX preferences only: nothing in the simulation reads them.
// Add new preferences by extending UserPreferences, DEFAULT_PREFERENCES and parsePreferences.
export type CameraTransition = "fly" | "cut";

export interface UserPreferences {
  // null means "use the default" (fly normally, cut when prefers-reduced-motion: reduce).
  cameraTransition: CameraTransition | null;
  // Show the city overview minimap in real-map worlds.
  showMinimap: boolean;
  // Show simulation internals (ticks, file names, engine names) in the session and timeline panels.
  showTechnical: boolean;
  // Show the names over agents and other named bodies in every world.
  showNames: boolean;
}

export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export const PREFERENCES_STORAGE_KEY = "noopolis.preferences.v1";
export const PREFERENCES_EVENT = "noopolis:preferences";

export const DEFAULT_PREFERENCES: Readonly<UserPreferences> = Object.freeze({
  cameraTransition: null,
  showMinimap: true,
  showTechnical: false,
  showNames: true,
});

const isCameraTransition = (value: unknown): value is CameraTransition => value === "fly" || value === "cut";

function parsePreferences(raw: string | null): UserPreferences {
  if (!raw) return { ...DEFAULT_PREFERENCES };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object") return { ...DEFAULT_PREFERENCES };
    const record: Partial<Record<keyof UserPreferences, unknown>> = parsed;
    return {
      cameraTransition: isCameraTransition(record.cameraTransition) ? record.cameraTransition : null,
      showMinimap: typeof record.showMinimap === "boolean" ? record.showMinimap : DEFAULT_PREFERENCES.showMinimap,
      showTechnical: record.showTechnical === true,
      showNames: typeof record.showNames === "boolean" ? record.showNames : DEFAULT_PREFERENCES.showNames,
    };
  } catch {
    return { ...DEFAULT_PREFERENCES };
  }
}

let customStorage: PreferenceStorage | null = null;
let memoryFallback: UserPreferences | null = null;

/** Injects the browser storage backend (e.g. from workspace-storage.ts). Pass null to restore default localStorage. */
export function setPreferenceStorage(storage: PreferenceStorage | null): void {
  customStorage = storage;
  memoryFallback = null;
}

function readRaw(): { available: boolean; raw: string | null } {
  try {
    const backend = customStorage ?? globalThis.localStorage;
    if (!backend) return { available: false, raw: null };
    return { available: true, raw: backend.getItem(PREFERENCES_STORAGE_KEY) };
  } catch {
    return { available: false, raw: null };
  }
}

function writeRaw(prefs: UserPreferences): boolean {
  try {
    const backend = customStorage ?? globalThis.localStorage;
    if (!backend) return false;
    backend.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(prefs));
    return true;
  } catch {
    return false;
  }
}

function removeRaw(): boolean {
  try {
    const backend = customStorage ?? globalThis.localStorage;
    if (!backend) return false;
    backend.removeItem(PREFERENCES_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

function notify(prefs: UserPreferences): void {
  const win = globalThis.window;
  if (!win || typeof win.dispatchEvent !== "function" || typeof globalThis.CustomEvent !== "function") return;
  win.dispatchEvent(new CustomEvent<UserPreferences>(PREFERENCES_EVENT, { detail: { ...prefs } }));
}

/** Reads the current user preferences, falling back cleanly when storage is absent or corrupted. */
export function readPreferences(): UserPreferences {
  // A change storage refused to write lives in memory and wins over what storage still reads back.
  if (memoryFallback) return { ...memoryFallback };
  const { available, raw } = readRaw();
  if (!available) return { ...DEFAULT_PREFERENCES };
  return parsePreferences(raw);
}

/** Merges a partial preference update, persists it if storage is available, and notifies listeners. */
export function updatePreferences(patch: Partial<UserPreferences>): UserPreferences {
  const current = readPreferences();
  const next: UserPreferences = {
    cameraTransition: patch.cameraTransition === undefined
      ? current.cameraTransition
      : (isCameraTransition(patch.cameraTransition) ? patch.cameraTransition : null),
    showMinimap: typeof patch.showMinimap === "boolean" ? patch.showMinimap : current.showMinimap,
    showTechnical: typeof patch.showTechnical === "boolean" ? patch.showTechnical : current.showTechnical,
    showNames: typeof patch.showNames === "boolean" ? patch.showNames : current.showNames,
  };
  if (!writeRaw(next)) memoryFallback = { ...next };
  else memoryFallback = null;
  notify(next);
  return next;
}

/** Clears saved preferences back to defaults. */
export function resetPreferences(): UserPreferences {
  removeRaw();
  memoryFallback = null;
  const next = { ...DEFAULT_PREFERENCES };
  notify(next);
  return next;
}

/** Whether prefers-reduced-motion: reduce currently matches in this environment. */
export function prefersReducedMotion(): boolean {
  try {
    return typeof globalThis.matchMedia === "function" && globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/** Resolves the active camera transition mode, defaulting to "cut" when reduced motion is active. */
export function effectiveCameraTransition(
  prefs: UserPreferences = readPreferences(),
  reducedMotion: boolean = prefersReducedMotion(),
): CameraTransition {
  if (prefs.cameraTransition) return prefs.cameraTransition;
  return reducedMotion ? "cut" : "fly";
}

/** Subscribes to preference updates in this tab and across tabs. */
export function onPreferencesChange(listener: (prefs: UserPreferences) => void, signal?: AbortSignal): () => void {
  const win = globalThis.window;
  if (!win || typeof win.addEventListener !== "function") return () => {};
  const onLocal = (): void => listener(readPreferences());
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === PREFERENCES_STORAGE_KEY) listener(readPreferences());
  };
  win.addEventListener(PREFERENCES_EVENT, onLocal, signal ? { signal } : undefined);
  win.addEventListener("storage", onStorage, signal ? { signal } : undefined);
  return () => {
    win.removeEventListener(PREFERENCES_EVENT, onLocal);
    win.removeEventListener("storage", onStorage);
  };
}
