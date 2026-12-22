// A real-map scene's surveyed roofs (layout/city-map-real-roofs.ts), kept to the Detailed look: their file loads when
// that look opens the scene or is switched on, the scene's backdrop is then drawn from the roofed map, and both go
// again with the look. A city without surveyed roof faces, and every other look, loads and changes nothing.
import { renderLook } from "../../../core/index.ts";
import type { Backdrop, CityMesh } from "../../../shared/three/index.ts";
import type { RealRoofsFile } from "../layout/city-map-roof-parts.ts";
import { loadCityRoofFaces } from "#city-maps";
import { findCityById } from "../layout/city-registry.ts";

/** A scene whose map can stand under its real roofs. */
export interface RoofedScene { mesh: CityMesh; roofed?: ((file: RealRoofsFile) => Backdrop) | undefined }

export interface RealRoofs {
  /** Starts loading what the look needs, if anything. */
  load(): Promise<unknown> | undefined;
  /** Gives the scene the backdrop its look draws; true when that changed it. */
  dress(scene: RoofedScene): Promise<boolean>;
}

export function realRoofs(cityId: string): RealRoofs {
  const known = !!findCityById(cityId)?.definition.map.roofFaces;
  let file: Promise<RealRoofsFile | undefined> | undefined, plain: Backdrop | undefined;
  const load = (): Promise<RealRoofsFile | undefined> | undefined =>
    // Without its file (offline, a lost connection) the scene keeps the roofs of the other looks.
    known && renderLook() === "detailed" ? file ??= loadCityRoofFaces(cityId).catch(() => undefined) : undefined;
  return {
    load,
    async dress(scene) {
      const faces = await load();
      if (!faces || renderLook() !== "detailed") {
        file = undefined;
        if (!plain) return false;
        [scene.mesh.backdrop, plain] = [plain, undefined];
        return true;
      }
      if (plain || !scene.mesh.backdrop || !scene.roofed) return false;
      plain = scene.mesh.backdrop;
      scene.mesh.backdrop = scene.roofed(faces);
      return true;
    },
  };
}
