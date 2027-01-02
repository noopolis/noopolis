// The seam between the editor and a drawing engine. Every engine in ../manifest.ts satisfies
// WorldEngine; a later engine (React panes, three.js scenes) replaces one entry at a time.
import type { Steps } from "./steps.ts";
import type { WorldDebug } from "./world-debug.ts";
import type { CharacterDressing, EngineId, FurnitureDressing, NetworkDressing, PlaceDressings, SkinDefinition, Society, TransportDressing, TransportKindId, TransportNetwork } from "@noopolis/model";

export type { EngineId };

export const WORLD_FIRST_VIEW_READY_EVENT = "noopolis:world-first-view-ready";

// A point in canvas pixels, from the canvas's top left corner.
export interface WorldPoint { x: number; y: number }

// What a skin says to an engine: its words, how it dresses each transport kind (name and vehicle model), how it
// draws each network and which street furniture it stands along them.
export interface WorldDressing {
  readonly skin: string;
  readonly artSet: string;
  readonly vocabulary: Readonly<Record<string, string>>;
  readonly transport: Readonly<Partial<Record<TransportKindId, Readonly<TransportDressing>>>>;
  readonly networks: Readonly<Partial<Record<TransportNetwork, NetworkDressing>>>;
  readonly furniture: Readonly<FurnitureDressing>;
  readonly places: Readonly<PlaceDressings>;
  // How agents are dressed by civic role and workplace; unset keeps the bare robots.
  readonly characters?: Readonly<CharacterDressing> | undefined;
}

// The editor's view state. Engines read the fields they know and may keep their camera here.
export interface WorldUi {
  focus: string;
  selected?: string | null;
  zoom?: number;
  [state: string]: unknown;
}

// Opens the inspector on a person or group: (id, scroll, person, keepScene).
export type WorldInspect = (id: string, scroll?: boolean, person?: boolean, keepScene?: boolean) => void;

// Editor callbacks an engine may call (drop a preset, visit another scene, ...).
export type WorldActions = Readonly<Record<string, unknown>>;

export interface WorldMount {
  canvas: HTMLCanvasElement;
  project: Society;
  ui: WorldUi;
  inspect: WorldInspect;
  actions: WorldActions;
  dressing: WorldDressing;
}

// An observed frame from the live session. Engines draw it and keep no clock.
export type LiveFrame = Readonly<Record<string, unknown>>;

// Choosing a building of a real city's map for a new group: the view outlines and names the free building that suits
// `want` under the pointer, and hands the one clicked to `pick` by its map index.
export interface PlaceChoice {
  want: "home" | "work";
  pick(building: number): void;
}

// A link to another world, drawn on this world's map: a pin on this city's own map origin with its two cards, and a
// dashed line from it toward the linked world, which lies off the map at its real bearing (degrees from north).
export interface WorldLinkMarks {
  here: { title: string; detail: string };
  link: { title: string; detail: string };
  away: { title: string; detail: string; bearing: number };
  // What the link keeps apart, as chips along the bottom of the map.
  chips: readonly string[];
}

export interface WorldView {
  draw(): void;
  resize(): void;
  zoom(step: number): void;
  fit(): void;
  // The id of the place, group or person drawn under a point, if any.
  pick(point: WorldPoint): string | null;
  setLiveFrame(frame: LiveFrame | null, animate?: boolean): void;
  dispose(): void;
  select?(): void;
  focus?(id: string): void;
  follow?(id: string): boolean;
  // Follows an agent or crowd member on camera using the view's own follow mode.
  followAgent?(id: string, name?: string): boolean;
  // Flies the camera to a place or group and opens it, as the place finder does.
  visitPlace?(id: string): boolean;
  // Frames these places together on the whole world, opening none, in the part of the view between the pixels other
  // controls cover at its top and bottom; false when the view cannot (a place is open).
  frame?(ids: readonly string[], cover?: { top: number; bottom: number }): boolean;
  // Draws a link to another world over the map, or removes it with null.
  linkMarks?(marks: WorldLinkMarks | null): void;
  // Starts choosing a building on the map, or stops with null.
  choosePlace?(choice: PlaceChoice | null): void;
  // GPU geometries and textures a WebGL view still holds; both are zero once it is disposed.
  memory?(): { geometries: number; textures: number } | null;
  // What the debug pointer reads and restores (world-debug.ts), built on the first call.
  debug?(): WorldDebug;
}

// A mount split into steps: each `yield` is a point where the page may run other work before the next step, and a
// yielded promise is work the next step waits for (Steps). Nothing on screen changes before the last step, which draws the first frame; abandoning the steps
// (`return()`) releases what the earlier ones took.
export type MountSteps = Steps<WorldView>;

export interface WorldEngine {
  readonly id: EngineId;
  mount(target: WorldMount): WorldView;
  // The same mount in steps, for an engine whose mount is heavy; `mount` runs them all at once.
  // A staged mount may prepare its renderer before the layout arrives, then wait before reading its buildings.
  mountInSteps?(target: WorldMount, layoutReady?: Promise<void>): MountSteps;
  // A still picture of a project in one skin, for Library cards and skin pickers.
  thumbnail(project: Society, skin: SkinDefinition | undefined, kind: string): HTMLCanvasElement;
}
