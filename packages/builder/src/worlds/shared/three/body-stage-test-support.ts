// A small lit stage for one body look, loaded into a page by the dev server (scripts/living-bodies-stage.ts and
// scripts/living-bodies-shots.ts import it by URL): the look's model at a level of detail, bent by its idle signals at
// a time or by its walk at a phase through the same JavaScript twins the software painter uses (body-idle-pose.ts,
// body-gait.ts), drawn three-quarter on, one PNG per frame; and the idle seconds ahead when a habit peaks.
import { AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene,
  SRGBColorSpace, WebGLRenderer } from "three";
import type { BodyLookId } from "@noopolis/model";
import { lookModel, type LookModel } from "./body-look-models.ts";
import type { CityMesh, MeshFace } from "./city-mesh.ts";
import { preloadBodyModels } from "./body-models.ts";
import { catCoats, dogBreeds } from "./look-pets.ts";
import { pickOf } from "./look-kit.ts";
import { personOf } from "./look-person-traits.ts";
import { peopleMotion } from "./people-motion.ts";
import { ModelSurfaces } from "./model-surfaces.ts";
import { personFragment } from "./person-surface.ts";
import { blinking, bodyIdle, faceCorners, gaitPoint, idleChannels, idlePoint, packIdle, trafficPoint, unpackRgb, type IdlePosture, type Point } from "../layout/index.ts";

export interface StageFrame { at: number; walk?: number }
type Channel = keyof typeof idleChannels;
// The frames a strip shows: evenly spaced idle seconds, a walk cycle, the run up to a channel's first peak, or a blink.
export type StagePlan = { span: readonly [from: number, count: number, every: number] } | { walk: number }
  | { peak: { channel: Channel; above: number; count: number; every: number; before: number } } | { blink: { count: number; every: number; before: number } };
export interface StageShot { look: BodyLookId; id: string; posture: IdlePosture; level: "mid" | "near" | "close"; plan: StagePlan;
  size: number; yaw?: number; distance?: number; aim?: number; child?: boolean }

const strip = (from: number, count: number, every: number): StageFrame[] => Array.from({ length: count }, (_, i) => ({ at: Math.max(0, from) + i * every }));

/** The idle seconds a plan shows, worked out from the look's signals, which are a pure function of the clock. */
export function stageFrames(shot: Pick<StageShot, "look" | "id" | "posture" | "plan">): StageFrame[] {
  const { plan } = shot;
  if ("span" in plan) return strip(...plan.span);
  if ("walk" in plan) return Array.from({ length: plan.walk }, (_, i) => ({ at: i * .1, walk: i / plan.walk * 2 * Math.PI }));
  if ("blink" in plan) {
    for (let at = 0; at < 600; at += .01) if (blinking(shot.id, at)) return strip(at - plan.blink.before, plan.blink.count, plan.blink.every);
    throw new Error(`${shot.id} never blinks`);
  }
  const { channel, above, count, every, before } = plan.peak, found = nextPeak(shot.look, shot.id, shot.posture, 0, 4000, [[channel, channel, above]]);
  if (!found) throw new Error(`${shot.look} ${shot.id} never reaches ${above} on ${channel}`);
  return strip(found.at - before, count, every);
}

/** The first idle second from `from` within `within` when one of the named channels reaches its peak, a tenth at a time. */
export function nextPeak(look: BodyLookId, id: string, posture: IdlePosture, from: number, within: number,
  wants: readonly (readonly [name: string, channel: Channel, above: number])[]): { name: string; at: number } | null {
  for (let at = from; at < from + within; at += .05) {
    const signals = bodyIdle(look, id, posture, at);
    for (const [name, channel, above] of wants) if (Math.abs(signals[idleChannels[channel]] ?? 0) >= above) return { name, at };
  }
  return null;
}

const color = new Color();
const faceNumber = (face: MeshFace, key: "tint" | "slot"): number | undefined => {
  const value: unknown = (face as MeshFace & Record<string, unknown>)[key];
  return typeof value === "number" ? value : undefined;
};

