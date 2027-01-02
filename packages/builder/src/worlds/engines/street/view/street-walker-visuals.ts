// The crowd's colours and travel-group bands for a society's population, as the street walkers draw them.
import { projectPopulation, resolvePopulationGroups, type Society } from "@noopolis/model";
import { populations, qualityChoice, renderLook, type LiveLooks, type WorkSteps } from "../../../core/index.ts";
import { materialRgb, robotEnamel, robotHardware, type GroupColorKey, type SceneCamera } from "../../../shared/layout/index.ts";
import { automaticPhone, dressPeriodPerson, periodStyle, personOf, type TrafficPose } from "../../../shared/three/index.ts";
import { ancientFinishes } from "../layout/ancient-finishes.ts";
import type { CrowdGroupBand, CrowdPlaceArea } from "../layout/street-crowd-placement.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { squareOccupantSteps, type SquareMemory, type SquarePose } from "../layout/street-square-life.ts";
import type { StreetCut } from "./street-playback-types.ts";

export function populationVisuals(project: Society): { seed: string; groupCycle: GroupColorKey[]; groupBands?: CrowdGroupBand[] } {
  const seed = project.population ? `${project.id}:${project.population}` : project.id;
  const groupCycle: GroupColorKey[] = ["coral", "coral", "gold", "green", "blue"];
  try {
    const settings = projectPopulation(project, populations.preset);
    if (!settings) return { seed, groupCycle };
    const leaves = resolvePopulationGroups(settings);
    const total = leaves.reduce((sum, leaf) => sum + leaf.count, 0);
    if (total <= 0) return { seed, groupCycle };
    const byKind = new Map<CrowdGroupBand["kind"], { weight: number; minSize: number; maxSize: number; guide: boolean }>();
    for (const leaf of leaves) {
      for (const spec of leaf.travelGroups ?? []) {
        const w = (leaf.count / total) * spec.share;
        const minSize = typeof spec.size === "number" ? spec.size : spec.size.from;
        const maxSize = typeof spec.size === "number" ? spec.size : spec.size.to;
        const prev = byKind.get(spec.kind);
        if (prev) {
          prev.weight += w;
          prev.minSize = Math.min(prev.minSize, minSize);
          prev.maxSize = Math.max(prev.maxSize, maxSize);
          prev.guide ||= Boolean(spec.guide || spec.kind === "tour");
        } else {
          byKind.set(spec.kind, { weight: w, minSize, maxSize, guide: Boolean(spec.guide || spec.kind === "tour") });
        }
      }
    }
    const groupBands: CrowdGroupBand[] = [...byKind.entries()].map(([kind, entry]) => ({
      kind, weight: entry.weight, minSize: entry.minSize, maxSize: entry.maxSize, ...(entry.guide ? { guide: true } : {}),
    }));
    return { seed, groupCycle, ...(groupBands.length ? { groupBands } : {}) };
  } catch {
    return { seed, groupCycle };
  }
}

// The colour a walker's robot body wears, by its enamel, for the far figure that stands in for it.
// Remembered by walker id too, since the crowd asks again for every walker each frame.
const enamels = new Map<string, [number, number, number]>(), enamelById = new Map<string, readonly [number, number, number]>();
export const enamelOf = (id: string): readonly [number, number, number] => {
  let rgb = enamelById.get(id);
  if (rgb) return rgb;
  const hex = robotEnamel(robotHardware(id));
  let paint = enamels.get(hex);
  if (!paint) enamels.set(hex, paint = materialRgb(hex));
  if (enamelById.size > 60_000) enamelById.clear();
  enamelById.set(id, rgb = paint);
  return rgb;
};

/** How much of somebody seen from above is hair, and what their folds and their own shadow leave of the light: with the dark
 *  rim of a mark this gives the mean colour of the bodies it stands for, 130 105 75 in Rome at one in the afternoon. */
const HAIR_SEEN = .22, SHADE = .85;
type Rgb = readonly [number, number, number];
/** The colour of somebody in clothes, and the same with their shade in it: a mark on the map has none of its own. */
export interface WornColour { readonly lit: Rgb; readonly shaded: Rgb }
const worn = new Map<string, WornColour>();

/** What somebody of an old city wears, as one colour: their cloth and hair from above. For their dots in the Detailed look;
 *  undefined in every other look and city. */
