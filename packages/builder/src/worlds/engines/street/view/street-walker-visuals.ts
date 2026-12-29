// The crowd's colours and travel-group bands for a society's population, as the street walkers draw them.
import { projectPopulation, resolvePopulationGroups, type Society } from "@noopolis/model";
import { populations, renderLook, type LiveLooks } from "../../../core/index.ts";
import { materialRgb, robotEnamel, robotHardware, type GroupColorKey } from "../../../shared/layout/index.ts";
import { dressPeriodPerson, periodStyle, personOf } from "../../../shared/three/index.ts";
import { ancientFinishes } from "../layout/ancient-finishes.ts";
import type { CrowdGroupBand, CrowdPlaceArea } from "../layout/street-crowd-placement.ts";
import type { StreetScene } from "../layout/street-scene.ts";
import type { StreetPose } from "../three/street-movement.ts";
import { squareOccupants, type SquareMemory, type SquarePose } from "../layout/street-square-life.ts";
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

// A tile or texture can finish between two paints of the same instant. Reuse the
// positions, but always read each named resident's latest pose from this frame.
export class SquareFrame {
  private readonly memories = new Map<string, SquareMemory>();
  private key = "";
  private poses: SquarePose[] = [];

  draw(frame: string, areas: readonly CrowdPlaceArea[], staying: ReadonlyMap<string, StreetPose>,
    crowd: Readonly<Record<string, number>> | undefined, seed: string, tick: number, scale: number,
    bounds: readonly [number, number, number, number], emit: (pose: SquarePose, person: StreetPose | undefined) => void,
    blocked: (x: number, z: number) => boolean): void {
    const key = frame && frame + JSON.stringify([...staying].map(([id, p]) => [id, p["siteId"]]));
    if (key && this.key === key) {
      for (const pose of this.poses) emit(pose, staying.get(pose.id));
      return;
    }
    this.poses = [];
    squareOccupants(areas, staying.values(), crowd, seed, tick, scale, bounds, (pose, person) => {
      if (key) this.poses.push(pose);
      emit(pose, person);
    }, this.memories, blocked);
    this.key = key;
  }
}
