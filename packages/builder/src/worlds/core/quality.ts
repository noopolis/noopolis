// Display quality tiers: how much detail the world draws on this machine. Tiers are looks only (pixel
// ratio, antialiasing, weather particles, how many robots draw at full detail); no simulation input or
// output depends on them. The choice is per browser, not per project: "auto" detects the machine, and a
// ?quality= address parameter (tests, golden renders) overrides both.
export type QualityTier = "low" | "medium" | "high";
export type QualityChoice = QualityTier | "auto";

export type ShadowQuality = "none" | "medium" | "full";

export interface QualityProfile {
  tier: QualityTier;
  // The device pixel ratio the world draws at, at most.
  maxPixelRatio: number;
  antialias: boolean;
  // Rain, snow, clouds and wind streaks.
  weather: boolean;
  // Directional sun shadow map tier: full (2048 PCF + close bodies), medium (1024 buildings), none.
  shadows: ShadowQuality;
  // Robots drawn as full bodies; the rest draw as their simpler figures.
  detailedRobots: number;
  // How far dynamic resolution may lower the pixel ratio when frames run long (auto only).
  minScale: number;
}

export const qualityProfiles: Readonly<Record<QualityTier, QualityProfile>> = Object.freeze({
  high: { tier: "high", maxPixelRatio: 2, antialias: true, weather: true, shadows: "full", detailedRobots: Infinity, minScale: 0.75 },
  medium: { tier: "medium", maxPixelRatio: 1.5, antialias: true, weather: true, shadows: "medium", detailedRobots: 64, minScale: 0.6 },
  low: { tier: "low", maxPixelRatio: 1, antialias: false, weather: false, shadows: "none", detailedRobots: 16, minScale: 0.5 },
});

export const qualityChoices: readonly { id: QualityChoice; label: string }[] = [
  { id: "auto", label: "Automatic" }, { id: "high", label: "High" }, { id: "medium", label: "Medium" }, { id: "low", label: "Low" },
];

const key = "noopolis.quality";
const isChoice = (value: unknown): value is QualityChoice => value === "auto" || value === "low" || value === "medium" || value === "high";

let pinned: QualityTier | null = null;
let lastSearch = "", addressTier: QualityTier | null = null;
/** Pins a tier for this page whatever the address or setting says (harnesses that mount an engine directly). */
export function pinQuality(tier: QualityTier | null): void {
  pinned = tier;
}

/** Whether the page pins a tier (pinQuality, or ?quality=low|medium|high in the address): tests and golden
 *  renders stay deterministic. */
export function pinnedQuality(): QualityTier | null {
  if (pinned) return pinned;
  const search = globalThis.location?.search ?? "";
  if (search !== lastSearch) {
    lastSearch = search;
    const value = new URLSearchParams(search).get("quality");
    addressTier = value === "low" || value === "medium" || value === "high" ? value : null;
  }
  return addressTier;
}

/** The tier this browser asked for: the address first, then the saved setting, else "auto". */
export function qualityChoice(): QualityChoice {
  const tier = pinnedQuality();
  if (tier) return tier;
  try {
    const saved = globalThis.localStorage?.getItem(key);
    return isChoice(saved) ? saved : "auto";
  } catch {
    return "auto";
  }
}

/** Saves the setting for this browser; worlds mounted after it draw at the new tier. */
export function setQualityChoice(choice: QualityChoice): void {
  try {
    if (choice === "auto") globalThis.localStorage?.removeItem(key);
    else globalThis.localStorage?.setItem(key, choice);
  } catch { /* storage may be blocked; the tier then stays automatic */ }
}
