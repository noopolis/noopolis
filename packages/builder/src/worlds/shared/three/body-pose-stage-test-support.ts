// A lit stage for people at rest (body-acting.ts), loaded into a page by the dev server (scripts/pose-gallery.ts
// imports it by URL): one or two people on a plain sofa, chair, bed or at a counter, each held pose found ahead on
// the idle clock and drawn through the software painter's skinning twin, three-quarter on, one PNG per pose.
import { AmbientLight, BoxGeometry, Color, DirectionalLight, DoubleSide, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene, WebGLRenderer } from "three";
import { act, poseFloats, skinMatrices, sofaMeasures, trafficPoint, type MeshSkin, type Point, type RestKind, type RestPlace } from "../layout/index.ts";
import { lookModel, type LookModel } from "./body-look-models.ts";
import { preloadBodyModels } from "./body-models.ts";
import { bodyFiles, stageGeometry } from "./body-stage-test-support.ts";

/** `talk`: which of `ids` is talking, if any. */
export interface PoseShot { kind: RestKind; ids: readonly string[]; size: number; yaw?: number; within?: number; at?: readonly number[]; talk?: number }
export interface PosePicture { key: string; at: number; png: string }

const sofa = sofaMeasures;
const placeOf = (kind: RestKind, side: number, two: boolean): RestPlace =>
  kind === "sofa" ? { kind, armrest: side < 0 ? -1 : 1, ...sofa, ...(two && { mate: { side: side < 0 ? 1 : -1, gap: .98 } }) } : { kind };

function skinOf(model: LookModel): MeshSkin | undefined {
  return model.close[0]?.skin ?? model.near[0]?.skin;
}

// The pose keys of the first person found over the clock, each at a moment it has held for a while.
function keyed(shot: PoseShot, skin: MeshSkin, place: RestPlace, mate: string | undefined): Map<string, number> {
  const found = new Map<string, number>(), every = 6;
  let last = "", since = 0;
  for (let t = 0; t < (shot.within ?? 30000); t += every) {
    const key = act({ id: shot.ids[0]!, t, rest: skin.rest, measures: skin.measures, place, mateId: mate }).key;
    if (key !== last) { last = key; since = t; }
    if (t - since >= 18 && !found.has(key)) found.set(key, t);
  }
  return found;
}

/** Pictures of the held poses of `ids` (the first one's keys) on a plain piece of furniture. */
export async function renderPoses(shot: PoseShot): Promise<PosePicture[]> {
  await Promise.all(bodyFiles.map((file) => preloadBodyModels([file]).catch(() => undefined)));
  const pose = shot.kind === "bed" ? "sleeping" : shot.kind === "stove" ? "standing" : "seated";
  const models = shot.ids.map((id) => lookModel("person", id, pose));
  const first = models[0], skin = first && skinOf(first);
  if (!first || !skin) return [];
  const two = shot.ids.length > 1, gap = .98, sides = two ? [-1, 1] : [1];
  const canvas = document.createElement("canvas"), gl = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  gl.setSize(shot.size, shot.size, false);
  gl.setClearColor(0xe9e4da, 1);
  const scene = new Scene(), material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  scene.add(new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xfff4e6, 2.2);
  sun.position.set(3, 4, 2);
  scene.add(sun);
  const furniture = new MeshLambertMaterial({ color: new Color(0xc58f74) }), boxes: Mesh[] = [];
  const box = (x: number, y: number, z: number, w: number, h: number, d: number): void => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), furniture);
    mesh.position.set(x + w / 2, y + h / 2, z);
    boxes.push(mesh);
    scene.add(mesh);
  };
  const seat = skin.rest.seat, half = two ? gap / 2 : 0;
  if (shot.kind === "sofa") {
    const width = 2 * (half + sofa.arm);
    box(-sofa.back, 0, 0, sofa.back + sofa.front, seat, width);
    box(-sofa.back - .2, 0, 0, .2, seat + sofa.backTop, width + .3);
    // From the side, the near arm would hide the hips.
    for (const s of (shot.yaw ?? .55) > 1.2 ? [-1] : [-1, 1]) box(-sofa.back, 0, s * (half + sofa.arm + .07), sofa.back + sofa.front, seat + sofa.armTop, .14);
  } else if (shot.kind === "chair" || shot.kind === "table" || shot.kind === "desk") {
    box(-.2, 0, 0, .42, seat, .42);
    box(-.24, 0, 0, .04, seat + .42, .42);
    if (shot.kind !== "chair") box(.25, seat + .26 - .04, 0, .6, .04, .9);
  } else if (shot.kind === "bed") box(-.6, 0, 0, 1.4, .1, .7);
  else box(.18, 0, 0, .4, .62, 1);
  const camera = new PerspectiveCamera(26, 1, .1, 20), yaw = shot.yaw ?? .55, far = 4.2;
  camera.position.set(Math.cos(yaw) * far, yaw > 1.2 ? .9 : 1.5, Math.sin(yaw) * far);
  camera.lookAt(0, .42, 0);
  const place0 = placeOf(shot.kind, sides[0]!, two), times = shot.at ? new Map(shot.at.map((t) => [`t${t}`, t] as const))
    : keyed(shot, skin, place0, shot.ids[1]);
  const pictures: PosePicture[] = [];
  for (const [key, t] of times) {
    const drawn: Mesh[] = [];
    for (const [i, model] of (models.filter((m): m is LookModel => !!m)).entries()) {
      const own = skinOf(model), side = sides[i] ?? 1, place = placeOf(shot.kind, side, two), id = shot.ids[i]!;
      if (!own) continue;
      const acted = act({ id, t, rest: own.rest, measures: own.measures, place, mateId: two ? shot.ids[1 - i] : undefined,
        talking: shot.talk === i, mateTalking: two && shot.talk === 1 - i });
      const posed = new Float32Array(poseFloats), at: Point = [0, 0, side * half];
      // The skin twin via the painter's own placement, at unit size.
      skinMatrices(own.rest, acted.solved, posed);
      const meshes = [...model.close, ...[model.face("neutral"), ...acted.props.map((p) => model.prop(p))].filter((f) => !!f)];
      const geometry = stageGeometry(model, meshes, (p, mesh) => trafficPoint(p, { at, scale: 1, turn: [1, 0], step: 0, pose: posed, mesh }));
      const body = new Mesh(geometry, material);
      scene.add(body);
      drawn.push(body);
    }
    gl.render(scene, camera);
    pictures.push({ key, at: t, png: canvas.toDataURL("image/png") });
    for (const body of drawn) { scene.remove(body); body.geometry.dispose(); }
  }
  for (const b of boxes) b.geometry.dispose();
  material.dispose();
  furniture.dispose();
  gl.dispose();
  return pictures;
}
