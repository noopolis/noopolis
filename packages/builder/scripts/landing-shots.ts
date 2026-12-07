// Repeatable camera paths, seeds and times of day for the landing slideshow captures.
export type LandingCityId = "berlin" | "amsterdam" | "paris" | "florence" | "rome" | "athens";
export type LandingShotKind = "video" | "still";

export interface LandingShot {
  readonly id: string;
  readonly city: LandingCityId;
  readonly kind: LandingShotKind;
  readonly shotType: "aerial" | "street" | "still";
  readonly title: string;
  readonly location: string;
  readonly caption: string;
  readonly seed: number;
  // Target clock time ("HH:MM") jumped to via the app's real timeline seek.
  readonly targetTime: string;
  readonly speed: number;
  readonly settleTicks: number;
  readonly durationSec: number;
  readonly overlapSec: number;
  readonly fps: number;
  readonly anchor: readonly [number, number, number];
  readonly yaw: number;
  readonly tilt: number;
  readonly zoom: number;
  // Periodic closed-loop camera pan radii [rx, ry] in CSS pixels (pixel-locked across the loop seam).
  readonly panRadius: readonly [number, number];
  // Whether this clip must show at least one >= 60 px moving vehicle (tram, train, bus or car).
  readonly expectVehicle?: boolean;
  // Optional CRF overrides so every clip hits the <= 1.5 MB target cleanly.
  readonly av1Crf?: number;
  readonly h264Crf?: number;
}

export const LANDING_SHOTS: readonly LandingShot[] = [
  {
    id: "berlin-tv-tower",
    city: "berlin",
    kind: "video",
    shotType: "street",
    title: "Berlin",
    location: "Karl-Liebknecht-Straße & Marx-Engels-Forum",
    caption: "Street pass along Karl-Liebknecht-Straße with BVG buses, trams, cars and pedestrians beside St. Marienkirche.",
    seed: 42,
    targetTime: "09:29",
    speed: 24,
    settleTicks: 2,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [192, 0, -38],
    yaw: -0.52,
    tilt: 0.21,
    zoom: 33.5,
    panRadius: [-26, 8],
    expectVehicle: true,
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "amsterdam-canals",
    city: "amsterdam",
    kind: "video",
    shotType: "street",
    title: "Amsterdam",
    location: "Dam Square & Rokin",
    caption: "Street pass across Dam Square and Rokin with GVB trams curving past the Royal Palace and sunlit square crowds.",
    seed: 42,
    targetTime: "09:32",
    speed: 3,
    settleTicks: 9,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [-12, 0, -4],
    yaw: 1.35,
    tilt: 0.36,
    zoom: 31.5,
    panRadius: [22, -6],
    expectVehicle: true,
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "paris-eiffel",
    city: "paris",
    kind: "video",
    shotType: "street",
    title: "Paris",
    location: "Tour Eiffel & Champ de Mars",
    caption: "Street pass along Champ de Mars beneath the Eiffel Tower arches with crowds and RATP Bus 42 crossing.",
    seed: 42,
    targetTime: "09:42",
    speed: 2,
    settleTicks: 17,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [-1560, 0, -135],
    yaw: 0.68,
    tilt: 0.16,
    zoom: 46.5,
    panRadius: [22, 6],
    expectVehicle: true,
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "florence-ponte-vecchio",
    city: "florence",
    kind: "video",
    shotType: "street",
    title: "Florence",
    location: "Piazza della Signoria & Palazzo Vecchio",
    caption: "Close pass across Piazza della Signoria with Florentines walking and standing outside Palazzo Vecchio and shops.",
    seed: 42,
    targetTime: "10:15",
    speed: 22,
    settleTicks: 2,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [-2, 0, -18],
    yaw: -0.95,
    tilt: 0.36,
    zoom: 24.5,
    panRadius: [-26, -8],
    expectVehicle: false,
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "rome-forum",
    city: "rome",
    kind: "video",
    shotType: "street",
    title: "Imperial Rome",
    location: "Forum Romanum",
    caption: "Street-level pass over the morning Forum Romanum crowd outside the Curia and basilicas.",
    seed: 42,
    targetTime: "07:49",
    speed: 20,
    settleTicks: 2,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [10, 0, 8],
    yaw: -0.45,
    tilt: 0.40,
    zoom: 18.0,
    panRadius: [-26, 8],
    expectVehicle: false,
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "athens-acropolis",
    city: "athens",
    kind: "still",
    shotType: "still",
    title: "Classical Athens",
    location: "Agora & Stoa",
    caption: "Morning rush across the Athenian Agora as citizens gather around the Tholos and Stoa.",
    seed: 42,
    targetTime: "08:14",
    speed: 20,
    settleTicks: 4,
    durationSec: 0,
    overlapSec: 0,
    fps: 24,
    anchor: [2, 0, -48],
    yaw: -0.58,
    tilt: 0.26,
    zoom: 14.5,
    panRadius: [0, 0],
  },
  {
    id: "berlin-street-rush",
    city: "berlin",
    kind: "still",
    shotType: "still",
    title: "Berlin",
    location: "Fernsehturm & Alexanderplatz",
    caption: "Morning rush overview near the TV tower with S-Bahn trains on the viaduct, trams, buses, cars and commuters.",
    seed: 42,
    targetTime: "08:11",
    speed: 24,
    settleTicks: 4,
    durationSec: 0,
    overlapSec: 0,
    fps: 24,
    anchor: [275, 0, -90],
    yaw: -0.58,
    tilt: 0.16,
    zoom: 8.2,
    panRadius: [0, 0],
  },
];
