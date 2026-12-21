// A lit stage for authored characters (person-glb-layer.ts), loaded into a page by the dev server
// (scripts/person-glb-gallery.ts imports it by URL): each observed posture of a person look (standing, a walking
// stride, seated on a sofa and at a desk, asleep in bed, applauding at a window) drawn twice from the same bone
// matrices, the look on the left and its character on the right, on plain furniture, one PNG a posture.
import { AmbientLight, Box3, BoxGeometry, Color, DirectionalLight, DoubleSide, Group, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer, type Object3D } from "three";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { act, bedMotion, poseFloats, restLegLength, rigTargets, skinMatrices, sleeperMatrices, sofaMeasures, trafficPoint,
  type MeshSkin, type Point, type RestPlace } from "../layout/index.ts";
import { lookModel, type LookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { bodyFiles, stageGeometry } from "./body-stage-test-support.ts";
import { parsePersonGlb } from "./person-glb.ts";
import { personRig, poseRig } from "./person-glb-rig.ts";
import { peopleMotion } from "./people-motion.ts";
import { loadCharacterFile } from "#person-characters";

/** `yaw`: the camera's turn about the stage from straight ahead of the people, in radians. */
export interface CharacterShot { character: string; id: string; size?: number; child?: boolean; yaw?: number }
// Heights (lowest and highest point) of the look and the character, at unit size.
export interface CharacterPicture { posture: string; png: string; look: readonly [number, number]; character: readonly [number, number] }

type Posture = "standing" | "walking" | "sofa" | "desk" | "bed" | "applaud";
// Half the space between the look and its character.
const gap = .6;
const postures: readonly Posture[] = ["standing", "walking", "sofa", "desk", "bed", "applaud"];
const skinOf = (model: LookModel): MeshSkin | undefined => model.close[0]?.skin ?? model.near[0]?.skin;

// The bone matrices a posture gives the look, at unit size, and the look model that wears them.
function posed(posture: Posture, id: string, child: boolean): { model: LookModel; skin: MeshSkin; pose: Float32Array } | undefined {
  const model = lookModel("person", id, posture === "sofa" || posture === "desk" ? "seated" : "standing", child), skin = model && skinOf(model);
  if (!model || !skin) return undefined;
  if (posture === "standing" || posture === "walking")
    return { model, skin, pose: peopleMotion(skin, posture === "walking" ? .8 : 0, posture === "walking" ? .6 : 1, [], {}) };
  if (posture === "bed") {
    const cover = { edge: 0, id: "stage-bed", width: .5, offset: 0, length: 1.2, height: .1 };
    return { model, skin, pose: sleeperMatrices(skin, bedMotion(cover, id, 7 * 60), 1, 0) };
  }
  const place: RestPlace = posture === "sofa" ? { kind: "sofa", armrest: 1, ...sofaMeasures } : posture === "desk" ? { kind: "desk", act: "tinker" }
    : { kind: "stand", act: "applaud" };
  const acted = act({ id, t: 40, rest: skin.rest, measures: skin.measures, place });
  const pose = new Float32Array(poseFloats);
  skinMatrices(skin.rest, acted.solved, pose);
  return { model, skin, pose };
}

/** Pictures of the look and its character in each posture, side by side. */
export async function renderCharacterPoses(shot: CharacterShot): Promise<CharacterPicture[]> {
  await Promise.all(bodyFiles.map((file) => preloadBodyModels([file]).catch(() => undefined)));
  const bytes = await loadCharacterFile(shot.character);
  if (!bytes) return [];
  const character = await parsePersonGlb(bytes), size = shot.size ?? 420;
  const canvas = document.createElement("canvas"), gl = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  gl.setSize(size * 1.5, size, false);
  gl.setClearColor(0xe9e4da, 1);
  const scene = new Scene(), material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  scene.add(new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xfff4e6, 2.2);
  sun.position.set(3, 4, 2);
  scene.add(sun);
  const furniture = new MeshLambertMaterial({ color: new Color(0xc58f74) });
  const camera = new PerspectiveCamera(30, 1.5, .1, 20);
  const yaw = shot.yaw ?? .6;
  camera.position.set(Math.cos(yaw) * 3.4, 1.35, Math.sin(yaw) * 3.4);
  camera.lookAt(0, .38, 0);
  const pictures: CharacterPicture[] = [];
  for (const posture of postures) {
    const found = posed(posture, shot.id, !!shot.child);
    if (!found) continue;
    const { model, skin, pose } = found, drawn: Object3D[] = [];
    for (const side of [-gap, gap]) {
      const block = (x: number, y: number, w: number, h: number, d: number): void => {
        const mesh = new Mesh(new BoxGeometry(w, h, d), furniture);
        mesh.position.set(x + w / 2, y + h / 2, side);
        drawn.push(mesh);
      };
      const seat = skin.rest.seat;
      if (posture === "sofa") { block(-sofaMeasures.back, 0, sofaMeasures.back + sofaMeasures.front, seat, .6); block(-sofaMeasures.back - .2, 0, .2, seat + sofaMeasures.backTop, .6); }
      else if (posture === "desk") { block(-.2, 0, .42, seat, .42); block(.25, seat + .22, .6, .04, .5); }
      else if (posture === "bed") block(-.6, 0, 1.4, .1, .5);
    }
    // The look, on the left, skinned on the CPU as the software painter draws it.
    const at: Point = [0, 0, -gap];
    const geometry = stageGeometry(model, model.close, (p, mesh) => trafficPoint(p, { at, scale: 1, turn: [1, 0], step: 0, pose, mesh }));
    drawn.push(new Mesh(geometry, material));
    // The character, on the right, from the same matrices; the look's frame turned to face the camera the same way.
    const wearer = clone(character.scene), holder = new Group(), rig = personRig(wearer);
    const standing = lookModel("person", shot.id, "standing", !!shot.child), standingSkin = standing && skinOf(standing);
    const scale = restLegLength((standingSkin ?? skin).rest) / rig.legLength;
    holder.add(wearer);
    holder.position.set(0, 0, gap);
    holder.rotation.y = Math.atan2(1, 0);
    holder.scale.setScalar(scale);
    poseRig(rig, rigTargets(skin.rest, pose), 1 / scale);
    drawn.push(holder);
    scene.add(...drawn);
    gl.render(scene, camera);
    geometry.computeBoundingBox();
    const box = geometry.boundingBox ?? new Box3(), worn = new Box3().setFromObject(holder, true);
    pictures.push({ posture, png: canvas.toDataURL("image/png"), look: [box.min.y, box.max.y], character: [worn.min.y, worn.max.y] });
    scene.remove(...drawn);
    geometry.dispose();
  }
  furniture.dispose();
  material.dispose();
  gl.dispose();
  return pictures;
}
