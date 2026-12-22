import type { QualityTier } from "./quality.ts";

let pinned: boolean | null = null;

/** Pins cinematic lighting on or off for this page (tests and harnesses); pass null to clear. */
export function pinCinematicLighting(on: boolean | null): void {
  pinned = on;
}

function override(): boolean | null {
  if (pinned !== null) return pinned;
  const search = globalThis.location?.search;
  if (typeof search !== "string" || !search) return null;
  const params = new URLSearchParams(search);
  const explicit = params.get("lighting");
  if (explicit === "cinematic") return true;
  if (explicit === "standard") return false;
  return params.get("capture") === "landing" ? true : null;
}

/** The full capture path (4K shadows, supersampling and contact AO) remains opt-in. */
export function cinematicLighting(): boolean {
  return override() ?? false;
}

/** High-tier maps reuse the daylight palette and building materials within their usual render passes. */
export function liveCityLighting(tier: QualityTier): boolean | "interactive" {
  return override() ?? (tier === "high" ? "interactive" : false);
}
