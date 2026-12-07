// Repeatable 3D camera fly-over paths, weather scripts, seeds and times of day for landing slideshow captures.
import type { Forecast } from "@noopolis/model";

export type LandingCityId = "berlin" | "amsterdam" | "paris" | "florence" | "rome" | "athens";
export type LandingShotKind = "video" | "still";

export interface CameraKeyframe {
  // Normalized time along the clip [0, 1].
  readonly t: number;
  // World-space target anchor [x, y, z].
  readonly anchor: readonly [number, number, number];
  readonly yaw: number;
  readonly tilt: number;
  readonly zoom: number;
}

export interface CameraSample {
  readonly anchor: readonly [number, number, number];
  readonly yaw: number;
  readonly tilt: number;
  readonly zoom: number;
}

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

const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

function lerpAngle(a: number, b: number, t: number): number {
  const diff = Math.atan2(Math.sin(b - a), Math.cos(b - a));
  return a + diff * t;
}

// Catmull-Rom spline evaluation for smooth 1D scalar continuity across 3+ keyframes.
function catmullRom(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const u2 = u * u, u3 = u2 * u;
  return 0.5 * (
    (2 * p1) +
    (-p0 + p2) * u +
    (2 * p0 - 5 * p1 + 4 * p2 - p3) * u2 +
    (-p0 + 3 * p1 - 3 * p2 + p3) * u3
  );
}

/** Evaluates a smooth drone camera pose along a shot's keyframe path at normalized time rawT in [0, 1]. */
function splinePose(keyframes: readonly CameraKeyframe[], rawT: number): CameraSample {
  if (!keyframes.length) throw Error("Camera path requires at least one keyframe.");
  const first = keyframes[0]!;
  if (keyframes.length === 1) {
    return { anchor: [...first.anchor], yaw: first.yaw, tilt: first.tilt, zoom: first.zoom };
  }
  const eased = clamp01(rawT);
  const last = keyframes[keyframes.length - 1]!;
  if (eased <= first.t) return { anchor: [...first.anchor], yaw: first.yaw, tilt: first.tilt, zoom: first.zoom };
  if (eased >= last.t) return { anchor: [...last.anchor], yaw: last.yaw, tilt: last.tilt, zoom: last.zoom };

  let seg = 0;
  for (let i = 0; i < keyframes.length - 1; i++) {
    if (eased >= keyframes[i]!.t && eased <= keyframes[i + 1]!.t) {
      seg = i;
      break;
    }
  }
  const k0 = keyframes[Math.max(0, seg - 1)]!;
  const k1 = keyframes[seg]!;
  const k2 = keyframes[seg + 1]!;
  const k3 = keyframes[Math.min(keyframes.length - 1, seg + 2)]!;
  const span = Math.max(1e-6, k2.t - k1.t);
  const u = clamp01((eased - k1.t) / span);

  const ax = keyframes.length >= 3
    ? catmullRom(k0.anchor[0], k1.anchor[0], k2.anchor[0], k3.anchor[0], u)
    : lerp(k1.anchor[0], k2.anchor[0], u);
  const ay = keyframes.length >= 3
    ? catmullRom(k0.anchor[1], k1.anchor[1], k2.anchor[1], k3.anchor[1], u)
    : lerp(k1.anchor[1], k2.anchor[1], u);
  const az = keyframes.length >= 3
    ? catmullRom(k0.anchor[2], k1.anchor[2], k2.anchor[2], k3.anchor[2], u)
    : lerp(k1.anchor[2], k2.anchor[2], u);

  return {
    anchor: [ax, ay, az],
    yaw: lerpAngle(k1.yaw, k2.yaw, u),
    tilt: lerp(k1.tilt, k2.tilt, u),
    zoom: k1.zoom * (k2.zoom / k1.zoom) ** u,
  };
}

// A distance lookup keeps each output frame moving at a steady world-space speed.
export function cameraPath(keyframes: readonly CameraKeyframe[]): (t: number) => CameraSample {
  const count = 512;
  const distances = [0];
  let prev = splinePose(keyframes, 0).anchor;
  for (let i = 1; i <= count; i++) {
    const next = splinePose(keyframes, i / count).anchor;
    distances.push(distances[i - 1]! + Math.hypot(next[0] - prev[0], next[1] - prev[1], next[2] - prev[2]));
    prev = next;
  }
  return (t) => {
    if (t <= 0 || t >= 1 || distances[count] === 0) return splinePose(keyframes, t);
    const target = t * distances[count]!;
    let low = 0, high = count;
    while (high - low > 1) {
      const mid = (low + high) >>> 1;
      if (distances[mid]! < target) low = mid;
      else high = mid;
    }
    const fraction = (target - distances[low]!) / (distances[high]! - distances[low]!);
    return splinePose(keyframes, (low + fraction) / count);
  };
}

export const sampleCameraPath = (keyframes: readonly CameraKeyframe[], t: number): CameraSample => cameraPath(keyframes)(t);

