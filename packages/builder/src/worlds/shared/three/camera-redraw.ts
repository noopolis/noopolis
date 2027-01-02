// The previous draw list holds world coordinates, so a moving camera can draw its meshes
// without asking for tiles, recomputing shadows or uploading another set of bodies.
import { BufferGeometry, Float32BufferAttribute, Mesh, type Object3D, type Scene } from "three";
import type { BodyDraws } from "./body-draws.ts";
import type { DotDraws } from "./dot-draws.ts";
import type { StreetPeople } from "./library/gate.ts";
import type { SceneMaterials } from "./scene-material.ts";
import type { AxisCamera, AxisView } from "./axis-camera.ts";
import type { LookPipeline } from "./look-pipeline.ts";
import { MotionLevel, REST_MS } from "./motion-level.ts";
import type { SceneFrame } from "./scene-frame.ts";
import { fresh, renderList } from "./scene-renderer-parts.ts";
import type { SkyDraws } from "./sky-draws.ts";
import type { SunShadowPass } from "./sun-shadow-pass.ts";
import type { Surface } from "./surface.ts";

// A streamed flat map has no distant terrain mesh. Keep ground underneath its loaded
// tiles as the finger uncovers the next street. The normal paint replaces it on release.
function ground(reach: number, materials: SceneMaterials): Mesh {
  const shape = new BufferGeometry();
  shape.setAttribute("position", new Float32BufferAttribute([-reach, 0, -reach, -reach, 0, reach, reach, 0, reach, reach, 0, -reach], 3));
  shape.setAttribute("color", new Float32BufferAttribute(Array(4).fill([.53, .52, .47]).flat(), 3));
  shape.setIndex([0, 1, 2, 0, 2, 3]);
  return fresh(new Mesh(shape, materials.model(false, "solid")));
}

export function cameraRedraw(surface: Surface, camera: AxisCamera, scene: Scene, list: Object3D[], sky: SkyDraws,
  sun: SunShadowPass, looks: LookPipeline, bodies: BodyDraws, library: StreetPeople, dots: DotDraws, materials: SceneMaterials, compressed: boolean) {
  const { renderer } = surface;
  const motion = new MotionLevel();
  let stamp = -Infinity, plain: Mesh | undefined;
  let previous: Pick<SceneFrame, "lighting" | "reach" | "ratio"> | undefined;
  let width = 0, height = 0, first = 0, count = 0, sharedBodies = false;
  const actors: Object3D[] = [], meshes: Mesh[] = [];
  let horizon = 0, clock: number | undefined;
  return {
    dispose() { plain?.geometry.dispose(); },
    canRefreshTraffic: () => !!previous && !sharedBodies && list.length > 0,
    keep(frame: SceneFrame | undefined, far: number, start: number, end: number) {
      if (!globalThis.navigator?.maxTouchPoints) return;
      previous = frame && { lighting: frame.lighting, reach: frame.reach, ratio: frame.ratio };
      width = frame?.view.w ?? 0;
      height = frame?.view.h ?? 0;
      stamp = -Infinity;
      clock = frame?.water?.clock;
      horizon = far;
      first = start;
      count = end - start;
      sharedBodies = !!frame?.base?.bodies.length || !!frame?.layers.some(layer => layer.bodies.length);
      actors.length = 0;
    },
    // Only the moving part of the list changes. Keep the same instance buffers as the full picture.
    refresh({ view, traffic, people, dots: points }: Pick<SceneFrame, "view" | "traffic" | "people" | "dots">): number {
      if (!previous || sharedBodies) return 0;
      actors.length = 0;
      if (people) library.use(() => new people.library.Crowd(people.library.data, materials.cityUniforms(), renderer, camera))
        .emit(people.figures, view, people.seconds, actors, null);
      bodies.begin();
      let used = 0;
      for (const { alpha, bodies: batch } of traffic) {
        const shapes = bodies.draw(batch, false);
        for (const pass of alpha >= 1 ? ["solid"] as const : ["depth", "blend"] as const) {
          const material = materials.instances(pass, alpha, compressed);
          for (const shape of shapes) {
            const mesh = meshes[used++] ??= fresh(new Mesh());
            mesh.geometry = shape;
            mesh.material = material(shape);
            actors.push(mesh);
          }
        }
      }
      bodies.end();
      const mesh = points && dots.prepare(points, view, previous.reach, previous.lighting);
      if (mesh) actors.push(mesh);
      list.splice(first, count, ...actors);
      const change = actors.length - count;
      count = actors.length;
      return change;
    },
    draw(view: AxisView, steady = false): boolean {
      if (!previous || !list.length || width !== view.w || height !== view.h) return false;
      const { reach, lighting } = previous, native = Math.min(1, previous.ratio);
      const time = document.timeline.currentTime;
      if (!steady && typeof time === "number" && stamp !== time) {
        const gap = time - stamp;
        if (gap > 0 && gap < REST_MS) motion.note(time, gap, motion.frame(true));
        else motion.ratio(false, native, width * height, .75);
        stamp = time;
      }
      const ratio = steady ? previous.ratio : motion.ratio(true, native, width * height, .75, true, view.scale);
      if (!surface.resize(view.w, view.h, ratio, true)) return false;
      const state = looks.beginScene("detailed", view, ratio);
      sky.drawBackdrop(view);
      camera.setHorizon(view, Math.max(reach, horizon));
      if (horizon) renderer.render(scene, camera);
      else renderList(renderer, camera, scene, [plain ??= ground(reach, materials)]);
      renderer.clearDepth();
      camera.set(view, reach);
      renderList(renderer, camera, scene, list);
      looks.finishScene(state, view, reach, lighting.glow, camera.projectionMatrixInverse,
        { groundY: .30, indoor: false, clock, sunElevation: lighting.sun?.elevation, evening: lighting.sun?.evening, sun: sun.uniforms });
      return true;
    },
  };
}
