// The crowd's colours and travel-group bands for a society's population, as the street walkers draw them.
import { projectPopulation, resolvePopulationGroups, type Society } from "@noopolis/model";
import { populations } from "../../../core/index.ts";
import { materialRgb, robotEnamel, robotHardware, type GroupColorKey } from "../../../shared/layout/index.ts";
import type { CrowdGroupBand, CrowdPlaceArea } from "../layout/street-crowd-placement.ts";
import type { StreetScene } from "../layout/street-scene.ts";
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
