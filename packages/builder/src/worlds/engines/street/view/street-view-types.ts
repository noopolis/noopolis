// The shapes the street world view shares with its parts: the view state it keeps its camera in, the editor
// actions it calls, a place the camera can be framed on and the slice of the live layer it reads.
import type { WorldActions, WorldUi } from "../../../core/index.ts";
import type { CameraPose, Point, SitMotion } from "../../../shared/layout/index.ts";
import type { FilmWriter } from "./city-film-messages.ts";
import type { StoryTeller } from "./city-story-voice.ts";

// The view state fields this engine keeps its camera, floor and scope in.
export interface StreetUi extends WorldUi, CameraPose {
  zoom: number;
  buildingRoom?: string | null;
  cityScope?: string;
  cityTarget?: string | null;
  cityFloorPlace?: string | null;
  cityFloor?: number;
  captureFov?: number | undefined;
  cityAnchor?: number[] | null;
  cityPinned?: readonly string[] | null;
  cityOpeningZoom?: number;
  cityPlan?: boolean;
  cityTab?: string | undefined;
  cityTourSeen?: boolean;
  // A project just opened new: a real city offers its tour (city-director.ts).
  cityTourOffer?: boolean;
  // A viewer asked for the town's tour, maybe before the view was there to play it: it starts once the view can draw.
  cityTourAsked?: boolean;
  // A real city's tour is playing: a view mounted again (a place opened or closed) picks it up.
  cityTourPlaying?: boolean;
  shelf?: unknown;
  // The world builder is open: the world is paused for editing.
  worldBuilderOpen?: boolean;
  inspectorOpen?: boolean;
  showTraffic?: boolean;
  trafficFilter?: "all" | "people" | "vehicles";
  showTransit?: boolean;
  showActivity?: boolean;
  showWalkways?: boolean;
  showVitals?: boolean;
  showSentiments?: boolean;
  floorEntry?: { id: string; index: number } | null;
  // The society's focus (worldFocus): shown once, and unlocked by the viewer to see the city.
  cityFocused?: boolean;
  cityUnlocked?: boolean;
}

// The editor callbacks this engine calls.
export interface StreetActions extends WorldActions {
  visitScene?(id: string | null, skin: string): void;
  sameSkin(id: string): boolean;
  previousOwner?: string;
  drop?: ((payload: string, entity: string) => void) | undefined;
  dropPreset(id: string, parent: string | null): void;
  dropAsset(id: string, entity: string): void;
  dropSkin(id: string, group: string): void;
  /** The tour's storyteller: one short ask on the chat model set up in Settings > Providers. */
  tell?: StoryTeller | undefined;
  /** The browser model the tour film's family messages are written on. */
  writer?: FilmWriter | undefined;
}

// Where the camera can be framed: a station, a vehicle, an agent or a followed body.
export interface FrameTarget {
  at: Point;
  walk?: Point | undefined;
  ride?: Point | undefined;
  anchor?: Point | undefined;
  span?: number | undefined;
}
// A framed place that also has a name in the heading.
export interface Landmark extends FrameTarget { id: string; name: string; detail?: string | undefined; mode?: string | undefined }

// Where an agent or a vehicle is now, as the live layer reports it.
export interface ActorPose {
  sit?: SitMotion;
  awake?: boolean;
  at?: Point | undefined;
  offstage?: boolean | undefined;
  scale?: number | undefined;
  interiorScale?: number | undefined;
  posture?: string | undefined;
  inside?: { id: string; floor: number } | undefined;
  /** The way the body faces, as the live layer draws it (an angle from +x toward +z). */
  heading?: number | undefined;
}

// What the finder and the follow button need of a place: an agent or a vehicle by id and type.
/** A body to follow; `span` widens the follow's shot by that factor (the city tour pulls back to show the crowd). */
export interface FollowEntry { id: string; name: string; type: string; vehicleId?: string | undefined; span?: number | undefined }
