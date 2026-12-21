// A close test camera on the live rig of a customizable base (person-glb-layer.ts path): the base cloned, the
// person's custom look applied (person-custom.ts), the rig posed from the standing look's bone matrices
// (rigTargets, poseRig), the head turned as the live rig shares a turn (half the neck, half the head), then front,
// three-quarter and profile pictures of the head and shoulders. Loaded into a page by the dev server.
import { Color, DirectionalLight, HemisphereLight, Mesh, MeshBasicMaterial, PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { customLook, type Person } from "@noopolis/model";
import { restLegLength, rigTargets } from "../layout/index.ts";
import { lookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { bodyFiles } from "./body-stage-test-support.ts";
import { applyCustomLook } from "./person-custom.ts";
import { parsePersonGlb } from "./person-glb.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { peopleMotion } from "./people-motion.ts";
import { loadCharacterFile } from "#person-characters";

// `paint`: flat colours by mesh name, to show where each mesh draws (debugging joins).
export interface StageShot { person: Person; views: readonly { name: string; yaw: number; turn?: number }[]; size?: number; paint?: Record<string, string> }
export interface StagePicture { name: string; png: string }

/** Head-and-shoulders pictures of `person` on its customizable base, one per view. */
export async function renderCharacterStage(shot: StageShot): Promise<StagePicture[]> {
  // The authored body models first, so every shot poses on the same rest skeleton the live view settles on.
  await Promise.all(bodyFiles.map((file) => preloadBodyModels([file]).catch(() => undefined)));
  const look = customLook(shot.person), bytes = look && await loadCharacterFile(look.base);
  if (!look || !bytes) return [];
  const character = await parsePersonGlb(bytes), custom = character.info.customization;
  if (!custom) return [];
  const size = shot.size ?? 1024, canvas = document.createElement("canvas");
  const gl = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  gl.setSize(size, size, false);
  gl.setClearColor(0x2a2d34, 1);
  const pictures: StagePicture[] = [];
  const model = lookModel("person", shot.person.id, "standing", false), skin = model?.close[0]?.skin ?? model?.near[0]?.skin;
  if (!skin) return [];
  const pose = peopleMotion(skin, 0, 1, [], {});
  for (const view of shot.views) {
    const scene = new Scene(), wearer: Object3D = clone(character.scene);
    const owned = applyCustomLook(wearer, custom, look), rig = personRig(wearer);
    const scale = restLegLength(skin.rest) / rig.legLength;
    poseRig(rig, rigTargets(skin.rest, pose), 1 / scale);
    if (view.turn) {
      const half = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), view.turn / 2);
      rig.bones.get("neck01")?.quaternion.premultiply(half);
      rig.bones.get("head")?.quaternion.premultiply(half);
    }
    const painted: MeshBasicMaterial[] = [];
    if (shot.paint) wearer.traverse((node) => {
      const colour = shot.paint?.[node.name];
      if (!(node instanceof Mesh) || !colour) return;
      const flat = new MeshBasicMaterial({ color: new Color(colour) });
      painted.push(flat);
      node.material = flat;
    });
    wearer.updateMatrixWorld(true);
    scene.add(wearer);
    const sky = new HemisphereLight(new Color(1, .97, .93), new Color(.32, .3, .3), 1.6), sun = new DirectionalLight(new Color(1, .95, .88), 2.4);
    sun.position.set(1.2, 3, 2.4);
    scene.add(sky, sun);
    const eye = (rig.bones.get("head")?.getWorldPosition(new Vector3()).y ?? 1.6) + .08;
    const camera = new PerspectiveCamera(20, 1, .05, 20);
    camera.position.set(Math.sin(view.yaw) * 1.25, eye, Math.cos(view.yaw) * 1.25);
    camera.lookAt(0, eye - .05, 0);
    gl.render(scene, camera);
    pictures.push({ name: view.name, png: canvas.toDataURL("image/png") });
    for (const material of [...owned, ...painted]) material.dispose();
  }
  gl.dispose();
  return pictures;
}
