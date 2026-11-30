// Street engine thumbnails: a neighborhood, a metropolis, the Roman provinces, or one house.
import { cityHome, type SkinDefinition, type Society } from "@noopolis/model";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { cityMesh } from "../../../shared/three/city-mesh.ts";
import { placeBounds } from "../../../shared/three/city-cutaway.ts";
import { paintThumbnail, type ThumbnailPose, type ThumbnailScene } from "../../../shared/view/thumbnail-surface.ts";
import { house } from "../three/city-blocks.ts";
import { drawn } from "../three/street-scene.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { romanEmpireScene } from "../three/roman-empire-scene.ts";

// One house on its lawn, framed alone.
function houseScene(project: Society): ThumbnailScene | null {
  const place = cityLayout(project).places.get(project.rootGroupId ?? "");
  if (!place) return null;
  const home = drawn(place), mesh = cityMesh();
  mesh.box(home.x, 0, home.z, 5.2, .31, 6.5, "#afbe91");
  // Drawing the house gives it its shell.
  house(mesh, home);
  return { mesh, bounds: placeBounds(home), height: home.shell.height };
}

export function streetThumbnail(project: Society, skin: SkinDefinition | undefined, kind: string): HTMLCanvasElement {
  const pose: ThumbnailPose = { ...(skin ? skin.camera(project) : cityHome), zoom: 1.04, orbitPan: { x: 0, y: 0 } };
  let scene: ThumbnailScene | null = null;
  if (kind === "metropolis") scene = metropolisScene(project);
  else if (kind === "roman-empire") scene = romanEmpireScene(project);
  else if (kind === "house") scene = houseScene(project);
  if (!scene) {
    const city = neighborhoodScene(project);
    scene = { mesh: city.mesh, bounds: city.bounds, height: 5.1 };
  }
  return paintThumbnail(scene, pose);
}
