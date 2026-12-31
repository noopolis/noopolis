// The axes live in the file. The frame uses vehicle units, while the rider drives the pedals in metres.
import { Matrix3, Mesh, Vector3, type MeshStandardMaterial, type Object3D } from "three";
import { loadModelFile } from "#body-models";
import { MODEL_PER_METRE as scale } from "../../layout/index.ts";
import { cityMesh, type CityMesh } from "../city-mesh.ts";
import { attachVehicleWheels } from "../traffic-rig.ts";
import { farCrate, farRoadster, smallRoadster } from "./roadster-far.ts";

const path = "vehicles/roadster";

export interface Roadster {
  frame: CityMesh;
  crate: CityMesh;
  /** The far one turns nothing: its cranks stand in the frame. */
  turning?: { readonly cranks: CityMesh; readonly pedals: readonly CityMesh[] };
}

type Piece = Mesh & { material: MeshStandardMaterial };
const clamp = (x: number) => Math.min(1, Math.max(0, x));
// Front lamp (glass, shell, rim, bracket) stays rigid in front of the head tube at every size.
const isFrontLamp = (p: Vector3): boolean => p.y >= .90 && p.y < 1.01 && Math.abs(p.z) < .05
  && (p.x > .29 || (p.y < .962 && Math.abs(p.z) < .022 && p.x > .22));

// Two step-through sizes share the fork, rims and rack. The post and bottom bracket follow the saddle.
function fit(p: Vector3, drop: number): void {
  if (isFrontLamp(p)) return;
  // The city fleet has a 338 mm saddle. Keep the nose and extend the sprung rear above the rack.
  const skirt = clamp((-p.x - .267) / .089) * clamp((p.y - .82) / .105);
  const post = clamp((p.y - .715) / .105) * clamp((p.x + .401) / .03) * clamp(-p.x / .09);
  const bracket = clamp((p.x + .506) / .285) * clamp((.308 - p.x) / .3) * clamp((.785 - p.y) / .27);
  const flare = clamp(1 - Math.abs(p.x + .262) / .105);
  p.x += (drop ? .07 / scale : 0) * Math.max(post, bracket) - .073 * skirt + .055 * post * flare;
  // The grips sweep back toward the rider. Move the bell and levers with them and blend into the stem.
  const bars = clamp((p.y - .94) / .088) * clamp(p.x / .13);
  p.x += bars * ((drop ? .07 / scale : 0) - .131);
  p.y += bars * (.146 - drop) - drop * post;
}

// Use the vehicle clear coat for the sky reflection. The bottom of each tube faces the road.
function colour({ name, color }: MeshStandardMaterial): number[] {
  if (name === "Stove enamel") return [-1, 0, 0];
  if (name === "Natural rubber") return [.048, .048, .047];
  if (name === "Waxed canvas" || name === "Bead") return [.074, .073, .069];
  if (name === "Vulcanite") return [.061, .057, .055];
  if (name === "Black oxide") return [.105, .105, .10];
  if (name === "Lamp glass") return [1, .934, -1.72];
  if (name === "Ruby lens") return [.86, .06, -3.04];
  return color.clone().convertLinearToSRGB().toArray();
}

