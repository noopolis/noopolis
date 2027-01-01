// What a frame of the city hands to the library people: who stands where, and what draws them once their file is in.
import type { BufferGeometry, Camera, IUniform, Material, Object3D, WebGLRenderer } from "three";
import type { OutfitId } from "@noopolis/model";
import type { AxisView, Point, SceneCamera } from "../../layout/index.ts";
import type { ProfileLook } from "../../../core/index.ts";
import type { LibraryPerson, PeopleData } from "./pack.ts";

export type Carry = "none" | "bag" | "case" | "stick" | "back";

/** How tall the smallest are drawn from above, CSS pixels (crowd.ts). An old city fetches the file of its people when
 *  somebody is really as tall as that: before, nothing of their dress would be seen. */
export const SEEN_PX = 8;

/** How high the Romans sit over their soles, metres. */
export const ROMAN_SEAT = .41;

/** The library person somebody is, as they wear it (choice.ts). */
export interface Choice {
  readonly person: LibraryPerson;
  /** What each colour of the picture is multiplied by: skin, hair, upper and lower clothes, three packed bytes each. The
   *  fourth bytes of skin, upper and lower hold the hue of their hair as made, or 0 for hats. */
  readonly inks: readonly [number, number, number, number];
  readonly carry: Carry;
  /** A little taller or shorter than the scan. */
  readonly size: number;
  /** Seconds into a standing motion, so neighbours never move together. */
  readonly offset: number;
}

/** On a bike whose saddle is high or low, behind the box of a cargo bike, or on a scooter. */
export type Ride = "ride" | "ridelow" | "upright" | "uprightlow" | "ridebox" | "scooter";
/** What a spectator does on a row of the Colosseum. */
export type Watch = "clap" | "lean" | "raise" | "up" | "upclap" | "rise";
export type Act = "stand" | "walk" | "talk" | "listen" | "phone" | "sit" | "type" | Ride | Watch;

export interface Figure {
  id: string;
  x: number; y: number; z: number;
  /** The way they face on the ground. */
  ahead: number; across: number;
  /** World units a metre. */
  unit: number;
  act: Act;
  /** The way walked or rolled so far, world units. */
  stride: number;
  /** Lit as a body in a room (1) instead of the street (0). */
  room: number;
  /** A Roman on a step lower than their seat: by how much, metres. */
  low?: number;
  /** How far a rider leans to their right with the bike, radians. */
  lean?: number;
  /** A child: with a body of their own (child.ts). */
  child?: boolean;
  /** What the profile of a named agent gives their look; none for the crowd. */
  profile?: ProfileLook | undefined;
  /** Who they are and what they wear, where the place settles it. */
  wears?: Choice | undefined;
  /** How a scene has posed them (puppet.ts), instead of a motion for `act`; and what they bear, posed in the same way. */
  pose?: Float32Array; bears?: { readonly wears: Choice; readonly pose: Float32Array } | undefined;
  /** At a formal table: in business clothes, or as the library person named here. */
  formal?: boolean | string;
  /** A venue may limit the available clothes or choose a particular person. */
  among?: (persons: PeopleData["persons"], formal?: boolean | string) => PeopleData["persons"];
}

/** What draws them (crowd.ts). `casters` takes the shadows, null in a frame without them. */
export interface PeopleDraws {
  emit(figures: readonly Figure[], view: AxisView, seconds: number, list: Object3D[], casters: { geometry: BufferGeometry; instanced: boolean; material?: Material }[] | null): boolean;
  dispose(): void;
}

/** Everybody, and what draws them: both come with the file, so no other look or city loads them. */
export interface Library {
  readonly data: PeopleData;
  readonly Crowd: new (data: PeopleData, city: Readonly<Record<string, IUniform>>, renderer: WebGLRenderer, camera: Camera) => PeopleDraws;
  /** Who somebody is by their outfit, where all dress of this library is of one period; undefined where it has none for it. */
  readonly dress?: ((id: string, outfit: OutfitId | undefined, presents?: ProfileLook["presents"], child?: boolean) => Choice | undefined) | undefined;
  /** The top of a figure's head in the world at `seconds` (crown.ts). */
  readonly crown: (f: Figure, data: PeopleData, seconds: number, camera: Pick<SceneCamera, "down">) => Point;
}

/** The people the card of a canvas holds: set by what draws them, read before the crowd wears them (gate.ts). */
export const holding = new WeakMap<object, PeopleData>();

/** The Romans once their file is in, and who a building of theirs puts into the next picture; the painter takes those out. `plays`
 *  gives somebody of the crowd the pose and the things of their part. */
export const guest: { plays?: ((f: Figure) => void) | undefined; library?: Library | undefined; waiting?: boolean; now?: { readonly library: Library; readonly figures: Figure[]; readonly staged?: ReadonlySet<string> | undefined } | undefined } = {};

const listeners = new Set<() => void>();
/** Notifies mounted views that people library assets or GPU state changed. */
export function notifyLibrary(): void { for (const fn of [...listeners]) fn(); }
/** Subscribes to people library readiness and failure events so quiet views repaint immediately. */
export function onLibraryLoaded(listener: () => void): () => void {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
