// Draws planned gardens for every Pompeii house with peristyle or garden spaces, and names them for the cutaway
// viewer with the basis of each choice (attested, reconstructed, hypothesis, or inferred). Labels are always unique
// per space so multi-garden houses (such as the House of the Faun) never emit duplicate cutaway labels.
import type { CitySolids } from "../../../shared/layout/index.ts";
import { drawGarden } from "./ancient-garden-draw.ts";
import { planGarden } from "./ancient-garden-layout.ts";
import type { GardenPlan, Provenance } from "./ancient-garden-types.ts";
import { gardenCandidates, gardenInput, gardenSpaces, specFor } from "./pompeii-garden-houses.ts";
import type { PompeiiHouse } from "./pompeii-house-plan.ts";

const cache = new WeakMap<PompeiiHouse, GardenPlan[]>();

/** The gardens of a Pompeii house, planned once and cached per house plan. */
export function pompeiiGardens(plan: PompeiiHouse): GardenPlan[] {
  let known = cache.get(plan);
  if (!known) cache.set(plan, (known = gardenSpaces(plan).map((space) => planGarden(gardenInput(plan, space)))));
  return known;
}

/** Rooms whose base planting the new gardens replace (including any dropped overlapping room). */
export function gardenOwnedRooms(plan: PompeiiHouse): ReadonlySet<string> {
  return new Set(gardenCandidates(plan).map((s) => s.room.id));
}

export function drawPompeiiGardens(m: CitySolids, plan: PompeiiHouse): void {
  for (const garden of pompeiiGardens(plan)) drawGarden(m, garden);
}

const tag = (p: Provenance): string => p.basis;

function plantingLabel(plan: PompeiiHouse, g: GardenPlan, roomTag: string): string {
  const roomId = g.id.split("/")[1] ?? "";
  const space = gardenSpaces(plan).find((s) => s.room.id === roomId);
  const spec = space ? specFor(plan, space) : undefined;
  const hasAttestedSpots = g.plants.some((p) => p.provenance.basis === "attested");
  const bedBasis = g.beds[0]?.provenance.basis ?? "reconstructed";
  const kindText = g.mode === "production"
    ? (g.cropKind === "vineyard" ? "Vineyard" : g.cropKind === "orchard" ? "Orchard" : "Kitchen garden")
    : g.mode === "reused" ? "Post-62 CE reuse garden" : "Planting";
  if (bedBasis === "attested") return `${kindText}${roomTag} (attested, Jashemski root cavities)`;
  if (hasAttestedSpots) return `${kindText}${roomTag} (fig and cavity spots attested, other species reconstructed)`;
  return `${kindText}${roomTag} (${spec?.inferredMode ? "inferred, " : ""}reconstructed by analogy)`;
}

/** Viewer labels: where each kind of choice sits and its basis, guaranteed unique per house. */
export function pompeiiGardenLabels(plan: PompeiiHouse): { name: string; local: [number, number] }[] {
  const gardens = pompeiiGardens(plan), multi = gardens.length > 1;
  const out: { name: string; local: [number, number] }[] = [];
  const seen = new Set<string>();
  const push = (raw: string, local: [number, number]): void => {
    let name = raw, k = 2;
    while (seen.has(name)) name = `${raw} #${k++}`;
    seen.add(name);
    out.push({ name, local });
  };
  for (const g of gardens) {
    const roomId = g.id.split("/")[1] ?? "";
    const roomTag = multi ? ` [${roomId}]` : "";
    const basin = g.basins[0], bed = g.beds[0];
    if (basin) {
      const note = basin.provenance.basis === "attested" ? "attested, size reconstructed" : "reconstructed";
      push(`Pool${roomTag} (${note})`, [(basin.rect[0] + basin.rect[1]) / 2, (basin.rect[2] + basin.rect[3]) / 2]);
    }
    if (bed) push(plantingLabel(plan, g, roomTag), [(bed.rect[0] + bed.rect[1]) / 2, (bed.rect[2] + bed.rect[3]) / 2]);
    if (g.apron) {
      const title = g.mode === "production" ? "Pergola dining area" : "Stair forecourt";
      push(`${title}${roomTag} (${tag(g.apron.provenance)})`, [(g.apron.rect[0] + g.apron.rect[1]) / 2, (g.apron.rect[2] + g.apron.rect[3]) / 2]);
    }
    const free = g.pieces.filter((p) => p.mount === "free");
    if (free.length) {
      const n = free.length;
      const basis = free.some((p) => p.provenance.basis === "attested") ? "attested, spots inferred" : tag(free[0]!.provenance);
      push(`Garden sculpture${roomTag} (${basis})`, [free.reduce((s, p) => s + p.at[0], 0) / n, free.reduce((s, p) => s + p.at[1], 0) / n]);
    }
  }
  return out;
}