function assemble(parts: Piece[], origin: Vector3, unit: number, drop?: number): CityMesh {
  const mesh = cityMesh(), v = mesh.vertices, indices: number[] = [], normals: number[] = [];
  const p = new Vector3(), n = new Vector3(), normal = new Matrix3();
  let radius = 0;
  for (const part of parts) {
    const { geometry, matrixWorld } = part, points = geometry.getAttribute("position"), directions = geometry.getAttribute("normal");
    const tint = colour(part.material), first = v.length / 6;
    const metal = part.material.name === "Nickel plate" || part.material.name === "Galvanised";
    const ruby = part.material.name === "Ruby lens";
    normal.getNormalMatrix(matrixWorld);
    for (let i = 0; i < points.count; i++) {
      p.fromBufferAttribute(points, i).applyMatrix4(matrixWorld).sub(origin);
      const rawY = p.y;
      if (drop !== undefined) fit(p, drop);
      p.multiplyScalar(unit);
      radius = Math.max(radius, p.lengthSq());
      n.fromBufferAttribute(directions, i).applyNormalMatrix(normal);
      if (metal) {
        const value = .235 + .117 * n.y;
        v.push(p.x, p.y, p.z, value, value * 1.01, -5 - value * 1.015);
      } else if (tint[0] === -1) {
        const dust = .075 * Math.sin(p.x * 91 + p.y * 68 + p.z * 31);
        v.push(p.x, p.y, p.z, -(1 + dust + .18 * clamp(1 - p.y / .4)), 0, 0);
      } else if (ruby && rawY > .65) {
        // The reflector on the rear rack stays passive red; only the mudguard lamp glows at night.
        v.push(p.x, p.y, p.z, tint[0]!, tint[1]!, -3 - tint[2]!);
      } else v.push(p.x, p.y, p.z, tint[0]!, tint[1]!, tint[2]!);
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

function buildLevel(scene: Object3D, groups: Map<string, Piece[]>, crate: CityMesh, light: (drop: number) => CityMesh): (height: number) => Roadster {
  const origin = (key: string) => scene.getObjectByName(key)!.getWorldPosition(new Vector3());
  const wheels = ["wheel_front", "wheel_rear"].map(key => {
    const centre = origin(key), mesh = assemble(groups.get(key)!, centre, scale);
    const { x, y, z } = centre.multiplyScalar(scale);
    return { mesh, spec: { x, y, z, depth: .04 * scale, radius: .355 * scale, open: true, wood: false, solid: false } };
  });
  const cranks = assemble(groups.get("cranks")!, origin("cranks"), 1);
  const pedals = ["pedal_left", "pedal_right"].map((key, side) => {
    const pivot = origin(key);
    pivot.z += side ? .15 : -.15;
    return assemble(groups.get(key)!, pivot, 1);
  });
  // The shadow of the whole is the light one's.
  for (const part of [...wheels.map(({ mesh }) => mesh), cranks, ...pedals]) part.shade = null;
  return sized((drop) => {
    const frame = assemble(groups.get("frame")!, new Vector3(), scale, drop);
    frame.shade = light(drop);
    attachVehicleWheels(frame, wheels);
    return { frame, crate, turning: { cranks, pedals } };
  });
}

/** One bike for each of the three frame heights the riders take. */
function sized(build: (drop: number) => Roadster): (height: number) => Roadster {
  const sizes = new Map<number, Roadster>();
  return height => {
    const size = height > 1 ? .74 : height > .936 ? .67 : .658;
    let bike = sizes.get(size);
    if (!bike) sizes.set(size, bike = build((.74 - size) / scale));
    return bike;
  };
}

export async function loadRoadster(): Promise<(height: number, level?: number) => Roadster> {
  const [bytes, { GLTFLoader }, { MeshoptDecoder }] = await Promise.all([
    loadModelFile(path), import("three/examples/jsm/loaders/GLTFLoader.js"), import("three/examples/jsm/libs/meshopt_decoder.module.js"),
  ]);
  await MeshoptDecoder.ready;
  const { scene } = await new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).parseAsync(Uint8Array.from(bytes).buffer, "");
  scene.updateMatrixWorld(true);
  // Each resolution hangs from the same pivots. A wheel can itself be a child of the fork.
  const groups = [0, 1, 2].map(() => new Map<string, Piece[]>(
    ["wheel_front", "wheel_rear", "cranks", "pedal_left", "pedal_right", "crate", "frame"].map(key => [key, []]),
  ));
  scene.traverse(child => {
    if (!(child instanceof Mesh)) return;
    let node: Object3D | null = child, level = 0;
    while (node && !groups[0]!.has(node.name)) {
      if (typeof node.userData["detail"] === "number") level = node.userData["detail"];
      node = node.parent;
    }
    groups[level]!.get(node?.name ?? "frame")!.push(child as Piece);
  });
  const crate = assemble(groups[0]!.get("crate")!, new Vector3(), scale);
  const lights = new Map<number, CityMesh>(), light = (drop: number): CityMesh => {
    const known = lights.get(drop) ?? farRoadster(p => fit(p, drop));
    lights.set(drop, known);
    return known;
  };
  crate.shade = farCrate();
  const far = sized(drop => ({ frame: light(drop), crate: crate.shade! }));
  const small = sized(drop => ({ frame: smallRoadster(p => fit(p, drop)), crate: crate.shade! }));
  const levels = [...groups.map(group => buildLevel(scene, group, crate, light)), far, small];
  return (height, level = 0) => levels[level]!(height);
}
