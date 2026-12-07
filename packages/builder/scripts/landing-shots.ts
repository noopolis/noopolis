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
  // Optional CRF overrides so every clip hits the <= 1.5 MB target cleanly.
  readonly av1Crf?: number;
  readonly h264Crf?: number;
}

export const LANDING_SHOTS: readonly LandingShot[] = [
  {
    id: "berlin-tv-tower",
    city: "berlin",
    kind: "video",
    shotType: "aerial",
    title: "Berlin",
    location: "Fernsehturm & Alexanderplatz",
    caption: "Morning rush pass near the TV tower with S-Bahn trains on the viaduct, trams, buses, cars and commuters.",
    seed: 42,
    targetTime: "08:11",
    speed: 24,
    settleTicks: 4,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [275, 0, -90],
    yaw: -0.58,
    tilt: 0.16,
    zoom: 8.2,
    panRadius: [-28, 8],
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "amsterdam-canals",
    city: "amsterdam",
    kind: "video",
    shotType: "street",
    title: "Amsterdam",
    location: "Muntplein & Rokin Canal",
    caption: "Low canal street pass with GVB trams curving past Munttoren, car traffic, cyclists and morning commuters.",
    seed: 42,
    targetTime: "08:00",
    speed: 24,
    settleTicks: 4,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [10, 0, 225],
    yaw: 0.35,
    tilt: 0.36,
    zoom: 21.0,
    panRadius: [26, -8],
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
    caption: "Low pass at the Eiffel Tower with Parisians walking and gathering on Champ de Mars below the arches.",
    seed: 42,
    targetTime: "10:15",
    speed: 24,
    settleTicks: 4,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [-1575, 0, -140],
    yaw: 0.65,
    tilt: 0.20,
    zoom: 21.0,
    panRadius: [26, 8],
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "florence-ponte-vecchio",
    city: "florence",
    kind: "video",
    shotType: "street",
    title: "Florence",
    location: "Ponte Vecchio & Piazza della Signoria",
    caption: "Close pass over Ponte Vecchio and Piazza della Signoria with people crossing the bridge and gathering outside shops.",
    seed: 42,
    targetTime: "09:40",
    speed: 24,
    settleTicks: 4,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [-48, 0, 22],
    yaw: -0.50,
    tilt: 0.36,
    zoom: 16.0,
    panRadius: [-26, -8],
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
    settleTicks: 4,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [10, 0, 8],
    yaw: -0.45,
    tilt: 0.40,
    zoom: 17.5,
    panRadius: [-26, 8],
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "athens-acropolis",
    city: "athens",
    kind: "still",
    shotType: "still",
    title: "Classical Athens",
    location: "Agora & Pnyx",
    caption: "Morning rush across the Athenian Agora as citizens gather around the Stoa and Pnyx.",
    seed: 42,
    targetTime: "08:14",
    speed: 20,
    settleTicks: 4,
    durationSec: 0,
    overlapSec: 0,
    fps: 24,
    anchor: [42, 0, 18],
    yaw: -0.60,
    tilt: 0.26,
    zoom: 8.8,
    panRadius: [0, 0],
  },
  {
    id: "berlin-street-rush",
    city: "berlin",
    kind: "still",
    shotType: "still",
    title: "Berlin",
    location: "Karl-Liebknecht-Straße",
    caption: "Street-level morning rush with a yellow tram, double-decker bus, car traffic, cyclists and commuters.",
    seed: 42,
    targetTime: "08:24",
    speed: 24,
    settleTicks: 4,
    durationSec: 0,
    overlapSec: 0,
    fps: 24,
    anchor: [195, 0, -65],
    yaw: -0.52,
    tilt: 0.34,
    zoom: 21.0,
    panRadius: [0, 0],
  },
];
