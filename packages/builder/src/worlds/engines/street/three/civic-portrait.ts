// A civic building model alone on a lot, as a three.js object for the Add dock's pictures.
import type { Object3D } from "three";
import type { PlaceModel } from "@noopolis/model";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { asMesh } from "../../../shared/three/city-mesh.ts";
import { partsObject } from "../../../shared/three/model-portrait.ts";
import { civicBuilders } from "../layout/civic-models.ts";

export function civicPortrait(model: PlaceModel): Object3D {
  const solids = citySolids();
  civicBuilders[model](solids, { x: 0, z: 0, front: 1, width: 8, depth: 6, y: 0, floors: 2, seed: 1 });
  return partsObject([{ mesh: asMesh(solids) }]);
}
