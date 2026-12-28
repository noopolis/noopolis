// Still portraits of the world's own models (robots, vehicles, group landmarks) for lists outside the world,
// so a card shows what the canvas will draw. One small renderer serves every portrait and keeps no scene.
import {
  Box3, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Line, Mesh, MeshBasicMaterial, OrthographicCamera, Scene,
  SRGBColorSpace, Vector3, type Material, type Object3D, type WebGLRenderer,
} from "three";
import type { CityMesh, MeshFace } from "./city-mesh.ts";
import { detailedRobotParts } from "./robot-body.ts";
import { trafficInstances } from "./traffic-models.ts";
import { materialRgb } from "./city-mesh.ts";
import { robotEnamel, robotHardware, unpackRgb, type Palette } from "../layout/index.ts";
import type { BodyLookId } from "@noopolis/model";
import { lookModel } from "./body-look-models.ts";
import { webglRenderer } from "./webgl-renderer.ts";

// What a portrait shows. A landmark is built by the caller (an engine's model), the rest from shared models.
export type PortraitSpec =
  | { kind: "robot"; id: string }
  | { kind: "pair"; ids: readonly [string, string] }
  | { kind: "vehicle"; mode: string; architecture?: string | undefined }
  | { kind: "look"; look: BodyLookId; id?: string }
  | { kind: "object"; key: string; build: () => Object3D };

export interface PortraitPart { mesh: CityMesh; ink?: readonly [number, number, number]; palette?: Palette; at?: readonly [number, number, number]; heading?: number; scale?: number }

const color = new Color();
const tintOf = (face: MeshFace): number | undefined => {
  const tint: unknown = (face as MeshFace & { tint?: unknown }).tint;
  return typeof tint === "number" ? tint : undefined;
};
const slotOf = (face: MeshFace): number => {
  const slot: unknown = (face as MeshFace & { slot?: unknown }).slot;
  return typeof slot === "number" ? slot : 0;
};

// The baked faces of shared world meshes as one flat-coloured three.js mesh, tinted parts in their ink.
export function partsObject(parts: readonly PortraitPart[]): Object3D {
  const position: number[] = [], tint: number[] = [];
  for (const { mesh, ink, palette, at = [0, 0, 0], heading = 0, scale = 1 } of parts) {
    const c = Math.cos(heading) * scale, s = Math.sin(heading) * scale;
    for (const face of mesh.faces) {
      const shade = tintOf(face), slot = slotOf(face), own = slot && palette ? unpackRgb(palette[slot - 1] ?? 0) : ink;
      const [r, g, b] = shade !== undefined && own ? own.map((n) => n * shade) : face.paint.rgb;
      color.setRGB(r ?? 0, g ?? 0, b ?? 0, SRGBColorSpace);
      const points = face.points.map(([x = 0, y = 0, z = 0]) => [at[0] + x * c - z * s, at[1] + y * scale, at[2] + x * s + z * c]);
      const first = points[0];
      if (!first) continue;
      for (let i = 1; i + 1 < points.length; i++)
        for (const p of [first, points[i], points[i + 1]]) if (p) { position.push(...p); tint.push(color.r, color.g, color.b); }
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute("color", new BufferAttribute(new Float32Array(tint), 3));
  return new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: DoubleSide }));
}

function robotPart(id: string, at?: readonly [number, number, number], heading?: number): PortraitPart[] {
  const hardware = robotHardware(id), ink = materialRgb(robotEnamel(hardware));
  return detailedRobotParts(hardware).map((mesh) => ({ mesh, ink, ...at ? { at } : {}, ...heading !== undefined ? { heading } : {} }));
}

// A look shown by a few bodies that wear it, so a card shows its variety (ages, builds, breeds, coats); with an id,
// by that one body.
function lookParts(look: BodyLookId, id?: string): PortraitPart[] {
  if (look === "robot") return robotPart(id ?? "portrait-robot", undefined, 0.35);
  const spots: readonly [number, number, number][] = [[0, 0, 0], [-.55, 0, .5], [.5, 0, -.55], [-.6, 0, -.45], [.55, 0, .55]];
  const shown = id ? spots.slice(0, 1) : look === "person" || look === "dog" || look === "cat" ? spots : spots.slice(0, 3);
  return shown.flatMap((spot, i): PortraitPart[] => {
    const model = lookModel(look, id ?? "portrait-" + look + "-" + i, "standing", i === 2 && look === "person");
    if (!model) return [];
    // Spread by the model's own reach and size, so three horses stand as close as three pigeons.
    const reach = Math.max(.35, ((model.near[0]?.radius ?? 1) - .22) * model.scale) * .8, size = model.scale;
    return model.near.map((mesh) => ({ mesh, ink: model.ink, palette: model.palette, at: [spot[0] * reach, 0, spot[2] * reach] as const,
      heading: 0.35 + i * 0.4, scale: size }));
  });
}