export function wornColours(city: string | undefined, looks: LiveLooks): ((id: string) => WornColour | undefined) | undefined {
  if (!city || !ancientFinishes(city) || renderLook() !== "detailed") return undefined;
  return (id) => {
    if (looks(id) !== "person") return undefined;
    const outfit = looks.periodOutfit?.(id), key = outfit ? id + "|" + outfit : id;
    let colour = worn.get(key);
    if (!colour) {
      const own = personOf(id, false), person = outfit ? dressPeriodPerson(own, outfit) : own, style = outfit && periodStyle(outfit);
      const cloth = materialRgb((style && (style.toga ?? style.mantle)) ?? person.shirt), hair = person.palette[1]!;
      const seen = (i: 0 | 1 | 2): number => cloth[i] * (1 - HAIR_SEEN) + (hair >> 16 - 8 * i & 255) / 255 * HAIR_SEEN;
      const lit: Rgb = [seen(0), seen(1), seen(2)];
      if (worn.size > 60_000) worn.clear();
      worn.set(key, colour = { lit, shaded: [lit[0] * SHADE, lit[1] * SHADE, lit[2] * SHADE] });
    }
    return colour;
  };
}

/** The floor of an opened building that shows its crowd. */
export function cutawayArea(city: StreetScene, overlay: StreetCut | undefined): CrowdPlaceArea | undefined {
  if (!overlay || (overlay.amount ?? 0) <= 0.5 || !overlay.id) return undefined;
  const building = city.buildings.get(overlay.id);
  // Private homes and residential blocks hold only their own named residents, never scattered crowd figures.
  if (!building || building.kind === "house") return undefined;
  return {
    id: building.id,
    x: building.x,
    y: overlay.focus?.floor ?? building.shell.base,
    z: building.z,
    halfW: Math.max(1.5, building.shell.width * 0.36),
    halfD: Math.max(1.5, building.shell.depth * 0.36),
  };
}

// True-mean clothes-and-shade neutral tones close to hazed street brightness for mid-zoom crowd fade-in (Detailed only).
// DotDraws multiplies figure RGB by daylightGain * 0.72, keeping mid-zoom figures close to street grey without brown dirt.
const CALM_COATS: readonly Rgb[] = [
  [0.60, 0.62, 0.65], [0.64, 0.65, 0.67], [0.56, 0.59, 0.63], [0.67, 0.68, 0.70],
  [0.58, 0.61, 0.63], [0.62, 0.63, 0.65], [0.54, 0.57, 0.61], [0.69, 0.70, 0.72],
];

/** Calm coat tone for an anonymous walker in aerial Detailed views before the people library loads. */
export function calmCrowdTone(id: string): Rgb {
  let h = 2166136261;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  return CALM_COATS[(h >>> 0) % CALM_COATS.length]!;
}

/** Scalar snapshot of camera and world instant for O(1) still-frame reuse without string serialization. */
export interface WalkerStamp {
  readonly share: number;
  readonly w: number; readonly h: number; readonly scale: number; readonly ox: number; readonly oy: number;
  readonly rx: number; readonly ry: number; readonly rz: number;
  readonly dx: number; readonly dy: number; readonly dz: number;
  readonly ex: number; readonly ey: number; readonly ez: number; readonly focal: number;
  readonly viewer: string | undefined; readonly near: number; readonly far: number;
  readonly survey: number; readonly tick: number; readonly minute: number | undefined;
  readonly at: Readonly<Record<string, number>> | undefined;
}

// Only the distant, anonymous dots of a map. Add parties as the camera approaches, reaching
// the full crowd before any of the dots turn into bodies. Never thin a first-person view.
export function crowdShare(pixels: number, project: string, selected?: string | null): number {
  // Opening a preset selects the society itself. A specific selection keeps its surroundings intact.
  if (selected && selected !== project) return 1;
  if (pixels >= 7 || !automaticPhone() || qualityChoice() !== "auto" || !(globalThis.navigator?.maxTouchPoints > 0)) return 1;
  return Math.max(.25, .25 + (pixels - 3) * .75 / 4);
}

export function walkerStamp(
  camera: SceneCamera, survey: number, tick: number, minute: number | undefined, at: Readonly<Record<string, number>> | undefined, share = 1,
): WalkerStamp {
  const e = camera.perspective;
  return {
    w: camera.w, h: camera.h, scale: camera.scale, ox: camera.ox, oy: camera.oy,
    rx: camera.right[0], ry: camera.right[1], rz: camera.right[2],
    dx: camera.down[0], dy: camera.down[1], dz: camera.down[2],
    ex: e ? (e.eye[0] ?? 0) : NaN, ey: e ? (e.eye[1] ?? 0) : NaN, ez: e ? (e.eye[2] ?? 0) : NaN, focal: e ? e.focal : 0,
    viewer: e?.viewer, near: e ? e.near : 0, far: e ? e.far : 0, survey, tick, minute, at, share,
  };
}

