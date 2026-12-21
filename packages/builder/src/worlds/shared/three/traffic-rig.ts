// A close vehicle drawn in parts: its body without wheels, tilting on its springs, and each wheel its own instance
// that turns as it rolls (vehicle-rig.ts). A far vehicle keeps the model with its wheels baked in. The parts of a model
// are built on first use, from the same builder that drew the whole model, so they always match it.
import { cityMesh, type CityMesh, type MeshSink } from "./city-mesh.ts";
import { finishTintedMesh } from "./robot-body-geometry.ts";
import { chrome, listingWheels, tyres, type WheelSpec } from "./vehicle-parts.ts";
import { worldUnitsPerMeter } from "@noopolis/model";
import { bodyTilt, crankAngle, cycleLean, RigKind, robotSeatHeight, wheelAngle, type Point, type VehicleMotion, type VehicleRig } from "../layout/index.ts";

export interface VehicleWheel { mesh: CityMesh; spec: WheelSpec }
export interface VehicleParts { bare: CityMesh; wheels: readonly VehicleWheel[] }

const builders = new WeakMap<CityMesh, (sink: MeshSink) => void>(), parts = new WeakMap<CityMesh, VehicleParts>();
const wheelModels = new Map<string, CityMesh>();

export function attachVehicleWheels(bare: CityMesh, wheels: readonly VehicleWheel[]): void {
  if (wheels.length) parts.set(bare, { bare, wheels });
}

/** Builds a vehicle model through `build` and remembers how to draw it apart, when it has wheels. */
export function riggedModel(build: (sink: MeshSink) => void, finish: (sink: CityMesh) => CityMesh): CityMesh {
  const sink = cityMesh();
  const wheels = listingWheels(() => { build(sink); }, false);
  const mesh = finish(sink);
  if (wheels.length) builders.set(mesh, build);
  return mesh;
}

/** The body and wheels of a vehicle model built by `riggedModel`, or undefined for a model without wheels. */
export function vehicleParts(mesh: CityMesh): VehicleParts | undefined {
  let built = parts.get(mesh);
  if (built) return built;
  const build = builders.get(mesh);
  if (!build) return undefined;
  const sink = cityMesh();
  const specs = listingWheels(() => { build(sink); }, true);
  built = { bare: finishTintedMesh(sink, mesh.radius ?? 1), wheels: specs.map((spec) => ({ spec, mesh: wheelModel(spec) })) };
  parts.set(mesh, built);
  return built;
}

// A wheel at its own axle, rounder than the far one and marked so its turning shows: a car's rim with five bolts, a
// spoked wheel's spokes, a cart's timber.
function wheelModel(spec: WheelSpec): CityMesh {
  const key = [spec.radius, spec.depth, spec.open, spec.wood, spec.solid].join("/");
  let mesh = wheelModels.get(key);
  if (mesh) return mesh;
  const m = cityMesh(), { radius: r, depth: d, open, wood, solid } = spec, sides = open ? 18 : 14;
  const tyre = wood ? "#76573d" : tyres, rim = wood ? "#d1ab72" : open ? chrome : "#c9d3cf";
  const ring = (radius: number, z: number): Point[] => Array.from({ length: sides }, (_, i): Point => {
    const a = i * 2 * Math.PI / sides;
    return [Math.cos(a) * radius, Math.sin(a) * radius, z];
  });
  const outer = [ring(r, -d / 2), ring(r, d / 2)], inner = open ? .86 : .6;
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    m.face([outer[0]![i]!, outer[0]![j]!, outer[1]![j]!, outer[1]![i]!], tyre, .82);
  }
  for (const side of [-1, 1]) {
    const z = side * d / 2, rimRing = ring(r * inner, z), face = ring(r, z);
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      m.face([face[i]!, face[j]!, rimRing[j]!, rimRing[i]!], tyre, .9);
    }
    if (solid) { m.face(rimRing, "#8a6a49", .88); continue; }
    if (!open) {
      const hub = ring(r * inner * .98, z + side * .004);
      m.face(hub, rim, .86);
      for (let k = 0; k < 5; k++) {
        const a = k * 2 * Math.PI / 5;
        m.box(Math.cos(a) * r * .3, Math.sin(a) * r * .3 - r * .05, z + side * .006, r * .1, r * .1, .008, "#5d6663");
      }
      continue;
    }
    // Spokes: thin bars across the wheel, each a quad through the hub.
    const spokes = wood ? 6 : 4;
    for (let k = 0; k < spokes; k++) {
      const a = k * Math.PI / spokes + (side > 0 ? 0 : Math.PI / 8), c = Math.cos(a), s = Math.sin(a), w = wood ? r * .07 : r * .011;
      const reach = r * inner;
      m.face([[c * reach - s * w, s * reach + c * w, z], [-c * reach - s * w, -s * reach + c * w, z],
        [-c * reach + s * w, -s * reach - c * w, z], [c * reach + s * w, s * reach - c * w, z]], rim, .9);
    }
    m.box(0, -r * .08, z, r * .16, r * .16, .01, rim);
  }
  mesh = finishTintedMesh(m, r * 1.2);
  wheelModels.set(key, mesh);
  return mesh;
}

