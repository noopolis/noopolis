// Street engine thumbnails: a neighborhood, a metropolis, the Roman provinces, or one house.
import { cityHome, dressedArchitecture, sceneKind, sceneLayout, type SkinDefinition, type Society } from "@noopolis/model";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { cityMesh } from "../../../shared/three/city-mesh.ts";
import { placeBounds } from "../../../shared/layout/city-floors.ts";
import { paintThumbnail, type ThumbnailPose, type ThumbnailScene } from "../../../shared/view/thumbnail-surface.ts";
import { house } from "../layout/city-blocks.ts";
import { drawn } from "../layout/street-scene.ts";
import { drawnStreetModel, streetLettering } from "../three/street-drawing.ts";

// One house on its lawn, framed alone.
function houseScene(project: Society): ThumbnailScene | null {
  const place = cityLayout(project).places.get(project.rootGroupId ?? "");
  if (!place) return null;
  const home = drawn(place), mesh = cityMesh();
  mesh.box(home.x, 0, home.z, 5.2, .31, 6.5, "#afbe91");
  // Drawing the house gives it its shell.
  house(mesh, home, streetLettering);
  return { mesh, bounds: placeBounds(home), height: home.shell.height };
}

export function streetThumbnail(project: Society, skin: SkinDefinition | undefined, kind: string): HTMLCanvasElement {
  const pose: ThumbnailPose = { ...(skin ? skin.camera(project) : cityHome), zoom: 1.04, orbitPan: { x: 0, y: 0 } };
  let scene: ThumbnailScene | null = null;
  // A project drawn in its own skin keeps the layout it was laid out in, painted in that skin's art set.
  const own = sceneKind(project) === kind, layout = own ? sceneLayout(project) : kind;
  const architecture = own && skin ? dressedArchitecture(project, skin.artSet) : undefined;
  if (layout === "metropolis" || layout === "roman-empire") scene = drawnStreetModel(layout, own && skin ? skin : {}, architecture)?.(project) ?? null;
  else if (layout === "amsterdam") scene = drawnStreetModel(layout, skin ?? {}, architecture ?? "amsterdam")?.(project) ?? null;
  else if (layout === "berlin") scene = drawnStreetModel(layout, skin ?? {}, architecture ?? "berlin")?.(project) ?? null;
  else if (kind === "house") scene = houseScene(project);
  if (!scene) {
    const art = skin && skin.artSet !== "modern" ? (architecture ?? skin.artSet) : undefined;
    const city = drawnStreetModel("city", art && skin ? skin : {}, art)?.(project);
    if (!city) throw new Error("The street engine draws neighborhoods.");
    scene = { mesh: city.mesh, bounds: city.bounds, height: 5.1 };
  }
  return paintThumbnail(scene, pose);
}
