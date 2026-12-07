// Civic buildings drawn by model id. A skin names a model per civic place kind (`places` in its entry); the
// engine keeps one builder per id and never asks which skin it is in. Drawn scenes only: the session builds
// without a dressing, so its lots, entrances and paths are the plain workplace's.
import { isCivicPlaceKind, type PlaceModel } from "@noopolis/model";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { CivicBuilder, CivicLot } from "./civic-parts.ts";
import { greekModels } from "./civic-greek.ts";
import { metropolisModels } from "./civic-metropolis.ts";
import { romanModels } from "./civic-roman.ts";
import { townModels } from "./civic-town.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetBuilding } from "./street-scene.ts";

export const civicBuilders: Readonly<Record<PlaceModel, CivicBuilder>> = { ...townModels, ...metropolisModels, ...romanModels, ...greekModels };

/** The model a dressing draws a place in, noted in its inventory as "kind:model", or undefined for the plain building. */
export function placeModel(dressing: StreetDressing | undefined, use: string): PlaceModel | undefined {
  if (!isCivicPlaceKind(use)) return undefined;
  const model = dressing?.places?.[use]?.model;
  if (model) dressing.inventory?.add(use + ":" + model);
  return model;
}

/** Draws a civic model on a place's lot. The caller has set the entrance; this fills shell, anchor and the name. */
export function civicBuilding(m: CitySolids, p: StreetBuilding, model: PlaceModel, lot: CivicLot, dressing?: StreetDressing): void {
  p.shell.first = m.vertexCount;
  m.tag(p.id);
  const built = civicBuilders[model](m, lot);
  p.anchor = built.anchor;
  dressing?.roofName(m, p);
  m.tag(null);
  p.shell.end = m.vertexCount;
}