/** How a wheel turns after the vehicle rolled `travel` world units at `scale`, and tilts with a leaning vehicle. */
export function wheelRig(spec: WheelSpec, travel: number, scale: number, body: VehicleRig | undefined): VehicleRig {
  const leans = body !== undefined && body[4] === 0;
  return [0, leans ? body[1] : 0, RigKind.wheel, wheelAngle(travel, spec.radius * scale), leans ? -spec.y : 0];
}

// A vehicle known only by the distance it has covered rolls at a steady pace.
const steady = (travel: number, moving: boolean | undefined, speed: number): VehicleMotion =>
  ({ travel, speed: moving === false ? 0 : speed, sprung: 0, turnRate: 0, braking: false, signal: 0 });

const RIDE_MPS = 4.2, DRIVE_MPS = 8;
const rail = new Set(["tram", "train", "rail", "subway"]);

/**
 * The rig of a vehicle's body and of its rider: its body's tilt and how far its wheels have rolled, from its motion
 * or, failing that, from the stride its route gives it. `saddle` is the height of a ridden vehicle's seat.
 */
export function trafficRig(mode: string, known: VehicleMotion | undefined, pose: { stride?: number | undefined; moving?: boolean | undefined },
  scale: number, saddle?: number): { rig?: VehicleRig; travel?: number; riderRig?: VehicleRig } {
  const cycle = mode === "cycle", stride = pose.stride;
  const motion = known ?? (typeof stride === "number" && Number.isFinite(stride) && stride > 0
    ? steady(stride, pose.moving, cycle ? RIDE_MPS : DRIVE_MPS) : undefined);
  if (!motion) return {};
  if (cycle) {
    const crank = crankAngle(motion.travel / worldUnitsPerMeter(scale)), lean = cycleLean(motion, crank);
    return { rig: [0, lean, RigKind.body, 0, 0], travel: motion.travel,
      ...(saddle !== undefined && { riderRig: [0, lean, RigKind.rider, crank, robotSeatHeight - saddle] as const }) };
  }
  if (rail.has(mode)) return { rig: [0, 0, RigKind.body, 0, 0], travel: motion.travel };
  const [pitch, roll] = bodyTilt(motion, mode === "bus" ? .7 : 1);
  return { rig: [pitch, roll, RigKind.body, 0, .21], travel: motion.travel };
}

// The fields a rolling vehicle's draw carries, as robot-body-render.ts hands it on.
interface Rolling { mesh: CityMesh; at: Point; scale: number; turn: readonly number[]; rig?: VehicleRig | undefined; travel?: number | undefined; id?: string | undefined }

// A wheel this many pixels across or more draws apart and turns; a smaller one stays in its model.
const WHEEL_PIXELS = 7;

/**
 * A rigged vehicle's draw, or close up its bare body and each wheel turning on its axle. `unit` is how many pixels one
 * world unit spans at the vehicle.
 */
export function rollingParts<T extends Rolling>(item: T, unit: number): T[] {
  if (item.travel === undefined || !item.rig) return [item];
  const parts = vehicleParts(item.mesh);
  const largest = parts?.wheels.reduce((r, w) => Math.max(r, w.spec.radius), 0) ?? 0;
  if (!parts || (parts.bare !== item.mesh && 2 * largest * item.scale * unit < WHEEL_PIXELS)) return [item];
  const [c = 1, s = 0] = item.turn, [x = 0, y = 0, z = 0] = item.at, k = item.scale, out: T[] = [{ ...item, mesh: parts.bare }];
  for (const { mesh, spec } of parts.wheels) {
    out.push({ ...item, mesh, id: (item.id ?? "vehicle") + "/wheel", rig: wheelRig(spec, item.travel, k, item.rig),
      at: [x + (c * spec.x - s * spec.z) * k, y + spec.y * k, z + (s * spec.x + c * spec.z) * k] });
  }
  return out;
}
