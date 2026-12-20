// Draws the planned gardens of the Pompeii houses that use the garden kit (RENDERED_GARDEN_HOUSES), and names them
// for the cutaway viewer with the basis of each choice. Every other house keeps its base planting.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { drawGarden } from "./ancient-garden-draw.ts";
import { planGarden } from "./ancient-garden-layout.ts";
import type { GardenPlan, Provenance } from "./ancient-garden-types.ts";
import { gardenCandidates, gardenInput, gardenSpaces, RENDERED_GARDEN_HOUSES } from "./pompeii-garden-houses.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";

const cache = new WeakMap<PompeiiHouse, GardenPlan[]>();

/** The gardens of a house, planned once. Empty for every house outside the pilot. */
export function pompeiiGardens(plan: PompeiiHouse): GardenPlan[] {
  if (!RENDERED_GARDEN_HOUSES.has(plan.id)) return [];
  let known = cache.get(plan);
  if (!known) cache.set(plan, (known = gardenSpaces(plan).map((space) => planGarden(gardenInput(plan, space)))));
  return known;
}

/** Rooms whose base planting the new gardens replace (including any dropped overlapping room). */
export function gardenOwnedRooms(plan: PompeiiHouse): ReadonlySet<string> {
  return RENDERED_GARDEN_HOUSES.has(plan.id) ? new Set(gardenCandidates(plan).map((s) => s.room.id)) : new Set();
}

export function drawPompeiiGardens(m: CitySolids, plan: PompeiiHouse): void {
  for (const garden of pompeiiGardens(plan)) drawGarden(m, garden);
}

const tag = (p: Provenance): string => p.basis;

/** Viewer labels: where each kind of choice sits and whether it is attested, reconstructed or a hypothesis. */
export function pompeiiGardenLabels(plan: PompeiiHouse): { name: string; local: [number, number] }[] {
  const out: { name: string; local: [number, number] }[] = [];
  for (const g of pompeiiGardens(plan)) {
    const basin = g.basins[0], bed = g.beds[0];
    if (basin) out.push({ name: `Pool (${tag(basin.provenance)}, size reconstructed)`, local: [(basin.rect[0] + basin.rect[1]) / 2, (basin.rect[2] + basin.rect[3]) / 2] });
    if (bed) out.push({ name: "Planting (reconstructed by analogy)", local: [(bed.rect[0] + bed.rect[1]) / 2, (bed.rect[2] + bed.rect[3]) / 2] });
    if (g.apron) out.push({ name: `Stair forecourt (${tag(g.apron.provenance)})`, local: [(g.apron.rect[0] + g.apron.rect[1]) / 2, (g.apron.rect[2] + g.apron.rect[3]) / 2] });
    const free = g.pieces.filter((p) => p.mount === "free");
    if (free.length) {
      const n = free.length;
      out.push({ name: "Garden sculpture (attested, spots inferred)", local: [free.reduce((s, p) => s + p.at[0], 0) / n, free.reduce((s, p) => s + p.at[1], 0) / n] });
    }
  }
  return out;
}
