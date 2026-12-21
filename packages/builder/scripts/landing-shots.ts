// Single typed shot list shared by headless landing capture, media verification and the static website build.
import { LANDING_FLYOVERS } from "./landing-flyover-shots.ts";
import { LANDING_SCENES } from "./landing-scene-shots.ts";
import { toLandingSlide } from "./landing-shot-validation.ts";
import type { LandingShot, LandingSlide } from "./landing-shot-types.ts";

export * from "./landing-camera-path.ts";
export * from "./landing-shot-types.ts";
export * from "./landing-shot-validation.ts";

// The fly-overs first, city by city, then the street scenes.
export const LANDING_SHOTS: readonly LandingShot[] = [...LANDING_FLYOVERS, ...LANDING_SCENES];

// Website slide metadata projected directly from the unified shot list.
export const LANDING_SLIDES: readonly LandingSlide[] = LANDING_SHOTS.map(toLandingSlide);
