import { cityMesh, type CityMesh, type MeshSink } from "./city-mesh.ts";
import type { RobotHardware } from "../layout/index.ts";
import { bodyModels } from "./body-models.ts";
import { distantMachine } from "./robot-model.ts";
import { finishTintedMesh, instanceEnamel } from "./robot-body-geometry.ts";

// The procedural robot drawn until its authored model arrives, standing or seated.
export function robot(m: MeshSink, { hardware: h, enamel }: { hardware: RobotHardware; enamel: string }, x = 0, y = 0, seated = false): void {
  const width = h.chassis === "armoured" ? .48 : h.chassis === "scout" ? .36 : .42;
  const hip = seated ? .14 : .44;
  for (const side of [-1, 1]) {
    const z = side * .131;
    m.box(x + (seated ? .1 : .015), y + .015, z, seated ? .24 : .123, seated ? .14 : hip, .13, "#647876");
    if (!seated) m.box(x + .039, y, z, .21, .09, .17, enamel);
    m.box(x + (seated ? .085 : .016), y + hip + .078, side * (width / 2 + .081),
      seated ? .32 : .135, seated ? .13 : .246, .127, enamel);
  }
  m.box(x, y + hip, 0, .295, .34, width, enamel);
  m.box(x + .153, y + hip + .093, 0, .025, .12, .21, "#4b6362");
  const head = y + hip + .366, wide = h.head === 1 ? .50 : .44;
  m.box(x, head, 0, .342, .299, wide, enamel);
  m.box(x + .177, head + .041, 0, .025, .195, wide * .85, "#284447");
  const lights = h.display === "matrix" ? [-.12, -.06, 0, .06, .12] : [-.093, .093];
  for (const eye of lights) m.box(x + .195, head + .113, eye, .016, h.display === "signal" ? .04 : .066, .043, "#c9f4db");
  if (h.aerial % 3 !== 0) {
    m.box(x - .032, head + .299, .105, .035, .095, .035, "#677574");
    m.box(x - .03, head + .38, .105, .062, .047, .062, enamel);
  }
}

const templates = new Map<string, CityMesh>();

// A seated robot for a vehicle rider seen from afar: the authored far model once it is in.
export function seatedRobotMesh(hardware: RobotHardware): CityMesh {
  const file = bodyModels("robot-far");
  const key = ["robot/seated", !!file, hardware.chassis, hardware.head, hardware.display, hardware.aerial % 3 === 0].join("/");
  let mesh = templates.get(key);
  if (!mesh) {
    const sink = cityMesh();
    if (file) distantMachine(sink, file, hardware, "seated", 0, 0);
    else robot(sink, { hardware, enamel: instanceEnamel }, 0, 0, true);
    const radius = .22 + sink.faces.reduce((r, f) => Math.max(r, ...f.points.map(p => Math.hypot(...p))), 0);
    mesh = finishTintedMesh(sink, radius);
    templates.set(key, mesh);
  }
  return mesh;
}
