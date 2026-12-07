// Visual look for the 3D world view: current (default), detailed, or pixel. Looks are browser-scoped
// presentation choices orthogonal to skins and cities; nothing in the simulation reads or depends on them.
// A ?look= address parameter or pinLook() overrides the saved browser choice for deterministic tests and captures.
export type RenderLook = "current" | "detailed" | "pixel";

export interface LookOption {
  readonly id: RenderLook;
  readonly label: string;
  readonly detail: string;
}

export const lookChoices: readonly LookOption[] = [
  { id: "current", label: "Current", detail: "The standard clean architectural look." },
  { id: "detailed", label: "Detailed", detail: "Tactile facade and ground surfaces, room interiors behind lit windows, soft corner shading, and film tone." },
  { id: "pixel", label: "Pixel", detail: "Low-resolution ordered-dithered palette render with crisp upscaling and sharp labels on top." },
];

export const LOOK_STORAGE_KEY = "noopolis.look";
export const LOOK_EVENT = "noopolis-look";

export const isRenderLook = (value: unknown): value is RenderLook =>
  value === "current" || value === "detailed" || value === "pixel";

let pinned: RenderLook | null = null;
let memoryFallback: RenderLook | null = null;

/** Pins a look for this page whatever the address or saved setting says (tests and harnesses). */
export function pinLook(look: RenderLook | null): void {
  pinned = look;
}

/** Whether the page pins a look (pinLook, or ?look=current|detailed|pixel in the address). */
export function pinnedLook(): RenderLook | null {
  if (pinned) return pinned;
  const search = globalThis.location?.search ?? "";
  const value = new URLSearchParams(search).get("look");
  return isRenderLook(value) ? value : null;
}

/** The active look: pinned or address parameter first, then saved browser preference, else "current". */
export function renderLook(): RenderLook {
  const fixed = pinnedLook();
  if (fixed) return fixed;
  if (memoryFallback) return memoryFallback;
  try {
    const saved = globalThis.localStorage?.getItem(LOOK_STORAGE_KEY);
    return isRenderLook(saved) ? saved : "current";
  } catch {
    return "current";
  }
}

function notify(look: RenderLook): void {
  const win = globalThis.window;
  if (!win || typeof win.dispatchEvent !== "function" || typeof globalThis.CustomEvent !== "function") return;
  win.dispatchEvent(new CustomEvent<RenderLook>(LOOK_EVENT, { detail: look }));
}

/** Saves the browser look choice and notifies mounted views so they redraw immediately. */
export function setRenderLook(look: RenderLook): void {
  try {
    const storage = globalThis.localStorage;
    if (!storage) {
      memoryFallback = look;
    } else {
      if (look === "current") storage.removeItem(LOOK_STORAGE_KEY);
      else storage.setItem(LOOK_STORAGE_KEY, look);
      memoryFallback = null;
    }
  } catch {
    memoryFallback = look;
  }
  notify(look);
}

/** Subscribes to look changes in this tab and across tabs. */
export function onLookChange(listener: (look: RenderLook) => void, signal?: AbortSignal): () => void {
  const win = globalThis.window;
  if (!win || typeof win.addEventListener !== "function") return () => {};
  const onLocal = (): void => listener(renderLook());
  const onStorage = (event: StorageEvent): void => {
    if (event.key === null || event.key === LOOK_STORAGE_KEY) listener(renderLook());
  };
  win.addEventListener(LOOK_EVENT, onLocal, signal ? { signal } : undefined);
  win.addEventListener("storage", onStorage, signal ? { signal } : undefined);
  return () => {
    win.removeEventListener(LOOK_EVENT, onLocal);
    win.removeEventListener("storage", onStorage);
  };
}
