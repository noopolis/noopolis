// What one landing slideshow shot declares: website metadata, camera path, clock, weather, dissolve timing and encoding.
import type { BodyLooks, Forecast } from "@noopolis/model";
import type { CameraKeyframe } from "./landing-camera-path.ts";

export const LANDING_CITY_IDS = [
  "berlin",
  "amsterdam",
  "paris",
  "florence",
  "rome",
  "athens",
  "new-york",
  "tokyo",
] as const;

export type LandingCityId = (typeof LANDING_CITY_IDS)[number];

export const LANDING_SHOT_KINDS = ["video", "still"] as const;
export type LandingShotKind = (typeof LANDING_SHOT_KINDS)[number];

export const LANDING_SHOT_TYPES = ["aerial", "street", "intersection"] as const;
export type LandingShotType = (typeof LANDING_SHOT_TYPES)[number];

export const LANDING_SHOT_LABELS = ["Aerial", "Fly-over", "Street pass"] as const;
export type LandingShotLabel = (typeof LANDING_SHOT_LABELS)[number];

export const LANDING_WEATHER_STATES = [
  "sun",
  "cloud",
  "wind",
  "rain",
  "haze",
  "overcast",
  "drizzle",
  "fog",
  "lowcloud",
] as const;
export type LandingWeatherState = (typeof LANDING_WEATHER_STATES)[number];

// Independent daylight progression for a capture shot (all real lighting, sun elevation, dusk and night lamps).
export interface LandingDaylightClock {
  // Optional start clock time ("HH:MM"), defaulting to shot.targetTime.
  readonly startTime?: string;
  // Target end clock time ("HH:MM"); crossing midnight wraps forward (e.g. 23:15 -> 00:45 = 90 min).
  readonly endTime?: string;
  // Alternative to endTime: explicit daylight sweep in simulated minutes across the clip (0..1440).
  readonly sweepMinutes?: number;
  // Alternative to endTime/sweepMinutes: daylight rate in simulated minutes per real video second.
  readonly minutesPerSec?: number;
}

// Independent weather progression for a capture shot (real cloud deck, rain, wet pavement, fog and wind drift).
export interface LandingWeatherClock {
  // Weather animation speed multiplier relative to real time (1 = normal, >1 = accelerated drift and evolution).
  readonly speed?: number;
  // Deterministic ordered weather waypoints across the clip (e.g. ["sun", "cloud", "rain", "cloud"]).
  readonly states?: readonly LandingWeatherState[];
  // Optional wind direction turn in degrees across the clip (default 0).
  readonly windTurnDeg?: number;
}

// Optional independent rate controls so simulation, daylight and weather can run at different speeds.
export interface LandingShotClocks {
  // Independent simulation and traffic speed (simulated seconds per real second). Overrides shot.speed when set.
  readonly simulationSpeed?: number;
  readonly daylight?: LandingDaylightClock;
  readonly weather?: LandingWeatherClock;
}

// Default outgoing dissolve duration (1.6 s) and playback tail buffers so a clip never freezes before its fade ends.
export const DEFAULT_DISSOLVE_MS = 1_600;
export const DEFAULT_PLAYBACK_TAIL_MS = 400;
export const MIN_PLAYBACK_TAIL_MS = 200;

export interface LandingShot {
  readonly id: string;
  readonly city: LandingCityId;
  readonly kind: LandingShotKind;
  readonly shotType: LandingShotType;
  readonly shotLabel: LandingShotLabel;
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
  // Optional independent simulation, daylight and weather rate overrides.
  readonly clocks?: LandingShotClocks;
  // When true the camera pose does not move along the path (close-up clips).
  readonly lockedCamera?: boolean;
  readonly captureFov?: number;
  readonly settleTicks: number;
  readonly durationSec: number;
  readonly fps: number;
  // Outgoing dissolve duration in milliseconds (emitted as data-dissolve-ms on the website).
  readonly dissolveMs: number;
  // Optional override for duration before fading out (data-hold-ms). Derived from durationSec - dissolveMs - tail when omitted.
  readonly holdMs?: number;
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
  // Optional horizontal focal point (0..100%) for portrait crops; desktop stays centered (50%).
  readonly portraitFocusX?: number;
  // Optional capture-only body appearance mix (e.g. human-only cast) applied only to the captured project clone.
  readonly bodyLooks?: BodyLooks;
}

export interface LandingSlideTiming {
  readonly durationMs: number;
  readonly holdMs: number;
  readonly dissolveMs: number;
  readonly tailMs: number;
}

export interface LandingSlide {
  readonly id: string;
  readonly kind: LandingShotKind;
  readonly shotLabel: LandingShotLabel;
  readonly city: string;
  readonly location: string;
  readonly alt: string;
  readonly durationSec: number;
  readonly holdMs: number;
  readonly dissolveMs: number;
  readonly portraitFocusX?: number;
}