/** Total Euclidean distance travelled by the camera anchor across the path in world units. */
export function cameraPathDistance(keyframes: readonly CameraKeyframe[], samples = 64): number {
  const sample = cameraPath(keyframes);
  let total = 0;
  let prev = sample(0).anchor;
  for (let i = 1; i <= samples; i++) {
    const cur = sample(i / samples).anchor;
    total += Math.hypot(cur[0] - prev[0], cur[1] - prev[1], cur[2] - prev[2]);
    prev = cur;
  }
  return total;
}

export const LANDING_SHOTS: readonly LandingShot[] = [
  {
    id: "berlin-tv-tower",
    city: "berlin",
    kind: "video",
    shotType: "aerial",
    title: "Berlin",
    location: "Fernsehturm & Museum Island",
    caption: "Aerial pass from the Fernsehturm across the Spree onto Museum Island and Berliner Dom as golden hour turns to dusk.",
    seed: 42,
    targetTime: "15:24",
    speed: 2,
    lightingSweepMinutes: 55,
    settleTicks: 4,
    durationSec: 9,
    fps: 24,
    weather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0, day: 315 },
    keyframes: [
      { t: 0, anchor: [258, 42, -88], yaw: -0.46, tilt: 0.23, zoom: 7.4 },
      { t: 0.5, anchor: [168, 24, -56], yaw: -0.58, tilt: 0.24, zoom: 9.0 },
      { t: 1, anchor: [70, 18, -26], yaw: -0.68, tilt: 0.25, zoom: 11.0 },
    ],
    expectLightChange: true,
    minWorldTravel: 195,
    expectVehicle: false,
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "amsterdam-canals",
    city: "amsterdam",
    kind: "video",
    shotType: "street",
    title: "Amsterdam",
    location: "Canal Ring & Westerkerk",
    caption: "Golden-hour fly-over along Amsterdam's canal ring as a dusk rainstorm rolls in over Westerkerk.",
    seed: 42,
    targetTime: "16:08",
    speed: 2,
    lightingSweepMinutes: 50,
    settleTicks: 6,
    durationSec: 9,
    fps: 24,
    weather: { mode: "scripted", pattern: ["rain", "sun"], interval: 669, chance: 100, day: 25 },
    keyframes: [
      { t: 0, anchor: [-238, 6, 215], yaw: 0.24, tilt: 0.30, zoom: 12.5 },
      { t: 0.5, anchor: [-258, 7, 72], yaw: 0.04, tilt: 0.28, zoom: 14.5 },
      { t: 1, anchor: [-252, 16, -64], yaw: -0.14, tilt: 0.24, zoom: 16.5 },
    ],
    expectLightChange: true,
    minWorldTravel: 250,
    expectVehicle: false,
    av1Crf: 42,
    h264Crf: 29,
  },
  {
    id: "paris-eiffel",
    city: "paris",
    kind: "video",
    shotType: "aerial",
    title: "Paris",
    location: "Louvre, Seine & Tour Eiffel",
    caption: "Fly-over from the Louvre courtyard and glass pyramid west along the Seine to the Eiffel Tower lighting up at dusk.",
    seed: 42,
    targetTime: "16:12",
    speed: 2,
    lightingSweepMinutes: 58,
    settleTicks: 4,
    durationSec: 10,
    fps: 24,
    weather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0, day: 345 },
    keyframes: [
      { t: 0, anchor: [-398, 12, -353], yaw: 1.55, tilt: 0.34, zoom: 20.0 },
      { t: 0.45, anchor: [-1020, 22, -455], yaw: 1.80, tilt: 0.28, zoom: 12.0 },
      { t: 1, anchor: [-1658, 56, -225], yaw: 2.35, tilt: 0.20, zoom: 11.2 },
    ],
    expectLightChange: true,
    minWorldTravel: 1200,
    expectVehicle: false,
    av1Crf: 42,
    h264Crf: 29,
  },
  {
    id: "florence-ponte-vecchio",
    city: "florence",
    kind: "video",
    shotType: "aerial",
    title: "Florence",
    location: "Ponte Vecchio, Arno & Duomo",
    caption: "Clearing afternoon rain along the Arno from Ponte Vecchio past Palazzo Vecchio to Brunelleschi's Duomo at golden hour.",
    seed: 42,
    targetTime: "15:55",
    speed: 2,
    lightingSweepMinutes: 52,
    settleTicks: 4,
    durationSec: 9,
    fps: 24,
    weather: { mode: "scripted", pattern: ["rain", "sun"], interval: 650, chance: 40, day: 315 },
    keyframes: [
      { t: 0, anchor: [-98, 5, 80], yaw: -0.34, tilt: 0.30, zoom: 17.0 },
      { t: 0.5, anchor: [6, 14, 12], yaw: -0.24, tilt: 0.28, zoom: 13.5 },
      { t: 1, anchor: [18, 22, -160], yaw: -0.45, tilt: 0.24, zoom: 13.0 },
    ],
    expectLightChange: true,
    minWorldTravel: 250,
    expectVehicle: false,
    av1Crf: 42,
    h264Crf: 29,
  },
  {
    id: "rome-forum",
    city: "rome",
    kind: "video",
    shotType: "aerial",
    title: "Imperial Rome",
    location: "Forum Romanum & Colosseum",
    caption: "Golden-hour glide over the Forum Romanum and Via Sacra rising onto the Flavian Amphitheatre.",
    seed: 42,
    targetTime: "15:52",
    speed: 2,
    lightingSweepMinutes: 50,
    settleTicks: 4,
    durationSec: 9,
    fps: 24,
    weather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0, day: 315 },
    keyframes: [
      { t: 0, anchor: [-14, 6, 8], yaw: -1.10, tilt: 0.34, zoom: 14.5 },
      { t: 0.5, anchor: [115, 11, 52], yaw: -0.98, tilt: 0.30, zoom: 11.5 },
      { t: 1, anchor: [238, 16, 106], yaw: -0.78, tilt: 0.26, zoom: 10.5 },
    ],
    expectLightChange: true,
    minWorldTravel: 240,
    expectVehicle: false,
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "athens-acropolis",
    city: "athens",
    kind: "video",
    shotType: "aerial",
    title: "Classical Athens",
    location: "Agora & Parthenon",
    caption: "Dawn fly-over across the Athenian Agora climbing past the Propylaia to the Parthenon atop the Acropolis.",
    seed: 42,
    targetTime: "07:14",
    speed: 2,
    lightingSweepMinutes: 42,
    settleTicks: 4,
    durationSec: 9,
    fps: 24,
    weather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0, day: 345 },
    keyframes: [
      { t: 0, anchor: [-34, 8, -42], yaw: -2.25, tilt: 0.32, zoom: 12.5 },
      { t: 0.5, anchor: [55, 30, 62], yaw: -2.12, tilt: 0.28, zoom: 9.8 },
      { t: 1, anchor: [122, 48, 120], yaw: -1.92, tilt: 0.25, zoom: 11.4 },
    ],
    expectLightChange: true,
    minWorldTravel: 220,
    expectVehicle: false,
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "berlin-alexanderplatz",
    city: "berlin",
    kind: "video",
    shotType: "intersection",
    title: "Berlin",
    location: "Alexanderplatz & Stadtbahn",
    caption: "Low morning-rush pass over Alexanderplatz where S-Bahn trains, MetroTrams, buses, cars and pedestrians cross.",
    seed: 42,
    targetTime: "08:20",
    speed: 2,
    lightingSweepMinutes: 18,
    settleTicks: 4,
    durationSec: 9,
    fps: 24,
    weather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0, day: 345 },
    keyframes: [
      { t: 0, anchor: [180, 4, -50], yaw: -0.58, tilt: 0.30, zoom: 24.0 },
      { t: 1, anchor: [264, 6, -138], yaw: -0.48, tilt: 0.30, zoom: 22.0 },
    ],
    expectLightChange: true,
    minWorldTravel: 105,
    expectVehicle: true,
    expectIntersectionTraffic: true,
    av1Crf: 42,
    h264Crf: 29,
  },
  {
    id: "berlin-hauptbahnhof-platform",
    city: "berlin",
    kind: "video",
    shotType: "street",
    title: "Berlin",
    location: "Hauptbahnhof Stadtbahn platforms",
    caption: "Low platform view as S-Bahn trains arrive, dwell and depart under the Hauptbahnhof roof.",
    seed: 42,
    targetTime: "08:01",
    speed: 3,
    lightingSweepMinutes: 6,
    lockedCamera: true,
    settleTicks: 5,
    durationSec: 22,
    fps: 24,
    weather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0, day: 100 },
    keyframes: [
      { t: 0, anchor: [-820, 5, -310], yaw: -0.78, tilt: 0.26, zoom: 65 },
      { t: 1, anchor: [-820, 5, -310], yaw: -0.78, tilt: 0.26, zoom: 65 },
    ],
    expectLightChange: false,
    minWorldTravel: 0,
    expectVehicle: true,
    expectTrainStation: true,
    av1Crf: 42,
    h264Crf: 29,
  },
  {
    id: "berlin-alexanderplatz-crossing",
    city: "berlin",
    kind: "video",
    shotType: "street",
    title: "Berlin",
    location: "Alexanderplatz crossing",
    caption: "Street-level morning rush near Alexanderplatz with trams, buses, cars and pedestrians passing the camera.",
    seed: 42,
    targetTime: "08:20",
    speed: 2,
    lightingSweepMinutes: 10,
    lockedCamera: true,
    settleTicks: 5,
    durationSec: 14,
    fps: 24,
    weather: { mode: "scripted", pattern: ["sun"], interval: 60, chance: 0, day: 100 },
    keyframes: [
      { t: 0, anchor: [172, 0.65, -48], yaw: -0.45, tilt: 0.24, zoom: 66 },
      { t: 1, anchor: [172, 0.65, -48], yaw: -0.45, tilt: 0.24, zoom: 66 },
    ],
    expectLightChange: false,
    minWorldTravel: 0,
    expectVehicle: true,
    expectIntersectionTraffic: true,
    av1Crf: 42,
    h264Crf: 29,
  },
];
