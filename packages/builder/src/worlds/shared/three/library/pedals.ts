// The frame and wheels keep their own scale. The two arms share an axle, and each shoe keeps its platform level.
import { clearRetryPause, nextRetryAt, nowMs } from "../../../core/index.ts";
import { crankAngle, MODEL_PER_METRE, RigKind } from "../../layout/index.ts";
import type { BodyTraffic } from "../body-parts.ts";
import { cityMesh, materialRgb, type CityMesh } from "../city-mesh.ts";
import { finishTintedMesh } from "../robot-body-geometry.ts";
import { attachVehicleWheels, vehicleParts } from "../traffic-rig.ts";
import { unitOf } from "../look-kit.ts";
import type { Roadster } from "./roadster.ts";
import type { Figure } from "./frame.ts";

const HEIGHT = .32, LENGTH = .17, FORWARD = .159;
const steel = "#9ca6aa", metal = materialRgb(steel);
const frames = new WeakMap<CityMesh, CityMesh>();

/** One turn per gear development, independent of the height of the person. */
export function pedalAngle(f: Figure): number | undefined {
  return f.act === "ride" || f.act === "ridelow" || f.act === "upright" || f.act === "uprightlow" || f.act === "ridebox" ? crankAngle(f.stride / f.unit) : undefined;
}

// Only the steel tubes from the bottom bracket to the two feet are fixed on the stock near frame.
// The chain stays on the frame and the wheels keep their original axes.
function withoutArms(mesh: CityMesh): CityMesh {
  const known = frames.get(mesh);
  if (known) return known;
  const wheels = vehicleParts(mesh)?.wheels, indices = mesh.triangleIndices;
  if (!wheels || !indices || !mesh.surfaceData) return mesh;
  const v = mesh.vertices, kept: number[] = [];
  function arm(i: number): boolean {
    const k = i * 6, y = v[k + 1]! / MODEL_PER_METRE;
    return y > .27 && y < .334 && v[k + 3] === metal[0] && v[k + 4] === metal[1] && v[k + 5] === metal[2];
  }
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]!, b = indices[i + 1]!, c = indices[i + 2]!;
    if (!arm(a) || !arm(b) || !arm(c)) kept.push(a, b, c);
  }
  // Vertices are supplied by a getter. A separate buffer also keeps the two index lists
  // apart when a rider and an unoccupied bike share the same paint in a frame.
  const frame = cityMesh();
  frame.vertices.push(...v);
  frame.radius = mesh.radius ?? 1;
  frame.surfaceData = mesh.surfaceData;
  frame.triangleIndices = Uint16Array.from(kept);
  attachVehicleWheels(frame, wheels);
  frames.set(mesh, frame);
  return frame;
}

function cranks(): CityMesh {
  const mesh = cityMesh();
  mesh.box(0, -.014, 0, .028, .028, .19, steel);
  for (const sign of [1, -1]) {
    mesh.box(0, sign > 0 ? 0 : -LENGTH, -sign * .089, .026, LENGTH, .017, steel);
    mesh.box(0, sign * LENGTH - .008, -sign * .12, .016, .016, .08, steel);
  }
  return finishTintedMesh(mesh, .26);
}

function pedal(): CityMesh {
  const mesh = cityMesh();
  mesh.box(0, -.011, 0, .11, .02, .108, "#282725");
  for (const side of [-1, 1]) mesh.box(.055 * side, -.007, 0, .004, .011, .075, "#e69028");
  return finishTintedMesh(mesh, .09);
}

const paint = [
  "#111213", "#151616", "#101112", "#161616", "#121415", "#151616", "#141515", "#151515",
  "#111212", "#0f1d16", "#0e1b14", "#0f1720", "#10161f", "#101c17", "#373737", "#91351f",
].map(hex => materialRgb(hex));
let asked: Promise<void> | undefined, fitted: ((height: number, level: number) => Roadster) | undefined, waiting = false, retryAt = 0;
export const waitingForBike = () => waiting;

