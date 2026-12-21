import { loadModelFile } from "#body-models";
import { readGlbSliced, type GlbMesh, type GlbModels } from "./body-glb.ts";
import { cityMesh, materialRgb, type CityMesh } from "./city-mesh.ts";
import { attachVehicleWheels } from "./traffic-rig.ts";
import type { Vec3 } from "../layout/index.ts";

export interface FleetPart {
  name: string;
  section: "body" | "cab" | "middle" | "door";
  unit: number;
  pantograph?: "up" | "down" | undefined;
  doors?: readonly number[];
  open?: boolean;
  tail?: boolean;
}

type Seat = readonly [along: number, level: number, cross: number, ceiling?: number, floor?: number];

interface Sheet {
  wheels: Record<string, [number, number, number, number, number, boolean, number][]>;
  seats: Record<string, Seat[]>;
  width: number;
  floor: number;
  doorWidth: number;
  doors?: number[];
  bus?: boolean;
}

export interface VehicleAsset {
  body: CityMesh;
  glass?: CityMesh;
  seats: readonly Seat[];
  floor?: number;
  doors?: readonly number[];
  doorWidth?: number;
  wheels: boolean;
}

const sources = new WeakMap<CityMesh, FleetPart>();
const files = new Map<string, GlbModels>(), loading = new Map<string, Promise<void>>();
const built = new WeakMap<GlbModels, Map<string, VehicleAsset>>();
const wheelsByShape = new Map<string, CityMesh>();

export function bindFleetPart(mesh: CityMesh, part: FleetPart): CityMesh {
  sources.set(mesh, part);
  return mesh;
}

export const fleetPart = (mesh: CityMesh): FleetPart | undefined => sources.get(mesh);

export function loadVehicleFile(key: string): Promise<void> {
  const request = loading.get(key);
  if (request) return request;
  const job = loadModelFile("vehicles/" + key).then(async bytes => { files.set(key, await readGlbSliced(bytes)); });
  loading.set(key, job);
  return job;
}

function source(name: string, near: boolean): GlbModels | undefined {
  const key = name + (near ? "-near" : "-far");
  if (!loading.has(key)) void loadVehicleFile(key).catch((error: unknown) => console.error("Vehicle model failed:", key, error));
  return files.get(key);
}

const inks: Record<string, Vec3> = {
  port: [6,-1,-3], starboard: [7,-1,-3],
  ink: [-1,0,0], brake: [1,-1,-3], left: [2,-1,-3], right: [3,-1,-3], stripe: [4,-1,0], sign: [5,-1,0],
  glass: [.17,.31,.41], head: [1,.934,-1.72],
};

class Shell {
  readonly mesh = cityMesh();
  private readonly uv: number[] = [];
  private readonly triangles: number[] = [];
  private reach = 0;

  append(model: GlbMesh, unit: number, glass: boolean, tail: boolean, offset: Vec3 = [0,0,0], turn = 1): void {
    const { positions, indices, partOf, fields } = model;
    const vertices = this.mesh.vertices;
    const parts = model.parts.map(label => {
      const [paint = "", tile = "0"] = label.split("|");
      const tint = tail && paint === "head" ? [1,.13,-3.04] : inks[paint] ?? materialRgb(paint);
      return { glass: paint === "glass", tint, column: Number(tile) % 4, row: Math.floor(Number(tile) / 4) };
    });
    // Keep the GLB's vertex sharing, including the splits at paint and UV seams.
    // Each mounted part has its own offset and therefore its own remap.
    const remap = new Uint32Array(partOf.length);
    for (const index of indices) {
      const part = parts[partOf[index]!]!;
      if (part.glass !== glass) continue;
      const mapped = remap[index]!;
      if (mapped) {
        this.triangles.push(mapped-1);
        continue;
      }
      const vertex = vertices.length / 6;
      this.triangles.push(vertex);
      remap[index] = vertex+1;
      const along = (positions[index*3]! * turn + offset[0]) * unit;
      const up = (positions[index*3+1]! + offset[1]) * unit;
      const across = (positions[index*3+2]! * turn + offset[2]) * unit;
      this.reach = Math.max(this.reach, along*along + up*up + across*across);
      vertices.push(along, up, across, ...part.tint);
      this.uv.push((part.column + .02 + fields[index*4]! * .96) / 4, (part.row + .04 + fields[index*4+1]! * .92) / 4,
        fields[index*4+2]!, fields[index*4+3]!);
    }
  }