function meshesOf(model: LookModel, level: StageShot["level"], shut: boolean): CityMesh[] {
  if (level === "mid") return [model.mid, ...model.parts];
  if (level === "near") return [...model.near];
  const face = model.face("neutral", shut);
  return face ? [...model.close, face] : [...model.close];
}

export function stageGeometry(model: LookModel, meshes: readonly CityMesh[], bend: (p: Point, mesh: CityMesh) => Point): BufferGeometry {
  const position: number[] = [], tint: number[] = [], normal: number[] = [], surface: number[] = [];
  const textured = meshes.some((mesh) => mesh.surfaceData);
  const own = [...model.ink] as const;
  let smooth = true;
  for (const mesh of meshes) {
    // A close-up model's own smooth normals (look-smooth.ts), one a corner in the order its faces were cut into triangles.
    const normals = mesh.normals && mesh.normals.length / 3 === mesh.vertices.length / 6 ? mesh.normals : undefined;
    smooth &&= !!normals;
    let corner = 0;
    for (const face of mesh.faces) {
    if (!faceCorners(face.points)) continue;
    const shade = faceNumber(face, "tint"), slot = faceNumber(face, "slot") ?? 0;
    const base = slot ? unpackRgb(model.palette[slot - 1] ?? 0) : own;
    const [r = 0, g = 0, b = 0] = shade !== undefined ? base.map((n) => n * shade) : face.paint.rgb;
    color.setRGB(r, g, b, SRGBColorSpace);
    const points = face.points.map((p) => bend(p, mesh));
    for (let i = 1; i + 1 < points.length; i++) for (const p of [points[0], points[i], points[i + 1]]) {
      if (normals && (mesh.surfaceData || mesh.gait?.[0] === 5)) {
        const at = corner * 6 + 3, red = mesh.vertices[at]!, green = mesh.vertices[at + 1]!;
        const ink = green < 0 ? unpackRgb(model.palette[red - 1] ?? 0) : own;
        const light = green < 0 ? -green : -red;
        if (light > 0) color.setRGB(ink[0] * light, ink[1] * light, ink[2] * light, SRGBColorSpace);
        else if (mesh.vertices[at + 2]! >= 0) color.setRGB(red, green, mesh.vertices[at + 2]!, SRGBColorSpace);
      } else if (normals && mesh.skin && shade !== undefined) {
        const light = -mesh.vertices[corner * 6 + (slot ? 4 : 3)]!;
        color.setRGB(base[0] * light, base[1] * light, base[2] * light, SRGBColorSpace);
      }
      position.push(p?.[0] ?? 0, p?.[1] ?? 0, p?.[2] ?? 0);
      tint.push(color.r, color.g, color.b);
      if (textured) for (let k = 0; k < 4; k++) surface.push(mesh.surfaceData?.[corner * 4 + k] ?? 0);
      normal.push(normals?.[corner * 3] ?? 0, normals?.[corner * 3 + 1] ?? 0, normals?.[corner * 3 + 2] ?? 0);
      corner++;
    }
    }
  }
  const built = new BufferGeometry();
  built.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  built.setAttribute("color", new BufferAttribute(new Float32Array(tint), 3));
  if (textured) built.setAttribute("personSurface", new BufferAttribute(new Float32Array(surface), 4));
  if (smooth) built.setAttribute("normal", new BufferAttribute(new Float32Array(normal), 3));
  else built.computeVertexNormals();
  return built;
}

// Every authored model file, so a stage shows the models the world draws once they have loaded.
export const bodyFiles = ["far", "cat", "horse", "people-mid", "people-near", ...new Set(dogBreeds)];

