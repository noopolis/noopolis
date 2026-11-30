// The DOM-free services the live session, the world builder and the CLI use from the street engine.
import type { Society } from "@noopolis/model";
import { createStreetRouter as router } from "../engines/street/three/street-paths.ts";
import { installPedestrianNavigation as pedestrians, type PedestrianLocate } from "../engines/street/three/street-pedestrian-navigation.ts";
import type { StreetRoute } from "../engines/street/three/street-router-types.ts";
import type { StreetScene } from "../engines/street/three/street-scene.ts";
import type { CrowdRouter } from "../engines/street/layout/street-platform-crowd.ts";
import { metropolisScene as metropolis, neighborhoodScene as neighborhood } from "../engines/street/three/street-models.ts";
import { romanEmpireScene as romanEmpire } from "../engines/street/three/roman-empire-scene.ts";
import { streetContext as context, streetSceneModel as sceneModel } from "../engines/street/view/street-paths-context.ts";
import { transitCapacity as capacity } from "../engines/street/view/street-transit-capacity.ts";
import { robotHardware as hardware, type RobotHardware } from "../shared/layout/robot-hardware.ts";
import { wheelZoomStep as zoomStep } from "../shared/layout/zoom.ts";

export type { StreetScene };
// Routes a traveller between two places on the physical street paths.
export type StreetRouter = StreetRoute & CrowdRouter;

// One immutable placement of doors, curbs, bays and roads per compilation, built on first use.
export interface StreetContext { city: StreetScene; router: StreetRouter; locate: PedestrianLocate }
export type StreetContextReader = () => StreetContext | null;

export interface TransitCapacity { maxBuses: number; defaultBuses: number; rail: boolean; [limit: string]: unknown }

type SceneBuilder = (project: Society, furniture?: boolean, includeDistricts?: boolean) => StreetScene;

export const createStreetRouter: typeof router = router;
export const metropolisScene: SceneBuilder = metropolis;
export const neighborhoodScene: SceneBuilder = neighborhood;
export const romanEmpireScene: (project: Society, furniture?: boolean) => StreetScene = romanEmpire;
export const streetSceneModel: (skin: string) => SceneBuilder | undefined = sceneModel;
export const streetContext: (project: Society) => StreetContextReader = context;
export const transitCapacity: (project: Society, streets?: StreetContext | null) => TransitCapacity = capacity;
export const installPedestrianNavigation: typeof pedestrians = pedestrians;
// The seeded robot hardware (colors, parts) of one person.
export const robotHardware: (id: string) => RobotHardware = hardware;
// The zoom factor a wheel or trackpad event asks for.
export const wheelZoomStep: (scale: number, event: WheelEvent, pageHeight?: number) => number = zoomStep;
