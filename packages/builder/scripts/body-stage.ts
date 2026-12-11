// A small lit stage for one body look, loaded into a page by the dev server (living-bodies-stage.ts): the look's model
// at a level of detail, bent by its idle signals at a time or by its walk at a phase through the same JavaScript twins
// the software painter uses (body-idle-pose.ts, body-gait.ts), drawn three-quarter on, one PNG per frame.
import { AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, DoubleSide, Mesh, MeshLambertMaterial, PerspectiveCamera, Scene,
  SRGBColorSpace, WebGLRenderer } from "three";
import type { BodyLookId } from "@noopolis/model";
import { lookModel, type LookModel } from "../src/worlds/shared/three/body-look-models.ts";
import type { CityMesh, MeshFace } from "../src/worlds/shared/three/city-mesh.ts";
import { blinking, bodyIdle, gaitPoint, idlePoint, packIdle, unpackRgb, type IdlePosture, type Point } from "../src/worlds/shared/layout/index.ts";

export interface StageFrame { at: number; walk?: number }
export interface StageShot { look: BodyLookId; id: string; posture: IdlePosture; level: "mid" | "near" | "close"; frames: readonly StageFrame[];
  size: number; yaw?: number; distance?: number }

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

function geometry(model: LookModel, meshes: readonly CityMesh[], bend: (p: Point, mesh: CityMesh) => Point): BufferGeometry {
  const position: number[] = [], tint: number[] = [];
  const own = [...model.ink] as const;
  for (const mesh of meshes) for (const face of mesh.faces) {
    const shade = faceNumber(face, "tint"), slot = faceNumber(face, "slot") ?? 0;
    const base = slot ? unpackRgb(model.palette[slot - 1] ?? 0) : own;
    const [r = 0, g = 0, b = 0] = shade !== undefined ? base.map((n) => n * shade) : face.paint.rgb;
    color.setRGB(r, g, b, SRGBColorSpace);
    const points = face.points.map((p) => bend(p, mesh));
    for (let i = 1; i + 1 < points.length; i++) for (const p of [points[0], points[i], points[i + 1]]) {
      position.push(p?.[0] ?? 0, p?.[1] ?? 0, p?.[2] ?? 0);
      tint.push(color.r, color.g, color.b);
    }
  }
  const built = new BufferGeometry();
  built.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  built.setAttribute("color", new BufferAttribute(new Float32Array(tint), 3));
  built.computeVertexNormals();
  return built;
}

/** PNG data URLs of a look through its frames. */
export function renderStage(shot: StageShot): string[] {
  const model = lookModel(shot.look, shot.id, shot.posture === "standing" ? "standing" : shot.posture);
  if (!model) return [];
  const canvas = document.createElement("canvas"), gl = new WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
  gl.setSize(shot.size, shot.size, false);
  gl.setClearColor(0xe9e4da, 1);
  const scene = new Scene(), material = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  scene.add(new AmbientLight(0xffffff, 1.1));
  const sun = new DirectionalLight(0xfff4e6, 2.2);
  sun.position.set(2, 4, 3);
  scene.add(sun);
  const height = (model.mid.radius ?? 1) * .9, camera = new PerspectiveCamera(24, 1, .05, 50), yaw = shot.yaw ?? .7, far = shot.distance ?? 3.2;
  camera.position.set(Math.cos(yaw) * far * height, height * .75 + far * height * .35, Math.sin(yaw) * far * height);
  camera.lookAt(0, height * .42, 0);
  const pictures: string[] = [];
  for (const frame of shot.frames) {
    const walking = frame.walk !== undefined, idle = packIdle(bodyIdle(shot.look, shot.id, shot.posture, frame.at, walking));
    const step = walking ? Math.sin(frame.walk ?? 0) : 0;
    const shown = meshesOf(model, shot.level, shot.look === "person" && blinking(shot.id, frame.at));
    const built = geometry(model, shown, (p, mesh) => gaitPoint(idlePoint(p, idle, mesh.gait, mesh.idleFrame), step, mesh.gait));
    const body = new Mesh(built, material);
    scene.add(body);
    gl.render(scene, camera);
    pictures.push(canvas.toDataURL("image/png"));
    scene.remove(body);
    built.dispose();
  }
  material.dispose();
  gl.dispose();
  return pictures;
}