/** An id that draws a look's variant (a dog's breed, a cat's coat), for portraits of each. */
export function stageId(look: BodyLookId, variant: string): string {
  for (let i = 0; i < 5000; i++) {
    const id = "stage-" + look + "-" + i;
    if (look === "dog" ? pickOf(dogBreeds, id, 3) === variant : look === "cat" ? pickOf(catCoats, id, 4) === variant
      : look === "person" ? personOf(id, variant === "child").age === (variant === "child" ? "child" : variant) : true) return id;
  }
  throw new Error("no id draws " + look + " " + variant);
}

/** PNG data URLs of a look through its frames, its authored models loaded first. */
export async function renderStage(shot: StageShot): Promise<string[]> {
  await Promise.all(bodyFiles.map((file) => preloadBodyModels([file]).catch(() => undefined)));
  const model = lookModel(shot.look, shot.id, shot.posture === "standing" ? "standing" : shot.posture, shot.child ?? false);
  if (!model) return [];
  const canvas = document.createElement("canvas"), gl = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  gl.setSize(shot.size, shot.size, false);
  gl.setClearColor(0xe9e4da, 1);
  const scene = new Scene(), material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const surfaces = new ModelSurfaces();
  if (shot.look === "person" && shot.level === "close") {
    surfaces.prepare(false);
    material.onBeforeCompile = (shader) => {
      shader.uniforms["portraitAtlas"] = surfaces.uniforms.surfaceAtlas;
      shader.vertexShader = "attribute vec4 personSurface; varying vec4 finish;\n" + shader.vertexShader
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nfinish=personSurface;");
      shader.fragmentShader = "uniform sampler2D portraitAtlas; varying vec4 finish;\n" + personFragment + shader.fragmentShader
        .replace("#include <opaque_fragment>", `
          if(finish.w<0.){
            vec3 c=personColour(sqrt(max(outgoingLight,vec3(0.))),normal,normalize(vViewPosition),finish,portraitAtlas,0.);
            outgoingLight=c*c;
          }
          #include <opaque_fragment>`);
    };
  }
  scene.add(new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xfff4e6, 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const height = (model.mid.radius ?? 1) * .9, camera = new PerspectiveCamera(24, 1, .1, 12), yaw = shot.yaw ?? .7, far = shot.distance ?? 3.2;
  const aim = height * (shot.aim ?? .42);
  camera.position.set(Math.cos(yaw) * far * height, aim + (shot.aim === undefined ? height * .33 + far * height * .2 : 0) + far * height * .15, Math.sin(yaw) * far * height);
  camera.lookAt(0, aim, 0);
  const pictures: string[] = [];
  for (const frame of stageFrames(shot)) {
    const walking = frame.walk !== undefined, idle = packIdle(bodyIdle(shot.look, shot.id, shot.posture, frame.at, walking));
    const animal = shot.look === "dog" || shot.look === "horse" || shot.look === "cat";
    const step = walking ? animal ? 2 + frame.walk! / (2 * Math.PI) : Math.sin(frame.walk!) : 0;
    const shown = meshesOf(model, shot.level, shot.look === "person" && blinking(shot.id, frame.at));
    const skin = shown[0]?.skin;
    const pose = skin?.weights && skin.rest.kind === "standing" && model.carry ? peopleMotion(skin, step, walking ? Math.cos(frame.walk!) : 0,
      bodyIdle(shot.look, shot.id, shot.posture, frame.at, walking), model.carry) : undefined;
    const built = stageGeometry(model, shown, (p, mesh) => pose
      ? trafficPoint(p, { at: [0, 0, 0], turn: [1, 0], scale: 1, step: 0, pose, mesh })
      : gaitPoint(idlePoint(p, idle, mesh.gait, mesh.idleFrame), step, mesh.gait, mesh.idleFrame?.[3]));
    const body = new Mesh(built, material);
    scene.add(body);
    gl.render(scene, camera);
    pictures.push(canvas.toDataURL("image/png"));
    scene.remove(body);
    built.dispose();
  }
  material.dispose();
  surfaces.dispose();
  gl.dispose();
  return pictures;
}
