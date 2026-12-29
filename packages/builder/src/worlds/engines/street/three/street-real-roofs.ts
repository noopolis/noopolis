// A real-map scene's surveyed roofs (layout/city-map-real-roofs.ts), kept to the Detailed look: their file loads when
// that look opens the scene or is switched on, the scene's backdrop is then drawn from the roofed map, and both go
// again with the look. A city without surveyed roof faces, and every other look, loads and changes nothing.
import { decodeSteps, renderLook, type Steps, type WorkSteps } from "../../../core/index.ts";
import type { Backdrop, CityMesh } from "../../../shared/three/index.ts";
import type { RealRoofsFile } from "../layout/city-map-roof-parts.ts";
import { loadCityRoofFaces } from "#city-maps";
import { findCityById } from "../layout/city-registry.ts";

/** A scene whose map can stand under its real roofs. */
export interface RoofedScene {
  mesh: CityMesh;
  roofed?: ((file: RealRoofsFile) => WorkSteps<Backdrop>) | undefined;
  /** The scene's own places that this backdrop draws, by the first vertex of each in the scene's mesh. */
  monuments?: ReadonlySet<number> | undefined;
}
// Such a place is drawn once: by the backdrop under its real roofs, by the scene in every other look.
const leaveOut = ({ mesh, monuments }: RoofedScene, hidden: boolean): void => {
  for (const span of mesh.culledSpans ?? []) if (monuments?.has(span.first)) span.hidden = hidden;
};

export interface RealRoofs {
  /** Starts loading what the look needs, if anything. */
  load(): Promise<unknown> | undefined;
  /** Gives the scene the backdrop its look draws, a little each frame; true when that changed it. */
  dress(scene: RoofedScene): Promise<boolean>;
  /** The same as a part of the scene's opening. */
  dressInSteps(scene: RoofedScene): Steps<boolean>;
}

export function realRoofs(cityId: string): RealRoofs {
  const known = !!findCityById(cityId)?.definition.map.roofFaces;
  let file: Promise<RealRoofsFile | undefined> | undefined, plain: Backdrop | undefined;
  const load = (): Promise<RealRoofsFile | undefined> | undefined =>
    // Without its file (offline, a lost connection) the scene keeps the roofs of the other looks.
    known && renderLook() === "detailed" ? file ??= loadCityRoofFaces(cityId).catch(() => undefined) : undefined;
  function* put(scene: RoofedScene, faces: RealRoofsFile | undefined): WorkSteps<boolean> {
    if (!faces || renderLook() !== "detailed") {
      file = undefined;
      if (!plain) return false;
      [scene.mesh.backdrop, plain] = [plain, undefined];
      leaveOut(scene, false);
      return true;
    }
    if (plain || !scene.mesh.backdrop || !scene.roofed) return false;
    const roofed = yield* scene.roofed(faces);
    // The look may have changed on the way, or another call may have put the roofs on.
    if (plain || renderLook() !== "detailed") return false;
    plain = scene.mesh.backdrop;
    scene.mesh.backdrop = roofed;
    leaveOut(scene, true);
    return true;
  }
  return {
    load,
    dress: async (scene) => decodeSteps(put(scene, await load())),
    *dressInSteps(scene) {
      const loading = load();
      let faces: RealRoofsFile | undefined;
      if (loading) yield loading.then((read) => { faces = read; });
      return yield* put(scene, faces);
    },
  };
}