  finish(near: boolean): CityMesh {
    this.mesh.radius = Math.sqrt(this.reach) + .01;
    this.mesh.triangleIndices = this.mesh.vertices.length / 6 < 65535
      ? Uint16Array.from(this.triangles) : Uint32Array.from(this.triangles);
    if (near) this.mesh.surfaceData = Float32Array.from(this.uv);
    return this.mesh;
  }
}

function assemble(file: GlbModels, part: FleetPart, near: boolean): VehicleAsset {
  const { section, unit, pantograph, tail } = part;
  const sheet = file.extras as Partial<Sheet>;
  const shell = new Shell(), glazing = new Shell();
  const model = file.meshes.get(section)!;
  shell.append(model, unit, false, !!tail);
  if (near) glazing.append(model, unit, true, false);
  else shell.append(model, unit, true, false);
  const roof = pantograph && file.meshes.get(pantograph);
  if (roof) shell.append(roof, unit, false, false);
  const door = file.meshes.get("door");
  if (door && section !== "door" && sheet.width && sheet.floor && sheet.doorWidth) {
    for (const along of part.doors ?? sheet.doors ?? []) {
      for (const side of sheet.bus ? [1] : [-1,1]) for (const leaf of [-1,1]) {
        const slide = part.open ? sheet.doorWidth/2-.06 : 0;
        const offset: Vec3 = [along+leaf*(sheet.doorWidth/4+slide), sheet.floor, side*(sheet.width/2+(part.open ? .08 : .02))];
        shell.append(door, unit, false, false, offset, side);
        if (near) glazing.append(door, unit, true, false, offset, side);
      }
    }
  }
  const body = shell.finish(near);
  const wheels = sheet.wheels?.[section] ?? [];
  attachVehicleWheels(body, wheels.map(([along, level, cross, radius, depth, open, number]) => {
    const key = [radius,depth,open,unit].join("/");
    let mesh = wheelsByShape.get(key);
    if (!mesh) {
      const tyre = new Shell();
      tyre.append(file.meshes.get("wheel"+number)!, unit, false, false);
      mesh = tyre.finish(near);
      wheelsByShape.set(key, mesh);
    }
    return { mesh, spec: { x: along*unit, y: level*unit, z: cross*unit, radius: radius*unit, depth: depth*unit, open, wood: false, solid: false } };
  }));
  const doors = sheet.doors?.length ? sheet.doors : part.doors;
  return { body, wheels: wheels.length > 0, seats: sheet.seats?.[section] ?? [],
    ...(sheet.floor !== undefined && { floor: sheet.floor }),
    ...(doors?.length && { doors }), ...(sheet.doorWidth !== undefined && { doorWidth: sheet.doorWidth }),
    ...(glazing.mesh.vertices.length && { glass: glazing.finish(near) }) };
}

export function vehicleAsset(part: FleetPart, near: boolean): VehicleAsset | undefined {
  const file = source(part.name, near);
  if (!file) return near && files.has(part.name + "-far") ? vehicleAsset(part, false) : undefined;
  let cache = built.get(file);
  if (!cache) built.set(file, cache = new Map());
  const key = [part.section, part.unit, part.pantograph, part.tail, part.open, part.doors?.join(",") ?? "default"].join("/");
  let asset = cache.get(key);
  if (!asset) cache.set(key, asset = assemble(file, part, near));
  return asset;
}
