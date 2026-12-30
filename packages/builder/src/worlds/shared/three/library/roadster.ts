// The axes live in the file. The frame uses vehicle units, while the rider drives the pedals in metres.
import { Matrix3, Mesh, Vector3, type MeshStandardMaterial, type Object3D } from "three";
import { loadModelFile } from "#body-models";
import { MODEL_PER_METRE as scale } from "../../layout/index.ts";
import { cityMesh, type CityMesh } from "../city-mesh.ts";
import { attachVehicleWheels } from "../traffic-rig.ts";

const path = "vehicles/roadster";

export interface Roadster {
  frame: CityMesh;
  crate: CityMesh;
  cranks: CityMesh;
  pedals: readonly CityMesh[];
}

type Piece = Mesh & { material: MeshStandardMaterial };
const clamp = (x: number) => Math.min(1, Math.max(0, x));

// Two step-through sizes share the fork, rims and rack. The post and bottom bracket follow the saddle.
function fit(p: Vector3, drop: number): void {
  // The city fleet has a 338 mm saddle. Keep the nose and extend the sprung rear above the rack.
  const skirt = clamp((-p.x - .267) / .089) * clamp((p.y - .82) / .105);
  const post = clamp((p.y - .715) / .105) * clamp((p.x + .401) / .03) * clamp(-p.x / .09);
  const bracket = clamp((p.x + .506) / .285) * clamp((.308 - p.x) / .3) * clamp((.785 - p.y) / .27);
  const flare = clamp(1 - Math.abs(p.x + .262) / .105);
  p.x += (drop ? .07 / scale : 0) * Math.max(post, bracket) - .073 * skirt + .055 * post * flare;
  p.y -= drop * post;
}

function colour({ name, color }: MeshStandardMaterial): number[] {
  if (name === "Stove enamel") return [-1, 0, 0];
  if (name === "Lamp glass") return [1, .934, -1.72];
  if (name === "Ruby lens") return [.86, .06, -1.04];
  return color.clone().convertLinearToSRGB().toArray();
}

function assemble(parts: Piece[], origin: Vector3, unit: number, drop?: number): CityMesh {
  const mesh = cityMesh(), v = mesh.vertices, indices: number[] = [], normals: number[] = [];
  const p = new Vector3(), n = new Vector3(), normal = new Matrix3();
  let radius = 0;
  for (const part of parts) {
    const { geometry, matrixWorld } = part, points = geometry.getAttribute("position"), directions = geometry.getAttribute("normal");
    const tint = colour(part.material), first = v.length / 6;
    normal.getNormalMatrix(matrixWorld);
    for (let i = 0; i < points.count; i++) {
      p.fromBufferAttribute(points, i).applyMatrix4(matrixWorld).sub(origin);
      if (drop !== undefined) fit(p, drop);
      p.multiplyScalar(unit);
      radius = Math.max(radius, p.lengthSq());
      n.fromBufferAttribute(directions, i).applyNormalMatrix(normal);
      v.push(p.x, p.y, p.z, tint[0]!, tint[1]!, tint[2]!);
      normals.push(n.x, n.y, n.z);
    }
    const index = geometry.getIndex();
    if (index) for (let i = 0; i < index.count; i++) indices.push(first + index.getX(i));
    else for (let i = 0; i < points.count; i++) indices.push(first + i);
  }
  mesh.radius = Math.sqrt(radius);
  mesh.normals = Float32Array.from(normals);
  mesh.triangleIndices = v.length / 6 > 65535 ? Uint32Array.from(indices) : Uint16Array.from(indices);
  return mesh;
}

export async function loadRoadster(): Promise<(height: number) => Roadster> {
  const [bytes, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    loadModelFile(path), import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  await MeshoptDecoder.ready;
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, "");
  scene.updateMatrixWorld(true);
  // A steering group may contain the front wheel. Collect only the closest named parent.
  const groups = new Map<string, Piece[]>(["wheel_front", "wheel_rear", "cranks", "pedal_left", "pedal_right", "crate", "frame"].map(key => [key, []]));
  scene.traverse(child => {
    if (!(child instanceof Mesh)) return;
    let node: Object3D | null = child;
    while (node && !groups.has(node.name)) node = node.parent;
    groups.get(node?.name ?? "frame")!.push(child as Piece);
  });
  const origin = (key: string) => scene.getObjectByName(key)!.getWorldPosition(new Vector3());
  const wheels = ["wheel_front", "wheel_rear"].map(key => {
    const centre = origin(key), mesh = assemble(groups.get(key)!, centre, scale);
    const { x, y, z } = centre.multiplyScalar(scale);
    return { mesh, spec: { x, y, z, depth: .04 * scale, radius: .355 * scale, open: true, wood: false, solid: false } };
  });
  const crate = assemble(groups.get("crate")!, new Vector3(), scale);
  const cranks = assemble(groups.get("cranks")!, origin("cranks"), 1);
  const pedals = ["pedal_left", "pedal_right"].map((key, side) => {
    const pivot = origin(key);
    pivot.z += side ? .15 : -.15;
    return assemble(groups.get(key)!, pivot, 1);
  });
  const sizes = new Map<number, Roadster>();
  return height => {
    const size = height > 1 ? .74 : height > .936 ? .67 : .658;
    let bike = sizes.get(size);
    if (!bike) {
      const frame = assemble(groups.get("frame")!, new Vector3(), scale, (.74 - size) / scale);
      attachVehicleWheels(frame, wheels);
      sizes.set(size, bike = { frame, crate, cranks, pedals });
    }
    return bike;
  };
}
