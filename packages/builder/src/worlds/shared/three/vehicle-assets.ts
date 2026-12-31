import { loadModelFile } from "#body-models";
import { renderLook } from "../../core/index.ts";
import { readGlbSliced, type GlbMesh, type GlbModels } from "./body-glb.ts";
import { br481Destination, mountDestination, nsSngDestination, type DisplayMount } from "./br481-display.ts";
import type { CityPlates } from "@noopolis/model";
import type { CarLod } from "./street-car-models.ts";
import type { FleetState } from "./traffic-models.ts";
import { cabinFaces, cabinInk, cabinRoom, farPane, LIT_CABINS, type CabinFace, type CabinFaces, type CabinRoom } from "./cabin-light.ts";
import { cityMesh, materialRgb, type CityMesh } from "./city-mesh.ts";
import { attachVehicleWheels } from "./traffic-rig.ts";
import { fitPlates, PLATE_PAINT } from "./vehicle-plates.ts";
import type { Vec3 } from "../layout/index.ts";

export interface FleetPart {
  name: string;
  section: "body" | "cab" | "middle" | "door";
  unit: number;
  pantograph?: "up" | "down" | undefined;
  doors?: readonly number[];
  open?: boolean;
  tail?: boolean;
  level?: CarLod;
  amber?: boolean;
  sweeping?: boolean;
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
  displays?: DisplayMount[];
}

export interface VehicleAsset {
  body: CityMesh;
  glass?: CityMesh;
  seats: readonly Seat[];
  crew?: readonly CityMesh[];
  floor?: number;
  doors?: readonly number[];
  doorWidth?: number;
  wheels: boolean;
  /** The lit room of a tram or a bus after dusk. */
  room?: CabinRoom;
}

const sources = new WeakMap<CityMesh, FleetPart>();
const files = new Map<string, GlbModels>(), loading = new Map<string, Promise<void>>();
interface AssetCache { parts: Map<string, VehicleAsset>; windows: Map<string, CityMesh> }
const built = new WeakMap<GlbModels, AssetCache>();
const wheelsByShape = new Map<string, CityMesh>();

export function bindFleetPart(mesh: CityMesh, part: FleetPart): CityMesh {
  sources.set(mesh, part);
  return mesh;
}

export const fleetPart = (mesh: CityMesh): FleetPart | undefined => sources.get(mesh);

export function loadVehicleFile(key: string): Promise<void> {
  const request = loading.get(key);
  if (request) return request;
  const load = (): Promise<Uint8Array> => loadModelFile("vehicles/" + key);
  const job = load().catch(load).then(async bytes => {
    const decoder = key.startsWith("service/") ? (await import("three/examples/jsm/libs/meshopt_decoder.module.js")).MeshoptDecoder : undefined;
    if (decoder) await decoder.ready;
    files.set(key, await readGlbSliced(bytes, decoder?.decodeGltfBuffer));
  });
  loading.set(key, job);
  return job;
}

function source({ name, level }: FleetPart, near: boolean): GlbModels | undefined {
  const key = level ? "service/" + name + "-" + level : name + (near ? "-near" : "-far");
  if (!loading.has(key)) void loadVehicleFile(key).catch((error: unknown) => console.error("Vehicle model failed:", key, error));
  return files.get(key);
}

const inks: Record<string, Vec3> = {
  port: [6,-1,-3], starboard: [7,-1,-3],
  ink: [-1,0,0], brake: [1,-1,-3], left: [2,-1,-3], right: [3,-1,-3], stripe: [4,-1,0], sign: [5,-1,0],
  glass: [.17,.31,.41], cabglass: [.09,.14,.18], head: [1,.934,-1.72], railhead: [2.4,2.17,-3.71],
};

// After dusk the head lamps of a tram or a bus burn white in place of the cream of a street lamp.
// Service bodies reserve "glass" for the headlamp lens. Windows use "cabglass".
const serviceInks: Record<string, Vec3> = { ...inks, glass: [.32,.32,.32] };
const HEAD_LIT: Vec3 = [1,.934,-3.72];
// A part's colour. After dusk a part marked `!` stays lit in its own colour, one marked `*` turns to lamplight.
function pigment(paint: string, palette: Record<string, Vec3>): Vec3 {
  const known = palette[paint];
  if (known) return known;
  const lit = paint[0] === "!" ? 3 : paint[0] === "*" ? 1 : 0;
  const [r, g, b] = materialRgb(lit ? "#" + paint.slice(1) : paint);
  return [r, g, lit ? -lit - b : b];
}

