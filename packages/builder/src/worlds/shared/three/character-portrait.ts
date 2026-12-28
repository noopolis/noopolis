// The portrait preview of a person on a customizable base: the very file and look the live world draws
// (person-glb-layer.ts, person-custom.ts), on one shared renderer, copied into the caller's canvas. Head and
// shoulders, or the whole body at rest with the arms let down. Browser only: the renderer and its canvas come from
// the DOM at call time.
import { Color, DirectionalLight, HemisphereLight, PerspectiveCamera, Quaternion, Scene, Vector3, type Object3D, type WebGLRenderer } from "three";
import type { CustomLook } from "@noopolis/model";
import { loadCharacterFile } from "#person-characters";
import { applyCustomLook } from "./person-custom.ts";
import { fitClothes, type FittedClothes } from "./person-glb-fitted.ts";
import { parsePersonGlb, type PersonCharacter } from "./person-glb.ts";
import { personRig } from "./person-glb-rig.ts";
import { webglRenderer } from "./webgl-renderer.ts";

export type PortraitFrame = "face" | "body";

let renderer: WebGLRenderer | undefined;
interface Base { character: PersonCharacter; clothes: FittedClothes; clone: (o: Object3D) => Object3D }
const bases = new Map<string, Promise<Base | undefined>>();

function base(id: string): Promise<Base | undefined> {
  let found = bases.get(id);
  if (!found) {
    found = Promise.all([loadCharacterFile(id), import("three/examples/jsm/utils/SkeletonUtils.js")]).then(async ([bytes, { clone }]) => {
      if (!bytes) return undefined;
      const character = await parsePersonGlb(bytes);
      return { character, clothes: await fitClothes(character, clone), clone };
    });
    found.catch(() => bases.delete(id));
    bases.set(id, found);
  }
  return found;
}

// The arms let down from their rest, a little away from the body.
function relax(scene: Object3D): void {
  const rig = personRig(scene);
  for (const side of ["L", "R"] as const) {
    const upper = rig.bones.get("upperarm." + side), from = rig.rest.get("upperarm." + side), to = rig.rest.get("lowerarm." + side);
    if (!upper || !from || !to) continue;
    const way = to.clone().sub(from).normalize(), down = new Vector3(side === "L" ? .2 : -.2, -1, .05).normalize();
    upper.quaternion.copy(new Quaternion().setFromUnitVectors(way, down));
  }
}

/** Draws `look` on its base into `canvas` (sized by its CSS box and the device pixel ratio). Resolves false where
 * the page carries no character files or WebGL is missing; the canvas is then left as it was. */
export async function drawCharacterPortrait(canvas: HTMLCanvasElement, look: CustomLook, frame: PortraitFrame = "face"): Promise<boolean> {
  const loaded = await base(look.base);
  const context = canvas.getContext("2d"), custom = loaded?.character.info.customization;
  if (!loaded || !context || !custom) return false;
  const doc = globalThis.document;
  try {
    renderer ??= webglRenderer({ canvas: doc.createElement("canvas"), antialias: true, alpha: true, preserveDrawingBuffer: true });
  } catch {
    return false;
  }
  const ratio = Math.min(2, globalThis.devicePixelRatio || 1);
  const w = Math.max(1, Math.round((canvas.clientWidth || canvas.width) * ratio)), h = Math.max(1, Math.round((canvas.clientHeight || canvas.height) * ratio));
  canvas.width = w; canvas.height = h;
  renderer.setPixelRatio(1);
  renderer.setSize(w, h, false);
  const scene = new Scene(), person = loaded.clone(loaded.character.scene);
  const owned = applyCustomLook(person, custom, look);
  loaded.clothes.dress(person);
  relax(person);
  person.updateMatrixWorld(true);
  scene.add(person);
  const sky = new HemisphereLight(new Color(1, .97, .93), new Color(.32, .3, .3), 1.9), key = new DirectionalLight(new Color(1, .95, .88), 2.2);
  key.position.set(.6, 1.6, 2.2);
  const rim = new DirectionalLight(new Color(.7, .8, 1), 1.1);
  rim.position.set(-1.2, 1.2, -1.5);
  scene.add(sky, key, rim);
  const height = loaded.character.info.heightM, camera = new PerspectiveCamera(frame === "face" ? 22 : 30, w / h, .05, 20);
  if (frame === "face") {
    const eye = height * .935;
    camera.position.set(.08, eye - .01, .95);
    camera.lookAt(0, eye - .07, 0);
  } else {
    camera.position.set(.35, height * .55, 4.1);
    camera.lookAt(0, height * .5, 0);
  }
  renderer.setClearColor(0, 0);
  renderer.render(scene, camera);
  context.clearRect(0, 0, w, h);
  context.drawImage(renderer.domElement, 0, 0, w, h);
  for (const material of owned) material.dispose();
  return true;
}
