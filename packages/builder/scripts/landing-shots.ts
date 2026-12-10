// Repeatable 3D camera fly-over paths and street scenes, weather scripts, seeds and times of day for landing slideshow captures.
import type { Forecast } from "@noopolis/model";
import type { CameraKeyframe } from "./landing-camera-path.ts";
import { LANDING_FLYOVERS } from "./landing-flyover-shots.ts";
import { LANDING_SCENES } from "./landing-scene-shots.ts";

export type LandingCityId = "berlin" | "amsterdam" | "paris" | "florence" | "rome" | "athens" | "new-york" | "tokyo";
export type LandingShotKind = "video" | "still";

export * from "./landing-camera-path.ts";

export interface LandingShot {
  readonly id: string;
  readonly city: LandingCityId;
  readonly kind: LandingShotKind;
  readonly shotType: "aerial" | "street" | "intersection";
  readonly title: string;
  readonly location: string;
  readonly caption: string;
  readonly seed: number;
  // Target clock time ("HH:MM") jumped to via the app's real timeline seek.
  readonly targetTime: string;
  // Real live playback speed multiplier (simulated seconds per real second).
  readonly speed: number;
  // Minutes of sun/lighting change across the clip while simulation stays near real time.
  readonly lightingSweepMinutes: number;
  // When true the camera pose does not move along the path (close-up clips).
  readonly lockedCamera?: boolean;
  readonly captureFov?: number;
  readonly settleTicks: number;
  readonly durationSec: number;
  readonly fps: number;
  // Real app liveWeather forecast (including optional day of year 0..364 for seasonal solar arc).
  readonly weather: Forecast & { readonly day?: number };
  // Ordered camera keyframes from t=0 to t=1.
  readonly keyframes: readonly CameraKeyframe[];
  // Whether the acceptance check expects clear mean brightness shift from solar/weather movement.
  readonly expectLightChange: boolean;
  // Minimum camera travel distance in world units across the clip.
  readonly minWorldTravel: number;
  // Whether this clip must show active moving vehicles (trams/trains/cars).
  readonly expectVehicle?: boolean;
  // Whether this clip is the busy intersection simulation showcase requiring rail/tram + cars.
  readonly expectIntersectionTraffic?: boolean;
  // Locked platform shot: a full-length train should enter and leave the frame.
  readonly expectTrainStation?: boolean;
  // Optional CRF overrides so every clip stays cleanly at or under 1.5 MB.
  readonly av1Crf?: number;
  readonly h264Crf?: number;
}

// The fly-overs first, city by city, then the street scenes.
export const LANDING_SHOTS: readonly LandingShot[] = [...LANDING_FLYOVERS, ...LANDING_SCENES];
