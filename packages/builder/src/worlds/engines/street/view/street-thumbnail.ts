// Street engine thumbnails: a neighborhood, a metropolis, the Roman provinces, or one house.
import { cityHome, type SkinDefinition, type Society } from "@noopolis/model";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import type { Bounds } from "../../../shared/layout/scene-camera.ts";
import { cityMesh } from "../../../shared/three/city-mesh.ts";
import { placeBounds } from "../../../shared/three/city-cutaway.ts";
import { paintThumbnail, type ThumbnailPose, type ThumbnailScene } from "../../../shared/view/thumbnail-surface.ts";
import { house, streetMesh } from "../three/city-blocks.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { romanEmpireScene } from "../three/roman-empire-scene.ts";

interface Home { x: number; z: number; shell: { height: number } }
interface Mesh { box(x: number, y: number, z: number, w: number, h: number, d: number, color: string): void }
interface Town { places: Map<string, Home>; mesh?: unknown; bounds: Bounds }

export function streetThumbnail(project: Society, skin: SkinDefinition | undefined, kind: string): HTMLCanvasElement {
  const pose: ThumbnailPose = { ...(skin ? skin.camera(project) : cityHome), zoom: 1.04, orbitPan: { x: 0, y: 0 } };
  let scene: ThumbnailScene;
  if (kind === "metropolis") scene = metropolisScene(project);
  else if (kind === "roman-empire") scene = romanEmpireScene(project);
  else {
    const city: Town = kind === "house" ? cityLayout(project) : neighborhoodScene(project);
    const home = kind === "house" ? city.places.get(project.rootGroupId ?? "") : undefined;
    const mesh = home ? cityMesh() : city.mesh || streetMesh(city);
    if (home) {
      (mesh as Mesh).box(home.x, 0, home.z, 5.2, .31, 6.5, "#afbe91");
      house(mesh, home);
    }
    scene = { mesh: mesh as ThumbnailScene["mesh"], bounds: home ? placeBounds(home) : city.bounds, height: home ? home.shell.height : 5.1 };
  }
  return paintThumbnail(scene, pose);
}
