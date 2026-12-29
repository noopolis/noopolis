// The Colosseum as the Detailed look draws it, in a chunk of its own that only the city with the building fetches.
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { CityMesh } from "../../../shared/three/index.ts";
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { colosseumPeople, colosseumShell, sitterOf } from "../layout/colosseum-crowd.ts";
import { HALF_A, HALF_B, TOP } from "../layout/colosseum-plan.ts";
import { colosseumBody, type ColosseumBody } from "../three/colosseum-body.ts";
import { drawStands, type DrawnStands } from "../three/pompeii-stands.ts";
import { awningCrew, type AwningMoment } from "./colosseum-awning-crew.ts";
import { shellHides } from "./venue-shell-cull.ts";

/** How far a long shadow of the wall reaches past it, and from where on the figures in the arches have limbs, metres. */
const SHADOW = 150, FIGURES = 260;

export interface LiveColosseum {
  /** The models for this camera and moment, once all are made; the awning is out or in; more frames are wanted. */
  draw(camera: SceneCamera, moment: AwningMoment): { readonly models: readonly { readonly mesh: CityMesh; readonly version: number }[] | undefined; readonly out: boolean; readonly moving: boolean };
  people(camera: SceneCamera, minute: number): DrawnStands;
  toggle(): void;
}

export function liveColosseum(map: CityMap, b: MapBuilding): LiveColosseum {
  const body = colosseumBody(map, b), crew = awningCrew(), versions = new WeakMap<CityMesh, number>();
  let count = 0;
  const model = (mesh: CityMesh): { mesh: CityMesh; version: number } => {
    let version = versions.get(mesh);
    if (version === undefined) versions.set(mesh, version = ++count);
    return { mesh, version };
  };
  return {
    toggle: () => { crew.toggle(); },
    draw(camera, moment) {
      const sun = moment.sun && body.site.along(...moment.sun), awning = crew.at({ ...moment, sun }, performance.now());
      if (!body.step()) return { models: undefined, out: awning.out, moving: true };
      const meshes = near(body, camera) ? [body.part("outside")!, ...(overRim(body, camera) ? [body.part("cavea")!] : []), body.part("masts")!, body.cloth(awning.state),
        body.part(distance(body, camera) < FIGURES ? "figures" : "farFigures")!] : [];
      return { models: meshes.map(model), out: awning.out, moving: awning.moving };
    },
    people: (camera, minute) => {
      const eye = camera.perspective?.eye, shell = colosseumShell(map, b);
      return drawStands({ venue: "colosseum", idOf: sitterOf, people: (emit, view) => { colosseumPeople(map, b, minute, emit, view); } }, camera, (x, y, z) => !!eye && shellHides(shell, eye, x, y, z));
    },
  };
}

/** Metres from the eye to the middle of the arena, less the building's half length; a parallel view counts its scale. */
function distance({ site }: ColosseumBody, camera: SceneCamera): number {
  const eye = camera.perspective?.eye, [x, , z] = site.put(0, 0, 0);
  if (eye) return Math.hypot(eye[0]! - x, eye[2]! - z) * CITY_UNIT - HALF_A;
  return camera.scale > 6 ? 0 : Infinity;
}

/** Is any of the building or its shadow in the picture? */
function near(body: ColosseumBody, camera: SceneCamera): boolean {
  const [x, y, z] = body.site.put(0, 0, TOP / 2), radius = (HALF_A + SHADOW) / CITY_UNIT, eye = camera.perspective;
  if (!eye) { const p = camera.project([x, y, z]), pad = radius * camera.scale; return p.x > -pad && p.y > -pad && p.x < camera.w + pad && p.y < camera.h + pad; }
  const dx = x - eye.eye[0]!, dy = y - eye.eye[1]!, dz = z - eye.eye[2]!, { front, right, down, w, h } = camera, depth = -(dx * front[0] + dy * front[1] + dz * front[2]);
  const beside = (along: number, half: number): boolean => (Math.abs(along) * eye.focal - depth * half) / Math.hypot(eye.focal, half) > radius;
  return depth > -radius && !beside(dx * right[0] + dy * right[1] + dz * right[2], w / 2) && !beside(dx * down[0] + dy * down[1] + dz * down[2], h / 2);
}

/** Can this eye see into the bowl: from above its rim, or from inside it? */
function overRim({ site }: ColosseumBody, camera: SceneCamera): boolean {
  const eye = camera.perspective?.eye;
  if (!eye) return true;
  const [cx, , cz] = site.put(0, 0, 0), [u, h, v] = site.along(eye[0]! - cx, eye[1]! - site.y0, eye[2]! - cz);
  return h * CITY_UNIT > TOP - 4 || (u * CITY_UNIT / HALF_A) ** 2 + (v * CITY_UNIT / HALF_B) ** 2 < 1;
}