function build(spec: PortraitSpec): Object3D | null {
  if (spec.kind === "object") return spec.build();
  if (spec.kind === "look") return partsObject(lookParts(spec.look, spec.id));
  if (spec.kind === "robot") return partsObject(robotPart(spec.id, undefined, 0.35));
  if (spec.kind === "pair") {
    return partsObject([...robotPart(spec.ids[0], [-0.3, 0, 0.36], 0.1), ...robotPart(spec.ids[1], [0.3, 0, -0.36], 1.6)]);
  }
  const [vehicle] = trafficInstances([{ id: "portrait", mode: spec.mode, at: [0, 0, 0], parked: true }], spec.architecture);
  return vehicle ? partsObject([{ mesh: vehicle.mesh, ink: vehicle.ink }]) : null;
}

let renderer: WebGLRenderer | null | undefined;
function surface(size: number): WebGLRenderer | null {
  if (renderer === undefined) {
    const doc = (globalThis as { document?: Document }).document;
    try {
      renderer = doc ? webglRenderer({ canvas: doc.createElement("canvas"), antialias: true, alpha: true, preserveDrawingBuffer: true }) : null;
    } catch {
      renderer = null;
    }
    renderer?.setClearColor(0x000000, 0);
  }
  renderer?.setPixelRatio(1);
  renderer?.setSize(size, size, false);
  return renderer;
}

function release(root: Object3D): void {
  const materials = new Set<Material>();
  root.traverse((object) => {
    if (!(object instanceof Mesh || object instanceof Line)) return;
    object.geometry.dispose();
    for (const material of [object.material].flat()) materials.add(material);
  });
  for (const material of materials) material.dispose();
}

const pictures = new Map<string, string>();
const keyOf = (spec: PortraitSpec): string => spec.kind === "object" ? "object/" + spec.key
  : spec.kind === "robot" ? "robot/" + spec.id : spec.kind === "look" ? "look/" + spec.look + "/" + (spec.id ?? "") : spec.kind === "pair" ? "pair/" + spec.ids.join("/") : "vehicle/" + spec.mode + "/" + (spec.architecture ?? "");

// A square PNG data URL of the model seen from the world's three-quarter angle, or "" without WebGL.
export function modelPortrait(spec: PortraitSpec, size = 128): string {
  const key = keyOf(spec) + "@" + size;
  const cached = pictures.get(key);
  if (cached !== undefined) return cached;
  const gl = surface(size), model = gl && build(spec);
  if (!gl || !model) return "";
  const scene = new Scene(), holder = new Group();
  holder.add(model);
  scene.add(holder);
  const box = new Box3().setFromObject(holder);
  // Robots are framed head and shoulders, the way portraits elsewhere show them.
  if (spec.kind === "robot" || spec.kind === "pair") box.min.y = box.max.y - (box.max.y - box.min.y) * 0.62;
  const centre = box.getCenter(new Vector3());
  const camera = new OrthographicCamera(-1, 1, 1, -1, -1000, 1000);
  camera.position.copy(centre).add(new Vector3(1, 0.78, 1.15).normalize().multiplyScalar(100));
  camera.lookAt(centre);
  camera.updateMatrixWorld();
  // Fit the box's corners in view space, square and with a small margin.
  const view = new Box3();
  for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z])
    view.expandByPoint(new Vector3(x, y, z).applyMatrix4(camera.matrixWorldInverse));
  const half = Math.max(view.max.x - view.min.x, view.max.y - view.min.y) * 0.56;
  const cx = (view.max.x + view.min.x) / 2, cy = (view.max.y + view.min.y) / 2;
  Object.assign(camera, { left: cx - half, right: cx + half, top: cy + half, bottom: cy - half });
  camera.updateProjectionMatrix();
  gl.clear();
  gl.render(scene, camera);
  const picture = gl.domElement.toDataURL("image/png");
  release(holder);
  pictures.set(key, picture);
  return picture;
}
