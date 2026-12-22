import type { Chassis, RobotHardware } from "../layout/index.ts";
import type { GlbModels } from "./body-glb.ts";
import type { MeshSink, Posture } from "./city-mesh.ts";
import { drawCreaturePart } from "./creature-parts.ts";
import { drawFace } from "./robot-body-head.ts";

// With `bend` (0 standing to 1 seated), the legs and arms partway between standing and seated, for sitting down.
// When `relaxed` is true on a seated robot (bench or transit seat), arms drop softly so hands rest over the thighs.
export function machineBody(mesh: MeshSink, file: GlbModels, kind: Chassis, pose: Posture, dx = 0, dy = 0, bend?: number, relaxed = false): void {
  const seated = pose === "seated" || pose === "riding";
  drawCreaturePart(mesh, file, "body/" + kind, dx, dy);
  if (bend !== undefined) {
    drawCreaturePart(mesh, file, "legs/walk", dx, dy, 1, "legs/seat", bend);
    drawCreaturePart(mesh, file, "arms/standing", dx, dy, 1, "arms/working", bend);
    return;
  }
  drawCreaturePart(mesh, file, seated ? "legs/seat" : "legs/walk", dx, dy);
  if (pose === "seated" && relaxed) {
    drawCreaturePart(mesh, file, "arms/standing", dx, dy, 1, "arms/riding", .35);
    return;
  }
  drawCreaturePart(mesh, file, "arms/" + (pose === "seated" ? "working" : pose), dx, dy);
}

export function machineFace(mesh: MeshSink, file: GlbModels, hardware: RobotHardware, near: boolean, dx = 0, dy = 0): void {
  const { head, display } = hardware;
  drawCreaturePart(mesh, file, (near && display === "optics" ? "optics/" : "panel/") + head, dx, dy);
  if (near) return drawFace(mesh, hardware, true);
  const lights = display === "matrix" ? [-.12, -.06, 0, .06, .12] : [-.093, .093];
  for (const offset of lights) mesh.box(dx + .184, dy + .915, offset, .008, display === "signal" ? .04 : .066, .043, "#c9f4db");
}

export function distantMachine(mesh: MeshSink, file: GlbModels, hardware: RobotHardware, pose: Posture, dx: number, dy: number): void {
  machineBody(mesh, file, hardware.chassis, pose, dx, dy);
  drawCreaturePart(mesh, file, "head/" + hardware.head, dx, dy);
  drawCreaturePart(mesh, file, "ears/" + hardware.head + "/0", dx, dy);
  machineFace(mesh, file, hardware, false, dx, dy);
  if (hardware.aerial % 3 !== 0) mesh.box(dx - .032, dy + 1.075, .105, .035, .12, .035, "#677574");
}
