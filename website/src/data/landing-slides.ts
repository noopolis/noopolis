// Slide metadata for the landing page slideshow, projected directly from the shared shot list
// in @noopolis/builder/landing-shots so capture and website builds stay in lockstep.
import {
  assertValidLandingShots,
  LANDING_SHOTS,
  LANDING_SLIDES as SHARED_LANDING_SLIDES,
  type LandingSlide,
} from "@noopolis/builder/landing-shots";

assertValidLandingShots(LANDING_SHOTS);

export type { LandingSlide };
export const LANDING_SLIDES: readonly LandingSlide[] = SHARED_LANDING_SLIDES;
