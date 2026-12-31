// Visual look for the 3D world view: current, detailed (automatic by default), or pixel. Looks are browser-scoped
// presentation choices orthogonal to skins and cities; nothing in the simulation reads or depends on them.
// A ?look= address parameter or pinLook() overrides the saved browser choice for deterministic tests and captures.
// Cel shading is an on/off filter over the current and pixel looks (ink outlines, flat light bands), saved the same way;
// ?cel=1 or ?cel=0 and pinCelShading() override it.
export type RenderLook = "current" | "detailed" | "pixel";

export interface LookOption {
  readonly id: RenderLook;
  readonly label: string;
  readonly detail: string;
}

export const lookChoices: readonly LookOption[] = [
  { id: "current", label: "Current", detail: "Clean architectural shapes without close-up detail." },
  { id: "detailed", label: "Detailed", detail: "Realistic surfaces, rooms and people as you zoom closer." },
  { id: "pixel", label: "Pixel", detail: "Low-resolution ordered-dithered palette render with crisp upscaling and sharp labels on top." },
];

export const LOOK_STORAGE_KEY = "noopolis.look";
export const LOOK_EVENT = "noopolis-look";
export const CEL_STORAGE_KEY = "noopolis.cel";

export const isRenderLook = (value: unknown): value is RenderLook =>
  value === "current" || value === "detailed" || value === "pixel";

let pinned: RenderLook | null = null;
let replayDefault: RenderLook | null = null;
let lastSearch = "", addressLook: RenderLook | null = null, addressRumor = false;
let legacyLocation: Location | undefined, initialCapture = false;
let lastCelSearch = "", addressCel: boolean | null = null;
let memoryFallback: RenderLook | null = null;
let pinnedCel: boolean | null = null;
let celFallback: boolean | null = null;

function readSearch(): void {
  const loc = globalThis.location, search = loc?.search ?? "";
  if (loc !== legacyLocation) {
    legacyLocation = loc;
    initialCapture = new URLSearchParams(search).get("capture") === "landing";
  }
  if (search === lastSearch) return;
  lastSearch = search;
  const params = new URLSearchParams(search);
  const value = params.get("look");
  addressLook = isRenderLook(value) ? value : null;
  addressRumor = params.has("rumor");
}

/** Pins a look for this page whatever the address or saved setting says (tests and harnesses). */
export function pinLook(look: RenderLook | null): void {
  pinned = look;
}

/** Fallback look used while replaying an old sealed recording that names no look; explicit choices still win. */
export function setReplayDefaultLook(look: RenderLook | null): void {
  if (replayDefault === look) return;
  replayDefault = look;
  notify(renderLook());
}

/** Whether the page pins a look (pinLook, or ?look=current|detailed|pixel in the address). */
export function pinnedLook(): RenderLook | null {
  if (pinned) return pinned;
  readSearch();
  return addressLook;
}

/** An explicit choice, including Current. Captures and old replays without a choice keep Current; normal visitor pages let the camera control detail. */
export function chosenLook(): RenderLook | null {
  const fixed = pinnedLook();
  if (fixed) return fixed;
  if (memoryFallback) return memoryFallback;
  try {
    const saved = globalThis.localStorage?.getItem(LOOK_STORAGE_KEY);
    if (isRenderLook(saved)) return saved;
  } catch { /* ignore storage errors */ }
  readSearch();
  if (replayDefault) return replayDefault;
  return initialCapture || addressRumor ? "current" : null;
}

export function renderLook(): RenderLook {
  // An offline layout job has no page or camera. It must not queue downloads or change the map it exports.
  return chosenLook() ?? (globalThis.location ? "detailed" : "current");
}

function notify(look: RenderLook): void {
  const win = globalThis.window;
  if (!win || typeof win.dispatchEvent !== "function" || typeof globalThis.CustomEvent !== "function") return;
  win.dispatchEvent(new CustomEvent<RenderLook>(LOOK_EVENT, { detail: look }));
}

/** Pins cel shading on or off for this page whatever the address or saved setting says (tests and harnesses). */
export function pinCelShading(on: boolean | null): void {
  pinnedCel = on;
}

/** Whether cel shading is switched on: pinned or ?cel=1|0 first, then the saved browser choice, else off. */
export function celShading(): boolean {
  if (pinnedCel !== null) return pinnedCel;
  const search = globalThis.location?.search ?? "";
  if (search !== lastCelSearch) {
    lastCelSearch = search;
    const value = new URLSearchParams(search).get("cel");
    addressCel = value === "1" ? true : value === "0" ? false : null;
  }
  if (addressCel !== null) return addressCel;
  if (celFallback !== null) return celFallback;
  try {
    return globalThis.localStorage?.getItem(CEL_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

/** Whether `look` draws with cel shading now: the switch is on and the look is current or pixel. */
export function celShadingFor(look: RenderLook): boolean {
  return look !== "detailed" && celShading();
}

/** Saves the cel shading switch for this browser and notifies mounted views so they redraw immediately. */
export function setCelShading(on: boolean): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) celFallback = on;
    else {
      if (on) storage.setItem(CEL_STORAGE_KEY, "1");
      else storage.removeItem(CEL_STORAGE_KEY);
      celFallback = null;
    }
  } catch {
    celFallback = on;
  }
  notify(renderLook());
}

/** Saves the browser look choice and notifies mounted views so they redraw immediately. */
export function setRenderLook(look: RenderLook): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      memoryFallback = look;
    } else {
      storage.setItem(LOOK_STORAGE_KEY, look);
      memoryFallback = null;
    }
  } catch {
    memoryFallback = look;
  }
  notify(look);
}

/** Subscribes to look and cel shading changes in this tab and across tabs. */
export function onLookChange(listener: (look: RenderLook) => void, signal?: AbortSignal): () => void {
  const win = globalThis.window;
  if (!win || typeof win.addEventListener !== "function") return () => {};
  const onLocal = (): void => listener(renderLook());
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === LOOK_STORAGE_KEY || event.key === CEL_STORAGE_KEY) listener(renderLook());
  };
  win.addEventListener(LOOK_EVENT, onLocal, signal ? { signal } : undefined);
  win.addEventListener("storage", onStorage, signal ? { signal } : undefined);
  return () => {
    win.removeEventListener(LOOK_EVENT, onLocal);
    win.removeEventListener("storage", onStorage);
  };
}