export function sameStamp(a: WalkerStamp | null, b: WalkerStamp | null): boolean {
  if (!a || !b) return false;
  return a.share === b.share && a.w === b.w && a.h === b.h && a.scale === b.scale && a.ox === b.ox && a.oy === b.oy
    && a.rx === b.rx && a.ry === b.ry && a.rz === b.rz && a.dx === b.dx && a.dy === b.dy && a.dz === b.dz
    && ((Number.isNaN(a.ex) && Number.isNaN(b.ex)) || (a.ex === b.ex && a.ey === b.ey && a.ez === b.ez))
    && a.focal === b.focal && a.viewer === b.viewer && a.near === b.near && a.far === b.far
    && a.survey === b.survey && a.tick === b.tick && a.minute === b.minute && a.at === b.at;
}

// A tile or texture can finish between two paints of the same instant. Reuse the
// positions, but always read each named resident's latest pose from this frame.
export class SquareFrame {
  private readonly memories = new Map<string, SquareMemory>();
  private stamp: WalkerStamp | null = null;
  private stayingIds: string[] = [];
  private stayingSites: unknown[] = [];
  private poses: SquarePose[] = [];

  private sameStaying(staying: ReadonlyMap<string, StreetPose>): boolean {
    if (staying.size !== this.stayingIds.length) return false;
    let i = 0;
    for (const [id, pose] of staying) {
      if (this.stayingIds[i] !== id || this.stayingSites[i] !== pose["siteId"]) return false;
      i++;
    }
    return true;
  }

  *draw(stamp: WalkerStamp | null, areas: readonly CrowdPlaceArea[], staying: ReadonlyMap<string, StreetPose>,
    crowd: Readonly<Record<string, number>> | undefined, seed: string, tick: number, scale: number,
    bounds: readonly [number, number, number, number], emit: (pose: SquarePose, person: StreetPose | undefined) => void,
    blocked: (x: number, z: number) => boolean): WorkSteps<void> {
    if (sameStamp(this.stamp, stamp) && this.sameStaying(staying)) {
      for (const pose of this.poses) emit(pose, staying.get(pose.id));
      return;
    }
    // A gesture may end before the new list is complete.
    this.stamp = null;
    this.poses.length = 0;
    yield* squareOccupantSteps(areas, staying.values(), crowd, seed, tick, scale, bounds, (pose, person) => {
      if (stamp) this.poses.push(pose);
      emit(pose, person);
    }, this.memories, blocked, stamp?.share);
    this.stamp = stamp;
    this.stayingIds.length = 0;
    this.stayingSites.length = 0;
    if (stamp) for (const [id, pose] of staying) { this.stayingIds.push(id); this.stayingSites.push(pose["siteId"]); }
  }
}

export interface CrowdTail {
  readonly stamp: WalkerStamp;
  readonly travelling: number;
  readonly recorded: number;
  readonly selected: string | null | undefined;
  readonly start: number;
  readonly total: number;
  readonly links: ArrayLike<number> | undefined;
  readonly count: number;
  readonly dots: number;
  readonly bodies: readonly TrafficPose[];
  readonly reserved: readonly { x: number; y?: number; z: number }[];
}

export function sameCrowdTail(
  cached: CrowdTail | undefined, stamp: WalkerStamp | null, travelling: number, recorded: number,
  selected: string | null | undefined, start: number, total: number, links: ArrayLike<number> | undefined,
  reserved: readonly { x: number; y?: number; z: number }[],
): cached is CrowdTail {
  if (!cached || !sameStamp(cached.stamp, stamp)) return false;
  if (cached.travelling !== travelling || cached.recorded !== recorded || cached.selected !== selected
    || cached.start !== start || cached.total !== total || cached.links !== links || cached.reserved.length !== reserved.length) return false;
  for (let i = 0; i < reserved.length; i++) {
    const a = cached.reserved[i]!, b = reserved[i]!;
    if (a.x !== b.x || a.y !== b.y || a.z !== b.z) return false;
  }
  return true;
}
