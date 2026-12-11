// Repeatable cover shot definitions for every registry preset (societies, organizations, teams and worlds).
import type { CaptureCamera } from "./capture-helpers.ts";

export interface CoverShot {
  readonly id: string;
  readonly ref: string;
  readonly seed?: number;
  readonly targetTime?: string;
  readonly speed?: number;
  readonly settleTicks?: number;
  readonly waitLiveTick?: boolean;
  readonly camera?: CaptureCamera;
}

export const COVER_SHOTS: readonly CoverShot[] = [
  // Real city societies: iconic landmark, people and vehicles.
  {
    id: "society-amsterdam",
    ref: "society/amsterdam",
    seed: 42,
    targetTime: "09:32",
    speed: 3,
    settleTicks: 9,
    camera: { anchor: [-185, 0, -45], yaw: 0.9, tilt: 0.30, zoom: 16 },
  },
  {
    id: "society-amsterdam-pilot",
    ref: "society/amsterdam-pilot",
    seed: 42,
    targetTime: "09:32",
    speed: 3,
    settleTicks: 9,
  },
  {
    id: "society-berlin",
    ref: "society/berlin",
    seed: 42,
    targetTime: "08:45",
    speed: 12,
    settleTicks: 8,
    camera: { anchor: [228, 26, -68], yaw: -0.54, tilt: 0.20, zoom: 6.7, orbitPan: { x: 72, y: 18 } },
  },
  {
    id: "society-florence",
    ref: "society/florence",
    seed: 42,
    targetTime: "10:15",
    speed: 20,
    settleTicks: 3,
    camera: { anchor: [16, 0, -156], yaw: -0.68, tilt: 0.28, zoom: 11.5 },
  },
  {
    id: "society-paris",
    ref: "society/paris",
    seed: 42,
    targetTime: "09:42",
    speed: 2,
    settleTicks: 14,
    camera: { anchor: [-1635, 0, -210], yaw: 0.68, tilt: 0.14, zoom: 11.2 },
  },
  {
    id: "society-tokyo",
    ref: "society/tokyo",
    seed: 42,
    targetTime: "08:30",
    speed: 12,
    settleTicks: 4,
    camera: { anchor: [-43, 0, 3], yaw: 0.95, tilt: 0.22, zoom: 10.5 },
  },
  {
    id: "society-athens",
    ref: "society/athens",
    seed: 42,
    targetTime: "08:14",
    speed: 20,
    settleTicks: 4,
    camera: { anchor: [110, 22, 118], yaw: -0.65, tilt: 0.25, zoom: 7.5 },
  },
  {
    id: "society-berlin-alexanderplatz",
    ref: "society/berlin-alexanderplatz",
    seed: 42,
    targetTime: "08:20",
    speed: 20,
    settleTicks: 8,
    camera: { anchor: [228, 26, -68], yaw: -0.54, tilt: 0.20, zoom: 1.68, orbitPan: { x: 72, y: 60 } },
  },
  {
    id: "society-pompeii",
    ref: "society/pompeii",
    seed: 42,
    targetTime: "08:30",
    speed: 20,
    settleTicks: 4,
    camera: { anchor: [-136, 0, 52], yaw: -0.58, tilt: 0.28, zoom: 12.5 },
  },
  {
    id: "society-rome",
    ref: "society/rome",
    seed: 42,
    targetTime: "08:20",
    speed: 20,
    settleTicks: 4,
    camera: { anchor: [232, 0, 102], yaw: -0.65, tilt: 0.26, zoom: 11.5 },
  },
  {
    id: "society-new-york",
    ref: "society/new-york",
    seed: 42,
    targetTime: "09:10",
    speed: 12,
    settleTicks: 6,
    camera: { anchor: [-12, 0, -7], yaw: 0.6, tilt: 0.45, zoom: 3 },
  },
  {
    id: "society-new-york-times-square",
    ref: "society/new-york-times-square",
    seed: 42,
    targetTime: "09:30",
    speed: 12,
    settleTicks: 6,
    camera: { anchor: [-180, 60, -140], yaw: 2.0, tilt: 0.32, zoom: 3 },
  },
  {
    id: "society-berlin-zehlendorf",
    ref: "society/berlin-zehlendorf",
    seed: 42,
    targetTime: "08:40",
    speed: 12,
    settleTicks: 6,
    camera: { anchor: [-4, 0, -23], yaw: 0.6, tilt: 0.45, zoom: 4 },
  },
  {
    id: "society-buenos-aires-almagro",
    ref: "society/buenos-aires-almagro",
    seed: 42,
    targetTime: "09:30",
    speed: 12,
    settleTicks: 6,
    camera: { anchor: [73, 0, -102], yaw: 0.9, tilt: 0.4, zoom: 10 },
  },
  {
    id: "society-amsterdam-ndsm",
    ref: "society/amsterdam-ndsm",
    seed: 42,
    targetTime: "08:57",
    speed: 12,
    settleTicks: 6,
    camera: { anchor: [-75, 0, -20], yaw: 2.0, tilt: 0.3, zoom: 10 },
  },
  // Scenes: the place the cast shares, opened on the floor where they meet.
  {
    id: "society-scene-brewed-awakening",
    ref: "society/scene-brewed-awakening",
    seed: 42,
    targetTime: "08:50",
    camera: { floor: { place: "brewed-awakening", index: 2 }, zoom: 2.3, tilt: 0.62 },
  },
  {
    // The morning conference on the newsroom floor of the Leipziger Straße tower, the board over the street behind it.
    id: "society-scene-clank-and-slop",
    ref: "society/scene-clank-and-slop",
    seed: 42,
    targetTime: "09:50",
    camera: { floor: { place: "clank-and-slop", index: 1 }, anchor: [-13, 2.4, 385], zoom: 2.1, tilt: 0.55 },
  },
  {
    id: "society-scene-office-day",
    ref: "society/scene-office-day",
    seed: 42,
    targetTime: "09:10",
    camera: { floor: { place: "slipway-office", index: 0 }, zoom: 1.4, tilt: 0.5 },
  },
  {
    id: "society-scene-covid-couple",
    ref: "society/scene-covid-couple",
    seed: 42,
    targetTime: "09:10",
    camera: { floor: { place: "home-mara-julian", index: 3 }, zoom: 1.6, tilt: 0.5 },
  },

  {
    id: "society-g7-world",
    ref: "society/g7-world",
    seed: 42,
    targetTime: "09:00",
    speed: 12,
    settleTicks: 6,
    camera: { anchor: [-30, 0, -110], yaw: 0.6, tilt: 0.3, zoom: 8 },
  },
  {
    id: "society-g20-world",
    ref: "society/g20-world",
    seed: 42,
    targetTime: "09:00",
    speed: 12,
    settleTicks: 6,
    camera: { anchor: [-150, 0, 80], yaw: 2.2, tilt: 0.3, zoom: 10 },
  },

  // Non-map worlds: the summit hall and grid neighborhoods.
  {
    id: "skin-summit",
    ref: "skin/summit",
    seed: 42,
    camera: { zoom: 1.15 },
  },
  {
    id: "society-european-summit-district",
    ref: "society/european-summit-district",
    seed: 42,
    targetTime: "09:15",
    speed: 12,
    settleTicks: 3,
    camera: { zoom: 1.45, tilt: 0.42 },
  },
  {
    id: "skin-city",
    ref: "skin/city",
    seed: 42,
    targetTime: "09:00",
    speed: 12,
    settleTicks: 3,
    camera: { zoom: 1.65, tilt: 0.36 },
  },
  {
    id: "skin-metropolis",
    ref: "skin/metropolis",
    seed: 42,
    targetTime: "09:00",
    speed: 12,
    settleTicks: 3,
    camera: { zoom: 1.7, tilt: 0.34 },
  },

  // Organizations: the working floor of their real building, opened.
  {
    id: "society-amsterdam-assembly",
    ref: "organization/amsterdam-assembly",
    seed: 42,
    camera: { floor: { place: "amsterdam-assembly", index: 1 }, anchor: [228, 5, 262], zoom: 1.8, tilt: 0.45 },
  },
  {
    id: "society-evian-newsroom",
    ref: "organization/evian-newsroom",
    seed: 42,
    camera: { zoom: 1.45 },
  },
  {
    id: "preset-clank-and-slop",
    ref: "organization/clank-and-slop",
    seed: 42,
    camera: { floor: { place: "clank-and-slop", index: 1 }, anchor: [400.5, 3.1, -283.5], zoom: 2.3, tilt: 0.42, yaw: 3.8 },
  },
  {
    id: "preset-local-newsroom",
    ref: "organization/local-newsroom",
    seed: 42,
    camera: { floor: { place: "local-newsroom", index: 1 }, zoom: 1.5, tilt: 0.4 },
  },
  {
    id: "preset-product-studio",
    ref: "organization/product-studio",
    seed: 42,
    camera: { floor: { place: "product-studio", index: 1 }, zoom: 1.4, tilt: 0.45 },
  },

  // Teams and households: their rooms on the opened floor of their building or home; minds: their inner council.
  {
    id: "preset-news-desk",
    ref: "team/news-desk",
    seed: 42,
    camera: { floor: { place: "news-desk", index: 1 }, anchor: [572, 5.9, 592], zoom: 2, tilt: 0.55 },
  },
  {
    id: "preset-field-reporting",
    ref: "team/field-reporting",
    seed: 42,
    camera: { floor: { place: "field-reporting", index: 1 }, anchor: [585, 5.9, 598], zoom: 2, tilt: 0.55, yaw: 2.2 },
  },
  {
    id: "preset-development",
    ref: "team/development",
    seed: 42,
    camera: { floor: { place: "development", index: 1 }, anchor: [-144.5, 5.9, -70.1], zoom: 2.2, tilt: 0.45 },
  },
  {
    id: "preset-design-research",
    ref: "team/design-research",
    seed: 42,
    camera: { floor: { place: "design-research", index: 1 }, anchor: [-144.3, 5.9, -70.4], zoom: 2.6, tilt: 0.55 },
  },
  {
    id: "preset-quill-household",
    ref: "team/quill-household",
    seed: 42,
    camera: { floor: { place: "quill-household", index: 2 }, anchor: [-114, 4.1, -282], zoom: 1.25, tilt: 0.5, yaw: 3.4 },
  },
  {
    id: "preset-moss-household",
    ref: "team/moss-household",
    seed: 42,
    camera: { floor: { place: "moss-household", index: 1 }, zoom: 1.4, tilt: 0.5 },
  },
  {
    id: "preset-lumen-household",
    ref: "team/lumen-household",
    seed: 42,
    camera: { floor: { place: "lumen-household", index: 1 }, zoom: 1.4, tilt: 0.5 },
  },
  {
    id: "preset-brewed-awakening",
    ref: "team/brewed-awakening",
    seed: 42,
    camera: { floor: { place: "brewed-awakening", index: 2 }, zoom: 2.3, tilt: 0.62 },
  },
  {
    id: "preset-luna-mind",
    ref: "team/luna-mind",
    seed: 42,
    camera: { zoom: 1.3 },
  },

  // Standalone world skin whose view differs from its preview organization's default skin.
  {
    id: "skin-hierarchy",
    ref: "skin/hierarchy",
    seed: 42,
    camera: { zoom: 0.8 },
  },
];
