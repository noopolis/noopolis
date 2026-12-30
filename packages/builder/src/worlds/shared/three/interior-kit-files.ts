// The interior kit's models (blender/build_interiors.py), loaded when a building first opens: the far file at once (a
// few faces a fixture), then the near one. Each hands layout its meshes (adoptInteriorKit); floors laid out from then
// on draw the models, and `interiorKitVersion` tells a view its open floors may be laid out again. Looks only.
import { loadModelFile } from "#body-models";
import { clearRetryPause, nextRetryAt, nowMs } from "../../core/index.ts";
import { adoptInteriorKit, adoptStreetKit, hasInteriorKit, hasStreetKit, type KitDetail } from "../layout/index.ts";
import { readGlbSliced } from "./body-glb.ts";

const asked = new Set<KitDetail>();
let street: Promise<void> | undefined, retryAt = 0;

export function preloadStreetKit(): Promise<void> {
  return street ??= Promise.all((["far", "near"] as const).map(async (detail) => {
    if (!hasStreetKit(detail)) adoptStreetKit(detail, (await readGlbSliced(await loadModelFile("interiors/street-" + detail))).meshes);
  })).then(() => {}).catch((error: unknown) => {
    street = undefined;
    console.error("The street kit did not load.", error);
  });
}

async function load(detail: KitDetail): Promise<void> {
  const models = await readGlbSliced(await loadModelFile("interiors/" + detail));
  if (!hasInteriorKit(detail)) adoptInteriorKit(detail, models.meshes);
}

/** Starts loading the kit, far file first; retries after a pause if a load fails. */
export function requestInteriorKit(): void {
  if (asked.has("near") || nowMs() < retryAt) return;
  asked.add("far").add("near");
  load("far").then(() => load("near")).then(() => { clearRetryPause("interior-kit"); }).catch((error: unknown) => {
    if (!hasInteriorKit("far")) asked.delete("far");
    if (!hasInteriorKit("near")) asked.delete("near");
    retryAt = nextRetryAt("interior-kit");
    console.error("The interior kit did not load.", error);
  });
}

/** Loads both files and waits for them, for code that must draw the kit at once (tests, stills). */
export async function preloadInteriorKit(): Promise<void> {
  asked.add("far").add("near");
  await load("far");
  await load("near");
}