export function requestRoadster(): Promise<void> {
  if (!asked && nowMs() >= retryAt) {
    waiting = true;
    asked = import("./roadster.ts").then(module => module.loadRoadster()).then(make => { fitted = make; clearRetryPause("pedals"); })
      .catch(() => { asked = undefined; retryAt = nextRetryAt("pedals"); }).finally(() => { waiting = false; });
  }
  return asked ?? Promise.resolve();
}

// Nested discs in one translucent batch. No light, shadow map or per-rider material.
function spill(): CityMesh {
  const mesh = cityMesh(), v = mesh.vertices;
  for (const k of [1, .84, .68, .52, .36]) for (let i = 0; i < 16; i++) {
    const a = i * Math.PI / 8, b = (i + 1) * Math.PI / 8;
    const ground = .018 - .008 * k, reach = 2.45 + .24 * k;
    v.push(reach, ground, 0, 1, .91, -3.64);
    for (const t of [b, a]) v.push(reach + 1.48 * k * Math.cos(t), ground, .72 * k * Math.sin(t), 1, .91, -3.64);
    for (const [x, y, r, g, blue] of [[.368, .954, .108, .9, .65], [-.964, .56, .075, .06, .02]] as const) {
      for (const side of [-1, 1]) {
        v.push(x, y, 0, 1, g, -3 - blue);
        for (const t of [a, b]) v.push(x + Math.sign(x) * k * r * .38, y + k * r * Math.cos(t), side * k * r * Math.sin(t), 1, g, -3 - blue);
      }
    }
  }
  mesh.radius = 4.3;
  return mesh;
}

let light: CityMesh | undefined;
let arms: CityMesh | undefined, platform: CityMesh | undefined;
export function pedals(item: BodyTraffic, rider: Figure, out: BodyTraffic[], eye?: readonly number[], glow = 0): void {
  const phase = pedalAngle(rider);
  if (phase === undefined || !item.mesh?.triangleIndices) return;
  const { ahead: c, across: s, unit, lean = 0 } = rider;
  const [x = 0, y = 0, z = 0] = item.at;
  const axle = (rider.x - x) * c + (rider.z - z) * s + unit * FORWARD;
  item.ink = paint[Math.floor(unitOf(rider.id, 94) * paint.length)]!;
  let bike: Roadster | undefined, close = false;
  if (eye && rider.act !== "ridebox") {
    const range = ((eye[0]! - x) ** 2 + (eye[1]! - y) ** 2 + (eye[2]! - z) ** 2) / (unit * unit);
    if (!asked) void requestRoadster();
    close = range < 100;
    bike = fitted?.((rider.y - y) / (unit * Math.cos(lean)) + .45, close ? 0 : range < 24 * 24 ? 1 : 2);
    if (bike) rider.act = rider.act === "ride" || rider.act === "upright" ? "upright" : "uprightlow";
  }
  const common = { step: 0, scale: unit, turn: item.turn, ink: item.ink, alpha: item.alpha, roomLight: item.roomLight };
  item.mesh = bike?.frame ?? withoutArms(item.mesh);
  if (bike) {
    if (unitOf(rider.id, 95) < .24) out.push({ ...common, at: item.at, scale: item.scale, mesh: bike.crate, rig: item.rig });
    if (close && glow > 0) out.push({ ...common, at: item.at, mesh: light ??= spill(), alpha: .065 * glow * (item.alpha ?? 1) });
  }
  out.push({ ...common, mesh: bike?.cranks ?? (arms ??= cranks()), at: [x + c * axle, y + HEIGHT * unit, z + s * axle],
    rig: [0, lean, RigKind.wheel, phase, -HEIGHT] });
  for (const sign of [1, -1]) {
    const along = axle + unit * sign * LENGTH * Math.sin(phase), height = HEIGHT + sign * LENGTH * Math.cos(phase);
    const side = -sign * .15 * unit;
    out.push({ ...common, mesh: bike?.pedals[sign > 0 ? 0 : 1] ?? (platform ??= pedal()), at: [x + c * along - s * side * Math.cos(lean), y + height * unit - side * Math.sin(lean), z + s * along + c * side * Math.cos(lean)],
      rig: [0, lean, RigKind.body, 0, -height] });
  }
}
