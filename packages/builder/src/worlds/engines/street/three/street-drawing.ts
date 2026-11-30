// The street scenes the view draws: the layout's scenes lettered with their names, with vertex buffers.
import { asMesh } from "../../../shared/three/city-mesh.ts";
import type { CityMesh } from "../../../shared/three/city-mesh.ts";
import { drawSignLine } from "../../../shared/three/city-sign-type.ts";
import { floatParkName, mountRoofName } from "../../../shared/three/city-signs.ts";
import type { NetworkDressing, Society, TransportNetwork } from "@noopolis/model";
import { streetMesh } from "../layout/city-blocks.ts";
import { metropolisScene, neighborhoodScene } from "../layout/street-models.ts";
import type { StreetDressing } from "../layout/street-dressing.ts";
import { streetSceneModel } from "../layout/street-paths-context.ts";
import type { NeighborhoodLayout, StreetScene } from "../layout/street-scene.ts";

export type DrawnStreetScene = StreetScene<CityMesh>;
export type DrawnSceneBuilder = (project: Society, furniture?: boolean, includeDistricts?: boolean) => DrawnStreetScene;

export const streetLettering: StreetDressing = {
  roofName: mountRoofName,
  parkName: floatParkName,
  boardName: (sink, name, line) => { drawSignLine(sink, name, line); },
};

// The same scene object, its solids now also a mesh.
export const drawnScene = (scene: StreetScene): DrawnStreetScene => Object.assign(scene, { mesh: asMesh(scene.mesh) });

export const drawnMetropolisScene: DrawnSceneBuilder = (project, furniture, includeDistricts) =>
  drawnScene(metropolisScene(project, furniture, includeDistricts, streetLettering));
export const drawnNeighborhoodScene: DrawnSceneBuilder = (project, furniture, includeDistricts) =>
  drawnScene(neighborhoodScene(project, furniture, includeDistricts, streetLettering));

// A neighborhood's lettered mesh alone, for tests that click on a drawn place.
export const drawnNeighborhoodMesh = (city: NeighborhoodLayout): CityMesh => asMesh(streetMesh(city, streetLettering));

// The scenes of a layout, drawn in a skin's network dressing and, when the skin dresses another skin's layout,
// in its own architecture: roofs, walls, roads, signs and vehicles, over the same lots and paths.
export function drawnStreetModel(kind: string, networks: Readonly<Partial<Record<TransportNetwork, NetworkDressing>>> = {},
  architecture?: string): DrawnSceneBuilder | undefined {
  const build = streetSceneModel(kind);
  const dressing: StreetDressing = { ...streetLettering, networks, architecture,
    roofName: (solids, place) => { mountRoofName(solids, place, architecture); } };
  return build && ((project, furniture, includeDistricts) => {
    const scene = drawnScene(build(project, furniture, includeDistricts, dressing));
    if (architecture) scene.dressedAs = architecture;
    return scene;
  });
}
