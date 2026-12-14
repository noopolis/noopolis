// Animals drawn from their authored models (blender/build_bodies.py, body-models.ts) in the look models' frame: the
// far model from `far`, which every animal shares, and the close one from the animal's own file, which starts loading
// the first time one of its kind is drawn close up. Until a file is in, the close model is the far one, and until
// `far` is in, the caller draws its own stand-in.
import { bodyMesh, bodyModels, loadedBodyModels } from "./body-models.ts";
import { coatSurface, drawGlbAnimal, type Coat } from "./body-glb-pets.ts";
import type { CityMesh } from "./city-mesh.ts";
import type { MeshSink } from "./look-kit.ts";
import type { PetPose } from "./look-pets.ts";

export interface Authored {
  // Which files the drawing reads, for the model cache key: a look built before a file came in draws differently.
  tag: string;
  finish(mesh: CityMesh, pose: PetPose): void;
  draw(m: MeshSink, pose: PetPose, near: boolean): void;
}

/** An animal of a model file in a coat, or undefined until any of its models has loaded. */
export function authoredAnimal(file: string, coat: Coat): Authored | undefined {
  const far = bodyModels("far"), own = loadedBodyModels(file);
  const close = (pose: PetPose) => (pose === "standing" ? bodyMesh(own, "street/near") : undefined) ?? bodyMesh(own, pose + "/near");
  if (!far && !own) return undefined;
  return {
    tag: "@" + (far ? "f" : "") + (own ? "o" : ""),
    finish(mesh, pose) {
      const source = close(pose);
      if (source) coatSurface(mesh, source, coat);
    },
    draw(m, pose, near) {
      // Drawing close starts the animal's own file loading.
      if (near && !own) bodyModels(file);
      const parts = (near ? close(pose) : undefined) ?? bodyMesh(far, file + "/" + pose + "/mid") ?? bodyMesh(own, pose + "/near");
      if (parts) drawGlbAnimal(m, parts, coat);
    },
  };
}
