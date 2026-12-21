// Opt-in cinematic lighting mode for high-quality landing captures and explicit address/test overrides.
// Default interactive builder sessions and golden render snapshots stay on standard lighting unless
// `?capture=landing` or `?lighting=cinematic` is present (and `?lighting=standard` forces standard).

let pinned: boolean | null = null;

/** Pins cinematic lighting on or off for this page (tests and harnesses); pass null to clear. */
export function pinCinematicLighting(on: boolean | null): void {
  pinned = on;
}

/** Whether cinematic lighting (richer sun/sky contrast, 4K PCF shadows, contact AO, filmic shoulder) is active. */
export function cinematicLighting(): boolean {
  if (pinned !== null) return pinned;
  const search = globalThis.location?.search;
  if (typeof search !== "string" || !search) return false;
  const params = new URLSearchParams(search);
  const explicit = params.get("lighting");
  if (explicit === "cinematic") return true;
  if (explicit === "standard") return false;
  return params.get("capture") === "landing";
}
