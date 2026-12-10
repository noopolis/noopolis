// Repeatable 3D camera fly-over paths and street scenes, weather scripts, seeds and times of day for landing slideshow captures.
import { LANDING_FLYOVERS } from "./landing-flyover-shots.ts";
import { LANDING_SCENES } from "./landing-scene-shots.ts";
import type { LandingShot } from "./landing-shot-types.ts";

export * from "./landing-camera-path.ts";
export type * from "./landing-shot-types.ts";

// The fly-overs first, city by city, then the street scenes.
export const LANDING_SHOTS: readonly LandingShot[] = [...LANDING_FLYOVERS, ...LANDING_SCENES];
