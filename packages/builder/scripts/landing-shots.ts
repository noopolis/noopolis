// Single typed shot list shared by headless landing capture, media verification and the static website build.
import { LANDING_EXAMPLE_SHOTS } from "./landing-example-shots.ts";
import { LANDING_FLYOVERS } from "./landing-flyover-shots.ts";
import { LANDING_REEL_ORDER, orderLandingShots } from "./landing-reel-order.ts";
import { LANDING_SCENES } from "./landing-scene-shots.ts";
import { toLandingSlide } from "./landing-shot-validation.ts";
import type { LandingShot, LandingSlide } from "./landing-shot-types.ts";

export * from "./landing-camera-path.ts";
export * from "./landing-shot-clocks.ts";
export * from "./landing-shot-types.ts";
export * from "./landing-shot-validation.ts";
export { LANDING_EXAMPLE_SHOTS, LANDING_REEL_ORDER, orderLandingShots };

// Ordered reel shared by capture, verification and the website slideshow.
export const LANDING_SHOTS: readonly LandingShot[] = orderLandingShots([...LANDING_FLYOVERS, ...LANDING_SCENES]);

/** Returns the 12 production shots by default, or includes runnable example shots when requested. */
export function landingShotCatalog(includeExamples = false): readonly LandingShot[] {
  return includeExamples ? [...LANDING_SHOTS, ...LANDING_EXAMPLE_SHOTS] : LANDING_SHOTS;
}

// Website slide metadata projected directly from the unified shot list.
export const LANDING_SLIDES: readonly LandingSlide[] = LANDING_SHOTS.map(toLandingSlide);
