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
  readonly startMinute: number;
  readonly speed: number;
  readonly warmupTicks: number;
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
    caption: "Aerial pass past the TV tower with S-Bahn trains, trams and commuters.",
    seed: 42,
    startMinute: 525, // 08:45 morning commute
    speed: 45,
    warmupTicks: 16,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [295, 0, -95],
    yaw: -0.58,
    tilt: 0.41,
    zoom: 6.2,
    panRadius: [-34, 14],
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "amsterdam-canals",
    city: "amsterdam",
    kind: "video",
    shotType: "street",
    title: "Amsterdam",
    location: "Westermarkt & Prinsengracht",
    caption: "Low pass along the canals as trams, cyclists and pedestrians cross the bridges.",
    seed: 42,
    startMinute: 540, // 09:00 active morning
    speed: 28,
    warmupTicks: 16,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [-225, 0, -45],
    yaw: 0.48,
    tilt: 0.34,
    zoom: 16.5,
    panRadius: [36, -12],
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "paris-eiffel",
    city: "paris",
    kind: "video",
    shotType: "aerial",
    title: "Paris",
    location: "Tour Eiffel & Seine",
    caption: "Aerial glide over the Eiffel Tower, river embankments and active boulevards.",
    seed: 42,
    startMinute: 525, // 08:45 active morning
    speed: 45,
    warmupTicks: 16,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [-1660, 0, -250],
    yaw: 0.70,
    tilt: 0.39,
    zoom: 9.6,
    panRadius: [34, 12],
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "florence-ponte-vecchio",
    city: "florence",
    kind: "video",
    shotType: "street",
    title: "Florence",
    location: "Ponte Vecchio & Arno",
    caption: "Low oblique glide over the Ponte Vecchio, bridge shops and Arno riverbanks.",
    seed: 42,
    startMinute: 515, // 08:35 bustling morning
    speed: 28,
    warmupTicks: 16,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [-89, 0, 72],
    yaw: -0.82,
    tilt: 0.35,
    zoom: 13.5,
    panRadius: [-30, -10],
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "rome-forum",
    city: "rome",
    kind: "video",
    shotType: "street",
    title: "Imperial Rome",
    location: "Colosseum & Forum Romanum",
    caption: "Street-level pass across AD 320 Rome as citizens gather along the Forum and Colosseum.",
    seed: 42,
    startMinute: 510, // 08:30 Roman morning
    speed: 24,
    warmupTicks: 16,
    durationSec: 7,
    overlapSec: 0.4,
    fps: 24,
    anchor: [145, 0, 56],
    yaw: -0.56,
    tilt: 0.38,
    zoom: 4.7,
    panRadius: [-32, 10],
    av1Crf: 40,
    h264Crf: 28,
  },
  {
    id: "athens-acropolis",
    city: "athens",
    kind: "still",
    shotType: "still",
    title: "Classical Athens",
    location: "Acropolis & Agora",
    caption: "Morning panorama across the Athenian Agora up to the Parthenon.",
    seed: 42,
    startMinute: 495, // 08:15 active Agora morning
    speed: 30,
    warmupTicks: 18,
    durationSec: 0,
    overlapSec: 0,
    fps: 24,
    anchor: [58, 0, 22],
    yaw: -0.62,
    tilt: 0.40,
    zoom: 3.9,
    panRadius: [0, 0],
  },
  {
    id: "amsterdam-street-life",
    city: "amsterdam",
    kind: "still",
    shotType: "still",
    title: "Amsterdam",
    location: "Rokin & Canal Shops",
    caption: "Ground-level still of trams, cars and inhabitants walking and standing outside shops.",
    seed: 42,
    startMinute: 540, // 09:00 bustling street
    speed: 28,
    warmupTicks: 20,
    durationSec: 0,
    overlapSec: 0,
    fps: 24,
    anchor: [-25, 0, 140],
    yaw: 0.42,
    tilt: 0.30,
    zoom: 22.0,
    panRadius: [0, 0],
  },
];