class Shell {
  readonly mesh = cityMesh();
  private readonly uv: number[] = [];
  private readonly triangles: number[] = [];
  private readonly plates: number[] = [];
  private reach = 0;
  private readonly palette: Record<string, Vec3>;

  constructor(palette = inks) {
    this.palette = palette;
  }

  append(model: GlbMesh, unit: number, glass: boolean, tail: boolean | "coupled", offset: Vec3 = [0,0,0], turn = 1, faces?: CabinFaces, dark = false): void {
    const { positions, indices, partOf, fields } = model;
    const vertices = this.mesh.vertices;
    const parts = model.parts.map(label => {
      const [paint = "", tile = "0"] = label.split("|");
      const lamp = paint === "head" || paint === "railhead";
      const tint: Vec3 = tail === "coupled" && lamp ? [.24,.27,.25] : tail && lamp ? [1,.13,-3.04] : dark && paint === "head" ? HEAD_LIT : pigment(paint, this.palette);
      return { plate: paint === PLATE_PAINT, glass: paint === "glass" || paint === "cabglass", pane: farPane(paint), tint, column: Number(tile) % 4, row: Math.floor(Number(tile) / 4) };
    });
    // Keep the GLB's vertex sharing, including the splits at paint and UV seams.
    // Each mounted part has its own offset and therefore its own remap.
    // A vertex between two sorts of cabin faces is one for each.
    const remap = new Uint32Array(partOf.length * (faces ? 5 : 1));
    let face: CabinFace = 0;
    for (let i = 0; i < indices.length; i++) {
      const index = indices[i]!, part = parts[partOf[index]!]!;
      if (part.glass !== glass) continue;
      if (faces && i % 3 === 0) face = part.pane ? 4 : faces(index, indices[i + 1]!, indices[i + 2]!);
      const slot = index + face * partOf.length, mapped = remap[slot]!;
      if (mapped) {
        this.triangles.push(mapped-1);
        continue;
      }
      const vertex = vertices.length / 6;
      this.triangles.push(vertex);
      remap[slot] = vertex+1;
      if (part.plate) this.plates.push(vertex);
      const along = (positions[index*3]! * turn + offset[0]) * unit;
      const up = (positions[index*3+1]! + offset[1]) * unit;
      const across = (positions[index*3+2]! * turn + offset[2]) * unit;
      this.reach = Math.max(this.reach, along*along + up*up + across*across);
      vertices.push(along, up, across, ...cabinInk(part.tint, face));
      this.uv.push((part.column + .02 + fields[index*4]! * .96) / 4, (part.row + .04 + fields[index*4+1]! * .92) / 4,
        fields[index*4+2]!, fields[index*4+3]!);
    }
  }

  sign(text: string, mounts: DisplayMount[], unit: number): void {
    mountDestination(text,mounts,unit,this.mesh.vertices,this.uv,this.triangles);
  }

  finish(near: boolean, plates?: CityPlates): CityMesh {
    if (plates) fitPlates(this.mesh.vertices, this.uv, this.triangles, this.plates, plates);
    this.mesh.radius = Math.sqrt(this.reach) + .01;
    this.mesh.triangleIndices = this.mesh.vertices.length / 6 < 65535
      ? Uint16Array.from(this.triangles) : Uint32Array.from(this.triangles);
    if (near) this.mesh.surfaceData = Float32Array.from(this.uv);
    return this.mesh;
  }
}

// Unlike the atlas coordinates on the shell, these fields are the crew's
// sampled clothing and skin colours. The pose is relative to the cushion.
function seatedCrew(file: GlbModels): CityMesh[] {
  const result: CityMesh[] = [];
  for (const role of ["seat0", "seat1"]) {
    const source = file.meshes.get(role);
    if (!source) break;
    const mesh = cityMesh(), { positions, fields, indices } = source;
    for (let i = 0, j = 0; i < positions.length; i += 3, j += 4) {
      mesh.vertices.push(positions[i]!, positions[i+1]!, positions[i+2]!, fields[j]!, fields[j+1]!, fields[j+2]!);
    }
    mesh.triangleIndices = Uint16Array.from(indices);
    mesh.radius = 1.25;
    result.push(mesh);
  }
  return result;
}

