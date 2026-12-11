// The interior kit's models (blender/build_interiors.py), loaded when a building first opens: the far file at once (a
// few faces a fixture), then the near one. Each hands layout its meshes (adoptInteriorKit); floors laid out from then
// on draw the models, and `interiorKitVersion` tells a view its open floors may be laid out again. Looks only.
import { loadModelFile } from "#body-models";
import { adoptInteriorKit, hasInteriorKit, type KitDetail } from "../layout/index.ts";
import { readGlb } from "./body-glb.ts";

const asked = new Set<KitDetail>();

async function load(detail: KitDetail): Promise<void> {
  const models = readGlb(await loadModelFile("interiors/" + detail));
  if (!hasInteriorKit(detail)) adoptInteriorKit(detail, models.meshes);
}

/** Starts loading the kit, far file first; later calls do nothing. */
export function requestInteriorKit(): void {
  if (asked.has("near")) return;
  asked.add("far").add("near");
  load("far").then(() => load("near")).catch((error: unknown) => console.error("The interior kit did not load.", error));
}

/** Loads both files and waits for them, for code that must draw the kit at once (tests, stills). */
export async function preloadInteriorKit(): Promise<void> {
  asked.add("far").add("near");
  await load("far");
  await load("near");
}
