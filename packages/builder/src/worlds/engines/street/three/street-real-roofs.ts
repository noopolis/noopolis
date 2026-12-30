// A real-map scene's surveyed roofs (layout/city-map-real-roofs.ts), kept to the Detailed look: their file loads when
// that look opens the scene or is switched on, the scene's backdrop is then drawn from the roofed map, and both go
// again with the look. A city without surveyed roof faces, and every other look, loads and changes nothing.
import { chosenLook, decodeSteps, renderLook, type Steps, type WorkSteps } from "../../../core/index.ts";
import { phoneTier, qualityProfile, zoomDetail, type Backdrop, type CityMesh, type ZoomView } from "../../../shared/three/index.ts";
import type { RealRoofsFile } from "../layout/city-map-roof-parts.ts";
import { loadCityRoofFaces } from "#city-maps";
import { findCityById } from "../layout/city-registry.ts";

/** A scene whose map can stand under its real roofs. */
export interface RoofedScene {
  mesh: CityMesh;
  roofed?: ((file: RealRoofsFile) => WorkSteps<Backdrop>) | undefined;
  plainBackdrop?: (() => Backdrop) | undefined;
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
  approach(scene: RoofedScene, canvas: HTMLCanvasElement, view: ZoomView, signal: AbortSignal, draw: () => void): void;
  /** Gives the scene the backdrop its look draws, a little each frame; true when that changed it. */
  dress(scene: RoofedScene): Promise<boolean>;
  /** The same as a part of the scene's opening. */
  dressInSteps(scene: RoofedScene): Steps<boolean>;
}

export function realRoofs(cityId: string): RealRoofs {
  const known = !!findCityById(cityId)?.definition.map.roofFaces;
  let file: Promise<RealRoofsFile | undefined> | undefined, plain: Backdrop | undefined, asked = false, dressed = false;
  let releaseTimer: ReturnType<typeof setTimeout> | undefined;
  const load = (): Promise<RealRoofsFile | undefined> | undefined =>
    // Without its file (offline, a lost connection) the scene keeps the roofs of the other looks.
    known && renderLook() === "detailed" ? file ??= loadCityRoofFaces(cityId).catch(() => undefined) : undefined;
  function* put(scene: RoofedScene, faces: RealRoofsFile | undefined): WorkSteps<boolean> {
    clearTimeout(releaseTimer); releaseTimer = undefined;
    if (!faces || renderLook() !== "detailed") {
      file = undefined; asked = false;
      if (!dressed && !plain) return false;
      const restored = plain ?? scene.plainBackdrop?.();
      plain = undefined; dressed = false;
      if (!restored) return false;
      scene.mesh.backdrop = restored;
      leaveOut(scene, false);
      return true;
    }
    if (dressed || !scene.mesh.backdrop || !scene.roofed) return false;
    const roofed = yield* scene.roofed(faces);
    file = undefined;
    const stream = !chosenLook();
    if (stream) while (roofed.tiles.prepare && !roofed.tiles.prepare()) yield;
    // The look may have changed on the way, or another call may have put the roofs on.
    if (dressed || renderLook() !== "detailed") return false;
    dressed = true;
    plain = scene.mesh.backdrop;
    if (stream) {
      const refined = {
        ...roofed,
        refines: plain.tiles,
        onRefined: () => {
          delete (refined as { refines?: typeof plain.tiles }).refines;
          delete (refined as { onRefined?: () => void }).onRefined;
          if (scene.plainBackdrop) plain = undefined;
          if (dressed && renderLook() === "detailed") leaveOut(scene, true);
        },
      };
      scene.mesh.backdrop = refined;
    } else {
      if (scene.plainBackdrop) plain = undefined;
      scene.mesh.backdrop = roofed;
      leaveOut(scene, true);
    }
    return true;
  }
  return {
    load,
    approach(scene, canvas, view, signal, draw) {
      if (!known || !scene.roofed || chosenLook()) return;
      const near = zoomDetail(canvas, view) > 0, phone = phoneTier() || qualityProfile().tier === "low";
      if (dressed) {
        if (!phone || !scene.plainBackdrop) return;
        if (near) { clearTimeout(releaseTimer); releaseTimer = undefined; return; }
        releaseTimer ??= setTimeout(() => {
          releaseTimer = undefined;
          if (signal.aborted || !dressed || chosenLook() || !scene.plainBackdrop) return;
          const restored = scene.plainBackdrop();
          plain = undefined; dressed = false; asked = false; file = undefined;
          scene.mesh.backdrop = restored;
          leaveOut(scene, false);
          draw();
        }, 8000);
        return;
      }
      if (asked || (!near && phone)) return;
      asked = true;
      signal.addEventListener("abort", () => { clearTimeout(releaseTimer); releaseTimer = undefined; plain = undefined; file = undefined; asked = false; dressed = false; }, { once: true });
      const start = () => {
        if (signal.aborted || chosenLook()) { asked = false; return; }
        void this.dress(scene).then(changed => { if (changed && !signal.aborted) draw(); });
      };
      // The first callback runs before the first picture is presented. Start the download on the next one.
      if (near) start();
      else requestAnimationFrame(() => requestAnimationFrame(start));
    },
    dress: async (scene) => decodeSteps(put(scene, await load())),
    *dressInSteps(scene) {
      const loading = load();
      let faces: RealRoofsFile | undefined;
      if (loading) yield loading.then((read) => { faces = read; });
      return yield* put(scene, faces);
    },
  };
}