function assemble(file: GlbModels, part: FleetPart, near: boolean, coupled: boolean, sign?: string, windows?: CityMesh, plates?: CityPlates, lit = false): VehicleAsset {
  const { section, unit, pantograph, tail } = part;
  const sheet = file.extras as Partial<Sheet>;
  const palette = part.level ? serviceInks : inks;
  const shell = new Shell(palette), glazing = near && !windows ? new Shell(palette) : undefined;
  const model = file.meshes.get(section)!;
  // An open leaf is a piece of its own: it hangs in the light of the car and has no room to light the road with.
  const leaf = section === "door", room = lit && !part.level && !leaf ? cabinRoom(model, sheet.width, sheet.floor) : undefined;
  shell.append(model, unit, false, coupled ? "coupled" : !!tail, undefined, undefined, lit && (room || leaf) ? cabinFaces(model, room) : undefined, lit);
  const lamplit = lit && (room || leaf) ? ((): CabinFace => 4) : undefined;
  glazing?.append(model, unit, true, false, undefined, undefined, lamplit);
  if (!near) shell.append(model, unit, true, false);
  const roof = pantograph && file.meshes.get(pantograph);
  if (roof) shell.append(roof, unit, false, false);
  const door = file.meshes.get("door"), leaves = room && door && cabinFaces(door, undefined);
  if (door && section !== "door" && sheet.width && sheet.floor && sheet.doorWidth) {
    for (const along of part.doors ?? sheet.doors ?? []) {
      for (const side of sheet.bus ? [1] : [-1,1]) for (const leaf of [-1,1]) {
        const slide = part.open ? sheet.doorWidth/2-.06 : 0;
        const offset: Vec3 = [along+leaf*(sheet.doorWidth/4+slide), sheet.floor, side*(sheet.width/2+(part.open ? .08 : .02))];
        shell.append(door, unit, false, false, offset, side, leaves);
        glazing?.append(door, unit, true, false, offset, side, lamplit);
      }
    }
  }
  if (sign && sheet.displays) shell.sign(sign, coupled ? sheet.displays.filter(m => m.right[2] === 0) : sheet.displays, unit);
  const body = shell.finish(near, plates);
  const glass = windows ?? (glazing?.mesh.vertices.length ? glazing.finish(true) : undefined);
  const wheels = sheet.wheels?.[section] ?? [];
  attachVehicleWheels(body, wheels.map(([along, level, cross, radius, depth, open, number]) => {
    const key = [radius,depth,open,unit,part.level,part.name === "sbahn-br481" || part.name === SPRINTER].join("/");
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
    ...(part.level && near && { crew: seatedCrew(file) }), ...(glass && { glass }), ...(room && { room }) };
}

// The Detailed look alone draws and loads the sculpted Sprinter.
const SPRINTER = "ns-sng-detailed";
const inLook = (part: FleetPart): FleetPart => part.name === "ns-sng" && renderLook() === "detailed" ? { ...part, name: SPRINTER } : part;

export function vehicleAsset(requested: FleetPart, near: boolean, fleet?: FleetState, plates?: CityPlates, dark = false): VehicleAsset | undefined {
  const part = inLook(requested);
  const file = source(part, near);
  if (!file) return !part.level && near && files.has(part.name + "-far") ? vehicleAsset(part, false, undefined, plates, dark) : undefined;
  let cache = built.get(file);
  if (!cache) built.set(file, cache = { parts: new Map(), windows: new Map() });
  const cab = near && (part.name === "sbahn-br481" || part.name === SPRINTER) && part.section === "cab";
  const sign = cab && fleet ? (part.name === SPRINTER ? nsSngDestination(fleet.pose) : br481Destination(fleet.pose)) : undefined;
  const index = fleet?.index ?? 0;
  const coupled = cab && index > 0 && index < (fleet?.count ?? 1)-1;
  // Only the opaque shell carries route lettering and lamps. Both coupled cabs
  // have their front boards off, and all variants share the same glazing.
  const plated = renderLook() === "detailed" ? plates : undefined;
  const shape = [part.section, part.unit, part.pantograph, part.open, part.doors?.join(",") ?? "default"].join("/");
  const lit = dark && (part.level || LIT_CABINS.has(part.name)) && renderLook() === "detailed";
  const key = [shape, coupled ? "coupled" : part.tail, sign, plated?.color, plated?.strip, lit].join("/");
  let asset = cache.parts.get(key);
  if (!asset) {
    asset = assemble(file, part, near, coupled, sign, cache.windows.get(shape), plated, lit);
    if (cab && asset.glass) cache.windows.set(shape,asset.glass);
    cache.parts.set(key,asset);
  }
  return asset;
}
