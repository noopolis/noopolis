// The DOM-free services the live session, the world builder and the CLI use from JavaScript engine code.
// Their sources stay JavaScript until three.js replaces canvas2d/, so the contract names their shapes here.
import type { Society } from "@noopolis/model";
import { createStreetRouter as router } from "../engines/street/canvas2d/street-paths.js";
import { installPedestrianNavigation as pedestrians } from "../engines/street/canvas2d/street-pedestrian-navigation.js";
import { metropolisScene as metropolis, neighborhoodScene as neighborhood } from "../engines/street/canvas2d/street-models.js";
import { romanEmpireScene as romanEmpire } from "../engines/street/canvas2d/roman-empire-scene.js";
import { streetContext as context, streetSceneModel as sceneModel } from "../engines/street/canvas2d/street-paths-context.js";
import { transitCapacity as capacity } from "../engines/street/canvas2d/street-transit-capacity.js";
import { robotHardware as hardware } from "../shared/canvas2d/robot-design.js";
import { wheelZoomStep as zoomStep } from "../shared/canvas2d/zoom.js";

// A street skin's built scene: places, streets, transit and the meshes they are drawn from.
export interface StreetScene {
  bounds: unknown;
  places: Map<string, unknown>;
  streetRouter?: StreetRouter;
  [part: string]: unknown;
}

// Routes a traveller between two places on the physical street paths.
export interface StreetRouter {
  (from: string, to: string, mode: string, options?: object): unknown;
  // The parking bays of a place, nearest first.
  parkingSpaces(place: string): { id: string }[];
}

// One immutable placement of doors, curbs, bays and roads per compilation, built on first use.
export interface StreetContext { city: StreetScene; router: StreetRouter; locate: unknown }
export type StreetContextReader = () => StreetContext | null;

export interface TransitCapacity { maxBuses: number; defaultBuses: number; rail: boolean; [limit: string]: unknown }

type SceneBuilder = (project: Society, furniture?: boolean, includeDistricts?: boolean) => StreetScene;

export const createStreetRouter: (city: StreetScene) => StreetRouter = router;
export const metropolisScene: SceneBuilder = metropolis;
export const neighborhoodScene: SceneBuilder = neighborhood;
export const romanEmpireScene: (project: Society, furniture?: boolean) => StreetScene = romanEmpire;
export const streetSceneModel: (skin: string) => SceneBuilder | undefined = sceneModel;
export const streetContext: (project: Society) => StreetContextReader = context;
export const transitCapacity: (project: Society, streets?: StreetContext | null) => TransitCapacity = capacity;
export const installPedestrianNavigation: (project: Society, world: object, session: object, getStreets: StreetContextReader) => void =
  pedestrians;
// The seeded robot hardware (colors, parts) of one person.
export const robotHardware: (id: string) => Record<string, unknown> = hardware;
// The zoom factor a wheel or trackpad event asks for.
export const wheelZoomStep: (scale: number, event: WheelEvent, pageHeight?: number) => number = zoomStep;
