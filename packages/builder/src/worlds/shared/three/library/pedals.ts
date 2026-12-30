// The frame and wheels keep their own scale. The two arms share an axle, and each shoe keeps its platform level.
import { crankAngle, MODEL_PER_METRE, RigKind } from "../../layout/index.ts";
import type { BodyTraffic } from "../body-parts.ts";
import { cityMesh, materialRgb, type CityMesh } from "../city-mesh.ts";
import { finishTintedMesh } from "../robot-body-geometry.ts";
import { attachVehicleWheels, vehicleParts } from "../traffic-rig.ts";
import type { Figure } from "./frame.ts";

const HEIGHT = .32, LENGTH = .17, FORWARD = .159;
const steel = "#9ca6aa", metal = materialRgb(steel);
const frames = new WeakMap<CityMesh, CityMesh>();

/** One turn per gear development, independent of the height of the person. */
export function pedalAngle(f: Figure): number | undefined {
  return f.act === "ride" || f.act === "ridelow" || f.act === "ridebox" ? crankAngle(f.stride / f.unit) : undefined;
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

let arms: CityMesh | undefined, platform: CityMesh | undefined;
export function pedals(item: BodyTraffic, rider: Figure, out: BodyTraffic[]): void {
  const phase = pedalAngle(rider);
  if (phase === undefined || !item.mesh?.triangleIndices) return;
  const { ahead: c, across: s, unit, lean = 0 } = rider;
  const [x = 0, y = 0, z = 0] = item.at;
  const axle = (rider.x - x) * c + (rider.z - z) * s + unit * FORWARD;
  const common = { step: 0, scale: unit, turn: item.turn, ink: item.ink, alpha: item.alpha, roomLight: item.roomLight };
  item.mesh = withoutArms(item.mesh);
  out.push({ ...common, mesh: arms ??= cranks(), at: [x + c * axle, y + HEIGHT * unit, z + s * axle],
    rig: [0, lean, RigKind.wheel, phase, -HEIGHT] });
  for (const sign of [1, -1]) {
    const along = axle + unit * sign * LENGTH * Math.sin(phase), height = HEIGHT + sign * LENGTH * Math.cos(phase);
    const side = -sign * .15 * unit;
    out.push({ ...common, mesh: platform ??= pedal(), at: [x + c * along - s * side * Math.cos(lean), y + height * unit - side * Math.sin(lean), z + s * along + c * side * Math.cos(lean)],
      rig: [0, lean, RigKind.body, 0, -height] });
  }
}
